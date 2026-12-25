// Facts that rules ask about gear, Powers, marks, and earlier events, for the expression language. Geometry is in space.ts, and objects are in object.ts.
import { C } from './content.ts';
import { D } from './data.ts';
import { VOC, WORDS, type ECtx } from './expr.ts';
import { carried } from './flow.ts';
import { sqOf } from './place.ts';
import { amount, entries, mods, OWN_ATTACK } from './query.ts';
import { CAUSES, causesOf } from './facts.ts';
import { cells, distTo, on } from './space.ts';
import { marked } from './target.ts';
import type { ItemInst, SrcKind, State, Uid, Unit } from './types.ts';

const TYPES = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];
const TRAITS = ['agile', 'cleave', 'deadly', 'elven', 'entangle', 'fatal', 'finesse', 'graze', 'heavy', 'light', 'parrying', 'ranged', 'reach', 'reload', 'sweep', 'thrown', 'trip', 'versatile'];
const WEAPON = new Set(['melee', ...TYPES, ...TRAITS]);
/** What a weapon may be asked for: 'melee', a trait, a damage type that it deals or can choose, or its id. */
const weaponWord = { has: (x: string): boolean => WEAPON.has(x) || x.startsWith('wpn.') } as ReadonlySet<string>;
function weaponIs(it: ItemInst | undefined, k: string): boolean {
  const w = it && it.q > 0 ? D.weapon(it) : null;
  if (!w) return false;
  if (k.startsWith('wpn.')) return w.id === k;
  return k === 'melee' ? !w.traits.includes('ranged') : w.traits.includes(k) || (w.choice ? w.choice.includes(k as never) : (w.dice[0]?.type ?? w.flat[0]?.type) === k);
}

/** The kind of thing a Source comes from, by its entry: a zone of a Power is still a Power, and poison on a blade is no attack (4253, 4268). */
const ORIGIN: Record<string, string> = { pow: 'power', scr: 'scroll', itm: 'special', pot: 'potion', psn: 'poison', gear: 'gear', trinket: 'trinket', wea: 'weather' };
const KIND: Partial<Record<SrcKind, string>> = { attack: 'attack', power: 'power', scroll: 'scroll' };
const FROM = new Set(['attack', ...Object.values(ORIGIN), 'ability']);
const originOf = (c: ECtx): string => { const x = c.src!; return KIND[x.k] ?? ORIGIN[x.ent.slice(0, x.ent.indexOf('.'))] ?? 'ability'; };

/** Could the Source do this to anybody, in the form that was chosen? Of an attack: its traits, and what its user's rules do with attacks like it. */
function causes(c: ECtx, k: string): boolean {
  const x = c.src!, P = C.powers.get(x.ent), has = (p: string | null | undefined): boolean => { const l = p ? C.progs.get(p) : undefined; return !!l && causesOf(C, l).has(k); };
  if (x.k !== 'attack') return [P?.prog, P?.emp[Number(x.v?.emp ?? 0) - 1]?.prog, x.v?.prog as string | undefined].some(has);
  const tr = (x.v?.traits as string[] | undefined) ?? [];
  if (tr.includes('entangle') && (k === 'immobilized' || k === 'condition')) return true;
  if (tr.includes('heavy') && (k === 'prone' || k === 'condition' || k === 'force')) return true;
  return x.by >= 0 && entries(c.s, x.by).some((en) => (en.wi < 0 && !en.nat ? true : en.nat ? en.nat === x.nat : en.wi === x.weapon) && en.r.on.some((t) => t.who === 'self' && OWN_ATTACK.has(t.at) && has(t.prog)));
}
const TRAD = new Set(['any', 'arcane', 'divine', 'druidic', 'sorcery', 'psychic']);
const SPENT = new Set(['move', 'shift', 'attack', 'push', 'trip', 'power', 'scroll', 'item', 'ability', 'interact', 'stand', 'hide', 'spot', 'reload', 'wait', 'douse', 'react', 'other']);
const unit = (s: State, u: Uid): Unit | null => (u >= 0 ? s.units[u] ?? null : null);
/** What gives its bearer light, if it is something carried and not a Power: 'gear.torch'. */
const litBy = (s: State, u: Unit): string => { for (const m of mods(s, 'light', u.id)) { const e = m.en.r.ent; if (amount(m) > 0 && /^(gear|trinket|itm)\./.test(e)) return e; } return ''; };

Object.assign(VOC.fn, {
  /** How many of an item somebody carries, worn and held included. */
  item: { args: 2, run: (c: ECtx, u: Uid, e: string) => { const x = unit(c.s, u); return x ? carried(x, e) : 0; } },
  /** The id of the lit Torch or Lantern that somebody carries, or ''. */
  lit: { args: 1, run: (c: ECtx, u: Uid) => { const x = unit(c.s, u); return x ? litBy(c.s, x) : ''; } },
  /** `wpn(n('item'), 'melee')`: an item of the user, for the filter of a TargetSpec. */
  wpn: { args: 2, run: (c: ECtx, i: number, k: string) => weaponIs(unit(c.s, c.self)?.items[i], k) },
  /** Is there such a weapon in their hands? */
  holds: { args: 2, run: (c: ECtx, u: Uid, k: string) => { const x = unit(c.s, u); return !!x && x.weapons.some((w) => weaponIs(x.items[w.i], k)); } },
  /** How many Powers of a tradition somebody knows, of one Tier if it is given. Monsters know none. */
  knows: { args: [2, 3], run: (c: ECtx, u: Uid, k: string, tier?: number) => { const x = unit(c.s, u); return !x?.powers.length ? 0 : x.powers.filter((p) => { const y = D.power(p); return (k === 'any' || y.trad === k) && (tier === undefined || y.tier === tier); }).length; } },
  /** Did they stand on this square during this round? */
  been: { args: 2, run: (c: ECtx, u: Uid, q: number) => { const x = unit(c.s, u); return !!x && q >= 0 && ((x.x?.been as number[] | undefined) ?? []).includes(sqOf(q)); } },
  /** Do they stand on a mark of the map, or on one of its zones? */
  inMark: { args: 2, run: (c: ECtx, u: Uid, k: string) => { const x = unit(c.s, u); if (!x || !on(x)) return false; const l = marked(c.s, k); return cells(c.s, x).some((q) => l.includes(q)); } },
  nearMark: { args: 3, run: (c: ECtx, u: Uid, k: string, r: number) => { const x = unit(c.s, u); return !!x && on(x) && marked(c.s, k).some((q) => distTo(c.s, x, q) <= r * 2); } },
} satisfies typeof VOC.fn);
Object.assign(VOC.member, {
  /** Who controls it: the caster of a Summon, or the Hero of a companion. */
  maker: (c: ECtx, u: Uid) => { const x = c.s.units[u]; return x.kind === 'summon' || x.kind === 'companion' ? Number(x.x?.own ?? -1) : -1; },
  /** AP that they spent during this activation, and on one kind of action. */
  spent: (c: ECtx, u: Uid) => c.s.units[u].spentAp,
  spentOn: (c: ECtx, u: Uid, k: string) => c.s.units[u].used[`act:ap:${k}`] ?? 0,
} satisfies typeof VOC.member);
Object.assign(VOC.atk, {
  tg: (c: ECtx) => c.src!.tg, aff: (c: ECtx) => c.src!.aff, exploded: (c: ECtx) => Number(c.src!.v?.exploded ?? 0),
  of: ((c: ECtx, k: string) => originOf(c) === k) as never, causes: ((c: ECtx, k: string) => causes(c, k)) as never,
} satisfies typeof VOC.atk);
/** Ids of gear and other items of the rulebook. */
const thing = { has: (x: string): boolean => !C.names.size || C.names.has(x) } as ReadonlySet<string>;
WORDS.item = [undefined, thing]; WORDS.wpn = [undefined, weaponWord]; WORDS.holds = [undefined, weaponWord]; WORDS.knows = [undefined, TRAD]; WORDS['.spentOn'] = [SPENT]; WORDS['atk.of'] = [FROM]; WORDS['atk.causes'] = [CAUSES]; WORDS.damagedBy = [undefined, undefined, new Set(['round', 'act'])];
