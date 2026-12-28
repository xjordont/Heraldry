// The scripted player: it answers every question of the engine at once, by judging the board in front of it. No search, and nothing hidden is used:
// a view of one side is enough for it. It is the opponent of the first playable version, the player of the simulations, and the base of the Recruit level.
import type { Pick } from '../ai/random.ts';
import { freeAp } from '../engine/unit.ts';
import { castCtx } from '../engine/cast.ts';
import { C } from '../engine/content.ts';
import { checkOdds, ctx, type Ctx } from '../engine/flow.ts';
import { distHalf } from '../engine/geom.ts';
import * as legal from '../engine/legal.ts';
import { moverOf } from '../engine/move.ts';
import { attackOdds } from '../engine/odds.ts';
import { setName } from '../engine/ops.ts';
import { pathTo, reach } from '../engine/path.ts';
import { ability } from '../engine/query.ts';
import { G2, occ } from '../engine/space.ts';
import { unitChoices } from '../engine/target.ts';
import type { AtkDecl } from '../engine/attack.ts';
import type { Ask, Choice, Decision, Sel, Side, Src, State, TargetSpec, Uid, Unit } from '../engine/types.ts';
import { sampleState } from '../engine/view.ts';
import { KINDS } from '../setup/terrain.ts';
import { step } from '../engine/index.ts';
import { COIN, look, mean, quick, STAKE, type Look, type Pmf } from './look.ts';
import { Turn, type Dull, type Step } from './plan.ts';
import { burden, effect, NRG } from './worth.ts';

export interface BotOpts {
  /** Told what it thought of: the best plans for an activation with their worth, or the options of a Reaction. For tuning and for tests. */
  see?: (s: State, q: Ask, l: { v: number; why: string }[]) => void;
  /** Told when its own answer was missing or not legal, so that something else had to be found. For tests. */
  miss?: (q: Ask, d: Decision | null) => void;
  /** In a hurry, as on the copies that the planner plays out: small choices are made by rule and not by trying them. */
  fast?: boolean;
  /** What a search has learned about things that are not worth a look. */
  dull?: Dull;
  /** How Reactions are weighed: 0 only against what is obvious, 1 with a simple price for AP, 2 with what the AP would really do. */
  react?: number;
  /** Told how much damage a Reaction or a roll is about, and the chance that somebody of ours falls to it. */
  hurt?: (n: number, ko: number) => void;
}

/** A legal answer to any question, for whichever side is asked. The same state, `pick`, and options always give the same answer. */
export function scripted(s: State, q: Ask, pick: Pick, opts: BotOpts = {}): Decision {
  const d = answer(s, q, pick, opts);
  if (d && legal.check(s, d) === null) return d;
  opts.miss?.(q, d);
  return legal.fallback(s, q, pick);
}

function answer(s: State, q: Ask, pick: Pick, opts: BotOpts): Decision | null {
  const l = look(s, q.side), one = (id: string | number): Decision => ({ n: q.n, pick: [String(id)] });
  if (q.domain === 'act') return act(l, q, opts);
  if (q.domain === 'path') return path(l, q);
  if (q.domain === 'sel') return sel(l, q, pick);
  const open = q.options.filter((o) => !o.no);
  if (open.length === 1 && (q.min ?? 1) > 0) return one(open[0].id);
  switch (q.point) {
    case 'deploy': return deploy(l, q);
    case 'setup': if (q.ctx.k === 'terrain' && Array.isArray(q.ctx.shape)) { const at = lay(l, q); if (at) return one(at); } return q.ctx.suggest !== undefined ? one(q.ctx.suggest) : null;
    case 'initiative.order': return one(q.side);
    case 'activate': return one(first(l, open.map((o) => Number(o.id)), opts, q));
    case 'react': return react(l, q, opts);
    case 'luck': return luck(l, q, opts.react === 0 ? 1.8 : 1);
    case 'order': return one(open[0].id);
    case 'units': return units(l, q, open);
    case 'square': return square(l, q, open);
    case 'pick': return opts.fast && !/Initiative/.test(q.title) ? one((open.find((o) => o.id !== 'no') ?? open[0]).id) : choice(l, q, open);
    default: return null;
  }
}

/** Where to put a piece of terrain (11107): what gives cover or blocks sight on our own way to the middle, and what only slows on theirs, and never two in one place. */
function lay(l: Look, q: Ask): string | null {
  const s = l.s, w = l.w, z = s.scen.zone as string[] | undefined, K = KINDS[String(q.ctx.kind)], mid = (id?: string): [number, number] | null => { const c = id ? s.map.zones[id] : undefined; return c?.length ? [c.reduce((n, x) => n + (x % w), 0) / c.length, c.reduce((n, x) => n + Math.floor(x / w), 0) / c.length] : null; };
  const a = mid(z?.[q.side]), b = mid(z?.[1 - q.side]), shape = q.ctx.shape as [number, number][];
  if (!a || !b || !K || z![0] === z![1]) return null;
  const slow = K.type === 0, from = slow ? b : a, to = slow ? a : b, p = [from[0] + (to[0] - from[0]) * 0.35, from[1] + (to[1] - from[1]) * 0.35], cx = shape.reduce((n, x) => n + x[0], 0) / shape.length, cy = shape.reduce((n, x) => n + x[1], 0) / shape.length;
  let top = -1e9, id: string | null = null;
  for (const o of q.options) if (!o.no && o.sq !== undefined) {
    const x = (o.sq % w) + cx, y = Math.floor(o.sq / w) + cy;
    let v = -Math.max(Math.abs(x - p[0]), Math.abs(y - p[1]));
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < w && Y < s.map.h && s.map.type[Y * w + X] > 0) v -= 0.25; }
    if (v > top) { top = v; id = o.id; }
  }
  return id;
}
/** Where to stand at the beginning: where the scenario suggests, or as near to that as nobody wakes who sleeps (9.4). */
function deploy(l: Look, q: Ask): Decision | null {
  const s = l.s, at = String(q.ctx.suggest ?? ''), o = q.options.find((x) => x.id === at && !x.no), u = s.units[(q.ctx.u as number | undefined) ?? q.u];
  if (!o || o.sq === undefined || !u) return at ? { n: q.n, pick: [at] } : null;
  const rest = s.groups.filter((g) => !g.awake).map((g) => g.units.map((i) => s.units[i]).filter((m) => m.at === 'in')).filter((m) => m.length), wakes = (sq: number): number => rest.filter((m) => l.hears(m, sq, u.sz, false)).length;
  if (!wakes(o.sq)) return { n: q.n, pick: [at] };
  let top = 1e9, id = at;
  for (const x of q.options) if (!x.no && x.sq !== undefined) { const v = wakes(x.sq) * 1000 + distHalf(l.w, x.sq, 1, o.sq, 1); if (v < top) { top = v; id = x.id; } }
  return { n: q.n, pick: [id] };
}

/* -------------------------------------------------------------- activations */

/** Who goes first: whoever gains the most by it, or loses the most by waiting. */
function first(l: Look, ids: Uid[], opts: BotOpts, q: Ask): Uid {
  let best = ids[0], top = -1e9;
  if (opts.fast) { for (const id of ids) { const u = l.s.units[id], d = l.danger(u, u.sq), v = l.dpr(u) * l.fights(u) + d.now * 0.4 + (d.now >= u.hp + u.thp ? 4 : 0) + l.loot(u) - (u.hp <= 0 ? 50 : 0); if (v > top + 1e-9) { top = v; best = id; } } return best; }
  const said: { v: number; why: string }[] = [];
  for (const id of ids) {
    const u = l.s.units[id], t = new Turn(l, u), d = l.danger(u, u.sq);
    // What is gained over standing still, and what the enemy could take before our next turn.
    const v = t.best[t.k] - t.pos[0] + d.now * 0.25 + (d.now >= u.hp + u.thp ? 5 : 0) - (u.hp <= 0 ? 50 : 0);
    said.push({ v, why: u.name });
    if (v > top + 1e-9) { top = v; best = id; }
  }
  opts.see?.(l.s, q, said);
  return best;
}
/** Would a form that costs no AP (17218) be ended at once, before anything is done in it? Then it is not worth taking: a moment later the same judge would think better of it. */
export function undone(s: State, q: Ask, a: NonNullable<Decision['act']>): boolean {
  const id = a.k === 'ability' ? a.r : '';
  if (!/wild-shape(?!.*\bend$)/.test(id)) return false;
  try {
    const t = step(sampleState(s, 7919 + q.n * 31), { n: q.n, act: a }).state, p = t.ask;
    if (p?.domain !== 'act' || p.u !== q.u) return false;
    const next = new Turn(look(t, p.side), t.units[p.u], 6).steps(legal.actions(t, p.u))[0]?.make();
    return /wild-shape.*\bend$/.test(next?.k === 'ability' ? next.r : '');
  } catch { return false; }
}
function act(l: Look, q: Ask, opts: BotOpts): Decision | null {
  const s = l.s, u = s.units[q.u], bs = legal.actions(s, u.id);
  if (u.sq < 0 || u.at !== 'in') { const b = bs.find((x) => !x.no && x.id.startsWith('ability:')); if (b) return { n: q.n, act: legal.declare(s, u.id, b.id) }; return null; }
  const t = new Turn(l, u, opts.fast ? 3 : 6, opts.fast, opts.dull ?? null), steps: Step[] = t.steps(bs);
  if (opts.dull && steps.length) for (const x of t.tried) { const k = `${u.id}|${x.id}`, was = opts.dull.get(k) ?? { n: 0, best: -99 }; opts.dull.set(k, { n: was.n + 1, best: Math.max(was.best, x.v - steps[0].v) }); }
  opts.see?.(s, q, steps.slice(0, 6));
  for (const x of steps.slice(0, 8)) {
    let a = null;
    try { a = x.make(); } catch { continue; }
    if (a && legal.check(s, { n: q.n, act: a }) === null && (opts.fast || !undone(s, q, a))) return { n: q.n, act: a };
  }
  return null;
}

/* ---------------------------------------------------------------- Reactions */

/** What a Source is about to do to one of ours, in points. `block`: with a shield raised. */
function harm(l: Look, src: Src, t: Unit, block = false): { v: number; raw: Pmf } {
  const s = l.s, by = s.units[src.by];
  if (src.k === 'attack' && by) {
    const a: AtkDecl & { via: 1 } = { w: src.weapon ?? -1, ...(src.nat ? { nat: src.nat } : {}), how: src.thrown ? 'thrown' : src.ranged ? 'ranged' : 'melee', t: [t.id], via: 1 };
    try { const o = attackOdds(s, by, a, t, { src, ...(block ? { block: true } : {}) }); return { v: l.wound(t, o.dist as unknown as Pmf) + (src.v?.falls ? 1 : 0), raw: o.dist as unknown as Pmf }; } catch { /* A Source that is no plain attack any more. */ }
  }
  const prog = progOf(src);
  if (prog && by) {
    const c: Ctx = src.k === 'power' || src.k === 'scroll' ? castCtx(src.ent, by) : ctx({ self: by.id, tgt: t.id, by: by.id, ent: src.ent });
    c.tgt = t.id; setName(c, 'area', [t.id]);
    return { v: Math.max(0, -effect(l, by, prog, c, { ...src, tg: [t.id], aff: [t.id] }).v), raw: [0, 0, 0, 0, 0, 1] };
  }
  return { v: src.damaging ? 5 : src.harmful ? 3 : 0, raw: [0, 0, 0, 0, 0, 1] };
}
function progOf(src: Src): string | null {
  const P = C.powers.get(src.ent);
  if (P) return P.prog;
  const u = C.uses.get(src.ent);
  if (u) return u.prog;
  const r = C.rules.get(src.ent);
  return r?.acts.length === 1 ? r.acts[0].prog : null;
}
/** What one AP is worth to somebody now: a share of the activation to come, or little when it is over. */
function apWorth(l: Look, u: Unit): number {
  if (u.acting) return 3;
  if (!u.acted && u.kind === 'hero') return Math.min(6, 1.5 + l.dpr(u) * 0.42) + (freeAp(u) <= 1 ? 3 : 0);
  const d = l.danger(u, u.sq);
  return Math.max(0.1, Math.min(1.5, (d.blows - freeAp(u) + 1) * 0.5));
}
/** What so many AP would still do for somebody: the best plan of their activation with them, less the best without. Afterwards only later answers count. */
function apPrice(l: Look, u: Unit, n: number): number {
  if (u.kind !== 'hero' || u.sq < 0 || (u.acted && !u.acting) || u.hp <= 0) return n * apWorth(l, u);
  const t = new Turn(l, u), k = t.k;
  if (n > k) return n * 3;
  // Whoever has nothing left when their turn comes, loses it.
  const less = k - n > 0 || u.acting ? t.best[k - n] : t.pos[0] - 1.5;
  return Math.max(0.3, t.best[k] - less);
}
function react(l: Look, q: Ask, opts: BotOpts): Decision {
  const s = l.s, src = s.srcs.find((x) => x.id === q.ctx.sid), said: { v: number; why: string }[] = [], hurts = new Map<Uid, ReturnType<typeof harm>>();
  const of = (t: Uid): ReturnType<typeof harm> => { let h = hurts.get(t); if (!h) hurts.set(t, (h = src ? harm(l, src, s.units[t]) : { v: 0, raw: [1] })); return h; };
  const ours = (src?.aff ?? []).filter((i) => s.units[i].side === l.side && !src!.protectedUnits.includes(i)), foe = q.ctx.mover !== undefined ? s.units[q.ctx.mover as number] : src ? s.units[src.by] : null;
  const dear = new Map<Uid, number>(), price = (u: Unit, n: number): number => { if (!n) return 0; if ((opts.react ?? 1) < 2) return n * apWorth(l, u); let v = dear.get(u.id * 8 + n); if (v === undefined) dear.set(u.id * 8 + n, (v = apPrice(l, u, n))); return v; };
  let top = 0.15, id = 'no';
  if (opts.hurt && ours.length) { let n = 0, ko = 0; for (const i of ours) { const t = s.units[i], raw = of(i).raw; if (src?.k !== 'attack') continue; n = Math.max(n, mean(raw)); let p = 0; for (let j = t.hp + t.thp; j < raw.length; j++) p += raw[j]; ko = Math.max(ko, p); } if (n) opts.hurt(n, ko); }
  for (const o of q.options) {
    if (o.id === 'no' || o.no) continue;
    const u = s.units[o.u!], [, path] = o.id.split('|'), forU = Number((o.data as { for?: number } | undefined)?.for ?? -1);
    let v = 0;
    if (path.startsWith('react.dodge')) v = of(u.id).v * (checkOdds(legal.probe(s), { u: u.id, ab: 'DEX', kind: 'dodge', why: '', ...(src ? { sid: src.id, vs: src.by } : {}) }) / 400) - 0.08;
    else if (path.startsWith('react.block')) v = of(u.id).v - harm(l, src!, u, true).v;
    else if (path.startsWith('react.parry')) v = of(u.id).v * parries(l, u, Number(path.split(':')[1] ?? 0), src!, u) + 0.2;
    else if (path.startsWith('react.reflex')) { if (foe) for (const a of l.arms(u)) if (a.how === 'melee' && !a.power) v = Math.max(v, l.blow(foe, l.hit(a, foe, -1))); } else {
      const r = C.reacts.get(path), sp = r?.spec;
      if (sp) {
        const all = ours.reduce((n, i) => n + of(i).v, 0), kept = forU >= 0 ? of(forU).v : all;
        switch (sp.effect?.k) {
          case 'cancel': v += all; break;
          case 'dodge': v += kept * 0.5; break;
          case 'ward': v += kept * 0.8; break;
          case 'block': v += kept * 0.5; break;
          case 'parry': v += kept * 0.45; break;
          case 'redirect': v += kept * 0.45; break;
          case 'reroll': v += 2.2; break;
          case 'reduce': { let n = 3; try { const m = /(\d*)d(\d+)/.exec(sp.effect.roll); if (m) n = (Number(m[1] || 1) * (Number(m[2]) + 1)) / 2; } catch { /* a number of its own */ } v += kept * Math.min(1, n / Math.max(1, mean(forU >= 0 ? of(forU).raw : ours.length ? of(ours[0]).raw : [0, 1]))); break; }
          default:
        }
        if (r!.prog && src) { const c = ctx({ self: u.id, tgt: forU >= 0 ? forU : foe?.id ?? u.id, by: src.by, src: src.id, ent: r!.rule.ent }); if (sp.effect?.k === undefined) c.tgt = forU >= 0 ? forU : foe?.id ?? u.id; const e = effect(l, u, r!.prog, c, src).v; v += e; }
        // What waits for something is only paid when it comes.
        if (sp.commit) v *= 0.8;
        const p = sp.power ? l.casts(u, sp.power) : 1;
        v *= p;
      }
    }
    v -= price(u, o.cost?.ap ?? 0) + (o.cost?.nrg ?? 0) * NRG;
    // A short-sighted player only sees the blow that would hurt badly.
    if (opts.react === 0 && !(ours.length && mean(of(ours[0]).raw) >= 0.3 * s.units[ours[0]].hp)) v = Math.min(v, 0);
    said.push({ v, why: `${o.label} (${u.name})` });
    if (v > top) { top = v; id = o.id; }
  }
  opts.see?.(s, q, said);
  return { n: q.n, pick: [id] };
}
/** The chance that a Parry stops the attack: its own roll against the damage before armour. */
function parries(l: Look, u: Unit, w: number, src: Src, t: Unit): number {
  const s = l.s, a = l.arms(u).find((x) => x.w === w && x.how === 'melee'), by = s.units[src.by];
  if (!a || !by) return 0.4;
  const mine = quick(a.ds, a.flat, 0, 0, []);
  let theirs: Pmf;
  try { theirs = attackOdds(s, by, { w: src.weapon ?? -1, ...(src.nat ? { nat: src.nat } : {}), how: src.ranged ? 'ranged' : 'melee', t: [t.id], via: 1 }, t, { src, noAv: true }).dist as unknown as Pmf; } catch { return 0.4; }
  let p = 0, under = 0;
  for (let i = 0, j = 0; i < mine.length; i++) { for (; j <= i && j < theirs.length; j++) under += theirs[j]; p += mine[i] * (i > 0 ? under : 0); }
  return Math.min(1, p);
}

/* --------------------------------------------------------------------- Luck */

function luck(l: Look, q: Ask, dear = 1): Decision {
  const s = l.s, no: Decision = { n: q.n, pick: ['no'] }, c = q.ctx as { k: string; r: any; u: Uid; sid?: number }, price = (0.9 + 0.42 * l.left) * dear, who = q.options.filter((o) => o.id !== 'no' && !o.no), roller = s.units[c.u];
  if (!who.length || !roller) return no;
  let gain = 0;
  if (c.k === 'damage') {
    const src = s.srcs.find((x) => x.id === c.sid), rolls = c.r as { total: number; tm?: boolean }[], now = Math.max(...rolls.map((r) => (r.tm ? 0 : r.total)));
    if (!src) return no;
    for (const i of src.aff) {
      const t = s.units[i];
      if (src.dodged[i] === 1) continue;
      const ends = (n: number): Pmf => { const o = new Array<number>(Math.max(0, n)).fill(0); o.push(1); return o; };
      let dist: Pmf;
      if (src.k === 'attack') { try { dist = attackOdds(s, roller, { w: src.weapon ?? -1, ...(src.nat ? { nat: src.nat } : {}), how: src.thrown ? 'thrown' : src.ranged ? 'ranged' : 'melee', t: [i], via: 1 }, t, { src }).dist as unknown as Pmf; } catch { continue; } } else dist = quick([{ n: 2, d: 6 }], 0, 0, 0, []);
      const less = (n: number): number => Math.max(0, n - Math.round(guard(l, t, src)));
      if (t.side === l.side) gain += l.wound(t, ends(less(now))) - l.wound(t, dist); else gain += l.blow(t, dist) - l.blow(t, ends(less(now)));
    }
  } else {
    const r = c.r as { ok: boolean; nat: number; total: number }, p = Math.max(0.05, Math.min(0.95, (9 + r.total - r.nat) / 20)), ours = roller.side === l.side;
    if (r.ok === ours) return no;
    // What hangs on it: the harm that a failed Dodge lets through, or the Power that fizzles.
    const src = [...s.srcs].reverse().find((x) => x.harmful && (x.aff.includes(c.u) || x.by === c.u));
    let stake = 5;
    if (src && src.by !== c.u) stake = ours ? harm(l, src, roller).v : 4; else if (src && src.by === c.u) stake = 6;
    gain = stake * (ours ? p : 1 - p);
  }
  return gain > price ? { n: q.n, pick: [who[0].id] } : no;
}
const guard = (l: Look, t: Unit, src: Src): number => (src.types.some((x) => x === 'blunt' || x === 'piercing' || x === 'slashing') ? l.mail(t) : 0);

/* ------------------------------------------------------------------ choices */

const isMine = (l: Look, id: Uid): boolean => l.s.units[id].side === l.side;
/** Combatants from a list. Enemies are for harm, and our own for help. */
function units(l: Look, q: Ask, open: Choice[]): Decision {
  const s = l.s, some = open.filter((o) => o.id !== 'no'), foes = some.filter((o) => !isMine(l, Number(o.id))), min = q.min ?? 1, max = q.max ?? 1;
  if (/Initiative/.test(q.title)) return { n: q.n, pick: [some.map((o) => ({ o, v: ability(s, s.units[Number(o.id)], 'INT') + ability(s, s.units[Number(o.id)], 'SPI') })).sort((a, b) => b.v - a.v)[0].o.id] };
  const give = !foes.length && !/dispelled/.test(q.title), l1 = (foes.length ? foes : some).map((o) => {
    const t = s.units[Number(o.id)];
    return { o, v: foes.length ? l.kill(t) * (0.5 + 6 / (6 + t.hp)) : give ? (1 - t.hp / Math.max(1, t.hpMax)) * 10 + l.dpr(t) * 0.2 : -l.dpr(t) };
  }).sort((a, b) => b.v - a.v || Number(a.o.id) - Number(b.o.id));
  const no = open.some((o) => o.id === 'no');
  if (no && foes.length && l1[0].v <= 0.5) return { n: q.n, pick: ['no'] };
  const n = Math.max(min, Math.min(max, l1.filter((x) => x.v > 0.2).length || min));
  return { n: q.n, pick: l1.slice(0, n).map((x) => x.o.id) };
}
function square(l: Look, q: Ask, open: Choice[]): Decision {
  const some = open.filter((o) => o.id !== 'no' && o.sq !== undefined), u = l.s.units[(q.ctx.u as number | undefined) ?? q.u];
  const own = q.u >= 0 && /teleport|where|Shift|Move/i.test(q.title) && u?.side === l.side && u.sq >= 0 && u.kind === 'hero', t = own ? new Turn(l, u) : null;
  const near = (sq: number): number => -Math.min(99, ...l.foes.map((f) => distHalf(l.w, f.sq, f.sz, sq, 1)));
  const l1 = some.map((o) => ({ o, v: t ? t.at(o.sq!) : near(o.sq!) })).sort((a, b) => b.v - a.v || a.o.sq! - b.o.sq!);
  if (!l1.length) return { n: q.n, pick: [open[0].id] };
  if (t && open.some((o) => o.id === 'no') && l1[0].v <= t.at(u.sq) + 0.1) return { n: q.n, pick: ['no'] };
  return { n: q.n, pick: [l1[0].o.id] };
}
/** A choice between options that only their effects tell apart: it tries each one on a copy with dice of its own, and looks at what is left. */
function choice(l: Look, q: Ask, open: Choice[]): Decision {
  const s = l.s;
  if (/Initiative/.test(q.title)) { const mine = open.find((o) => /your party/.test(o.label)); return { n: q.n, pick: [(mine ?? open[0]).id] }; }
  if (open.every((o) => Array.isArray((o.data as { by?: unknown } | undefined)?.by))) return { n: q.n, pick: [open.map((o) => ({ o, v: ((o.data as { by: [string, number][] }).by).reduce((n, x) => n + x[1], 0) })).sort((a, b) => b.v - a.v)[0].o.id] };
  let top = -1e9, id = open[0].id;
  for (const o of open.slice(0, 9)) { const v = trial(s, l.side, { n: q.n, pick: [o.id] }) + (o.id === 'no' ? 0.3 : 0); if (v > top + 1e-6) { top = v; id = o.id; } }
  return { n: q.n, pick: [id] };
}
/** How a state looks to one side, in points: who stands, how well, what has been won, and what is near. */
export function standing(s: State, side: Side): number {
  if (s.over) return s.over.winner === side ? 500 : s.over.grade === 'catastrophe' ? -300 : s.over.winner === -1 ? 0 : -500;
  const l = look(s, side);
  let v = 0;
  for (const u of l.mine) { v += u.hp * l.hurt(u) + l.life(u) + u.thp * 0.4 + u.ap * 0.6 + u.nrg * 0.3 + u.luck; for (const c of u.cond) v -= burden(l, { ...u, cond: [] }, c.c, c.d ?? 0); v -= l.price(u, u.sq) * 0.5; for (const j of l.jobs(u)) v += j.goal.k === 'exit' ? j.worth * 0.6 : 0; }
  for (const u of l.foes) { v -= l.kill(u) * (0.45 + (0.55 * u.hp) / Math.max(1, u.hpMax)); for (const c of u.cond) v += burden(l, { ...u, cond: [] }, c.c, c.d ?? 0) * 0.8; }
  const m = l.margin();
  if (l.contest) v += COIN * (0.45 * m + STAKE * Math.tanh(m / l.haze)); else for (const c of s.parties[side === 1 ? 1 : 0]?.coins ?? []) v += (c.n + (c.worth ?? 0)) * COIN;
  return v;
}
function trial(s: State, side: Side, d: Decision): number {
  try {
    let t = step(sampleState(s, 7919 + d.n * 31), d).state;
    for (let i = 0; i < 3 && t.ask && !t.over && t.ask.point !== 'act' && t.ask.point !== 'activate'; i++) t = step(t, legal.fallback(t, t.ask)).state;
    return standing(t, side);
  } catch { return -1e8; }
}

/* ------------------------------------------------------ paths and selections */

function path(l: Look, q: Ask): Decision | null {
  const s = l.s, u = s.units[q.u], x = q.ctx as { mode: 'walk' | 'shift' | 'fly' | 'swim'; max: number; through?: boolean }, t = new Turn(l, u), no = q.options.some((o) => o.id === 'no');
  const r = reach(G2(s), occ(s), moverOf(s, u, x.mode, { speed: x.max, ...(x.through ? { through: true } : {}) }), x.max), was = t.at(u.sq);
  const l1 = r.order.filter((z) => z !== u.sq).map((z) => ({ z, v: t.at(z) - (r.risk[z] ? r.risk[z] : 0) })).sort((a, b) => b.v - a.v || a.z - b.z);
  // Whoever has paid to be Hidden in this activation stays so, where the rule leaves it to them to move (see `hushed`).
  const hush = no && !!u.used['act:ap:hide'] && u.cond.some((c) => c.c === 'hidden') && !u.cond.some((c) => c.c === 'invisible');
  for (const y of (hush ? l1.filter((z) => l.shade(u, z.z)) : l1).slice(0, 6)) {
    if (no && y.v <= was + 0.1) break;
    const p = pathTo(r, y.z);
    if (!p?.length) continue;
    const d: Decision = { n: q.n, act: x.mode === 'shift' ? { k: 'shift', path: p } : { k: 'move', mode: x.mode, path: p } };
    if (legal.check(s, d) === null) return d;
  }
  return no ? { n: q.n, pick: ['no'] } : null;
}
function sel(l: Look, q: Ask, pick: Pick): Decision | null {
  const s = l.s, u = s.units[q.u], specs = q.ctx.specs as TargetSpec[], c = q.ctx.c as Ctx, out: Sel[] = [];
  if (specs.every((t) => t.t === 'unit')) {
    for (const t of specs) {
      const ids = unitChoices(s, u, t, c, out), n = Math.max(1, Number(t.n ?? 1) || 1), hostile = ids.some((i) => !isMine(l, i));
      const l1 = ids.filter((i) => (hostile ? !isMine(l, i) : true)).map((i) => ({ i, v: hostile ? l.kill(s.units[i]) * (0.5 + 6 / (6 + s.units[i].hp)) : 1 - s.units[i].hp / Math.max(1, s.units[i].hpMax) })).sort((a, b) => b.v - a.v || a.i - b.i);
      out.push({ u: l1.slice(0, n).map((x) => x.i) });
    }
    const d: Decision = { n: q.n, act: { k: 'sel', sel: out } };
    if (legal.check(s, d) === null) return d;
  }
  const x = legal.someSel(s, u, specs, c, pick);
  return x ? { n: q.n, act: { k: 'sel', sel: x } } : q.options.some((o) => o.id === 'no') ? { n: q.n, pick: ['no'] } : null;
}
