// Level gains (6.13, 6.16), Average Party Level (6.14), and Hirelings outside of battle (6.15, 11.2.5), as plain arithmetic.
import type { Db } from '../data/load.ts';
import type { HeroRecord, HirelingRecord } from '../engine/api.ts';
import { aplOf } from '../engine/setup.ts';
import type { Ability } from '../engine/types.ts';
import { answered, generalNo, powerOptions, SAVANT, sentence, sheet, talentNo, talentPicks, type Ask, type Chance, type Option } from './create.ts';
import { ABILITIES } from './heroes.ts';

export const MAX_LEVEL = 10;
/** The answers for one Level, by question. */
export type Answers = Record<string, string[]>;
const row = (db: Db, lvl: number): Db['heroTables']['progression'][number] => db.heroTables.progression.find((x) => x.level === lvl)!;
/** What the next Level gives without a choice: Max HP by class, and the Automatic Special Ability of Levels 4 and 7 (2722). */
export function granted(db: Db, h: HeroRecord): { lvl: number; hp: number; abilities: string[] } {
  const k = db.classes.get(h.cls), lvl = h.lvl + 1;
  return { lvl, hp: k.hpLevel, abilities: k.abilities.filter((x) => db.classAbilities.get(x).level === lvl) };
}
/** Every question of the next Level (3285). Later questions follow from the answers given so far. */
export function gainAsks(db: Db, h: HeroRecord, a: Answers = {}): Ask[] {
  const out: Ask[] = [], lvl = h.lvl + 1, k = db.classes.get(h.cls), r = row(db, lvl);
  if (h.lvl >= MAX_LEVEL) return out;
  const got = (id: string): string[] => a[id] ?? [], opt = (id: string, name: string, no?: string | null): Option => ({ id, name, ...(no ? { no } : {}) });
  const add = (id: string, step: number, title: string, ent: string, line: number, options: Option[], more: Partial<Ask> = {}): void => { out.push({ id, step, title, ent, line, need: 1, picked: [...got(id)], options, ...more }); };
  const taken: string[] = [];
  const talent = (id: string, line: number, title: string, options: Option[]): void => {
    add(id, 3, title, 'rule.6-13.universal-class-progression', line, options);
    const t = got(id)[0], p = t ? talentPicks(db, t) : null;
    if (t) taken.push(t);
    if (p) add(t, 3, p.title, t, db.talents.get(t).lines![0], p.options);
    if (t === SAVANT) add(SAVANT, 3, 'Spell Savant: learn 2 more Arcane Spells', SAVANT, db.talents.get(SAVANT).lines![0], powerOptions(db, h.cls, lvl, h.powers), { need: 2 });
  };
  const general = (): void => talent('general', r.line, 'Choose a General Talent', db.talents.all.filter((t) => !t.cls).map((t) => opt(t.id, t.name, generalNo(db, h.cls, t.id, h.talents))));
  const score = (n: number): void => add('scores', 3, n === 1 ? 'Choose the ability score that gains +1' : `Choose ${n} different ability scores that gain +1`, 'rule.6-13.universal-class-progression', r.line, ABILITIES.map((x) => opt(x, `${x} ${h.ab[ABILITIES.indexOf(x)]} to ${h.ab[ABILITIES.indexOf(x)] + 1}`)), { need: n });
  for (const g of r.grants) {
    if (g.t === 'general') general();
    else if (g.t === 'scores') score(g.n);
    else if (g.t === 'talent') talent('talent', r.line, `Choose ${g.tier === 'adept' ? 'an' : 'a'} ${g.tier[0].toUpperCase()}${g.tier.slice(1)} Class Talent`, db.talents.all.filter((t) => t.cls === h.cls && t.tier === g.tier).map((t) => opt(t.id, t.name, talentNo(db, h.cls, t.id, g.tier, h.talents))));
    else if (g.t === 'choice') {
      add('choice', 3, 'Choose a General Talent, or +1 to an ability score', 'rule.6-13.universal-class-progression', r.line, [opt('general', 'A General Talent'), opt('scores', '+1 to one ability score')]);
      if (got('choice')[0] === 'general') general(); else if (got('choice')[0] === 'scores') score(1);
    }
  }
  if (k.powers) {
    const extra = got(SAVANT);
    if (k.powers.learn.includes(lvl)) add('learn', 4, 'Learn one more Power', 'rule.8-2.known-powers', 5382, powerOptions(db, h.cls, lvl, [...h.powers, ...extra, ...got('swap.in')]));
    // 5384: at each Level gained, one known Power of Tier 1 to 3 may be replaced.
    add('swap.out', 4, 'You may replace one Power that you know', 'rule.8-2.known-powers', 5384, h.powers.filter((p) => db.powers.has(p) && db.powers.get(p).tier > 0 && db.powers.get(p).trad === k.powers!.trad).map((p) => opt(p, db.powers.get(p).name)), { min: 0 });
    if (got('swap.out').length) add('swap.in', 4, 'Choose the Power that takes its place', 'rule.8-2.known-powers', 5384, powerOptions(db, h.cls, lvl, [...h.powers, ...extra, ...got('learn')]));
  }
  return out;
}
/** Why these answers do not make a Level, in a sentence, or null. */
export function gainNo(db: Db, h: HeroRecord, a: Answers = {}): string | null {
  if (h.lvl >= MAX_LEVEL) return `${h.name} is of Level ${MAX_LEVEL}, the highest there is.`;
  const l = gainAsks(db, h, a);
  for (const k in a) if (a[k].length && !l.some((x) => x.id === k)) return `Level ${h.lvl + 1} does not ask for "${k}".`;
  for (const x of l) {
    if (new Set(x.picked).size !== x.picked.length) return `${x.title}: each option only once.`;
    for (const id of x.picked) { const o = x.options.find((y) => y.id === id); if (!o) return `${x.title}: "${id}" is not an option.`; if (o.no) return o.no; }
    if (!answered(x)) return sentence(x.title);
  }
  return null;
}
/** The Hero one Level higher, by the five steps of 3285 to 3295. Current HP, NRG, and Luck stay as they are: a higher maximum restores nothing. Throws with the reason when an answer is missing or not allowed. */
export function gainLevel(db: Db, h: HeroRecord, a: Answers = {}): HeroRecord {
  const no = gainNo(db, h, a);
  if (no) throw new Error(no);
  const out = structuredClone(h), k = db.classes.get(h.cls), got = (id: string): string[] => a[id] ?? [];
  out.lvl++;
  out.hpMax += k.hpLevel;
  for (const x of got('scores')) out.ab[ABILITIES.indexOf(x as Ability)]++;
  for (const t of [...got('general'), ...got('talent')]) { out.talents.push(t); if (talentPicks(db, t)) (out.picks ??= {})[t] = got(t)[0]; }
  if (got('swap.out').length) out.powers[out.powers.indexOf(got('swap.out')[0])] = got('swap.in')[0];
  out.powers.push(...got(SAVANT), ...got('learn'));
  return out;
}
/** Answers a Level at random among what is allowed. */
export function randomGain(db: Db, h: HeroRecord, pick: Chance): Answers {
  const a: Answers = {};
  for (let n = 0; n < 40; n++) {
    const q = gainAsks(db, h, a).find((x) => !answered(x));
    if (!q) return a;
    const free = q.options.filter((x) => !x.no).map((x) => x.id), l: string[] = [];
    while (l.length < q.need && free.length) l.push(free.splice(pick(free.length), 1)[0]);
    if (!l.length) throw new Error(`Nothing is left to choose: ${q.title}`);
    a[q.id] = l;
  }
  return a;
}

/* ------------------------------------------------------------------ training */

/** Average Party Level (3240): the Levels of the Heroes in the Active Party, rounded down. Hirelings, Summons, and the Bench have no place in the list. */
export const apl = (active: readonly Pick<HeroRecord, 'lvl'>[]): number => aplOf(active.map((h) => h.lvl));
/** Training Cost from one Level to another, paid for each Level on the way (3311, 3317). */
export function trainingCost(db: Db, from: number, to: number): number { return db.heroTables.training.filter((x) => x.from >= from && x.to <= to).reduce((s, x) => s + x.cost, 0); }
/** The highest Level that one Train action can reach: one more, or up to the Town Phase APL for a Hero below it (3309 to 3313). */
export const trainLimit = (h: Pick<HeroRecord, 'lvl'>, townApl: number): number => Math.min(MAX_LEVEL, Math.max(h.lvl + 1, townApl));
export interface Purse { coins: number; tap: number }
/** Why this Train action is not possible, or null. `townApl` is the APL of the party that finished the adventure, and stays the same for the whole Town Phase (3240). */
export function trainNo(db: Db, h: HeroRecord | HirelingRecord, to: number, townApl: number, p: Purse): string | null {
  if (!('lvl' in h)) return 'Hirelings do not gain Levels.';
  if (h.lvl >= MAX_LEVEL) return `${h.name} is of Level ${MAX_LEVEL}, the highest there is.`;
  if (to <= h.lvl) return `${h.name} is of Level ${h.lvl} already.`;
  if (to > MAX_LEVEL) return `No Hero can be trained above Level ${MAX_LEVEL}.`;
  if (to > trainLimit(h, townApl)) return h.lvl < townApl ? `Catch-Up Training goes up to the APL of this Town Phase, which is ${townApl}.` : `One Train action gives ${h.name} one Level: only a Hero below the APL of this Town Phase can catch up.`;
  const tap = db.town.get('town.train').tap, cost = trainingCost(db, h.lvl, to);
  if (p.tap < tap) return `Train costs ${tap} TAP, and none is left.`;
  return p.coins < cost ? `The training costs ${cost}c, and the Treasury holds ${p.coins}c.` : null;
}
/** Train [1 TAP], Catch-Up Training included. `answers` holds one set for each Level gained. */
export function train(db: Db, h: HeroRecord, to: number, townApl: number, p: Purse, answers: readonly Answers[]): Purse & { hero: HeroRecord } {
  const no = trainNo(db, h, to, townApl, p);
  if (no) throw new Error(no);
  let hero = h;
  for (let n = 0; hero.lvl < to; n++) hero = gainLevel(db, hero, answers[n] ?? {});
  return { hero, coins: p.coins - trainingCost(db, h.lvl, to), tap: p.tap - db.town.get('town.train').tap };
}

/* ---------------------------------------------------------------- Hirelings */

/** A Stronghold roster holds 8 Hirelings, Animal Companions included (15539). */
export const HIRELINGS_MAX = 8;
const HIRE_TAP = 1;
export interface Hired { id: string; name: string; kind: 'specialist' | 'companion'; minSpi: number; cost: number }
/** Everyone who can be hired, Animal Companions included (15568, 15612). */
export const hireList = (db: Db): Hired[] => [...db.hirelings.all, ...db.companions.all].map((x) => ({ id: x.id, name: x.name, kind: x.kind, minSpi: x.minSpi, cost: x.cost }));
const hired = (db: Db, id: string): Hired => { const x = db.hirelings.find(id) ?? db.companions.find(id); if (!x) throw new Error(`No Hireling "${id}"`); return x; };
/** Why this Hireling cannot be recruited in this Town Phase, or null (15537). */
export function hireNo(db: Db, entry: string, roster: readonly HirelingRecord[], p: Purse): string | null {
  const x = hired(db, entry);
  if (roster.length >= HIRELINGS_MAX) return `The Stronghold roster holds ${HIRELINGS_MAX} Hirelings, Animal Companions included, and it is full.`;
  if (p.tap < HIRE_TAP) return `Recruiting a Hireling costs ${HIRE_TAP} TAP, and none is left.`;
  return p.coins < x.cost ? `${x.name} costs ${x.cost}c, and the Treasury holds ${p.coins}c.` : null;
}
export function hire(db: Db, entry: string, id: string, roster: readonly HirelingRecord[], p: Purse, name?: string): Purse & { roster: HirelingRecord[] } {
  const no = hireNo(db, entry, roster, p), x = hired(db, entry);
  if (no) throw new Error(no);
  return { roster: [...roster, { id, entry, name: name ?? x.name }], coins: p.coins - x.cost, tap: p.tap - HIRE_TAP };
}
/** Dismissal costs no TAP and gives nothing back (15539). */
export const dismiss = (roster: readonly HirelingRecord[], id: string): HirelingRecord[] => roster.filter((x) => x.id !== id);
/** Active Hirelings for a party of this many Heroes at the start of an adventure (15547). */
export const hirelingLimit = (db: Db, heroes: number): { max: number; perHero: number } => { const r = db.campaignTables.hirelingLimits.find((x) => x.heroes === heroes); return { max: r?.max ?? 0, perHero: r?.perHero ?? 0 }; };
/** Why this assignment of Hirelings to Heroes cannot take the field, or null. `to` names the controlling Hero of each Hireling. */
export function deployNo(db: Db, party: readonly HeroRecord[], hirelings: readonly HirelingRecord[], to: Readonly<Record<string, string>>): string | null {
  const lim = hirelingLimit(db, party.length);
  if (hirelings.length > lim.max) return `A party of ${party.length} may take ${lim.max} Hirelings, and this one takes ${hirelings.length}.`;
  for (const x of hirelings) {
    const h = party.find((y) => y.id === to[x.id]), e = hired(db, x.entry);
    if (!h) return `${x.name} needs a Hero of this party who commands them.`;
    const spi = sheet(db, h).ab[3];
    if (spi < e.minSpi) return `${x.name} follows a Hero with SPI ${e.minSpi} or higher, and ${h.name} has SPI ${spi}.`;
  }
  for (const h of party) { const n = hirelings.filter((x) => to[x.id] === h.id).length; if (n > lim.perHero) return `In a party of ${party.length}, one Hero commands ${lim.perHero} Hireling${lim.perHero === 1 ? '' : 's'} at most, and ${h.name} has ${n}.`; }
  return null;
}
