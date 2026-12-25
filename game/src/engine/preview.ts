// What a declaration would do, before anyone commits to it: squares, combatants, exact chances, and plain warnings.
import type { Preview } from './api.ts';
import { castAbility, castCost, castCover, castCtx, access, info, isScroll, specsOf, actCtx, actPath, holderOf, tougher } from './cast.ts';
import { C } from './content.ts';
import { compile, test, type ECtx } from './expr.ts';
import { ctx, reactOptions, checkOdds, type Ctx, type CheckArgs } from './flow.ts';
import { objCtx, pathInfo, probe, tripWeapons } from './legal.ts';
import { attackOdds, harmOdds, mockSrc, summary, type Odds } from './odds.ts';
import { checkOf, scan, setName } from './ops.ts';
import { aimView, hides } from './attack.ts';
import { BANDAGE, tripFacts } from './battle.ts';
import { flag, hasCond, lurking } from './query.ts';
import { terms } from './roll.ts';
import { covered, on, unitsAt } from './space.ts';
import { foretell, hiddenHelp, place, reached } from './cast.ts';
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

/** Expected damage of a program to each combatant, followed through Checks and conditions as they stand now. */
export function harmOf(s: State, u: Unit, prog: string, c: Ctx, src: Src): Map<Uid, { dist: Float64Array; crit: number }> {
  const out = new Map<Uid, { dist: Float64Array; crit: number }>(), g = probe(s), saves = new Map<Uid, number>();
  const e = (x: Ctx): ECtx => ({ ...lookCtx(s, x), src });
  const add = (t: Uid, o: Odds, p: number): void => {
    const was = out.get(t) ?? { dist: Float64Array.of(1), crit: 0 }, n = new Float64Array(256);
    for (let i = 0; i < was.dist.length; i++) if (was.dist[i]) for (let j = 0; j < o.dist.length; j++) { const q = o.dist[j] * p + (j === 0 ? 1 - p : 0); if (q) n[Math.min(255, i + j)] += was.dist[i] * q; }
    out.set(t, { dist: n, crit: Math.max(was.crit, o.crit * p) });
  };
  const run = (path: string, x: Ctx, p: number): void => {
    const ops = C.progs.get(path) ?? [];
    ops.forEach((op: Op, i) => {
      const at = `${path}.${i}`, who = (w: string): Uid[] => { try { return resolveWho(g, x, w); } catch { return []; } };
      const ok = (cond: string | undefined, t?: Uid): boolean => { if (!cond) return true; try { return !!test(cond, e(t === undefined ? x : { ...x, tgt: t })); } catch { return true; } };
      switch (op.op) {
        case 'damage': {
          const l = who(op.to).filter((t) => ok(op.if, t)), spell = src.k === 'power' || src.k === 'scroll';
          for (const t of l) {
            const y = e({ ...x, tgt: t });
            let type: DmgType; try { type = (/^[a-z]+$/.test(op.type) ? op.type : String(compile(op.type)(y))) as DmgType; } catch { type = src.types[0] ?? 'blunt'; }
            const r = terms(op.roll, type, y);
            for (const a of op.also ?? []) { const z = terms(a.roll, a.type, y); r.base.push(...z.base); r.flat.push(...z.flat); }
            const v = s.units[t], cover = spell && !src.area && src.ranged && covered(s, u, l.length === 1 ? l : l.filter((z) => src.tg.includes(z)), Number(src.v?.far ?? 999), src);
            add(t, harmOdds(s, { u: src.by, sid: -1, tgt: l.length === 1 ? t : -1, base: r.base, flat: r.flat, adv: src.by >= 0 && hides(s, s.units[src.by], src, l) ? ['Hidden'] : [], dis: cover ? ['Cover'] : [], noTm: true, traits: [], why: '', ...(spell ? {} : { bare: true, noCrit: true }) }, src, v, { ...(op.half ? { save: saves.get(t) ?? 0.5 } : {}), ...(op.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }) }), p);
          }
          return;
        }
        case 'check': {
          for (const t of who(op.who).filter((z) => ok(op.if, z))) {
            const q = checkOdds(g, checkOf(g, x, at, op, t, src)) / 400;
            saves.set(t, q);
            const z = { ...x, tgt: t };
            if (op.pass) run(`${at}.pass`, z, p * q);
            if (op.fail) run(`${at}.fail`, z, p * (1 - q));
          }
          return;
        }
        case 'if': if (ok(op.if)) run(`${at}.then`, x, p); else if (op.else) run(`${at}.else`, x, p); return;
        case 'each': for (const t of who(op.of).filter((z) => ok(op.if, z))) run(`${at}.do`, { ...x, tgt: t, it: t }, p); return;
        default:
      }
    });
  };
  run(prog, c, 1);
  return out;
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
      const dis: string[] = [];
      if (tougher(s, u, P, emp, c, out.hits)) dis.push('Monster of a higher Level');
      if (a.k === 'scroll' && !access(u, x.trad, x.tier)) dis.push('No access to this Power');
      if ((P.spec.harmful ?? src.harmful) && castCover(s, u, specs, a.sel, c, src)) dis.push('Cover');
      out.check = checkOdds(g, { u: u.id, ab: castAbility(x.trad), kind: 'cast', why: '', ent: pid, ...(hiddenHelp(s, u, !!(P.spec.harmful ?? src.harmful), [P.prog, P.emp[emp]?.prog], true) === 2 ? { adv: ['Hidden'] } : {}), ...(dis.length ? { dis } : {}), aff: out.hits, against: 'cast', e: { ent: pid, tier: x.tier, trad: x.trad, scroll: a.k === 'scroll' ? 1 : 0, damaging: src.damaging ? 1 : 0, harmful: src.harmful ? 1 : 0, react: 0 } }) / 400;
      for (const d of dis) warn(`${d}: Disadvantage on the Casting Check.`);
      for (const [t, h] of harmOf(s, u, P.prog, c, src)) { const v = s.units[t]; out.odds.push(row(t, summary(h.dist, v.hp > 0 ? v.hp + v.thp : 1, h.crit), src.ranged && covered(s, u, [t], Number(src.v?.far ?? 999), src))); }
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
