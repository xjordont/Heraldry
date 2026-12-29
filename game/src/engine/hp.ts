// Damage against one combatant, HP loss, 0 HP, Wounds, Injuries, and death (5.1.1, 5.4, 5.5, 5.8).
import { defOps, take, type G, type HookCtx } from './core.ts';
import { anyReact, choosing, d20, dodgeArgs, dodgeResult, isSpared, limitKey, openSrc, parryPlus, reduced, runEffect, waiting, ctx, type CheckResult, type Ctx } from './flow.ts';
import { C, SOAKS } from './content.ts';
import { bothHands } from './actors.ts';
import { ability, amount, asks, entries, flag, hasCond, maxHp, mods, named, ofPower, spend, sum, touch, unwarded, type Applied, type Part } from './query.ts';
import { whatOf } from './facts.ts';
import { rollNumber, tally, type DieR, type Rolled } from './roll.ts';
import { abilityMod, addCond, clampPools, endCond, gear, facts, hasTrait, heldAs, human, noRise, profile, revive, risen, sideOrder, touchUsed, hitBy, uncoat } from './unit.ts';
import { dent } from './object.ts';
import { PHYSICAL, type Choice, type Declared, type DmgType, type Hook, type Src, type State, type Uid, type Unit } from './types.ts';

export interface DmgArgs {
  u: Uid;
  sid: number;
  by: Uid;
  /** The roll that causes it. Totals are taken from it for this target. */
  r: Rolled;
  /** Everybody whom that one roll is shared by. */
  tgs?: Uid[];
  /** Additions for this target only (Stormcaller, Volatile Gift, ...). */
  plus?: { type: DmgType; n: number; dice?: DieR[]; why?: string }[];
  /** Halved after the target passed a Check. */
  half?: boolean;
  /** Ignores AV completely. */
  noAv?: boolean;
  /** Set for damage that is not an attack or a Power: nobody's roll, no critical rider. */
  plain?: boolean;
  /** Dealt by a rule inside a Source that is not its own: it is no attack damage, and takes no coating along. */
  rider?: boolean;
  /** The triggers that led to it, by holder and program: none of them answers it. */
  chain?: string[];
}
export interface DmgResult { n: number; dodged?: boolean; parried?: boolean; zero?: boolean; crit?: boolean; /** The universal rider of its Critical Hit does not reach them. */ calm?: boolean }

/** Does a Critical Hit of this Source do nothing but its exploding dice to them (7762)? */
export const quiets = (s: State, u: Uid, src: Src | null, by: Uid): boolean => asks(s, 'defNoRider') && mods(s, 'defNoRider', u, { src, tgt: by, by }).some((m) => m.m.raw === 'all');
/** Whom a Critical Hit does nothing but its exploding dice (7762)? Asked once the roll is known, and kept on the Source: atk.crit is false about them. */
export function calmed(g: G, src: Src, tg: Uid[], by: Uid): Uid[] {
  const l = tg.filter((u) => quiets(g.s, u, src, by));
  if (l.length) (src.v ??= {}).calm = [...new Set([...((src.v.calm as Uid[] | undefined) ?? []), ...l])];
  return l;
}

/** A roll reduced to what a combatant that cannot be critically hit would suffer. */
function uncrit(r: Rolled): Rolled { const x: Rolled = { ...r, dice: r.dice.filter((d) => d.k !== 'explode' && d.why !== 'Deadly'), crit: false, by: [], total: 0 }; tally(x); return x; }
/** Exploding dice that this combatant ignores in a Critical Hit against it (3733, 4725). In a shared roll, what one of its targets ignores is lost for all (744, D-469). */
export function dropOf(s: State, u: Unit, src: Src | null, by: Uid, tgs?: readonly Uid[]): { n: number; first: boolean; used: Applied[] } | null {
  const own = mods(s, 'dropExplode', u.id, { src, tgt: by, by }), l = own.length || !tgs ? own : tgs.map((t) => mods(s, 'dropExplode', t, { src, tgt: by, by })).find((x) => x.length) ?? own;
  return l.length ? { n: l.reduce((n, m) => n + amount(m), 0), first: l.some((m) => m.m.type === 'first'), used: l } : null;
}
export const noFatal = (s: State, u: Unit, src: Src | null, by: Uid): boolean => flag(s, 'custom', u.id, { src, tgt: by, by, e: { k: 'noFatalDeadly' } });
/** A Critical Hit without the dice that this one target ignores. A roll shared with others was built with them. */
function spared(g: G, u: Unit, src: Src | null, by: Uid, r: Rolled, tgs?: readonly Uid[]): Rolled {
  const s = g.s, plain = r.dice.some((x) => x.why === 'Deadly' || x.why === 'Fatal') && noFatal(s, u, src, by), calm = r.dice.some((x) => x.why === 'Deadly' || x.why === 'Fatal') && !!(src?.v?.calm as Uid[] | undefined)?.includes(u.id), drop = r.dice.some((x) => x.k === 'explode') ? dropOf(s, u, src, by, tgs) : null;
  if (!plain && !drop && !calm) return r;
  let ds = r.dice.slice();
  // Without Fatal (the Aegis, or Stalwart: D-644) an exploding die has the size of the die that earned it.
  if (plain || calm) { const top = Math.max(0, ...ds.filter((x) => x.k === 'base' && x.kept).map((x) => x.d)); ds = ds.filter((x) => x.why !== 'Deadly').map((x) => (x.why === 'Fatal' && x.r > top ? { ...x, r: top } : x)); }
  const gone: number[] = [];
  for (let i = 0; drop && i < drop.n; i++) { let b: DieR | null = null; for (const x of ds) if (x.k === 'explode' && (!b || (!drop.first && x.r > b.r))) b = x; if (b) { gone.push(b.r); ds.splice(ds.indexOf(b), 1); } }
  if (gone.length) { spend(g, drop!.used, src); g.emit('note', { u: u.id, k: 'text', src: src?.id, text: `${drop!.used[0].en.r.name}: ${u.name} ignores ${gone.length > 1 ? 'exploding bonus dice' : 'an exploding bonus die'} (${gone.join(', ')}).` }); }
  const x: Rolled = { ...r, dice: ds, by: [], total: 0 };
  tally(x);
  return x;
}
/** One plain amount as a Rolled, for fixed damage. */
export const fixed = (n: number, type: DmgType, why?: string): Rolled => ({ dice: [], flat: [{ n, type, ...(why ? { why } : {}) }], tm: false, crit: false, by: [[type, n]], total: n, nBase: 0, adv: [], dis: [] });

interface AvOut { n: number; /** What it would be without the shield, and what the shield gives. */ own: number; sh: number; rolls: { d: number; r: number; why: string; was?: number; /** Ignored, with Advantage. */ kept?: false }[]; parts: Part[]; adv?: string[] }
export interface AvPlan { /** Everything that is not a die. */ n: number; /** The part of it that the shield gives. */ sh: number; dice: { d: number; why: string; item: 'chest' | 'shield'; /** `used` counts the reroll of a Masterwork item (3769) by the item, as for a weapon (`heldAs`). */ fine: string; master: boolean; /** Not rolled: it counts as its maximum. */ max?: boolean }[]; parts: Part[]; /** The rolls with Advantage, and the rule that gives it: one more die of that item, and the lowest is ignored (17967). */ adv?: { item: 'chest' | 'shield'; why: string }[] }
/** All AV that applies against this source, before its dice are rolled (5.4.3). Previews read the same plan. */
export function avPlan(s: State, u: Unit, src: Src | null, by: Uid, block: boolean, used?: Applied[]): AvPlan {
  const gr = gear(s, u), out: AvPlan = { n: 0, sh: 0, dice: [], parts: [] };
  const c = { src, tgt: by, by };
  const dice = (n: number, d: number, why: string, item: 'chest' | 'shield'): void => { if (n <= 0) return; const i = item === 'chest' ? gr.chestAt : gr.shieldAt, fine = `round:masterwork:${i}`, master = i >= 0 && !u.used[fine] && flag(s, 'custom', u.id, { ...c, e: { k: `masterAd:${item}` } }), max = flag(s, 'maxAd', u.id, c); for (let i = 0; i < n; i++) out.dice.push({ d, why, item, fine, master, ...(max ? { max } : {}) }); };
  const twice = (item: 'chest' | 'shield'): void => {
    if (!out.dice.some((x) => x.item === item && !x.max)) return;
    const l = mods(s, item === 'chest' ? 'adAdv' : 'shieldAdv', u.id, c).filter((m) => m.m.v === null || amount(m));
    if (l.length) { (out.adv ??= []).push({ item, why: l[0].en.r.name }); used?.push(...l.filter((m) => m.m.once)); }
  };
  if (u.av) { out.n += u.av; out.parts.push({ n: u.av, why: 'AV', ent: u.key }); }
  if (gr.chest) {
    // `adFlat` already holds Enchanted +X, which adds to AD rolls (3775): `plus` only repeats it.
    const a = gr.chest, n = a.av + (a.adN ? a.adFlat : 0), more: Part[] = [];
    dice(a.adN, a.ad, a.name, 'chest'); twice('chest');
    const ad = a.adN ? sum(s, 'ad', u.id, c, more, used) : 0;
    out.parts.push({ n: n + ad, why: a.name, ent: a.id }, ...more.map((p) => ({ ...p, n: 0 })));
    out.n += n + ad;
  }
  out.n += sum(s, 'av', u.id, c, out.parts, used) + sum(s, 'defAv', u.id, c, out.parts, used);
  if (block) {
    const a = gr.shield, was = out.n;
    if (a) {
      const n = a.av + a.adFlat + (a.plus ?? 0);
      if (!(a.meleeOnly && src && !src.melee)) dice(a.adN, a.ad, a.name, 'shield');
      out.parts.push({ n, why: `Block (${a.name})`, ent: a.id });
      out.n += n;
    } else if (u.x?.shieldAd) dice(1, Number(u.x.shieldAd), 'Block', 'shield');
    twice('shield');
    out.n += sum(s, 'shieldAv', u.id, c, out.parts, used);
    out.sh = out.n - was;
  }
  return out;
}
/** `none`: this damage ignores all AV, so its dice are not rolled (1558, and 16532 in the printed example). `blk`: the Block against this source. Its shield is rolled once, and what an earlier part of the source left of it counts here (1439). */
function armourValue(g: G, u: Unit, src: Src | null, by: Uid, blk: Declared | undefined, none = false): AvOut {
  const rest = blk?.v?.left as number | undefined;
  const used: Applied[] = [], p = avPlan(g.s, u, src, by, !!blk && rest === undefined, used), out: AvOut = { n: p.n, own: 0, sh: p.sh, rolls: [], parts: p.parts };
  if (none) return { ...out, n: 0, sh: 0 };
  if (p.dice.some((x) => x.max)) used.push(...mods(g.s, 'maxAd', u.id, { src, tgt: by, by }));
  // AV that is applied is used, whatever is left of it.
  spend(g, used, src);
  if (p.adv) out.adv = p.adv.map((x) => x.why);
  const left: Partial<Record<'chest' | 'shield', number[]>> = {};
  /** With Advantage all dice of the item are rolled first, and the lowest goes. */
  const best = (x: AvPlan['dice'][0]): number => {
    const l = (left[x.item] ??= ((): number[] => { const y = Array.from({ length: p.dice.filter((z) => z.item === x.item).length + 1 }, () => g.d(x.d, `AV (${x.why})`)), low = Math.min(...y); y.splice(y.indexOf(low), 1); out.rolls.push({ d: x.d, r: low, why: x.why, kept: false }); return y; })());
    return l.shift()!;
  };
  for (const x of p.dice) {
    let r = x.max ? x.d : p.adv?.some((y) => y.item === x.item) ? best(x) : g.d(x.d, `AV (${x.why})`);
    const y: AvOut['rolls'][0] = { d: x.d, r, why: x.why }, key = x.fine;
    if (r === 1 && x.master && !u.used[key]) { y.was = r; u.used[key] = 1; r = g.d(x.d, `AV (${x.why}, Masterwork)`); y.r = r; }
    out.rolls.push(y);
    out.n += r;
    if (x.item === 'shield') out.sh += r;
    const part = out.parts.find((z) => (x.item === 'chest' ? z.why === x.why : z.why === `Block (${x.why})`)); if (part) part.n += r; else out.parts.push({ n: r, why: x.why, ent: u.key });
  }
  if (rest) { const a = gear(g.s, u).shield; out.n += rest; out.sh = rest; out.parts.push({ n: rest, why: `Block (${a?.name ?? 'shield'})`, ent: a?.id ?? u.key }); }
  out.own = out.n - out.sh;
  out.n = Math.max(0, out.n);
  return out;
}
/** What is left of AV against this damage: Critical Hits, multipliers, and what the attacker ignores. */
export function avNet(s: State, u: Unit, src: Src | null, by: Uid, full: number, prim: DmgType, o: { crit?: boolean; noAv?: boolean }, used?: Applied[]): { n: number; why: string[] } {
  const qc = { src, tgt: u.id }, why: string[] = [];
  let n = full;
  const past = by >= 0 ? mods(s, 'ignoreAv', by, qc) : [];
  used?.push(...past);
  if (o.noAv || past.some((m) => m.m.raw === 'all' || m.m.raw === undefined)) { n = 0; why.push('ignored'); }
  if (o.crit && prim === 'piercing') { n = 0; why.push('piercing Critical Hit'); }
  if (o.crit && prim === 'blunt') { n = Math.floor(n / 2); why.push('blunt Critical Hit'); }
  for (const m of mods(s, 'defAvMult', u.id, { src, tgt: by, by })) { n = Math.floor(n * amount(m)); why.push(m.en.r.name); used?.push(m); }
  if (n > 0) { let ig = 0; for (const m of past) if (m.m.raw !== 'all' && m.m.raw !== undefined) { ig += amount(m); why.push(`${m.en.r.name} ignores ${amount(m)}`); } n = Math.max(0, n - ig); }
  return { n, why };
}

export const mult = (s: State, u: Unit, type: DmgType, src: Src | null, by: Uid, used?: Applied[]): { m: 0 | 0.5 | 1 | 2 | 4; why: string } => {
  const c = { src, tgt: by, by, e: { type } };
  if (named(s, 'immune', u.id, type, c, used) && !(by >= 0 && named(s, 'ignoreImmune', by, type, { src, tgt: u.id, e: { type } }, used))) return { m: 0, why: 'Immune' };
  const res = named(s, 'resist', u.id, type, c, used) && !(by >= 0 && named(s, 'ignoreResist', by, type, { src, tgt: u.id, e: { type } }, used));
  const vul = named(s, 'vulnerable', u.id, type, c, used);
  // 7760: some deal double damage to whatever has HP and is no combatant.
  const siege = u.kind === 'thing' && by >= 0 && flag(s, 'custom', by, { src, tgt: u.id, e: { k: 'siege' } });
  return res && !vul ? { m: siege ? 1 : 0.5, why: 'Resistant' } : vul && !res ? { m: siege ? 4 : 2, why: 'Vulnerable' } : { m: siege ? 2 : 1, why: siege ? 'Siege' : '' };
};

/** The parry weapon's roll (5.5.3) against the attack `on` of `by`. */
function parryRoll(g: G, u: Unit, w: number, on: Src | null, by: Uid): { total: number; fumble: boolean; max: boolean; type: DmgType; dice: DieR[]; mod: number; name: string } {
  const s = g.s, gr = gear(s, u);
  // What the attacker takes off, or adds to, the total of whoever parries (2770).
  const foe = by >= 0 ? sum(s, 'custom', by, { src: on, tgt: u.id, e: { k: 'parryFoe' } }) : 0;
  if (w < 0) { const m = Math.max(abilityMod(s, u, 'STR'), abilityMod(s, u, 'DEX')) + foe; return { total: m, fumble: false, max: false, type: 'blunt', dice: [], mod: m, name: gr.shield?.name ?? 'Buckler' }; }
  const p = profile(s, u, w, undefined, 'melee', bothHands(s, u, w));
  const src = { k: 'attack', weapon: w, melee: true, ranged: false, types: [p.dice[0]?.type ?? 'blunt'], v: { parry: 1, ...facts(s, u, p) } } as unknown as Src;
  const t = p.dice[0];
  let n = p.one ? 1 : t.n;
  for (const m of mods(s, 'baseDice', u.id, { src, e: { kind: 'parry' } })) if (m.m.if ? true : true) if (parryCounts(m)) n += amount(m);
  const ds: DieR[] = [];
  const most = mods(s, 'maxAd', u.id, { src: on, tgt: by, by });
  spend(g, most, on);
  const roll = (k: DieR['k'], r = g.d(t.sides, `Parry (${p.name})`)): DieR => { const x: DieR = { d: t.sides, r, type: t.type, k, kept: true }; ds.push(x); return x; };
  for (let i = 0; i < n; i++) if (most.length) roll('base', t.sides); else roll('base');
  if (hasTrait(p, 'masterwork') && !u.used[`round:masterwork:${heldAs(u, w)}`]) { const x = ds.find((y) => y.r === 1); if (x) { x.was = 1; x.r = g.d(x.d, `Parry (${p.name}, Masterwork)`); u.used[`round:masterwork:${heldAs(u, w)}`] = 1; } }
  const fumble = ds.every((x) => x.r === 1), max = ds.some((x) => x.r === x.d);
  if (!fumble) for (const x of ds.slice()) if (x.r === x.d) { let e = roll('explode'), k = 0; while (e.r === e.d && ++k < 60) e = roll('explode'); }
  const mod = abilityMod(s, u, p.ab === 'DEX' ? 'DEX' : 'STR') + p.flat.reduce((a, f) => a + f.n, 0) + p.plus + sum(s, 'custom', u.id, { src, tgt: by, by, e: { k: 'parry' } }) + foe;
  return { total: ds.reduce((a, x) => a + x.r, 0) + mod, fumble, max, type: t.type, dice: ds, mod, name: p.name };
}
/** 5.5.3: only Martial Supremacy, or a rule that says so, adds dice to a Parry. */
const parryCounts = (m: Applied): boolean => /martial-supremacy/.test(m.en.r.ent) || !!m.en.r.spec.tags?.includes('parry');

/** What whoever applied a poison, or caused a Poisoned condition, does with its dice (2890). */
export const poisonDice = (s: State, by: Uid, tgt: Uid, src: Src | null): { burst: boolean; ones: boolean } => { const q = (k: string): boolean => by >= 0 && flag(s, 'custom', by, { src, tgt, e: { k } }); return { burst: q('poisonExplodes'), ones: q('poisonOnes') }; };
const venomOk = (g: G, a: Record<string, any>, u: Unit, p: string): boolean => { const t = C.trigs.get(p.slice(0, -3)); return !t?.if || !!t.if({ s: g.s, self: a.by, tgt: u.id, by: a.by, own: a.by, it: u.id, src: g.srcOpt(a.sid), e: { n: a.venom.n, poison: a.venom.poison, zero: a.zero ? 1 : 0, crit: a.crit ? 1 : 0 } }); };
/** Will a coating on the weapon of this attack join the damage to them, if there is any? */
const coats = (s: State, u: Unit, src: Src, by: Uid): boolean => { const k = src.weapon === undefined ? undefined : s.units[by].weapons[src.weapon]?.coat; return !!k && (src.v?.coatOn === undefined || src.v.coatOn === u.id) && !!C.rules.get(k.r)?.venom; };
/** The coating on the attacker's weapon joins the damage of an attack that still deals at least 1 (7.14.1). */
function coating(g: G, u: Unit, src: Src, a: Record<string, any>): void {
  const s = g.s, by = s.units[a.by], w = src.weapon === undefined ? undefined : by.weapons[src.weapon], k = w?.coat;
  if (!w || !k || (src.v?.coatOn !== undefined && src.v.coatOn !== u.id)) return;
  const rule = C.rules.get(k.r);
  if (!rule?.venom) return;
  const c = { src, tgt: u.id, by: a.by }, xs = mods(s, 'venom', a.by, c).filter((m) => m.en.wi === src.weapon && m.en.r.path === k.r);
  const poison = k.r.startsWith('psn.'), immune = poison && !!named(s, 'immune', u.id, 'poison', { src, tgt: a.by, by: a.by, e: { type: 'poison' } });
  g.emit('item', { u: a.by, k: 'coat', e: rule.ent, on: u.id, src: a.sid });
  const plus = sum(s, 'custom', k.by, { src, tgt: u.id, e: { k: 'venom', ent: rule.ent } }), dose = poisonDice(s, k.by, u.id, src);
  const got: { type: DmgType; raw: number; av: number; red: number; mult: number; n: number }[] = [];
  xs.forEach((m, i) => {
    const type = (m.m.type ?? 'poison') as DmgType;
    let n = m.m.dice ? rollNumber(g, String(m.m.raw), rule.name, m.c, { u: a.by, ent: rule.ent }, { ...(type === 'poison' ? { explode: dose.burst, ones: dose.ones } : {}), ...(mods(s, 'custom', a.by, { src, tgt: u.id, e: { k: 'venomAdv', ent: rule.ent } }).some((y) => (y.en.wi < 0 || y.en.wi === src.weapon) && (y.m.v === null || amount(y))) ? { adv: true } : {}) }) : amount(m);
    if (i === 0) n += plus;
    if (n > 0) got.push({ type, raw: n, av: 0, red: 0, mult: 1, n });
  });
  // Flat reduction that this attack has not used up yet, the most restricted first; then Immune, Resistant, and Vulnerable.
  const cut = (n: number, types: string[] | null, why: string): number => { let left = n; for (const p of got) if (p.n > 0 && left > 0 && (!types || types.includes(p.type))) { const x = Math.min(p.n, left); p.n -= x; p.red += x; left -= x; } if (n > left) g.emit('note', { k: 'reduced', u: u.id, src: a.sid, n: n - left, why }); return n - left; };
  for (const m of mods(s, 'reduce', u.id, c).filter((x) => x.m.type !== 'half').sort((x, y) => (x.m.type ? 0 : 1) - (y.m.type ? 0 : 1))) {
    const types = m.m.type ? m.m.type.split(' ') : null;
    if (!got.some((p) => p.n > 0 && (!types || types.includes(p.type)))) continue;
    const had = a.kept?.[m.m.path], n = had !== undefined ? had : m.m.dice ? rollNumber(g, String(m.m.raw), m.en.r.name, m.c, { u: u.id, ent: m.en.r.ent }) : amount(m);
    if (cut(n, types, m.en.r.name) && had === undefined) spend(g, [m], src);
  }
  if (src.pool[u.id]) for (const d of src.rx) if (covers(d, u.id) && !lost(s, u, C.reacts.get(d.r)!.rule.ent)) { src.pool[u.id] -= cut(src.pool[u.id], (d.v?.types as string[] | null) ?? null, C.reacts.get(d.r)!.name); break; }
  // What halves the Source halves this part of it too (4230).
  for (const p of got) { const lim: Applied[] = [], m = mult(s, u, p.type, src, a.by, lim); spend(g, lim, src); p.mult = m.m; p.n = Math.floor(p.n * m.m); if (a.halved) p.n = Math.floor(p.n / 2); }
  // It has done its work, so its own rules speak up to here (4439).
  w.coat = uncoat(w.coat); touch(s);
  a.parts.push(...got);
  const n = got.reduce((x, p) => x + p.n, 0);
  a.final += n; a.rawAll += got.reduce((x, p) => x + p.raw, 0);
  a.venom = { ent: rule.ent, n, poison: got.reduce((x, p) => x + (p.type === 'poison' ? p.n : 0), 0), progs: immune ? [] : rule.on.filter((t) => t.at === 'venomed').map((t) => t.prog) };
}

/** Does this Reaction reduce what the Source does to them? */
const covers = (d: Declared, u: Uid): boolean => d.k === 'reduce' && (d.v?.list ? (d.v.list as Uid[]).includes(u) : d.for === u || !!d.v?.area || d.for < 0);
/** The facts that the hooks about damage share: its types, where it comes from, and a Critical Hit as this one combatant meets it. */
function told(a: Record<string, any>): Record<string, any> {
  const ps = (a.parts as { type: DmgType; n: number }[]).filter((p) => p.n > 0);
  return { type: ps[0]?.type, types: ps.map((p) => p.type), crit: a.crit && !a.quiet ? 1 : 0, ...(a.chain ? { chain: a.chain } : {}) };
}

/** Tells of harm that somebody has suffered. What it took off the board still answers for itself (7721). */
function tell(g: G, h: Hook, c: HookCtx): void {
  const at = g.s.units[c.u].at;
  if ((at === 'dead' || at === 'gone') && entries(g.s, c.u).some((en) => en.r.on.some((t) => t.at === h))) g.pending.push({ h, c: { ...c, e: { ...c.e, last: 1 } } }); else g.fire(h, c);
}
/** Is this the protection of a Power that does nothing for them now (4436)? */
const lost = (s: State, u: Unit, ent: string | undefined): boolean => ent !== undefined && ofPower({ r: { ent } }) && unwarded(s, u);
/** Op `mitigate`: so much of the damage that is about to be suffered is not. */
export function soften(g: G, a: Record<string, any>, n: number, why: string, ent?: string): void {
  if (lost(g.s, g.s.units[a.u], ent)) return;
  let left = n;
  for (const p of a.parts as { n: number; red: number }[]) { const k = Math.min(p.n, left); p.n -= k; p.red += k; left -= k; }
  const was = a.final as number;
  a.final = (a.parts as { n: number }[]).reduce((x, p) => x + p.n, 0);
  if (was > a.final) g.emit('note', { k: 'reduced', u: a.u, src: a.sid, n: was - a.final, why, ent });
}

defOps({
  /** One combatant defends against, mitigates, and suffers damage from one roll. Result: DmgResult. */
  dmg(g, f) {
    const s = g.s, a = f.v as unknown as DmgArgs & Record<string, any>;
    const u = s.units[a.u], src = g.srcOpt(a.sid);
    switch (f.step) {
      case 0: {
        if (u.at === 'dead' || u.at === 'gone' || src?.cancelled) return g.pop({ n: 0 });
        if (isSpared(src, u.id)) return g.pop({ n: 0, dodged: true });
        const d = src?.rx.find((x) => x.k === 'dodge' && x.st === 0 && x.for === u.id);
        if (src && d) { d.st = 1; f.step = 1; g.push('check', dodgeArgs(src, u) as any); return; }
        f.step = 2; return;
      }
      case 1: { const r = take(f) as CheckResult; dodgeResult(g, src!, u, r); f.step = 2; return; }
      case 2: {
        if (src?.dodged[u.id] === 1) {
          if (((src.v?.traits as string[]) ?? []).includes('graze') && !(src.v?.grazed as Uid[] | undefined)?.includes(u.id)) { f.step = 9; g.push('lose', { u: u.id, n: 2, by: a.by, sid: a.sid, why: 'Graze', ent: 'trait.graze' }); return; }
          return g.pop({ n: 0, dodged: true });
        }
        let r = a.r;
        if (r.crit && flag(s, 'defNoCrit', u.id, { src, tgt: a.by, by: a.by })) { r = uncrit(r); g.emit('note', { u: u.id, k: 'noCrit', src: a.sid }); }
        if (r.crit && !a.plain && asks(s, 'defNoRider')) { const l = mods(s, 'defNoRider', u.id, { src, tgt: a.by, by: a.by }); if (l.length) { a.calm = true; if (l.some((m) => m.m.raw === 'all')) a.quiet = true; spend(g, l, src); g.emit('note', { u: u.id, k: 'noRider', src: a.sid, ent: l[0].en.r.ent, name: l[0].en.r.name }); } }
        if (r.crit) r = spared(g, u, src, a.by, r, a.tgs);
        const by = r.by.map((x) => [...x] as [DmgType, number]);
        for (const p of a.plus ?? []) { const y = by.find((x) => x[0] === p.type); if (y) y[1] += p.n; else by.push([p.type, p.n]); }
        if (a.half) for (const x of by) x[1] = Math.floor(x[1] / 2);
        a.crit = r.crit; a.by1 = by;
        a.incoming = by.reduce((n, x) => n + x[1], 0);
        // Parry (5.5.3) looks at the whole roll before any mitigation.
        const d = src?.rx.find((x) => x.k === 'parry' && x.st === 0 && x.for === u.id);
        // Against two Light weapons it fails, and stays paid for, when the one that counts deals no physical damage (3594).
        if (d && src?.v?.light && !by.some((x) => PHYSICAL.has(x[0]))) { d.st = 1; g.emit('note', { u: u.id, k: 'text', src: a.sid, text: `The Parry of ${u.name} fails: ${src.name} deals no blunt, piercing, or slashing damage.` }); }
        else if (src && d) {
          d.st = 1;
          const p = parryRoll(g, u, Number(d.v?.w ?? 0), src, a.by);
          const ok = !p.fumble && p.total >= a.incoming;
          g.emit('parry', { u: u.id, by: a.by, src: a.sid, dice: p.dice, mod: p.mod, total: p.total, need: a.incoming, ok, fumble: p.fumble, riposte: ok && p.max, name: p.name });
          if (p.fumble) a.noAv = true;
          if (ok) {
            a.parried = true;
            ((src.v ??= {}).parriedBy ??= [] as any, (src.v.parriedBy as number[]).push(u.id));
            g.fire('parried', { u: u.id, by: a.by, src: a.sid, e: { n: p.total, r: p.max ? 1 : 0 } });
            f.step = 8;
            if (p.max && a.by >= 0 && s.units[a.by].at === 'in') { const rs = openSrc(g, { k: 'riposte', by: u.id, ent: 'react.parry', name: 'Riposte', noReact: true, types: [p.type], tg: [a.by], aff: [a.by], melee: true }); a.rip = rs.id; g.push('dmg', { u: a.by, sid: rs.id, by: u.id, r: fixed(p.total, p.type, 'Riposte'), plain: true }); g.emit('riposte', { u: u.id, to: a.by, n: p.total, src: rs.id }); }
            return;
          }
        }
        f.step = 3; return;
      }
      case 3: {
        // What its holder may use in this mitigation comes before the dice.
        if (src && C.optional.size) {
          const hit = (a.by1 as [DmgType, number][]).some((x) => x[1] > 0 && PHYSICAL.has(x[0])) && !a.noAv, gr = gear(s, u), ad = !!gr.chest?.adN, blocks = hit && src.rx.some((x) => x.k === 'block' && x.v?.left === undefined && x.for === u.id), sh = gr.shield;
          if (choosing(g, f, u.id, SOAKS.filter((q) => (q === 'ad' || q === 'adAdv' ? hit && ad : q === 'av' ? hit : q === 'shieldAv' ? blocks : q === 'shieldAdv' ? blocks && (sh ? !!sh.adN && !(sh.meleeOnly && !src.melee) : !!u.x?.shieldAd) : true)), { src, tgt: a.by, by: a.by }, `${src.name}: mitigation`)) return;
        }
        // Mitigation (5.1.1).
        const by = a.by1 as [DmgType, number][], raw = by.map((x) => x[1]);
        const parts = by.map(([type, n]) => ({ type, raw: n, av: 0, red: 0, mult: 1, n }));
        // One Block of a use with several damage effects is one pool, spent across them in order (1439). It is told once.
        const blk = src?.rx.find((x) => x.k === 'block' && x.for === u.id), now = blk?.st === 0;
        if (blk) blk.st = 1;
        const phys = parts.filter((p) => PHYSICAL.has(p.type) && p.n > 0);
        let av: AvOut | null = null;
        const past: Applied[] = [];
        if (phys.length) {
          const how = { crit: a.crit && !a.plain && !a.calm, noAv: a.noAv };
          const prim = src?.types[0] ?? by[0][0], none = avNet(s, u, src, a.by, 99, prim, how).n <= 0;
          av = armourValue(g, u, src, a.by, blk, none);
          const full = av.n;
          const { n, why } = avNet(s, u, src, a.by, full, prim, how, past);
          // Some of it gets past any AV (4750).
          const sure = a.by >= 0 && !a.plain && n > 0 ? sum(s, 'sureDmg', a.by, { src, tgt: u.id }, undefined, past) : 0;
          const most = sure > 0 ? Math.max(0, Math.min(n, phys.reduce((x, p) => x + p.n, 0) - sure)) : n;
          let left = most;
          for (const p of phys) { const k = Math.min(p.n, left); p.av = k; p.n -= k; left -= k; }
          // The other AV counts first, and of the shield as much is spent as it has prevented itself (1439).
          if (blk) { const own = Math.min(most, avNet(s, u, src, a.by, av.own, prim, how).n); (blk.v ??= {}).left = Math.max(0, av.sh - Math.max(0, most - left - own)); }
          spend(g, past, src);
          g.emit('av', { u: u.id, src: a.sid, rolls: av.rolls, parts: av.parts, ...(av.adv ? { adv: av.adv } : {}), full, n, why, used: most - left });
          if (now) g.emit('block', { u: u.id, src: a.sid });
          if (full) a.stopped = { u: u.id, by: a.by, src: a.sid, e: { n: most - left, kind: now ? 'block' : 'av' } };
        } else if (now) { g.emit('block', { u: u.id, src: a.sid }); a.stopped = { u: u.id, by: a.by, src: a.sid, e: { n: 0, kind: 'block' } }; }
        a.parts = parts; a.rawAll = raw.reduce((x, y) => x + y, 0);
        f.step = 10;
        return;
      }
      case 10: {
        const parts = a.parts as { type: DmgType; raw: number; av: number; red: number; mult: number; n: number }[];
        // Other flat reductions, of rules and of Reactions alike, in the order that the controller of the combatant chooses (1509). A player is asked when the order can change what is left. Otherwise what fits the fewest of these types goes first, which leaves the least damage.
        const fits = (p: { type: DmgType }, types: string[] | null): boolean => !types || types.includes(p.type) || (types.includes('physical') && PHYSICAL.has(p.type));
        const cut = (n: number, types: string[] | null, why: string): number => { let left = n; for (const p of parts) if (p.n > 0 && left > 0 && fits(p, types)) { const k = Math.min(p.n, left); p.n -= k; p.red += k; left -= k; } if (n > left) g.emit('note', { k: 'reduced', u: u.id, src: a.sid, n: n - left, why }); return n - left; };
        const kinds = (types: string[] | null): string => parts.map((p) => (p.n > 0 && fits(p, types) ? 1 : 0)).join('');
        const width = (types: string[] | null): number => (types ? parts.filter((p) => p.n > 0 && fits(p, types)).length : 99);
        const used: Applied[] = [], kept: Record<string, number> = {}, reds: { w: number; k: string; name: string; fit: string; f: () => void }[] = [];
        const what = src ? whatOf(src.ent, src) : 'rule';
        for (const m of mods(s, 'reduce', u.id, { src, tgt: a.by, by: a.by, e: { what } })) {
          const types = m.m.type ? m.m.type.split(' ') : null;
          reds.push({ w: width(types), k: m.m.path + (m.en.inst?.id ?? ''), name: m.en.r.name, fit: kinds(types), f: () => { if (!parts.some((p) => p.n > 0)) return; const n = m.m.dice ? rollNumber(g, String(m.m.raw), m.en.r.name, m.c, { u: u.id, ent: m.en.r.ent }) + (m.en.inst?.v?.['+reduce'] ?? 0) : amount(m); const k = cut(n, types, m.en.r.name); if (k) { used.push(m); kept[m.m.path] = n - k; } } });
        }
        a.reds = [];
        if (src) src.rx.forEach((d, i) => {
          if (!covers(d, u.id) || lost(s, u, C.reacts.get(d.r)!.rule.ent)) return;
          const rr = C.reacts.get(d.r)!, types = (d.v?.types as string[] | null) ?? null;
          reds.push({ w: width(types), k: `rx${i}`, name: rr.name, fit: kinds(types), f: () => {
            // One roll for everybody whom it protects (8.2), and a pool of that much for each.
            if (src.pool[u.id] === undefined) src.pool[u.id] = Number((d.v!.n ??= d.v!.roll === 'all' ? 9999 : rollNumber(g, String(d.v!.roll), rr.name, { s, self: d.u, tgt: u.id, by: a.by, own: d.u, it: -1, src, v: undefined, names: d.v!.names as any }, { u: d.u, ent: rr.rule.ent }) + Number(d.v!.more ?? 0)));
            const k = cut(src.pool[u.id], types, rr.name);
            src.pool[u.id] -= k;
            (d.v ??= {}).cut = Number(d.v.cut ?? 0) + k;
            if (d.v.todo && src.k === 'attack' && d.for === u.id) a.reds.push({ i, n: k });
          } });
        });
        reds.sort((x, y) => x.w - y.w);
        // Which comes next, one after the other, as long as two that are left share a type but do not fit the same ones.
        const first = (a.first ??= []) as string[], left = reds.filter((x) => !first.includes(x.k)), share = (x: string, y: string): boolean => x !== y && [...x].some((c, i) => c === '1' && y[i] === '1');
        if (a.asking) { delete a.asking; first.push((take(f) as string[])[0]); return; }
        const open = left.filter((x) => left.some((y) => share(x.fit, y.fit)));
        if (open.length > 1 && human(u.side)) {
          a.asking = 1;
          return g.ask(u.side, 'order', u.id, `${src?.name ?? 'Damage'}: which reduction of ${u.name} applies first?`, open.map((x): Choice => ({ id: x.k, label: x.name, u: u.id })), { ent: 'rule.5-1-1', ctx: { u: u.id, ...(src && src.id >= 0 ? { sid: src.id } : {}) } });
        }
        for (const x of [...first.map((k) => reds.find((y) => y.k === k)!), ...left]) x?.f();
        for (const p of parts) if (p.n > 0) { const m = mult(s, u, p.type, src, a.by, used); p.mult = m.m; p.n = Math.floor(p.n * m.m); }
        spend(g, used, src);
        const half = mods(s, 'reduce', u.id, { src, tgt: a.by, by: a.by, e: { k: 'half', what } }).filter((m) => m.m.type === 'half');
        // Once for the whole Source: what other rules add to it is halved with it (R-96).
        const halved = (src?.v?.halved as Uid[] | undefined) ?? [];
        if (half.length || halved.includes(u.id)) { for (const p of parts) p.n = Math.floor(p.n / 2); a.halved = true; if (src && !halved.includes(u.id) && half.some((m) => m.m.once)) (src.v ??= {}).halved = [...halved, u.id]; spend(g, half, src); }
        // What the one who deals it changes last of all, for each target (2482). It is used up when the Source ends.
        const why: Part[] = [], last = a.by >= 0 && !a.rider && parts.some((p) => p.n > 0) ? sum(s, 'finalDmg', a.by, { src, tgt: u.id }, why) : 0;
        // A coating is a part of the final damage as well, and joins it first.
        if (last && src?.k === 'attack' && !a.plain && coats(s, u, src, a.by)) { a.last = last; a.lastWhy = why[0].why; } else if (last > 0) parts.find((p) => p.n > 0)!.n += last; else if (last < 0) cut(-last, null, why[0].why);
        a.kept = kept; a.final = parts.reduce((n, p) => n + p.n, 0);
        f.step = 4;
        if (a.stopped) { g.fire('blocked', a.stopped as HookCtx); delete a.stopped; }
        if (a.final > 0) g.fire('incoming', { u: u.id, by: a.by, tgt: a.by, src: a.sid, e: { ...told(a), n: a.final, amount: a.final } });
        for (const x of [...a.reds].reverse()) reduced(g, src!, x.i, x.n, a.final);
        return;
      }
      case 4: {
        take(f);
        if (a.final > 0 && src?.k === 'attack' && a.by >= 0 && !a.plain) coating(g, u, src, a);
        if (a.last) {
          const l = a.parts as { n: number; red: number }[], n = Math.max(-(a.final as number), a.last as number);
          if (n > 0) { const p = l.find((x) => x.n > 0); if (p) p.n += n; } else soften(g, a, -n, a.lastWhy as string);
          a.final = l.reduce((x, p) => x + p.n, 0);
        }
        const n = a.final as number;
        if (src) src.dealt[u.id] = (src.dealt[u.id] ?? 0) + n;
        g.emit('damage', { u: u.id, by: a.by, src: a.sid, n, raw: a.rawAll, parts: a.parts, crit: a.crit, type: a.parts[0]?.type, ent: src?.ent });
        if (n <= 0) { f.step = 7; return; }
        f.step = 5;
        g.push('hurt', { u: u.id, n, by: a.by, sid: a.sid, kind: 'damage', type: a.parts.find((p: any) => p.n > 0)?.type });
        return;
      }
      case 5: {
        const r = take(f);
        a.zero = !!r?.zero;
        f.step = 7;
        const e: Record<string, any> = { ...told(a), n: a.final, was: r?.was ?? 0, zero: a.zero ? 1 : 0 }, type = e.type;
        // Universal slashing rider, then everything that waits for damage.
        if (a.crit && !a.plain && !a.calm && (src?.types[0] ?? type) === 'slashing' && u.at === 'in') addCond(g, u, 'bleeding', { by: a.by, ent: 'rule.5-3', src });
        for (const p of (a.venom?.progs as string[]) ?? []) if (venomOk(g, a, u, p)) g.then('prog', { c: ctx({ self: a.by, own: a.by, by: a.by, tgt: u.id, it: u.id, src: a.sid, ent: a.venom.ent, e: { ...e, n: a.venom.n, poison: a.venom.poison } }), ps: [{ p, i: 0 }] });
        tell(g, 'damaged', { u: u.id, by: a.by, tgt: a.by, src: a.sid, e });
        if (a.by >= 0 && u.kind !== 'thing') { g.fire('dealtDamage', { u: a.by, tgt: u.id, src: a.sid, e }); if (src?.k === 'attack' && !a.rider) { const y = s.units[a.by]; if (y.acting) y.used[`act:hit:${u.id}`] = (y.used[`act:hit:${u.id}`] ?? 0) + 1; g.fire('attackDamaged', { u: a.by, tgt: u.id, src: a.sid, e }); } }
        return;
      }
      case 7: return g.pop({ n: a.final, zero: !!a.zero, crit: !!a.crit, ...(a.calm ? { calm: true } : {}) });
      case 8: { take(f); if (a.rip) { f.v.sid2 = a.rip; const rid = a.rip; delete a.rip; g.push('srcEnd', { sid: rid }); return; } const y = a.more ? null : parryPlus(src, u.id); if (y) { a.more = 1; g.push('prog', { c: y.c, ps: [{ p: y.p, i: 0 }] }); return; } return g.pop({ n: 0, parried: true, ...(a.calm ? { calm: true } : {}) }); }
      default: take(f); if (src) (((src.v ??= {}).grazed ??= []) as Uid[]).push(u.id); return g.pop({ n: 0, dodged: true });
    }
  },

  /** Takes HP off one combatant: damage after mitigation, or HP loss. Result: { n, zero }. */
  hurt(g, f) {
    const s = g.s, a = f.v as { u: Uid; n: number; by: Uid; sid: number; kind: 'damage' | 'loss'; self?: number; type?: DmgType; zero?: boolean; soaked?: number; sure?: 1 | 'reduce'; was?: number; why?: string; e?: Record<string, any> };
    const u = s.units[a.u], src = g.srcOpt(a.sid);
    switch (f.step) {
      case 0: {
        if (a.n <= 0 || u.at === 'dead' || u.at === 'gone') return g.pop({ n: 0, zero: false });
        f.step = 1;
        const thp = a.self ? 0 : u.thp;
        if (u.hp > 0 && a.n >= u.hp + thp && a.sure !== 1 && u.kind !== 'thing') g.fire('zeroBefore', { u: u.id, by: a.by, src: a.sid, e: { ...a.e, n: a.n, kind: a.kind, type: a.type, sure: a.sure ? 1 : 0 } });
        return;
      }
      case 1: {
        const was = (a.was = u.hp), thpWas = u.thp;
        let left = a.n;
        if (!a.self) { const k = (a.soaked = Math.min(u.thp, left)); u.thp -= k; left -= k; }
        let hold: number | null = null, then: { p: string; c: Ctx } | null = null;
        if (u.x?.survive !== undefined) { const x = u.x.survive as number | { hp: number; p: string; c: Ctx }; if (typeof x === 'object') { hold = x.hp; then = x; } else hold = Number(x); delete u.x.survive; }
        if (u.kind === 'thing') dent(s, u, left, a.type, !!(src?.v?.tags as string[] | undefined)?.includes('explosion')); else u.hp = Math.max(0, u.hp - left);
        if (hold !== null && u.hp <= 0 && was > 0) u.hp = hold;
        const lost = was - u.hp;
        if (thpWas !== u.thp) g.emit('thp', { u: u.id, was: thpWas, now: u.thp, src: a.sid });
        g.emit('hploss', { u: u.id, by: a.by, src: a.sid, n: lost, asked: a.n, was, now: u.hp, max: maxHp(s, u), kind: a.kind, held: hold !== null, ...(a.kind === 'loss' && !a.self && a.e?.ent ? { ent: a.e.ent } : {}), ...(a.why ? { why: a.why } : {}) });
        if (a.by >= 0 && a.by !== u.id) { const k = `${a.by}>${u.id}`; s.damage[k] = (s.damage[k] ?? 0) + lost; if (u.mon) hitBy(u.mon, a.by); const d = lost + thpWas - u.thp; if (a.kind === 'damage' && d > 0) for (const t of ['round', 'act', 'adventure']) { const l = s.units[a.by].used, y = `${t}:hurt:${u.id}`; l[y] = (l[y] ?? 0) + d; } }
        // Sleeping and Hidden end once the damage or HP loss has resolved (5.9).
        f.step = 2;
        if (then && was > 0 && u.hp > 0 && was - left <= 0) g.push('prog', { c: then.c, ps: [{ p: then.p, i: 0 }] });
        if (u.kind === 'thing') { if (was > 0 && u.hp <= 0) { a.zero = true; touch(s); g.push('ruin', { u: u.id, by: a.by, sid: a.sid, type: a.type }); } return; }
        if (was > 0 && u.hp <= 0) { a.zero = true; touch(s); if (src) ((src.v ??= {}).killed ??= [] as any, (src.v.killed as number[]).push(u.id)); g.push('zero', { u: u.id, by: a.by, sid: a.sid }); } else if (was <= 0 && u.kind === 'hero') g.push('kohit', { u: u.id, sid: a.sid });
        return;
      }
      default: {
        take(f);
        if (u.at !== 'dead' && u.at !== 'gone') {
          endCond(g, u, 'sleeping', { why: 'woken by harm' });
          if (a.kind === 'damage') endCond(g, u, 'hidden', { why: 'damaged' });
        }
        if (a.kind === 'damage') LEAVE.harmed(g, u, a.by);
        if (a.kind === 'loss') tell(g, 'lostHp', { u: u.id, by: a.by, src: a.sid, e: { ...a.e, n: a.n, thp: a.soaked ?? 0, was: a.was, zero: a.zero ? 1 : 0 } });
        return g.pop({ n: a.n, zero: !!a.zero, was: a.was });
      }
    }
  },

  /** HP loss (5.4.1). `self`: a cost, or what its user chose to lose, paid from HP only. `sure`: nothing prevents it (1), or it is only that nothing reduces it ('reduce'). */
  lose(g, f) {
    // Whoever is not the one who pays it may be protected from it first (4.5: "before applying fixed damage or HP loss"), unless a damaging Source has let everybody react already.
    if (f.step === 0) {
      f.step = 1;
      const v = f.v, had = g.srcOpt(v.sid), u = g.s.units[v.u] as Unit;
      if (!v.self && !v.sure && v.n > 0 && u.at === 'in' && u.hp > 0 && anyReact(g.s, 'loss') && !(had && (had.noReact || (had.damaging && had.aff.includes(u.id) && (had.opened.includes('declare') || had.opened.includes('resolve'))) || (had.v?.lost as Uid[] | undefined)?.includes(u.id)))) {
        const src = had ?? openSrc(g, { k: 'loss', by: v.by ?? -1, ent: v.ent ?? 'rule.5-3', name: v.why ?? 'HP loss', harmful: (v.by ?? -1) >= 0, damaging: false, tg: [u.id], aff: [u.id] });
        if (!had) { v.own = src.id; v.sid = src.id; }
        const x = (src.v ??= {});
        x.loss = 1; ((x.lost ??= [] as any) as Uid[]).push(u.id);
        g.push('window', { sid: src.id, w: 'loss', only: [u.id], e: { n: v.n } });
        return;
      }
    }
    if (f.step === 1) { take(f); f.step = 3; }
    if (f.step === 3) {
      const v = f.v, src = g.srcOpt(v.sid), e = { ent: v.ent, what: whatOf(v.ent, src) };
      if (src && (src.cancelled || isSpared(src, v.u)) && (src.v?.lost as Uid[] | undefined)?.includes(v.u)) { f.step = 2; f.v.$ = { n: 0, zero: false }; return; }
      let n = v.n as number;
      // What its holder may use against it comes before it is reduced.
      if (!v.self && !v.sure && n > 0 && choosing(g, f, v.u, ['reduceLoss'], { src, tgt: v.by ?? -1, by: v.by ?? -1, e: { ...e, kind: 'loss' }, may: v.may }, v.why ?? src?.name ?? 'HP loss', (v.may ??= []))) return;
      f.step = 2;
      if (!v.self && !v.sure && n > 0 && asks(g.s, 'reduceLoss')) {
        const used: Applied[] = [], why: Part[] = [], k = Math.min(n, sum(g.s, 'reduceLoss', v.u, { src, tgt: v.by ?? -1, by: v.by ?? -1, e: { ...e, kind: 'loss' }, may: v.may }, why, used));
        if (k > 0) { n -= k; spend(g, used, src); g.emit('note', { k: 'reduced', u: v.u, src: v.sid, n: k, why: why[0].why }); }
      }
      g.push('hurt', { u: v.u, n, by: v.by ?? -1, sid: v.sid ?? -1, kind: 'loss', e, ...(v.self ? { self: 1 } : v.why ? { why: v.why } : {}), ...(v.sure ? { sure: v.sure } : {}) });
      return;
    }
    if (f.v.own !== undefined) { f.v.res = take(f); const x = g.srcOpt(f.v.own); delete f.v.own; if (x) { g.push('srcEnd', { sid: x.id }); return; } }
    const r = take(f);
    g.pop(f.v.res ?? r);
  },

  /** Damage or HP loss suffered while Knocked Out: one Wound for each source (5.8). */
  kohit(g, f) {
    const s = g.s, u = s.units[f.v.u], src = g.srcOpt(f.v.sid);
    if (s.rules.koDamageRemoves) { g.drop(); return die(g, u, 'was struck while Knocked Out'); }
    if (!s.rules.wounds) return g.drop();
    if (src) { const v = (src.v ??= {}), l = ((v.koWound ??= []) as number[]); if (l.includes(u.id)) return g.drop(); l.push(u.id); }
    g.drop();
    wound(g, u, 1);
  },

  /** Reduced to 0 HP (5.8). */
  zero(g, f) {
    const s = g.s, u = s.units[f.v.u], by = f.v.by as Uid;
    switch (f.step) {
      case 0: {
        dropThp(g, u, 'reduced to 0 HP');
        if (u.kind !== 'hero') {
          f.step = 9;
          g.fire('zeroAfter', { u: u.id, by, src: f.v.sid });
          if (by >= 0) g.fire('defeats', { u: by, tgt: u.id, src: f.v.sid });
          return;
        }
        g.emit('ko', { u: u.id, by, src: f.v.sid });
        // Sleeping, and Hidden after damage, end in the frame below this one. Nothing else ends here: Invisible, and Hidden after a loss of HP, go on (1854, 1908, 1934).
        addCond(g, u, 'knockedOut', { by });
        addCond(g, u, 'prone', { by });
        if (u.acting) (u.x ??= {}).cut = 1;
        LEAVE.down(g, u);
        f.step = 1;
        g.fire('zeroAfter', { u: u.id, by, src: f.v.sid });
        if (by >= 0) g.fire('defeats', { u: by, tgt: u.id, src: f.v.sid });
        return;
      }
      case 1: {
        const skip = u.wounds < 2 ? Number(u.x?.noWound ?? 0) : 0;
        if (u.x) delete u.x.noWound;
        if (!s.rules.wounds || skip === 1) return g.pop();
        // 11288: the Wound is prevented, and the Injuries Roll is made all the same.
        if (!skip && wound(g, u, 1)) return g.pop();
        if (!s.rules.injuries) return g.pop();
        f.step = 2;
        g.push('injury', { u: u.id });
        return;
      }
      case 9: {
        take(f);
        if (u.hp <= 0 && u.at !== 'dead' && u.at !== 'gone') defeat(g, u, by, f.v.sid);
        return g.pop();
      }
      default: take(f); return g.pop();
    }
  },

  /** The Injuries Roll and its table (5.8.1). */
  injury(g, f) {
    const s = g.s, u = s.units[f.v.u];
    const bonus = sum(s, 'custom', u.id, { e: { k: 'injury' } }) + Number(u.x?.injuryMod ?? 0);
    if (u.x) delete u.x.injuryMod;
    const again: number[] = [];
    let nat = d20(g, u.id, 'Injuries Roll'), n = Math.max(1, Math.min(20, nat + bonus));
    // With no other left to them, or none that this modifier can reach, they gain no lingering injury, and the rest of the result holds (1811, Q8).
    let full = false;
    if (n >= 3 && n <= 19 && u.injuries.includes(n)) {
      full = !Array.from({ length: 20 }, (_, i) => Math.max(1, Math.min(20, i + 1 + bonus))).some((x) => x >= 3 && x <= 19 && !u.injuries.includes(x));
      if (!full) do { again.push(n); nat = d20(g, u.id, 'Injuries Roll (reroll)'); n = Math.max(1, Math.min(20, nat + bonus)); } while (n <= 2 || n === 20 || u.injuries.includes(n));
    }
    g.emit('injury', { u: u.id, nat, n, again, ent: `inj.${n}`, ...(full ? { none: true } : {}) });
    g.pop();
    if (n === 1) return die(g, u, 'was Decapitated');
    if (n >= 3 && n <= 19 && !full) { u.injuries.push(n); touch(s); clampPools(g, u); }
    if (n === 2) { (u.x ??= {}).artery = s.round + 1; return; }
    if (n === 3) { (u.x ??= {}).bowel = 1; return; }
    if (n <= 8) return;
    // An effect that lets nobody bring them back above 0 HP holds here too (5801).
    if (noRise(g, u, 'an Injury')) return;
    const back = (hp: number): void => { u.hp = Math.max(1, Math.min(risen(s, u), hp)); revive(g, u, 'injury'); if (!hasCond(u, 'cursed')) endCond(g, u, 'bleeding', { why: 'HP restored' }); g.emit('heal', { u: u.id, n: u.hp, was: 0, now: u.hp, max: maxHp(s, u), ent: `inj.${n}` }); };
    if (n === 20) { back(Math.floor(risen(s, u) / 2)); endCond(g, u, 'prone', { why: 'Stands' }); (u.x ??= {}).surge = 1; return; }
    back(1);
    if (n === 9) addCond(g, u, 'stunned', { by: -1, ent: 'inj.9' });
    if (n >= 15) { endCond(g, u, 'prone', { why: 'Stands' }); if (n === 15) addCond(g, u, 'bleeding', { by: -1, ent: 'inj.15' }); }
  },
});

/** Marks Wounds. True when the Hero dies of it. */
export function wound(g: G, u: Unit, n: number): boolean {
  u.wounds += n;
  g.emit('wound', { u: u.id, n: u.wounds });
  if (u.wounds >= 3) { die(g, u, 'has suffered a third Wound'); return true; }
  g.fire('wounded', { u: u.id, e: { n: u.wounds } });
  return false;
}
/** Called when a combatant leaves play for good. battle.ts adds what follows: objectives, groups, coins, and the end of the battle. */
/** Set by battle.ts and the scenario module: what follows when someone leaves play, when a Hero falls to 0 HP, when a Monster is defeated by someone, and when anyone has suffered damage. */
export const LEAVE: { gone: (g: G, u: Unit, how: string, by: Uid) => void; down: (g: G, u: Unit) => void; kill: (g: G, u: Unit, by: Uid) => void; harmed: (g: G, u: Unit, by: Uid, why?: string) => void; /** The Coin Value of a Monster has changed, and it may have been defeated already. */ worth: (g: G, u: Unit) => void } = { gone: () => {}, down: () => {}, kill: () => {}, harmed: () => {}, worth: () => {} };
export function die(g: G, u: Unit, why: string): void {
  if (u.at === 'dead') return;
  g.emit('death', { u: u.id, why, sq: u.sq });
  u.hp = 0; u.wounds = Math.max(u.wounds, 0); (u.x ??= {}).died = g.s.round;
  leave(g, u, 'dead', -1);
  g.fire('died', { u: u.id });
}
export function defeat(g: G, u: Unit, by: Uid, sid: number): void {
  g.emit('defeat', { u: u.id, by, src: sid, cv: u.mon && !u.mon.noCv ? u.mon.cv : 0, sq: u.sq });
  LEAVE.kill(g, u, by);
  leave(g, u, u.kind === 'monster' || u.kind === 'npc' ? 'dead' : 'gone', by);
}
/** Temporary HP ends before the round does when its owner falls or leaves (5.4.2). */
function dropThp(g: G, u: Unit, why: string): void { if (u.thp > 0) { g.emit('thp', { u: u.id, was: u.thp, now: 0, why }); u.thp = 0; } }
/** Takes a combatant off the board for good. */
export function leave(g: G, u: Unit, how: 'dead' | 'gone' | 'escaped', by: Uid): void {
  u.at = how;
  dropThp(g, u, 'leaves the battlefield');
  if (u.acting) (u.x ??= {}).cut = 1;
  LEAVE.gone(g, u, how, by);
  // Whoever stood on the body falls (14132).
  if (u.x?.ridden) g.then('tumble', { u: u.id });
  g.emit('remove', { u: u.id, how, sq: u.sq });
  touch(g.s);
}
export { ability, limitKey, runEffect, waiting, sideOrder, touchUsed };
