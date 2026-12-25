// The interpreter of the effect programs: one handler for each op of the closed vocabulary (docs/CONTRACTS.md, section 7).
import { C, type CRule } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { compile, dice, num, test, type ECtx } from './expr.ts';
import { ASSAULT, SCAN, affords, costOf, ctx, dodgeArgs, dodgeResult, ectx, openSrc, rerollBelow, type CheckArgs, type CheckResult, type Ctx } from './flow.ts';
import { cellsOf, terrKeyOf } from './geom.ts';
import { AUTO_PATH, prone, teleSquares, wakeGroup } from './move.ts';
import { ability, best, hasCond, named } from './query.ts';
import { rollNumber, terms } from './roll.ts';
import { area, dist, moved, on, zoneCells } from './space.ts';
import { AUTO, keepsTgt, lookCtx, maxOf, resolveWho, shapeOf, squareChoices, unitChoices } from './target.ts';
import { addCond, attach, attacksOf, clampPools, detach, endCond, felled, gainAp, gainNrg, giveThp, granted, heal, human, isEnemy, loseAp, negatives, shake, spendAp, spendNrg, until } from './unit.ts';
import { attackNo } from './attack.ts';
import { NEGATIVE, TAG, type Choice, type CondName, type DmgType, type Expiry, type Op, type Sel, type Side, type Sq, type Src, type TagName, type TargetSpec, type Uid, type Unit, type Zone } from './types.ts';

/** One level of a running program: its path, the op it is at, and what that op remembers between frames. */
export interface Level { p: string; i: number; st?: number; x?: Record<string, any>; r?: [Uid, Uid] }
export interface Run { g: G; f: import('./types.ts').Frame; c: Ctx; lv: Level; path: string; st: number; x: Record<string, any> }
/** Returns the step at which it wants to go on, or nothing when the op is done. */
type Exec<K extends Op['op']> = (r: Run, o: Extract<Op, { op: K }>) => number | void;

const DMG = new Set<string>(['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing']);
const CONDS = new Set<string>([...NEGATIVE, 'hidden', 'invisible', 'knockedOut']);

const ex = (r: Run, tgt?: Uid): ECtx => ectx(r.g, tgt === undefined ? r.c : { ...r.c, tgt });
/** Who counts as the source of what the program does: the owner of the rule. */
export const dealer = (c: Ctx): Uid => c.own;
/** Whose controller makes the choices. */
const chooser = (r: Run, who?: string): Unit | null => { const x = who ? resolveWho(r.g, r.c, who)[0] : r.c.own >= 0 ? r.c.own : r.c.self; return x === undefined || x < 0 ? null : r.g.s.units[x]; };
/** The combatants of an op, one by one checked against its `if`. A combatant that dodged the Source is left out, unless `apart`: what is no part of what it dodged. */
function targets(r: Run, who: string, cond?: string, any = false, apart = false): Uid[] {
  const s = r.g.s, src = r.g.srcOpt(r.c.src);
  return resolveWho(r.g, r.c, who).filter((u) => {
    const x = s.units[u];
    if (!any && x.at !== 'in' && x.at !== 'swallowed') return false;
    if (!apart && src?.dodged[u] === 1 && r.c.own !== u) return false;
    return !cond || test(cond, ex(r, keepsTgt(who) ? undefined : u));
  });
}
const sub = (r: Run, path: string, u?: Uid, it = false): boolean => {
  const l = C.progs.get(path);
  if (!l || !l.length) return false;
  (r.f.v.ps as Level[]).push({ p: path, i: 0, ...(u === undefined ? {} : { r: [r.c.tgt, r.c.it] as [Uid, Uid] }) });
  if (u !== undefined) { r.c.tgt = u; if (it) r.c.it = u; }
  return true;
};
const name = (r: Run): string => C.name(r.c.ent ?? r.path.split('#')[0]);
const entOf = (r: Run): string => r.c.ent ?? r.path.split('#')[0];
export const setName = (c: Ctx, k: string, v: any): void => { (c.names ??= {})[k] = v; };
/** Takes a Critical Cast bonus of the kind, once. */
const bonusOnce = (r: Run, k: string): boolean => { if (!r.c.names?.[k]) return false; delete r.c.names[k]; return true; };

/**
 * The Source that carries what this op does to others. A program inherits its own; what it does on somebody else's behalf,
 * or later than the effect that made it, is a Source of its own (4.5), and so is damage once the attack or Power has resolved (5.4.1).
 */
function carrier(r: Run, tg: Uid[], types: DmgType[], o: { damaging: boolean; noDodge?: boolean }): Src {
  const g = r.g, cur = g.srcOpt(r.c.src), by = dealer(r.c);
  if (cur && !cur.cancelled && !r.c.rec && !r.c.late && (cur.by === by || by < 0)) return cur;
  const k = r.c.ent?.startsWith('cond.') ? 'condition' : by < 0 ? 'hazard' : r.c.rec ? 'zone' : 'ability';
  const src = openSrc(g, { k, by, ent: entOf(r), name: name(r), damaging: o.damaging, harmful: true, types, tg: [...tg], aff: [...tg], ...(o.noDodge || r.c.rec ? { noDodge: true } : {}), ...(r.c.rx ? { viaReaction: true } : {}) });
  r.x.own = src.id;
  return src;
}
/** Did `u` choose the HP loss that the program is about to cause them (5.4.2)? A failed Check, a table, and an event are nobody's choice. */
function chosen(r: Run, u: Uid): boolean {
  const ps = r.f.v.ps as Level[];
  for (let k = ps.length - 1; k > 0; k--) {
    const o = C.prog(ps[k - 1].p)[ps[k - 1].i];
    if (o.op === 'check' || o.op === 'table' || (o.op === 'choose' && o.random)) return false;
    if (o.op === 'may' || o.op === 'choose') return chooser(r, o.who)?.id === u && !ps[k].p.endsWith('.else');
  }
  return u === r.c.own && !r.c.ev;
}
const TIMED = new Set<string>(['roundStart', 'roundEnd', 'actStart', 'actEnd', 'monsterPhaseStart', 'monsterPhaseEnd', 'partyPhaseStart', 'partyPhaseEnd']);
/** A rule that only waits for a moment of the round is a delayed part of its Source, which a Dodge does not cover (5.5.2). */
const delayed = (x: CRule): boolean => x.on.length > 0 && x.on.every((t) => TIMED.has(t.at)) && !x.acts.length && !x.reacts.length && !x.aura.length && !Object.keys(x.mods).length;
/** Extends an end-of-round duration by one round (a Critical Cast option of 8.2). */
const extended = (r: Run, e: Expiry): Expiry => (r.c.names?.critExtend && e.t === 'roundEnd' ? { t: 'roundEnd', r: e.r + 1 } : e);
const untilOf = (r: Run, t: Parameters<typeof until>[1], holder: Uid): Expiry => {
  const e = until(r.g.s, t, holder, r.c.own, r.c.src);
  if (e.t === 'src') { const src = r.g.srcOpt(r.c.src); if (src) (src.v ??= {}).tmp = 1; else return { t: 'roundEnd', r: r.g.s.round }; }
  return extended(r, e);
};
const values = (r: Run, v: Record<string, string | number> | undefined, tgt?: Uid): Record<string, number> | undefined => {
  if (!v) return undefined;
  const out: Record<string, number> = {};
  for (const k in v) out[k] = dice(v[k]).dice.length ? rollNumber(r.g, v[k], name(r), ex(r, tgt), { u: r.c.self, ent: entOf(r) }) : num(v[k], ex(r, tgt));
  return out;
};
const amountOf = (r: Run, roll: string | number, tgt: Uid | undefined, memo: string): number => {
  // One expression for several combatants is rolled once (8.2).
  if (dice(roll).dice.length) return (r.x[memo] ??= rollNumber(r.g, roll, name(r), ex(r, tgt), { u: r.c.self, ent: entOf(r) }));
  return num(roll, ex(r, tgt));
};

/** Ops that another module defines. src/monsters fills it: what only Monsters do. */
export const MORE: Record<string, (r: Run, o: any) => number | void> = {};
type Elsewhere = 'approach' | 'strike' | 'ability' | 'spend';
const EXEC: { [K in Exclude<Op['op'], Elsewhere>]: Exec<K> } = {
  damage(r, o) {
    const g = r.g;
    if (r.st === 0) {
      const tg = targets(r, o.to, o.if, false, !!r.c.late);
      if (!tg.length) { if (o.as) setName(r.c, o.as, 0); return; }
      const one = tg.length === 1 ? tg[0] : undefined;
      const type = (DMG.has(o.type) ? o.type : String(compile(o.type)(ex(r, one)))) as DmgType;
      const src = carrier(r, tg, [type, ...(o.also ?? []).map((a) => a.type)], { damaging: true, noDodge: o.noDodge });
      const t = terms(o.roll, type, ex(r, one));
      for (const a of o.also ?? []) { const y = terms(a.roll, a.type, ex(r, one)); t.base.push(...y.base); t.flat.push(...y.flat); }
      if (r.x.own !== undefined && !t.base.length) src.flat = true;
      const spell = src.k === 'power' || src.k === 'scroll';
      if (spell && bonusOnce(r, 'critDie')) { if (t.base.length) t.base[0].n++; else t.base.push({ n: 1, sides: 4, type }); }
      const half = o.half ? tg.filter((u) => test(o.half, ex(r, u))) : [];
      const sep = tg.length > 1 && (o.sep ?? (!spell && !src.area));
      g.push('harm', { u: src.by, sid: src.id, tg, base: t.base, flat: t.flat, ...(half.length ? { half } : {}), ...(sep ? { sep: true } : {}), ...(o.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }), why: name(r) });
      return 1;
    }
    if (r.st === 1) {
      const d = take(r.f) as { dealt: Record<number, number> } | null;
      let n = 0;
      for (const k in d?.dealt ?? {}) n += d!.dealt[k as any];
      if (o.as) { setName(r.c, o.as, n); setName(r.c, `${o.as}By`, d?.dealt ?? {}); }
      if (r.x.own !== undefined) { g.push('srcEnd', { sid: r.x.own }); return 2; }
    }
  },
  extra(r, o) {
    const src = r.g.srcOpt(r.c.src);
    if (!src) return;
    for (const u of targets(r, o.to, o.if)) {
      let n: number, type = o.type;
      if (o.roll === 'baseDie') { const d = Number(src.v?.die ?? 0); if (!d) continue; n = r.g.roll(d, name(r), { u: r.c.self, ent: entOf(r), src: src.id }); type ??= src.types[0]; } else n = amountOf(r, o.roll, u, 'extra');
      const all = ((src.v ??= {}).extra ??= {}) as Record<number, { n: number; type: DmgType; why: string }[]>;
      (all[u] ??= []).push({ n, type: (type ?? src.types[0]) as DmgType, why: name(r) });
      r.g.emit('note', { k: 'extra', u, src: src.id, n, type: type ?? src.types[0], ent: entOf(r) });
    }
  },
  lose(r, o) {
    const l = (r.x.l ??= targets(r, o.to, o.if)) as Uid[];
    if (r.st > 0) { const x = take(r.f); r.x.sum = (r.x.sum ?? 0) + (x?.n ?? 0); }
    if (r.st < l.length) {
      const u = l[r.st], n = amountOf(r, o.roll, u, 'n');
      if (n > 0) r.g.push('lose', { u, n, by: dealer(r.c), sid: r.c.src, ent: entOf(r), why: name(r), ...(chosen(r, u) ? { self: 1 } : {}) });
      return r.st + 1;
    }
    if (o.as) setName(r.c, o.as, r.x.sum ?? 0);
  },
  heal(r, o) {
    const s = r.g.s, src = r.g.srcOpt(r.c.src);
    if (r.st === 0) {
      r.x.l = targets(r, o.to, o.if);
      const l = r.x.l as Uid[];
      if (l.length && r.c.names?.critHeal) {
        const u = chooser(r);
        if (l.length > 1 && u && human(u.side)) { r.g.ask(u.side, 'units', u.id, 'Critical Cast: who regains 1d6 HP more?', l.map((x): Choice => ({ id: String(x), label: s.units[x].name, u: x })), { ent: 'rule.8-2' }); return 1; }
        r.f.v.$ = [String(l.reduce((a, b) => (s.units[b].hp - s.units[b].hpMax < s.units[a].hp - s.units[a].hpMax ? b : a)))];
      }
    }
    const l = r.x.l as Uid[], pick = take(r.f);
    let plus = -1, more = 0, sum = 0;
    if (Array.isArray(pick) && bonusOnce(r, 'critHeal')) { plus = Number(pick[0]); more = r.g.roll(6, 'Critical Cast', { u: r.c.self, ent: 'rule.8-2' }); }
    for (const u of l) sum += heal(r.g, s.units[u], amountOf(r, o.roll, u, 'n') + (u === plus ? more : 0), { by: r.c.own, src, ent: entOf(r) });
    if (o.as) setName(r.c, o.as, sum);
  },
  thp(r, o) { for (const u of targets(r, o.to, o.if)) giveThp(r.g, r.g.s.units[u], amountOf(r, o.n, u, 'n'), entOf(r)); },
  cond(r, o) {
    const s = r.g.s, src = r.g.srcOpt(r.c.src), by = dealer(r.c), names = [] as Uid[];
    for (const u of targets(r, o.to, o.if)) {
      const c = (CONDS.has(o.c) ? o.c : String(compile(o.c)(ex(r, u)))) as CondName;
      if (!c) continue;
      if (c === 'prone') { if (prone(r.g, s.units[u], by, -1, false, entOf(r))) names.push(u); continue; }
      if (addCond(r.g, s.units[u], c, { by, src, ent: entOf(r), ...(o.d ? { d: o.d } : {}), ...(o.until ? { until: untilOf(r, o.until, u) } : {}), ...(c === 'frightened' ? { of: by } : {}) })) names.push(u);
    }
    setName(r.c, 'took', names);
  },
  uncond(r, o) {
    const s = r.g.s;
    const l = (r.x.l ??= targets(r, o.to, o.if)) as Uid[];
    // A rule that takes away Hidden or Invisible keeps it away until the end of the round (826).
    const end = (u: Uid, cs: string[]): void => { let n = 0; for (const c of cs) if (endCond(r.g, s.units[u], c as CondName, { why: name(r), by: r.c.own, explicit: true })) n++; setName(r.c, 'ended', Number(r.c.names?.ended ?? 0) + n); };
    if (r.st > 0) { const p = take(r.f) as string[]; end(l[r.st - 1], p.filter((x) => x !== 'no')); }
    for (let i = r.st; i < l.length; i++) {
      const x = s.units[l[i]], can = o.c === 'any' ? x.cond.map((c) => c.c).filter((c) => c !== 'knockedOut') : o.c === 'negative' ? negatives(x) : (Array.isArray(o.c) ? o.c : [o.c]).filter((c) => hasCond(x, c));
      const n = o.n === undefined ? can.length : num(o.n, ex(r, x.id));
      if (!can.length) continue;
      const u = chooser(r);
      if (can.length <= n && !o.may) { end(x.id, can); continue; }
      if (!u || !human(u.side)) { end(x.id, o.may && u && isEnemy(s, u, x) ? [] : can.slice(0, n)); continue; }
      r.g.ask(u.side, 'pick', u.id, `${name(r)}: end what on ${x.name}?`, [...can.map((c): Choice => ({ id: c, label: C.name(`cond.${c}`) })), ...(o.may ? [{ id: 'no', label: 'Nothing' }] : [])], { max: n, ent: entOf(r), ctx: { u: x.id } });
      return i + 1;
    }
  },
  check(r, o) {
    const s = r.g.s, l = (r.x.l ??= targets(r, o.who, o.if)) as Uid[], res = (r.x.res ??= []) as (CheckResult & { u: Uid })[];
    // Even steps ask for a Check, odd steps read it and run its branch.
    if (r.st % 2 === 1) {
      const u = l[(r.st - 1) / 2], k = take(r.f) as CheckResult;
      res.push({ ...k, u });
      setName(r.c, 'nat', k.nat); setName(r.c, 'total', k.total);
      const e = r.path, at = keepsTgt(o.who) ? undefined : u;
      const other = o.crit && k.crit ? 'crit' : o.fumble && k.fumble ? 'fumble' : k.ok ? 'pass' : 'fail';
      save();
      if ((o as any)[other]) sub(r, `${e}.${other}`, at);
      return r.st + 1;
    }
    const u = l[r.st / 2];
    if (u === undefined) return save();
    const src = r.g.srcOpt(r.c.src), by = dealer(r.c), cast = o.ab === 'cast';
    // It is made against whoever asks for it, and the user's own against the one enemy that the source is aimed at (969, 1884). A Casting Check is made against 12.
    const at = src && !cast && src.by === u && src.tg.length === 1 ? src.tg[0] : -1, vs = by >= 0 && by !== u ? by : at >= 0 && isEnemy(s, s.units[u], s.units[at]) ? at : -1;
    const ab = cast ? (src?.trad === 'arcane' || src?.trad === 'psychic' ? 'INT' : 'SPI') : o.ab === 'best' ? ['STR', 'DEX', 'INT', 'SPI'] : o.ab;
    r.g.push('check', { u, ab, kind: cast ? 'cast' : o.terrain ? 'terrain' : 'check', why: name(r), ent: entOf(r), sid: r.c.src, ...(vs >= 0 ? { vs } : {}), ...(o.adv && test(String(o.adv), ex(r, u)) ? { adv: [name(r)] } : {}), ...(o.dis && test(String(o.dis), ex(r, u)) ? { dis: [name(r)] } : {}), against: o.against ?? (src?.k === 'power' || src?.k === 'scroll' ? 'power' : 'check'), e: { ent: entOf(r), trad: src?.trad, tier: src?.tier, byKind: by >= 0 ? s.units[by].kind : '' } } as CheckArgs as any);
    return r.st + 1;
    function save(): void { if (!o.as) return; setName(r.c, o.as, res.filter((x) => x.ok).map((x) => x.u)); setName(r.c, `${o.as}Failed`, res.filter((x) => !x.ok).map((x) => x.u)); }
  },
  push: forcedOp, pull: forcedOp, slide: forcedOp,
  shift: walkOp, move: walkOp,
  teleport(r, o) {
    const s = r.g.s, l = (r.x.l ??= targets(r, o.who, o.if, true)) as Uid[], u = s.units[l[r.st >> 1]];
    if (!u) return;
    if (r.st % 2 === 0) {
      const d = num(o.d, ex(r, u.id)) + (bonusOnce(r, 'critMove') ? 2 : 0), of = o.of ? s.units[resolveWho(r.g, r.c, o.of)[0]] : undefined;
      let to = -1;
      if (o.to) { to = squareOf(r, o.to); if (to < 0) return r.st + 2; r.f.v.$ = [String(to)]; return r.st + 1; }
      const near = o.near ? { u: s.units[resolveWho(r.g, r.c, o.near[0])[0]], d: num(o.near[1], ex(r, u.id)) * 2 } : undefined;
      const by = chooser(r);
      // Only a player sends a flyer into empty air (1355): whoever has no controller takes a place that holds them.
      const qs = teleSquares(s, u, { d: d * 2, of, los: o.los, near, air: !!by && human(by.side) && best(s, 'fly', u.id, 'max') !== null });
      if (!qs.length) { r.f.v.$ = ['no']; return r.st + 1; }
      if (!by || !human(by.side)) { r.f.v.$ = [String(AUTO.square(r.g, u, qs, name(r)))]; return r.st + 1; }
      r.g.ask(by.side, 'square', u.id, `${name(r)}: teleport ${u.id === by.id ? '' : `${u.name} `}where?`, [...qs.map((q): Choice => ({ id: String(q), label: sqName(s.map.w, q), sq: q })), ...(o.may ? [{ id: 'no', label: 'Do not' }] : [])], { ent: entOf(r) });
      return r.st + 1;
    }
    const p = take(r.f);
    if (Array.isArray(p) && p[0] !== 'no') r.g.push('place', { u: u.id, sq: Number(p[0]), by: dealer(r.c), sid: r.c.src, k: 'teleport' });
    return r.st + 1;
  },
  attack(r, o) {
    const s = r.g.s;
    const a = s.units[resolveWho(r.g, r.c, o.who)[0]];
    if (r.st === 0) r.x.left = o.count === undefined ? 1 : num(o.count, ex(r));
    if (r.st === 1) {
      const p = take(r.f) as string[] | null;
      if (!p || p[0] === 'no') { setName(r.c, 'hit', { dealt: 0 }); return; }
      const [w, nat, how, t] = p[0].split('|');
      r.x.left--;
      r.g.push('attack', { u: a.id, w: Number(w), ...(nat ? { nat } : {}), how, t: [Number(t)], free: 1, ...(o.chain === false ? { noChain: 1 } : {}), ...(o.noAbility ? { noAb: 1 } : {}), ...(o.adv ? { adv: [name(r)] } : {}), ...(o.dis ? { dis: [name(r)] } : {}), ...(o.mods ? { rule: `${r.path}.rule`, ruleV: r.c.v } : {}), ...(o.range !== undefined ? { range: num(o.range, ex(r)) } : {}), ...(r.c.rx ? { via: 1 } : {}), ent: entOf(r) });
      return 2;
    }
    if (r.st === 2) { const k = take(r.f); r.x.sum = (r.x.sum ?? 0) + Number(k?.dealt && typeof k.dealt === 'object' ? Object.values(k.dealt as Record<string, number>).reduce((m, n) => m + n, 0) : k?.dealt ?? 0); setName(r.c, 'hit', r.x.sum); setName(r.c, 'killed', k?.killed ?? []); setName(r.c, 'crit', k?.crit ? 1 : 0); }
    if (!a || r.x.left <= 0 || halted(r, a.id) || (o.if && !test(o.if, ex(r)))) return;
    const at = o.at === 'choose' ? s.units.filter((x) => x.at === 'in' && isEnemy(s, a, x)).map((x) => x.id) : resolveWho(r.g, r.c, o.at);
    const opts: Choice[] = [], seen = new Set<string>();
    for (const k of attacksOf(s, a)) {
      if (!granted(o, k)) continue;
      for (const t of at) {
        const id = `${k.w}|${k.nat ?? ''}|${k.how}|${t}`;
        if (seen.has(id) || attackNo(s, a, { w: k.w, nat: k.nat, how: k.how, t: [t], ...(r.c.rx ? { via: 1 as const } : {}), ...(o.range !== undefined ? { range: num(o.range, ex(r)) } : {}) })) continue;
        seen.add(id);
        opts.push({ id, label: `${k.p.name}${k.how === 'thrown' ? ' (thrown)' : ''}: ${s.units[t].name}`, u: t });
      }
    }
    if (!opts.length) return;
    if (!human(a.side)) { r.f.v.$ = [AUTO.option(r.g, a, opts, name(r))]; return 1; }
    if (opts.length === 1 && !o.may) { r.f.v.$ = [opts[0].id]; return 1; }
    r.g.ask(a.side, 'pick', a.id, `${name(r)}: attack`, [...opts, ...(o.may || r.x.left < num(o.count ?? 1, ex(r)) ? [{ id: 'no', label: 'No attack' }] : [])], { ent: entOf(r), ctx: { atk: 1 } });
    return 1;
  },
  grant(r, o) {
    const path = typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, s = r.g.s;
    const rule = C.rule(path);
    for (const u of targets(r, o.to, o.if, false, delayed(rule))) {
      const v = values(r, o.v as any, u) ?? (r.c.names?.vals as Record<string, number> | undefined);
      const plus = critPlus(r, rule);
      attach(r.g, s.units[u], path, r.c.own, untilOf(r, o.until, u), v || plus ? { ...v, ...plus } : undefined);
    }
  },
  revoke(r, o) { for (const u of targets(r, o.to, o.if, true)) detach(r.g, r.g.s.units[u], (x) => x.r === o.rule || C.rules.get(x.r)?.ent === o.rule || C.rules.get(x.r)?.key === o.rule, name(r)); },
  zone(r, o) {
    const s = r.g.s, path = typeof o.rule === 'string' ? o.rule : `${r.path}.rule`;
    const onWho = o.on ? resolveWho(r.g, r.c, o.on)[0] : o.at !== 'area' && o.at !== 'point' ? resolveWho(r.g, r.c, o.at)[0] : undefined;
    const sh = o.shape ? shapeOf(s, { shape: o.shape }, r.c) : null;
    let cs: Sq[] = [], radius: number | undefined;
    if (onWho !== undefined) { if (sh && 'aura' in sh) radius = sh.aura; else cs = cellsOf(s.map.w, s.units[onWho].sq, s.units[onWho].sz); } else if (o.at === 'area' && !sh) cs = (r.c.names?.cells as Sq[]) ?? []; else { const q = squareOf(r, 'point'); if (q < 0) return; cs = sh ? area(s, sh, { at: q }) : [q]; }
    const z: Zone = { id: r.g.id(), r: path, own: r.c.own, side: r.c.own >= 0 ? s.units[r.c.own].side : -1, name: o.name ?? C.rules.get(path)?.name ?? name(r), cells: cs, until: untilOf(r, o.until, onWho ?? r.c.self) };
    if (onWho !== undefined && radius !== undefined) { z.on = onWho; z.radius = radius; }
    for (const k of ['light', 'cover', 'hazard'] as const) if (o[k]) z[k] = true;
    if (o.dark) z.dark = o.dark;
    const v = { ...values(r, o.v as any), ...critPlus(r, C.rules.get(path)) };
    if (Object.keys(v).length) z.v = v;
    s.zones.push(z);
    if (o.terrain) { let t = 0; for (const k of (o.terrain.tags ?? []) as TagName[]) t |= TAG[k]; s.patches.push({ id: r.g.id(), cells: cs, name: z.name, zone: z.id, ...(o.terrain.type !== undefined ? { type: o.terrain.type } : {}), ...(t ? { addTags: t } : {}), ...(o.terrain.h !== undefined ? { elev: o.terrain.h } : {}) }); }
    if (o.hazard && !o.terrain) s.patches.push({ id: r.g.id(), cells: cs, name: z.name, zone: z.id, addTags: TAG.dangerous });
    s.terrKey = terrKeyOf(s);
    moved(s);
    setName(r.c, 'zone', z.id);
    r.g.emit('zone', { id: z.id, name: z.name, by: r.c.own, ent: entOf(r), cells: radius !== undefined ? zoneCells(s, z) : cs, on: z.on, radius, until: z.until, light: z.light, dark: z.dark, hazard: z.hazard, cover: z.cover });
  },
  ap: (r, o) => pools(r, o, (g, u, n, why, bonus) => (n < 0 ? -loseAp(g, u, -n, why) : gainAp(g, u, n, why, bonus))),
  nrg: (r, o) => pools(r, o, (g, u, n, why) => { if (n >= 0) return gainNrg(g, u, n, why); const k = Math.min(-n, u.nrg); if (k > 0) spendNrg(g, u, k, why); return -k; }),
  luck: (r, o) => pools(r, o, (g, u, n) => { const was = u.luck; if (n > 0 && named(g.s, 'noGain', u.id, 'luck')) return 0; u.luck = Math.max(0, Math.min(Math.max(was, u.luckMax), was + n)); if (u.luck !== was) g.emit('luck', { u: u.id, was, now: u.luck }); return u.luck - was; }),
  summon(r, o) {
    if (o.if && !test(o.if, ex(r))) return;
    if (r.st === 0) { r.g.push('summon', { c: r.c, key: o.key, n: o.n === undefined ? 1 : num(o.n, ex(r)), at: o.at ?? 'choose', range: o.range === undefined ? null : num(o.range, ex(r)), ...(o.at === 'point' ? { sq: squareOf(r, 'point') } : {}), ...(o.monster ? { monster: 1 } : {}), ...(o.act === undefined ? {} : o.act ? { now: 1 } : { idle: 1 }), ent: entOf(r) }); return 1; }
    setName(r.c, 'summoned', take(r.f) ?? []);
  },
  remove(r, o) {
    const s = r.g.s;
    for (const u of targets(r, o.who, o.if, true)) {
      const x = s.units[u];
      if (x.mon?.boss && o.how !== 'dead' && o.how !== 'defeated' && r.c.own !== u) { shake(r.g, x, name(r)); continue; }
      if (o.how === 'banished') { x.fromSq = x.sq; x.at = 'banished'; if (r.c.own >= 0) x.by = r.c.own; (x.x ??= {}).back = until(s, o.until, u, r.c.own) as any; if (x.thp) { r.g.emit('thp', { u, was: x.thp, now: 0, why: 'leaves the battlefield' }); x.thp = 0; } moved(s); r.g.emit('remove', { u, how: 'banished', sq: x.fromSq, ent: entOf(r) }); } else r.g.then('gone', { u, how: o.how, by: dealer(r.c) });
    }
  },
  if(r, o) { if (r.st) return; sub(r, `${r.path}.${test(o.if, ex(r)) ? 'then' : 'else'}`); return 1; },
  each(r, o) { const l = (r.x.l ??= targets(r, o.of, o.if)) as Uid[]; if (r.st >= l.length) return; sub(r, `${r.path}.do`, l[r.st], true); return r.st + 1; },
  repeat(r, o) { r.x.n ??= num(o.n, ex(r)); if (r.st >= r.x.n) return; setName(r.c, 'i', r.st + 1); sub(r, `${r.path}.do`); return r.st + 1; },
  choose(r, o) {
    if (r.st === 0) {
      const opts = o.opts.map((x, i) => ({ x, i })).filter(({ x }) => test(x.if, ex(r))).map(({ x, i }): Choice => ({ id: String(i), label: x.label }));
      const u = chooser(r, o.who);
      if (!opts.length) return;
      if (opts.length === 1) r.f.v.$ = [opts[0].id];
      else if (o.random || !u) r.f.v.$ = [opts[r.g.rd(opts.length, o.title, opts.map((x) => x.label))].id];
      else if (!human(u.side)) r.f.v.$ = [AUTO.option(r.g, u, opts, o.title)];
      else r.g.ask(u.side, 'pick', u.id, o.title, opts, { ent: entOf(r) });
      return 1;
    }
    if (r.st === 1) { const i = Number((take(r.f) as string[])[0]); setName(r.c, 'chosen', i); r.g.emit('note', { k: 'choice', u: r.c.self, text: o.opts[i].label, ent: entOf(r) }); sub(r, `${r.path}.opts.${i}`); return 2; }
  },
  may(r, o) {
    const u = chooser(r, o.who), g = r.g;
    if (r.st === 0) {
      if (o.if && !test(o.if, ex(r))) return;
      const k = u && o.cost ? costOf(g, u, o.cost, { ...r.c, self: u.id }, 'may') : null;
      if (!u || (k && !affords(u, k))) { sub(r, `${r.path}.else`); return 3; }
      r.x.k = k;
      if (human(u.side)) { g.ask(u.side, 'pick', u.id, name(r), [{ id: 'yes', label: o.label, ...(k ? { cost: { ap: k.ap, nrg: k.nrg, hp: k.hp, luck: k.luck } } : {}) }, { id: 'no', label: 'No' }], { ent: entOf(r) }); return 1; }
      r.f.v.$ = ['yes'];
      return 1;
    }
    if (r.st === 1) {
      const yes = (take(r.f) as string[])[0] === 'yes', k = r.x.k;
      if (!yes) { sub(r, `${r.path}.else`); return 3; }
      if (k) { spendAp(g, u!, k.ap, name(r)); spendNrg(g, u!, k.nrg, name(r)); if (k.luck) { u!.luck -= k.luck; g.emit('luck', { u: u!.id, was: u!.luck + k.luck, now: u!.luck }); } if (k.ap && u!.kind === 'hero' && u!.ap <= 0 && !u!.acted && !u!.acting) ASSAULT.check(g, u!); if (o.cost?.wound) u!.wounds += o.cost.wound; if (k.hp) { g.push('lose', { u: u!.id, n: k.hp, self: 1 }); return 2; } }
      sub(r, `${r.path}.do`); return 3;
    }
    if (r.st === 2) { take(r.f); sub(r, `${r.path}.do`); return 3; }
  },
  pickUnits(r, o) {
    const s = r.g.s;
    if (r.st === 0) {
      const u = s.units[r.c.self >= 0 ? r.c.self : r.c.own], l = u ? unitChoices(s, u, o.from, r.c) : [], n = Math.min(l.length, maxOf(s, o.from, r.c)), by = chooser(r, o.who);
      if (!n) { setName(r.c, o.as, []); return; }
      if (o.random) { const pool = [...l], out: Uid[] = []; while (out.length < n) out.push(pool.splice(r.g.rd(pool.length, o.title, pool.map((x) => s.units[x].name)), 1)[0]); setName(r.c, o.as, out); return; }
      if (!by || !human(by.side)) { setName(r.c, o.as, AUTO.units(r.g, by ?? u, l, n, o.title)); return; }
      if (l.length === n && !o.from.upTo) { setName(r.c, o.as, l); return; }
      r.g.ask(by.side, 'units', by.id, o.title, l.map((x): Choice => ({ id: String(x), label: s.units[x].name, u: x })), { min: o.from.upTo ? 0 : n, max: n, ent: entOf(r) });
      return 1;
    }
    setName(r.c, o.as, (take(r.f) as string[]).map(Number));
  },
  pickSquare(r, o) {
    const s = r.g.s;
    if (r.st === 0) {
      const u = s.units[r.c.self >= 0 ? r.c.self : r.c.own], l = u ? squareChoices(s, u, o.from as TargetSpec, r.c) : [], by = chooser(r, o.who);
      if (!l.length) { setName(r.c, o.as, -1); return; }
      if (o.random || !by || !human(by.side)) { setName(r.c, o.as, o.random ? l[r.g.rd(l.length, o.title)] : AUTO.square(r.g, by ?? u, l, o.title)); return; }
      r.g.ask(by.side, 'square', by.id, o.title, l.map((q): Choice => ({ id: String(q), label: sqName(s.map.w, q), sq: q })), { ent: entOf(r) });
      return 1;
    }
    setName(r.c, o.as, Number((take(r.f) as string[])[0]));
  },
  table(r, o) {
    if (r.st === 0) {
      const roll = (): number => r.g.roll(o.die, name(r), { u: r.c.self, ent: entOf(r) });
      let n = roll();
      if (o.adv || o.dis) { const m = roll(); n = o.adv ? Math.max(n, m) : Math.min(n, m); }
      setName(r.c, o.as ?? 'rolled', n);
      const i = o.rows.findIndex(([a, b]) => n >= a && n <= b);
      if (i >= 0) sub(r, `${r.path}.rows.${i}`);
      return 1;
    }
  },
  set(r, o) { setName(r.c, o.key, dice(o.v).dice.length ? rollNumber(r.g, o.v, name(r), ex(r), { u: r.c.self, ent: entOf(r) }) : typeof o.v === 'number' ? o.v : compile(o.v)(ex(r))); },
  endAct(r, o) {
    for (const u of targets(r, o.who, o.if)) {
      const x = r.g.s.units[u];
      if (x.mon?.boss && dealer(r.c) !== u) { shake(r.g, x, name(r)); continue; }
      if (x.acting) (x.x ??= {}).cut ||= 2; else if (o.skip && !x.acted) { x.acted = true; r.g.emit('note', { k: 'skipped', u, ent: entOf(r) }); }
    }
  },
  extraAct(r, o) { const l = (r.x.l ??= targets(r, o.who, o.if)) as Uid[]; if (r.st >= l.length) { take(r.f); return; } r.g.push('activation', { u: l[r.st], extra: 1 }); return r.st + 1; },
  wake(r, o) {
    const s = r.g.s;
    if (o.if && !test(o.if, ex(r))) return;
    if (o.who === 'all') { for (const g of s.groups) wakeGroup(r.g, g.n, name(r), r.c.own); return; }
    if (o.r !== undefined) { const u = s.units[r.c.self], d = num(o.r, ex(r)) * 2, q = squareOf(r, 'point'); for (const x of s.units) if (x.at === 'in' && x.group > 0 && !s.groups[x.group - 1].awake && (q >= 0 ? dist(s, { ...x, sq: q, sz: 0 } as Unit, x) <= d : dist(s, u, x) <= d)) wakeGroup(r.g, x.group, name(r), r.c.own); return; }
    for (const u of o.who === 'group' ? [r.c.self] : targets(r, o.who)) if (s.units[u].group > 0) wakeGroup(r.g, s.units[u].group, name(r), r.c.own);
  },
  coins(r, o) {
    const s = r.g.s, own = s.units[r.c.own >= 0 ? r.c.own : r.c.self], side = (own && own.side !== 2 ? own.side : 0) as Side, p = s.parties[o.to === 'rival' ? 1 - side : side];
    const n = dice(o.n).dice.length ? rollNumber(r.g, o.n, name(r), ex(r), { ent: entOf(r) }) : num(o.n, ex(r));
    if (!p || !n) return;
    // 10.5.11: nothing is banked before the result, unless the text says so.
    const ent = entOf(r), kind = o.kind ?? (ent.startsWith('sec.') ? 'secondary' : 'primary');
    p.coins.push({ n, why: o.why ?? name(r), banked: !!o.banked, kind, ent });
    r.g.emit('coins', { side: p.side, n, why: o.why ?? name(r), ent, kind });
  },
  treasure(r, o) { if (r.st === 0) { const u = o.to ? resolveWho(r.g, r.c, o.to)[0] : r.c.self; r.g.push('treasure', { u, n: o.n === undefined ? 1 : num(o.n, ex(r)), mode: o.mode ?? 'normal', ...(o.tier !== undefined ? { tier: num(o.tier, ex(r)) } : {}), ent: entOf(r) }); return 1; } take(r.f); },
  item(r, o) {
    for (const u of targets(r, o.to)) {
      const x = r.g.s.units[u], n = o.n === undefined ? 1 : num(o.n, ex(r)), i = x.items.findIndex((y) => y.e === o.e && !y.slot);
      if (o.take) { if (i >= 0) x.items[i].q = Math.max(0, x.items[i].q - n); } else if (i >= 0) x.items[i].q += n; else x.items.push({ e: o.e, q: n, ...(/^(pot|psn|scr)\./.test(o.e) ? { slot: 'consumable' as const } : {}) });
      r.g.emit('item', { u, k: o.take ? 'used' : 'gained', e: o.e, n, ent: entOf(r) });
    }
  },
  use(r, o) { const u = r.g.s.units[r.c.self]; if (u) u.used[`${o.key ?? 'round'}:${o.r}`] = 1; },
  survive(r, o) { for (const u of targets(r, o.to, o.if)) (r.g.s.units[u].x ??= {}).survive = num(o.hp, ex(r, u)); },
  nowound(r, o) { for (const u of targets(r, o.to, o.if)) (r.g.s.units[u].x ??= {}).noWound = 1; },
  reroll(r, o) { if (!o.if || test(o.if, ex(r))) rerollBelow(r.g); },
  note(r, o) { r.g.emit('note', { k: 'text', u: r.c.self, text: o.text, ent: entOf(r) }); },
  custom(r, o) {
    if (r.st === 0) { r.g.push(`x:${o.fn}`, { a: o.a ?? {}, c: r.c, path: r.path }); return 1; }
    const k = take(r.f);
    if (k && typeof k === 'object' && !Array.isArray(k) && k.names) for (const n in k.names) setName(r.c, n, k.names[n]);
  },
};

function pools(r: Run, o: { to: string; n: string | number; if?: string; bonus?: boolean }, f: (g: G, u: Unit, n: number, why: string, bonus: boolean) => number): void {
  let sum = 0;
  const src = r.g.srcOpt(r.c.src);
  for (const u of targets(r, o.to, o.if)) sum += f(r.g, r.g.s.units[u], amountOf(r, o.n, u, 'n'), name(r), o.bonus ?? (src?.k === 'power' || src?.k === 'scroll'));
  setName(r.c, 'got', sum);
  for (const u of resolveWho(r.g, r.c, o.to)) clampPools(r.g, r.g.s.units[u]);
}
function forcedOp(r: Run, o: Extract<Op, { op: 'push' | 'pull' | 'slide' }>): number | void {
  const l = (r.x.l ??= targets(r, o.to, o.if)) as Uid[], u = l[r.st];
  if (r.st > 0) { const k = take(r.f); if (k) { setName(r.c, 'moved', k.moved); setName(r.c, 'collided', k.collision ? 1 : 0); } }
  if (u === undefined) return;
  if (r.st === 0) r.x.plus = bonusOnce(r, 'critMove') ? 2 : 0;
  const d = num(o.d, ex(r, u)) + (r.st === 0 ? r.x.plus : 0), by = dealer(r.c);
  const from = o.op === 'slide' ? {} : o.from === 'point' ? { pt: squareOf(r, 'point') } : { from: resolveWho(r.g, r.c, o.from ?? (r.c.own >= 0 && r.c.own !== u ? 'own' : 'self'))[0] ?? by };
  if (d > 0) r.g.push('forced', { u, k: o.op, d, ...from, by, sid: r.c.src, ...(o.op === 'slide' && o.dir === 'random' ? { rnd: 1 } : {}), ...(o.collide ? { collide: `${r.path}.collide`, c: { ...r.c, tgt: u } } : {}) });
  return r.st + 1;
}
/** Its user fell in their own activation while this was under way: no more attacks and no more movement, on their feet again or not (5.8 step 1). */
const halted = (r: Run, u: Uid): boolean => felled(r.g.s.units[u]) && !r.c.rx && r.g.srcOpt(r.c.src)?.by === u;
function walkOp(r: Run, o: Extract<Op, { op: 'shift' | 'move' }>): number | void {
  const l = (r.x.l ??= targets(r, o.who, o.if)) as Uid[], u = l[r.st];
  if (r.st > 0) { const k = take(r.f); setName(r.c, 'walked', k?.moved ?? 0); }
  if (u === undefined) return;
  const d = num(o.d, ex(r, u)) + (r.st === 0 && bonusOnce(r, 'critMove') ? 2 : 0);
  const one = (w?: string): Uid | undefined => (w ? resolveWho(r.g, r.c, w)[0] : undefined);
  if (d > 0 && !halted(r, u)) r.g.push('walk', { u, mode: o.op === 'shift' ? 'shift' : 'walk', d: d * 2, ...(o.op === 'move' ? { move: 1 } : {}), ...(o.noReflex ? { noReflex: 1 } : {}), ...(o.toward ? { toward: one(o.toward) } : {}), ...(o.away ? { away: one(o.away) } : {}), title: `${name(r)}: ${o.op === 'shift' ? 'Shift' : 'move'} up to ${d}"`, ent: entOf(r) });
  return r.st + 1;
}
/** 8.2: +1 to one printed AV, mitigation, Check, or Speed bonus. Stored on the instance as '+key'. */
export const PLUS = ['av', 'ad', 'reduce', 'check', 'dodge', 'cast', 'speed'] as const;
function critPlus(r: Run, rule: ReturnType<typeof C.rules.get>): Record<string, number> | undefined {
  if (!r.c.names?.critPlus || !rule) return undefined;
  const k = PLUS.find((q) => rule.mods[q]?.some((m) => m.dice || (m.v !== null && typeof m.raw !== 'string' ? Number(m.raw) > 0 : true))) ?? rule.aura.flatMap((a) => PLUS.filter((q) => a.rule.mods[q]))[0];
  if (!k) return undefined;
  delete r.c.names.critPlus;
  return { [`+${k}`]: 1 };
}
/** A square that a choice or a name holds. */
function squareOf(r: Run, k: string): Sq {
  const sel = r.c.sel as Sel[] | undefined, n = r.c.names;
  if (k.startsWith('$')) { const v = n?.[k.slice(1)]; return typeof v === 'number' ? v : -1; }
  if (/^t\d$/.test(k)) { const x = sel?.[Number(k[1])]; return x?.sq?.[0] ?? x?.at ?? (x?.u?.length ? r.g.s.units[x.u[0]].sq : -1); }
  if (typeof n?.point === 'number') return n.point;
  for (const x of sel ?? []) { if (x?.sq?.length) return x.sq[0]; if (x?.at !== undefined) return x.at; }
  return -1;
}
export const sqName = (w: number, q: Sq): string => { const x = q % w; return `${x >= 26 ? 'A' : ''}${String.fromCharCode(65 + (x % 26))}${((q / w) | 0) + 1}`; };

const HOSTILE = new Set<Op['op']>(['cond', 'lose', 'push', 'pull', 'slide', 'check', 'grant', 'ap', 'nrg', 'remove', 'endAct', 'teleport', 'zone', 'if', 'each']);

defOps({
  /** Runs an op list. v: { c: Ctx, ps: Level[] }. Ends without a result. */
  prog(g, f) {
    const v = f.v as { c: Ctx; ps: Level[] }, s = g.s;
    for (let guard = 0; guard < 20000; guard++) {
      const lv = v.ps[v.ps.length - 1];
      if (!lv) return g.drop();
      const ops = C.prog(lv.p);
      if (lv.i >= ops.length) { v.ps.pop(); if (lv.r) { v.c.tgt = lv.r[0]; v.c.it = lv.r[1]; } continue; }
      const o = ops[lv.i];
      if (lv.st === undefined) {
        delete f.v.$;
        // A Dodge is rolled before the Source does anything to that combatant.
        if (HOSTILE.has(o.op)) { const src = g.srcOpt(v.c.src), d = src?.rx.find((x) => x.k === 'dodge' && x.st === 0 && s.units[x.for]?.at === 'in'); if (src && d && src.by === v.c.own) { d.st = 1; g.push('dodgeNow', { sid: src.id, u: d.for }); return; } }
        lv.x = {};
      }
      const r: Run = { g, f, c: v.c, lv, path: `${lv.p}.${lv.i}`, st: lv.st ?? 0, x: lv.x! };
      const top = s.stack.length, h = (EXEC[o.op as keyof typeof EXEC] ?? MORE[o.op]) as Exec<any>;
      if (!h) throw new Error(`No op "${o.op}" (${r.path})`);
      const n = h(r, o as never);
      if (n === undefined) { lv.i++; delete lv.st; delete lv.x; } else { lv.st = n as number; if (r.x !== lv.x) lv.x = r.x; }
      if (s.stack.length !== top || s.stack[top - 1] !== f || s.ask || g.pending.length || g.next.length || s.over) return;
    }
    throw new Error(`Program ${v.ps[0]?.p} does not end`);
  },
  dodgeNow(g, f) {
    const src = g.srcOpt(f.v.sid), u = g.s.units[f.v.u];
    if (!src) return g.drop();
    if (f.step === 0) { f.step = 1; g.push('check', dodgeArgs(src, u) as any); return; }
    dodgeResult(g, src, u, take(f) as CheckResult);
    g.drop();
  },
});

/* ------------------------------------------------------- what a program does */

export interface Scan { damaging: boolean; types: DmgType[]; harmful: boolean; heals: boolean; buffs: boolean; moves: boolean; summons: boolean; checks: boolean; extends: boolean; plus: boolean; allChecked: boolean; /** It rolls damage dice. */ dice: boolean; /** Harm in it says that it cannot be Dodged. */ noDodge: boolean; /** Its user makes a Check. */ own: boolean; /** It makes an attack, which is a source of its own. */ hits: boolean }
const scans = new WeakMap<Op[], Scan>();
/** Reads a program without running it: damage types, harm, and what a Critical Cast could improve. */
export function scan(path: string): Scan {
  const ops = C.progs.get(path) ?? [];
  const hit = scans.get(ops);
  if (hit) return hit;
  const r: Scan = { damaging: false, types: [], harmful: false, heals: false, buffs: false, moves: false, summons: false, checks: false, extends: false, plus: false, allChecked: false, dice: false, noDodge: false, own: false, hits: false };
  scans.set(ops, r);
  let outside = false;
  const walk = (p: string, foe: boolean, checked: boolean): void => {
    (C.progs.get(p) ?? []).forEach((o, i) => {
      const q = `${p}.${i}`, x = o as any, hurts = x.to !== 'self' && x.to !== 'own' && x.who !== 'self';
      switch (o.op) {
        case 'damage': r.damaging = true; if ([o.roll, ...(o.also ?? []).map((a) => a.roll)].some((n) => dice(n).dice.length)) r.dice = true; if (hurts && o.noDodge) r.noDodge = true; if (DMG.has(o.type) && !r.types.includes(o.type as DmgType)) r.types.push(o.type as DmgType); for (const a of o.also ?? []) if (!r.types.includes(a.type)) r.types.push(a.type); if (hurts) { r.harmful = true; if (!checked && !o.half) outside = true; } break;
        case 'extra': if (o.roll === 'baseDie' || dice(o.roll).dice.length) r.dice = true; break;
        case 'lose': if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'cond': if (hurts && (NEGATIVE.has(o.c as CondName) || !CONDS.has(o.c))) { r.harmful = true; if (!checked) outside = true; } if (o.until === 'roundEnd') r.extends = true; if (!NEGATIVE.has(o.c as CondName)) r.buffs = true; break;
        case 'push': case 'pull': case 'slide': r.moves = true; if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'shift': case 'move': case 'teleport': r.moves = true; break;
        case 'heal': r.heals = true; break;
        case 'thp': r.buffs = true; break;
        case 'summon': r.summons = true; break;
        case 'check': r.checks = true; if (o.who === 'self' || o.who === 'own') r.own = true; break;
        case 'attack': r.hits = true; break;
        case 'grant': case 'zone': { const rule = C.rules.get(typeof o.rule === 'string' ? o.rule : `${q}.rule`); r.buffs = true; if (o.until === undefined || o.until === 'roundEnd') r.extends = true; if (rule && (PLUS.some((k) => rule.mods[k]) || rule.aura.some((a) => PLUS.some((k) => a.rule.mods[k])))) r.plus = true; break; }
      }
      for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(x[k])) walk(`${q}.${k}`, foe, checked || (o.op === 'check' && o.who !== 'self'));
      if (o.op === 'choose') o.opts.forEach((_, j) => walk(`${q}.opts.${j}`, foe, checked));
      if (o.op === 'table') o.rows.forEach((_, j) => walk(`${q}.rows.${j}`, foe, checked));
    });
  };
  walk(path, true, false);
  r.allChecked = r.harmful && r.checks && !outside;
  return r;
}
SCAN.of = scan;
export { ability, attach, AUTO_PATH, lookCtx, on };
