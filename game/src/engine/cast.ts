// Casting Powers and reading scrolls (8.2, 7.15), activated abilities and items, and tradition backlash.
import { C, type CAct, type CPower } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { D, type PowerProfile } from './data.ts';
import { compile, test } from './expr.ts';
import { affords, ASSAULT, CAST, costOf, ctx, ectx, limitKey, openSrc, runEffect, type CheckResult, type Ctx } from './flow.ts';
import { unhide } from './attack.ts';
import { PLUS, scan, setName, sqName } from './ops.ts';
import { flag, hasCond, mods, named, sum } from './query.ts';
import { covered, dist, on, losToSq } from './space.ts';
import { lookCtx, rangeOfSpec, relation, resolveWho, selCells, selHits, selNo, shapeOf, unitChoices } from './target.ts';
import { addCond, attach, cut, endCond, freeAp, freeNrg, gear, helpless, human, isAlly, isEnemy, loseAp, spendAp, spendNrg, touchUsed } from './unit.ts';
import { wakeGroup } from './move.ts';
import type { ActSpec, Choice, DmgType, Op, PowerSpec, Sel, Sq, Src, State, TargetSpec, Tradition, Uid, Unit } from './types.ts';

export const isScroll = (id: string): boolean => id.startsWith('scr.');
export const info = (id: string): PowerProfile => (isScroll(id) ? D.scroll(id)! : D.power(id));
export const castAbility = (t: Tradition): 'INT' | 'SPI' => (t === 'arcane' || t === 'psychic' ? 'INT' : 'SPI');

/** Context in which a Power's targets and numbers are read. */
export function castCtx(id: string, u: Unit, emp = -1, opts?: string[]): Ctx {
  const e = emp >= 0 ? C.powers.get(id)?.spec.emp?.[emp] : undefined;
  const c = ctx({ self: u.id, tgt: u.id, by: u.id, ent: id, ...(opts?.length ? { opts } : {}) });
  if (e) { c.emp = emp; setName(c, 'emp', emp + 1); for (const k in e.set ?? {}) setName(c, k, e.set![k]); }
  return c;
}
/** Empower values may be expressions: they are worked out for the caster. */
function settleNames(s: State, c: Ctx): Ctx { for (const k in c.names ?? {}) if (typeof c.names![k] === 'string') c.names![k] = compile(c.names![k])(lookCtx(s, c)); return c; }
export const specsOf = (spec: PowerSpec, emp = -1): TargetSpec[] => (emp >= 0 && spec.emp?.[emp]?.target) || spec.target || [];

/** Why a Power or scroll cannot be cast now, whatever its target, or null. */
export function castNo(s: State, u: Unit, id: string, item?: number, react = false): string | null {
  const p = C.powers.get(id);
  if (!p) return 'This Power is not in the game.';
  if (!on(u)) return 'Not on the board.';
  if (helpless(s, u)) return 'Cannot act.';
  const x = info(id), scr = isScroll(id);
  if (!react && p.spec.react) return 'A Reaction: it waits for its trigger.';
  if (react && !p.spec.react) return 'Not a Reaction.';
  if (scr) {
    if (u.kind !== 'hero' && !flag(s, 'custom', u.id, { e: { k: 'readsScrolls' } })) return 'Only Heroes read scrolls.';
    if (item === undefined || !u.items[item] || u.items[item].q <= 0) return 'No such scroll.';
    if (u.used['round:scroll'] && !flag(s, 'custom', u.id, { e: { k: 'moreScrolls' } })) return 'One scroll each round.';
  } else {
    if (!u.powers.includes(id) && item === undefined) return 'Power not known.';
    if (hasCond(u, 'silenced')) return 'Silenced.';
  }
  const g = gear(s, u), metal = !flag(s, 'custom', u.id, { e: { k: 'castInMetal', trad: x.trad } });
  if (metal && (x.trad === 'arcane' || x.trad === 'druidic') && g.metalAny) return 'Metal equipment prevents it.';
  if (metal && x.trad === 'sorcery' && g.metalChest) return 'Metal Chest armour prevents it.';
  if (named(s, 'noPower', u.id, x.trad, { e: { ent: id, tier: x.tier, trad: x.trad, scroll: scr } })) return 'A rule prevents it.';
  if (u.x?.[`no:${x.trad}`] === s.round || u.x?.[`no:${id}`] === s.round) return 'Not again this round.';
  if (p.spec.if && !compile(p.spec.if)(lookCtx(s, castCtx(id, u)))) return 'Its conditions are not met.';
  return null;
}
export function castCost(s: State, u: Unit, id: string, emp = -1): { ap: number; nrg: number } {
  const p = info(id), sp = C.powers.get(id)?.spec, c = { e: { kind: isScroll(id) ? 'scroll' : 'power', ent: id, tier: p.tier, trad: p.trad, react: !!sp?.react } };
  if (isScroll(id)) return { ap: Math.max(0, 1 + sum(s, 'costAp', u.id, c)), nrg: 0 };
  const more = emp >= 0 ? sp?.emp?.[emp]?.nrg ?? 0 : 0;
  const nrg = p.nrg === 0 ? 0 : Math.max(1, p.nrg + sum(s, 'costNrg', u.id, c));
  return { ap: Math.max(0, p.ap + sum(s, 'costAp', u.id, c)), nrg: nrg + (more ? Math.max(0, more + sum(s, 'costNrg', u.id, { e: { ...c.e, kind: 'empower' } })) : 0) };
}
CAST.info = info;
CAST.blocked = (g, u, id, item) => castNo(g.s, u, id, item, true);
CAST.cost = (s, u, p) => castCost(s, u, p.id);

/** Everything about one declaration of a Power, or why it is not legal. */
export function castDeclNo(s: State, u: Unit, d: { p: string; sel: Sel[]; emp?: number; opts?: string[]; item?: number }): string | null {
  const no = castNo(s, u, d.p, d.item);
  if (no) return no;
  const sp = C.powers.get(d.p)!.spec, emp = d.emp ?? -1;
  if (emp >= 0 && (!sp.emp?.[emp] || isScroll(d.p))) return 'No such Empower option.';
  const k = castCost(s, u, d.p, emp);
  if (freeAp(u) < k.ap) return `Needs ${k.ap} AP.`;
  if (freeNrg(u) < k.nrg) return `Needs ${k.nrg} NRG.`;
  const c = settleNames(s, castCtx(d.p, u, emp, d.opts));
  for (const o of d.opts ?? []) { const x = sp.opts?.find((y) => y.id === o); if (!x) return 'No such option.'; if (x.if && !test(x.if, lookCtx(s, c))) return `${x.label}: not possible.`; }
  return selNo(s, u, specsOf(sp, emp), d.sel, c);
}
/** 7.15: does this Hero have the class and Level for a Power of this tier? */
export const access = (u: Unit, trad: Tradition, tier: number): boolean => (u.cls ? (D.access(u.cls, u.lvl)?.[trad] ?? 0) >= Math.max(1, tier) : false);

export interface Reached { tg: Uid[]; aff: Uid[]; area: Uid[]; cells: Sq[] | null; point: Sq }
/** Whom the choices reach now. */
export function reached(s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx): Reached {
  const r: Reached = { tg: [], aff: [], area: [], cells: null, point: -1 };
  specs.forEach((t, i) => {
    const sel = sels[i] ?? {};
    if (t.t === 'self') { r.tg.push(u.id); return; }
    for (const x of sel.u ?? []) if (!r.tg.includes(x)) r.tg.push(x);
    if (sel.sq?.length && r.point < 0) r.point = sel.sq[0];
    if (t.t === 'area') { const cs = selCells(s, u, t, sel, c); if (!r.cells) { r.cells = cs; if (sel.at !== undefined && r.point < 0) r.point = sel.at; } for (const x of selHits(s, u, t, sel, c, cs)) if (!r.area.includes(x)) r.area.push(x); }
  });
  r.aff = [...new Set([...r.tg, ...r.area])];
  return r;
}
/** Fills the names that programs use for areas and points. */
function place(c: Ctx, r: Reached): void { setName(c, 'area', r.area); if (r.cells) setName(c, 'cells', r.cells); if (r.point >= 0) setName(c, 'point', r.point); c.tgt = r.tg[0] ?? r.area[0] ?? c.self; }
const extraAff = (g: G, c: Ctx, who: string[] | undefined, aff: Uid[]): Uid[] => { for (const w of who ?? []) for (const x of resolveWho(g, c, w)) if (!aff.includes(x)) aff.push(x); return aff; };
/** Heroes who suffer a harmful effect, for the Reaction list: a helpful Power concerns nobody. */
const foes = (s: State, u: Unit, l: Uid[], harmful: boolean): Uid[] => (harmful ? l.filter((x) => x !== u.id || l.length === 1) : l).filter((x) => s.units[x].at === 'in' || s.units[x].at === 'swallowed');

/** Does the Casting Check of a harmful Power meet Cover (816)? Only targets that must be in LOS count (5281), and areas ignore it (818). */
export const castCover = (s: State, u: Unit, specs: TargetSpec[], sels: Sel[], c: Ctx): boolean => !specs.some((t) => t.t === 'area') && specs.some((t, i) => { if (t.t !== 'unit' || t.los === false || t.range === 'global') return false; const r = rangeOfSpec(s, u, t, c); return covered(s, u, sels[i]?.u ?? [], typeof r === 'number' ? r : 999); });

/** Does this Power roll damage dice, its Empower, Critical Cast, and modifiers included (1641)? */
const rollsDice = (s: State, u: Unit, src: Src, P: CPower, a: CastWork): boolean => scan(P.prog).dice || !!a.c.names?.critDie || [(a.emp ?? -1) >= 0 ? P.emp[a.emp!]?.prog : null, a.r?.crit ? P.crit : null].some((p) => p && scan(p).dice) || (['dmg', 'bonusDice'] as const).some((k) => mods(s, k, u.id, { src }).some((m) => m.m.dice));

/**
 * What a harmful Power or ability gains from its Hidden user (1896 to 1900): 1 Advantage on its base damage dice, 2 on its user's Check, 3 Disadvantage
 * on the target's first Check, 0 nothing. A Power's own Check is the Casting Check. An attack that it makes has its own benefit. flow.ts reads `src.v.hb`.
 */
export function hiddenHelp(s: State, u: Unit, harmful: boolean, progs: (string | null | undefined)[], power: boolean): 0 | 1 | 2 | 3 {
  if (!harmful || !hasCond(u, 'hidden') || hasCond(u, 'invisible')) return 0;
  const l = progs.flatMap((p) => (p ? [scan(p)] : []));
  return l.some((x) => x.dice || x.hits) ? 1 : power || l.some((x) => x.own) ? 2 : 3;
}

interface CastWork { u: Uid; p: string; sel: Sel[]; item?: number; emp?: number; opts?: string[]; rx?: { sid: number; i: number; for: Uid }; paid?: 1; free?: 1; tag?: string; bonus?: { n: number; why: string }[]; rule?: string; sid: number; c: Ctx; r?: CheckResult; bl?: number; late?: number; [k: string]: any }

defOps({
  /**
   * The Universal Casting Sequence (8.2). v: { u, p, sel, item?, emp?, opts?, rx?, paid?, free? (no AP), tag? (a fact on the Source), rule? (rule for this Source only) }.
   * Result: { ok, crit }.
   */
  cast(g, f) {
    const s = g.s, a = f.v as CastWork, u = s.units[a.u], P = C.powers.get(a.p)!, x = info(a.p), scr = isScroll(a.p);
    const src = a.sid === undefined ? null : g.srcOpt(a.sid);
    const specs = specsOf(P.spec, a.emp ?? -1), sc = scan(P.prog);
    const end = (ok: boolean): void => { a.ok = ok; f.step = 20; };
    switch (f.step) {
      case 0: {
        a.c = settleNames(s, castCtx(a.p, u, a.emp ?? -1, a.opts));
        const k = castCost(s, u, a.p, a.emp ?? -1);
        if (a.free) k.ap = 0;
        const harmful = P.spec.harmful ?? sc.harmful, area = specs.some((t) => t.t === 'area'), first = specs.find((t) => t.t === 'unit' || t.t === 'point' || t.t === 'square');
        const melee = !area && first?.range === 'melee', outer = a.rx ? g.srcOpt(a.rx.sid) : null;
        if (outer) { a.c.by = outer.by; setName(a.c, 'outer', outer.id); }
        const r = reached(s, u, specs, a.sel, a.c);
        if (a.rx && a.rx.for >= 0 && !specs.length) r.tg = [a.rx.for];
        const far = first?.t === 'unit' ? rangeOfSpec(s, u, first, a.c) : null;
        const n = openSrc(g, {
          k: scr ? 'scroll' : 'power', by: u.id, ent: a.p, name: x.name, harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && !!first, tier: x.tier, trad: x.trad, types: [...sc.types], tg: [...r.tg], aff: foes(s, u, r.aff, harmful),
          ...((P.spec.checked ?? sc.allChecked) || sc.noDodge ? { noDodge: true } : {}), ...(a.rx ? { viaReaction: true } : {}),
          v: { hid: hasCond(u, 'hidden') && !hasCond(u, 'invisible') ? 1 : 0, hb: hiddenHelp(s, u, harmful, [P.prog, P.emp[a.emp ?? -1]?.prog], true), emp: (a.emp ?? -1) + 1, ...(typeof far === 'number' ? { far } : {}), ...(a.opts ? { opts: a.opts } : {}), ...(a.tag ? { tag: a.tag } : {}) },
        });
        a.sid = n.id; a.c.src = n.id;
        if (a.rule) { attach(g, u, a.rule, u.id, { t: 'src', id: n.id }); n.v!.tmp = 1; }
        g.emit('cast', { u: u.id, src: n.id, ent: a.p, name: x.name, tier: x.tier, trad: x.trad, ap: a.paid ? 0 : k.ap, nrg: a.paid ? 0 : k.nrg, emp: a.emp !== undefined && a.emp >= 0 ? P.spec.emp?.[a.emp]?.label ?? `Empower ${P.spec.emp?.[a.emp]?.nrg} NRG` : undefined, tg: r.tg, cells: r.cells, point: r.point, scroll: scr });
        if (!a.paid) { spendAp(g, u, k.ap, x.name); spendNrg(g, u, k.nrg, x.name); if (a.rx) { g.fire('reactionUsed', { u: u.id, src: a.rx.sid, e: { r: a.p } }); if (u.kind === 'hero' && u.ap <= 0 && !u.acted && !u.acting) ASSAULT.check(g, u); } }
        if (scr) { const it = u.items[a.item!]; it.q--; touchUsed(u, 'round:scroll'); g.emit('item', { u: u.id, k: 'used', e: it.e, n: 1 }); g.fire('scrollRead', { u: u.id, src: n.id }); }
        touchUsed(u, `round:cast:${a.p}`); touchUsed(u, 'act:cast');
        f.step = 1;
        g.fire('castDeclared', { u: u.id, src: n.id, tgt: r.tg[0], e: { tier: x.tier, trad: x.trad, kind: a.p } });
        return;
      }
      case 1: f.step = 2; g.push('window', { sid: a.sid, w: 'cast' }); return;
      case 2: {
        take(f);
        if (!src || src.cancelled || u.at !== 'in' || ((u.hp <= 0 || cut(u)) && !a.rx)) { g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: false, cancelled: true }); return end(false); }
        // Declared State: the target must still be legal (4.6).
        const no = a.rx ? null : selNo(s, u, specs, a.sel, a.c);
        if (no) { g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: false, illegal: no }); return end(false); }
        const dis: string[] = [];
        const r = reached(s, u, specs, a.sel, a.c);
        if (sc.checks && r.aff.some((t) => s.units[t].kind === 'monster' && s.units[t].lvl > u.lvl && isEnemy(s, u, s.units[t]))) dis.push('Monster of a higher Level');
        if (scr && !access(u, x.trad, x.tier)) dis.push('No access to this Power');
        if (src.harmful && castCover(s, u, specs, a.sel, a.c)) dis.push('Cover');
        f.step = 3;
        g.push('check', { u: u.id, ab: castAbility(x.trad), kind: 'cast', why: `Casting Check (${x.name})`, ent: a.p, sid: a.sid, ...(dis.length ? { dis } : {}), ...(a.bonus ? { bonus: a.bonus } : {}), aff: src.aff.filter((t) => t !== u.id), against: 'cast', e: { ent: a.p, tier: x.tier, trad: x.trad, scroll: scr ? 1 : 0, damaging: sc.damaging ? 1 : 0, harmful: src.harmful ? 1 : 0, react: a.rx ? 1 : 0 } });
        return;
      }
      case 3: {
        const r = (a.r = take(f) as CheckResult);
        const echo = s.scen.$echo as { r: number; u: Uid; q: Sq } | undefined;
        if (echo && echo.r === s.round && dist(s, u, { ...u, sq: echo.q, sz: 0 } as Unit) <= 20) { if (r.nat === 2 && r.ok) { r.ok = false; g.emit('note', { k: 'echo', u: u.id, ent: 'rule.8-2' }); } delete s.scen.$echo; }
        const sorc = x.trad === 'sorcery';
        g.emit('cast.result', { u: u.id, src: a.sid, ent: a.p, ok: r.ok || sorc, checked: r.ok, crit: r.crit, fumble: r.fumble, total: r.total, nat: r.nat });
        if (r.ok) { f.step = 6; if (r.crit) g.fire('critCast', { u: u.id, src: a.sid, e: { tier: x.tier, trad: x.trad } }); return; }
        g.fire('castFailed', { u: u.id, src: a.sid, e: { tier: x.tier, trad: x.trad, r: r.fumble ? 1 : 0 } });
        if (!sorc) { f.step = 19; if (r.fumble) g.push('backlash', { u: u.id, p: a.p, sid: a.sid, sel: a.sel, type: sc.types[0] ?? null }); return; }
        let n = Math.max(0, x.blood + sum(s, 'costBlood', u.id, { src, e: { ent: a.p, tier: x.tier } }) + Number(a.c.names?.blood ?? 0));
        if (r.fumble) { a.bl = g.roll(6, 'Sorcerous Backlash', { u: u.id, ent: 'rule.8-2' }); g.emit('backlash', { u: u.id, trad: x.trad, n: a.bl, ent: 'rule.8-2' }); if (a.bl === 2) for (let i = 0; i < x.tier; i++) n += g.roll(4, 'Physical Toll', { u: u.id, ent: 'rule.8-2' }); }
        f.step = 4; a.blood = n;
        if (n > 0) { g.emit('blood', { u: u.id, n, src: a.sid, ent: a.p }); g.push('lose', { u: u.id, n, by: -1, sid: -1, sure: 1, self: 1, why: 'Blood Price', ent: 'rule.8-5' }); }
        return;
      }
      case 4: {
        take(f);
        f.step = 5;
        if (a.blood > 0) {
          g.fire('bloodPrice', { u: u.id, src: a.sid, e: { n: a.blood, tier: x.tier } });
          if (u.hp > 0 && !src!.v?.searing) { const b = openSrc(g, { k: 'loss', by: u.id, ent: 'rule.8-5', name: 'Blood Price', harmful: false, damaging: false, aff: [u.id] }); a.bsid = b.id; g.push('window', { sid: b.id, w: 'blood', e: { n: a.blood } }); }
        }
        return;
      }
      case 5: {
        take(f);
        if (a.bsid !== undefined) { const b = a.bsid; delete a.bsid; g.push('srcEnd', { sid: b }); return; }
        f.step = 6;
        if (a.bl === 3) { const k = g.roll(6, 'Energy Overload', { u: u.id, ent: 'rule.8-2' }); spendNrg(g, u, Math.min(k, u.nrg), 'Energy Overload'); }
        if (a.bl === 4) s.scen.$echo = { r: s.round, u: u.id, q: u.sq };
        if (a.bl === 6) attach(g, u, 'core.mark-of-chaos', u.id, { t: 'roundEnd', r: s.round });
        return;
      }
      case 6: {
        // Critical Cast: the Power's own rider, or the first general result that fits.
        f.step = 7;
        if (!a.r!.crit) return;
        setName(a.c, 'crit', 1); src!.v!.critCast = 1;
        if (P.crit || P.spec.crit === 'none') return;
        const k = P.spec.crit ?? (sc.damaging ? 'damage' : sc.heals ? 'heal' : sc.moves || sc.summons || src!.harmful ? 'control' : 'buff');
        if (k === 'damage') { setName(a.c, 'critDie', 1); return; }
        if (k === 'heal') { setName(a.c, 'critHeal', 1); return; }
        const opts: Choice[] = [];
        if (k === 'buff' && sc.plus) opts.push({ id: 'critPlus', label: '+1 to its AV, mitigation, Check, or Speed bonus' });
        if (k === 'control' && sc.moves) opts.push({ id: 'critMove', label: 'Movement +2"' });
        if (k === 'control' && specs[0]?.t === 'unit' && moreTargets(s, u, specs, a).length) opts.push({ id: 'target', label: 'One more target' });
        if (sc.extends) opts.push({ id: 'critExtend', label: 'Lasts until the end of the next round' });
        if (!opts.length) return;
        if (opts.length === 1 || !human(u.side)) { a.$ = [opts[0].id]; return; }
        return g.ask(u.side, 'pick', u.id, `Critical Cast: ${x.name}`, opts, { ent: 'rule.8-2', ctx: { sid: a.sid } });
      }
      case 7: {
        const p = take(f) as string[] | null;
        f.step = 8;
        if (!Array.isArray(p)) return;
        if (p[0] !== 'target') { setName(a.c, p[0], 1); return; }
        const l = moreTargets(s, u, specs, a);
        if (l.length === 1 || !human(u.side)) { a.$ = [String(l[0])]; return; }
        return g.ask(u.side, 'units', u.id, 'Critical Cast: one more target', l.map((t): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ent: a.p, ctx: { sid: a.sid } });
      }
      case 8: {
        const p = take(f) as string[] | null;
        if (Array.isArray(p)) { a.sel = a.sel.map((q, i) => (i === 0 ? { ...q, u: [...(q.u ?? []), Number(p[0])] } : q)); }
        a.c.sel = a.sel;
        const r = reached(s, u, specs, a.sel, a.c);
        place(a.c, r);
        if (a.rx) { const o = g.srcOpt(a.rx.sid); if (!specs.length) a.c.tgt = a.rx.for >= 0 ? a.rx.for : o?.by ?? u.id; }
        src!.aff = foes(s, u, extraAff(g, a.c, P.spec.affects, [...(specs.length ? r.aff : src!.tg)]), src!.harmful);
        src!.tg = specs.length ? r.tg : src!.tg;
        f.step = 9;
        g.push('window', { sid: a.sid, w: 'redirect' });
        return;
      }
      case 9: { take(f); f.step = 10; a.tg0 = [...src!.tg]; if (sc.damaging && !rollsDice(s, u, src!, P, a)) src!.flat = true; g.push('window', { sid: a.sid, w: 'resolve' }); return; }
      case 10: {
        take(f);
        if (!src || src.cancelled) return end(false);
        f.step = 11;
        // Everyone is verified once more: a Reaction may have moved them.
        if (specs.length) {
          const was = specs.flatMap((t, i) => (t.t === 'unit' ? a.sel[i]?.u ?? [] : []));
          for (let i = 0; i < specs.length; i++) if (specs[i].t === 'unit' && a.sel[i]?.u) { const l = a.sel[i].u!.map((t) => (src.tg.includes(t) || !src.v?.redirected ? t : src.tg.find((y) => !was.includes(y)) ?? t)); a.sel[i] = { ...a.sel[i], u: l.filter((t) => s.units[t].at === 'in' || specs[i].who === 'corpse') }; }
          const r = reached(s, u, specs, a.sel, a.c);
          a.c.sel = a.sel; place(a.c, r);
        }
        if (a.rx) { const o = g.srcOpt(a.rx.sid); if (o && !o.cancelled) runEffect(g, o, a.rx.i); }
        g.push('prog', { c: a.c, ps: [{ p: P.prog, i: 0 }] });
        return;
      }
      case 11: { take(f); f.step = 12; const e = a.emp ?? -1; if (e >= 0 && P.emp[e]?.prog) g.push('prog', { c: a.c, ps: [{ p: P.emp[e].prog!, i: 0 }] }); return; }
      case 12: { take(f); f.step = 13; if (a.r!.crit && P.crit) g.push('prog', { c: a.c, ps: [{ p: P.crit, i: 0 }] }); return; }
      case 13: {
        take(f);
        if (a.bl === 1) addCond(g, u, 'weakened', { by: -1, ent: 'rule.8-2' });
        a.ok = true; f.step = 20;
        g.fire('castDone', { u: u.id, src: a.sid, tgt: src?.tg[0], e: { tier: x.tier, trad: x.trad, kind: a.p, harmful: src?.harmful ? 1 : 0, n: src ? Object.values(src.dealt).reduce((m, n) => m + n, 0) : 0 } });
        return;
      }
      case 19: { take(f); return end(false); }
      case 20: {
        take(f);
        f.step = 21;
        if (a.bl === 5 && on(u)) { const d = g.roll(4, 'Warped Step', { u: u.id, ent: 'rule.8-2' }); g.push('forced', { u: u.id, k: 'slide', d, rnd: 1, by: -1, sid: -1 }); }
        return;
      }
      case 21: {
        take(f);
        f.step = 22;
        if (src?.harmful && a.ok) unhide(g, u);
        g.push('srcEnd', { sid: a.sid });
        return;
      }
      case 22: take(f); f.step = 23; g.push('unseen', {}); return;
      default: take(f); return g.pop({ ok: !!a.ok, crit: !!a.r?.crit });
    }
  },

  /** Tradition backlash after a natural 1 (8.2), for everything but Sorceries. */
  backlash(g, f) {
    const s = g.s, u = s.units[f.v.u], x = info(f.v.p), ent = 'rule.8-2';
    const table: Record<string, string> = { arcane: 'Arcane Mishap', divine: 'Divine Rebuke', druidic: 'Primal Backlash', psychic: 'Psychic Feedback' };
    const hurt = (dmg: string, type: DmgType, tg: Uid[]): void => { f.step = 9; g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: tg[0], ent, names: { l: tg, n: Number(dmg.split('d')[0]) } }), ps: [{ p: `core.backlash.${type}`, i: 0 }] }); };
    switch (f.step) {
      case 0: {
        const n = (f.v.n = g.roll(6, table[x.trad], { u: u.id, ent }));
        g.emit('backlash', { u: u.id, trad: x.trad, n, ent });
        f.step = 9;
        const allies = (): Uid[] => s.units.filter((y) => y.at === 'in' && y.hp > 0 && isAlly(s, u, y) && dist(s, u, y) <= 6).map((y) => y.id);
        const choose = (l: Uid[], title: string): void => { if (!l.length) return; f.step = 1; if (l.length === 1 || !human(u.side)) { f.v.$ = [String(l[0])]; return; } g.ask(u.side, 'units', u.id, title, l.map((y): Choice => ({ id: String(y), label: s.units[y].name, u: y })), { ent }); };
        const lose = (k: number): void => { const m = Math.min(k, u.nrg); if (m > 0) spendNrg(g, u, m, table[x.trad]); };
        switch (`${x.trad}${n}`) {
          case 'arcane1': if (x.tier > 0) hurt(`${x.tier}d4`, 'arcane', [u.id]); break;
          case 'arcane2': lose(g.roll(4, 'Energy Drain', { u: u.id, ent })); break;
          case 'arcane4': case 'psychic3': addCond(g, u, 'stunned', { by: -1, ent }); break;
          case 'arcane6': {
            const P = C.powers.get(f.v.p)!, t = P.spec.target?.[0];
            if (t?.t !== 'unit' || !relation(s, u, u, t.who) || (t.if && !test(t.if, lookCtx(s, ctx({ self: u.id, tgt: u.id, it: u.id, by: u.id, ent: f.v.p }))))) break;
            const src = g.src(f.v.sid);
            src.tg = [u.id]; src.aff = [u.id];
            g.push('prog', { c: ctx({ self: u.id, tgt: u.id, by: u.id, src: src.id, ent: f.v.p, sel: [{ u: [u.id] }], names: { area: [u.id] } }), ps: [{ p: P.prog, i: 0 }] });
            break;
          }
          case 'divine1': (u.x ??= {})['no:divine'] = s.round; break;
          case 'divine2': { const k = g.roll(4, 'Scourging Light', { u: u.id, ent }); g.push('lose', { u: u.id, n: k, why: 'Scourging Light', ent }); break; }
          case 'divine3': addCond(g, u, 'weakened', { by: -1, ent }); break;
          case 'divine4': case 'psychic2': lose(1); break;
          case 'divine5': addCond(g, u, 'silenced', { by: -1, ent }); break;
          case 'divine6': choose(allies(), 'Harsh Omen: which ally suffers -1 on their next Check?'); break;
          case 'druidic1': hurt('1d4', 'piercing', [u.id]); break;
          case 'druidic2': addCond(g, u, 'slowed', { by: -1, ent }); break;
          case 'druidic4': for (const gr of s.groups) if (!gr.awake && gr.units.some((y) => { const m = s.units[y]; return m.at === 'in' && m.tags.includes('beast') && dist(s, u, m) <= 12; })) { for (const y of gr.units) if (s.units[y].tags.includes('beast') && s.units[y].x?.neutral) delete s.units[y].x!.neutral; wakeGroup(g, gr.n, 'Wild Cry', u.id); } break;
          case 'druidic5': attach(g, u, 'core.sapping-chill', u.id, { t: 'actStart', u: u.id, n: u.acts + 2 }); break;
          case 'druidic6': {
            const w = s.map.w, l: Sq[] = [];
            for (let dy = -1; dy <= u.sz; dy++) for (let dx = -1; dx <= u.sz; dx++) { const X = (u.sq % w) + dx, Y = ((u.sq / w) | 0) + dy; if (X < 0 || Y < 0 || X >= w || Y >= s.map.h) continue; const q = Y * w + X; if (dist(s, u, { ...u, sq: q, sz: 0 } as Unit) > 0 && losToSq(s, u, q)) l.push(q); }
            if (!l.length) break;
            f.step = 2;
            if (!human(u.side)) { f.v.$ = [String(l[g.rd(l.length, 'where')])]; break; }
            return g.ask(u.side, 'square', u.id, 'Elemental Spill: place the marker', l.map((q): Choice => ({ id: String(q), label: sqName(w, q), sq: q })), { ent });
          }
          case 'psychic1': hurt('1d4', 'psychic', [u.id]); break;
          case 'psychic4': (u.x ??= {})[`no:${f.v.p}`] = s.round; break;
          case 'psychic5': endCond(g, u, 'hidden', { why: 'Backwash' }); (u.x ??= {}).no_hidden = s.round; break;
          case 'psychic6': choose(allies(), 'Psychic Whiplash: which ally suffers 1 psychic damage?'); break;
        }
        return;
      }
      case 1: {
        const t = Number((take(f) as string[])[0]);
        f.step = 9;
        if (x.trad === 'divine') attach(g, s.units[t], 'core.harsh-omen', -1, { t: 'roundEnd', r: s.round });
        else g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: t, ent }), ps: [{ p: 'core.backlash.whiplash', i: 0 }] });
        return;
      }
      case 2: {
        const q = Number((take(f) as string[])[0]);
        f.step = 9;
        const type = (f.v.type ?? 'piercing') as DmgType;
        g.push('prog', { c: ctx({ self: u.id, own: -1, tgt: u.id, ent, names: { point: q } }), ps: [{ p: `core.spill.${type}`, i: 0 }] });
        return;
      }
      default: take(f); return g.drop();
    }
  },

  /** An activated ability, or an item used from the action bar. v: { u, r (act path), sel, opts?, item?, free? }. */
  ability(g, f) {
    const s = g.s, a = f.v, u = s.units[a.u], act = C.acts.get(a.r)!, sp = act.spec, sc = scan(act.prog), specs = sp.target ?? [];
    const src = a.sid === undefined ? null : g.srcOpt(a.sid);
    switch (f.step) {
      case 0: {
        const c: Ctx = (a.c = actCtx(s, u, act, a.opts, a.item)), k = costOf(g, u, sp.cost, c, 'ability');
        for (const o of a.opts ?? []) { const y = sp.opts?.find((q) => q.id === o)?.cost; if (y) { const m = costOf(g, u, y, c, 'ability'); k.ap += m.ap; k.nrg += m.nrg; k.hp += m.hp; } }
        const harmful = sp.harmful ?? sc.harmful, area = specs.some((t) => t.t === 'area'), melee = !area && specs[0]?.range === 'melee', r = reached(s, u, specs, a.sel ?? [], c);
        c.sel = a.sel ?? []; place(c, r);
        const n = openSrc(g, { k: a.item !== undefined ? 'item' : 'ability', by: u.id, ent: act.ent, name: act.name, harmful, damaging: sc.damaging, area, melee, ranged: !area && !melee && specs.some((t) => t.t === 'unit'), types: [...sc.types], tg: [...r.tg], aff: foes(s, u, extraAff(g, c, sp.affects, [...r.aff]), harmful), ...(sc.allChecked || sc.noDodge ? { noDodge: true } : {}), ...(sc.damaging && !sc.dice ? { flat: true } : {}), v: { hid: hasCond(u, 'hidden') && !hasCond(u, 'invisible') ? 1 : 0, hb: hiddenHelp(s, u, harmful, [act.prog], false), ...(a.opts ? { opts: a.opts } : {}) } });
        a.sid = n.id; c.src = n.id;
        g.emit('action', { u: u.id, k: a.item !== undefined ? 'item' : 'ability', ent: act.ent, name: act.name, ap: a.free ? 0 : k.ap, nrg: k.nrg, src: n.id, tg: r.tg, cells: r.cells, point: r.point });
        spendAp(g, u, a.free ? 0 : k.ap, act.name); spendNrg(g, u, k.nrg, act.name);
        if (k.luck) { u.luck -= k.luck; g.emit('luck', { u: u.id, was: u.luck + k.luck, now: u.luck }); }
        if (sp.limit) touchUsed(u, limitKey(sp.limit, a.r));
        if (!sp.cost.ap && sp.cost.ap !== undefined) touchUsed(u, `act:free:${a.r}`);
        if (a.item !== undefined) { const it = u.items[a.item]; const full = D.usesOf(it.e); if (full) { const left = (it.charges ?? full) - 1; if (left > 0) it.charges = left; else { it.q--; delete it.charges; } g.emit('item', { u: u.id, k: 'used', e: it.e, n: 1 }); } g.fire('itemUsed', { u: u.id, src: n.id, e: { kind: it.e } }); }
        f.step = 1;
        if (k.hp) g.push('lose', { u: u.id, n: k.hp, self: 1, sid: -1, why: act.name, ent: act.ent });
        return;
      }
      case 1: take(f); f.step = 2; if (src && src.harmful && src.aff.length) g.push('window', { sid: a.sid, w: 'redirect' }); return;
      case 2: take(f); f.step = 3; if (src && src.harmful && src.aff.length) g.push('window', { sid: a.sid, w: 'declare' }); return;
      case 3: {
        take(f);
        f.step = 4;
        if (!src || src.cancelled) return;
        // A Reaction felled its user, whose activation is over (5.8 step 1).
        if (cut(u)) { g.emit('note', { k: 'fails', u: u.id, src: a.sid, why: 'The activation has ended.' }); return; }
        if (specs.some((t) => t.t === 'area')) place(a.c, reached(s, u, specs, a.sel ?? [], a.c));
        g.push('prog', { c: a.c, ps: [{ p: act.prog, i: 0 }] });
        return;
      }
      case 4: take(f); f.step = 5; if (src?.harmful) unhide(g, u); g.push('srcEnd', { sid: a.sid }); return;
      case 5: take(f); f.step = 6; g.push('unseen', {}); return;
      default: take(f); return g.pop(1);
    }
  },
});

function moreTargets(s: State, u: Unit, specs: TargetSpec[], a: CastWork): Uid[] {
  const chosen = a.sel[0]?.u ?? [];
  return unitChoices(s, u, specs[0], a.c, []).filter((x) => !chosen.includes(x));
}

/* --------------------------------------------------------------- abilities */

export const actCtx = (s: State, u: Unit, act: CAct, opts?: string[], item?: number): Ctx => { void s; const c = ctx({ self: u.id, tgt: u.id, by: u.id, ent: act.ent, ...(opts?.length ? { opts } : {}) }); if (item !== undefined) setName(c, 'item', item); return c; };
/** Why an activated ability or item cannot be used now, whatever its target, or null. */
export function actNo(g: G, u: Unit, act: CAct, opts?: string[], item?: number, v?: Record<string, number>): string | null {
  const s = g.s, sp: ActSpec = act.spec, c = actCtx(s, u, act, opts, item);
  if (v) c.v = v;
  if (!on(u) && u.at !== 'swallowed') return 'Not on the board.';
  if (helpless(s, u)) return 'Cannot act.';
  if (sp.limit && (u.used[limitKey(sp.limit, act.path)] ?? 0) >= (sp.uses === undefined ? 1 : Number(typeof sp.uses === 'number' ? sp.uses : compile(sp.uses)(lookCtx(s, c))))) return sp.limit === 'act' ? 'Already used this activation.' : sp.limit === 'adventure' ? 'Already used this adventure.' : 'Already used this round.';
  if (sp.cost.ap === 0 && !sp.limit && u.used[`act:free:${act.path}`]) return 'Once each activation.';
  if (hasCond(u, 'silenced') && C.rules.get(act.ent)?.spec.tags?.includes('speech')) return 'Silenced.';
  if (act.if && !act.if(lookCtx(s, c))) return 'Not now.';
  const k = costOf(g, u, sp.cost, c, 'ability');
  for (const o of opts ?? []) { const y = sp.opts?.find((q) => q.id === o); if (!y) return 'No such option.'; if (y.if && !test(y.if, lookCtx(s, c))) return `${y.label}: not possible.`; if (y.cost) { const m = costOf(g, u, y.cost, c, 'ability'); k.ap += m.ap; k.nrg += m.nrg; k.hp += m.hp; } }
  if (!affords(u, k)) return k.ap > freeAp(u) ? `Needs ${k.ap} AP.` : k.nrg > freeNrg(u) ? `Needs ${k.nrg} NRG.` : 'Cannot pay for it.';
  return null;
}
export { loseAp, mods, PLUS, shapeOf, ectx };
export type { Op, Src };
