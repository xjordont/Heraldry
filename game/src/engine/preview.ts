// What a declaration would do, before anyone commits to it: squares, combatants, exact chances, and plain warnings.
import type { Preview } from './api.ts';
import { castAbility, castCost, castCover, castCtx, access, info, isScroll, specsOf, actCtx, actPath, holderOf, tougher, echoed } from './cast.ts';
import { C } from './content.ts';
import { compile, dice, num, test, type ECtx } from './expr.ts';
import { ctx, reactOptions, checkOdds, type Ctx, type CheckArgs } from './flow.ts';
import { objCtx, pathInfo, probe, tripWeapons } from './legal.ts';
import { AHEAD, answering, attackOdds, announced, bled, blow, declared, either, FALLS, harmOdds, holds, mockSrc, needOf, riders, rolled, struck, summary, UNHURT, type Hold, type Odds, type SoakOpts, type Toll } from './odds.ts';
import { checkOf, scan, setName } from './ops.ts';
import { aimView, attackRoll, hides } from './attack.ts';
import { BANDAGE, tripFacts } from './battle.ts';
import { amount, asks, flag, hasCond, lurking, mods, price } from './query.ts';
import { pool, terms } from './roll.ts';
import { covered, on, unitsAt } from './space.ts';
import { foretell, hiddenHelp, place, reached } from './cast.ts';
import { shares } from './spells.ts';
import { split } from './who.ts';
import { lookCtx, rangeOfSpec, reachOf, resolveWho } from './target.ts';
import { canHeal, condBlocked, freeAp, isAlly, isEnemy, risen } from './unit.ts';
import { whatOf } from './facts.ts';
import { NEGATIVE, type ActionDecl, type CondName, type DmgType, type Op, type Sel, type Src, type State, type TargetSpec, type Uid, type Unit } from './types.ts';

type Row = Preview['odds'][0];
const row = (u: Uid, o: Odds, cover?: boolean): Row => ({ u, avg: o.avg, lo: o.lo, hi: o.hi, ko: o.ko, none: o.none, ...(o.crit ? { crit: o.crit } : {}), ...(cover ? { cover } : {}) });

/** A Source for a Power, scroll, or ability that has not been declared. */
export function mockPower(s: State, u: Unit, id: string, k: Src['k'], specs: TargetSpec[], r: { tg: Uid[]; aff: Uid[] }, prog: string, c: Ctx): Src {
  const x = k === 'power' || k === 'scroll' ? info(id) : null, sc = scan(prog), area = specs.some((t) => t.t === 'area'), first = specs.find((t) => t.t === 'unit' || t.t === 'point' || t.t === 'square'), melee = !area && first?.range === 'melee', far = first?.t === 'unit' ? rangeOfSpec(s, u, first, c) : null;
  const src = { id: -9, k, by: u.id, ent: id, name: x?.name ?? C.name(id), side: u.side, harmful: sc.harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && !!first, ...(x ? { tier: x.tier, trad: x.trad } : {}), types: [], tg: [...r.tg], aff: [...r.aff], reacted: [], protectedUnits: [], rx: [], pool: {}, dodged: {}, ward: [], opened: [], dealt: {}, ...(sc.allChecked ? { noDodge: true } : {}), v: { prog, ...lurking(u), ...(c.opts ? { opts: c.opts } : {}), ...(typeof far === 'number' ? { far } : {}) } } as unknown as Src;
  foretell(s, u, src, [prog, x ? C.powers.get(id)?.emp[c.emp ?? -1]?.prog : null], c);
  return src;
}

export type Harm = Map<Uid, Toll>;
export interface HarmOpts {
  /** What stands between a roll and each combatant: Reactions that have been declared, or could be. */
  guard?: (t: Uid) => SoakOpts;
  /** The chance that a Critical Cast adds a base die to the first damage roll (8.2). */
  crit?: number;
  /** Adds to what is there. */
  out?: Harm;
  /** Collects the first Check that each target has to make. */
  tests?: NonNullable<Preview['tests']>;
  /** The chance that the program runs at all. */
  p?: number;
}
/** Expected damage of a program to each combatant, followed through Checks and conditions as they stand now. */
export function harmOf(s: State, u: Unit, prog: string, c: Ctx, src: Src, h: HarmOpts = {}): Harm {
  const out: Harm = h.out ?? new Map(), saves = new Map<Uid, number>(), keeps = new Map<string, Hold>();
  // What another rule does inside an attack or a Power is no roll of that attack or Power (3074, 4419).
  const root = c.ent ?? prog.split('#')[0], rider = src.k === 'attack' || src.k === 'riposte' || src.ent !== root;
  let g = probe(s), die = h.crit ?? 0, last: Uid[] | null = null;
  /** What answers the first roll of a Source may have answered it for good, so the next one is asked about as things are then. */
  const again = (): void => {
    const z = last && !rider && answering(s, src, last) ? declared(s, src, 'attackRolled', { r: 0, targets: last }) : null;
    if (last && !rider) { src = z?.src ?? { ...src, dealt: { ...src.dealt }, v: { ...src.v } }; delete src.v!.extra; for (const t of last) src.dealt[t] = Math.max(1, src.dealt[t] ?? 0); }
    if (z) { s = z.s; u = s.units[u.id]; g = probe(s); }
    last = null;
  };
  const e = (x: Ctx): ECtx => ({ ...lookCtx(s, x), src });
  const add = (out: Harm, t: Uid, o: { dist: Float64Array; crit: number }, kind: 'damage' | 'loss' | 'sure'): void => {
    const v = s.units[t], k = `${t}|${kind}`, hold = keeps.get(k) ?? (kind === 'sure' ? FALLS : holds(s, v, src, src.by, kind));
    keeps.set(k, hold);
    out.set(t, struck(out.get(t) ?? UNHURT, o.dist, needOf(v), hold, kind === 'damage' && !rider ? riders(s, src, v, false) : [], o.crit));
  };
  /** One branch or the other, never both. */
  const mix = (out: Harm, yes: Harm, no: Harm, q: number): void => { for (const t of new Set([...yes.keys(), ...no.keys()])) out.set(t, either(yes.get(t) ?? UNHURT, q, no.get(t) ?? UNHURT)); };
  const run = (path: string, x: Ctx, out: Harm): void => {
    const ops = C.progs.get(path) ?? [];
    ops.forEach((op: Op, i) => {
      const at = `${path}.${i}`, who = (w: string): Uid[] => { try { return resolveWho(g, x, w, undefined, reachOf(op)); } catch { return []; } };
      const ok = (cond: string | undefined, t?: Uid): boolean => { if (!cond) return true; try { return !!test(cond, e(t === undefined ? x : { ...x, tgt: t })); } catch { return true; } };
      switch (op.op) {
        case 'damage': {
          again();
          const l = who(op.to).filter((t) => ok(op.if, t)), spell = !rider && (src.k === 'power' || src.k === 'scroll'), sep = l.length > 1 && (op.sep ?? (!spell && !src.area)), crit = spell && l.length ? die : 0;
          if (crit) die = 0;
          for (const t of l) {
            const y = e({ ...x, tgt: t });
            let type: DmgType; try { type = (/^[a-z]+$/.test(op.type) ? op.type : String(compile(op.type)(y))) as DmgType; } catch { type = src.types[0] ?? 'blunt'; }
            const r = terms(op.roll, type, y);
            for (const a of op.also ?? []) { const z = terms(a.roll, a.type, y); r.base.push(...z.base); r.flat.push(...z.flat); }
            const v = s.units[t], cover = spell && !src.area && src.ranged && covered(s, u, l.length === 1 ? l : l.filter((z) => src.tg.includes(z)), Number(src.v?.far ?? 999), src);
            const one = l.length === 1 || sep, saved = saves.get(t) ?? (op.half ? (ok(op.half, t) ? 1 : 0) : 0), odds = (base: typeof r.base, bonus?: typeof r.base): Odds => harmOdds(s, { u: src.by, sid: -1, tgt: one ? t : -1, ...(one ? {} : { tgs: l }), base, flat: r.flat, adv: src.by >= 0 && hides(s, s.units[src.by], src, l) ? ['Hidden'] : [], dis: [...(cover ? ['Cover'] : []), ...(spell && src.by >= 0 && hasCond(s.units[src.by], 'weakened') ? ['Weakened'] : [])], noTm: true, traits: [], why: '', ...(bonus ? { bonus } : {}), ...(!spell ? { bare: true, noCrit: true } : op.fixed ? { fixed: true, noCrit: true } : {}) }, src, v, { ...h.guard?.(t), ...(op.half ? { save: saved } : {}), ...(op.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }), ...(rider ? { rider: true } : {}) });
            const o = odds(r.base);
            if (crit) { const b = r.base.length ? r.base.map((x, j) => (j ? x : { ...x, n: x.n + 1 })) : [{ n: 1, sides: 4, type }], y = op.fixed ? odds(r.base, b) : odds(b); for (let j = 0; j < 256; j++) o.dist[j] = (o.dist[j] ?? 0) * (1 - crit) + (y.dist[j] ?? 0) * crit; o.crit = o.crit * (1 - crit) + y.crit * crit; }
            add(out, t, o, 'damage');
          }
          if (l.length) last = l;
          return;
        }
        case 'lose': {
          for (const t of who(op.to).filter((z) => ok(op.if, z))) {
            const y = e({ ...x, tgt: t }), d = dice(op.roll), dist = d.dice.length ? rolled(d, y) : new Float64Array(256);
            if (!d.dice.length) dist[Math.max(0, Math.min(255, num(op.roll, y)))] = 1;
            add(out, t, { dist, crit: 0 }, op.sure === true ? 'sure' : 'loss');
          }
          return;
        }
        case 'check': {
          for (const t of who(op.who).filter((z) => ok(op.if, z))) {
            const k = checkOf(g, x, at, op, t, src), q = checkOdds(g, k, src) / 400, bad = op.fail?.[0];
            saves.set(t, q);
            if (h.tests && t !== u.id && !h.tests.some((y) => y.u === t)) h.tests.push({ u: t, ab: [k.ab ?? []].flat().join(' or '), fail: 1 - q, ...(bad?.op === 'cond' && condBlocked(s, s.units[t], bad.c as CondName, u.id, src, root) ? { immune: true as const } : {}) });
            const z = { ...x, tgt: t };
            const yes: Harm = new Map(out), no: Harm = new Map(out), was = die;
            if (op.pass && q > 0) run(`${at}.pass`, z, yes);
            const left = die; die = was;
            if (op.fail && q < 1) run(`${at}.fail`, z, no);
            die = left * q + die * (1 - q);
            mix(out, yes, no, q);
          }
          return;
        }
        case 'if': if (ok(op.if)) run(`${at}.then`, x, out); else if (op.else) run(`${at}.else`, x, out); return;
        case 'each': if (op.own) {
          split(op.of, '+').flatMap(who).filter((z) => ok(op.if, z)).forEach((t, i, l) => { const y = { ...x, tgt: t, it: t, names: { ...x.names, i: i + 1, share: shares(op.share === undefined ? 0 : num(op.share, e(x)), l.length)[0][i] } }; run(`${at}.do`, y, out); });
          return;
        }
        for (const t of who(op.of).filter((z) => ok(op.if, z))) run(`${at}.do`, { ...x, tgt: t, it: t }, out); return;
        default:
      }
    });
  };
  if (h.p === undefined || h.p >= 1) run(prog, c, out);
  else { const yes: Harm = new Map(out); run(prog, c, yes); mix(out, yes, new Map(out), h.p); }
  return out;
}
/** The chance of each sum of two independent amounts. */
function sum2(a: Float64Array, b: Float64Array): Float64Array { const o = new Float64Array(256); for (let i = 0; i < 256; i++) if (a[i]) for (let j = 0; j < 256; j++) if (b[j]) o[Math.min(255, i + j)] += a[i] * b[j]; return o; }
const DIE6 = Float64Array.from({ length: 256 }, (_, i) => (i > 0 && i < 7 ? 1 / 6 : 0));
type Help = Pick<Preview, 'gains' | 'lifts' | 'waste'>;
/** What a program gives back: HP, Temporary HP, and the end of conditions, for whom, and whether anybody has anything of it. `crit`: the chance of 1d6 HP more (8.2). */
export function helpOf(s: State, u: Unit, progs: (string | undefined | null)[], c: Ctx, src: Src, crit: number): Help {
  const g = probe(s), gains: NonNullable<Preview['gains']> = [], lifts: NonNullable<Preview['lifts']> = [];
  let other = false, more = crit;
  const e = (x: Ctx): ECtx => ({ ...lookCtx(s, x), src });
  /** `off`: a condition of the rule is not met, so that nothing happens there. What it could end is still worth a word. */
  const run = (path: string, x: Ctx, off = false): void => (C.progs.get(path) ?? []).forEach((op: Op, i) => {
    if (off && !['uncond', 'each', 'may', 'if'].includes(op.op)) return;
    const at = `${path}.${i}`, who = (w: string, cond?: string): Uid[] => resolveWho(g, x, w, undefined, reachOf(op)).filter((t) => !cond || !!test(cond, e({ ...x, tgt: t })));
    switch (op.op) {
      case 'heal': {
        const l = who(op.to, op.if), plus = more; if (l.length) more = 0;
        for (const t of l) {
          const v = s.units[t], room = Math.max(0, risen(s, v) - v.hp), no = canHeal(s, v, u.id);
          let d = rolled(dice(op.roll), e({ ...x, tgt: t }));
          if (asks(s, 'heal')) for (const m of mods(s, 'heal', u.id, { src, tgt: t, e: { ent: src.ent, what: whatOf(src.ent, src), trad: src.trad ?? '', tier: src.tier ?? 0 } })) { if (m.m.dice) d = sum2(d, rolled(m.m.dice, m.c)); else { const n = amount(m); d = sum2(d, Float64Array.from({ length: 256 }, (_, j) => (j === Math.max(0, n) ? 1 : 0))); } }
          if (plus > 0 && l.length === 1) { const y = sum2(d, DIE6); d = d.map((p, j) => p * (1 - plus) + y[j] * plus); }
          const got = new Float64Array(256); d.forEach((p, j) => { got[Math.min(j, room)] += p; });
          const o = summary(got, 999, 0);
          if (d[0] < 1) gains.push({ u: t, k: 'hp', avg: no ? 0 : o.avg, lo: no ? 0 : o.lo, hi: no ? 0 : o.hi, room, ...(no ? { no } : {}) }); else other = true;
        }
        return;
      }
      case 'thp': for (const t of who(op.to, op.if)) { const v = s.units[t], n = Math.max(0, num(op.n, e({ ...x, tgt: t }))), got = v.hp > 0 && !v.still && n > v.thp; if (op.set || !n) other = true; else gains.push({ u: t, k: 'thp', avg: got ? n : 0, lo: n, hi: n, room: v.thp }); } return;
      case 'uncond': {
        const want = op.c === 'negative' || op.c === 'any' ? null : [op.c].flat();
        for (const t of who(op.to, op.if)) {
          const v = s.units[t], had = (want ?? [...NEGATIVE]).filter((k) => hasCond(v, k)), was = lifts.find((y) => y.u === t);
          if (was) { was.c.push(...(want ?? had).filter((k) => !was.c.includes(k))); was.had.push(...had.filter((k) => !was.had.includes(k))); } else lifts.push({ u: t, c: [...(want ?? had)], had, ...(Number(op.n) === 1 ? { one: true as const } : {}) });
        }
        return;
      }
      case 'each': for (const t of who(op.of)) run(`${at}.do`, { ...x, tgt: t, it: t }, off || (!!op.if && !test(op.if, e({ ...x, tgt: t })))); return;
      case 'may': case 'if': { const yes = !op.if || !!test(op.if, e(x)); run(`${at}.${op.op === 'if' ? 'then' : 'do'}`, x, off || !yes); if (!yes && op.else) run(`${at}.else`, x, off); return; }
      case 'tally': return;
      default: other = true;
    }
  });
  try { for (const p of progs) if (p) run(p, c); } catch { other = true; }
  const any = gains.length + lifts.length > 0;
  return { ...(gains.length ? { gains } : {}), ...(lifts.length ? { lifts } : {}), ...(any && !other && gains.every((x) => x.avg <= 0) && lifts.every((x) => !x.had.length) ? { waste: true as const } : {}) };
}
/** The Check on which an ability of one's own hangs, and the chance to pass it before anybody has been aimed at: 'SPI' and 0.55 for Breath Weapon. */
export function ownCheck(s: State, u: Unit, act: string): { ab: string; p: number } | null {
  const a = C.acts.get(act), hit = a && selfCheck(a.prog);
  if (!hit) return null;
  const c = actCtx(s, u, a), g = probe(s), k = checkOf(g, c, hit.path, hit.op, u.id, mockPower(s, u, a.ent, 'ability', a.spec.target ?? [], { tg: [], aff: [] }, a.prog, c));
  return { ab: [k.ab ?? []].flat().join(' or '), p: checkOdds(g, k) / 400 };
}
/** The same for a rule that answers a moment, such as Determined Resolve. */
export function triggerCheck(s: State, u: Unit, ent: string): { ab: string; p: number } | null {
  const t = [...C.trigs.values()].find((x) => x.path.startsWith(`${ent}#`)), hit = t && selfCheck(t.prog);
  if (!hit) return null;
  const g = probe(s), k = checkOf(g, ctx({ self: u.id, own: u.id, ent }), hit.path, hit.op, u.id);
  return { ab: [k.ab ?? []].flat().join(' or '), p: checkOdds(g, k) / 400 };
}
/** The Check that comes before all else that a program does, except to count a use. */
function selfCheck(prog: string): { path: string; op: Extract<Op, { op: 'check' }> } | null { const l = C.progs.get(prog) ?? [], i = l.findIndex((o) => o.op !== 'tally'), op = l[i]; return op?.op === 'check' && op.who === 'self' ? { path: `${prog}.${i}`, op } : null; }
AHEAD.harm = (s, u, prog, c, src) => harmOf(s, u, prog, c, src);
AHEAD.check = (s, src, c, path, o, u) => { const g = probe(s); return checkOdds(g, checkOf(g, c, path, o, u, src ?? undefined), src ?? undefined) / 400; };
/** The HP that a Sorcery costs when its Check fails, with what other rules change about it. 0 for every other Power. */
export function bloodPrice(s: State, u: Unit, id: string, c: Ctx, src: Src | null = null): number {
  const x = info(id), more = C.powers.get(id)?.spec.blood?.add, n = x.trad === 'sorcery' ? Math.max(0, x.blood + (more === undefined ? 0 : Number(compile(more)({ ...lookCtx(s, c), src })) || 0) + Number(c.names?.blood ?? 0)) : 0;
  return n > 0 ? price(s, 'costBlood', u.id, n, 0, { src, e: { ent: id, tier: x.tier, blood: n, ok: 0 } }) : 0;
}
/** Everything that a Power does once it takes effect, with what Empower and a Critical Cast add. `crit`: the chance of the latter. `fail`: the chance that a Sorcery asks for its Blood Price, which rules may answer. */
export function powerHarm(s: State, u: Unit, id: string, emp: number, c: Ctx, src: Src, crit: number, guard?: HarmOpts['guard'], fail = 0, tests?: HarmOpts['tests']): Harm {
  const P = C.powers.get(id)!, own = !!P.crit, k = P.spec.crit ?? (src.damaging ? 'damage' : 'none'), out: Harm = new Map(), more = P.emp[emp]?.prog;
  // The Blood Price comes first.
  if (P.spec.blood?.always) fail = 1;
  const paid = fail > 0 ? bloodPrice(s, u, id, c, src) : 0;
  if (paid > 0) for (const [t, l] of bled(s, u, paid, (prog, y) => mockPower(s, u, y.ent ?? id, 'ability', [], { tg: [], aff: [] }, prog, y))) for (const h of l) { const was = out.get(t) ?? UNHURT, v = s.units[t]; out.set(t, either(blow(was, h.dist, needOf(v), holds(s, v, null, u.id, 'loss')), fail, was)); }
  harmOf(s, u, P.prog, c, src, { guard, out, tests, crit: !own && k === 'damage' ? crit : 0 });
  if (more) harmOf(s, u, more, c, src, { guard, out, tests });
  if (own && crit) harmOf(s, u, P.crit!, c, src, { guard, out, p: crit });
  return out;
}

/** The Casting Check of a Power or scroll: the chances that it passes and that it shows a natural 20, and what gives it Disadvantage. */
export function castOdds(s: State, u: Unit, id: string, src: Src, r: { emp: number; c: Ctx; specs: TargetSpec[]; sel: Sel[]; aff: Uid[]; hidden: boolean; react?: boolean }): { pass: number; crit: number; /** The chance of a natural 1. */ ones: number; dis: string[] } {
  const P = C.powers.get(id)!, x = info(id), scr = isScroll(id), g = probe(s), dis: string[] = [];
  if (tougher(s, u, P, r.emp, r.c, r.aff)) dis.push('Monster of a higher Level');
  if (scr && !access(u, x.trad, x.tier)) dis.push('No access to this Power');
  if (src.harmful && castCover(s, u, r.specs, r.sel, r.c, src)) dis.push('Cover');
  const a: CheckArgs = { u: u.id, ab: castAbility(x.trad), kind: 'cast', why: '', ent: id, ...(echoed(s, u) ? { echo: true } : {}), ...(src.id >= 0 ? { sid: src.id } : {}), ...(r.hidden ? { adv: ['Hidden'] } : {}), ...(dis.length ? { dis } : {}), aff: r.aff, against: 'cast', e: { ent: id, tier: x.tier, trad: x.trad, scroll: scr ? 1 : 0, damaging: src.damaging ? 1 : 0, harmful: src.harmful ? 1 : 0, react: r.react ? 1 : 0 } };
  return { pass: checkOdds(g, a, src) / 400, crit: checkOdds(g, { ...a, tn: 999 }, src) / 400, ones: 1 - checkOdds(g, { ...a, tn: -999, echo: false }, src) / 400, dis };
}

/** Where Cover comes from, in words: `view` of space.ts names it. */
const COVERS: Readonly<Record<string, string>> = { unit: 'somebody stands in the way', space: 'the target stands in it', rule: 'an effect gives it to the target' };
/** Everything a careful player could work out about an action. Reactions and Luck are left out of the chances. */
export function preview(s: State, id: Uid, a: ActionDecl): Preview {
  const u = s.units[id], g = probe(s), out: Preview = { cells: [], hits: [], odds: [], notes: [], reactions: [] };
  const warn = (x: string): void => { if (!out.notes.includes(x)) out.notes.push(x); };
  const hidden = (src: Src | null = null, how: string = src?.k ?? 'attack'): void => { for (const [c, kind] of [['hidden', 'attack'], ['invisible', 'invisible']] as const) if (hasCond(u, c) && !flag(s, 'stayHidden', u.id, { src, tgt: src?.tg[0] ?? -1, e: { kind, how } })) warn(`You lose ${C.name(`cond.${c}`)}.`); };
  const answers = (src: Src, w: 'declare' | 'cast' | 'resolve'): void => { for (const side of [0, 1] as const) if (side !== u.side && s.parties[side]) for (const o of reactOptions(g, src, w, side)) if (!out.reactions.some((x) => x.u === o.u && x.name === o.name)) out.reactions.push({ u: o.u, name: o.name, ap: o.ap }); };
  const danger = (sq: Uid[]): void => { for (const t of sq) if (isAlly(s, u, s.units[t]) || t === u.id) warn(`${t === u.id ? 'You are' : `${s.units[t].name} is`} in the area.`); };
  switch (a.k) {
    case 'move': case 'shift': {
      const p = pathInfo(s, u, a.k === 'shift' ? 'shift' : a.mode, a.path);
      if (!p) break;
      out.path = p;
      for (const t of p.provokes) warn(`${s.units[t].name} may answer with a Reflex Attack.`);
      for (const n of p.wakes) warn(`Wakes ${s.groups[n - 1].name}.`);
      for (const r of p.risks) warn(r);
      if (p.staysHidden === false) warn('You lose Hidden.');
      break;
    }
    case 'attack': {
      const src = mockSrc(s, u, a, a.w);
      for (const t of a.t) { const x = s.units[t], v = a.how === 'melee' ? null : aimView(s, u, x, a); out.hits.push(t); out.odds.push(row(t, attackOdds(s, u, a, x), v?.cover)); if (v?.cover) warn(`Cover: ${COVERS[v.by] ?? 'terrain is in the way'}.`); }
      // Every other reason why the dice are rolled twice, by the name that the log gives it.
      const p = [a.w, ...(a.w2 === undefined ? [] : [a.w2])].map((w) => pool(s, attackRoll(s, u, { ...a, u: u.id }, src, w), src)), both = p.some((x) => x.adv.length && x.dis.length);
      for (const x of new Set(p.flatMap((y) => y.adv))) warn(`${x}: Advantage.`);
      for (const x of new Set(p.flatMap((y) => y.dis))) if (x !== 'Multiple Attacks' && x !== 'Cover') warn(`${x}: Disadvantage.`);
      if (Number(src.v!.nth) >= 2 && [a.w, ...(a.w2 === undefined ? [] : [a.w2])].some((w) => pool(s, attackRoll(s, u, { ...a, u: u.id }, src, w), src).dis.includes('Multiple Attacks'))) warn('Multiple Attacks: Disadvantage.');
      if (both) warn('Advantage and Disadvantage cancel.');
      // What raises or lowers the number without a word on the map: by the name of its rule, once.
      const adds = new Map<string, string>(), sign = (n: number): string => (n < 0 ? `-${-n}` : `+${n}`);
      for (const y of p) { for (const f of y.flat) if (f.why && !/^(STR|DEX|INT|SPI|Enchanted .*)$/.test(f.why)) adds.set(f.why, sign(f.n)); for (const b of y.bonus) if (b.why) adds.set(b.why, `+${b.n}d${b.sides}`); for (const b of y.minus) adds.set(b.why, `-${b.n}d${b.sides}`); }
      // What an ally adds once the attack is declared is in the chances already.
      const z = announced(s, u, a);
      if (z?.gave.size) { const flat = pool(z.s, attackRoll(z.s, z.s.units[u.id], { ...a, u: u.id }, z.src, a.w), z.src).flat; for (const [why, does] of z.gave) { const f = flat.find((x) => x.why === why); adds.set(why, f ? sign(f.n) : does); } }
      if (adds.size) out.adds = [...adds].map(([why, n]) => ({ why, n }));
      if (src.ranged) for (const x of s.units) if (on(x) && x.hp > 0 && isEnemy(s, u, x) && x.kind !== 'monster' && freeAp(x) > 0 && Math.abs(x.sq - u.sq) <= s.map.w + 1 && reactOptions(g, src, 'declare', x.side).some((o) => o.u === x.id && o.path === 'react.reflex-attack')) warn(`${x.name} may answer with a Reflex Attack.`);
      hidden(src); answers(src, 'declare');
      break;
    }
    case 'power': case 'scroll': {
      const pid = a.k === 'power' ? a.p : u.items[a.i].e, P = C.powers.get(pid);
      if (!P) break;
      const emp = a.k === 'power' ? a.emp ?? -1 : -1, c = castCtx(pid, u, emp, a.opts), specs = specsOf(P.spec, emp), x = info(pid);
      for (const k in c.names ?? {}) if (typeof c.names![k] === 'string') c.names![k] = compile(c.names![k])(lookCtx(s, c));
      spread(s, u, specs, a.sel, c, out, danger);
      const src = mockPower(s, u, pid, isScroll(pid) ? 'scroll' : 'power', specs, { tg: out.tg ?? [], aff: out.hits }, P.prog, c);
      // What answers the declaration comes before the Casting Check, and may do anything.
      const ready = declared(s, src, 'castDeclared', { tier: x.tier, trad: x.trad, kind: pid }), s1 = ready?.s ?? s, u1 = s1.units[id], src1 = ready?.src ?? src;
      const harmful = P.spec.harmful ?? src.harmful, k = castOdds(s1, u1, pid, { ...src1, harmful }, { emp, c, specs, sel: a.sel, aff: out.hits, hidden: hiddenHelp(s, u, harmful, [P.prog, P.emp[emp]?.prog], true) === 2 }), free = x.trad === 'sorcery';
      out.check = k.pass;
      const tests: NonNullable<Preview['tests']> = [];
      if (free) { const n = bloodPrice(s1, u1, pid, c, src1); out.blood = { n, p: P.spec.blood?.always ? 1 : 1 - k.pass, back: k.ones, crit: k.crit }; }
      for (const d of k.dis) warn(`${d}: Disadvantage on the Casting Check.`);
      // If it takes effect, which a Sorcery does whatever the Check shows.
      for (const [t, h] of powerHarm(s1, u1, pid, emp, c, src1, free || !k.pass ? k.crit : k.crit / k.pass, undefined, 1 - k.pass, tests)) { out.odds.push(row(t, summary(h.dist, needOf(s.units[t]), h.crit, h.ko), src.ranged && covered(s, u, [t], Number(src.v?.far ?? 999), src))); }
      if (tests.length) out.tests = tests;
      const crits = P.spec.crit ?? (P.crit || src1.damaging ? 'none' : 'heal');
      if (!src.harmful || src.damaging) Object.assign(out, helpOf(s1, u1, [P.prog, P.emp[emp]?.prog], c, src1, crits === 'heal' && k.pass ? (free ? k.crit : k.crit / k.pass) : 0));
      if (src.harmful) { hidden(src); answers(src, 'cast'); answers(src, 'declare'); }
      void castCost;
      break;
    }
    case 'ability': case 'item': {
      const act = a.k === 'item' ? C.uses.get(u.items[a.i].e) : C.acts.get(actPath(a.r)), of = a.k === 'ability' ? holderOf(a.r) : -1;
      if (!act) break;
      const c = actCtx(s, u, act, a.opts, a.k === 'item' ? a.i : undefined, of), specs = act.spec.target ?? [];
      spread(s, u, specs, a.sel, c, out, danger);
      const src = mockPower(s, u, act.ent, a.k, specs, { tg: out.tg ?? [], aff: out.hits }, act.prog, c);
      for (const [t, h] of harmOf(s, u, act.prog, c, src)) out.odds.push(row(t, summary(h.dist, needOf(s.units[t]), h.crit, h.ko)));
      if (src.harmful) { hidden(src); answers(src, 'declare'); }
      const own = selfCheck(act.prog);
      if (own) out.check = checkOdds(g, checkOf(g, c, own.path, own.op, u.id, act.spec.interact || of >= 0 ? undefined : src)) / 400;
      if (!src.harmful || src.damaging) Object.assign(out, helpOf(s, u, [act.prog], c, src, 0));
      break;
    }
    case 'push': case 'trip': out.hits.push(a.t); out.check = checkOdds(g, { u: u.id, ab: a.k === 'push' ? 'STR' : a.ab, kind: a.k, why: '', vs: a.t, dis: [a.k], ...(a.k === 'trip' ? { e: tripFacts(a.w) } : {}) }) / 400; hidden(null, a.k); void tripWeapons; break;
    case 'spot': out.hits.push(a.t); out.check = checkOdds(g, { u: u.id, ab: ['INT', 'SPI'], kind: 'spot', why: '', sight: true, vs: a.t }) / 400; break;
    case 'bandage': out.hits.push(a.t); out.check = checkOdds(g, { u: u.id, kind: 'interact', why: '', vs: a.t, ...BANDAGE }) / 400; break;
    case 'wake': out.hits.push(a.t); break;
    case 'interact': {
      const act = C.acts.get(a.how), o = s.objs.find((x) => x.id === a.o), op = act && C.progs.get(act.prog)?.[0];
      if (op?.op === 'check' && o) out.check = checkOdds(g, checkOf(g, objCtx(s, u, o, act!), `${act!.prog}.0`, op, u.id)) / 400;
      break;
    }
    default:
  }
  return out;
}
function spread(s: State, u: Unit, specs: TargetSpec[], sel: Sel[], c: Ctx, out: Preview, danger: (l: Uid[]) => void): void {
  const r = reached(s, u, specs, sel, c);
  place(c, r); c.sel = sel;
  out.cells = r.cells ?? []; out.hits = r.aff; out.tg = r.tg;
  if (r.area.length) danger(specs.some((t) => t.t === 'area' && (t.hits === undefined || t.hits === 'any' || t.hits === 'other')) ? r.area.filter((x) => unitsAt(s, r.cells ?? []).includes(x)) : []);
}
export { ctx };
