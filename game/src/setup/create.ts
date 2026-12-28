// Making a Hero (6.2 to 6.13). The steps are questions with options, so that a screen, a die, or the automatic builder can answer them:
// what may be chosen now, why something may not, chosen and random creation with its bonuses (6.5), and a check of a finished Hero that names
// every broken rule. `pick(n)` gives a whole number from 0 to n - 1, and is the only source of chance.
import { adapt } from '../data/adapter.ts';
import type { Db, Lean } from '../data/load.ts';
import type { ClassGen, ItemRef, PowerGen, TalentGen } from '../data/gen.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { EngineDb } from '../engine/data.ts';
import type { Ability, ItemInst, Slot, Tradition } from '../engine/types.ts';
import { ABILITIES, record, scores, tier0, type Choices } from './heroes.ts';

/** The only source of chance: a whole number from 0 to n - 1. */
export type Chance = (n: number) => number;
/** One thing that may be chosen. `no` says in a sentence why it may not be chosen now. */
export interface Option { id: string; name: string; no?: string }
/** One question. It is answered once `min` options are picked (`need` when there is no `min`). */
export interface Ask {
  id: string;
  /** Step of 6.2 (2032), or step of 6.16 for a Level gain (3285). */
  step: number;
  title: string;
  /** Entry with the rule, and its line. */
  ent: string;
  line: number;
  need: number;
  min?: number;
  picked: string[];
  options: Option[];
  /** What has to be answered before this can be. */
  wait?: string;
  /** It can be rolled instead: the die, or the dice that the player may choose from. */
  dice?: number[];
}
/** A Hero in the making: the answers by question, and the dice as rolled. Plain data. */
export interface Draft { id: string; name: string; a: Record<string, string[]>; dice: Record<string, number[]> }
/** What the format allows. */
export interface Format {
  /** Matched play ignores every random-creation bonus (2142). */
  matched?: boolean;
  /** The party has a Hero with a rare ancestry already, and one is the limit (2211). */
  rare?: boolean;
}
/** A finished Hero with all that comes along: coins for the Treasury or the pool (2042), and starting items that this Hero cannot equip (2063). */
export interface Built { hero: HeroRecord; coins: number; storage: ItemInst[]; draft: Draft; /** The answers for each Level gained, Level 2 first. */ gains: Record<string, string[]>[] }
/** A broken rule. */
export interface Fault { code: string; text: string; line: number }

/** The mark of a Ratkin whose ancestry was rolled (2165). Marks are rule paths: the engine gives them to the Hero. */
export const RATKIN_MARK = 'rule.6-6.rare-ancestry-table';

/* ----------------------------------------------------------------- equipment */

const ENGINE = new WeakMap<Db, EngineDb>();
/** Weapon, armour, and shield profiles with their qualities worked in, as the engine has them. */
export function gear(db: Db): EngineDb {
  let d = ENGINE.get(db);
  if (!d) { const x = adapt(db.raw as unknown as Parameters<typeof adapt>[0]).db; ENGINE.set(db, d = { ...x, weapon: quick(x.weapon), armour: quick(x.armour), shield: quick(x.shield) }); }
  return d;
}
/** The builder compares thousands of ways to equip a Hero: this finds a profile again without putting a key together. */
function quick<T>(f: (it: ItemInst) => T): (it: ItemInst) => T {
  const seen = new Map<string, { q: string | undefined; plus: number; v: T }[]>();
  return (it) => {
    if (it.qual && it.qual.length > 1) return f(it);
    const q = it.qual?.[0], plus = it.plus ?? 0;
    let l = seen.get(it.e);
    if (!l) seen.set(it.e, l = []);
    for (const x of l) if (x.q === q && x.plus === plus) return x.v;
    const v = f(it);
    l.push({ q, plus, v });
    return v;
  };
}

const at = (a: Ability): number => ABILITIES.indexOf(a);
export const isRare = (db: Db, anc: string): boolean => !!db.ancestries.find(anc)?.rare;
export const isSmall = (db: Db, anc: string): boolean => db.ancestries.find(anc)?.sz === 0;
/** The class with its article: 'an Assassin'. */
export const aClass = (k: { name: string }): string => `${/^[AEIOU]/.test(k.name) ? 'an' : 'a'} ${k.name}`;
const upper = (x: string): string => x[0].toUpperCase() + x.slice(1);
/** A title as a sentence of its own. A question keeps its question mark and gets no full stop after it. */
export const sentence = (x: string): string => (/[.?!]$/.test(x) ? x : `${x}.`);
export const and = (l: readonly string[]): string => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l[l.length - 1]}`);
const TABLES = ['weapons', 'armours', 'shields', 'gear', 'potions', 'poisons', 'scrolls', 'specialItems', 'trinkets', 'profileItems'] as const;
const baseOf = (db: Db, e: string): { name: string; cost?: number | null } | undefined => { for (const t of TABLES) { const x = (db[t] as { find(id: string): { name: string; cost?: number | null } | undefined }).find(e); if (x) return x; } return undefined; };
/** Is there such an item? */
export const isItem = (db: Db, e: string): boolean => !!baseOf(db, e);
/** 'Masterwork Dagger'. */
export function itemName(db: Db, it: Pick<ItemInst, 'e' | 'qual' | 'name'>): string { return it.name ?? [...(it.qual ?? []).map((q) => db.qualities.find(q)?.name ?? q), baseOf(db, it.e)?.name ?? it.e].join(' '); }
/** What has to be known of somebody who wants to equip something. Without a class, a Level, or items, only the scores of the record count. */
type Holder = Pick<HeroRecord, 'anc' | 'ab'> & Partial<Pick<HeroRecord, 'cls' | 'lvl' | 'items'>>;
type Scores = [number, number, number, number];
const HYBRID = 'cls.hybrid.1-primary-casting-score';
/** The Automatic Special Abilities that a Hero has at their Level (2722). */
const automatic = (db: Db, cls: string, lvl: number): string[] => db.classes.get(cls).abilities.filter((x) => (db.classAbilities.find(x)?.level ?? 1) <= lvl);
const needs = (db: Db, it: ItemInst): [Ability, number][] => Object.entries(gear(db).asks(it).req) as [Ability, number][];
/** Items in their place that change a number for good. One that its bearer may not equip gives nothing (3386). */
const working = (db: Db, h: Holder, but: readonly string[] = []): string[] => (h.items ?? []).filter((x) => x.slot && x.slot !== 'consumable' && x.q > 0 && BONUS[x.e] && !but.includes(x.e) && !equipNo(db, h, x, but)).map((x) => x.e);
/** Of several items that change one number, the highest bonus and the worst penalty count, and nothing else (3432). */
const ofItems = (l: readonly number[]): number => Math.max(0, ...l) + Math.min(0, ...l);
/** The scores that count now: those of the record, the +1 of a Hybrid from Level 7 (2736), and what equipped items change (2053). Items named in `but` are left out. */
export function scoresNow(db: Db, h: Holder, but: readonly string[] = []): Scores {
  const out = [...h.ab] as Scores, cast = h.cls ? db.classes.find(h.cls)?.cast : null;
  if (cast && automatic(db, h.cls!, h.lvl ?? 1).includes(HYBRID)) out[at(cast)]++;
  if (h.items?.some((x) => x.slot && BONUS[x.e]?.(1).ab)) { const l = working(db, h, but).map((e) => BONUS[e](1).ab ?? {}); ABILITIES.forEach((a, i) => { out[i] += ofItems(l.map((x) => x[a] ?? 0)); }); }
  return out;
}
/** Why this Hero may not equip this item (2061, 3386), or null. Requirements are read against the scores that count now. What the item itself does to a score is left out: its bonus never helps (3386), and its Carrying Cost never forbids it. */
export function equipNo(db: Db, h: Holder, it: ItemInst, but: readonly string[] = []): string | null {
  const w = gear(db).weapon(it), name = itemName(db, it), req = needs(db, it), ab = req.length ? scoresNow(db, h, [...but, it.e]) : h.ab;
  for (const [a, n] of req) if (ab[at(a)] < n) return `The ${name} needs ${a} ${n}, and this Hero has ${a} ${ab[at(a)]}.`;
  if (isSmall(db, h.anc) && w?.traits.includes('heavy')) return `The ${name} is Heavy, and a Small Hero cannot equip it.`;
  return null;
}
const MUNDANE = /^(wpn|arm|shd)\./;
/** Weapons, armour, and shields: the items that a chosen package must be legal for (2063). */
const isKit = (db: Db, it: ItemInst): boolean => MUNDANE.test(it.e) || !!(gear(db).weapon(it) ?? gear(db).armour(it) ?? gear(db).shield(it));
const castStop: Record<Tradition, readonly ('chest' | 'weapon' | 'shield')[]> = { arcane: ['chest', 'weapon', 'shield'], druidic: ['chest', 'weapon', 'shield'], sorcery: ['chest'], divine: [], psychic: [] };
/** Does this item, while equipped, keep its bearer from casting Powers of the tradition (5269)? */
export function stopsCasting(db: Db, trad: Tradition | undefined, it: ItemInst): boolean {
  if (!trad) return false;
  const g = gear(db), w = g.weapon(it), a = g.armour(it), s = g.shield(it), l = castStop[trad];
  return (!!a?.castMetal && l.includes('chest')) || (!!w?.metal && !w.traits.includes('elven') && l.includes('weapon')) || (!!s?.metal && l.includes('shield'));
}
/** Why this item cannot have this Item Quality (7.11), or null. The item itself is asked, without the qualities that it has: a quality of metal makes it metal (3395), but never fit for one that is "Metal only". */
export function qualityNo(db: Db, it: Pick<ItemInst, 'e' | 'qual' | 'name'>, q: string): { line: number; text: string } | null {
  const g = gear(db), x = db.qualities.find(q), bare: ItemInst = { e: it.e, q: 1 }, w = g.weapon(bare), sh = g.shield(bare), p = g.armour(bare) ?? sh ?? w, name = itemName(db, it);
  if (it.e === 'wpn.unarmed-combat') return { line: 3740, text: 'Unarmed Combat cannot have an Item Quality.' };
  if (it.e === 'gear.hammer' || it.e === 'wpn.hammer') return { line: 4721, text: 'The Hammer is gear, not a weapon, and cannot have an Item Quality.' };
  // A shield that is a weapon too takes the qualities of shields (3837, 4131).
  if (!x || !p || (x.of === 'weapon') !== (!!w && !sh)) return { line: 3738, text: `The ${name} cannot have that Item Quality.` };
  if (sh && x.plus) return { line: 3765, text: `A shield cannot be Enchanted, and the ${name} is.` };
  // Owner, on 3775: the quality adds to AD rolls, and armour with a flat AV rolls none.
  if (x.plus && g.armour(bare) && !g.armour(bare)!.ad) return { line: 3775, text: `Enchanted armour must have an AD die, and the ${name} has none.` };
  return x.metalOnly && !p.metal ? { line: x.lines[0], text: `Only metal can have the ${x.name} quality, and the ${name} is not metal.` } : null;
}
const WEAR: Record<string, Slot> = { chest: 'chest', head: 'head', cloak: 'cloak', gloves: 'gloves', boots: 'boots', belt: 'belt', neck: 'neck' };
/** Named permanent items count toward the limit of 5, and consumable ones do not (3389). */
const isPermanent = (db: Db, e: string): boolean => e.startsWith('itm.') && !db.specialItems.find(e)?.consumable;
export const PERMANENT_MAX = 5;
/** Items by index in the Hands. One index in both hands means two of a stack. */
export interface Hands { main?: number; off?: number; both?: number }
const HANDS = ['both', 'main', 'off'] as const;
/** The same Hero with these items in the hands, and with everything else worn as before. It matters only when an item changes a score. */
const holding = <T extends Holder & Pick<HeroRecord, 'items'>>(h: T, x: Hands): T => (h.items.some((it) => BONUS[it.e]?.(1).ab) ? { ...h, items: h.items.map(({ slot, ...it }, i) => { const s = HANDS.find((k) => x[k] === i) ?? (slot && !(HANDS as readonly string[]).includes(slot) ? slot : undefined); return s ? { ...it, slot: s } : it; }) } : h);
/** Why these items cannot be held together (3396), or null. */
export function handsNo(db: Db, was: Holder & Pick<HeroRecord, 'items'>, x: Hands): string | null {
  const g = gear(db), h = holding(was, x), l = HANDS.filter((k) => x[k] !== undefined);
  if (x.both !== undefined && l.length > 1) return 'Two hands are all that a Hero has.';
  if (x.main !== undefined && x.main === x.off && !((h.items[x.main]?.q ?? 0) > 1)) return 'One item cannot be in both hands.';
  let shields = 0;
  for (const k of l) {
    const it = h.items[x[k]!], w = it && g.weapon(it), no = it && equipNo(db, h, it), two = it && (w ? w.hands === 2 : db.specialItems.find(it.e)?.hands === 2);
    if (!it) return 'There is no such item.';
    if (no) return no;
    if (g.shield(it)) shields++;
    if (g.slotOf(it) !== 'hands' && !w) return `The ${itemName(db, it)} is not held in the hands.`;
    if (k !== 'both' && two) return `The ${itemName(db, it)} needs both hands.`;
    if (k === 'both' && !two && !w?.versatile) return `The ${itemName(db, it)} is held in one hand.`;
  }
  return shields > 1 ? 'A Hero can use only one shield.' : null;
}
export interface Want { /** What to hold by choice. */ hold?: 'ranged' | 'shield' | 'two' | 'pair'; /** This Hero attacks with weapons rather than Powers. */ fights?: boolean; /** Keep clear of metal that would stop an Arcane Spell, as Deep Elf Magic is one (2355). */ free?: boolean }
const mean = (l: readonly { n: number; sides: number }[], one = false): number => l.reduce((s, t) => s + (one ? 1 : t.n) * (t.sides + 1), 0) / 2;
/** What a weapon is worth in one attack of this Hero: its dice, its flat damage, and the ability score that it adds (3402). A rough number for comparing weapons, never a rule. */
export function worth(db: Db, h: Pick<HeroRecord, 'ab'>, it: ItemInst, two = false): number {
  const w = gear(db).weapon(it);
  if (!w) return -9;
  const has = (t: string): boolean => w.traits.includes(t), shot = has('ranged'), s = h.ab[0], d = h.ab[1];
  if (!w.dice.length && !w.flat.length) return -5;
  const add = has('finesse') || shot ? d : s;
  return mean(two && w.dice2 ? w.dice2 : w.dice) + (two && w.flat2 ? w.flat2 : w.flat).reduce((n, f) => n + f.n, 0) + add + w.plus
    + 0.6 * Number(has('deadly')) + 0.8 * Number(has('fatal')) + 0.7 * Number(has('cleave')) + 0.5 * Number(has('graze')) + 0.4 * Number(has('sweep')) + 0.5 * Number(has('reach')) + 0.3 * Number(has('agile')) + 0.2 * Number(has('trip')) + 0.3 * Number(has('parrying')) - 1.5 * Number(has('reload')) + 0.15 * w.quals.length;
}
/** Is this item in use against the casting of this Hero? */
const hinders = (db: Db, trad: Tradition | undefined, want: Want, it: ItemInst): boolean => stopsCasting(db, trad, it) || (!!want.free && stopsCasting(db, 'arcane', it));
/** A weapon for the reach of an arm: javelins and throwing knives stand in the table of ranged weapons. */
export const isMelee = (db: Db, id: string): boolean => db.weapons.find(id)?.table !== 'ranged';
/** Every way to fill the hands with the weapons and shields of this Hero, the best first. */
export function holds(db: Db, h: Holder & Pick<HeroRecord, 'items' | 'cls'>, want: Want = {}): { x: Hands; v: number }[] {
  const g = gear(db), k = db.classes.find(h.cls), trad = k?.powers?.trad, out: { x: Hands; v: number }[] = [], items = h.items, idx = items.map((_, i) => i).filter((i) => items[i].q > 0);
  const w = idx.filter((i) => g.weapon(items[i]) && !items[i].e.startsWith('gear.')), sh = idx.filter((i) => g.shield(items[i]));
  const put = (x: Hands): void => {
    if (handsNo(db, h, x)) return;
    const l = [x.both, x.main, x.off].filter((i): i is number => i !== undefined), first = items[(x.both ?? x.main ?? x.off)!], p = g.weapon(first), s = l.find((i) => g.shield(items[i])), light = l.length === 2 && l.every((i) => g.weapon(items[i])?.traits.includes('light'));
    let v = p ? worth(db, h, first, x.both !== undefined) : -4;
    const ad = s === undefined ? null : g.shield(items[s]);
    if (ad) v += ((ad.ad + 1) / 2 + ad.av + ad.adFlat) * (want.hold === 'shield' ? 1.2 : 0.45);
    // Two Light weapons are rolled apart, and the better total counts (3590).
    if (light) v += 0.5 + 0.2 * mean(g.weapon(items[l[1]])!.dice) + (want.hold === 'pair' ? 3 : 0);
    if (want.hold === 'ranged' && p?.traits.includes('ranged')) v += 6;
    // A Versatile weapon in both hands is one for both hands too: a Longsword is not left on the belt for a Quarterstaff.
    if (want.hold === 'two' && x.both !== undefined && p && !p.traits.includes('ranged')) v += 4;
    if (want.hold !== 'ranged' && p && !isMelee(db, first.e)) v -= want.fights ? 8 : 0.5;
    if (l.some((i) => hinders(db, trad, want, items[i]))) v -= k?.archetype === 'Caster' || want.free ? 20 : 8;
    out.push({ x, v });
  };
  // A set of Throwing Knives fills one hand (3688). Two Handaxes or two Daggers fill both.
  const twin = (i: number): boolean => items[i].q > 1 && !!g.weapon(items[i])?.traits.includes('light') && db.weapons.find(items[i].e)?.qty === undefined;
  for (const i of w) { put({ main: i }); put({ both: i }); if (twin(i)) put({ main: i, off: i }); for (const j of sh) if (i !== j) put({ main: i, off: j }); for (const j of w) if (i !== j) put({ main: i, off: j }); }
  for (const j of sh) put({ off: j });
  return out.sort((a, b) => b.v - a.v);
}
/** Equips a Hero (3388): the best armour that may be worn and does not stop the casting, the best use of the hands, and then one item for each other place, as long as no more than 5 Permanent Special Items are equipped in all (3389). Slots that are taken are cleared first. `hands` settles what is held, and two of one stack become two items. */
export function dress(db: Db, h: HeroRecord, want: Want = {}, hands?: Hands): HeroRecord {
  const g = gear(db), items: ItemInst[] = h.items.map(({ slot: _, ...x }) => x), out: HeroRecord = { ...h, items }, trad = db.classes.find(h.cls)?.powers?.trad, taken = new Set<string>();
  const chest = items.map((it, i) => ({ i, a: g.armour(it) })).filter((x) => x.a && !equipNo(db, out, items[x.i]) && !hinders(db, trad, want, items[x.i])), dex = h.ab[1];
  // The Armour Die, less what the DEX Pen and the Max Speed take away from someone who lives by them.
  const rate = (a: NonNullable<(typeof chest)[0]['a']>): number => (a.ad + 1) / 2 + a.adFlat + a.av + a.dexPen * (dex > 2 ? 0.55 : 0.2) - Math.max(0, 6 - (a.maxSpeed ?? 9)) * 0.3 + 0.1 * a.quals.length;
  chest.sort((p, q) => rate(q.a!) - rate(p.a!));
  if (chest.length) items[chest[0].i].slot = 'chest';
  const best = hands ? null : holds(db, out, want)[0], x = hands ?? (best && best.v > -8 ? best.x : {}), twin = x.main !== undefined && x.main === x.off;
  for (const k of HANDS) { const i = x[k]; if (i !== undefined) items[i].slot = k; }
  // Both items of a pair count, and a stack of two is a pair.
  let rings = 0, special = items.filter((it) => it.slot && isPermanent(db, it.e)).length + (twin && isPermanent(db, items[x.main!].e) ? 1 : 0);
  items.forEach((it) => {
    const s = g.slotOf(it), named = isPermanent(db, it.e);
    if (it.slot || !s || s === 'hands' || s === 'chest' || (s === 'ring' ? rings >= 2 : taken.has(s) || !WEAR[s]) || (named && special >= PERMANENT_MAX) || equipNo(db, out, it)) return;
    it.slot = s === 'ring' ? (['ring1', 'ring2'] as const)[rings] : WEAR[s];
    // A Carrying Cost lowers a score (4913), and nothing that is equipped already may lose its requirement by it.
    if (BONUS[it.e]?.(1).ab && items.some((y) => y.slot && equipNo(db, out, y))) { delete it.slot; return; }
    if (s === 'ring') rings++; else taken.add(s);
    if (named) special++;
  });
  if (twin) {
    const { slot: _, ...it } = items[x.main!], q = it.q;
    items.splice(x.main!, 1, { ...it, q: 1, slot: 'main' }, { ...it, q: 1, slot: 'off' }, ...(q > 2 ? [{ ...it, q: q - 2 }] : []));
  }
  out.items = stack(items);
  return out;
}

/* ------------------------------------------------------------------- numbers */

/** The maximums and derived values of 6.4 (2067 to 2100) that follow from the sheet alone. */
export interface Sheet { hp: number; nrg: number; luck: number; spd: number; sz: 'S' | 'M' | 'L' | 'H'; init: number; ab: [number, number, number, number]; cast: Ability | null }
interface Bonus { hp?: number; nrg?: number; luck?: number; spd?: number; ab?: Partial<Record<Ability, number>>; /** Only while metal Chest armour is equipped. */ metal?: boolean; /** A Max Speed. */ cap?: number }
/** Rules of creation and advancement, equipped items (7.17), and lingering injuries (5.8.1) that change a number of the sheet for as long as the Hero has them. The tests hold them against the printed sentences. */
export const BONUS: Record<string, (lvl: number) => Bonus> = {
  'bg.farmer': () => ({ hp: 3 }), 'bg.courier': () => ({ spd: 1 }), 'bg.apprentice': () => ({ nrg: 2 }),
  'gen.bulwark': () => ({ hp: 4, metal: true }), 'gen.inner-light': () => ({ hp: 3 }), 'gen.fleet': () => ({ spd: 2 }), 'tal.paladin.aura-of-courage': () => ({ spd: 1 }),
  'tal.rogue.impossible-fortune': () => ({ luck: 3 }), 'tal.wizard.arcane-reserve': (l) => ({ nrg: 1 + l }), 'tal.sorcerer.living-conduit': () => ({ hp: 4, nrg: 4 }),
  'cls.caster.4-max-nrg': () => ({ nrg: 4 }),
  'itm.hanged-mans-knucklebone': () => ({ luck: 1 }), 'itm.cloak-of-eternity': () => ({ hp: 4 }), 'itm.boots-of-the-infinite-gale': () => ({ spd: 4 }), 'itm.belt-of-the-titans': () => ({ ab: { STR: 1 } }), 'itm.amulet-of-immortality': () => ({ hp: 5 }), 'itm.charm-of-epic-luck': () => ({ luck: 2 }),
  // Carrying Costs (4913, 5014).
  'itm.the-hollow-crown': () => ({ ab: { SPI: -1 } }), 'itm.vanes-iron-cage': () => ({ ab: { SPI: -2 } }),
  'inj.3': () => ({ hp: -4 }), 'inj.6': () => ({ spd: -2 }), 'inj.13': () => ({ nrg: -3 }), 'inj.14': () => ({ cap: 4 }), 'inj.15': () => ({ hp: -2 }), 'inj.19': () => ({ spd: -1 }),
};
export function sheet(db: Db, h: HeroRecord): Sheet {
  const k = db.classes.get(h.cls), a = db.ancestries.get(h.anc), g = gear(db), ab = scoresNow(db, h), cast = k.cast ?? null, items = working(db, h).map((e) => BONUS[e](h.lvl));
  const own = [h.bg, ...h.talents, ...automatic(db, h.cls, h.lvl), ...h.injuries.map((n) => `inj.${n}`)].flatMap((x) => BONUS[x]?.(h.lvl) ?? []);
  const chest = h.items.find((i) => i.slot === 'chest'), arm = chest ? g.armour(chest) : null, held = h.items.filter((i) => i.slot === 'main' || i.slot === 'off').map((i) => g.shield(i));
  const more = (s: 'hp' | 'nrg' | 'luck' | 'spd'): number => own.reduce((n, b) => n + (b.metal && !arm?.metal ? 0 : b[s] ?? 0), 0) + ofItems(items.map((b) => b[s] ?? 0));
  const caps = [arm?.maxSpeed, ...held.map((p) => p?.maxSpeed), ...own.map((b) => b.cap)].filter((n): n is number => n !== null && n !== undefined);
  return {
    hp: Math.max(1, h.hpMax + more('hp')), nrg: k.archetype === 'Martial' ? 0 : Math.max(0, (cast ? Math.max(0, h.lvl + 2 * ab[at(cast)]) : 0) + more('nrg')), luck: Math.max(0, h.luckMax + more('luck')),
    // Fractured Leg and Pierced Thigh leave a Speed of 1" at least (5.8.1).
    spd: Math.max(1, Math.min((h.fixed?.spd ?? a.spd) + more('spd'), ...caps)), sz: (['S', 'M', 'L', 'H'] as const)[a.sz], init: ab[2] + ab[3], ab, cast,
  };
}

/* ----------------------------------------------------------- Talents and Powers */

export type Talent = Lean<TalentGen>;
type Power = Lean<PowerGen>;
type Class = Lean<ClassGen>;
/** The General Talent lists of a Class Archetype (2609 to 2611). */
export const listsOf = (k: Pick<Class, 'archetype'>): readonly Ability[] => (k.archetype === 'Martial' ? ['STR', 'DEX'] : k.archetype === 'Caster' ? ['INT', 'SPI'] : ABILITIES);
/** Does this Talent spend or restore NRG, so that it is nothing for a Hero without an NRG pool (2132, 2615)? */
export const usesNrg = (t: Pick<Talent, 'cost' | 'effect' | 'cls'>): boolean => !!t.cost?.nrg || (!t.cls && /\bNRG\b/.test(t.effect));
/** Talents that ask for one more choice when they are taken: the option ids. */
export function talentPicks(db: Db, id: string): { title: string; options: Option[] } | null {
  if (id === 'gen.weapon-specialist') return { title: 'Weapon Specialist: choose a category of attacks', options: [['slashing', 'Melee attacks that deal slashing damage'], ['blunt', 'Melee attacks that deal blunt damage'], ['piercing', 'Melee attacks that deal piercing damage'], ['thrown', 'Attacks with Thrown weapons'], ['ranged', 'Attacks with Ranged weapons']].map(([x, name]) => ({ id: x, name })) };
  if (id === 'tal.druid.great-shape') return { title: 'Great Shape: choose an Apex Form', options: db.wildShape.all.filter((f) => f.tier === 'apex').map((f) => ({ id: f.id.slice(f.id.lastIndexOf('.') + 1), name: f.name })) };
  return null;
}
/** Why a Hero of this class may not choose this General Talent for a Level (2609 to 2615), or null. */
export function generalNo(db: Db, cls: string, id: string, has: readonly string[]): string | null {
  const k = db.classes.get(cls), t = db.talents.get(id), l = listsOf(k);
  if (has.includes(id)) return `This Hero has ${t.name} already.`;
  if (!l.includes(t.list!)) return `${k.archetype} classes choose from the ${and(l)} lists, and ${t.name} is on the ${t.list} list.`;
  return usesNrg(t) && !k.nrg ? `${t.name} uses NRG, and ${aClass(k)} has none.` : null;
}
/** Why a Hero may not choose this Class Talent as a Talent of this tier (2713), or null. */
export function talentNo(db: Db, cls: string, id: string, tier: string, has: readonly string[]): string | null {
  const t = db.talents.get(id);
  if (t.cls !== cls) return `${t.name} is not ${aClass(db.classes.get(cls))} Talent.`;
  if (t.tier !== tier) return `This choice is for ${tier[0].toUpperCase()}${tier.slice(1)} Talents.`;
  if (has.includes(id)) return `This Hero has ${t.name} already.`;
  const miss = (t.requires ?? []).filter((x) => !has.includes(x));
  return miss.length ? `${t.name} requires ${and(miss.map((x) => db.talents.get(x).name))}.` : null;
}
/** Highest tier of Powers that this class can use at this Level (5383, 5388). */
export const tierAt = (k: Pick<Class, 'powers'>, lvl: number): number => Math.max(0, ...Object.entries(k.powers?.access ?? {}).filter(([, l]) => l <= lvl).map(([t]) => Number(t)));
/** Why this Hero cannot learn this Power now (5378 to 5386), or null. */
export function powerNo(db: Db, cls: string, lvl: number, id: string, has: readonly string[]): string | null {
  const k = db.classes.get(cls), p = db.powers.get(id), top = tierAt(k, lvl);
  if (!k.powers) return `${upper(aClass(k))} learns no Powers.`;
  if (p.trad !== k.powers.trad) return `${p.name} belongs to another tradition.`;
  if (p.tier === 0) return 'Tier 0 Powers are not chosen: a class knows its own three.';
  if (p.tier > top) return `${p.name} is Tier ${p.tier}, and a Level ${lvl} ${k.name} can use Tier ${top} at most.`;
  return has.includes(id) ? `This Hero knows ${p.name} already.` : null;
}
/** Powers of a class for one question, with the reasons against them. Powers of a tier that is still shut are left out. */
export const powerOptions = (db: Db, cls: string, lvl: number, has: readonly string[]): Option[] => { const k = db.classes.get(cls), top = tierAt(k, lvl); return db.powers.all.filter((p) => p.trad === k.powers?.trad && p.tier > 0 && p.tier <= top).map((p) => { const no = powerNo(db, cls, lvl, p.id, has); return { id: p.id, name: p.name, ...(no ? { no } : {}) }; }); };
/** Choices that an ancestry trait asks for at Hero creation (2225, 2355, 2371, 2388). */
export function traitPicks(db: Db, anc: string): { id: string; title: string; line: number; options: Option[] }[] {
  return (db.ancestries.find(anc)?.traits ?? []).flatMap((id) => {
    const t = db.ancestryTraits.get(id), ask = (title: string, options: Option[]): { id: string; title: string; line: number; options: Option[] }[] => [{ id, title: `${t.name}: ${title}`, line: t.lines![0], options }];
    if (id === 'anc.human.versatile') return ask('choose the ability score that gains +1', ABILITIES.map((a) => ({ id: a, name: a })));
    if (id === 'anc.deep-elf.deep-elf-magic') return ask('choose a Tier 1 Arcane Spell', db.powers.all.filter((p) => p.trad === 'arcane' && p.tier === 1).map((p) => ({ id: p.id.slice(p.id.lastIndexOf('.') + 1), name: p.name })));
    if (t.options) return ask('choose one', t.options.map((o) => ({ id: o.id, name: o.name })));
    if (t.types) return ask('choose a damage type', t.types.map((x) => ({ id: x, name: x })));
    return [];
  });
}

/* -------------------------------------------------------------------- a draft */

export const draft = (id: string, name = ''): Draft => ({ id, name, a: {}, dice: {} });
const got = (d: Draft, k: string): string[] => d.a[k] ?? [], one = (d: Draft, k: string): string => d.a[k]?.[0] ?? '';
/** Answers that dice gave, and the roll that they hang on. */
const ROLLED: Record<string, string> = { 'anc.bonus': 'anc', 'bg.bonus': 'bg', 'cls.talent': 'cls' };
const instOf = (r: Pick<ItemRef, 'e' | 'q' | 'qual'>): ItemInst => ({ e: r.e, q: r.q, ...(r.qual ? { qual: [r.qual] } : {}) });
const rolledRow = (db: Db, d: Draft): { items?: readonly Lean<ItemRef>[] } | undefined => { const h = db.heroTables, a = one(d, 'anc'); return h.randomAncestry.find((x) => x.anc === a) ?? h.rareAncestry.find((x) => x.anc === a); };
const counts = (d: Draft, k: string, f: Format): boolean => !f.matched && !!d.dice[k];
/** The starting items before any quality is granted, in the order package, background, ancestry, and rolls. The index is their name in the questions about qualities. */
export function starting(db: Db, d: Draft, f: Format = {}): ItemInst[] {
  const p = db.packages.find(one(d, 'pkg')), b = db.backgrounds.find(one(d, 'bg')), out = [...(p?.items ?? []), ...(b?.items ?? [])].map(instOf);
  out.push(...got(d, 'scrolls').map((e) => ({ e, q: 1 })));
  if (counts(d, 'anc', f)) {
    out.push(...(rolledRow(db, d)?.items ?? []).map(instOf));
    const got1 = one(d, 'anc.bonus');
    if (got1.startsWith('trinket.')) out.push({ e: got1, q: db.trinkets.get(got1).qty ?? 1 });
    const keep = one(d, 'anc.keep');
    if (keep) out.push({ e: keep, q: 1 });
  }
  return out;
}
const fine = (it: ItemInst): boolean => MUNDANE.test(it.e) && !it.qual?.length;
/** Which quality a rolled Dwarf or Elf gives to one starting item (2152, 2153), and which items may have it. */
const FINE: Record<string, { q: 'masterwork' | 'elven'; ok: (db: Db, it: ItemInst) => boolean }> = {
  'anc.dwarf': { q: 'masterwork', ok: (_, it) => fine(it) },
  'anc.elf': { q: 'elven', ok: (db, it) => fine(it) && (it.e.startsWith('wpn.') || !!gear(db).armour(it)?.metal) },
};
const token = (it: ItemInst, i: number): string => `${i}:${it.e}`;
const fineItems = (db: Db, l: ItemInst[], ok: (it: ItemInst) => boolean): Option[] => l.flatMap((it, i) => (ok(it) ? [{ id: token(it, i), name: itemName(db, it) }] : []));

/** Every question of 6.2 in its order. A question that has to wait for another one says for which. */
export function asks(db: Db, d: Draft, f: Format = {}): Ask[] {
  const out: Ask[] = [], anc = one(d, 'anc'), bg = one(d, 'bg'), cls = one(d, 'cls'), k = db.classes.find(cls), wait = k ? {} : { wait: 'Choose a class first.' };
  const add = (id: string, step: number, title: string, ent: string, line: number, options: Option[], more: Partial<Ask> = {}): void => { out.push({ id, step, title, ent, line, need: 1, picked: [...got(d, id)], options, ...more }); };
  const opt = (id: string, name: string, no?: string | null): Option => ({ id, name, ...(no ? { no } : {}) });
  add('anc', 2, 'Choose an ancestry', 'rule.6-9', 2211, db.ancestries.all.map((a) => opt(a.id, a.name, a.rare && f.rare ? 'Only one Hero of a party may have a rare ancestry.' : null)), { dice: [10] });
  add('bg', 2, 'Choose a background', 'rule.6-10', 2397, db.backgrounds.all.map((b) => opt(b.id, b.name)), { dice: [20] });
  add('cls', 2, 'Choose a class', 'rule.6-11', 2582, db.classes.all.map((c) => opt(c.id, c.name)), { dice: [4, 6, 8, 10, 12] });
  if (counts(d, 'cls', f)) add('cls.list', 2, 'Random Class Bonus: choose a General Talent list to roll on', 'rule.6-5.random-class-bonus', 2130, ABILITIES.map((a) => opt(a, a)));
  for (const t of traitPicks(db, anc)) add(t.id, 3, t.title, t.id, t.line, t.options);
  const powers = got(d, 'powers'), talent = one(d, 'talent'), won = counts(d, 'cls', f) ? one(d, 'cls.talent') : '';
  if (!k || k.powers) { const need = k?.powers?.start ?? 0; add('powers', 4, need ? `Choose ${need} Tier 1 Powers` : 'Choose the starting Powers', 'rule.8-2.known-powers', 5378, k ? powerOptions(db, cls, 1, []) : [], { need: Math.max(need, k ? 0 : 1), ...wait }); }
  add('general', 5, 'Choose a General Talent', 'rule.6-12.general-talent-rules-and-archetype-restrictions', 2605, k ? db.talents.all.filter((t) => !t.cls).map((t) => opt(t.id, t.name, generalNo(db, cls, t.id, won ? [won] : []))) : [], wait);
  add('talent', 5, 'Choose a Novice Class Talent', 'rule.6-13', 2713, k ? db.talents.all.filter((t) => t.cls === cls && t.tier === 'novice').map((t) => opt(t.id, t.name, talentNo(db, cls, t.id, 'novice', []))) : [], wait);
  for (const t of [one(d, 'general'), won]) { const p = talentPicks(db, t); if (p) add(t, 5, p.title, t, db.talents.get(t).lines![0], p.options); }
  if (talent === SAVANT) add(SAVANT, 5, 'Spell Savant: learn 2 more Arcane Spells', SAVANT, db.talents.get(SAVANT).lines![0], powerOptions(db, cls, 1, powers), { need: 2 });
  const who = k && db.ancestries.has(anc) && db.backgrounds.has(bg) ? { anc, ab: scoresOf(db, d, f) } : null, rolled = d.dice.pkg ? one(d, 'pkg') : undefined;
  add('pkg', 6, 'Choose a starting package', 'rule.6-3.equipment-eligibility', 2063, k ? db.packages.all.filter((p) => p.cls === cls).map((p) => {
    // Only the package that the die gave is kept as it is (2063). The others cannot be chosen in its place.
    const no = who && p.id !== rolled ? p.items.map(instOf).filter((it) => isKit(db, it)).map((it) => equipNo(db, who, it)).find(Boolean) : null;
    return opt(p.id, p.name, no ? `${no} A chosen package must hold only weapons, armour, and shields that the Hero can equip.` : null);
  }) : [], { ...(who ? {} : { wait: k ? 'Choose the ancestry and the background first: they set the ability scores.' : 'Choose a class first.' }), dice: [6] });
  if (bg === 'bg.apprentice' && k && !k.nrg) add('bg.apprentice', 6, 'Apprentice: roll 3 Tier 1 scrolls. Of which tradition?', 'bg.apprentice', 2506, [opt('arcane', 'Arcane Spells'), opt('divine', 'Divine Prayers')]);
  if (one(d, 'pkg') && who) {
    const l = starting(db, d, f), bonus = counts(d, 'anc', f) ? FINE[anc] : undefined;
    if (bg === 'bg.artisan' && l.some(fine)) add('bg.artisan', 6, 'Artisan: which starting item gains the Masterwork quality?', 'bg.artisan', 2490, fineItems(db, l, fine));
    if (bonus) { const mine = one(d, 'bg.artisan'), o = fineItems(db, l, (it) => bonus.ok(db, it) && (token(it, l.indexOf(it)) !== mine || (it.q > 1 && !isSet(db, it)))); if (o.length) add('anc.item', 6, `Which starting item gains the ${bonus.q === 'elven' ? 'Elven' : 'Masterwork'} quality?`, 'rule.6-6.random-ancestry-table', 2157, o); }
  }
  if (counts(d, 'anc', f) && anc === 'anc.gnome') add('anc.keep', 6, 'Two Tier 1 Special Items were rolled. Keep one', 'rule.6-6.random-ancestry-table', 2154, [...new Set(got(d, 'anc.bonus'))].map((e) => opt(e, itemName(db, { e }))));
  return out;
}
export const SAVANT = 'tal.wizard.spell-savant';
/** Is this question answered? */
export const answered = (a: Ask): boolean => !a.wait && a.picked.length >= (a.min ?? a.need) && a.picked.length <= a.need;
/** Rolls that a choice has made due: the Talent of the Random Class Bonus, and the scrolls of a Martial Apprentice. */
export function dueRolls(d: Draft, f: Format = {}): ('cls.talent' | 'scrolls')[] {
  return [...(counts(d, 'cls', f) && one(d, 'cls.list') && !one(d, 'cls.talent') ? ['cls.talent' as const] : []), ...(one(d, 'bg.apprentice') && !got(d, 'scrolls').length ? ['scrolls' as const] : [])];
}
/** What still has to be answered or rolled before the Hero is finished, in sentences. */
export const missing = (db: Db, d: Draft, f: Format = {}): string[] => [...asks(db, d, f).filter((a) => !answered(a)).map((a) => a.wait ?? sentence(a.title)), ...dueRolls(d, f).map((x) => (x === 'scrolls' ? 'Roll the scrolls of the Apprentice.' : 'Roll the Talent of the Random Class Bonus.')), ...(d.name.trim() ? [] : ['Give the Hero a name.'])];
/** Ability scores of a draft with ancestry, background, and class (2045). */
export function scoresOf(db: Db, d: Draft, f: Format = {}): [number, number, number, number] {
  const won = counts(d, 'bg', f) ? (got(d, 'bg.bonus') as Ability[]) : [];
  return scores(db, { anc: one(d, 'anc'), bg: one(d, 'bg'), cls: one(d, 'cls'), picks: Object.fromEntries(Object.entries(d.a).map(([k, v]) => [k, v[0]])), gains: won });
}
/** Drops answers that no longer stand: their question is gone, or a later choice forbids them. */
export function settle(db: Db, d: Draft, f: Format = {}): Draft {
  let cur = d;
  for (let n = 0; n < 12; n++) {
    const l = new Map(asks(db, cur, f).map((x) => [x.id, x])), a: Record<string, string[]> = {}, dice = { ...cur.dice };
    for (const [k, v] of Object.entries(cur.a)) {
      if (k in ROLLED) { if (dice[ROLLED[k]]) a[k] = v; continue; }
      if (k === 'scrolls') { if (cur.a['bg.apprentice'] && l.has('bg.apprentice')) a[k] = v; continue; }
      const q = l.get(k);
      const left = q ? v.filter((x) => q.options.some((o) => o.id === x && !o.no)).slice(0, q.need) : [];
      if (left.length) a[k] = left;
    }
    if (!a['cls.list']) delete a['cls.talent'];
    for (const k of ['anc', 'bg', 'cls', 'pkg', ...Object.keys(ROLLED), 'scrolls']) if (!a[k]) delete dice[k];
    if (JSON.stringify(a) === JSON.stringify(cur.a) && Object.keys(dice).length === Object.keys(cur.dice).length) return cur;
    cur = { ...cur, a, dice };
  }
  return cur;
}
/** Answers one question. Throws with the reason when the answer is not allowed. Later answers that no longer fit are dropped. */
export function choose(db: Db, d: Draft, ask: string, ids: string | string[], f: Format = {}): Draft {
  const l = typeof ids === 'string' ? [ids] : ids, dice = { ...d.dice }, a = { ...d.a };
  delete dice[ask];
  if (ask === 'cls.list') { delete a['cls.talent']; delete dice['cls.talent']; }
  if (ask === 'bg.apprentice') { delete a.scrolls; delete dice.scrolls; }
  const q = asks(db, { ...d, dice }, f).find((x) => x.id === ask);
  if (!q) throw new Error(`There is no question "${ask}" now.`);
  if (q.wait) throw new Error(q.wait);
  if (new Set(l).size !== l.length) throw new Error('Choose each option only once.');
  if (l.length > q.need) throw new Error(`Choose ${q.need} at most.`);
  for (const id of l) { const o = q.options.find((x) => x.id === id); if (!o) throw new Error(`"${id}" is not an option here.`); if (o.no) throw new Error(o.no); }
  a[ask] = [...l];
  return settle(db, { ...d, a, dice }, f);
}
const inRoll = (r: readonly number[] | number, n: number): boolean => (typeof r === 'number' ? r === n : n >= r[0] && n <= r[1]);
const TRIES = 10_000;
/** Rolls one category of 6.5 and its bonus. `cls` takes the die that the player picked (2582). The dice stay in the draft, so that the screen can show them. */
export function roll(db: Db, d: Draft, what: 'anc' | 'bg' | 'cls' | 'pkg' | 'cls.talent' | 'scrolls', pick: Chance, f: Format & { die?: number } = {}): Draft {
  const h = db.heroTables, a = { ...d.a }, dice = { ...d.dice }, r = (n: number): number => pick(n) + 1;
  const done = (): Draft => settle(db, { ...d, a, dice }, f);
  if (what === 'anc') {
    delete a['anc.bonus']; delete a['anc.keep']; delete dice['anc.bonus'];
    for (let n = 0; n < TRIES; n++) {
      const x = r(10), row = h.randomAncestry.find((y) => inRoll(y.roll, x))!, y = row.anc ? 0 : r(10), anc = row.anc ?? h.rareAncestry.find((z) => inRoll(z.roll, y))!.anc;
      // 2211: a result over the limit is rolled again until it is legal.
      if (f.rare && isRare(db, anc)) continue;
      a.anc = [anc]; dice.anc = y ? [x, y] : [x];
      // 2142: matched play uses the tables and ignores the bonuses, so nothing more is rolled.
      if (f.matched) return done();
      if (anc === 'anc.human') { const t = r(10); dice['anc.bonus'] = [t]; a['anc.bonus'] = [db.trinkets.all.find((z) => inRoll(z.roll, t))!.id]; }
      if (anc === 'anc.gnome') { const l = db.treasure.tables.find((z) => z.id === 'tier-1-special-items')!, two = [r(l.die), r(l.die)]; dice['anc.bonus'] = two; a['anc.bonus'] = two.map((z) => (l.entries.find((e) => inRoll(e.roll!, z)) as { item: { e: string } }).item.e); }
      return done();
    }
    throw new Error('No legal ancestry came up.');
  }
  if (what === 'bg') {
    const x = r(20);
    a.bg = [h.randomBackground.find((z) => z.roll === x)!.bg]; dice.bg = [x];
    delete a['bg.bonus']; delete dice['bg.bonus'];
    if (!f.matched) { const y = r(4); a['bg.bonus'] = [h.randomBackgroundBonus.find((z) => z.roll === y)!.ab]; dice['bg.bonus'] = [y]; }
    return done();
  }
  if (what === 'cls') {
    const die = f.die ?? 12;
    if (![4, 6, 8, 10, 12].includes(die)) throw new Error('Choose d4, d6, d8, d10, or d12 for the class.');
    const x = r(die);
    delete a['cls.list']; delete a['cls.talent'];
    a.cls = [h.randomClass.find((z) => z.roll === x)!.cls]; dice.cls = [x];
    return done();
  }
  if (what === 'pkg') {
    const k = db.classes.find(one(d, 'cls'));
    if (!k) throw new Error('Choose a class first.');
    const x = r(h.randomPackage.die), letter = h.randomPackage.rows.find((z) => inRoll(z.roll, x))!.letter;
    a.pkg = [db.packages.all.find((p) => p.cls === k.id && p.letter.toUpperCase() === letter.toUpperCase())!.id]; dice.pkg = [x];
    return done();
  }
  if (what === 'cls.talent') {
    const list = one(d, 'cls.list') as Ability, k = db.classes.find(one(d, 'cls'));
    if (!list || !k) throw new Error('Choose a General Talent list first.');
    const all = db.talents.all.filter((t) => !t.cls && t.list === list), mine = one(d, 'general'), seen: number[] = [];
    for (let n = 0; n < TRIES; n++) {
      const x = r(10), t = all.find((z) => z.roll === x)!;
      seen.push(x);
      // 2132: again for a duplicate, and for NRG without an NRG pool.
      if (t.id === mine || (usesNrg(t) && !k.nrg)) continue;
      a['cls.talent'] = [t.id]; dice['cls.talent'] = seen;
      return done();
    }
    throw new Error('No legal Talent came up.');
  }
  const trad = one(d, 'bg.apprentice'), l = db.scrolls.all.filter((x) => x.tier === 1 && x.id.startsWith(`scr.${trad}.`)), x = [r(l.length), r(l.length), r(l.length)];
  if (!trad) throw new Error('Choose arcane or divine scrolls first.');
  a.scrolls = x.map((n) => l[n - 1].id); dice.scrolls = x;
  return done();
}
/** Throwing Knives are bought and improved as one set (3684). */
const isSet = (db: Db, it: ItemInst): boolean => db.weapons.find(it.e)?.qty !== undefined;
/** Gives one item of a stack a quality, or every knife of a set. The rest of the stack stays as it was. */
function polish(db: Db, l: ItemInst[], tok: string, q: 'masterwork' | 'elven'): void {
  const i = l.findIndex((it, n) => token(it, n) === tok);
  if (i < 0) return;
  const it = l[i], qual = [`qual.${it.e.startsWith('wpn.') ? 'w' : 'a'}.${q}`];
  if (it.q > 1 && !isSet(db, it)) { it.q--; l.push({ e: it.e, q: 1, qual }); } else it.qual = qual;
}
/** One line for each kind of item: stacks of the same thing are put together. */
export function stack(l: readonly ItemInst[]): ItemInst[] {
  const out: ItemInst[] = [], key = (x: ItemInst): string => `${x.e}|${x.qual?.join() ?? ''}|${x.plus ?? 0}`;
  for (const it of l) { const was = !it.slot && !it.name && out.find((x) => !x.slot && !x.name && key(x) === key(it)); if (was) was.q += it.q; else out.push({ ...it }); }
  return out;
}
/** Steps 7 to 10 of 6.2: the finished Level 1 Hero, dressed, with coins, and with what goes to Storage. Throws while something is missing. */
export function finish(db: Db, d: Draft, f: Format = {}): Built {
  const open = missing(db, d, f);
  if (open.length) throw new Error(open.join(' '));
  const anc = one(d, 'anc'), k = db.classes.get(one(d, 'cls')), items = starting(db, d, f), mine = one(d, 'bg.artisan'), rolled = counts(d, 'anc', f), bonus = rolled ? FINE[anc] : undefined, pick = one(d, 'anc.item');
  if (mine) polish(db, items, mine, 'masterwork');
  if (bonus && pick) polish(db, items, pick, bonus.q);
  let coins = db.packages.get(one(d, 'pkg')).coins + (db.backgrounds.get(one(d, 'bg')).coins ?? 0);
  if (counts(d, 'pkg', f)) coins += db.heroTables.randomPackage.coins;
  if (bonus && !pick) coins += 4;
  const picks: Record<string, string> = {}, won = counts(d, 'cls', f) ? one(d, 'cls.talent') : '', talents = [one(d, 'general'), ...(won ? [won] : []), one(d, 'talent')];
  for (const t of traitPicks(db, anc)) picks[t.id] = one(d, t.id);
  for (const t of talents) if (talentPicks(db, t)) picks[t] = one(d, t);
  const c: Choices = {
    id: d.id, name: d.name.trim(), anc, bg: one(d, 'bg'), cls: k.id, picks, talents, powers: [...got(d, 'powers'), ...got(d, SAVANT)], items: [],
    gains: counts(d, 'bg', f) ? (got(d, 'bg.bonus') as Ability[]) : [], luck: rolled && (anc === 'anc.halfling' || anc === 'anc.goblin') ? 1 : 0, ...(rolled && anc === 'anc.ratkin' ? { marks: [RATKIN_MARK] } : {}),
  };
  const hero = record(db, c), all = stack(items), bad = (it: ItemInst): boolean => (isKit(db, it) || !!gear(db).slotOf(it)) && !!equipNo(db, hero, it);
  if (!Object.keys(picks).length) delete hero.picks;
  return { hero: dress(db, { ...hero, items: all.filter((it) => !bad(it)) }), coins, storage: all.filter(bad), draft: d, gains: [] };
}
/** Rolls the categories that were asked for, in the order of 6.2, and answers everything else at random among what is allowed. */
export function randomHero(db: Db, pick: Chance, o: Format & { id: string; name: string; roll?: readonly ('anc' | 'bg' | 'cls' | 'pkg')[]; die?: number; set?: Record<string, string> }): Built {
  let d = draft(o.id, o.name);
  const cats = o.roll ?? ['anc', 'bg', 'cls', 'pkg'];
  for (let n = 0; n < 60; n++) {
    const due = dueRolls(d, o);
    if (due.length) { d = roll(db, d, due[0], pick, o); continue; }
    const q = asks(db, d, o).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    if ((cats as readonly string[]).includes(q.id)) { d = roll(db, d, q.id as 'anc', pick, o); continue; }
    const free = q.options.filter((x) => !x.no).map((x) => x.id), ids: string[] = [], fixed = o.set?.[q.id];
    if (fixed && free.includes(fixed)) ids.push(fixed);
    while (ids.length < q.need && free.length) { const x = free.splice(pick(free.length), 1)[0]; if (!ids.includes(x)) ids.push(x); }
    d = choose(db, d, q.id, ids, o);
  }
  return finish(db, d, o);
}

/* --------------------------------------------------------------------- check */

export interface CheckOpts extends Format {
  /** A ready-made profile of Basic Mode or Learn to Play: its Powers and equipment stand as printed (16634). */
  basic?: boolean;
  /** Powers that a Town Phase action or an item taught or exchanged (5386, 15501, 15502). They come on top of what the Levels give, but their tradition and tier have to be open all the same (15504). */
  taught?: readonly string[];
  /** Fresh from creation: Level 1 or raised for free, no Wounds, and no injuries (2067, 3336). */
  fresh?: boolean;
}
const tierName = (t: string): string => upper(t);
/** How many of each thing the Universal Class Progression has given by this Level (2702 to 2711). `free` choices are a General Talent or +1 to a score. */
export function grantsBy(db: Db, lvl: number): { general: number; novice: number; adept: number; master: number; pairs: number; free: number } {
  const out = { general: 0, novice: 0, adept: 0, master: 0, pairs: 0, free: 0 };
  for (const row of db.heroTables.progression) if (row.level <= lvl) for (const g of row.grants) {
    if (g.t === 'general') out.general += g.n; else if (g.t === 'talent') out[g.tier as 'novice'] += g.n; else if (g.t === 'scores') out.pairs++; else if (g.t === 'choice') out.free++;
  }
  return out;
}
/** Every rule that this Hero breaks, in plain sentences. Nothing means that the Hero is legal. */
export function check(db: Db, h: HeroRecord, o: CheckOpts = {}): Fault[] {
  const out: Fault[] = [], say = (code: string, line: number, text: string): void => { out.push({ code, text, line }); };
  const a = db.ancestries.find(h.anc), b = db.backgrounds.find(h.bg), k = db.classes.find(h.cls), g = gear(db);
  if (!h.name.trim()) say('name', 2073, 'The Hero has no name.');
  if (!a) say('anc', 2035, 'The Hero has no ancestry.');
  if (!b) say('bg', 2035, 'The Hero has no background.');
  if (!k) say('cls', 2035, 'The Hero has no class.');
  if (!Number.isInteger(h.lvl) || h.lvl < 1 || h.lvl > 10) say('level', 3281, 'A Hero is of Level 1 to 10.');
  if (!a || !b || !k || out.some((x) => x.code === 'level')) return out;
  const due = grantsBy(db, h.lvl), luckRoll = h.anc === 'anc.halfling' || h.anc === 'anc.goblin', extra = o.matched ? 0 : 1;
  // Choices of ancestry traits and Talents.
  for (const t of traitPicks(db, h.anc)) if (!t.options.some((x) => x.id === h.picks?.[t.id])) say('pick', t.line, `${sentence(t.title)} Nothing is chosen.`);
  for (const t of h.talents) { const p = db.talents.has(t) ? talentPicks(db, t) : null; if (p && !p.options.some((x) => x.id === h.picks?.[t])) say('pick', db.talents.get(t).lines![0], `${sentence(p.title)} Nothing is chosen.`); }
  // Ability scores, and the General Talents that are taken instead of them.
  const base = scores(db, { anc: h.anc, bg: h.bg, cls: h.cls, picks: h.picks }), up = h.ab.map((x, i) => x - base[i]), plus = up.reduce((x, y) => x + y, 0), must = 2 * due.pairs;
  const known = h.talents.filter((t) => db.talents.has(t)).map((t) => db.talents.get(t)), general = known.filter((t) => !t.cls), lists = listsOf(k);
  for (const t of h.talents) if (!db.talents.has(t)) say('talent.unknown', 2605, `There is no Talent "${t}".`);
  up.forEach((x, i) => { if (x < 0) say('ability', 2047, `${ABILITIES[i]} is ${h.ab[i]}, and ancestry, background, and class give ${base[i]}.`); });
  if (up.every((x) => x >= 0)) {
    if (plus < must) say('ability.few', 2703, `By Level ${h.lvl} a Hero has gained +1 to two different ability scores ${due.pairs === 1 ? 'once' : 'twice'}, and this one has gained ${plus} in all.`);
    else if (plus > must + due.free + extra) say('ability.many', 2703, `The ability scores hold ${plus} points of Level gains, and Level ${h.lvl} allows ${must + due.free + extra} at most.`);
    else if (due.pairs && Math.max(...up) > due.pairs + (plus - must)) say('ability.twice', 2703, 'One gain gives +1 to two different ability scores, not +2 to one.');
    const have = plus - must + general.length - due.general, want = due.free;
    if (plus >= must && plus <= must + due.free + extra) {
      if (general.length < due.general) say('general.few', 2702, 'The General Talent of Level 1 is missing.');
      else if (have < want) say('general.few', 2705, `${want - have} of the choices between a General Talent and +1 to an ability score ${want - have === 1 ? 'is' : 'are'} still open.`);
      if (general.length > due.general + due.free + extra || have > want + 2 * extra) say('general.many', 2700, `This Hero has ${general.length} General Talents and ${plus} points of ability gains, which is more than Level ${h.lvl} gives.`);
    }
  }
  const off = general.filter((t) => !lists.includes(t.list!));
  if (off.length > extra) say('general.list', 2609, `${k.archetype} classes choose General Talents from the ${and(lists)} lists, and ${and(off.map((t) => t.name))} ${off.length === 1 ? 'is' : 'are'} on other lists.`);
  for (const t of known) if (!k.nrg && usesNrg(t)) say('talent.nrg', 2615, `${t.name} uses NRG, and ${aClass(k)} has none.`);
  h.talents.forEach((t, i) => { if (h.talents.indexOf(t) !== i) say('talent.twice', 2615, `${db.talents.find(t)?.name ?? t} is taken twice.`); });
  // Class Talents.
  for (const t of known.filter((x) => x.cls)) {
    if (t.cls !== k.id) say('talent.class', 2713, `${t.name} is not ${aClass(k)} Talent.`);
    for (const r of t.requires ?? []) if (!h.talents.includes(r)) say('talent.requires', t.lines![0], `${t.name} requires ${db.talents.get(r).name}.`);
  }
  for (const tier of ['novice', 'adept', 'master'] as const) {
    const n = new Set(known.filter((t) => t.cls === k.id && t.tier === tier).map((t) => t.id)).size;
    if (n !== due[tier]) say(n < due[tier] ? 'talent.few' : 'talent.many', 2713, `A Level ${h.lvl} Hero has ${due[tier]} ${tierName(tier)} Class Talent${due[tier] === 1 ? '' : 's'}, and this one has ${n}.`);
  }
  // Powers.
  const free = tier0(db, h.cls), taught = new Set(o.taught ?? []), top = tierAt(k, h.lvl);
  h.powers.forEach((p, i) => { if (h.powers.indexOf(p) !== i) say('power.twice', 5385, `${db.powers.find(p)?.name ?? p} is known twice.`); });
  for (const p of free) if (!h.powers.includes(p)) say('power.tier0', 5381, `${upper(aClass(k))} knows ${db.powers.get(p).name}, and it is missing.`);
  const own = [...new Set(h.powers)].filter((p) => !free.includes(p) && !taught.has(p)), legal: Power[] = [];
  for (const p of own) { const no = !db.powers.has(p) ? `There is no Power "${p}".` : powerNo(db, h.cls, h.lvl, p, []); if (no) say('power', 5382, no); else legal.push(db.powers.get(p)); }
  for (const p of taught) if (h.powers.includes(p) && !free.includes(p)) { const no = !db.powers.has(p) ? `There is no Power "${p}".` : powerNo(db, h.cls, h.lvl, p, []); if (no) say('power', 15504, no); }
  if (k.powers) {
    const savant = h.talents.includes(SAVANT) ? 2 : 0, want = k.powers.start + k.powers.learn.filter((l) => l <= h.lvl).length + savant;
    if (own.length + [...taught].filter((p) => h.powers.includes(p)).length < want && !o.basic) say('power.few', 5382, `A Level ${h.lvl} ${k.name}${savant ? ' with Spell Savant' : ''} has learned ${want} Powers, and this one knows ${own.length}.`);
    if (own.length > want) say('power.many', 5382, `A Level ${h.lvl} ${k.name}${savant ? ' with Spell Savant' : ''} has learned ${want} Powers, and this one knows ${own.length}.`);
    // A Power of a higher tier is learned at a Level that opens it, or replaces another one: one for each Level (5384).
    for (let t = 2; t <= top; t++) { const from = k.powers.access[String(t)], may = Math.max(0, h.lvl - from + 1) + k.powers.learn.filter((l) => l >= from && l <= h.lvl).length + (o.fresh ? 0 : savant), n = legal.filter((p) => p.tier >= t).length; if (n > may) say('power.tier', 5384, `By Level ${h.lvl} ${aClass(k)} can have learned ${may} Powers of Tier ${t} or higher, and this one knows ${n}.`); }
  }
  // Maximums on the sheet. The engine and `sheet()` add what depends on Talents, background, and equipment.
  const hp = a.hp + k.hp + k.hpLevel * (h.lvl - 1), luck = a.luck + (b.luck ?? 0);
  if (h.hpMax !== hp) say('hp', 2051, `Max HP before Talents and items is ${hp}, and the sheet says ${h.hpMax}.`);
  if (h.luckMax !== luck && !(extra && luckRoll && h.luckMax === luck + 1)) say('luck', 2053, `Maximum Luck before Talents and items is ${luck}, and the sheet says ${h.luckMax}.`);
  if (h.marks?.includes(RATKIN_MARK)) {
    if (h.anc !== 'anc.ratkin') say('mark', 2165, 'Only a rolled Ratkin has the poisonous bite.');
    else if (o.matched) say('mark', 2142, 'Matched play ignores Random Ancestry Bonuses, and this Ratkin has the poisonous bite of one.');
  }
  if (!Number.isInteger(h.wounds) || h.wounds < 0 || (o.fresh && h.wounds)) say('wounds', 2067, 'A new Hero has 0 Wounds.');
  if (o.fresh && h.injuries.length) say('injuries', 2067, 'A new Hero has no injuries.');
  // Equipment.
  const hands: Hands = {}, places = new Map<string, number>();
  let special = 0;
  h.items.forEach((it, i) => {
    const name = itemName(db, it), quals = it.qual ?? [];
    if (!isItem(db, it.e)) { say('item.unknown', 2086, `There is no item "${it.e}".`); return; }
    if (!o.basic && db.profileItems.has(it.e)) say('item.basic', 16634, `The ${name} exists only on its Basic Mode profile.`);
    if (!Number.isInteger(it.q) || it.q < 1) say('item.count', 2086, `The Hero carries ${it.q} of ${name}.`);
    if (quals.length > 1) say('item.qualities', 3738, `The ${name} has ${quals.length} Item Qualities, and one is the limit.`);
    for (const q of quals) { const no = qualityNo(db, it, q); if (no) say('item.quality', no.line, no.text); }
    if (!it.slot || it.slot === 'consumable') return;
    const place = g.slotOf(it), no = equipNo(db, h, it);
    if (it.slot === 'main' || it.slot === 'off' || it.slot === 'both') { if (hands[it.slot] !== undefined) say('hands', 3396, 'Two items are in the same hand.'); hands[it.slot] = i; if (no) say('equip', 2061, no); return; }
    if (no) say('equip', 2061, no);
    const want = place === 'ring' ? 'ring' : WEAR[place ?? ''];
    if (!want || (want === 'ring' ? !it.slot.startsWith('ring') : it.slot !== want)) say('place', 3388, `The ${name} cannot be worn there.`);
    if (places.has(it.slot)) say('place', 3388, `Two items are worn in one place: the ${name} is one of them.`);
    places.set(it.slot, i);
    if (isPermanent(db, it.e)) special++;
  });
  if (Object.keys(hands).length && !out.some((x) => x.code === 'equip')) { const no = handsNo(db, h, hands); if (no) say('hands', 3396, no); }
  for (const i of Object.values(hands)) if (isPermanent(db, h.items[i as number].e)) special++;
  if (special > PERMANENT_MAX) say('special', 3389, `${special} Permanent Special Items are equipped, and ${PERMANENT_MAX} are the limit.`);
  return out;
}
/** Goes through a made Hero again from the answers and the dice, and names what does not come out the same. */
export function retrace(db: Db, x: Built, gain: (db: Db, h: HeroRecord, a: Record<string, string[]>) => HeroRecord, f: Format = {}): string[] {
  let h = finish(db, x.draft, f).hero;
  for (const a of x.gains) h = gain(db, h, a);
  const same = (k: keyof HeroRecord, sort = false): boolean => { const n = (v: unknown): string => JSON.stringify(sort && Array.isArray(v) ? [...v].sort() : v ?? null); return n(h[k]) === n(x.hero[k]); };
  return [...(['anc', 'bg', 'cls', 'lvl', 'ab', 'hpMax', 'luckMax', 'picks', 'marks'] as const).filter((k) => !same(k)), ...(['talents', 'powers'] as const).filter((k) => !same(k, true))];
}
