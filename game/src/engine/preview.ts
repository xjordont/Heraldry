// What a declaration would do, before anyone commits to it: squares, combatants, exact chances, and plain warnings.
import type { Preview } from './api.ts';
import { castAbility, castCost, castCover, castCtx, access, info, isScroll, specsOf, actCtx, actPath, holderOf, tougher } from './cast.ts';
import { C } from './content.ts';
import { compile, dice, num, test, type ECtx } from './expr.ts';
import { ctx, reactOptions, checkOdds, type Ctx, type CheckArgs } from './flow.ts';
import { objCtx, pathInfo, probe, tripWeapons } from './legal.ts';
import { attackOdds, harmOdds, mockSrc, rolled, summary, type Odds, type SoakOpts } from './odds.ts';
import { checkOf, scan, setName } from './ops.ts';
import { aimView, hides } from './attack.ts';
import { BANDAGE, tripFacts } from './battle.ts';
import { flag, hasCond, lurking } from './query.ts';
import { terms } from './roll.ts';
import { covered, on, unitsAt } from './space.ts';
import { foretell, hiddenHelp, place, reached } from './cast.ts';
import { shares } from './spells.ts';
import { split } from './who.ts';
import { lookCtx, rangeOfSpec, resolveWho } from './target.ts';
import { freeAp, isAlly, isEnemy } from './unit.ts';
import type { ActionDecl, DmgType, Op, Sel, Src, State, TargetSpec, Uid, Unit } from './types.ts';

type Row = Preview['odds'][0];
const row = (u: Uid, o: Odds, cover?: boolean): Row => ({ u, avg: Math.round(o.avg * 10) / 10, lo: o.lo, hi: o.hi, ko: o.ko, none: o.none, ...(o.crit ? { crit: o.crit } : {}), ...(cover ? { cover } : {}) });

/** A Source for a Power, scroll, or ability that has not been declared. */
export function mockPower(s: State, u: Unit, id: string, k: Src['k'], specs: TargetSpec[], r: { tg: Uid[]; aff: Uid[] }, prog: string, c: Ctx): Src {
  const x = k === 'power' || k === 'scroll' ? info(id) : null, sc = scan(prog), area = specs.some((t) => t.t === 'area'), first = specs.find((t) => t.t === 'unit' || t.t === 'point' || t.t === 'square'), melee = !area && first?.range === 'melee', far = first?.t === 'unit' ? rangeOfSpec(s, u, first, c) : null;
  const src = { id: -9, k, by: u.id, ent: id, name: x?.name ?? C.name(id), side: u.side, harmful: sc.harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && !!first, ...(x ? { tier: x.tier, trad: x.trad } : {}), types: [], tg: [...r.tg], aff: [...r.aff], reacted: [], protectedUnits: [], rx: [], pool: {}, dodged: {}, ward: [], opened: [], dealt: {}, ...(sc.allChecked ? { noDodge: true } : {}), v: { prog, ...lurking(u), ...(c.opts ? { opts: c.opts } : {}), ...(typeof far === 'number' ? { far } : {}) } } as unknown as Src;
  foretell(s, u, src, [prog, x ? C.powers.get(id)?.emp[c.emp ?? -1]?.prog : null], c);
  return src;
}

export type Harm = Map<Uid, { dist: Float64Array; crit: number }>;
export interface HarmOpts {
  /** What stands between a roll and each combatant: Reactions that have been declared, or could be. */
  guard?: (t: Uid) => SoakOpts;
  /** The chance that a Critical Cast adds a base die to the first damage roll (8.2). */
  crit?: number;
  /** Adds to what is there. */
  out?: Harm;
  /** The chance that the program runs at all. */
  p?: number;
}
/** Expected damage of a program to each combatant, followed through Checks and conditions as they stand now. */
export function harmOf(s: State, u: Unit, prog: string, c: Ctx, src: Src, h: HarmOpts = {}): Harm {
  const out: Harm = h.out ?? new Map(), g = probe(s), saves = new Map<Uid, number>();
  let die = h.crit ?? 0;
  const e = (x: Ctx): ECtx => ({ ...lookCtx(s, x), src });
  const add = (out: Harm, t: Uid, o: { dist: Float64Array; crit: number }, p: number): void => {
    const was = out.get(t) ?? { dist: Float64Array.of(1), crit: 0 }, n = new Float64Array(256);
    for (let i = 0; i < was.dist.length; i++) if (was.dist[i]) for (let j = 0; j < o.dist.length; j++) { const q = o.dist[j] * p + (j === 0 ? 1 - p : 0); if (q) n[Math.min(255, i + j)] += was.dist[i] * q; }
    out.set(t, { dist: n, crit: Math.max(was.crit, o.crit * p) });
  };
  const run = (path: string, x: Ctx, p: number, out: Harm): void => {
    const ops = C.progs.get(path) ?? [];
    ops.forEach((op: Op, i) => {
      const at = `${path}.${i}`, who = (w: string): Uid[] => { try { return resolveWho(g, x, w); } catch { return []; } };
      const ok = (cond: string | undefined, t?: Uid): boolean => { if (!cond) return true; try { return !!test(cond, e(t === undefined ? x : { ...x, tgt: t })); } catch { return true; } };
      switch (op.op) {
        case 'damage': {
          const l = who(op.to).filter((t) => ok(op.if, t)), spell = src.k === 'power' || src.k === 'scroll', sep = l.length > 1 && (op.sep ?? (!spell && !src.area)), crit = spell && l.length ? die : 0;
          if (crit) die = 0;
          for (const t of l) {
            const y = e({ ...x, tgt: t });
            let type: DmgType; try { type = (/^[a-z]+$/.test(op.type) ? op.type : String(compile(op.type)(y))) as DmgType; } catch { type = src.types[0] ?? 'blunt'; }
            const r = terms(op.roll, type, y);
            for (const a of op.also ?? []) { const z = terms(a.roll, a.type, y); r.base.push(...z.base); r.flat.push(...z.flat); }
            const v = s.units[t], cover = spell && !src.area && src.ranged && covered(s, u, l.length === 1 ? l : l.filter((z) => src.tg.includes(z)), Number(src.v?.far ?? 999), src);
            const one = l.length === 1 || sep, saved = saves.get(t) ?? (op.half ? (ok(op.half, t) ? 1 : 0) : 0), odds = (base: typeof r.base): Odds => harmOdds(s, { u: src.by, sid: -1, tgt: one ? t : -1, ...(one ? {} : { tgs: l }), base, flat: r.flat, adv: src.by >= 0 && hides(s, s.units[src.by], src, l) ? ['Hidden'] : [], dis: cover ? ['Cover'] : [], noTm: true, traits: [], why: '', ...(spell ? {} : { bare: true, noCrit: true }) }, src, v, { ...h.guard?.(t), ...(op.half ? { save: saved } : {}), ...(op.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }) });
            const o = odds(r.base);
            if (crit) { const b = r.base.length ? r.base.map((x, j) => (j ? x : { ...x, n: x.n + 1 })) : [{ n: 1, sides: 4, type }], y = odds(b); for (let j = 0; j < 256; j++) o.dist[j] = (o.dist[j] ?? 0) * (1 - crit) + (y.dist[j] ?? 0) * crit; o.crit = o.crit * (1 - crit) + y.crit * crit; }
            add(out, t, o, p);
          }
          return;
        }
        case 'lose': {
          for (const t of who(op.to).filter((z) => ok(op.if, z))) {
            const y = e({ ...x, tgt: t }), d = dice(op.roll), dist = d.dice.length ? rolled(d, y) : new Float64Array(256);
            if (!d.dice.length) dist[Math.max(0, Math.min(255, num(op.roll, y)))] = 1;
            add(out, t, { dist, crit: 0 }, p);
          }
          return;
        }
        case 'check': {
          for (const t of who(op.who).filter((z) => ok(op.if, z))) {
            const q = checkOdds(g, checkOf(g, x, at, op, t, src), src) / 400;
            saves.set(t, q);
            const z = { ...x, tgt: t };
            // One branch or the other, never both.
            const yes: Harm = new Map(), no: Harm = new Map(), none = { dist: Float64Array.of(1), crit: 0 };
            if (op.pass && q > 0) run(`${at}.pass`, z, 1, yes);
            if (op.fail && q < 1) run(`${at}.fail`, z, 1, no);
            for (const v of new Set([...yes.keys(), ...no.keys()])) { const a = yes.get(v) ?? none, b = no.get(v) ?? none; add(out, v, { dist: Float64Array.from({ length: 256 }, (_, i) => (a.dist[i] ?? 0) * q + (b.dist[i] ?? 0) * (1 - q)), crit: a.crit * q + b.crit * (1 - q) }, p); }
          }
          return;
        }
        case 'if': if (ok(op.if)) run(`${at}.then`, x, p, out); else if (op.else) run(`${at}.else`, x, p, out); return;
        case 'each': if (op.own) {
          split(op.of, '+').flatMap(who).filter((z) => ok(op.if, z)).forEach((t, i, l) => { const y = { ...x, tgt: t, it: t, names: { ...x.names, i: i + 1, share: shares(op.share === undefined ? 0 : num(op.share, e(x)), l.length)[0][i] } }; run(`${at}.do`, y, p, out); });
          return;
        }
        for (const t of who(op.of).filter((z) => ok(op.if, z))) run(`${at}.do`, { ...x, tgt: t, it: t }, p, out); return;
        default:
      }
    });
  };
  run(prog, c, h.p ?? 1, out);
  return out;
}
/** Everything that a Power does once it takes effect, with what Empower and a Critical Cast add. `crit`: the chance of the latter. */
export function powerHarm(s: State, u: Unit, id: string, emp: number, c: Ctx, src: Src, crit: number, guard?: HarmOpts['guard']): Harm {
  const P = C.powers.get(id)!, own = !!P.crit, k = P.spec.crit ?? (src.damaging ? 'damage' : 'none'), out = harmOf(s, u, P.prog, c, src, { guard, crit: !own && k === 'damage' ? crit : 0 }), more = P.emp[emp]?.prog;
  if (more) harmOf(s, u, more, c, src, { guard, out });
  if (own && crit) harmOf(s, u, P.crit!, c, src, { guard, out, p: crit });
  return out;
}

/** The Casting Check of a Power or scroll: the chances that it passes and that it shows a natural 20, and what gives it Disadvantage. */
export function castOdds(s: State, u: Unit, id: string, src: Src, r: { emp: number; c: Ctx; specs: TargetSpec[]; sel: Sel[]; aff: Uid[]; hidden: boolean; react?: boolean }): { pass: number; crit: number; dis: string[] } {
  const P = C.powers.get(id)!, x = info(id), scr = isScroll(id), g = probe(s), dis: string[] = [];
  if (tougher(s, u, P, r.emp, r.c, r.aff)) dis.push('Monster of a higher Level');
  if (scr && !access(u, x.trad, x.tier)) dis.push('No access to this Power');
  if (src.harmful && castCover(s, u, r.specs, r.sel, r.c, src)) dis.push('Cover');
  const a: CheckArgs = { u: u.id, ab: castAbility(x.trad), kind: 'cast', why: '', ent: id, ...(src.id >= 0 ? { sid: src.id } : {}), ...(r.hidden ? { adv: ['Hidden'] } : {}), ...(dis.length ? { dis } : {}), aff: r.aff, against: 'cast', e: { ent: id, tier: x.tier, trad: x.trad, scroll: scr ? 1 : 0, damaging: src.damaging ? 1 : 0, harmful: src.harmful ? 1 : 0, react: r.react ? 1 : 0 } };
  return { pass: checkOdds(g, a, src) / 400, crit: checkOdds(g, { ...a, tn: 999 }, src) / 400, dis };
}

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
      for (const t of a.t) { const x = s.units[t], v = a.how === 'melee' ? null : aimView(s, u, x, a); out.hits.push(t); out.odds.push(row(t, attackOdds(s, u, a, x), v?.cover)); if (v?.cover) warn(`Cover: ${v.by || 'terrain'}.`); }
      if (Number(src.v!.nth) >= 2) warn('Multiple Attacks: Disadvantage.');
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
      const harmful = P.spec.harmful ?? src.harmful, k = castOdds(s, u, pid, { ...src, harmful }, { emp, c, specs, sel: a.sel, aff: out.hits, hidden: hiddenHelp(s, u, harmful, [P.prog, P.emp[emp]?.prog], true) === 2 }), free = x.trad === 'sorcery';
      out.check = k.pass;
      for (const d of k.dis) warn(`${d}: Disadvantage on the Casting Check.`);
      // If it takes effect, which a Sorcery does whatever the Check shows.
      for (const [t, h] of powerHarm(s, u, pid, emp, c, src, free || !k.pass ? k.crit : k.crit / k.pass)) { const v = s.units[t]; out.odds.push(row(t, summary(h.dist, v.hp > 0 ? v.hp + v.thp : 1, h.crit), src.ranged && covered(s, u, [t], Number(src.v?.far ?? 999), src))); }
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
      for (const [t, h] of harmOf(s, u, act.prog, c, src)) { const v = s.units[t]; out.odds.push(row(t, summary(h.dist, v.hp > 0 ? v.hp + v.thp : 1, h.crit))); }
      if (src.harmful) { hidden(src); answers(src, 'declare'); }
      const op = act.spec.interact || of >= 0 ? C.progs.get(act.prog)?.[0] : undefined;
      if (op?.op === 'check' && op.who === 'self') out.check = checkOdds(g, checkOf(g, c, `${act.prog}.0`, op, u.id)) / 400;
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
