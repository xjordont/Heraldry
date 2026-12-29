// What an effect is worth, read from its instructions and never from its name: damage by its odds, conditions and modifiers by what they do to whoever
// gets them, and anything unknown by a little. Positive is good for the side that asks.
import type { CRule } from '../engine/content.ts';
import { C } from '../engine/content.ts';
import type { Ctx } from '../engine/flow.ts';
import { compile, dice, test, type ECtx } from '../engine/expr.ts';
import { harmOdds } from '../engine/odds.ts';
import { checkOdds } from '../engine/flow.ts';
import { probe } from '../engine/legal.ts';
import { terms } from '../engine/roll.ts';
import { darkMap, G2, zoneCells } from '../engine/space.ts';
import { distHalf } from '../engine/geom.ts';
import { lookCtx, reachOf, resolveWho } from '../engine/target.ts';
import { split } from '../engine/who.ts';
import { canHeal, condBlocked } from '../engine/unit.ts';
import { NEGATIVE, TAG, type CondName, type DmgType, type Op, type Src, type State, type Uid, type Unit, type Val } from '../engine/types.ts';
import { COIN, has, type Look } from './look.ts';

/** AP, NRG, and Luck in points. */
export const AP = 3.2, NRG = 0.55, LUCK = 2.6;

const avgDice = (x: Val | string, e: ECtx): number => {
  if (typeof x === 'number') return x;
  try { const d = dice(x); let n = 0; for (const t of d.dice) n += (Number(t.n(e)) * (Number(t.sides(e)) + 1)) / 2; for (const f of d.flat) n += Number(f.f(e)) * f.sign; return Number.isFinite(n) ? n : 2; } catch { try { return Number(compile(x)(e)) || 0; } catch { return 2; } }
};

/** What a condition does to somebody, seen as a loss for them, over the time that is usual for it. */
export function burden(l: Look, t: Unit, c: string, d = 0): number {
  const hits = l.dpr(t), k = t.side === l.side ? l.hurt(t) : 0.9;
  // Whoever has acted loses less by what ends with the round.
  const fresh = t.kind === 'monster' ? 1 : t.acted ? 0.55 : 1, last = l.left === 0 && t.kind !== 'monster' && t.acted ? 0.1 : 1;
  const dot = (): number => ((d > 0 ? (d + 1) / 2 : 2.5) * Math.min(2, l.left + 0.8) * k);
  let n: number;
  switch (c) {
    case 'stunned': n = 2 + hits * 0.95; break;
    case 'sleeping': n = 1.5 + hits * 0.85; break;
    case 'prone': n = 1.6 + hits * 0.12 + (l.once(`by${t.id}`, () => (t.side === l.side ? l.foes : l.mine).filter((x) => !x.acted && Math.abs((x.sq % l.w) - (t.sq % l.w)) <= 4 && Math.abs(((x.sq / l.w) | 0) - ((t.sq / l.w) | 0)) <= 4).length) * 0.8); break;
    case 'immobilized': n = 2 + hits * 0.25 + l.loot(t) * COIN * 0.15; break;
    case 'slowed': n = 0.8 + hits * 0.1 + l.loot(t) * COIN * 0.08; break;
    case 'weakened': n = 0.5 + hits * 0.35; break;
    case 'blinded': n = 1 + hits * 0.35; break;
    case 'frightened': n = 0.7 + hits * 0.3; break;
    case 'silenced': n = t.powers.length ? 1.5 + hits * 0.45 : 0; break;
    case 'poisoned': case 'bleeding': case 'burning': return dot() * (has(t, c) ? 0.25 : 1);
    case 'cursed': n = 1.5; break;
    case 'hidden': n = -(1.3 + hits * 0.15); break;
    case 'invisible': n = -(2.2 + hits * 0.25); break;
    case 'knockedOut': n = t.side === l.side ? l.life(t) : l.kill(t); break;
    default: n = 1;
  }
  return has(t, c) ? 0 : n * fresh * last * (t.side === l.side ? 1 : l.taste.hex);
}

/** What a modifier gives to its holder, for one unit of it. Dice and numbers multiply it. Flags count once. */
const PER: Record<string, number> = {
  speed: 0.5, av: 1.2, ad: 0.7, shieldAv: 0.5, hpMax: 0.5, nrgMax: 0.3, apMax: 3, str: 1, dex: 1, int: 0.6, spi: 0.6, reach: 1, reachPlus: 1, range: 0.15, check: 0.35, dodge: 0.35, cast: 0.5, dmg: 1.5, bonusDice: 1.5, baseDice: 2, dieStep: 1,
  critOn: 0.8, ignoreAv: 0.6, bumpDie: 0.8, maxDie: 1.5, defAv: -0.8, defDmg: -1.2, reduce: 1.2, forcedOn: -0.3, forcedBy: 0.3, coins: COIN, costAp: -2.5, costNrg: -0.6, venom: 1.2, dropExplode: 0.4, attackMax: 0, sureDmg: 1.2, finalDmg: 1.4, heal: 0.6, reduceLoss: 0.8, luckMax: 0.5, sight: 0.2, hideDist: -0.3,
};
const FLAG: Record<string, number> = {
  speedHalve: -1.5, speedMax: -1, fly: 1.2, swim: 0.3, climb: 0.3, checkAdv: 1.5, checkDis: -1.5, checkAuto: 2, castAdv: 1.5, castDis: -1.5, critCast: 2, dmgAdv: 2, dmgDis: -2.2, noAdv: -0.8, noDis: 0.8, noCrit: -1, rerollOnes: 1, ignoreCover: 0.7, ignoreResist: 0.5,
  noChain: 1.6, defAdv: -2.2, defDis: 2.6, defCrit: -1, defNoCrit: 0.8, resist: 1.4, immune: 2, vulnerable: -2.5, untargetable: 3, cover: 1.6, noCover: -0.8, maxAd: 1.4, adAdv: 0.8, shieldAdv: 0.5, condImmune: 0.8, noAct: -8, noReact: -1.6, noMove: -2.5, noShift: -0.7, noHeal: -1.6, noPower: -2.5, noAttack: -5,
  noHide: -0.4, noForced: 0.4, noProne: 0.4, noReflex: 0.8, noProvoke: 0.8, canParry: 0.6, moveThrough: 0.5, ignoreTerrain: 0.4, ignoreHazard: 0.4, seeInvisible: 0.3, seeHidden: 0.4, stayHidden: 1.5, hideAnywhere: 1.2, condWard: 1.5, condSkip: 0.8, noAiSteps: -1.5, noUse: -0.6, noGain: -0.4, light: 0.3, noRise: -1, noLose: 0.6, noRemove: 0.5, defNoRider: 0.4, noExplode: -0.8, rerollLow: 0.8, ignoreImmune: 0.3, gearOff: -2,
};
/** A rule that somebody gets, seen as a gain for its holder, for about one round. */
export function gift(l: Look, t: Unit, r: CRule, e: ECtx, depth = 0): number {
  let n = 0;
  const busy = Math.min(1, 0.35 + l.dpr(t) / 14) * (depth ? 1 : l.fights(t)), met = depth ? 1 : l.met(t);
  for (const q in r.mods) for (const m of r.mods[q as keyof typeof r.mods] ?? []) {
    const amt = m.dice ? avgDice(String(m.raw), e) : m.v ? ((): number => { try { return Number(m.v!(e)) || 0; } catch { return 1; } })() : 1;
    let v = PER[q] !== undefined ? PER[q] * amt : FLAG[q] ?? 0.2;
    // Attack modifiers pay once for each attack: about two in a round, unless they are used up by the first.
    if (/^(dmg|bonusDice|baseDice|venom|dmgAdv|dmgDis|ignoreAv|critOn|noChain|sureDmg|finalDmg|rerollLow)/.test(q)) v *= busy * (m.once ? 1 : 1.7);
    else if (/^(av|ad|shieldA|reduce|resist|immune|def|untargetable|cover|vulnerable|dodge|maxAd|noCover)/.test(q)) v *= met;
    if (q === 'speedMax' && amt <= 0) v = -2.5;
    n += v;
  }
  for (const a of r.aura) n += gift(l, t, a.rule, e, depth + 1) * (a.who === 'enemy' ? -1.2 : 1.2);
  if (depth < 2) for (const t2 of r.on) { const ops = C.progs.get(t2.prog) ?? []; for (const o of ops) { const x = o as unknown as Record<string, unknown>; const own = x.to === 'self' || x.who === 'self'; if (o.op === 'damage' || o.op === 'lose') n += avgDice(o.roll, e) * (own ? -0.8 : 0.7) * (t2.once ? 0.8 : 1.2); else if (o.op === 'heal') n += avgDice(o.roll, e) * 0.6; else if (o.op === 'thp') n += avgDice(o.n, e) * 0.4; else if (o.op === 'cond') n += own === NEGATIVE.has(o.c as CondName) ? -1 : 1; else n += 0.3; } }
  if (r.acts.length) n += 1;
  if (r.reacts.length) n += 1;
  return n;
}
const LASTS: Record<string, number> = { roundEnd: 0.8, adventure: 1.8, actEnd: 0.7 };
const lasts = (l: Look, t: Unit, until: unknown): number => { const w = typeof until === 'string' ? until : until === undefined ? 'roundEnd' : 'other', n = LASTS[w] ?? 1; return w === 'roundEnd' && t.acted && t.kind !== 'monster' ? n * 0.6 : Math.min(n, l.left + 0.8); };

/** The squares that a zone would cover: by its shape around the point that was chosen, or whatever the declaration covers. */
function laid(l: Look, u: Unit, o: { shape?: Record<string, unknown> }, x: Ctx): number[] {
  const sel = x.sel?.find((y) => y.sq?.length || y.at !== undefined), at = sel?.sq?.[0] ?? sel?.at ?? u.sq, n = Number(o.shape?.aura ?? o.shape?.burst ?? NaN), cells = x.names?.cells as number[] | undefined;
  if (!o.shape && cells?.length) return cells;
  const r = Number.isFinite(n) ? n * 2 + 1 : 0, out: number[] = [];
  if (at < 0) return out;
  for (let q = 0; q < l.g.n; q++) if (q === at || distHalf(l.w, at, 1, q, 1) <= r) out.push(q);
  return out;
}
/** Is most of that ground under the same thing already? */
function again(l: Look, name: string, light: boolean, ground: readonly number[]): boolean {
  if (!ground.length) return false;
  for (const z of l.s.zones) if (light ? z.light : name !== '' && z.name === name) { const c = new Set(zoneCells(l.s, z)); if (ground.filter((q) => c.has(q)).length >= ground.length * 0.6) return true; }
  return false;
}
/** What light is worth there: something where it is dark and somebody of the enemy stands in it, or one of ours who will meet one. */
function lit(l: Look, ground: readonly number[]): number {
  const m = darkMap(l.s), dark = m ? ground.filter((q) => m[q]) : [];
  if (!dark.length) return 0;
  const c = new Set(dark);
  return l.foes.some((f) => !f.still && c.has(f.sq)) ? 1.5 : 0;
}

export interface Told { v: number; /** Expected damage to enemies, and the chance that somebody of them falls. */ harm: number; ko: number }

/**
 * Follows a program as it would run now. `src` is what the engine would make of it (mockPower). Checks count with their chances, and choices with the
 * best of what they offer.
 */
export function effect(l: Look, u0: Unit, prog: string, c0: Ctx, src: Src, s: State = l.s): Told {
  const u = s.units[u0.id], g = probe(s), out: Told = { v: 0, harm: 0, ko: 0 }, saves = new Map<Uid, number>(), spell = src.k === 'power' || src.k === 'scroll';
  const e = (x: Ctx): ECtx => ({ ...lookCtx(s, x), src });
  const who = (x: Ctx, w: string | undefined): Unit[] => { if (!w) return []; try { return resolveWho(g, x, w, undefined, reachOf(C.progs.get(prog) ?? [])).map((i) => s.units[i]).filter((t) => t && (t.at === 'in' || t.at === 'swallowed')); } catch { return []; } };
  const ok = (x: Ctx, cond: string | undefined, t?: Uid): boolean => { if (!cond) return true; try { return !!test(cond, e(t === undefined ? x : { ...x, tgt: t })); } catch { return true; } };
  /** Good for us when it is good for one of ours, and the other way round. */
  const side = (t: Unit): number => (t.side === l.side ? 1 : -1);
  const run = (path: string, x: Ctx, p: number, depth: number): number => {
    let v = 0;
    const ops = C.progs.get(path) ?? [];
    ops.forEach((o: Op, i) => { v += one(o, `${path}.${i}`, x, p, depth); });
    return v;
  };
  const one = (o: Op, at: string, x: Ctx, p: number, depth: number): number => {
    if (depth > 6 || p < 0.01) return 0;
    const anyIf = (o as { if?: string }).if;
    switch (o.op) {
      case 'damage': {
        let v = 0;
        for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) {
          const y = e({ ...x, tgt: t.id });
          try {
            let type: DmgType; try { type = (/^[a-z]+$/.test(o.type) ? o.type : String(compile(o.type)(y))) as DmgType; } catch { type = src.types[0] ?? 'blunt'; }
            const r = terms(o.roll, type, y);
            for (const a of o.also ?? []) { const z = terms(a.roll, a.type, y); r.base.push(...z.base); r.flat.push(...z.flat); }
            const d = harmOdds(s, { u: src.by, sid: -1, tgt: t.id, base: r.base, flat: r.flat, adv: src.v?.hid ? ['Hidden'] : [], dis: [], noTm: true, traits: [], why: '', ...(spell ? {} : { bare: true, noCrit: true }) }, src, t, { ...(o.half ? { save: saves.get(t.id) ?? 0.5 } : {}), ...(o.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }) });
            const pmf = Array.from(d.dist);
            if (t.side === l.side) v -= l.wound(t, pmf) * p; else { v += l.blow(t, pmf) * p; out.harm += d.avg * p; out.ko = Math.max(out.ko, d.ko * p); }
          } catch { v -= side(t) * 2 * p; }
        }
        return v;
      }
      case 'extra': return 2 * p;
      case 'lose': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { const n = avgDice(o.roll, e({ ...x, tgt: t.id })); v += t.side === l.side ? -n * l.hurt(t) - (n >= t.hp ? l.life(t) : 0) : l.blow(t, [...new Array(Math.max(0, Math.round(n))).fill(0), 1]); } return v * p; }
      case 'heal': {
        let v = 0;
        for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { if (canHeal(s, t, u.id)) continue; const n = Math.min(avgDice(o.roll, e({ ...x, tgt: t.id })), t.hpMax - Math.max(0, t.hp)); if (n <= 0 || (t.hp > 0 && t.hpMax - t.hp < avgDice(o.roll, e({ ...x, tgt: t.id })) / 2)) continue; const low = t.hp / Math.max(1, t.hpMax); v += side(t) * (n * (low < 0.35 ? 1.3 : low < 0.6 ? 0.95 : 0.6) + (t.hp <= 0 ? l.life(t) * (l.left > 0 || !t.acted ? 0.75 : 0.25) : l.danger(t, t.sq).all >= t.hp ? 4 : 0)); }
        return v * p;
      }
      case 'thp': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { const n = Math.max(0, avgDice(o.n, e({ ...x, tgt: t.id })) - t.thp), d = t.side === l.side && t.sq >= 0 ? l.danger(t, t.sq).all : 6; v += side(t) * Math.min(n, 1 + d) * 0.6; } return v * p; }
      case 'cond': {
        let v = 0, c: string = o.c;
        if (!/^[a-zA-Z]+$/.test(c)) try { c = String(compile(c)(e(x))); } catch { c = 'slowed'; }
        for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { let no: string | null = null; try { no = condBlocked(s, t, c as CondName, u.id, src); } catch { no = null; } if (!no) v -= side(t) * burden(l, t, c, o.d ?? 0); }
        return v * p;
      }
      case 'uncond': {
        let v = 0;
        for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) {
          const want = o.c === 'negative' || o.c === 'any' ? null : Array.isArray(o.c) ? o.c : [o.c];
          let left = o.n === undefined ? 99 : Math.max(1, avgDice(o.n, e(x)));
          for (const k of t.cond) if ((want ? want.includes(k.c) : NEGATIVE.has(k.c)) && left-- > 0) { const w = { ...t, cond: t.cond.filter((z) => z !== k) }; v += side(t) * burden(l, w, k.c, k.d ?? 0); }
        }
        return v * p;
      }
      case 'push': case 'pull': case 'slide': { const g2 = G2(s); let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { let bad = 0; for (let k = 0; k < 9; k++) { const q = t.sq + ((k % 3) - 1) + (((k / 3) | 0) - 1) * l.w; if (q >= 0 && q < g2.n && g2.tags[q] & (TAG.dangerous | TAG.pit)) bad = 1; } v += t.side === l.side ? (o.op === 'slide' ? 0.6 : -0.6) : 0.9 + bad * 5 + l.loot(t) * 0.3; } return v * p; }
      case 'shift': case 'move': { let v = 0; for (const t of who(x, o.who).filter((z) => ok(x, o.if, z.id))) v += side(t) * (t.id === u.id && l.hops.has(t.id) ? l.hops.get(t.id)!(avgDice(o.d, e(x)), true) * 0.9 : t.acted ? 0.4 : 1.1); return v * p; }
      case 'teleport': { let v = 0; for (const t of who(x, o.who).filter((z) => ok(x, anyIf, z.id))) v += side(t) * (t.id === u.id && l.hops.has(t.id) ? l.hops.get(t.id)!(avgDice(o.d, e(x)), false) * 0.95 : 1.6); return v * p; }
      case 'halt': return 1 * p;
      case 'attack': {
        const by = who(x, o.who)[0], n = Math.max(1, avgDice(o.count ?? 1, e(x)));
        if (!by) return 0;
        const l1 = o.at === 'choose' ? (by.side === l.side ? l.foes : l.mine).filter((t) => l.arms(by).some((a) => a.how === 'melee' ? Math.max(Math.abs((t.sq % l.w) - (by.sq % l.w)), Math.abs(((t.sq / l.w) | 0) - ((by.sq / l.w) | 0))) <= a.reach + (t.sz > 1 ? 1 : 0) : true)) : who(x, o.at);
        let best = 0;
        for (const t of l1.slice(0, 6)) for (const a of l.arms(by)) { if (a.power || (o.how === 'melee' && a.how !== 'melee') || (o.how === 'ranged' && a.how === 'melee')) continue; const h = l.hit(a, t, (o.adv ? 1 : 0) - (o.dis ? 1 : 0)); best = Math.max(best, t.side === l.side ? l.wound(t, h) : l.blow(t, h)); }
        return best * (by.side === l.side ? 1 : -1) * (1 + (n - 1) * 0.8) * p;
      }
      case 'grant': {
        const r = C.rules.get(typeof o.rule === 'string' ? o.rule : `${at}.rule`);
        if (!r) return 0;
        let v = 0;
        for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { if (t.rules.some((y) => y.r === r.path)) continue; v += side(t) * gift(l, t, r, e({ ...x, tgt: t.id })) * lasts(l, t, o.until); }
        return v * p;
      }
      case 'coat': { const r = o.rule === undefined ? C.rules.get(src.ent) ?? null : C.rules.get(typeof o.rule === 'string' ? o.rule : `${at}.rule`); return (r ? Math.max(1, gift(l, u, r, e(x))) : 2) * p * (l.left > 0 ? 1 : 0.7); }
      case 'zone': case 'terrain': case 'area': case 'weather': {
        // An area only says where the rest happens.
        if (o.op === 'area') return 0;
        if (o.op === 'weather') return 0.8 * p;
        const r = o.op === 'zone' ? C.rules.get(`${at}.rule`) ?? null : null, cells = new Set((x.names?.cells as number[] | undefined) ?? []);
        const ground = laid(l, u, o as { shape?: Record<string, unknown> }, x);
        // What lies or burns there already is not laid a second time, and nobody needs light where it is not dark.
        if (o.op === 'zone' && again(l, o.name ?? '', !!o.light, ground)) return 0;
        if (o.op === 'zone' && o.light) return lit(l, ground) * p;
        // Ground matters to whoever may come there soon.
        const met = [...l.foes].some((f) => !f.still && (f.kind !== 'monster' || l.s.groups[f.group - 1]?.awake) && ground.some((q) => distHalf(l.w, f.sq, f.sz, q, 1) <= 16)), climb = o.op === 'terrain' || (!!r && !r.on.length && !r.aura.length && Object.keys(r.mods).every((q) => q === 'climbFree'));
        let v = !met || climb ? 0 : 0.8;
        if (r) for (const t of [...l.foes, ...l.mine]) { if (!cells.has(t.sq) && !(o.op === 'zone' && o.at !== 'area' && o.at !== 'point' && t.id === u.id)) continue; v += side(t) * gift(l, t, { ...r, on: [] }, e({ ...x, tgt: t.id })) * 0.9; for (const h of r.on) for (const y of C.progs.get(h.prog) ?? []) if (y.op === 'damage' || y.op === 'lose') v -= side(t) * avgDice(y.roll, e(x)) * 1.1; }
        return v * p;
      }
      case 'ap': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { const n = avgDice(o.n, e(x)); v += side(t) * n * (t.kind === 'monster' ? 2 : t.acted && t.id !== u.id ? 0.8 : AP); } return v * p; }
      case 'nrg': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { const n = avgDice(o.n, e(x)); v += side(t) * (n > 0 ? Math.min(n, t.nrgMax - t.nrg) : Math.max(n, -t.nrg)) * NRG; } return v * p; }
      case 'luck': { let v = 0; for (const t of who(x, o.to)) v += side(t) * Math.min(avgDice(o.n, e(x)), t.luckMax - t.luck) * LUCK; return v * p; }
      case 'summon': return (3 + Math.min(3, l.left) * 1.5) * Math.max(1, avgDice(o.n ?? 1, e(x))) * p;
      case 'remove': { let v = 0; for (const t of who(x, o.who).filter((z) => ok(x, o.if, z.id))) v -= side(t) * (o.how === 'banished' ? 2 + l.dpr(t) : t.side === l.side ? l.life(t) : l.kill(t)); return v * p; }
      case 'check': {
        let v = 0;
        for (const t of who(x, o.who).filter((z) => ok(x, o.if, z.id))) {
          let q = 0.5;
          try { q = checkOdds(g, { u: t.id, ab: o.ab === 'cast' ? 'INT' : o.ab === 'best' ? ['STR', 'DEX', 'INT', 'SPI'] : o.ab, kind: 'check', why: '', against: o.against, ...(o.tn !== undefined ? { tn: avgDice(o.tn, e({ ...x, tgt: t.id })) } : {}), ...(o.adv && ok(x, o.adv, t.id) ? { adv: ['rule'] } : {}), ...(o.dis && ok(x, o.dis, t.id) ? { dis: ['rule'] } : {}) }) / 400; } catch { /* half and half */ }
          saves.set(t.id, q);
          const z = { ...x, tgt: t.id };
          if (o.pass) v += run(`${at}.pass`, z, p * q, depth + 1);
          if (o.fail) v += run(`${at}.fail`, z, p * (1 - q), depth + 1);
        }
        return v;
      }
      case 'if': return ok(x, o.if) ? run(`${at}.then`, x, p, depth + 1) : o.else ? run(`${at}.else`, x, p, depth + 1) : 0;
      case 'each': { let v = 0; for (const t of (o.own ? split(o.of, '+') : [o.of]).flatMap((w) => who(x, w)).filter((z) => ok(x, o.if, z.id))) v += run(`${at}.do`, { ...x, tgt: t.id, it: t.id, ...(o.own ? { names: { ...x.names, i: 1, share: 0 } } : {}) }, p, depth + 1); return v; }
      case 'repeat': return run(`${at}.do`, x, p, depth + 1) * Math.max(1, Math.min(6, avgDice(o.n, e(x))));
      case 'choose': { let best = -99; o.opts.forEach((y, j) => { if (ok(x, y.if)) best = Math.max(best, run(`${at}.opts.${j}`, x, p, depth + 1)); }); return best === -99 ? 0 : best; }
      case 'may': return ok(x, o.if) ? Math.max(0, run(`${at}.do`, x, p, depth + 1) - ((o.cost?.ap ?? 0) * AP + (o.cost?.nrg ?? 0) * NRG) * p) : 0;
      case 'pickUnits': case 'pickSquare': case 'pickArea': case 'set': case 'use': case 'note': case 'revoke': return 0;
      case 'table': { let v = 0; for (let j = 0; j < o.rows.length; j++) v += (run(`${at}.rows.${j}`, x, p, depth + 1) * (o.rows[j][1] - o.rows[j][0] + 1)) / o.die; return v; }
      case 'endAct': { let v = 0; for (const t of who(x, o.who)) v -= side(t) * (t.acted ? 0.2 : 1 + l.dpr(t) * 0.7); return v * p; }
      case 'extraAct': { let v = 0; for (const t of who(x, o.who)) v += side(t) * l.dpr(t) * 0.8; return v * p; }
      case 'shake': { let v = 0; for (const t of who(x, o.to)) v -= side(t) * (0.5 + l.dpr(t) * 0.3); return v * p; }
      case 'coins': return (o.to === 'rival' ? -1 : 1) * avgDice(o.n, e(x)) * COIN * p;
      case 'treasure': return 2.5 * COIN * p;
      case 'item': return 1.5 * p;
      case 'claim': return 2 * p + run(`${at}.do`, x, p, depth + 1);
      case 'hide': { let v = 0; for (const t of who(x, o.who)) v -= side(t) * burden(l, t, 'hidden'); return v * p; }
      case 'survive': return 5 * p;
      case 'mitigate': return (o.n === 'all' ? 5 : Math.min(8, avgDice(o.n, e(x)))) * 0.8 * p;
      case 'divert': return 3 * p;
      case 'reroll': case 'pardon': return 2 * p;
      case 'dispel': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) { let n = 0; for (const y of t.rules) { const r = C.rules.get(y.r); if (r && y.until && y.own !== t.id) n = Math.min(n, side(t) * gift(l, t, r, e({ ...x, tgt: t.id }))); else if (r && y.until && t.side !== l.side) n = Math.min(n, -gift(l, t, r, e({ ...x, tgt: t.id }))); } v -= n; } return (v + (o.within !== undefined ? 0.6 : 0)) * p; }
      case 'form': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) v += side(t) * (2.5 + Math.min(3, l.left) * 1.2) * (l.foes.some((f) => (f.kind !== 'monster' || l.s.groups[f.group - 1]?.awake) && distHalf(l.w, f.sq, f.sz, t.sq, t.sz) <= 30) ? 1 : 0.1); return v * p; }
      case 'cast': return ok(x, o.if) ? Math.max(1, l.dpr(u) * 0.35) * p : 0;
      case 'wound': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) v -= side(t) * Math.sign(avgDice(o.n ?? 1, e({ ...x, tgt: t.id }))) * 6; return v * p; }
      case 'raise': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) v += side(t) * (t.side === l.side ? l.life(t) : 12) * 0.9; return v * p; }
      case 'nowound': return 3 * p;
      case 'cv': { let v = 0; for (const t of who(x, o.to).filter((z) => ok(x, o.if, z.id))) v += (avgDice(o.v, e({ ...x, tgt: t.id })) - (t.mon?.cv ?? 0)) * COIN * 0.5; return v * p; }
      case 'control': { let v = 0; for (const t of who(x, o.who).filter((z) => ok(x, o.if, z.id))) v += (o.off ? -0.5 : 1) * (l.kill(t) + l.dpr(t) * Math.min(3, l.left + 0.5) * 0.6); return v * p; }
      case 'still': { let v = 0; for (const t of who(x, o.who).filter((z) => ok(x, o.if, z.id))) v -= side(t) * (o.off ? -1 : 1) * (t.side === l.side ? l.life(t) : l.kill(t)) * 0.4; return v * p; }
      case 'wake': return -1 * p;
      case 'arrive': return -2 * p;
      case 'escort': return o.with === undefined ? -0.5 * p : 1.5 * p;
      case 'party': return ok(x, o.if) ? run(`${at}.do`, x, p, depth + 1) * (/rival|loser|winner/.test(String(o.side)) ? 0 : 1) : 0;
      case 'object': return o.how === 'place' ? (o.kind === 'light' ? lit(l, laid(l, u, { shape: { aura: 3 } }, x)) * p : 0.3 * p) : o.how === 'drop' ? -1 * p : o.how === 'break' || o.how === 'remove' ? 0.3 * p : 0.8 * p;
      case 'back': { let v = 0; for (const t of who(x, o.who)) v += side(t) * l.dpr(t) * 0.5; return v * p; }
      case 'endZone': case 'ring': case 'tally': case 'spend': case 'place': case 'hostile': return 0.3 * p;
      case 'approach': case 'strike': case 'ability': return 1.5 * p;
      default: return 0.4 * p;
    }
  };
  out.v = run(prog, c0, 1, 0);
  return out;
}
