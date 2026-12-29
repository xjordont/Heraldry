// The player's own Heroes and parties: how one is made, step by step, kept, opened again, and taken into a battle or a campaign. What is kept is
// how a Hero was made, never the finished numbers: the rules (src/setup) work those out each time, so a kept Hero is always a legal one.
import type { Chance, Ask, Draft, Hands, Want } from '../setup/create.ts';
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { Ability, ItemInst } from '../engine/types.ts';
import type { DraftMove } from '../campaign/types.ts';
import { gainAsks, gainLevel, gainNo, granted, MAX_LEVEL, type Answers } from '../setup/advance.ts';
import { answered, asks, check, choose, draft, dress, dueRolls, equipNo, finish, gear, handsNo, holds, isRare, itemName, missing, roll, SAVANT, settle, sheet, stack, type Fault, type Format, type Sheet } from '../setup/create.ts';
import { ABILITIES, printed, scores } from '../setup/heroes.ts';
import { bentOf, bestLeader, callings, category, checkParty, levelUp, lot, market, misfits, nameFor, PARTY_MAX, quickHero, quickParty, shop, type Bent, type Good, type Made, type Style } from '../setup/party.ts';
import { itemId, setTables, type Finished } from '../scenarios/data.ts';
import { faceFor, seats, type Someone } from './faces.ts';
import type { PartyPlan } from './plan.ts';

/** One thing in the market, as the player bought it. */
export type Thing = Pick<ItemInst, 'e' | 'qual' | 'plus'>;
/** What the player puts on by hand. What is not here is chosen by the rules of `dress`. `chest: null`: nothing is worn. */
export interface Wear { hands?: { main?: string; off?: string; both?: string }; chest?: string | null }
/** A Hero as it was made: the answers and the dice of Level 1, the answers for each later Level, and what was bought. */
export interface Making {
  v: 1; id: string; draft: Draft; lvl: number; gains: Answers[]; cart: Thing[]; wear?: Wear;
  /** The way of playing the class that suggestions follow. */
  calling?: string;
  /** What was rolled. A roll stands: the same thing is never rolled a second time for one Hero. */
  rolled: string[];
  /** Rolls that the player has chosen something else for. Whoever comes back to what the dice gave has the roll and its bonus again. */
  fell?: Partial<Record<Cast, Fallen>>;
  /** Matched play: rolls bring no bonuses (2142). */
  matched?: boolean;
  /** Art that stands for this Hero, as a miniature does (2034). */
  portrait?: string;
  at: number;
}
/** The categories of 6.5, and the scrolls of an Apprentice. */
export type Cast = 'anc' | 'bg' | 'cls' | 'pkg' | 'scrolls';
export interface Fallen { a: Record<string, string[]>; dice: Record<string, number[]> }
export interface OwnParty { id: string; name: string; heroes: string[]; leader: string | null; /** Bought from the pooled coins (3336). */ cart: { to: string; it: Thing }[]; wear: Record<string, Wear>; at: number }
export interface Roster { v: 1; heroes: Making[]; parties: OwnParty[] }
export const emptyRoster = (): Roster => ({ v: 1, heroes: [], parties: [] });
export const HEROES_MAX = 60;

const keyOf = (it: Pick<ItemInst, 'e' | 'qual' | 'plus'>): string => itemId(it as Finished);
const last = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
const got = (m: Making, k: string): string => m.draft.a[k]?.[0] ?? '';
const named = (d: Draft): Draft => (d.name.trim() ? d : { ...d, name: 'Nameless' });
const formatOf = (m: Making, matched?: boolean): Format => ({ matched: matched ?? !!m.matched });
/** The tables of prices are filled by whoever asks first. */
const priced = (db: Db): void => { if (!TOLD.has(db)) { setTables(db.raw as unknown as Parameters<typeof setTables>[0]); TOLD.add(db); } };
const TOLD = new WeakSet<Db>();

/* ---------------------------------------------------------------- one Hero */

export const start = (id: string, at = 0, matched = false): Making => ({ v: 1, id, draft: draft(id), lvl: 1, gains: [], cart: [], rolled: [], at, ...(matched ? { matched } : {}) });

export interface Look { /** Another Level than the Hero's own (3335). */ lvl?: number; matched?: boolean; /** Bought from the pool of a party. */ more?: readonly Thing[]; wear?: Wear }
export interface View {
  /** The Hero as far as it can be worked out: at Level 1 until the later Levels are answered, and null until Level 1 is. */
  hero: HeroRecord | null;
  sheet: Sheet | null;
  /** What is still to be answered, in sentences. Nothing means that the Hero is finished. */
  open: string[];
  /** Starting coins, and what is left of them. */
  purse: number; coins: number;
  /** Starting items that this Hero cannot equip (2063), at the Level that is looked at. What they have the scores for by then is theirs to equip (3336). */
  storage: ItemInst[];
  /** What was in the cart and is too dear now, by name. */
  dropped: string[];
  /** What the coins went on: first what stands on the Hero's own record, then what came out of the pool of a party. */
  spent: { name: string; price: number; pool?: true }[];
}
/** Which way of playing its class this Hero leans to: the one that has the most in common with the answers so far. */
export function callingOf(db: Db, m: Making): string | undefined {
  const cls = got(m, 'cls');
  if (!cls) return undefined;
  if (m.calling && callings(cls).some((c) => c.id === m.calling)) return m.calling;
  const mine = new Set(Object.values(m.draft.a).flat().concat(m.gains.flatMap((a) => Object.values(a).flat()))), who = got(m, 'anc') && got(m, 'bg') ? scores(db, { anc: got(m, 'anc'), bg: got(m, 'bg'), cls }) : [0, 0, 0, 0];
  let best: string | undefined, top = -99;
  for (const c of callings(cls)) {
    const b = bentOf(db, c.id), first = (l: readonly string[], n: number): number => l.reduce((s, x, i) => s + (mine.has(x) ? Math.max(1, n - i) : 0), 0);
    const v = first(b.pkg, 5) + first(b.general, 5) + first(b.novice, 4) + first(b.powers.flat(), 4) + first([...b.adept, ...b.master], 3) + 0.5 * who[ABILITIES.indexOf(b.pri[0])] + 0.2 * who[ABILITIES.indexOf(b.pri[1])];
    if (v > top) { top = v; best = c.id; }
  }
  return best;
}
export const bent = (db: Db, m: Making): Bent | undefined => { const c = callingOf(db, m); return c ? bentOf(db, c) : undefined; };
/** Hands and armour as the player wants them, where the Hero can and has them, and everything else as the rules put it on. */
export function outfit(db: Db, h: HeroRecord, want: Want, wear?: Wear): HeroRecord {
  const items = stack(h.items.map(({ slot: _, ...x }) => x)), bare = { ...h, items }, at = (k: string | undefined): number | undefined => { const i = items.findIndex((x) => keyOf(x) === k); return k === undefined || i < 0 ? undefined : i; };
  let hands: Hands | undefined;
  if (wear?.hands) {
    const w = wear.hands, x: Hands = { ...(w.both !== undefined ? { both: at(w.both) } : {}), ...(w.main !== undefined ? { main: at(w.main) } : {}), ...(w.off !== undefined ? { off: at(w.off) } : {}) };
    if (Object.values(x).every((i) => i !== undefined) && !handsNo(db, bare, x)) hands = x;
  }
  const out = dress(db, bare, want, hands);
  if (wear?.chest !== undefined) {
    const i = wear.chest === null ? -1 : out.items.findIndex((x) => !x.slot || x.slot === 'chest' ? keyOf(x) === wear.chest : false), ok = i >= 0 && !!gear(db).armour(out.items[i]) && !equipNo(db, out, out.items[i]);
    if (ok || wear.chest === null) { for (const x of out.items) if (x.slot === 'chest') delete x.slot; if (ok) out.items[i].slot = 'chest'; }
  }
  return out;
}
/** The Hero, worked out from how it was made. */
export function view(db: Db, m: Making, o: Look = {}): View {
  const f = formatOf(m, o.matched), open = missing(db, m.draft, f), out: View = { hero: null, sheet: null, open, purse: 0, coins: 0, storage: [], dropped: [], spent: [] };
  if (open.some((x) => x !== NO_NAME)) return out;
  priced(db);
  const b = finish(db, named(m.draft), f), lvl = o.lvl ?? m.lvl, b1 = bent(db, m), want = b1?.want ?? {};
  let h: HeroRecord = { ...b.hero, id: m.id, name: m.draft.name.trim() || 'Nameless', ...(m.portrait ? { portrait: m.portrait } : {}) };
  for (let n = 2; n <= lvl; n++) {
    let a = m.gains[n - 2] ?? {};
    // A Level that the player never made is made for them, always in the same way.
    if (n > m.lvl && gainNo(db, h, a)) a = levelUp(db, h, b1!.id, steady(`${m.id}/${n}`));
    const no = gainNo(db, h, a);
    if (no) { open.push(`Level ${n}: ${no}`); break; }
    h = gainLevel(db, h, a);
  }
  out.purse = out.coins = b.coins; out.storage = b.storage.filter((it) => equipNo(db, h, it));
  const back = b.storage.filter((it) => !out.storage.includes(it));
  const bought: ItemInst[] = [];
  for (const it of m.cart) { const p = lot(db, it); if (!p || p.price > out.coins) { out.dropped.push(itemName(db, it)); continue; } out.coins -= p.price; out.spent.push({ name: p.name, price: p.price }); bought.push(structuredClone(p.it)); }
  for (const it of o.more ?? []) { const p = lot(db, it); if (p) { out.spent.push({ name: p.name, price: p.price, pool: true }); bought.push(structuredClone(p.it)); } }
  out.hero = outfit(db, { ...h, items: [...h.items, ...back, ...bought] }, want, o.wear ?? m.wear);
  out.sheet = sheet(db, out.hero);
  return out;
}
const NO_NAME = 'Give the Hero a name.';
/** The same whole numbers for the same words, on every device. */
function steady(words: string): Chance {
  let a = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) a = Math.imul(a ^ words.charCodeAt(i), 0x01000193);
  return (n) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
}
/** Is nothing left to do? */
export const whole = (db: Db, m: Making): boolean => !view(db, m).open.length;
/** Every rule that the finished Hero breaks. A Hero made here breaks none, and a Hero from a file may. */
export function faults(db: Db, m: Making): Fault[] { const v = view(db, m); return v.hero ? check(db, v.hero, { fresh: true, matched: !!m.matched }) : []; }

/* ------------------------------------------------------------------ answers */

/** The questions of creation, in the order of 6.2. */
export function questions(db: Db, m: Making): Ask[] {
  const fell = fallen(m), l = asks(db, m.draft, formatOf(m)), gave = (k: Cast, q: string): string | undefined => fell[k]?.a[q]?.[0];
  return l.map((q) => {
    // The die gave this package, so it may hold what the Hero cannot equip (2063), also when the player comes back to it.
    if (q.id === 'pkg' && gave('pkg', 'pkg')) return { ...q, options: q.options.map((o) => (o.id === gave('pkg', 'pkg') ? { id: o.id, name: o.name } : o)) };
    // What was rolled from one list is not rolled again from another one (2130, 2506).
    const was = q.id === 'cls.list' ? fell.cls?.a['cls.talent'] && gave('cls', 'cls.list') : q.id === 'bg.apprentice' ? gave('scrolls', 'bg.apprentice') : undefined;
    return was ? { ...q, options: q.options.map((o) => (o.id === was ? o : { ...o, no: o.no ?? 'The dice have rolled on the other list already, and one roll is all that the book gives.' })) } : q;
  });
}
/** What hangs on each roll: its answers, and its dice. */
const HANGS: Record<Cast, string[]> = { anc: ['anc', 'anc.bonus', 'anc.keep'], bg: ['bg', 'bg.bonus'], cls: ['cls', 'cls.list', 'cls.talent'], pkg: ['pkg'], scrolls: ['bg.apprentice', 'scrolls'] };
const CASTS = Object.keys(HANGS) as Cast[], KEY: Record<Cast, string> = { anc: 'anc', bg: 'bg', cls: 'cls', pkg: 'pkg', scrolls: 'bg.apprentice' };
/** Every roll of this Hero with what it gave: those that stand, and those that the player has left. */
export function fallen(m: Making): Partial<Record<Cast, Fallen>> {
  const out = { ...m.fell }, some = <T>(o: Record<string, T>, l: string[]): Record<string, T> => Object.fromEntries(l.filter((k) => o[k]).map((k) => [k, o[k]]));
  for (const k of CASTS) if (m.draft.dice[k] && m.draft.a[KEY[k]]) out[k] = { a: some(m.draft.a, HANGS[k]), dice: some(m.draft.dice, HANGS[k]) };
  return out;
}
/** Keeps the rolls that this change leaves behind. */
function remember(was: Making, now: Making): Making { return CASTS.some((k) => was.draft.dice[k] && !now.draft.dice[k]) ? { ...now, fell: fallen(was) } : now; }
/** What the dice gave in a category, when the player has chosen something else since and may come back to it. */
export function leftRoll(db: Db, m: Making, k: 'anc' | 'bg' | 'cls' | 'pkg'): string | null {
  const id = m.draft.dice[k] ? undefined : m.fell?.[k]?.a[k]?.[0], o = id && questions(db, m).find((q) => q.id === k)?.options.find((x) => x.id === id);
  return o && !o.no ? o.id : null;
}
/** The questions of one later Level, or null while an earlier one is open. */
export function levelAsks(db: Db, m: Making, lvl: number): { before: HeroRecord; asks: Ask[]; gives: ReturnType<typeof granted> } | null {
  const v = view(db, { ...m, lvl: lvl - 1 });
  return v.hero && v.hero.lvl === lvl - 1 && lvl <= MAX_LEVEL ? { before: v.hero, asks: gainAsks(db, v.hero, m.gains[lvl - 2] ?? {}), gives: granted(db, v.hero) } : null;
}
/** Drops the answers for later Levels that no longer stand, and keeps the rest. */
function tidy(db: Db, m: Making): Making {
  const v0 = view(db, { ...m, lvl: 1 });
  if (!v0.hero || !m.gains.length) return m;
  let h = v0.hero;
  const gains: Answers[] = [];
  for (const raw of m.gains) {
    const a = keepLegal(db, h, raw ?? {});
    gains.push(a);
    if (gainNo(db, h, a)) { gains.push(...m.gains.slice(gains.length)); break; }
    h = gainLevel(db, h, a);
  }
  return { ...m, gains };
}
function keepLegal(db: Db, h: HeroRecord, raw: Answers): Answers {
  let a: Answers = {};
  for (let n = 0; n < 12; n++) {
    const q = gainAsks(db, h, a).find((x) => a[x.id] === undefined && raw[x.id]?.length);
    if (!q) break;
    a = { ...a, [q.id]: raw[q.id].filter((x) => q.options.some((o) => o.id === x && !o.no)).slice(0, q.need) };
  }
  for (const k of Object.keys(a)) if (!a[k].length) delete a[k];
  return a;
}
/** Answers a question of creation. Throws with the reason when the answer is not allowed. */
export function answer(db: Db, m: Making, id: string, ids: string[]): Making {
  const no = questions(db, m).find((q) => q.id === id)?.options.find((o) => ids.includes(o.id) && o.no)?.no;
  if (no) throw new Error(no);
  // Back to what the dice gave: the roll stands again, and its bonus with it.
  const cast = CASTS.find((k) => KEY[k] === id), back = cast && !m.draft.dice[cast] && ids.length === 1 && m.fell?.[cast]?.a[id]?.[0] === ids[0] ? m.fell[cast] : undefined;
  const next = remember(m, { ...m, draft: back ? settle(db, { ...m.draft, a: { ...m.draft.a, ...back.a }, dice: { ...m.draft.dice, ...back.dice } }, formatOf(m)) : choose(db, m.draft, id, ids, formatOf(m)) });
  if (id === 'cls' && got(m, 'cls') !== got(next, 'cls')) { delete next.calling; next.gains = []; next.cart = []; delete next.wear; }
  return tidy(db, next);
}
export function answerLevel(db: Db, m: Making, lvl: number, id: string, ids: string[]): Making {
  const x = levelAsks(db, m, lvl), q = x?.asks.find((y) => y.id === id);
  if (!x || !q) throw new Error(`Level ${lvl} does not ask that now.`);
  const no = ids.map((i) => q.options.find((o) => o.id === i)?.no).find(Boolean);
  if (no) throw new Error(no);
  if (ids.length > q.need) throw new Error(`Choose ${q.need} at most.`);
  const gains = Array.from({ length: Math.max(m.gains.length, lvl - 1) }, (_, i) => m.gains[i] ?? {});
  gains[lvl - 2] = keepLegal(db, x.before, { ...gains[lvl - 2], [id]: ids });
  return tidy(db, { ...m, gains });
}
export const setLevel = (m: Making, lvl: number): Making => ({ ...m, lvl: Math.min(MAX_LEVEL, Math.max(1, lvl)) });
export const setName = (m: Making, name: string): Making => ({ ...m, draft: { ...m.draft, name: name.slice(0, 40) } });
/** Matched play or not, as long as nothing was rolled: what a roll brings is settled when it falls. */
export const matchedNo = (m: Making): string | null => (m.rolled.length ? 'Something was rolled already, and the roll stands as it fell.' : null);
export function setMatched(m: Making, matched: boolean): Making { const no = matchedNo(m), { matched: _, ...rest } = m; if (no) throw new Error(no); return matched ? { ...rest, matched } : rest; }

/* --------------------------------------------------------------------- dice */

export type Rolled = 'anc' | 'bg' | 'cls' | 'pkg' | 'cls.talent' | 'scrolls';
/** Why this cannot be rolled, or null. */
export const rollNo = (m: Making, what: Rolled): string | null => (m.rolled.includes(what) ? 'This was rolled already, and one roll is all that the book gives.' : what === 'pkg' && !got(m, 'cls') ? 'Choose a class first.' : null);
/** Rolls a category of 6.5 with its bonus. The class takes the die that the player picked (2582). */
export function rollFor(db: Db, m: Making, what: Rolled, pick: Chance, die?: number): Making {
  const no = rollNo(m, what);
  if (no) throw new Error(no);
  const next: Making = remember(m, { ...m, draft: roll(db, m.draft, what, pick, { ...formatOf(m), ...(die ? { die } : {}) }), rolled: [...m.rolled, what] });
  if (what === 'cls' && got(m, 'cls') !== got(next, 'cls')) { delete next.calling; next.gains = []; next.cart = []; delete next.wear; }
  return tidy(db, next);
}
/** Rolls that a choice has made due. */
export const due = (m: Making): Rolled[] => dueRolls(m.draft, formatOf(m));
export interface Bonus { what: string; dice: number[]; text: string; ent?: string }
/** What the dice gave besides, in the words of the tables (2110 to 2140). Empty in matched play. */
export function bonuses(db: Db, m: Making): Bonus[] {
  const d = m.draft, h = db.heroTables, out: Bonus[] = [], anc = got(m, 'anc');
  if (m.matched) return out;
  if (d.dice.anc) {
    const row = h.randomAncestry.find((x) => x.anc === anc) ?? h.rareAncestry.find((x) => x.anc === anc), own = d.a['anc.bonus'] ?? [];
    if (row) out.push({ what: 'Random Ancestry Bonus', dice: d.dice['anc.bonus'] ?? [], text: `${row.bonus}${own.length ? `: ${own.map((e) => itemName(db, { e })).join(', ')}` : ''}.`, ...(own[0] ? { ent: own[0] } : {}) });
  }
  if (d.dice.bg && d.a['bg.bonus']) out.push({ what: 'Random Background Bonus', dice: d.dice['bg.bonus'] ?? [], text: `**+1 ${d.a['bg.bonus'][0]}**.` });
  if (d.dice.cls && d.a['cls.talent']) out.push({ what: 'Random Class Bonus', dice: d.dice['cls.talent'] ?? [], text: `**${db.talents.get(d.a['cls.talent'][0]).name}**.`, ent: d.a['cls.talent'][0] });
  if (d.dice.pkg) out.push({ what: 'Random Starting Package Bonus', dice: [], text: `**+${h.randomPackage.coins}c**.` });
  return out;
}

/** What a Special Rule does, for one line of a list: its first sentence, and with a roll also what the roll brings. */
export function ruleInShort(rule: string): string {
  const l = rule.split(/(?<=[.])\s+/);
  let n = 1;
  while (/^On \**\d/.test(l[n] ?? '')) n++;
  return l.slice(0, n).join(' ');
}

/* ------------------------------------------------------------- Choose for me */

/** Classes that these scores carry best, the best first. */
function classesFor(db: Db, anc: string, bg: string): string[] {
  const v = new Map<string, number>();
  for (const c of callings()) { const b = bentOf(db, c.id), ab = scores(db, { anc, bg, cls: c.cls, picks: { 'anc.human.versatile': b.pri[0] } }), n = 2 * ab[ABILITIES.indexOf(b.pri[0])] + ab[ABILITIES.indexOf(b.pri[1])] * 0.8; if (n > (v.get(c.cls) ?? -99)) v.set(c.cls, n); }
  return [...v].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}
/** The answers that suit this Hero, the best first. Only legal ones, and none that does nothing for them. `lvl`: a question of that Level. */
export function advise(db: Db, m: Making, q: Ask, lvl = 1, rough = false): string[] {
  const b = bent(db, m), ok = (l: readonly string[]): string[] => [...new Set(l)].filter((x) => q.options.some((o) => o.id === x && !o.no)), rest = q.options.filter((o) => !o.no).map((o) => o.id);
  if (q.id === 'cls') return got(m, 'anc') && got(m, 'bg') ? ok(classesFor(db, got(m, 'anc'), got(m, 'bg'))) : [];
  if (!b) return [];
  // Before the package is chosen nobody knows what they will hold, so it is tried with the one that this calling takes first.
  const like = lvl > 1 || rough || !/^(?:general|talent|gen\.weapon-specialist|pkg)$/.test(q.id) ? m : filled(db, m), now = lvl > 1 ? levelAsks(db, m, lvl)?.before : view(db, like).hero, mine = lvl > 1 ? q.picked : like.draft.a[q.id] ?? q.picked, useful = (l: string[]): string[] => {
    if (!now) return l;
    const bare = { ...now, talents: now.talents.filter((t) => !mine.includes(t)) }, was = misfits(db, bare).length;
    const fits = (t: string): boolean => misfits(db, { ...bare, talents: [...bare.talents, t], picks: { ...bare.picks, ...(t === SPECIAL ? { [t]: category(db, now) } : {}) } }).length <= was, fit = l.filter(fits);
    // Rather anything else that works than something that does nothing.
    const other = fit.length ? fit : rest.filter(fits);
    return other.length ? other : l;
  };
  const tiers = [...b.powers].reverse().flat();
  switch (q.id) {
    case 'anc.human.versatile': case 'cls.list': case 'scores': return ok(b.pri);
    case 'anc.deep-elf.deep-elf-magic': return ok([...b.powers[0].map(last), 'mage-armour', 'phase-step', 'arcane-snare']);
    case 'powers': return ok(b.powers[0]);
    case SAVANT: return ok(b.powers[0]);
    case 'learn': case 'swap.in': return ok(tiers);
    case 'general': return useful(ok(b.general));
    case 'talent': return useful(ok([...b.novice, ...b.adept, ...b.master]));
    case 'choice': return ok(lvl === 6 ? ['general', 'scores'] : ['scores', 'general']);
    case 'gen.weapon-specialist': return now ? ok([category(db, now)]) : [];
    case 'pkg': {
      // The package of the die may hold what the Hero cannot equip (2063). It stays open, but nobody would be advised to choose it.
      const { pkg: _, ...dice } = m.draft.dice, own = asks(db, { ...m.draft, dice }, formatOf(m)).find((x) => x.id === 'pkg')!.options, l = ok(b.pkg).filter((x) => !own.find((o) => o.id === x)?.no);
      if (rough || !now) return l;
      const odd = new Map(l.map((x) => { const h = view(db, filled(db, { ...m, draft: choose(db, m.draft, 'pkg', [x], formatOf(m)) })).hero; return [x, h ? misfits(db, h).length : 99]; })), least = Math.min(...odd.values());
      return l.filter((x) => odd.get(x) === least);
    }
    case 'bg.artisan': case 'anc.item': return [...rest].sort((x, y) => Number(/:wpn/.test(y)) - Number(/:wpn/.test(x)));
    default: return [];
  }
}
const SPECIAL = 'gen.weapon-specialist';
/** The Hero with every open question of Level 1 answered in the likeliest way: only to see what would fit. */
function filled(db: Db, m0: Making): Making {
  let m = m0;
  for (let n = 0; n < 40; n++) {
    const l = questions(db, m).filter((x) => !x.wait && !answered(x)), q = l.find((x) => x.id !== SPECIAL) ?? l[0];
    if (!q) break;
    const free = q.options.filter((o) => !o.no).map((o) => o.id), ids = [...new Set([...q.picked, ...advise(db, m, q, 1, true), ...free])].filter((x) => free.includes(x)).slice(0, q.need);
    if (ids.length < q.need) break;
    try { m = { ...m, draft: choose(db, m.draft, q.id, ids, formatOf(m)) }; } catch { break; }
  }
  return m;
}
const some = (l: readonly string[], pick: Chance): string | undefined => l[Math.min(l.length - 1, [0, 0, 0, 1, 1, 2][pick(6)])];
/** Answers one question the way somebody would who knows the rules. */
export function answerFor(db: Db, m: Making, q: Ask, pick: Chance, lvl = 1): string[] {
  const free = q.options.filter((o) => !o.no).map((o) => o.id);
  if (q.id === 'anc' || q.id === 'bg' || q.id === 'cls') {
    const is = (k: string): string | undefined => (q.id === k ? undefined : got(m, k) || undefined), x = quickHero(db, pick, { lvl: 1, save: true, anc: is('anc'), bg: is('bg'), cls: is('cls') });
    return [x.draft.a[q.id][0]].filter((y) => free.includes(y));
  }
  if (q.min === 0) return [];
  const out = q.picked.filter((x) => free.includes(x)).slice(0, q.need), l = advise(db, m, q, lvl);
  while (out.length < q.need) {
    const x = some(l.filter((y) => !out.includes(y)), pick) ?? ((r) => (r.length ? r[pick(r.length)] : undefined))(free.filter((y) => !out.includes(y)));
    if (!x) break;
    out.push(x);
  }
  return out;
}
/** Answers everything that is still open, up to and including this question if one is named. What the player chose stays. */
export function chooseRest(db: Db, m0: Making, pick: Chance, only?: (q: Ask, lvl: number) => boolean): Making {
  let m = m0;
  for (let n = 0; n < 60; n++) {
    const d = due(m)[0];
    if (d) { m = { ...rollFor(db, { ...m, rolled: m.rolled.filter((x) => x !== d) }, d, pick) }; continue; }
    // The package first, where it is asked with the others: the Talents are chosen for what the Hero holds.
    const l = questions(db, m).filter((x) => !x.wait && !answered(x) && (!only || only(x, 1))), q = l.find((x) => x.id === 'pkg') ?? l[0];
    if (!q) break;
    m = answer(db, m, q.id, answerFor(db, m, q, pick));
  }
  if (questions(db, m).some((q) => !answered(q))) return m;
  for (let lvl = 2; lvl <= m.lvl; lvl++) for (let n = 0; n < 20; n++) {
    const x = levelAsks(db, m, lvl), q = x?.asks.find((y) => !answered(y) && (!only || only(y, lvl)));
    if (!x || !q) break;
    // A Level that nobody has touched is played by the builder as a whole.
    if (!only && !Object.keys(m.gains[lvl - 2] ?? {}).length) { const gains = [...m.gains]; while (gains.length < lvl - 1) gains.push({}); gains[lvl - 2] = levelUp(db, x.before, callingOf(db, m)!, pick); m = { ...m, gains }; continue; }
    m = answerLevel(db, m, lvl, q.id, answerFor(db, m, q, pick, lvl));
  }
  return m;
}
export const giveName = (db: Db, m: Making, pick: Chance, not: readonly string[] = []): Making => setName(m, nameFor(db, got(m, 'anc') || 'anc.human', pick, not));

/* ---------------------------------------------------------------- equipment */

/** What a Hero does with what is in their hands and on their body. `dmg`: about the average of one attack, quick to work out, to compare hundreds of things by. What a player reads comes from the engine (src/ui/arms.ts), which knows every trait. */
export interface Gist { dmg: number; av: number; shield: number; spd: number; hp: number; dex: number }
export function gist(db: Db, h: HeroRecord): Gist {
  const g = gear(db), s = sheet(db, h), of = (slot: string): ItemInst | undefined => h.items.find((x) => x.slot === slot), it = of('both') ?? of('main') ?? of('off'), w = it && g.weapon(it), arm = of('chest') && g.armour(of('chest')!), sh = [of('off'), of('main')].map((x) => x && g.shield(x)).find(Boolean);
  let dmg = 0;
  if (w && (w.dice.length || w.flat.length)) {
    const two = !!of('both'), dice = two && w.dice2 ? w.dice2 : w.dice, flat = two && w.flat2 ? w.flat2 : w.flat, agile = w.traits.includes('finesse') || w.traits.includes('ranged');
    const base = dice.flatMap((d) => Array.from({ length: d.n }, () => d.sides)), plus = flat.reduce((n, f) => n + f.n, 0) + (agile ? s.ab[1] : s.ab[0]) + w.plus;
    // Martial Supremacy gives one more base damage die from Level 4 (2725).
    if (h.lvl >= 4 && db.classes.get(h.cls).archetype !== 'Caster' && dice[0]) base.push(dice[0].sides);
    // A die that explodes again and again: its mean, times d / (d - 1). All 1s deal nothing.
    dmg = base.reduce((n, d) => n + (((d + 1) / 2) * d) / (d - 1), plus) - (base.length ? base.reduce((n, d) => n / d, 1) * Math.max(0, base.length + plus) : 0);
  }
  const mean = (a: { ad: number; adFlat: number; av: number } | null | undefined): number => (a ? (a.ad ? (a.ad + 1) / 2 : 0) + a.adFlat + a.av : 0);
  return { dmg: Math.max(0, dmg), av: mean(arm), shield: mean(sh), spd: s.spd, hp: s.hp, dex: Math.min(0, (arm?.dexPen ?? 0) + (sh?.dexPen ?? 0)) };
}
export interface Offer { good: Good; key: string; /** Why it cannot be bought now. */ no?: string; /** Bought, but never equipped by this Hero. */ unfit?: string; /** What changes when it is bought and put on. */ was: Gist; then: Gist; worn: boolean; /** It would be held in both hands. */ both?: boolean; v: number }
const HAND = /^(wpn|arm|shd)\./;
/** Everything for sale, with what it would change for this Hero. `coins`: what may be spent. */
export function offers(db: Db, h: HeroRecord, want: Want, coins: number, goods: readonly Good[] = market(db)): Offer[] {
  const was = gist(db, h), own = new Set(h.items.map(keyOf));
  return goods.map((good) => {
    const it = good.it, unfit = HAND.test(it.e) ? equipNo(db, h, it) ?? undefined : undefined, no = good.price > coins ? `It costs ${good.price}c, and ${coins}c ${coins === 1 ? 'is' : 'are'} left.` : undefined;
    let then = was, worn = false, both = false;
    if (HAND.test(it.e) && !unfit && !own.has(keyOf(it))) {
      const y = outfit(db, { ...h, items: [...h.items.map((x) => ({ ...x })), structuredClone(it)] }, want);
      worn = y.items.some((x) => x.slot && keyOf(x) === keyOf(it));
      if (worn) { then = gist(db, y); both = y.items.some((x) => x.slot === 'both' && keyOf(x) === keyOf(it)); }
    }
    const gain = (then.dmg - was.dmg) * (want.fights ? 1 : 0.35) + (then.av - was.av) * 1.3 + (then.shield - was.shield) * 0.6 + (then.spd - was.spd) * 0.35;
    return { good, key: keyOf(it), was, then, worn, ...(both ? { both } : {}), v: worn ? gain / Math.sqrt(Math.max(1, good.price)) : 0, ...(no ? { no } : {}), ...(unfit ? { unfit } : {}) };
  });
}
/** Three sensible purchases: the best for the hands or the body, one of another kind, and something to drink or bind. */
export function sensible(l: readonly Offer[], h: HeroRecord): Offer[] {
  const can = l.filter((x) => !x.no && !x.unfit && x.good.price > 0), out: Offer[] = [], kind = (x: Offer): string => x.good.it.e.slice(0, 3), has = (e: string): boolean => h.items.some((i) => i.e === e);
  for (const x of can.filter((y) => y.worn && y.v > 0.5).sort((a, b) => b.v - a.v)) if (out.length < 2 && !out.some((y) => kind(y) === kind(x))) out.push(x);
  for (const e of ['pot.t1.healing-potion', 'gear.bandages', 'psn.t1.basic-venom', 'gear.rope', 'gear.caltrops']) { const x = can.find((y) => y.good.it.e === e); if (out.length < 3 && x && !has(e)) out.push(x); }
  return out;
}
export const thing = (it: ItemInst): Thing => ({ e: it.e, ...(it.qual?.length ? { qual: [...it.qual] } : {}), ...(it.plus ? { plus: it.plus } : {}) });
export function buyThing(db: Db, m: Making, it: Thing): Making {
  priced(db);
  const p = lot(db, it), left = view(db, m).coins;
  if (!p) throw new Error(`${itemName(db, it)} is not for sale.`);
  if (p.price > left) throw new Error(`${p.name} costs ${p.price}c, and ${left}c ${left === 1 ? 'is' : 'are'} left.`);
  return { ...m, cart: [...m.cart, thing(p.it)], ...worn(m, it) };
}
/** Something new for the hands or the body: what was set by hand there gives way to what suits best. */
function worn(m: Making, it: Thing): { wear?: Wear } {
  if (!m.wear) return {};
  const w = { ...m.wear };
  if (/^arm\./.test(it.e)) delete w.chest; else if (/^(wpn|shd)\./.test(it.e)) delete w.hands;
  return { wear: w };
}
export function giveBack(m: Making, key: string): Making { const i = m.cart.map(keyOf).lastIndexOf(key); return i < 0 ? m : { ...m, cart: m.cart.filter((_, n) => n !== i) }; }
export interface Grip { hands: NonNullable<Wear['hands']>; name: string; gist: Gist; on: boolean; stops: boolean }
const nameHands = (db: Db, h: HeroRecord, x: Hands): string => { const n = (i: number): string => itemName(db, h.items[i]); return x.both !== undefined ? `${n(x.both)}, in both hands` : [x.main, x.off].filter((i): i is number => i !== undefined).map(n).join(' and ') || 'Nothing'; };
/** Every way to fill the hands with what this Hero carries, the best first (3396). */
export function grips(db: Db, h: HeroRecord, want: Want): Grip[] {
  const items = stack(h.items.map(({ slot: _, ...x }) => x)), bare = { ...h, items }, chest = h.items.find((x) => x.slot === 'chest'), key = (i: number | undefined): string | undefined => (i === undefined ? undefined : keyOf(items[i])), seen = new Set<string>(), out: Grip[] = [];
  const now = JSON.stringify(['both', 'main', 'off'].map((s) => { const x = h.items.find((i) => i.slot === s); return x ? keyOf(x) : null; }));
  for (const { x } of holds(db, bare, want)) {
    const k = [key(x.both) ?? null, key(x.main) ?? null, key(x.off) ?? null], id = JSON.stringify(k), twin = JSON.stringify([k[0], k[2], k[1]]);
    if (seen.has(id) || (seen.has(twin) && k[1] && k[2] && gear(db).weapon(items[x.main!]) && gear(db).weapon(items[x.off!]))) continue;
    seen.add(id);
    const hands = { ...(k[0] ? { both: k[0] } : {}), ...(k[1] ? { main: k[1] } : {}), ...(k[2] ? { off: k[2] } : {}) }, y = outfit(db, h, want, { hands, chest: chest ? keyOf(chest) : null });
    out.push({ hands, name: nameHands(db, bare, x), gist: gist(db, y), on: id === now, stops: [x.both, x.main, x.off].some((i) => i !== undefined && !!stops(db, h, items[i])) });
  }
  return out;
}
const stops = (db: Db, h: HeroRecord, it: ItemInst): boolean => { const t = db.classes.get(h.cls).powers?.trad, g = gear(db), w = g.weapon(it), a = g.armour(it), s = g.shield(it); return !!t && ((/^(arcane|druidic|sorcery)$/.test(t) && !!a?.castMetal) || (/^(arcane|druidic)$/.test(t) && ((!!w?.metal && !w.traits.includes('elven')) || !!s?.metal))); };
/** Spends the coins that are left the way the builder does. */
export function shopFor(db: Db, m: Making, pick: Chance): Making {
  priced(db);
  const v = view(db, m), b = bent(db, m);
  if (!v.hero || !b) return m;
  const made = { hero: structuredClone(v.hero), want: b.want, roles: b.roles, bought: [] as never[] } as unknown as Made, left = shop(db, [made], v.coins, pick).coins;
  const { wear: _, ...rest } = m;
  return left === v.coins && made.hero.items.length === v.hero.items.length ? m : { ...rest, cart: [...m.cart, ...lotsBetween(db, v.hero.items, made.hero.items)] };
}
/** What was bought between two states of an Inventory. */
function lotsBetween(db: Db, was: readonly ItemInst[], now: readonly ItemInst[]): Thing[] {
  const n = new Map<string, { it: ItemInst; q: number }>();
  for (const x of now) { const k = keyOf(x), y = n.get(k); if (y) y.q += x.q; else n.set(k, { it: x, q: x.q }); }
  for (const x of was) { const y = n.get(keyOf(x)); if (y) y.q -= x.q; }
  return [...n.values()].flatMap(({ it, q }) => { const p = q > 0 ? lot(db, it) : null; return p ? Array.from({ length: Math.round(q / p.it.q) }, () => thing(p.it)) : []; });
}
const wearOf = (h: HeroRecord): Wear => { const at = (s: string): string | undefined => { const x = h.items.find((i) => i.slot === s); return x && keyOf(x); }, hands: NonNullable<Wear['hands']> = {}; for (const k of ['main', 'off', 'both'] as const) { const x = at(k); if (x) hands[k] = x; } return { hands, chest: at('chest') ?? null }; };

/* ------------------------------------------------------------ whole Heroes */

/** A Hero of the automatic builder as if the player had made it. */
export function fromMade(db: Db, x: Made, id: string, at: number): Making {
  priced(db);
  const base: Making = { v: 1, id, draft: { ...x.draft, id, name: x.hero.name }, lvl: x.hero.lvl, gains: x.gains, cart: [], calling: x.calling, rolled: [], at };
  return { ...base, cart: lotsBetween(db, (view(db, base).hero ?? finish(db, base.draft).hero).items, x.hero.items), wear: wearOf(x.hero) };
}
/** A Hero built by somebody who knows the rules. */
export const dealHero = (db: Db, pick: Chance, id: string, at: number, o: { lvl?: number; cls?: string; not?: string[] } = {}): Making => fromMade(db, quickHero(db, pick, { lvl: o.lvl ?? 1, ...(o.cls ? { cls: o.cls } : {}), ...(o.not ? { not: o.not } : {}) }), id, at);
/** A Hero by the dice of 6.5: ancestry, background, class, and package are rolled with their bonuses, and what the book leaves to the player is chosen to suit. */
export function rollHero(db: Db, pick: Chance, id: string, at: number, o: { lvl?: number; die?: number; matched?: boolean; not?: string[] } = {}): Making {
  let m = setLevel(start(id, at, o.matched), o.lvl ?? 1);
  for (const x of ['anc', 'bg', 'cls'] as const) m = rollFor(db, m, x, pick, x === 'cls' ? o.die ?? 12 : undefined);
  m = chooseRest(db, m, pick, (q) => q.id !== 'pkg');
  m = rollFor(db, m, 'pkg', pick);
  return shopFor(db, chooseRest(db, giveName(db, m, pick, o.not), pick), pick);
}
/** The 24 Heroes of Basic Mode, in the order of the book. */
export const readyMade = (db: Db): string[] => (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id).filter((x) => x.startsWith('hero.basic.'));
/** A new Hero with the choices of a printed one. The profile stands outside the rules of chapter 6 in places (16634), so what they do not allow is left open. */
export function likePrinted(db: Db, hero: string, id: string, at: number): Making {
  const h = printed(db, hero);
  let m = setName(start(id, at), h.name);
  const put = (k: string, ids: string[]): void => { try { m = answer(db, m, k, ids); } catch { /* stays open */ } }, tal = h.talents.map((t) => db.talents.get(t));
  put('anc', [h.anc]); put('bg', [h.bg]); put('cls', [h.cls]);
  for (const [k, v] of Object.entries(h.picks ?? {})) if (k.startsWith('anc.')) { const q = questions(db, m).find((x) => x.id === k), o = q?.options.find((x) => x.id === v || last(x.id) === last(v)); if (o) put(k, [o.id]); }
  const own = h.powers.filter((p) => db.powers.has(p) && db.powers.get(p).tier === 1), q = questions(db, m).find((x) => x.id === 'powers');
  if (q) put('powers', own.filter((p) => q.options.some((o) => o.id === p && !o.no)).slice(0, q.need));
  for (const t of tal) put(t.cls ? 'talent' : 'general', [t.id]);
  for (const t of h.talents) if (h.picks?.[t]) put(t, [h.picks[t]]);
  if (h.talents.includes(SAVANT)) put(SAVANT, own.filter((p) => !m.draft.a.powers?.includes(p)).slice(0, 2));
  const keys = new Set(h.items.map((x) => x.e)), pkgs = db.packages.all.filter((p) => p.cls === h.cls).map((p) => ({ p, n: p.items.filter((x) => keys.has(x.e)).length / p.items.length })).sort((a, b) => b.n - a.n);
  if (pkgs[0]?.n === 1) put('pkg', [pkgs[0].p.id]);
  return { ...m, portrait: hero };
}

/* ------------------------------------------------------------------ parties */

const hasItem = (h: HeroRecord, k: string | undefined): boolean => k === undefined || h.items.some((x) => keyOf(x) === k);
/** A whole party of the automatic builder: a sensible mix, one rare ancestry at most, and the pooled coins spent (6.17). */
export function dealParty(db: Db, pick: Chance, name: string, ids: (n: number) => string, at: number, o: { size: number; lvl: number; style?: Style; not?: string[] }): { heroes: Making[]; party: OwnParty } {
  const x = quickParty(db, pick, { size: o.size, lvl: o.lvl, ...(o.style ? { style: o.style } : {}), ...(o.not ? { not: o.not } : {}) }), party: OwnParty = { id: ids(o.size), name, heroes: [], leader: null, cart: [], wear: {}, at };
  const heroes = x.made.map((y, i) => {
    let m = fromMade(db, y, ids(i), at);
    party.heroes.push(m.id); party.wear[m.id] = m.wear!;
    // What one Hero could not pay alone came out of the pool.
    for (let v = view(db, m); v.dropped.length && m.cart.length; v = view(db, m)) { const it = m.cart[m.cart.length - 1]; party.cart.push({ to: m.id, it }); m = { ...m, cart: m.cart.slice(0, -1) }; }
    const alone = view(db, { ...m, wear: undefined }).hero!, w = m.wear!;
    if (![w.hands?.main, w.hands?.off, w.hands?.both, w.chest ?? undefined].every((k) => hasItem(alone, k))) { const { wear: _, ...rest } = m; m = rest; }
    return m;
  });
  party.leader = heroes[x.leader].id;
  return { heroes, party };
}
export interface Member { m: Making; v: View; /** Raised or lowered to the Level of the party. */ from?: number }
export interface PartyView { members: Member[]; lvl: number; leader: number; /** All starting coins together, and what is left of them (3336). */ pool: number; left: number; faults: string[] }
/** The party at one Level: the highest of its Heroes, unless another one is asked for. */
export function partyView(db: Db, r: Roster, p: OwnParty, o: { lvl?: number; matched?: boolean } = {}): PartyView {
  const own = p.heroes.map((id) => r.heroes.find((m) => m.id === id)).filter((m): m is Making => !!m), lvl = o.lvl ?? Math.max(1, ...own.map((m) => m.lvl));
  let left = own.reduce((s, m) => s + view(db, m, { lvl, ...(o.matched ? { matched: true } : {}) }).coins, 0);
  const pool = own.reduce((s, m) => s + view(db, m, { lvl, ...(o.matched ? { matched: true } : {}) }).purse, 0), more = new Map<string, Thing[]>();
  priced(db);
  for (const x of p.cart) { const good = lot(db, x.it); if (!good || good.price > left || !p.heroes.includes(x.to)) continue; left -= good.price; more.set(x.to, [...(more.get(x.to) ?? []), x.it]); }
  const members = own.map((m): Member => ({ m, v: view(db, m, { lvl, ...(o.matched ? { matched: true } : {}), ...(more.has(m.id) ? { more: more.get(m.id)! } : {}), ...(p.wear[m.id] ? { wear: p.wear[m.id] } : {}) }), ...(m.lvl !== lvl ? { from: m.lvl } : {}) }));
  const heroes = members.map((x) => x.v.hero).filter((h): h is HeroRecord => !!h), at = heroes.findIndex((h) => h.id === p.leader), leader = at >= 0 ? at : bestLeader(db, heroes);
  const faults = heroes.length === own.length ? checkParty(db, heroes, leader, { fresh: true, ...(o.matched ? { matched: true } : {}), lvl }).map((f) => f.text) : members.filter((x) => !x.v.hero).map((x) => `${x.m.draft.name || 'A Hero'} is not finished.`);
  return { members, lvl, leader, pool, left, faults: own.length ? faults : ['The party has no Heroes yet.'] };
}
/** What each Hero of the roster is shown as: whoever was made first keeps their face when others come. */
export function rosterFaces(r: Roster): Map<string, string> {
  let out = SEEN.get(r);
  if (!out) SEEN.set(r, out = seats([...r.heroes].reverse().map(someone)));
  return out;
}
const SEEN = new WeakMap<Roster, Map<string, string>>();
const someone = (m: Making): Someone => ({ id: m.id, cls: got(m, 'cls'), anc: got(m, 'anc'), ...(m.portrait ? { portrait: m.portrait } : {}) });
/** The same for a Hero who may not be in the roster yet, and for one who is being changed. Before there is an ancestry or a class, nobody. */
export function faceIn(r: Roster | null, m: Making): string | undefined {
  const was = r?.heroes.find((x) => x.id === m.id), x = someone(m);
  if (r && was && got(was, 'anc') === x.anc && got(was, 'cls') === x.cls && was.portrait === m.portrait) return rosterFaces(r).get(m.id);
  return faceFor(x, new Set(r ? [...rosterFaces(r)].filter(([id]) => id !== m.id).map(([, p]) => p) : []));
}
/** The faces of one party. A large roster has more Heroes of one ancestry than there are faces, but no two of a party look alike unless the player chose so. */
export function partyFaces(r: Roster, heroes: readonly Making[]): Map<string, string> {
  const all = rosterFaces(r), once = new Set(heroes.flatMap((m) => m.portrait ?? []));
  return seats(heroes.map((m) => { const p = all.get(m.id), x = someone(m); if (m.portrait || !p || once.has(p)) return x; once.add(p); return { ...x, portrait: p }; }));
}
/** A party ready for a battle, at the Level that both sides agreed on. Throws with the reason when it may not take the field. */
export function takeParty(db: Db, r: Roster, p: OwnParty, o: { lvl?: number; matched?: boolean } = {}): PartyPlan {
  const x = partyView(db, r, p, o);
  if (x.faults.length) throw new Error(x.faults[0]);
  const faces = partyFaces(r, x.members.map((y) => y.m));
  return { name: p.name, heroes: x.members.map((y) => ({ ...y.v.hero!, ...(faces.has(y.m.id) ? { portrait: faces.get(y.m.id)! } : {}) })), leader: x.leader };
}
/** Why this Hero may not join, or null. */
export function joinNo(db: Db, r: Roster, heroes: readonly string[], id: string): string | null {
  const m = r.heroes.find((x) => x.id === id);
  if (!m) return 'This Hero is not in the roster.';
  if (heroes.includes(id)) return null;
  if (heroes.length >= PARTY_MAX) return `A party has ${PARTY_MAX} Heroes at most.`;
  const other = heroes.map((x) => r.heroes.find((y) => y.id === x)).find((x) => x && isRare(db, got(x, 'anc')));
  return other && isRare(db, got(m, 'anc')) ? `Only one Hero of a party may have a rare ancestry, and ${other.draft.name} has one.` : null;
}

/* ----------------------------------------------------------------- campaign */

/** Why this Hero cannot be created again in a campaign, or null. A campaign begins at Level 1 (15078), and so does a recruit (15225). */
export function campaignNo(db: Db, m: Making, o: { rare?: boolean } = {}): string | null {
  if (o.rare && isRare(db, got(m, 'anc'))) return 'The starting Roster may hold only one Hero with a rare ancestry.';
  const v = view(db, plainly(m), { lvl: 1 });
  return v.open.length ? v.open[0] : null;
}
/** The Hero with every rolled answer chosen instead: dice that fell outside of the campaign give nothing in it. */
const plainly = (m: Making): Making => ({ ...m, matched: true });
/** What leaves a Hero behind when a campaign begins, in sentences. */
export function campaignNotes(m: Making): string[] {
  return [...(m.lvl > 1 ? [`A new campaign begins at Level 1, so ${m.draft.name} joins as they were then.`] : []), ...(m.cart.length ? ['Starting coins go to the Treasury, so what was bought stays behind.'] : []), ...(!m.matched && Object.keys(m.draft.dice).some((k) => k !== 'scrolls') ? ['Dice rolled outside of the campaign bring no bonuses.'] : [])];
}
/** The moves that create this Hero in the campaign's own creation step (src/campaign/setup.ts). `d` and `f` are what the campaign asks with. The scrolls of an Apprentice are rolled there. */
export function campaignMoves(db: Db, m: Making, d0: Draft, f: Format): DraftMove[] {
  const out: DraftMove[] = [];
  let d = d0;
  for (let n = 0; n < 40; n++) {
    if (dueRolls(d, f).includes('scrolls')) { out.push({ roll: 'scrolls' }); d = roll(db, d, 'scrolls', () => 0, f); continue; }
    const q = asks(db, d, f).find((x) => !x.wait && !answered(x));
    if (!q) break;
    const free = (x: string): boolean => q.options.some((o) => o.id === x && !o.no), mine = (m.draft.a[q.id] ?? []).filter(free).slice(0, q.need), ids = mine.length === q.need ? mine : [...mine, ...q.options.filter((o) => !o.no && !mine.includes(o.id)).map((o) => o.id)].slice(0, q.need);
    if (q.id === 'anc' && !mine.length) throw new Error(q.options.find((o) => o.id === got(m, 'anc'))?.no ?? 'This Hero cannot join.');
    out.push({ set: q.id, ids }); d = choose(db, d, q.id, ids, f);
  }
  return [...out, { name: m.draft.name, ...(m.portrait ? { portrait: m.portrait } : {}) }, { done: true }];
}

/* ------------------------------------------------------------------ keeping */

export const putHero = (r: Roster, m: Making): Roster => ({ ...r, heroes: r.heroes.some((x) => x.id === m.id) ? r.heroes.map((x) => (x.id === m.id ? m : x)) : [m, ...r.heroes] });
export const dropHero = (r: Roster, id: string): Roster => ({ ...r, heroes: r.heroes.filter((x) => x.id !== id), parties: r.parties.map((p) => (p.heroes.includes(id) ? { ...p, heroes: p.heroes.filter((x) => x !== id), leader: p.leader === id ? null : p.leader, cart: p.cart.filter((x) => x.to !== id) } : p)) });
export const putParty = (r: Roster, p: OwnParty): Roster => ({ ...r, parties: r.parties.some((x) => x.id === p.id) ? r.parties.map((x) => (x.id === p.id ? p : x)) : [p, ...r.parties] });
export const dropParty = (r: Roster, id: string): Roster => ({ ...r, parties: r.parties.filter((x) => x.id !== id) });
const twin = (name: string, taken: readonly string[]): string => { const base = name.replace(/ \d+$/, ''); for (let n = 2; ; n++) { const x = `${base.slice(0, 36)} ${n}`; if (!taken.includes(x)) return x; } };
export function copyHero(r: Roster, id: string, next: string, at: number): Roster { const m = r.heroes.find((x) => x.id === id); return m ? putHero(r, setName({ ...structuredClone(m), id: next, draft: { ...structuredClone(m.draft), id: next }, at }, twin(m.draft.name, r.heroes.map((x) => x.draft.name)))) : r; }
export const noteOf = (r: Roster): string => { const n = r.heroes.length, p = r.parties.length; return `${n} ${n === 1 ? 'Hero' : 'Heroes'}${p ? `, ${p} ${p === 1 ? 'party' : 'parties'}` : ''}`; };
/** Part of a roster, for a file. */
export function pack(r: Roster, o: { hero?: string; party?: string }): Roster {
  if (o.hero) return { v: 1, heroes: r.heroes.filter((x) => x.id === o.hero), parties: [] };
  const p = r.parties.find((x) => x.id === o.party);
  return p ? { v: 1, heroes: r.heroes.filter((x) => p.heroes.includes(x.id)), parties: [p] } : r;
}
type Loose = Record<string, unknown>;
const obj = (x: unknown): x is Loose => !!x && typeof x === 'object' && !Array.isArray(x), words = (x: unknown): x is string[] => Array.isArray(x) && x.every((y) => typeof y === 'string'), lists = (x: unknown): boolean => obj(x) && Object.values(x).every(words);
const isThing = (x: unknown): boolean => obj(x) && typeof x.e === 'string' && (x.qual === undefined || words(x.qual)) && (x.plus === undefined || Number.isInteger(x.plus));
const isWear = (x: unknown): boolean => x === undefined || (obj(x) && (x.hands === undefined || (obj(x.hands) && Object.values(x.hands).every((y) => typeof y === 'string'))) && (x.chest === undefined || x.chest === null || typeof x.chest === 'string'));
const isDice = (x: unknown): boolean => obj(x) && Object.values(x).every((y) => Array.isArray(y) && y.every(Number.isInteger));
const isMaking = (x: unknown): x is Making => obj(x) && x.v === 1 && typeof x.id === 'string' && obj(x.draft) && typeof x.draft.name === 'string' && lists(x.draft.a) && isDice(x.draft.dice) && Number.isInteger(x.lvl) && (x.lvl as number) >= 1 && (x.lvl as number) <= MAX_LEVEL && Array.isArray(x.gains) && x.gains.every(lists) && Array.isArray(x.cart) && x.cart.every(isThing) && isWear(x.wear) && words(x.rolled) && (x.fell === undefined || (obj(x.fell) && Object.values(x.fell).every((y) => obj(y) && lists(y.a) && isDice(y.dice)))) && (x.portrait === undefined || typeof x.portrait === 'string');
const isParty = (x: unknown): x is OwnParty => obj(x) && typeof x.id === 'string' && typeof x.name === 'string' && words(x.heroes) && (x.leader === null || typeof x.leader === 'string') && Array.isArray(x.cart) && x.cart.every((y) => obj(y) && typeof y.to === 'string' && isThing(y.it)) && obj(x.wear) && Object.values(x.wear).every(isWear);
/** Reads a roster from a save or a file, and leaves out what is not a legal, finished Hero. `bad` names what was left out. */
export function readRoster(db: Db, x: unknown): { roster: Roster; bad: string[] } {
  const out = emptyRoster(), bad: string[] = [];
  if (!obj(x) || x.v !== 1 || !Array.isArray(x.heroes) || !Array.isArray(x.parties)) return { roster: out, bad: ['This holds no Heroes.'] };
  for (const m of x.heroes) {
    const name = obj(m) && obj(m.draft) && typeof m.draft.name === 'string' && m.draft.name ? m.draft.name : 'A Hero';
    try {
      if (!isMaking(m)) { bad.push(`${name} cannot be read.`); continue; }
      const no = view(db, m).open[0] ?? faults(db, m)[0]?.text;
      if (no) bad.push(`${name}: ${no}`); else out.heroes.push(m);
    } catch { bad.push(`${name} does not fit the rules of this version.`); }
  }
  for (const p of x.parties) if (isParty(p)) { const heroes = [...new Set(p.heroes)].filter((id) => out.heroes.some((m) => m.id === id)).slice(0, PARTY_MAX); out.parties.push({ ...p, heroes, leader: p.leader && heroes.includes(p.leader) ? p.leader : null }); } else bad.push('A party cannot be read.');
  return { roster: out, bad };
}
/** Adds what a file holds. A Hero that is here already, the same in everything, is not added twice. Everything else gets a new id. */
export function merge(r: Roster, more: Roster, id: () => string): { roster: Roster; heroes: number; parties: number } {
  const bare = (m: Making): string => { const { id: _, at: _at, draft: d, ...x } = m; return JSON.stringify([x, d.name, d.a, d.dice]); }, to = new Map<string, string>(), out: Roster = { ...r, heroes: [...r.heroes], parties: [...r.parties] };
  let heroes = 0, parties = 0;
  for (const m of more.heroes) {
    const same = out.heroes.find((x) => bare(x) === bare(m));
    if (same) { to.set(m.id, same.id); continue; }
    const n = out.heroes.some((x) => x.id === m.id) ? id() : m.id;
    to.set(m.id, n); heroes++;
    out.heroes.push({ ...m, id: n, draft: { ...m.draft, id: n } });
  }
  for (const p of more.parties) {
    const q: OwnParty = { ...p, heroes: p.heroes.map((x) => to.get(x) ?? x), leader: p.leader ? to.get(p.leader) ?? null : null, cart: p.cart.map((x) => ({ ...x, to: to.get(x.to) ?? x.to })), wear: Object.fromEntries(Object.entries(p.wear).map(([k, v]) => [to.get(k) ?? k, v])) };
    if (out.parties.some((x) => x.name === q.name && JSON.stringify(x.heroes) === JSON.stringify(q.heroes))) continue;
    parties++;
    out.parties.push({ ...q, id: out.parties.some((x) => x.id === q.id) ? id() : q.id });
  }
  return { roster: out, heroes, parties };
}
export type { Answers, Ability, Good, Style };
