// The interpreter of the effect programs: one handler for each op of the closed vocabulary (docs/CONTRACTS.md, section 7).
import { C, type CAct, type CRule } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { compile, dice, num, test, type ECtx } from './expr.ts';
import { afterSrc, ASSAULT, SCAN, affords, costOf, isSpared, useItems, ctx, dodgeArgs, dodgeResult, checkBelow, ectx, makeSrc, openSrc, rerollBelow, type CheckArgs, type CheckResult, type Ctx } from './flow.ts';
import { aboutObj, risksOf, whatOf } from './facts.ts';
import { copyData } from './clone.ts';
import { cellsOf, inPit, near2, nearestPlaces, sunk, terrKeyOf } from './geom.ts';
import { inGroup } from './object.ts';
import { AUTO_PATH, prone, teleSquares, wakeGroup } from './move.ts';
import { D, itemKey, type PowerProfile } from './data.ts';
import { poisonDice, soften } from './hp.ts';
import { ability, amount, asks, best, burden, flag, hasCond, mods, named, paid, restrains, spend, spurns, touch, type Applied } from './query.ts';
import { rollNumber, terms } from './roll.ts';
import { adj, area, dist, G2, moved, occFor, on, squaresBeside, zoneCells } from './space.ts';
import { bodyOf, isPlace, placeAt, sqOf } from './place.ts';
import { AUTO, keepsTgt, lookCtx, maxOf, rangeOfSpec, resolveSpot, reachOf, resolveWho, shapeOf, squareChoices, unitChoices } from './target.ts';
import { addCond, FORCE, attach, attacksOf, canHeal, clampPools, coat, detach, endCond, felled, gainAp, gainNrg, giveThp, granted, hasTrait, heal, human, isEnemy, loseAp, loseNrg, negatives, shake, spendAp, spendNrg, sideOrder, stays, steered, unhold, until, weaponsOf } from './unit.ts';
import { attackNo, fits, pairsOf, sweepAll } from './attack.ts';
import { wound } from './hp.ts';
import { NEGATIVE, TAG, type Ability, type Choice, type CondName, type DmgType, type Expiry, type GroupState, type Op, type RuleInst, type Sel, type Side, type Sq, type Src, type State, type TagName, type TargetSpec, type Uid, type Unit, type Zone } from './types.ts';

/** One level of a running program: its path, the op it is at, and what that op remembers between frames. */
export interface Level { p: string; i: number; st?: number; x?: Record<string, any>; r?: [Uid, Uid] }
export interface Run { g: G; f: import('./types.ts').Frame; c: Ctx; lv: Level; path: string; st: number; x: Record<string, any> }
/** Returns the step at which it wants to go on, or nothing when the op is done. */
type Exec<K extends Op['op']> = (r: Run, o: Extract<Op, { op: K }>) => number | void;

export const DMG: ReadonlySet<string> = new Set<string>(['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing']);
const CONDS = new Set<string>([...NEGATIVE, 'hidden', 'invisible', 'knockedOut']);

const ex = (r: Run, tgt?: Uid): ECtx => ectx(r.g, tgt === undefined ? r.c : { ...r.c, tgt });
/** Who counts as the source of what the program does: the owner of the rule. */
export const dealer = (c: Ctx): Uid => c.own;
/** Whose controller makes the choices. */
const chooser = (r: Run, who?: string): Unit | null => { const x = who ? resolveWho(r.g, r.c, who)[0] : r.c.own >= 0 ? r.c.own : r.c.self; return x === undefined || x < 0 ? null : r.g.s.units[x]; };
/** The combatant or the place that a word names, as something to measure from. */
const aim = (r: Run, w: string, ref?: Uid): Unit | undefined => { const x = resolveSpot(r.g, r.c, w, ref); return x < 0 ? undefined : bodyOf(r.g.s, x); };
/** The Source at hand, or for a Reaction Power the one that it answers. */
const answeredSrc = (r: Run): Src | null => r.g.srcOpt(r.c.names?.outer) ?? r.g.srcOpt(r.c.src);
/** The combatants of an op, one by one checked against its `if`. A combatant that dodged the Source is left out, unless `apart`: what is no part of what it dodged. */
function targets(r: Run, op: object, who: string, cond?: string, any = false, apart = false): Uid[] {
  const s = r.g.s, src = r.g.srcOpt(r.c.src), hard = asks(s, 'unaffected'), mine = hard && !partOf(src, entOf(r)) ? apartSrc(r) : null;
  const ok = (u: Uid): boolean => {
    const x = s.units[u];
    if (!any && x.at !== 'in' && x.at !== 'swallowed') return false;
    if (!apart && src && (src.dodged[u] === 1 || isSpared(src, u)) && r.c.own !== u) return false;
    if (hard && r.c.own !== u && [src, mine].some((x) => x && flag(s, 'unaffected', u, { src: x, by: x.by, tgt: x.by }))) return false;
    return !cond || test(cond, ex(r, keepsTgt(who) ? undefined : u));
  };
  // The nearest of several is the nearest of those that qualify.
  return resolveWho(r.g, r.c, who, ok, reachOf(op)).filter(ok);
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
/** The printed Range of a Power, or the farthest Range that a scroll's targets give (4547): what limits a teleport of somebody else (R-198). */
const printedRange = (e: string): number | undefined => {
  if (e.startsWith('pow.')) return D.power(e).range;
  if (!e.startsWith('scr.')) return undefined;
  const l = (C.uses.get(e)?.spec.target ?? []).map((t) => (typeof t.range === 'number' ? t.range : -1));
  return l.length && Math.max(...l) >= 0 ? Math.max(...l) : undefined;
};
const SPELL = /^(pow|scr)\./;
/** The Power or scroll that this program is part of, by the id of its Source, or 0. */
const fxOf = (r: Run): number => r.c.fx ?? (SPELL.test(entOf(r)) ? r.g.srcOpt(r.c.src)?.id ?? 0 : 0);
/** The printed Power or scroll with this id, or null. */
const spellOf = (ent: string): PowerProfile | null => (!SPELL.test(ent) ? null : ent.startsWith('scr.') ? D.scroll(ent) : D.power(ent));
export const setName = (c: Ctx, k: string, v: any): void => { (c.names ??= {})[k] = v; };
/** The die of a Critical Cast that a zone or a granted rule keeps for the first damage roll it makes (`crit: true`). It is one die, however many combatants have the rule. */
function keptDie(r: Run): boolean {
  if (!r.c.v?.['+die'] || r.c.inst === undefined) return false;
  const s = r.g.s, all: { id: number; v?: Record<string, number>; fx?: number }[] = [...s.zones, ...s.global, ...s.parties.flatMap((p) => p?.rules ?? []), ...s.units.flatMap((u) => u.rules)], x = all.find((y) => y.id === r.c.inst);
  if (!x?.v?.['+die']) return false;
  for (const y of all) if (y === x || (x.fx && y.fx === x.fx && y.v?.['+die'])) { const { '+die': _, ...v } = y.v!; y.v = v; }
  return true;
}
/** Takes a Critical Cast bonus of the kind, once. */
const bonusOnce = (r: Run, k: string): boolean => { if (!r.c.names?.[k]) return false; delete r.c.names[k]; return true; };

/** The same for the die of a Critical Cast, which goes to the damage roll that the caster has chosen (5323, D-419), or to the first. */
const dieHere = (r: Run): boolean => { const at = r.c.names?.critAt; return (at === undefined || typeof at === 'number' || at === r.path) && bonusOnce(r, 'critDie'); };

/** What a program does for its own entry, as the facts of a Source. */
function face(r: Run): Pick<Src, 'k' | 'by' | 'ent' | 'name' | 'tier' | 'trad'> {
  // What a Power or a scroll does later, or through a zone, is still that Power's: its tier and its tradition come along (7025).
  const by = dealer(r.c), ent = entOf(r), p = spellOf(ent);
  return { k: r.c.ent?.startsWith('cond.') ? 'condition' : by < 0 ? 'hazard' : r.c.rec ? 'zone' : 'ability', by, ent, name: name(r), ...(p ? { tier: p.tier, trad: p.trad } : {}) };
}
/** The tags of the rule whose trigger runs. */
const rootTags = (r: Run): readonly string[] | undefined => { const root = (r.f.v.ps as Level[])[0].p; return C.rules.get(root.slice(0, Math.max(0, root.lastIndexOf('#on.'))))?.spec.tags; };
/** Is an entry the Source itself? Of an attack: the plain weapon, and its traits, material, and qualities, but not what a special item adds to the attack that is made with it. */
const partOf = (src: Src | null, ent: string): boolean => !src ? false : src.k !== 'attack' && src.k !== 'riposte' ? src.ent === ent : src.nat === ent || /^(wpn|trait|mat|qual\.w)\./.test(ent) || (src.ent === ent && !ent.startsWith('itm.'));
/** The Source that a trigger is by itself, while it runs inside somebody else's or none at all. It is only asked about, and never opened. */
function apartSrc(r: Run): Src {
  const x = face(r), tags = C.powers.get(x.ent)?.spec.tags ?? C.rules.get(x.ent)?.spec.tags ?? rootTags(r);
  return makeSrc({ ...x, ...(tags ? { v: { tags: [...tags] } } : {}) });
}

/**
 * The Source that carries what this op does to others. A program inherits its own; what it does on somebody else's behalf,
 * or later than the effect that made it, is a Source of its own (4.5), and so is damage once the attack or Power has resolved (5.4.1).
 */
function carrier(r: Run, tg: Uid[], types: DmgType[], o: { damaging: boolean; noDodge?: boolean; to?: string }): Src {
  const g = r.g, cur = g.srcOpt(r.c.src), by = dealer(r.c);
  if (cur && !cur.cancelled && !r.c.rec && !r.c.late && (cur.by === by || by < 0)) return cur;
  const src = openSrc(g, { ...face(r), damaging: o.damaging, harmful: true, types, tg: [...tg], aff: [...tg], ...broad(r, o.to), ...(o.noDodge || r.c.rec ? { noDodge: true } : {}), ...(r.c.rx ? { viaReaction: true } : {}) });
  // The tags of the rule at work, which may be one of several of its entry.
  const tags = src.v?.tags ? undefined : rootTags(r);
  if (tags) (src.v ??= {}).tags = [...tags];
  r.x.own = src.id;
  return src;
}
/** Everyone in an area suffers one roll, and Cover and Dodge go by that. */
function broad(r: Run, to: string | undefined): Partial<Src> {
  const n = r.c.names, z = to === 'zone' ? r.g.s.zones.find((x) => x.id === (n?.home ?? n?.zone)) : undefined;
  const cs = to === 'area' ? n?.cells ?? (n?.home !== undefined ? zoneCells(r.g.s, r.g.s.zones.find((x) => x.id === n.home) ?? { cells: [] } as unknown as Zone) : []) : z ? zoneCells(r.g.s, z) : to?.startsWith('$') ? n?.[`${to.slice(1)}Cells`] : undefined;
  const tags = to === 'area' ? n?.areaTags : to?.startsWith('$') ? n?.[`${to.slice(1)}Tags`] : undefined;
  return cs ? { area: true, v: { cells: [...cs], ...(tags ? { tags: [...tags] } : {}) } } : {};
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
  const over = t === 'source' ? answeredSrc(r) : null, e = until(r.g.s, t, holder, r.c.own, over?.id ?? r.c.src);
  if (e.t === 'src') { const src = over ?? r.g.srcOpt(r.c.src); if (src) (src.v ??= {}).tmp = 1; else return { t: 'roundEnd', r: r.g.s.round }; }
  return extended(r, e);
};
const values = (r: Run, v: Record<string, string | number> | undefined, tgt?: Uid): Record<string, number> | undefined => {
  if (!v) return undefined;
  const out: Record<string, number> = {};
  for (const k in v) out[k] = dice(v[k]).dice.length ? rollNumber(r.g, v[k], name(r), ex(r, tgt), { u: r.c.self, ent: entOf(r) }) : num(v[k], ex(r, tgt));
  return out;
};
const amountOf = (r: Run, roll: string | number, tgt: Uid | undefined, memo: string, how: Parameters<typeof rollNumber>[5] = {}): number => {
  // One expression for several combatants is rolled once (8.2).
  if (dice(roll).dice.length) return (r.x[memo] ??= rollNumber(r.g, roll, name(r), ex(r, tgt), { u: r.c.self, ent: entOf(r) }, how));
  return num(roll, ex(r, tgt));
};

/** Who holds a rule besides a combatant: the user's party, the other one, or the whole battle. */
export const HELD: ReadonlySet<string> = new Set(['party', 'rival', 'scenario']);
/** The party of whoever a program is about: its user, or else whom the event concerns, because a rule of the battle and a Monster belong to no party. `party` names the side -1 where the loser of the Setup Roll-off is not there: what it would gain goes to nobody (14775). */
export const partyOf = (r: { g: G; c: Ctx }, word: 'party' | 'rival' | string = 'party'): Side => {
  const u = [r.c.own, r.c.self, r.c.it, r.c.by, r.c.tgt].map((x) => r.g.s.units[x]).find((x) => x && x.side !== 2), side = u ? u.side : r.c.names?.side === -1 ? 1 : 0;
  return (word === 'rival' ? 1 - side : side) as Side;
};
/** Set by treasure.ts: the entries of the price lists that begin so. */
export const STOCK: { of: (start: string) => string[] } = { of: () => [] };
/** Which Hero has what a rule of the battle grants: the user, or else whom the event concerns. */
const finder = (r: Run): Uid => [r.c.self, r.c.it, r.c.by, r.c.tgt].find((x) => r.g.s.units[x] && r.g.s.units[x].side !== 2) ?? -1;
/** A find in the hands of a combatant: objects.ts says whether it must be carried out. The op goes on at `st`. */
const haul = (r: Run, u: Uid, v: Record<string, unknown>, st = 1): number => { r.g.push('treasure', { u, carried: true, ent: entOf(r), ...v }); return st; };
/** Set by battle.ts: the Hide action without its cost, and why it cannot be taken now. */
export const HIDE: { no: (s: State, u: Unit) => string | null; now: (g: G, u: Unit) => void } = { no: () => 'not loaded', now: () => {} };

/**
 * R-333: what a scenario, a Secondary Objective, or a Pressure Clock puts on the board asks for a Terrain Check (529), so a rule of theirs does, unless its Check says
 * `terrain: false`: a rule of the adventure that no placed thing causes. The Check of an act is no such thing, so what goes wrong inside one says `terrain: true`, or `terrain: false` where a combatant forces it (D-1126, owner: only the Check that the action calls for is an Interact Check), and neither are the rules of a Boss, which have ids of their own.
 */
export const PLACED = /^(fx\.)?(sec|scn|clock)[.-]/;
/** Who makes the Check that a program asks for, against whom, and every fact about it. The roll and the preview use the same one. */
export function checkOf(g: G, c: Ctx, path: string, o: Extract<Op, { op: 'check' }>, u: Uid, mock?: Src): CheckArgs {
  const s = g.s, src = mock ?? g.srcOpt(c.src), by = dealer(c), cast = o.ab === 'cast', x = { ...ectx(g, { ...c, tgt: u }), src }, ent = c.ent ?? path.split('#')[0], why = C.name(ent), what = whatOf(ent, src), spell = spellOf(ent);
  // It is made against whoever asks for it, and the user's own against the one enemy that the source is aimed at (969, 1884). A Casting Check is made against 12.
  const at = src && !cast && src.by === u && src.tg.length === 1 ? src.tg[0] : -1, vs = by >= 0 && by !== u ? by : at >= 0 && isEnemy(s, s.units[u], s.units[at]) ? at : -1;
  const ab = cast ? (src?.trad === 'arcane' || src?.trad === 'psychic' ? 'INT' : 'SPI') : o.ab === 'best' ? ['STR' as const, 'DEX' as const, 'INT' as const, 'SPI' as const] : o.ab as Ability | Ability[];
  const n = c.names, act = C.acts.get(path.replace(/\.do(\.[^#]*)?$/, '')), ground = o.terrain ?? (!cast && !act && PLACED.test(path)), handled = !cast && !ground && o.terrain !== false && !c.ev && ((n?.obj !== undefined && !n.aimed) || !!act?.spec.interact);
  const obj = n?.obj === undefined ? undefined : s.objs.find((y) => y.id === n.obj);
  const about = [...(o.about?.split(' ') ?? []), ...(handled || (obj && (c.ev || n!.aimed)) ? aboutObj(obj) : [])];
  // An Interact Check is no resistance to what goes wrong when it fails, unless the entry says so.
  const resists = [...new Set([...(o.against?.split(' ') ?? []), ...(cast || handled ? [] : risksOf(C, path, o)), ...(cast || handled || by === u ? [] : [what]), ...(src?.area && !cast && by !== u ? ['area'] : [])])];
  const wi = u === c.self ? (c.e?.wi as number | undefined) ?? -1 : -1;
  return {
    u, ab, kind: cast ? 'cast' : ground ? 'terrain' : handled ? 'interact' : 'check', why, ent, sid: c.src, ...(vs >= 0 ? { vs } : {}), ...(about.includes('sight') ? { sight: true } : {}), ...(o.tn === undefined ? {} : { tn: num(o.tn, x) }),
    ...(o.adv && test(String(o.adv), x) ? { adv: [why] } : {}), ...(o.dis && test(String(o.dis), x) ? { dis: [why] } : {}), against: o.against ?? (src?.k === 'power' || src?.k === 'scroll' ? 'power' : 'check'),
    e: {
      // What a Power has left, such as a zone, asks without a Source, and inside somebody else's: the Check is still one of that Power.
      ent, what, resists, about, trad: spell?.trad ?? src?.trad, tier: spell?.tier ?? src?.tier, scroll: src?.k === 'scroll' || ent.startsWith('scr.') ? 1 : 0, byKind: by >= 0 ? s.units[by].kind : '', rx: c.rx || src?.viaReaction ? 1 : 0, ...(wi >= 0 ? { with: wi, weapon: 1 } : {}),
      ...(obj ? { oid: obj.id, okind: obj.kind, okey: obj.key, primary: obj.x?.primary ? 1 : 0 } : {}),
    },
  };
}

/** Ops that another module defines. src/monsters fills it: what only Monsters do. lands.ts has those that change the ground, spells.ts those about magic, life.ts those about Wounds, death, and the body, and src/scenarios/things.ts those about objects, tallies, and parties. */
export const MORE: Record<string, (r: Run, o: any) => number | void> = {};
type Elsewhere = 'cast' | 'dispel' | 'approach' | 'strike' | 'ability' | 'spend' | 'zone' | 'endZone' | 'area' | 'pickArea' | 'terrain' | 'unveil' | 'weather' | 'object' | 'tally' | 'claim' | 'escort' | 'arrive' | 'party' | 'still' | 'mount' | 'ring' | 'spring' | 'wound' | 'cv' | 'raise' | 'form';
/** The ops about allegiance, in src/scenarios/things.ts. */
type Sided = 'hostile' | 'control';
const EXEC: { [K in Exclude<Op['op'], Elsewhere | Sided>]: Exec<K> } = {
  damage(r, o) {
    const g = r.g;
    if (r.st === 0) {
      const tg = targets(r, o, o.to, o.if, false, !!r.c.late);
      if (!tg.length) {
        if (o.as) setName(r.c, o.as, 0);
        // An Explosion that touches nobody has occurred all the same (7626): its Source opens and resolves for those who listen.
        if (o.to === 'area' && r.c.names?.areaTags?.length) { carrier(r, [], [], { damaging: true, noDodge: true, to: o.to }); if (r.x.own !== undefined) { g.push('srcEnd', { sid: r.x.own }); return 2; } }
        return;
      }
      const one = tg.length === 1 ? tg[0] : undefined;
      const type = (DMG.has(o.type) ? o.type : String(compile(o.type)(ex(r, one)))) as DmgType;
      const src = carrier(r, tg, [type, ...(o.also ?? []).map((a) => a.type)], { damaging: true, noDodge: o.noDodge, to: o.to });
      const t = terms(o.roll, type, ex(r, one));
      for (const a of o.also ?? []) { const y = terms(a.roll, a.type, ex(r, one)); t.base.push(...y.base); t.flat.push(...y.flat); }
      if (r.x.own !== undefined && !t.base.length) src.flat = true;
      // What a rule adds inside somebody's attack, or inside a Power that is not its own, is no roll of that attack or Power (3074, 4419).
      const ent = entOf(r), root = (r.f.v.ps as Level[])[0].p, rider = r.x.own === undefined && (src.k === 'attack' || src.k === 'riposte' || src.ent !== ent), spell = !rider && (src.k === 'power' || src.k === 'scroll' || (r.x.own !== undefined && src.trad !== undefined));
      const fixed = spell && !!o.fixed, more: typeof t.base = [];
      if (spell && (dieHere(r) || keptDie(r))) { if (fixed) more.push({ n: 1, sides: 4, type }); else if (t.base.length) t.base[0].n++; else t.base.push({ n: 1, sides: 4, type }); }
      const half = o.half ? tg.filter((u) => test(o.half, ex(r, u))) : [];
      const sep = tg.length > 1 && (o.sep ?? (!spell && !src.area));
      g.push('harm', { u: src.by, sid: src.id, tg, base: t.base, flat: t.flat, ...(half.length ? { half } : {}), ...(sep ? { sep: true } : {}), ...(o.ignoreAv ? { noAv: true } : {}), ...(spell ? {} : { plain: true }), ...(fixed ? { fixed: true } : {}), ...(more.length ? { bonus: more } : {}), ...(rider ? { rider: true } : {}), ...(/\bon\.\d+\.do$/.test(root) ? { chain: [...((r.c.e?.chain as string[] | undefined) ?? []), `${r.c.key ?? r.c.self}|${root}`] } : {}), ...(type === 'poison' && !o.also && /^(cond\.poisoned$|psn\.)/.test(ent) ? poisonDice(g.s, src.by, tg[0], src) : {}), why: name(r) });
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
    for (const u of targets(r, o, o.to, o.if)) {
      let type = o.type === 'exploded' ? ((src.v?.burst ?? undefined) as DmgType | undefined) : o.type, roll: string = String(o.roll);
      // Its size and its type are those of the first base damage die that the roll lists (3078, 7965). With `base` it is a base die itself, so it explodes (R-36).
      if (o.roll === 'baseDie') { const d = src.v?.die as { d: number; type: DmgType } | undefined; if (!d) continue; roll = `1d${d.d}`; type ??= d.type; }
      const low = src.by >= 0 ? best(r.g.s, 'rerollLow', src.by, 'max', { src, tgt: u }) ?? 0 : 0, n = amountOf(r, roll, u, 'extra', { ...(low ? { low } : {}), ...(o.base ? { explode: true } : {}) });
      const all = ((src.v ??= {}).extra ??= {}) as Record<number, { n: number; type: DmgType; why: string }[]>, t = (type ?? src.types[0]) as DmgType;
      if (t && !src.types.includes(t)) src.types = [...src.types, t];
      (all[u] ??= []).push({ n, type: (type ?? src.types[0]) as DmgType, why: name(r) });
      r.g.emit('note', { k: 'extra', u, src: src.id, n, type: type ?? src.types[0], ent: entOf(r) });
    }
  },
  lose(r, o) {
    const l = (r.x.l ??= targets(r, o, o.to, o.if)) as Uid[];
    if (r.st > 0) { const x = take(r.f); r.x.sum = (r.x.sum ?? 0) + (x?.n ?? 0); }
    if (r.st < l.length) {
      const u = l[r.st], n = amountOf(r, o.roll, u, 'n');
      if (n > 0) r.g.push('lose', { u, n, by: dealer(r.c), sid: r.c.src, ent: o.ent ?? entOf(r), why: o.ent ? C.name(o.ent) : name(r), ...(chosen(r, u) ? { self: 1 } : {}), ...(o.sure ? { sure: o.sure === 'reduce' ? 'reduce' : 1 } : {}) });
      return r.st + 1;
    }
    if (o.as) setName(r.c, o.as, r.x.sum ?? 0);
  },
  heal(r, o) {
    const s = r.g.s, src = r.g.srcOpt(r.c.src);
    if (r.st === 0) {
      r.x.l = targets(r, o, o.to, o.if);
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
    const used: Applied[] = [];
    for (const u of l) sum += heal(r.g, s.units[u], amountOf(r, o.roll, u, 'n') + (u === plus ? more : 0) + healPlus(r, u, src, used), { by: r.c.own, src, ent: entOf(r) });
    spend(r.g, used, src);
    if (o.as) setName(r.c, o.as, sum);
  },
  mitigate(r, o) {
    if (o.if && !test(o.if, ex(r))) return;
    // The damage that waits for the hook `incoming` is the nearest on the stack.
    for (let i = r.g.s.stack.length - 1; i >= 0; i--) if (r.g.s.stack[i].op === 'dmg') { soften(r.g, r.g.s.stack[i].v, o.n === 'all' ? Infinity : amountOf(r, o.n, r.c.tgt, 'n'), name(r), entOf(r)); return; }
  },
  thp(r, o) { for (const u of targets(r, o, o.to, o.if)) { const x = r.g.s.units[u], n = amountOf(r, o.n, u, 'n'); if (o.set && n < x.thp) { r.g.emit('thp', { u, was: x.thp, now: Math.max(0, n), why: name(r), ent: entOf(r) }); x.thp = Math.max(0, n); } else giveThp(r.g, x, n, entOf(r), dealer(r.c)); } },
  cond(r, o) {
    const s = r.g.s, src = r.g.srcOpt(r.c.src), by = dealer(r.c), l = (r.x.l ??= targets(r, o, o.to, o.if)) as Uid[], names = (r.x.names ??= []) as Uid[];
    // Whoever has just answered: anything taken means that they ignore it (2621).
    const no = r.st > 0 && Number(take(r.f) ?? 0) > 0 ? r.x.wait : undefined, done = r.x.wait as Uid | undefined;
    for (let i = r.st > 0 ? r.st - 1 : 0; i < l.length; i++) {
      const u = l[i];
      if (u === no) continue;
      const c = (CONDS.has(o.c) ? o.c : String(compile(o.c)(ex(r, u)))) as CondName;
      if (!c) continue;
      if (c === 'prone' && u !== done && !hasCond(s.units[u], 'prone')) { const k = { u, by, ...(src ? { src: src.id } : {}), e: { kind: 'prone', ent: entOf(r) } }; if (FORCE.due(r.g, k)) { r.x.wait = u; r.g.push('moment', { h: 'force', c: k }); return i + 1; } }
      if (c === 'prone') { if (prone(r.g, s.units[u], by, -1, false, entOf(r), src)) names.push(u); continue; }
      if (addCond(r.g, s.units[u], c, { by, src, ent: entOf(r), ...(o.d ? { d: o.d } : {}), ...(o.until ? { until: untilOf(r, o.until, u) } : {}), ...(c === 'frightened' ? { of: by } : {}) })) names.push(u);
    }
    setName(r.c, 'took', names);
  },
  uncond(r, o) {
    const s = r.g.s;
    const l = (r.x.l ??= targets(r, o, o.to, o.if).filter((u) => !spurns(s, u, dealer(r.c), 'cond'))) as Uid[];
    // A rule that takes away Hidden or Invisible keeps it away until the end of the round (826).
    const end = (u: Uid, cs: string[]): void => { let n = 0; for (const c of cs) if (endCond(r.g, s.units[u], c as CondName, { why: name(r), by: r.c.own, explicit: true })) n++; setName(r.c, 'ended', Number(r.c.names?.ended ?? 0) + n); };
    if (r.st > 0) { const p = take(r.f) as string[]; end(l[r.st - 1], p.filter((x) => x !== 'no')); }
    for (let i = r.st; i < l.length; i++) {
      const x = s.units[l[i]];
      let can: string[] = o.c === 'any' ? x.cond.map((c) => c.c).filter((c) => c !== 'knockedOut') : o.c === 'negative' ? negatives(x) : (Array.isArray(o.c) ? o.c : [o.c]).filter((c) => hasCond(x, c));
      // Whoever is Knocked Out remains Prone: only a rule that prevents Prone lifts it, and no cure (1938).
      if (hasCond(x, 'knockedOut')) can = can.filter((c) => c !== 'prone');
      if (o.of) can = can.filter((c) => { const y = x.cond.find((z) => z.c === c)!, by = y.of ?? y.by; return by >= 0 && test(o.of!, { ...ex(r, x.id), by }); });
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
    const s = r.g.s, l = (r.x.l ??= targets(r, o, o.who, o.if)) as Uid[], res = (r.x.res ??= []) as (CheckResult & { u: Uid })[];
    // Even steps ask for a Check, odd steps read it and run its branch.
    if (r.st % 2 === 1) {
      const u = l[(r.st - 1) / 2], k = take(r.f) as CheckResult;
      res.push({ ...k, u });
      setName(r.c, 'nat', k.nat); setName(r.c, 'total', k.total);
      const e = r.path, at = keepsTgt(o.who) ? undefined : u;
      const other = o.crit && k.crit ? 'crit' : o.fumble && k.fumble ? 'fumble' : k.ok ? 'pass' : 'fail';
      save();
      if ((o as any)[other] && !(k.pardon && !k.ok)) sub(r, `${e}.${other}`, at);
      return r.st + 1;
    }
    const u = l[r.st / 2];
    if (u === undefined) return save();
    r.g.push('check', checkOf(r.g, r.c, r.path, o, u) as any);
    return r.st + 1;
    // Who failed and was pardoned stands in neither list.
    function save(): void { if (!o.as) return; setName(r.c, o.as, res.filter((x) => x.ok).map((x) => x.u)); setName(r.c, `${o.as}Failed`, res.filter((x) => !x.ok && !x.pardon).map((x) => x.u)); }
  },
  push: forcedOp, pull: forcedOp, slide: forcedOp,
  shift: walkOp, move: walkOp,
  teleport(r, o) {
    const s = r.g.s, l = (r.x.l ??= targets(r, o, o.who, o.if, true)) as Uid[], u = s.units[l[r.st >> 1]];
    if (!u) return;
    if (r.st % 2 === 0) {
      const d = num(o.d, ex(r, u.id)) + (bonusOnce(r, 'critMove') ? 2 : 0), of = o.of ? aim(r, o.of, u.id) : undefined;
      let to = -1;
      if (o.to) { to = squareOf(r, o.to); if (to < 0) return r.st + 2; r.f.v.$ = [String(to)]; return r.st + 1; }
      const near = o.near && o.near[0] !== 'there' && o.near[1] !== 'adj' ? { u: aim(r, o.near[0], u.id) ?? u, d: near2(num(o.near[1], ex(r, u.id))) } : undefined;
      // R-198 (1391, 4551): the place must also be within the Range of the Power, or of the scroll, that teleports somebody else, and in its user's LOS.
      const by = chooser(r), far = by && by.id !== u.id && on(by) ? printedRange(entOf(r)) : undefined;
      const reach = far === undefined ? null : rangeOfSpec(s, by!, { t: 'unit', range: far }, r.c), hold = near ?? (typeof reach === 'number' ? { u: by!, d: reach } : undefined);
      // Only a player sends a flyer into empty air (1355): whoever has no controller takes a place that holds them.
      let qs = teleSquares(s, u, { d: d * 2, of, by: by && on(by) ? by : u, los: far === undefined ? o.los : true, clear: o.clear, near: hold, ent: entOf(r), air: !!by && human(by.side) && best(s, 'fly', u.id, 'max') !== null });
      if (o.near && !near) qs = qs.filter(beside(r, u, o.near));
      if (o.where) { const f = compile(o.where), e = ex(r, u.id); qs = qs.filter((q) => !!f({ ...e, names: { ...e.names, sq: placeAt(q, u.sz) } })); }
      if (!qs.length) { r.f.v.$ = ['no']; return r.st + 1; }
      if (!by || !human(by.side)) { r.f.v.$ = [String(AUTO.square(r.g, u, qs, name(r)))]; return r.st + 1; }
      r.g.ask(by.side, 'square', u.id, `${name(r)}: teleport ${u.id === by.id ? '' : `${u.name} `}where?`, [...qs.map((q): Choice => ({ id: String(q), label: sqName(s.map.w, q), sq: q })), ...(o.may ? [{ id: 'no', label: 'Do not' }] : [])], { ent: entOf(r) });
      return r.st + 1;
    }
    const p = take(r.f);
    if (Array.isArray(p) && p[0] !== 'no') r.g.push('place', { u: u.id, sq: Number(p[0]), by: dealer(r.c), sid: r.c.src, k: 'teleport' });
    return r.st + 1;
  },
  halt(r, o) {
    const l = r.g.s.stack;
    for (const u of targets(r, o, o.who, o.if)) for (let i = l.length - 1; i >= 0; i--) {
      const v = l[i].v as Record<string, unknown>;
      if ((l[i].op === 'move' || l[i].op === 'forced') && v.u === u) { v.stop = 'halted'; if (o.back) v.back = 1; break; }
    }
  },
  divert(r, o) {
    const src = answeredSrc(r), kind = (r.c.e as { kind?: string } | undefined)?.kind;
    // A Push or a Trip has no Source (`aimed`): whoever declared it chooses again.
    if (!src) { if (kind === 'push' || kind === 'trip') for (const u of targets(r, o, o.who, o.if, true)) r.g.push('turned', { t: u, kind, ent: entOf(r) }); return; }
    const out = targets(r, o, o.who, o.if).filter((u) => src.tg.includes(u));
    if (!out.length) return;
    if (src.k !== 'attack') { for (const u of out.reverse()) r.g.push('turn', { sid: src.id, it: u, ent: entOf(r) }); return; }
    (src.v ??= {}).no = [...((src.v.no as Uid[] | undefined) ?? []), ...out];
    src.tg = src.tg.filter((u) => !out.includes(u)); src.aff = src.aff.filter((u) => !out.includes(u));
    for (const u of out) r.g.emit('note', { k: 'rejected', src: src.id, u, ent: entOf(r) });
    if (!src.tg.length) r.g.push('divert', { sid: src.id });
  },
  attack(r, o) {
    const s = r.g.s;
    const a = s.units[resolveWho(r.g, r.c, o.who)[0]];
    // A free attack creates no other free attack (3405).
    if (r.st === 0 && o.free) { const x = r.g.srcOpt(r.c.src); if (x?.k === 'attack' && x.v?.free) return; }
    if (r.st === 0) r.x.left = o.count === undefined ? 1 : num(o.count, ex(r));
    if (r.st === 1) {
      const p = take(r.f) as string[] | null;
      if (!p || p[0] === 'no') { setName(r.c, 'hit', { dealt: 0 }); return; }
      const [w, nat, how, t] = p[0].split('|');
      r.x.left--;
      const [w1, w2] = w.split('+').map(Number), tg = t.split('+').map(Number);
      r.g.push('attack', { u: a.id, w: w1, ...(w2 === undefined ? {} : { w2 }), ...(nat ? { nat } : {}), how, t: tg, ...(tg.length > 1 ? { sweep: true } : {}), granted: 1, ...(o.free ? { free: 1 } : {}), ...(o.chain === false ? { noChain: 1 } : {}), ...(o.noAbility ? { noAb: 1 } : {}), ...(o.adv ? { adv: [name(r)] } : {}), ...(o.dis ? { dis: [name(r)] } : {}), ...(o.mods ? { rule: `${r.path}.rule`, ruleV: r.c.v } : {}), ...(o.range !== undefined ? { range: num(o.range, ex(r)) } : {}), ...(o.any ? { any: 1 } : {}), ...(r.c.rx ? { via: 1 } : {}), ent: entOf(r) });
      return 2;
    }
    if (r.st === 2) { const k = take(r.f); r.x.sum = (r.x.sum ?? 0) + Number(k?.dealt && typeof k.dealt === 'object' ? Object.values(k.dealt as Record<string, number>).reduce((m, n) => m + n, 0) : k?.dealt ?? 0); setName(r.c, 'hit', r.x.sum); setName(r.c, 'killed', k?.killed ?? []); setName(r.c, 'crit', k?.crit ? 1 : 0); }
    if (!a || r.x.left <= 0 || halted(r, a.id) || (o.if && !test(o.if, ex(r)))) return;
    const at = o.at === 'choose' ? s.units.filter((x) => x.at === 'in' && (o.any ? x.id !== a.id : isEnemy(s, a, x))).map((x) => x.id) : resolveWho(r.g, r.c, o.at);
    const opts: Choice[] = [], seen = new Set<string>();
    const cur = o.same ? r.g.srcOpt(r.c.src) : undefined;
    const ways = attacksOf(s, a), ranged = { ...(o.range === undefined ? {} : { range: num(o.range, ex(r)) }), ...(o.any ? { any: 1 as const } : {}) }, via = r.c.rx ? { via: 1 as const } : {};
    for (const k of ways) {
      if (!granted(o, k) || (o.same && (k.nat ? k.nat !== cur?.nat : k.w !== cur?.weapon))) continue;
      for (const t of at) {
        if (o.with && !fits(s, a, k, t, compile(o.with), r.c.own)) continue;
        const id = `${k.w}|${k.nat ?? ''}|${k.how}|${t}`;
        if (seen.has(id) || attackNo(s, a, { w: k.w, nat: k.nat, how: k.how, t: [t], ...via, ...ranged })) continue;
        seen.add(id);
        opts.push({ id, label: `${k.p.name}${k.how === 'thrown' ? ' (thrown)' : ''}: ${s.units[t].name}`, u: t });
      }
    }
    // Two Light weapons attack together as one attack, a granted one too (3590). Each of them must be able to make it.
    for (const { how, two: [x, y] } of o.same ? [] : pairsOf(s, a)) for (const t of at) {
      if (!seen.has(`${x.w}||${how}|${t}`) || !seen.has(`${y.w}||${how}|${t}`) || attackNo(s, a, { w: x.w, w2: y.w, how, t: [t], ...via, ...ranged })) continue;
      opts.push({ id: `${x.w}+${y.w}||${how}|${t}`, label: `${x.p.name} and ${y.p.name}${how === 'thrown' ? ' (thrown)' : ''}: ${s.units[t].name}`, u: t });
    }
    if (!opts.length) return;
    // Any melee attack with such a weapon may be a Sweep (3595), when the rule leaves the target open. Against one enemy it would only be the worse attack.
    const sweeps = (by: Side): void => {
      if (o.at === 'choose' && !o.any && !o.pick && human(by)) for (const k of ways) {
        if (k.how !== 'melee' || !hasTrait(k.p, 'sweep') || !opts.some((x) => x.id.startsWith(`${k.w}|${k.nat ?? ''}|melee|`))) continue;
        const all = sweepAll(s, a, { w: k.w, nat: k.nat, how: k.how });
        if (all.length < 2 || (o.with && !all.every((t) => fits(s, a, k, t, compile(o.with!), r.c.own))) || attackNo(s, a, { w: k.w, nat: k.nat, how: k.how, t: all, sweep: true, ...via, ...ranged })) continue;
        opts.push({ id: `${k.w}|${k.nat ?? ''}|melee|${all.join('+')}`, label: `${k.p.name}, Sweep: ${all.map((t) => s.units[t].name).join(', ')}` });
      }
    };
    if (o.pick) { r.f.v.$ = [opts[r.g.rd(opts.length, `${name(r)}: which attack`, opts.map((x) => x.label))].id]; return 1; }
    // The user, or whoever steers them, may be the one who decides.
    const k = o.steer ? null : steered(s, a, 'targets'), boss = o.steer ? chooser(r) : k ? s.units[k.en.own] : a, side = boss && human(boss.side) ? boss.side : a.side;
    if (!human(side)) { r.f.v.$ = [AUTO.option(r.g, a, opts, name(r))]; return 1; }
    sweeps(side);
    if (opts.length === 1 && !o.may) { r.f.v.$ = [opts[0].id]; return 1; }
    r.g.ask(side, 'pick', a.id, `${name(r)}: attack`, [...opts, ...(o.may || r.x.left < num(o.count ?? 1, ex(r)) ? [{ id: 'no', label: 'No attack' }] : [])], { ent: entOf(r), ctx: { atk: 1 } });
    return 1;
  },
  grant(r, o) {
    const path = typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, s = r.g.s;
    const rule = C.rule(path);
    if (HELD.has(o.to)) {
      if (o.if && !test(o.if, ex(r))) return;
      const side = o.to === 'scenario' ? null : partyOf(r, o.to), n = values(r, o.v as any) ?? (r.c.names?.vals as Record<string, number> | undefined), v = o.crit && bonusOnce(r, 'critDie') ? { ...n, '+die': 1 } : n, l = side === null ? s.global : s.parties[side] ? (s.parties[side]!.rules ??= []) : null;
      if (!l) return;
      const inst: RuleInst = { r: path, id: r.g.id(), own: r.c.own, until: untilOf(r, o.until, r.c.self), ...(v ? { v: { ...v } } : {}) };
      l.push(inst);
      touch(s); moved(s);
      r.g.emit('rule', { u: -1, by: r.c.own, ...(side === null ? {} : { side }), ent: rule.ent, name: rule.name, id: inst.id, until: inst.until, v });
      return;
    }
    const l = (r.x.l ??= targets(r, o, o.to, o.if, false, delayed(rule))) as Uid[];
    for (let i = r.st >> 1; i < l.length; i++) {
      const u = l[i];
      let item: number | undefined;
      if (o.weapon) {
        // For one weapon alone, of those that the target has (6167).
        const ws = weaponsOf(s.units[u]), by = chooser(r);
        if (r.st === 2 * i + 1) item = Number((take(r.f) as string[])[0]);
        else if (o.weapon !== 'choose') item = r.c.sel?.[Number(o.weapon[1])]?.o?.[0];
        else if (ws.length > 1 && by && human(by.side)) { r.g.ask(by.side, 'pick', by.id, `${name(r)}: which weapon of ${s.units[u].name}?`, ws.map((w): Choice => ({ id: String(w), label: C.title(s.units[u].items[w]) })), { ent: entOf(r), ctx: { u } }); return 2 * i + 1; } else item = ws[0];
        if (item === undefined || !ws.includes(item)) continue;
      }
      const v = values(r, o.v as any, u) ?? (r.c.names?.vals as Record<string, number> | undefined), die = o.crit && (r.x.die ??= bonusOnce(r, 'critDie')) ? { '+die': 1 } : undefined;
      const plus = critPlus(r, rule), x = s.units[u], held = x.mon?.boss && r.c.own >= 0 && r.c.own !== u && isEnemy(s, s.units[r.c.own], x) && restrains(rule);
      if (held) shake(r.g, x, name(r));
      if (held !== 'all') attach(r.g, s.units[u], path, r.c.own, untilOf(r, o.until, u), v || plus || die ? { ...v, ...plus, ...die } : undefined, undefined, SPELL.test(rule.ent) ? fxOf(r) : 0, item);
    }
  },
  coat(r, o) {
    const i = r.c.sel?.[Number(o.item[1])]?.o?.[0], path = o.rule === undefined ? entOf(r) : typeof o.rule === 'string' ? o.rule : `${r.path}.rule`;
    if (i !== undefined) for (const u of targets(r, o, o.to ?? 'self', o.if)) coat(r.g, r.g.s.units[u], i, path, r.c.own, { until: o.until, ...(o.uses === undefined ? {} : { uses: num(o.uses, ex(r, u)) }) });
  },
  revoke(r, o) {
    if (HELD.has(o.to)) { if (!o.if || test(o.if, ex(r))) unhold(r.g, o.to === 'scenario' ? null : partyOf(r, o.to), (x) => (x.r === o.rule || C.rules.get(x.r)?.ent === o.rule || C.rules.get(x.r)?.key === o.rule) && (!o.own || x.own === r.c.own), name(r)); return; }
    // "One ongoing form change or transformation effect" (4447).
    if (o.rule === 'form') { for (const u of targets(r, o, o.to, o.if, true)) { const x = r.g.s.units[u], i = x.form?.id ?? x.rules.find((k) => k.until && C.rules.get(k.r)?.mods.size)?.id; if (i !== undefined) detach(r.g, x, (k) => k.id === i, name(r)); } return; }
    for (const u of targets(r, o, o.to, o.if, true)) detach(r.g, r.g.s.units[u], (x) => (x.r === o.rule || C.rules.get(x.r)?.ent === o.rule || C.rules.get(x.r)?.key === o.rule) && (!o.own || x.own === r.c.own), name(r)); },
  ap: (r, o) => pools(r, o, (g, u, n, why, bonus) => (n < 0 ? -loseAp(g, u, -n, why) : putBy(r, u, gainAp(g, u, n, why, bonus, dealer(r.c)), o))),
  nrg: (r, o) => pools(r, o, (g, u, n, why) => { return n >= 0 ? gainNrg(g, u, n, why, dealer(r.c)) : -loseNrg(g, u, -n, why); }),
  luck: (r, o) => pools(r, o, (g, u, n) => { const was = u.luck; if (n > 0 && (named(g.s, 'noGain', u.id, 'luck') || spurns(g.s, u.id, dealer(r.c), 'luck'))) return 0; u.luck = Math.max(0, Math.min(Math.max(was, u.luckMax), was + n)); if (u.luck !== was) g.emit('luck', { u: u.id, was, now: u.luck }); return u.luck - was; }),
  summon(r, o) {
    if (o.if && !test(o.if, ex(r))) return;
    if (r.st === 0) { r.g.push('summon', { c: r.c, key: o.key, n: o.n === undefined ? 1 : num(o.n, ex(r)), at: o.at ?? 'choose', range: o.range === undefined ? null : num(o.range, ex(r)), ...(o.at && o.at !== 'choose' && o.at !== 'near' ? { sq: squareOf(r, o.at) } : {}), ...(o.within === undefined ? {} : { within: num(o.within, ex(r)) }), ...(o.monster ? { monster: 1 } : {}), ...(o.act === undefined ? {} : o.act === 'nextRound' ? { idle: 1, rests: 1 } : o.act ? { now: 1 } : { idle: 1 }), ent: entOf(r) }); return 1; }
    setName(r.c, 'summoned', take(r.f) ?? []);
  },
  remove(r, o) {
    const s = r.g.s;
    for (const u of targets(r, o, o.who, o.if, true)) {
      const x = s.units[u];
      if (o.how !== 'swallowed' && o.how !== 'burrowed' && o.how !== 'escaped' && stays(r.g, x, name(r))) continue;
      if (x.mon?.boss && o.how !== 'dead' && o.how !== 'defeated' && r.c.own !== u) { shake(r.g, x, name(r)); continue; }
      if (o.how === 'banished') { for (const y of s.units) if (y.at === 'swallowed' && y.by === u) r.g.then('back', { u: y.id }); x.fromSq = x.sq; x.at = 'banished'; if (r.c.own >= 0) x.by = r.c.own; (x.x ??= {}).back = until(s, o.until, u, r.c.own) as any; if (x.thp) { r.g.emit('thp', { u, was: x.thp, now: 0, why: 'leaves the battlefield' }); x.thp = 0; } moved(s); r.g.emit('remove', { u, how: 'banished', sq: x.fromSq, ent: entOf(r) }); }
      else r.g.then('gone', { u, how: o.how, by: dealer(r.c), ent: entOf(r), ...(o.rule === undefined ? {} : { rule: { r: typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, v: values(r, o.v as any, u) } }) });
    }
  },
  back(r, o) {
    for (const u of targets(r, o, o.who, o.if, true)) { const b = o.at === undefined ? undefined : aim(r, o.at, u); r.g.then('back', { u, ...(b ? { sq: b.sq, sz: b.sz } : {}) }); }
  },
  place(r, o) {
    const s = r.g.s, l = (r.x.l ??= targets(r, o, o.who, o.if)) as Uid[], u = s.units[l[r.st]];
    if (!u) return;
    const b = o.at === undefined ? u : aim(r, o.at, u.id), f = o.where ? compile(o.where) : null, e = ex(r, u.id);
    const at = b ? nearestPlaces(G2(s), occFor(s, u), u.sz, { sq: b.sq, sz: b.sz }, { u: u.id, pit: sunk(G2(s), u.sq, u.sz, u.z) && inPit(G2(s), b.sq, b.sz), ...(f ? { ok: (q: Sq) => !!f({ ...e, names: { ...e.names, sq: placeAt(q, u.sz) } }) } : {}) }) : [];
    if (at.length) r.g.push('settle', { u: u.id, l: at, then: { k: 'place', by: dealer(r.c) } });
    return r.st + 1;
  },
  if(r, o) { if (r.st) return; sub(r, `${r.path}.${test(o.if, ex(r)) ? 'then' : 'else'}`); return 1; },
  each(r, o) { if (o.own) return MORE.apart(r, o); const l = (r.x.l ??= targets(r, o, o.of, o.if)) as Uid[]; if (r.st >= l.length) return; sub(r, `${r.path}.do`, l[r.st], true); return r.st + 1; },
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
      if (k && (C.limited.has('costAp') || C.limited.has('costNrg') || SPELL.test(entOf(r)) || k.ap < (o.cost!.ap ?? 0))) { const used: Applied[] = []; costOf(g, u!, o.cost!, { ...r.c, self: u!.id }, 'may', used); paid(g, u!, used, g.srcOpt(r.c.src)); }
      if (k) { useItems(g, u!, k.items); spendAp(g, u!, k.ap, name(r)); spendNrg(g, u!, k.nrg, name(r)); if (k.luck) { u!.luck -= k.luck; g.emit('luck', { u: u!.id, was: u!.luck + k.luck, now: u!.luck, for: name(r), ent: entOf(r) }); } if (k.ap && u!.kind === 'hero' && u!.ap <= 0 && !u!.acted && !u!.acting) ASSAULT.check(g, u!); if (o.cost?.wound && wound(g, u!, o.cost.wound)) return; if (k.hp) { g.push('lose', { u: u!.id, n: k.hp, self: 1 }); return 2; } }
      sub(r, `${r.path}.do`); return 3;
    }
    if (r.st === 2) { take(r.f); sub(r, `${r.path}.do`); return 3; }
  },
  pickUnits(r, o) {
    const s = r.g.s;
    if (r.st === 0) {
      const u = s.units[r.c.self >= 0 ? r.c.self : r.c.own], l = unitChoices(s, u, o.from, r.c, r.c.sel ?? []), n = Math.min(l.length, maxOf(s, o.from, r.c)), by = chooser(r, o.who);
      if (!n) { setName(r.c, o.as, []); return; }
      if (o.random) { setName(r.c, o.as, drawn(r, l, n, o.title)); return; }
      if (!by || !human(by.side)) { setName(r.c, o.as, by ? AUTO.units(r.g, by, l, n, o.title) : drawn(r, l, n, o.title)); return; }
      if (l.length === n && !o.from.upTo) { setName(r.c, o.as, l); return; }
      r.g.ask(by.side, 'units', by.id, o.title, l.map((x): Choice => ({ id: String(x), label: s.units[x].name, u: x })), { min: o.from.upTo ? 0 : n, max: n, ent: entOf(r) });
      return 1;
    }
    setName(r.c, o.as, (take(r.f) as string[]).map(Number));
  },
  pickSquare(r, o) {
    const s = r.g.s;
    if (r.st === 0) {
      const u = s.units[r.c.self >= 0 ? r.c.self : r.c.own], l = squareChoices(s, u, o.from as TargetSpec, r.c, r.c.sel ?? []), by = chooser(r, o.who);
      if (!l.length) { setName(r.c, o.as, -1); return; }
      if (o.random || !by || !human(by.side)) { setName(r.c, o.as, placeAt(o.random || !by ? l[r.g.rd(l.length, o.title)] : AUTO.square(r.g, by, l, o.title))); return; }
      r.g.ask(by.side, 'square', by.id, o.title, l.map((q): Choice => ({ id: String(q), label: sqName(s.map.w, q), sq: q })), { ent: entOf(r) });
      return 1;
    }
    setName(r.c, o.as, placeAt(Number((take(r.f) as string[])[0])));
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
    for (const u of targets(r, o, o.who, o.if)) {
      const x = r.g.s.units[u];
      if (x.mon?.boss && dealer(r.c) !== u) { shake(r.g, x, name(r)); continue; }
      if (x.acting) (x.x ??= {}).cut ||= 2; else if (o.skip && !x.acted) { x.acted = true; r.g.emit('note', { k: 'skipped', u, ent: entOf(r) }); }
    }
  },
  extraAct(r, o) { const l = (r.x.l ??= targets(r, o, o.who, o.if)) as Uid[]; if (r.st >= l.length) { take(r.f); return; } r.g.push('activation', { u: l[r.st], extra: 1 }); return r.st + 1; },
  wake(r, o) {
    const s = r.g.s, w = o.who, far = o.r === undefined ? null : num(o.r, ex(r)) * 2;
    if (r.st || (o.if && !test(o.if, ex(r)))) return;
    // Those that still wait to deploy sleep on.
    const here = (x: GroupState): Unit[] => x.units.map((i) => s.units[i]).filter((u) => u.at !== 'dead' && u.at !== 'gone' && u.at !== 'reserve' && !u.still);
    let l = s.groups.filter((x) => !x.awake && here(x).length > 0);
    if (w.startsWith('group:')) l = l.filter((x) => inGroup(x, w.slice(6)));
    else if (w === 'group' || (w !== 'all' && w !== 'nearest' && far === null)) { const of = (w === 'group' ? [r.c.self] : targets(r, o, w)).map((u) => s.units[u]?.group); l = l.filter((x) => of.includes(x.n)); }
    if (o.maxLvl !== undefined) { const m = num(o.maxLvl, ex(r)); l = l.filter((x) => here(x).reduce((n, u) => n + u.lvl, 0) <= m); }
    if (far !== null || w === 'nearest') {
      const b = aim(r, o.at ?? 'point') ?? s.units[r.c.self], d = (x: GroupState): number => Math.min(...here(x).map((u) => (b && u.at === 'in' ? dist(s, b, u) : Infinity)));
      l = l.filter((x) => d(x) <= (far ?? 1e6));
      if (w === 'nearest' && l.length) { const m = Math.min(...l.map(d)); l = l.filter((x) => d(x) === m); if (l.length > 1) l = [l[r.g.rd(l.length, 'nearest Resting Monster Group', l.map((x) => x.name))]]; }
    }
    for (const x of l) wakeGroup(r.g, x.n, name(r), r.c.own);
    setName(r.c, o.as ?? 'woken', l.flatMap((x) => here(x).map((u) => u.id)));
    if (!l.length && o.else && sub(r, `${r.path}.else`)) return 1;
  },
  coins(r, o) {
    if (r.st === 1) return void take(r.f);
    const p = r.g.s.parties[partyOf(r, o.to)];
    const n = dice(o.n).dice.length ? rollNumber(r.g, o.n, name(r), ex(r), { ent: entOf(r) }) : num(o.n, ex(r));
    if (!p || !n) return;
    if (o.carried) { const u = finder(r); return u < 0 ? undefined : haul(r, u, { n: 0, coins: n, why: o.why ?? name(r) }); }
    // 10.5.11: nothing is banked before the result, unless the text says so.
    const ent = entOf(r), kind = o.kind ?? (ent.startsWith('sec.') ? 'secondary' : 'primary');
    p.coins.push({ n, why: o.why ?? name(r), banked: !!o.banked, kind, ent });
    r.g.emit('coins', { side: p.side, n, why: o.why ?? name(r), ent, kind, ...(o.banked ? { banked: true } : {}) });
  },
  treasure(r, o) {
    if (r.st === 1) return void take(r.f);
    const u = o.to ? resolveWho(r.g, r.c, o.to)[0] ?? -1 : finder(r), x = ex(r);
    if (u >= 0) return haul(r, u, { n: o.n === undefined ? 1 : num(o.n, x), mode: o.mode ?? 'normal', ...(o.tier !== undefined ? { tier: num(o.tier, x) } : {}), ...(o.table ? { table: o.table } : {}), ...(o.carried ? {} : { carried: false }), ...(o.banked ? { banked: true } : {}) });
  },
  item(r, o) {
    if (r.st === 2) return void take(r.f);
    // One of a saved list of entries (2514). Someone who has left the battlefield still has their pack.
    const l = o.e.startsWith('$') ? [...new Set((r.c.names?.[o.e.slice(1)] ?? []) as string[])] : o.e.endsWith('*') ? STOCK.of(o.e.slice(0, -1)) : [o.e], by = chooser(r);
    if (!l.length) return;
    if (r.st === 0 && l.length > 1 && by && human(by.side)) { r.g.ask(by.side, 'pick', by.id, `${name(r)}: which one?`, l.map((e): Choice => ({ id: e, label: C.name(e) })), { ent: entOf(r) }); return 1; }
    const e = r.st === 1 ? (take(r.f) as string[])[0] : l[0], made = { ...(o.qual ? { qual: [...o.qual] } : {}), ...(o.plus ? { plus: o.plus } : {}) }, key = itemKey({ e, q: 1, ...made });
    if (o.carried) { const u = resolveWho(r.g, r.c, o.to)[0]; return u === undefined ? undefined : haul(r, u, { n: 0, items: [{ e, q: o.n === undefined ? 1 : num(o.n, ex(r)), ...made }] }, 2); }
    for (const u of targets(r, o, o.to, undefined, true)) {
      const x = r.g.s.units[u], n = o.n === undefined ? 1 : num(o.n, ex(r)), i = x.items.findIndex((y) => (o.take ? y.e === e && y.q > 0 : itemKey(y) === key && !y.loot) && (!y.slot || y.slot === 'consumable'));
      if (x.at === 'dead' || x.at === 'gone' || x.at === 'reserve') continue;
      if (o.take) { if (i >= 0) x.items[i].q = Math.max(0, x.items[i].q - n); } else if (i >= 0) x.items[i].q += n; else x.items.push({ e, q: n, ...made, ...(/^(pot|psn|scr)\./.test(e) ? { slot: 'consumable' as const } : {}) });
      touch(r.g.s);
      r.g.emit('item', { u, k: o.take ? 'used' : 'gained', e, n, ...(o.take ? {} : made), ent: entOf(r) });
    }
  },
  use(r, o) { const u = r.g.s.units[r.c.self]; if (u) u.used[`${o.key ?? 'round'}:${o.r}`] = 1; },
  survive(r, o) { for (const u of targets(r, o, o.to, o.if)) { const hp = num(o.hp, ex(r, u)); (r.g.s.units[u].x ??= {}).survive = o.then ? ({ hp, p: `${r.path}.then`, c: { ...copyData(r.c), tgt: u } } as any) : hp; } },
  later(r, o) {
    const src = answeredSrc(r);
    if (r.st > 0) return;
    if (!src) { if (!o.if || test(o.if, ex(r))) sub(r, `${r.path}.do`); return; }
    afterSrc(src, { p: `${r.path}.do`, c: { ...copyData(r.c), src: src.id, late: 1 }, ...(o.if ? { if: o.if } : {}) });
  },
  secret(r, o) {
    const s = r.g.s, g = r.g, order = sideOrder(s)[0] === 1 ? [1, 0] : [0, 1];
    if (r.st === 0 && o.if && !test(o.if, ex(r))) return;
    const lead = (side: number): Uid => { const p = s.parties[side]; return !p ? -1 : p.leader >= 0 ? p.leader : s.units.find((u) => u.kind === 'hero' && u.side === side)?.id ?? -1; };
    const open = (side: number): Uid[] => s.units.filter((u) => u.kind === 'hero' && u.side === 1 - side && u.at === 'in').map((u) => u.id);
    if (!r.x.got) {
      // What the first has chosen is a secret of that party until the second has chosen as well (view.ts).
      const keep = (side: number, u: Uid): void => { const p = s.parties[side]!; p.secret = { ...(p.secret as object | undefined), pick: u }; };
      if (r.st > 0) keep(order[r.x.i++], Number((take(r.f) as string[])[0]));
      for (r.x.i ??= 0; r.x.i < 2; r.x.i++) {
        const side = order[r.x.i], p = s.parties[side], l = open(side);
        if (!p || !l.length) continue;
        if (l.length === 1) { keep(side, l[0]); continue; }
        g.ask(side as Side, 'units', lead(side), o.title, l.map((x): Choice => ({ id: String(x), label: s.units[x].name, u: x })), { ent: entOf(r) });
        return 1;
      }
      r.x.got = order.map((side): Uid => {
        const p = s.parties[side], l = open(side), had = p?.secret as Record<string, any> | null | undefined, x = had?.pick;
        if (p && had && 'pick' in had) { const { pick: _, ...rest } = had; if (Object.keys(rest).length) p.secret = rest; else delete p.secret; }
        return !l.length ? -1 : l.includes(x) ? x : l[g.rd(l.length, o.title, l.map((u) => s.units[u].name))];
      });
      order.forEach((side, i) => { const u = r.x.got[i]; if (u >= 0) g.emit('note', { k: 'text', text: `${o.title}: ${s.parties[side]?.name ?? 'chance'} chose ${s.units[u].name}.`, ent: entOf(r) }); });
      r.x.j = 0;
    } else take(r.f);
    while (r.x.j < 2) {
      const i = r.x.j++, u = r.x.got[i] as Uid, by = lead(order[i]);
      if (u >= 0) { g.push('prog', { c: { ...copyData(r.c), self: by, own: by, by, tgt: u, it: u }, ps: [{ p: `${r.path}.do`, i: 0 }] }); return 1; }
    }
  },
  cancel(r, o) {
    const src = answeredSrc(r);
    if (!src || src.cancelled || (o.if && !test(o.if, ex(r)))) return;
    src.cancelled = true;
    r.g.emit('note', { k: 'cancelled', src: src.id, u: r.c.self, ent: entOf(r) });
  },
  spare(r, o) {
    const src = answeredSrc(r);
    if (!src) return;
    for (const u of targets(r, o, o.who ?? (r.c.rx ? 'tgt' : 'self'), o.if)) {
      ((src.v ??= {}).spared ??= [] as any, (src.v.spared as Uid[]).push(u));
      src.tg = src.tg.filter((x) => x !== u); src.aff = src.aff.filter((x) => x !== u);
      r.g.emit('note', { k: 'spared', u, src: src.id, ent: entOf(r), why: name(r) });
    }
  },
  nowound(r, o) { for (const u of targets(r, o, o.to, o.if)) { (r.g.s.units[u].x ??= {}).noWound = o.injury ? 2 : 1; if (r.g.s.rules.wounds) r.g.emit('note', { k: o.injury ? 'noWound' : 'unhurt', u, ent: entOf(r), why: name(r) }); } },
  shake(r, o) { for (const u of targets(r, o, o.to, o.if)) if (r.g.s.units[u].kind === 'monster') shake(r.g, r.g.s.units[u], name(r)); },
  reroll(r, o) { if (!o.if || test(o.if, ex(r))) rerollBelow(r.g, o.adv ? name(r) : undefined); },
  pardon(r, o) {
    const k = checkBelow(r.g)?.v.r as CheckResult | undefined;
    if (!k || k.ok || (o.if && !test(o.if, ex(r)))) return;
    k.pardon = 1;
    r.g.emit('note', { k: 'pardon', u: r.c.it, ent: entOf(r), name: name(r) });
  },
  hide(r, o) {
    const s = r.g.s, l = (r.x.l ??= targets(r, o, o.who, o.if)) as Uid[];
    // The question about somebody is answered one step later.
    if (r.st > 0) { const p = take(r.f), u = l[r.st - 1]; if (Array.isArray(p) && p[0] !== 'no' && !HIDE.no(s, s.units[u])) HIDE.now(r.g, s.units[u]); }
    for (let i = r.st; i < l.length; i++) {
      const u = s.units[l[i]];
      if (HIDE.no(s, u)) continue;
      const by = o.may ? chooser(r, o.who) : null;
      if (!by || !human(by.side)) { HIDE.now(r.g, u); continue; }
      r.g.ask(by.side, 'pick', u.id, `${name(r)}: Hide?`, [{ id: 'yes', label: 'Hide' }, { id: 'no', label: 'Do not' }], { ent: entOf(r), ctx: { u: u.id } });
      return i + 1;
    }
  },
  note(r, o) { r.g.emit('note', { k: 'text', u: r.c.self, text: o.text, ent: entOf(r) }); },
  custom(r, o) {
    if (r.st === 0) { r.g.push(`x:${o.fn}`, { a: o.a ?? {}, c: r.c, path: r.path }); return 1; }
    const k = take(r.f);
    if (k && typeof k === 'object' && !Array.isArray(k) && k.names) for (const n in k.names) setName(r.c, n, k.names[n]);
  },
};

/** What rules of the healer add for one of those who are healed: dice once for the whole roll (2950, 7025). */
function healPlus(r: Run, u: Uid, src: Src | null, used: Applied[]): number {
  const s = r.g.s, by = r.c.own, ent = entOf(r);
  if (by < 0 || !asks(s, 'heal') || canHeal(s, s.units[u], by)) return 0;
  const p = spellOf(ent);
  let n = 0;
  for (const m of mods(s, 'heal', by, { src, tgt: u, e: { ent, what: whatOf(ent, src), trad: src?.trad ?? p?.trad ?? '', tier: src?.tier ?? p?.tier ?? 0 } })) {
    n += m.m.dice ? (r.x[`+${m.m.path}`] ??= rollNumber(r.g, String(m.m.raw), m.en.r.name, m.c, { u: by, ent: m.en.r.ent })) : amount(m);
    used.push(m);
  }
  return n;
}
/** AP that have to be spent by some moment, or on some kinds of action (4276, 4539). */
function putBy(r: Run, u: Unit, n: number, o: Extract<Op, { op: 'ap' | 'nrg' | 'luck' }>): number {
  if (o.until !== undefined && n > 0) u.purse = [...(u.purse ?? []), { n, ...(o.for ? { for: o.for } : {}), until: until(r.g.s, o.until, u.id, r.c.own, r.c.src) }];
  return n;
}
function pools(r: Run, o: { to: string; n: string | number; if?: string; bonus?: boolean }, f: (g: G, u: Unit, n: number, why: string, bonus: number) => number): void {
  let sum = 0;
  const src = r.g.srcOpt(r.c.src);
  const l = targets(r, o, o.to, o.if), fx = o.bonus ?? SPELL.test(entOf(r)) ? fxOf(r) || src?.id || r.g.id() : 0;
  for (const u of l) sum += f(r.g, r.g.s.units[u], amountOf(r, o.n, u, 'n'), name(r), fx);
  setName(r.c, 'got', sum);
  for (const u of l) clampPools(r.g, r.g.s.units[u]);
}
function forcedOp(r: Run, o: Extract<Op, { op: 'push' | 'pull' | 'slide' }>): number | void {
  const l = (r.x.l ??= targets(r, o, o.to, o.if)) as Uid[], u = l[r.st];
  if (r.st > 0) { const k = take(r.f); if (k) { setName(r.c, 'moved', k.moved); setName(r.c, 'collided', k.collision ? 1 : 0); } }
  if (u === undefined) return;
  if (r.st === 0) r.x.plus = bonusOnce(r, 'critMove') ? 2 : 0;
  const d = num(o.d, ex(r, u)) + (r.st === 0 ? r.x.plus : 0), by = dealer(r.c), dir = o.dir, to = o.op === 'slide' ? o.toward : undefined;
  // 10.1 rolls 1 for North to 8 for Northwest. A fall straight down had no direction (11981).
  const way = dir === undefined || dir === 'choose' ? -1 : dir === 'random' ? 8 : dir === 'last' ? (r.g.s.units[u].x?.force as { dir: number } | undefined)?.dir ?? 8 : num(dir, ex(r, u)) - 1;
  const free = dir !== undefined || (o.op === 'slide' && o.from === undefined && to === undefined);
  const at = free ? -1 : resolveSpot(r.g, r.c, to ?? o.from ?? (r.c.own >= 0 && r.c.own !== u ? 'own' : 'self'), u), from = free ? {} : { from: at < 0 && o.from === undefined && to === undefined ? by : at, ...(to === undefined ? {} : { near: 1, ...(o.op === 'slide' && o.clear ? { short: 1 } : {}) }) };
  if (d > 0) r.g.push('forced', { u, k: o.op, d, ...from, by, sid: r.c.src, ent: entOf(r), ...(dir === undefined || dir === 'choose' ? {} : way >= 0 && way < 8 ? { dir: way } : { rnd: 1 }), ...(o.upTo ? { upTo: 1 } : {}), ...(o.collide ? { collide: `${r.path}.collide`, c: { ...r.c, tgt: u } } : {}) });
  return r.st + 1;
}
/** Its user fell in their own activation while this was under way: no more attacks and no more movement, on their feet again or not (5.8 step 1). */
export const halted = (r: Run, u: Uid): boolean => felled(r.g.s.units[u]) && !r.c.rx && r.g.srcOpt(r.c.src)?.by === u;
function walkOp(r: Run, o: Extract<Op, { op: 'shift' | 'move' }>): number | void {
  const l = (r.x.l ??= targets(r, o, o.who, o.if)) as Uid[], u = l[r.st];
  if (r.st > 0) { const k = take(r.f); setName(r.c, 'walked', k?.moved ?? 0); setName(r.c, 'passed', k?.passed ?? []); }
  if (u === undefined) return;
  const d = num(o.d, ex(r, u)) + (r.st === 0 && bonusOnce(r, 'critMove') ? 2 : 0);
  const one = (w: string): number => resolveSpot(r.g, r.c, w, u), way = o.dir === undefined || o.dir === 'random' ? -1 : num(o.dir, ex(r, u)) - 1;
  if (d <= 0 || halted(r, u)) return r.st + 1;
  const to = o.toward ? one(o.toward) : undefined, off = o.away ? one(o.away) : undefined;
  // With `steps` and nobody to measure from, no step is a legal one.
  if (!o.steps || (to ?? off ?? -1) >= 0) r.g.push('walk', { u, mode: o.op === 'shift' ? 'shift' : 'walk', d: d * 2, ...(o.op === 'move' ? { move: 1 } : {}), ...(o.noReflex ? { noReflex: 1 } : {}), by: dealer(r.c), ...(o.must ? { must: 1 } : {}), ...(o.straight ? { straight: 1 } : {}), ...(o.through ? { through: 1 } : {}), ...(o.clear ? { clear: 1 } : {}), ...(o.dir === 'random' ? { rnd: 1 } : way >= 0 && way < 8 ? { dir: way } : {}), ...(to !== undefined ? { toward: to } : {}), ...(off !== undefined ? { away: off } : {}), ...(o.steps ? { steps: true } : {}), ...(o.steer && dealer(r.c) >= 0 ? { ask: dealer(r.c) } : {}), title: `${name(r)}: ${o.op === 'shift' ? 'Shift' : 'move'} up to ${d}"`, ent: entOf(r) });
  return r.st + 1;
}
/** Places next to somebody, or by the squares of a zone that its user is not beside ('there'). */
function beside(r: Run, u: Unit, [who, d]: [string, string | number]): (q: Sq) => boolean {
  const s = r.g.s, there = who === 'there' ? ((r.c.names?.there as Sq[] | undefined) ?? []) : null, x = there ? undefined : aim(r, who, u.id), n = d === 'adj' ? 0 : near2(num(d, ex(r, u.id)));
  // Adjacent is beside it, and not in it.
  const own = there ?? (x ? cellsOf(s.map.w, x.sq, x.sz) : []), clear = (q: Sq): boolean => !cellsOf(s.map.w, q, u.sz).some((c) => own.includes(c));
  return (q) => { const b = bodyOf(s, placeAt(q, u.sz)); return there ? (n ? there.some((c) => dist(s, b, bodyOf(s, placeAt(c))) <= n) : clear(q) && squaresBeside(s, b, there).length > 0) : !!x && clear(q) && adj(s, b, x); };
}
/** 8.2: +1 to one printed AV, mitigation, Check, or Speed bonus, for every combatant that receives it (Q19). Stored on the instance as '+key'. */
export const PLUS = ['av', 'ad', 'reduce', 'check', 'dodge', 'cast', 'speed'] as const;
function critPlus(r: Run, rule: ReturnType<typeof C.rules.get>): Record<string, number> | undefined {
  if (!r.c.names?.critPlus || !rule || (r.c.names.critOn !== undefined && r.c.names.critOn !== rule.path)) return undefined;
  const k = PLUS.find((q) => rule.mods[q]?.some((m) => m.dice || (m.v !== null && typeof m.raw !== 'string' ? Number(m.raw) > 0 : true))) ?? rule.aura.flatMap((a) => PLUS.filter((q) => a.rule.mods[q]))[0];
  if (!k) return undefined;
  r.c.names.critOn = rule.path;
  return { [`+${k}`]: 1 };
}
/** A square that a choice or a name holds. */
/** Random Determination among combatants, without returning one that is drawn. */
function drawn(r: Run, l: Uid[], n: number, why: string): Uid[] { const pool = [...l], out: Uid[] = []; while (out.length < n) out.push(pool.splice(r.g.rd(pool.length, why, pool.map((x) => r.g.s.units[x].name)), 1)[0]); return out; }
function squareOf(r: Run, k: string): Sq {
  // A handler of its own may have saved a bare square.
  const v = k.startsWith('$') ? r.c.names?.[k.slice(1)] : undefined, x = typeof v === 'number' && v >= 0 ? placeAt(sqOf(v)) : resolveSpot(r.g, r.c, k);
  return x < 0 ? -1 : bodyOf(r.g.s, x).sq;
}
export const sqName = (w: number, q: Sq): string => { const x = q % w; return `${x >= 26 ? 'A' : ''}${String.fromCharCode(65 + (x % 26))}${((q / w) | 0) + 1}`; };

export { bonusOnce, chooser, critPlus, entOf, ex, name, sub, targets, untilOf, values };

const HOSTILE = new Set<Op['op']>(['cond', 'lose', 'wound', 'push', 'pull', 'slide', 'check', 'grant', 'ap', 'nrg', 'remove', 'endAct', 'teleport', 'zone', 'if', 'each']);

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
        if (HOSTILE.has(o.op) || (o.op === 'thp' && o.set)) { const src = g.srcOpt(v.c.src), d = src?.rx.find((x) => x.k === 'dodge' && x.st === 0 && s.units[x.for]?.at === 'in'); if (src && d && src.by === v.c.own) { d.st = 1; g.push('dodgeNow', { sid: src.id, u: d.for }); return; } }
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

export interface Scan { /** A zone or a rule of it keeps the die of a Critical Cast. */ keeps?: boolean; /** It deals fixed damage (`fixed`), and damage that is a damage roll. */ fixed?: boolean; rolls?: boolean; /** It makes several separate effects (4487). */ apart?: boolean; damaging: boolean; types: DmgType[]; /** Every type in listed order, with the expressions that choose one. */ typed: string[]; harmful: boolean; heals: boolean; /** It ends conditions. */ cures: boolean; buffs: boolean; moves: boolean; summons: boolean; checks: boolean; extends: boolean; plus: boolean; allChecked: boolean; /** It rolls damage dice. */ dice: boolean; /** Harm in it says that it cannot be Dodged. */ noDodge: boolean; /** Its user makes a Check. */ own: boolean; /** Others make one, and not only against the ground: Monsters fail it (527, 529). */ asks: boolean; /** It makes an attack or a Monster's strike. */ blows?: boolean; /** It makes an attack, which is a source of its own. */ hits: boolean; /** Its user makes an attack that is not free, whatever they choose: the AP that it costs are spent on that attack (7286). */ strikes: boolean; /** It does something to the combatant that the event is about. */ it: boolean; /** It does something to anyone else than its holder. */ wide: boolean; /** To whom it does something, in the words of its ops. `?`: nobody can tell. */ whom: string[] }
/** Choices, which are their maker's alone, and what changes nobody. */
const QUIET = new Set<string>(['choose', 'may', 'pickUnits', 'pickSquare', 'pickArea', 'wake', 'coins', 'treasure', 'note', 'tally', 'claim', 'party', 'ring', 'cv', 'cast', 'dispel']);
/** What does nothing by itself, or only to its own Source. */
const NEUTRAL = new Set<string>(['choose', 'table', 'repeat', 'pickUnits', 'pickSquare', 'note', 'set', 'if']);
/** What changes the board for everyone, or what nobody can tell from outside. */
const WIDE = new Set<string>(['zone', 'area', 'terrain', 'weather', 'summon', 'strike', 'ability', 'custom', 'object', 'escort', 'arrive', 'still', 'control', 'spring']);
const scans = new WeakMap<Op[], Scan>();
const less = (o: Op): boolean => (o.op === 'ap' || o.op === 'nrg') && (typeof o.n === 'number' ? o.n < 0 : /^\s*-/.test(o.n));
/** A rule that only holds back whoever gets it, or only waits to hurt them: to grant it is harm. */
function holdsBack(r: CRule): boolean {
  const ms = Object.values(r.mods).flat();
  if (r.acts.length || r.reacts.length || r.aura.length || !ms.every(burden)) return false;
  return ms.length > 0 || (r.on.length > 0 && r.on.every((t) => (C.progs.get(t.prog) ?? []).some((o) => (('to' in o && o.to === 'self') || ('who' in o && o.who === 'self')) && (less(o) || o.op === 'lose' || o.op === 'damage' || o.op === 'endAct' || (o.op === 'cond' && NEGATIVE.has(o.c as CondName))))));
}
/** Reads a program without running it: damage types, harm, and what a Critical Cast could improve. */
export function scan(path: string): Scan {
  const ops = C.progs.get(path) ?? [];
  const hit = scans.get(ops);
  if (hit) return hit;
  const r: Scan = { damaging: false, types: [], typed: [], harmful: false, heals: false, buffs: false, cures: false, moves: false, summons: false, checks: false, extends: false, plus: false, allChecked: false, dice: false, noDodge: false, own: false, asks: false, hits: false, strikes: false, it: false, wide: false, whom: [] };
  scans.set(ops, r);
  let outside = false;
  const walk = (p: string, foe: boolean, checked: boolean): void => {
    (C.progs.get(p) ?? []).forEach((o, i) => {
      const q = `${p}.${i}`, x = o as any, hurts = x.to !== 'self' && x.to !== 'own' && x.who !== 'self';
      if (!NEUTRAL.has(o.op)) for (const w of WIDE.has(o.op) || QUIET.has(o.op) || (x.to ?? x.who) === undefined ? ['?'] : [x.to, x.who]) if (w !== undefined && !r.whom.includes(String(w))) r.whom.push(String(w));
      if (WIDE.has(o.op)) r.wide = true; else if (!QUIET.has(o.op)) for (const k of [x.to, x.who, x.at, x.of]) if (k === 'it') r.it = true; else if (k !== undefined && k !== 'self') r.wide = true;
      switch (o.op) {
        case 'damage': r.damaging = true; if (o.fixed) r.fixed = true; else r.rolls = true; if ([o.roll, ...(o.also ?? []).map((a) => a.roll)].some((n) => dice(n).dice.length)) r.dice = true; if (hurts && o.noDodge) r.noDodge = true; r.typed.push(o.type, ...(o.also ?? []).map((a) => a.type)); if (DMG.has(o.type) && !r.types.includes(o.type as DmgType)) r.types.push(o.type as DmgType); for (const a of o.also ?? []) if (!r.types.includes(a.type)) r.types.push(a.type); if (hurts) { r.harmful = true; if (!checked && !o.half) outside = true; } break;
        case 'extra': if (o.roll === 'baseDie' || dice(o.roll).dice.length) r.dice = true; break;
        case 'lose': if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'cond': if (hurts && (NEGATIVE.has(o.c as CondName) || !CONDS.has(o.c))) { r.harmful = true; if (!checked) outside = true; } if (o.until === 'roundEnd') r.extends = true; if (!NEGATIVE.has(o.c as CondName)) r.buffs = true; break;
        case 'push': case 'pull': case 'slide': r.moves = true; if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'shift': case 'move': case 'teleport': r.moves = true; break;
        case 'heal': r.heals = true; break;
        case 'uncond': r.cures = true; break;
        case 'wound': if (hurts && !(typeof o.n === 'number' ? o.n < 0 : /^\s*-/.test(o.n ?? ''))) { r.harmful = true; if (!checked) outside = true; } break;
        // Less AP or NRG, a lost activation, and removal from the board are harm like any other (5.5.2).
        case 'ap': case 'nrg': if (hurts && less(o)) { r.harmful = true; if (!checked) outside = true; } break;
        case 'endAct': case 'remove': case 'shake': if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'raise': case 'back': case 'form': r.buffs = true; break;
        case 'thp': if (!o.set) r.buffs = true; else if (hurts) { r.harmful = true; if (!checked) outside = true; } break;
        case 'summon': r.summons = true; break;
        case 'check': r.checks = true; if (o.who === 'self' || o.who === 'own') r.own = true; else if (!o.terrain) r.asks = true; break;
        case 'strike': r.blows = true; break;
        case 'attack': r.hits = r.blows = true; if (o.who === 'self' && !o.free && !p.includes('.opts.')) r.strikes = true; break;
        // A second part, once this Source has resolved, is a Source of its own.
        case 'later': r.wide = true; return;
        case 'secret': return;
        case 'terrain': r.buffs = true; if (o.until === 'roundEnd') r.extends = true; break;
        case 'weather': if (!o.rule) break;
        // falls through
        case 'grant': case 'zone': { if (o.op !== 'weather' && o.crit) r.keeps = true; const rule = C.rules.get(typeof o.rule === 'string' ? o.rule : `${q}.rule`); r.buffs = true; if (o.until === undefined || o.until === 'roundEnd') r.extends = true; if (rule && (PLUS.some((k) => rule.mods[k]) || rule.aura.some((a) => PLUS.some((k) => a.rule.mods[k])))) r.plus = true; if (o.op === 'grant' && hurts && rule && holdsBack(rule)) { r.harmful = true; if (!checked) outside = true; } break; }
      }
      for (const k of ['pass', 'fail', 'crit', 'fumble', 'then', 'else', 'do', 'collide']) if (Array.isArray(x[k])) walk(`${q}.${k}`, foe, checked || (o.op === 'check' && o.who !== 'self'));
      if (o.op === 'choose') o.opts.forEach((_, j) => walk(`${q}.opts.${j}`, foe, checked));
      if (o.op === 'table') o.rows.forEach((_, j) => walk(`${q}.rows.${j}`, foe, checked));
    });
  };
  walk(path, true, false);
  r.apart = ops.some((o) => o.op === 'each' && o.own);
  r.allChecked = r.harmful && r.checks && !outside;
  return r;
}
/** Is this act harmful: by its own word, or because it harms somebody or attacks? */
export const harms = (a: CAct | undefined): boolean => !!a && (a.spec.harmful ?? (scan(a.prog).harmful || !!scan(a.prog).blows));
SCAN.of = scan;
export { ability, attach, AUTO_PATH, lookCtx, on };
