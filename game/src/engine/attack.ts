// Weapon and natural attacks (5.2), and the damage of Powers, hazards, and everything else that rolls dice against combatants.
import { C } from './content.ts';
import { defOps, take, type G } from './core.ts';
import type { Term } from './data.ts';
import { closeSrc, ctx, ectx, listens, lucky, openSrc, payable, settle, waiting, type CheckArgs, type CheckResult } from './flow.ts';
import { fixed, type DmgArgs, type DmgResult } from './hp.ts';
import { allied, amount, best, flag, hasCond, inPlay, mods, spend, sum } from './query.ts';
import { buildRoll, pool, terms, type Rolled, type RollSpec } from './roll.ts';
import { abilityMod, addCond, attach, cut, detach, endCond, firedNat, hasTrait, helpless, human, isEnemy, isOffhand, profile, reachOf, ready, swimming, touchUsed, until, type Prof } from './unit.ts';
import { cond } from './unit.ts';
import { adj, covered, dist, higherThan, ignoresInvisible, reaches, unseen, view } from './space.ts';
import { AUTO } from './target.ts';
import type { Choice, DmgType, Src, State, Uid, Unit } from './types.ts';

export type How = 'melee' | 'ranged' | 'thrown';
export interface AtkDecl { w: number; w2?: number; nat?: string; how: How; t: Uid[]; sweep?: boolean; two?: boolean }
export interface AtkArgs extends AtkDecl {
  u: Uid;
  /** Rolls with Disadvantage or Advantage by the rule that grants it. */
  dis?: string[];
  adv?: string[];
  /** Reflex Attack. */
  reflex?: 1;
  /** Granted by a Reaction: outside the Multiple Attacks chain. */
  via?: 1;
  /** Costs nothing, and by default still counts in the chain. */
  free?: 1;
  noChain?: 1;
  cleave?: 1;
  /** Began after the attacker's own activation was cut short, so that does not stop it. */
  late?: 1;
  /** Does not add STR or DEX. */
  noAb?: 1;
  /** Rule that applies to this attack only. */
  rule?: string;
  ruleV?: Record<string, number>;
  opts?: string[];
  /** Range allowed by the rule that grants it, in inches. */
  range?: number;
  /** Targets whose choice is fixed by a rule skip nothing else. */
  ent?: string;
}

/** Range in half inches of a ranged or thrown attack. */
export function rangeOf(s: State, u: Unit, p: Prof): number {
  const src = { weapon: p.weapon, nat: p.nat, ranged: true, thrown: p.thrown, k: 'attack', v: { traits: p.traits } } as unknown as Src;
  let r = p.range;
  const set = best(s, 'rangeSet', u.id, 'max', { src });
  if (set !== null) r = Math.max(r, set);
  r += sum(s, 'range', u.id, { src });
  const cap = best(s, 'rangeMax', u.id, 'min', { src });
  if (cap !== null) r = Math.min(r, cap);
  return Math.max(0, r) * 2;
}

/** Why this combatant cannot make that attack at all, whoever the target is, or null. */
export function weaponNo(s: State, u: Unit, a: AtkDecl & { via?: 1 }): string | null {
  if (u.at !== 'in') return 'Not on the board.';
  if (helpless(s, u)) return 'Cannot attack now.';
  if (flag(s, 'noAttack', u.id)) return 'A rule prevents attacks.';
  if (!a.nat) { const r = ready(u, a.w, a.how === 'thrown' ? 'melee' : a.how); if (r) return r; } else if (a.how === 'ranged' && firedNat(u).includes(a.nat)) return 'It must be reloaded.';
  if (a.w2 !== undefined) {
    const r = ready(u, a.w2, a.how === 'thrown' ? 'melee' : a.how);
    if (r) return r;
    if (!hasTrait(profile(s, u, a.w, undefined, a.how), 'light') || !hasTrait(profile(s, u, a.w2, undefined, a.how), 'light')) return 'Both weapons must be Light.';
  }
  const p = profile(s, u, a.w, a.nat, a.how);
  if (p.melee ? p.reach <= 0 : p.range <= 0) return a.how === 'melee' ? 'It cannot be used in melee.' : 'It cannot be used at range.';
  if (!a.via && u.acting) { const m = best(s, 'attackMax', u.id, 'min'); if (m !== null && (u.used['act:attacks'] ?? 0) >= m) return `No more than ${m} weapon attack${m === 1 ? '' : 's'} in an activation.`; }
  return null;
}
/** Why `t` is not a legal target for it, or null. */
export function targetNo(s: State, u: Unit, t: Unit, a: AtkDecl & { range?: number }): string | null {
  if (t.at !== 'in') return 'It is not on the board.';
  if (!isEnemy(s, u, t)) return 'It is not an enemy.';
  if (t.x?.inert) return 'It cannot be attacked.';
  const hid = unseen(s, u, t);
  if (hid) return hid;
  if (flag(s, 'noAttack', u.id, { tgt: t.id })) return 'A rule prevents that attack.';
  for (const w of a.w2 === undefined ? [a.w] : [a.w, a.w2]) {
    const p = profile(s, u, w, a.nat, a.how);
    if (p.melee) { if (!reaches(s, u, t, reachOf(s, u, p))) return 'Out of reach.'; } else { const v = view(s, u, t, a.range === undefined ? rangeOf(s, u, p) : a.range * 2); if (!v.ok) return v.why; }
  }
  return null;
}
export function attackNo(s: State, u: Unit, a: AtkArgs | (AtkDecl & { u?: Uid; via?: 1; range?: number })): string | null {
  const no = weaponNo(s, u, a);
  if (no) return no;
  if (!a.t.length) return 'No target.';
  if (a.t.length > 1 && !a.sweep) return 'One target only.';
  if (a.sweep) {
    if (a.how !== 'melee' || !hasTrait(profile(s, u, a.w, a.nat, 'melee'), 'sweep')) return 'It has no Sweep.';
    if (a.t.some((t) => flag(s, 'custom', t, { by: u.id, tgt: u.id, e: { k: 'noSweep' } }))) return 'Sweep cannot be used there.';
  }
  for (const t of a.t) { const n = targetNo(s, u, s.units[t], a); if (n) return n; }
  return null;
}

/** Writes on the Source what the rules may ask about this attack with this weapon. */
function describe(src: Src, u: Unit, p: Prof, a: AtkArgs): void {
  src.ent = p.ent; src.name = p.name;
  src.weapon = p.weapon >= 0 ? p.weapon : undefined; src.nat = p.nat;
  if (src.weapon === undefined) delete src.weapon;
  if (src.nat === undefined) delete src.nat;
  src.melee = p.melee; src.ranged = p.ranged; if (p.thrown) src.thrown = true;
  Object.assign((src.v ??= {}), { traits: p.traits, metal: p.metal, magical: p.magical, two: p.two, offhand: p.offhand && a.w2 === undefined, unarmed: p.unarmed, light: a.w2 !== undefined });
}
const typesOf = (s: State, sp: RollSpec, src: Src): DmgType[] => { const p = pool(s, sp, src); const out: DmgType[] = []; for (const x of [...p.base, ...p.flat, ...p.bonus]) if (!out.includes(x.type)) out.push(x.type); return out; };

/** The damage roll of an attack as the rules stand now (5.2 step 3, 2.4.1). */
export function attackRoll(s: State, u: Unit, a: AtkArgs, src: Src, w: number): RollSpec {
  const p = profile(s, u, w, a.nat, a.how, a.two);
  const one = a.t.length === 1 ? s.units[a.t[0]] : null;
  const adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
  const nth = Number(src.v?.nth ?? 0);
  if (nth >= 2) {
    const agile = hasTrait(p, 'agile') && !a.nat && (u.used[`act:with:${w}`] ?? 0) === 2;
    if (!agile && !flag(s, 'noChain', u.id, { src, tgt: one?.id })) dis.push('Multiple Attacks');
  }
  if (a.reflex && !flag(s, 'custom', u.id, { src, tgt: one?.id, e: { k: 'reflexPlain' } })) dis.push('Reflex Attack');
  if (a.sweep) dis.push('Sweep');
  if (u.mon?.shakenRoll) dis.push('Shaken');
  if (src.v?.hid) adv.push('Hidden');
  if (hasCond(u, 'blinded')) dis.push('Blinded');
  if (hasCond(u, 'weakened')) dis.push('Weakened');
  if (swimming(s, u) && best(s, 'swim', u.id, 'max') === null && !flag(s, 'ignoreTerrain', u.id, { e: { kind: 'water' } })) dis.push('Deep Water');
  if (one) {
    if (higherThan(u, one)) adv.push('higher elevation');
    if (cond(u, 'frightened')?.of === one.id) dis.push('Frightened');
    if (hasCond(one, 'prone')) { if (p.melee) adv.push('Prone target'); else if (dist(s, u, one) > 4) dis.push('Prone target'); }
    if (hasCond(one, 'invisible') && !ignoresInvisible(s, u, one)) dis.push('Invisible target');
    if (p.ranged && covered(s, u, [one.id], a.range === undefined ? rangeOf(s, u, p) : a.range * 2)) dis.push('Cover');
  }
  const type = p.dice[0]?.type ?? p.flat[0]?.type ?? 'blunt';
  const flat = p.flat.map((f) => ({ ...f }));
  if (p.plus) flat.push({ n: p.plus, type, why: `Enchanted +${p.plus}` });
  if (p.ab && !a.noAb) {
    const n = p.ab === 'best' ? Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) : abilityMod(s, u, p.ab);
    if (n) flat.push({ n, type, why: p.ab === 'best' ? (abilityMod(s, u, 'STR') >= abilityMod(s, u, 'DEX') ? 'STR' : 'DEX') : p.ab });
  }
  const choice = src.v?.dtype as DmgType | undefined;
  const base: Term[] = p.dice.map((d, i) => (i === 0 && choice ? { ...d, type: choice } : { ...d }));
  if (choice) for (const f of flat) if (f.type === type) f.type = choice;
  const mw = hasTrait(p, 'masterwork') || p.quals.includes('qual.w.masterwork');
  return { u: u.id, sid: src.id, tgt: one ? one.id : -1, base, flat, adv, dis, traits: p.traits, why: p.name, ...(p.one || a.sweep || (p.offhand && a.w2 === undefined && !flag(s, 'custom', u.id, { src, e: { k: 'offhandDice' } })) ? { one: true } : {}), ...(mw && !u.used[`round:masterwork:${w}`] ? { master: `round:masterwork:${w}` } : {}) };
}

/** Heroes who may spend Luck on a damage roll: its source, and those it directly affects (2.10). */
const luckFor = (s: State, src: Src, tg: Uid[]): Uid[] => lucky(s, [src.by, ...tg.filter((t) => src.dodged[t] !== 1)]);
const roman = (r: Rolled): string => (r.tm ? 'Total Miss' : `${r.total}${r.crit ? ', Critical Hit' : ''}`);

/** Builds a roll, paying for what it used. `first` is false for a Luck rebuild. */
function build(g: G, src: Src, sp: RollSpec, first: boolean): Rolled {
  const u = sp.u >= 0 ? g.s.units[sp.u] : null;
  // Only a commitment that can still be paid rerolls the 1 (1433). One that no 1 has called on yet may answer a roll rebuilt with Luck.
  const conv = u ? waiting(src, 'baseOne', -1).filter((i) => src.rx[i].u === u.id && payable(g.s, src, i)) : [];
  const o = buildRoll(g, { ...sp, one1: conv.length > 0, ...(first ? {} : { master: undefined }) });
  if (o.usedOne) settle(g, src, conv[0]);
  if (o.usedMaster && sp.master && u) u.used[sp.master] = 1;
  (src.v ??= {}).spent = 1;
  SPENT.set(src, o.spend);
  return o.r;
}
/** Limited modifiers that the latest roll used: marked as used once the roll is final. Never outlives one step chain: rebuilt from the pool when missing. */
const SPENT = new WeakMap<Src, ReturnType<typeof buildRoll>['spend']>();
function commitSpend(s: State, src: Src, sp: RollSpec): void { const m = s.units[sp.u]?.mon; if (m?.shakenRoll) m.shakenRoll = false; spend(s, SPENT.get(src) ?? pool(s, sp, src).spend); SPENT.delete(src); }

defOps({
  attack(g, f) {
    const s = g.s, a = f.v as unknown as AtkArgs & Record<string, any>;
    const u = s.units[a.u];
    const src = f.step > 0 && a.sid !== undefined ? g.srcOpt(a.sid) : null;
    /** Felled in its own activation while the attack is under way: the activation is over, on its feet again or not (5.8 step 1). */
    const halted = (): boolean => cut(u) && !a.via && !a.late;
    const lost = (why: string): void => { g.emit('note', { k: 'fails', u: u.id, src: a.sid, why }); f.step = 10; };
    switch (f.step) {
      case 0: {
        const no = attackNo(s, u, a);
        if (no) { g.emit('note', { k: 'illegal', u: u.id, why: no }); return g.pop(null); }
        const p = profile(s, u, a.w, a.nat, a.how, a.two), p2 = a.w2 === undefined ? null : profile(s, u, a.w2, undefined, a.how);
        if (cut(u)) a.late = 1;
        const chained = !a.via && !a.noChain && u.acting && (u.kind === 'hero' || u.kind === 'hireling' || u.kind === 'companion');
        if (chained) u.chain++;
        if (u.acting && !a.via) { u.used['act:attacks'] = (u.used['act:attacks'] ?? 0) + 1; if (a.w >= 0) touchUsed(u, `act:with:${a.w}`); if (a.w2 !== undefined) touchUsed(u, `act:with:${a.w2}`); }
        const n = openSrc(g, { k: 'attack', by: u.id, ent: p.ent, name: p2 ? `${p.name} and ${p2.name}` : p.name, melee: p.melee, ranged: p.ranged, thrown: p.thrown, tg: [...a.t], aff: [...a.t], viaReaction: !!a.via });
        a.sid = n.id;
        n.v = { nth: chained ? u.chain : 0, hid: hasCond(u, 'hidden') && !hasCond(u, 'invisible'), moved: Number(u.x?.moved ?? 0), free: !!a.free, reflex: !!a.reflex, ...(a.opts ? { opts: a.opts } : {}), ...(p.choice ? { dtype: (a.opts ?? []).map((o) => o.replace(/^type:/, '')).find((o) => p.choice!.includes(o as DmgType)) ?? p.choice[0] } : {}) };
        if (a.rule) { attach(g, u, a.rule, a.u, { t: 'src', id: n.id }, a.ruleV); n.v.tmp = 1; }
        describe(n, u, p, a);
        const r1 = attackRoll(s, u, a, n, a.w);
        n.types = typesOf(s, r1, n);
        if (p2) { describe(n, u, p2, a); for (const t of typesOf(s, attackRoll(s, u, a, n, a.w2!), n)) if (!n.types.includes(t)) n.types.push(t); describe(n, u, p, a); n.name = `${p.name} and ${p2.name}`; }
        n.damaging = r1.base.length > 0 || r1.flat.length > 0;
        for (const w of p2 ? [a.w, a.w2!] : [a.w]) if (w >= 0) { const x = u.weapons[w], q = profile(s, u, w, undefined, a.how); if (a.how === 'thrown') x.out = (x.out ?? 0) + 1; else if (a.how === 'ranged' && hasTrait(q, 'reload')) { x.spent = true; const it = u.items[x.i]; if (it) it.spent = true; } }
        if (a.nat && a.how === 'ranged' && hasTrait(p, 'reload')) (u.x ??= {}).fired = [...firedNat(u), a.nat];
        g.emit('attack', { u: u.id, tg: [...a.t], src: n.id, how: a.how, name: n.name, ent: p.ent, types: n.types, nth: n.v.nth, sweep: !!a.sweep, reflex: !!a.reflex, free: !!a.free, cleave: !!a.cleave, w: a.w, w2: a.w2, from: u.sq });
        f.step = 1;
        g.fire('attackDeclared', { u: u.id, tgt: a.t[0], src: n.id, e: { how: a.how, n: a.t.length } });
        return;
      }
      case 1:
        f.step = 2;
        if (src!.cancelled) return lost('It is lost.');
        g.push('window', { sid: a.sid, w: 'redirect' });
        return;
      case 2: {
        take(f);
        a.t = [...src!.tg];
        if (src!.cancelled) return lost('It is lost.');
        if (helpless(s, u) || halted() || !inPlay(u)) return lost('The attacker cannot attack any more.');
        a.t = a.t.filter((t) => !targetNo(s, u, s.units[t], a));
        src!.tg = [...a.t]; src!.aff = [...a.t];
        if (!a.t.length) return lost('No legal target is left.');
        // An attack without a single damage die: a Dodge against it is rolled when it is declared (1641).
        if (src!.damaging && [a.w, a.w2].every((w) => w === undefined || (!profile(s, u, w, a.nat, a.how, a.two).dice.length && !pool(s, attackRoll(s, u, a, src!, w), src!).bonus.length))) src!.flat = true;
        f.step = 3;
        g.push('window', { sid: a.sid, w: 'declare' });
        return;
      }
      case 3: {
        take(f);
        if (src!.cancelled) return lost('It is lost.');
        if (helpless(s, u) || halted() || !inPlay(u)) return lost('The attacker cannot attack any more.');
        a.t = src!.tg.filter((t) => !targetNo(s, u, s.units[t], a));
        if (!a.t.length) return lost('No legal target is left.');
        src!.tg = [...a.t]; src!.aff = [...a.t];
        if (!src!.damaging) { f.step = 9; a.i = 0; return; }
        f.step = 4; a.k = 0; a.first = true; a.rolls = [];
        // One target of several suffers the poison, chosen before the roll (7.14.1).
        if (a.t.length > 1 && !a.nat && [a.w, a.w2].some((w: number | undefined) => w !== undefined && u.weapons[w]?.coat)) {
          f.step = 20;
          if (human(u.side)) return g.ask(u.side, 'units', u.id, 'Which target does the coating affect?', a.t.map((t: Uid): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ent: 'rule.7-14-1', ctx: { sid: a.sid } });
          f.v.$ = AUTO.units(g, u, a.t, 1, 'Coating').map(String);
          return;
        }
      }
      // falls through
      case 4: {
        const ws = a.w2 === undefined ? [a.w] : [a.w, a.w2];
        a.rolls = [];
        const types = src!.types;
        for (const w of ws) { describe(src!, u, profile(s, u, w, a.nat, a.how, a.two), a); const sp = attackRoll(s, u, a, src!, w); const r = build(g, src!, sp, a.first); a.rolls.push({ w, r, sp }); }
        src!.types = types;
        for (const x of a.rolls) g.emit('damage.roll', { u: u.id, src: a.sid, w: x.w, name: x.sp.why, dice: x.r.dice, flat: x.r.flat, adv: x.r.adv, dis: x.r.dis, tm: x.r.tm, crit: x.r.crit, by: x.r.by, total: x.r.total, again: !a.first, tg: [...a.t] });
        f.step = 5;
        const who = a.first && !src!.luck ? luckFor(s, src!, a.t) : [];
        a.first = false;
        if (!who.length) { f.v.$ = -1; return; }
        g.push('luck', { who, title: `${src!.name}: ${a.rolls.map((x: any) => roman(x.r)).join(' or ')}`, k: 'damage', r: a.rolls.map((x: any) => x.r), u: u.id, sid: a.sid });
        return;
      }
      case 20: { (src!.v ??= {}).coatOn = Number((take(f) as string[])[0]); f.step = 4; return; }
      case 5: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { src!.luck = true; f.step = 4; return; }
        f.step = 6;
        if (a.rolls.length < 2) { f.v.$ = ['0']; return; }
        const [x, y] = a.rolls;
        if (!human(u.side)) { f.v.$ = [y.r.total > x.r.total ? '1' : '0']; return; }
        if (x.r.tm && y.r.tm) { f.v.$ = ['0']; return; }
        return g.ask(u.side, 'pick', u.id, 'Two Light weapons: which one counts?', a.rolls.map((z: any, i: number): Choice => ({ id: String(i), label: `${z.sp.why}: ${roman(z.r)}`, data: { by: z.r.by } })), { ent: 'trait.light', ctx: { sid: a.sid } });
      }
      case 6: {
        const pick = a.rolls[Number((take(f) as string[])[0])] as { w: number; r: Rolled; sp: RollSpec };
        describe(src!, u, profile(s, u, pick.w, a.nat, a.how, a.two), a);
        // Every thrown weapon whose own dice were all 1s is lost, chosen or not (7.7).
        if (a.how === 'thrown' && u.kind === 'hero') a.lose = (a.rolls as (typeof pick)[]).filter((x) => x.r.tm && x.w >= 0).map((x) => x.w).sort((x, y) => y - x);
        a.w = pick.w; a.r = pick.r;
        src!.types = [...new Set<DmgType>([...(pick.r.by.length ? pick.r.by.map((x) => x[0]) : pick.sp.base.map((b) => b.type))])];
        commitSpend(s, src!, pick.sp);
        src!.crit = pick.r.crit; src!.tm = pick.r.tm;
        src!.v!.total = pick.r.total; src!.v!.base = pick.r.dice.filter((d) => d.k === 'base' && d.kept).reduce((n, d) => n + d.r, 0);
        a.i = 0;
        if (pick.r.tm) {
          g.emit('totalmiss', { u: u.id, tg: [...a.t], src: a.sid });
          f.step = 7;
          g.fire('attackMissed', { u: u.id, tgt: a.t[0], src: a.sid });
          return;
        }
        f.step = 8;
        if (pick.r.crit) g.emit('crit', { u: u.id, tg: [...a.t], src: a.sid, type: src!.types[0] });
        g.fire('attackRolled', { u: u.id, tgt: a.t[0], src: a.sid, e: { n: pick.r.total, r: pick.r.crit ? 1 : 0 } });
        if (pick.r.crit) g.fire('attackCrit', { u: u.id, tgt: a.t[0], src: a.sid, e: { n: pick.r.total } });
        return;
      }
      case 7: {
        // Total Miss: no damage, and the attack ends. Graze still costs 2 HP.
        take(f);
        const t = a.t[a.i++];
        if (t === undefined || !(src!.v!.traits as string[]).includes('graze')) { f.step = 10; return; }
        if (s.units[t].at === 'in') g.push('lose', { u: t, n: 2, by: u.id, sid: a.sid, why: 'Graze', ent: 'trait.graze' });
        return;
      }
      case 8: {
        const last = take(f) as DmgResult | null;
        if (last && a.i > 0) after(a.t[a.i - 1], last);
        const t = a.t[a.i++];
        if (t === undefined) { a.i = 0; f.step = 10; return; }
        if (src!.cancelled) return;
        g.push('dmg', { u: t, sid: a.sid, by: u.id, r: a.r, ...(extraFor(src!, t) ? { plus: extraFor(src!, t)! } : {}) } satisfies DmgArgs);
        return;
      }
      case 9: {
        // An attack without damage (Net, Lasso): Dodge resolves when declared, and then the Check decides.
        take(f);
        const t = a.t[a.i++];
        if (t === undefined) { f.step = 10; return; }
        if (src!.dodged[t] === 1) return;
        const p = profile(s, u, a.w, a.nat, a.how);
        if (hasTrait(p, 'entangle')) g.push('entangle', { u: u.id, t, sid: a.sid, thrown: a.how === 'thrown' ? a.w : -1 });
        return;
      }
      case 10: {
        take(f);
        f.step = 11;
        if (src) g.fire('attackDone', { u: u.id, tgt: a.t[0] ?? -1, src: a.sid, e: { n: Object.values(src.dealt).reduce((x, y) => x + y, 0), r: src.crit ? 1 : 0, zero: ((src.v?.killed as number[]) ?? []).length } });
        return;
      }
      case 11: {
        f.step = 12;
        if (!src) return;
        a.out = { sid: a.sid, tm: !!src.tm, crit: !!src.crit, dealt: { ...src.dealt }, killed: [...((src.v?.killed as number[]) ?? [])], dodged: { ...src.dodged }, t: [...a.t], types: [...src.types] };
        a.cleaver = !src.tm && src.melee && (src.v?.traits as string[]).includes('cleave') && !a.t.some((t) => flag(s, 'custom', t, { by: u.id, tgt: u.id, e: { k: 'noSweep' } }));
        unhide(g, u);
        g.push('srcEnd', { sid: a.sid });
        return;
      }
      case 12: {
        f.step = 13;
        for (const w of (a.lose as number[] | undefined) ?? []) loseThrown(g, u, w);
        g.push('unseen', {});
        return;
      }
      case 13: {
        take(f);
        // Cleave: a free attack for reducing a target to 0 HP (7.7).
        const killed = (a.out?.killed as number[] | undefined)?.filter((k) => a.t.includes(k)) ?? [];
        if (a.cleaver && killed.length && !helpless(s, u) && !halted() && inPlay(u) && !weaponNo(s, u, { ...a, t: [] } as AtkDecl)) {
          const c = s.units.filter((x) => x.at === 'in' && x.hp > 0 && !killed.includes(x.id) && !targetNo(s, u, x, { ...a, w2: undefined, t: [x.id] }));
          if (c.length) {
            f.step = 14;
            if (human(u.side)) return g.ask(u.side, 'units', u.id, 'Cleave: attack another target for free?', [...c.map((x): Choice => ({ id: String(x.id), label: x.name, u: x.id })), { id: 'no', label: 'No' }], { ent: 'trait.cleave' });
            f.v.$ = [String(c[g.rd(c.length, 'Cleave target', c.map((x) => x.name))].id)];
            return;
          }
        }
        return g.pop(a.out ?? null);
      }
      default: {
        const p = take(f) as string[] | null;
        const out = a.out;
        if (!Array.isArray(p) || p[0] === 'no') return g.pop(out);
        f.step = 15;
        // Its result replaces nothing: the first attack's own result is what the parent asked for.
        f.op = 'after'; f.v = { out };
        g.push('attack', { u: u.id, w: a.w, nat: a.nat, how: a.how, t: [Number(p[0])], free: 1, cleave: 1, two: a.two, ...(a.via ? { via: 1 } : {}), ...(a.noChain ? { noChain: 1 } : {}) });
        return;
      }
    }

    /** Step 5 of 5.2 for one target: critical effects and riders that need the target to still be there. */
    function after(t: Uid, r: DmgResult): void {
      if (r.dodged) return;
      const x = s.units[t];
      const crit = src!.crit && !flag(s, 'defNoCrit', t, { src: src!, tgt: u.id, by: u.id });
      // The rider asks for no damage, so a Parry does not stop it (1691).
      if (crit && src!.types[0] === 'blunt') ((src!.v!.blunt ??= []) as number[]).push(t);
      const traits = src!.v!.traits as string[];
      if (traits.includes('entangle') && x.at === 'in') g.push('entangle', { u: u.id, t, sid: a.sid, thrown: -1 });
      if (crit && traits.includes('heavy') && x.at === 'in' && x.hp > 0) g.push('heavy', { u: u.id, t, sid: a.sid });
    }
  },

  /** Hands an earlier result to the parent once a later frame has finished. */
  after(g, f) { take(f); g.pop(f.v.out); },

  /** Heavy: on a Critical Hit, Push 2" or Prone, or neither (7.7). */
  heavy(g, f) {
    const s = g.s, u = s.units[f.v.u], t = s.units[f.v.t];
    if (f.step === 0) {
      f.step = 1;
      const opts: Choice[] = [{ id: 'push', label: `Push ${t.name} 2"` }, { id: 'prone', label: `Knock ${t.name} Prone` }, { id: 'no', label: 'Neither' }];
      if (human(u.side)) return g.ask(u.side, 'pick', u.id, 'Heavy: the Critical Hit also', opts, { ent: 'trait.heavy', ctx: { sid: f.v.sid, t: t.id } });
      f.v.$ = ['prone'];
      return;
    }
    if (f.step === 2) return g.drop();
    const p = (take(f) as string[])[0], src = g.srcOpt(f.v.sid);
    if (p === 'push') { f.step = 2; g.push('forced', { u: t.id, k: 'push', d: 2, from: u.id, by: u.id, sid: f.v.sid }); return; }
    if (p === 'prone') addCond(g, t, 'prone', { by: u.id, src, ent: 'trait.heavy' });
    g.drop();
  },

  /** Entangle: a DEX Check with Disadvantage (7.7). */
  entangle(g, f) {
    const s = g.s, u = s.units[f.v.u], t = s.units[f.v.t], src = g.srcOpt(f.v.sid);
    if (f.step === 0) { f.step = 1; g.push('check', { u: u.id, ab: 'DEX', kind: 'check', why: 'Entangle', ent: 'trait.entangle', sid: f.v.sid, vs: t.id, dis: ['Entangle'], ...(src?.v?.hid && !src.damaging ? { adv: ['Hidden'] } : {}) } satisfies CheckArgs as any); return; }
    const r = take(f) as CheckResult;
    if (r.fumble && f.v.thrown >= 0 && u.kind === 'hero') loseThrown(g, u, f.v.thrown);
    if (r.ok && t.at === 'in') addCond(g, t, 'immobilized', { by: u.id, src, ent: 'trait.entangle', until: until(s, 'ownNextActStart', t.id, u.id) });
    g.drop();
  },

  /**
   * One damage expression of a Power, item, hazard, or rule against its targets. v: { u (user or -1), sid, tg, base, flat, crit?, half?, sep?, noAv? }.
   * Result: { dealt: {uid: n}, crit }.
   */
  harm(g, f) {
    const s = g.s, a = f.v as { u: Uid; sid: number; tg: Uid[]; base: Term[]; flat: { n: number; type: DmgType; why?: string }[]; bonus?: Term[]; adv?: string[]; dis?: string[]; half?: Uid[]; sep?: boolean; noAv?: boolean; plain?: boolean; why?: string; [k: string]: any };
    const src = g.src(a.sid);
    switch (f.step) {
      case 0:
        a.q = a.sep ? a.tg.map((t) => [t]) : [a.tg];
        a.j = 0; a.dealt = {}; f.step = 1;
        if (!src.opened.includes('declare') && !src.opened.includes('resolve') && !src.noReact) {
          for (const t of a.tg) if (!src.aff.includes(t)) src.aff.push(t);
          for (const x of [...a.base, ...a.flat]) if (!src.types.includes(x.type)) src.types.push(x.type);
          g.push('window', { sid: a.sid, w: 'declare' });
        }
        return;
      case 1: {
        take(f);
        const tg = (a.q as Uid[][])[a.j]?.filter((t) => s.units[t].at === 'in' || s.units[t].at === 'swallowed');
        if (!tg || src.cancelled) return g.pop({ dealt: a.dealt, crit: !!a.crit });
        a.now = tg; a.first = true;
        if (!tg.length) { a.j++; return; }
        f.step = 2; return;
      }
      case 2: {
        const tg = a.now as Uid[], u = a.u >= 0 ? s.units[a.u] : null;
        const one = tg.length === 1 ? s.units[tg[0]] : null;
        const adv = [...(a.adv ?? [])], dis = [...(a.dis ?? [])];
        const power = src.k === 'power' || src.k === 'scroll' || src.k === 'ability' || src.k === 'item';
        if (power && u) {
          if (src.v?.hid) adv.push('Hidden');
          // 5.9 speaks of attack damage rolls: a Power's own roll has no Disadvantage from Blinded or Weakened, but Cover counts (2.8.4).
          // Cover is for Powers and scrolls only: 816 names no other ability or item. A shared roll meets it when one of its targets has it.
          if ((src.k === 'power' || src.k === 'scroll') && !src.area && src.ranged && covered(s, u, one ? tg : tg.filter((t) => src.tg.includes(t)), Number(src.v?.far ?? 999))) dis.push('Cover');
        }
        const sp: RollSpec = { u: a.u, sid: a.sid, tgt: one ? one.id : -1, base: a.base, flat: a.flat, bonus: a.bonus, adv, dis, noTm: true, traits: [], why: a.why ?? src.name, ...(a.plain ? { bare: true, noCrit: true } : {}) };
        const r = a.base.length || a.bonus?.length ? build(g, src, sp, a.first) : (() => { const x = buildRoll(g, sp); SPENT.set(src, x.spend); return x.r; })();
        a.r = r; a.sp = sp;
        if (r.dice.length) g.emit('damage.roll', { u: a.u, src: a.sid, name: sp.why, dice: r.dice, flat: r.flat, adv: r.adv, dis: r.dis, tm: false, crit: r.crit, by: r.by, total: r.total, again: !a.first, tg });
        f.step = 3;
        const who = a.first && r.dice.length ? luckFor(s, src, tg) : [];
        a.first = false;
        if (!who.length) { f.v.$ = -1; return; }
        g.push('luck', { who, title: `${sp.why}: ${roman(r)}`, k: 'damage', r: [r], u: a.u, sid: a.sid });
        return;
      }
      case 3: {
        const l = take(f);
        if (typeof l === 'number' && l >= 0) { f.step = 2; return; }
        commitSpend(s, src, a.sp);
        a.crit = a.crit || a.r.crit;
        src.crit = src.crit || a.r.crit;
        (src.v ??= {}).total = a.r.total;
        for (const [t] of a.r.by) if (!src.types.includes(t)) src.types.push(t);
        f.step = 4; a.i = 0;
        if (a.u >= 0) { g.fire('attackRolled', { u: a.u, tgt: a.now[0], src: a.sid, e: { n: a.r.total, r: a.r.crit ? 1 : 0, targets: a.now } }); if (a.r.crit) g.fire('attackCrit', { u: a.u, tgt: a.now[0], src: a.sid, e: { n: a.r.total, targets: a.now } }); }
        return;
      }
      default: {
        const last = take(f) as DmgResult | null, tg = a.now as Uid[];
        if (last && a.i > 0) { const t = tg[a.i - 1]; a.dealt[t] = (a.dealt[t] ?? 0) + last.n; if (last.crit && src.types[0] === 'blunt' && !last.dodged && !last.parried) ((src.v!.blunt ??= []) as number[]).push(t); }
        const t = tg[a.i++];
        if (t === undefined) { a.j++; f.step = 1; delete src.v!.extra; return; }
        g.push('dmg', { u: t, sid: a.sid, by: a.u, r: a.r, ...(a.half?.includes(t) ? { half: true } : {}), ...(a.noAv ? { noAv: true } : {}), ...(a.plain ? { plain: true } : {}), ...(extraFor(src, t) ? { plus: extraFor(src, t)! } : {}) } satisfies DmgArgs);
      }
    }
  },

  /** 5.9: whenever an action, Power, Reaction, or movement finishes, Hidden combatants may be revealed. */
  unseen(g, f) { REVEAL.check(g); f.step = 1; g.drop(); },
});

/** Set by cond.ts. */
export const REVEAL: { check: (g: G) => void } = { check: () => {} };
const extraFor = (src: Src, t: Uid): DmgArgs['plus'] => (src.v?.extra as Record<number, DmgArgs['plus']> | undefined)?.[t];

/** Hidden and Invisible end after the first attack or harmful effect has resolved (5.9). */
export function unhide(g: G, u: Unit): void {
  if (u.at !== 'in') return;
  if (hasCond(u, 'hidden') && !flag(g.s, 'stayHidden', u.id, { e: { kind: 'attack' } })) endCond(g, u, 'hidden', { why: 'attacked' });
  if (hasCond(u, 'invisible') && !flag(g.s, 'stayHidden', u.id, { e: { kind: 'invisible' } })) endCond(g, u, 'invisible', { why: 'attacked' });
}

/** A thrown weapon is gone for good (7.7). */
export function loseThrown(g: G, u: Unit, w: number): void {
  const x = u.weapons[w];
  if (!x) return;
  if (flag(g.s, 'custom', u.id, { src: { weapon: w } as Src, e: { k: 'keepThrown' } })) return;
  const it = u.items[x.i];
  g.emit('item', { u: u.id, k: 'lost', e: x.w, name: it?.name });
  if (x.qty !== undefined) x.qty = Math.max(0, x.qty - 1);
  if (x.out) x.out--;
  if (it) { it.q = Math.max(0, it.q - 1); if (it.q === 0) LOST.item(g, u, x.i); }
}
/** Set by battle.ts: takes an item that is gone out of the hands. */
export const LOST: { item: (g: G, u: Unit, i: number) => void } = { item: () => {} };

export { adj, allied, amount, C, closeSrc, ctx, detach, ectx, fixed, isOffhand, listens, mods, terms };
