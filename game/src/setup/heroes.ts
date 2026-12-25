// Hero creation and Level gains as arithmetic (6.2 to 6.4, 6.13): from choices to a record, and from a printed profile to a record.
import type { Db, Lean } from '../data/load.ts';
import type { HeroGen } from '../data/gen.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { Ability, ItemInst } from '../engine/types.ts';

export const ABILITIES: readonly Ability[] = ['STR', 'DEX', 'INT', 'SPI'];
type Scores = [number, number, number, number];

/** Everything a player decides, or rolls, about one Hero. */
export interface Choices {
  id: string;
  name: string;
  anc: string;
  bg: string;
  cls: string;
  /** Current Level, 1 when absent. */
  lvl?: number;
  /** Options inside a rule: `anc.human.versatile` gives an ability, `anc.demonborn.fiendish-legacy` an option, `gen.weapon-specialist` a category. */
  picks?: Record<string, string>;
  talents: string[];
  powers: string[];
  items: ItemInst[];
  /** Each +1 from Level gains and random creation, by ability. */
  gains?: Ability[];
  /** Random Ancestry and Background Bonuses that raise maximum Luck. */
  luck?: number;
  marks?: string[];
}
/** Ability scores after ancestry, background, class, traits, and gains. Rules that raise a score later (7th Level Hybrids) are counted by the engine. */
export function scores(db: Db, c: Pick<Choices, 'anc' | 'bg' | 'cls' | 'picks' | 'gains'>): Scores {
  const a = db.ancestries.get(c.anc), b = db.backgrounds.get(c.bg), k = db.classes.get(c.cls);
  const out = ABILITIES.map((n, i) => a.base[i] + k.mods[i] + (b.scores?.[n] ?? 0)) as Scores;
  const v = c.picks?.['anc.human.versatile'];
  if (v && a.traits.includes('anc.human.versatile')) out[ABILITIES.indexOf(v as Ability)]++;
  for (const g of c.gains ?? []) out[ABILITIES.indexOf(g)]++;
  return out;
}
/** The record that the engine and the save hold. Bonuses from talents, items, and background rules are left to the engine, which knows when they apply. */
export function record(db: Db, c: Choices): HeroRecord {
  const a = db.ancestries.get(c.anc), b = db.backgrounds.get(c.bg), k = db.classes.get(c.cls), lvl = c.lvl ?? 1;
  return {
    id: c.id, name: c.name, anc: c.anc, bg: c.bg, cls: c.cls, lvl, ab: scores(db, c), hpMax: a.hp + k.hp + k.hpLevel * (lvl - 1), luckMax: a.luck + (b.luck ?? 0) + (c.luck ?? 0), nrgMax: 0, wounds: 0, injuries: [],
    talents: [...c.talents], powers: known(db, c), items: c.items.map((i) => ({ ...i })), ...(c.picks ? { picks: { ...c.picks } } : {}), ...(c.marks ? { marks: [...c.marks] } : {}),
  };
}
/** Tier 0 Powers of the class, then the ones that were chosen. */
export function known(db: Db, c: Pick<Choices, 'cls' | 'powers'>): string[] {
  const out = [...tier0(db, c.cls)];
  for (const p of c.powers) if (!out.includes(p)) out.push(p);
  return out;
}
/** The three Tier 0 Powers that a class knows without choosing. The Ranger has a list of its own (8.6). */
export function tier0(db: Db, cls: string): string[] {
  const k = db.classes.get(cls);
  if (!k.powers) return [];
  const all = db.powers.all.filter((p) => p.trad === k.powers!.trad && p.tier === 0);
  const own = all.filter((p) => p.cls?.includes(cls));
  return (own.length ? own : all.filter((p) => !p.cls?.length)).map((p) => p.id);
}

/** A Hero of appendix A or B as printed. Learn to Play prints no ancestry, so its numbers stand as they are. */
export function printed(db: Db, id: string): HeroRecord {
  const h = db.heroes.get(id) as Lean<HeroGen>, learn = h.profile === 'learn', picks: Record<string, string> = {}, talents: string[] = [];
  const items = h.items.map((i): ItemInst => ({ e: i.e, q: i.q, ...(i.qual ? { qual: [i.qual] } : {}) }));
  for (const r of h.rules) {
    if (/^(gen|tal)\./.test(r.e)) talents.push(r.e);
    const pick = r.pick, at = /^(anc\.\w+\.[a-z-]+)\.[a-z-]+$/.exec(r.e);
    if (at) picks[at[1]] = r.e;
    else if (pick) picks[r.e] = pick.toLowerCase().replace(/ /g, '-');
  }
  const powers = h.powers.flatMap((p) => p.ids);
  if (learn) return { id, name: h.name, anc: '', bg: '', cls: h.cls, lvl: 1, ab: [...h.ab], hpMax: h.hp, luckMax: 0, nrgMax: 0, wounds: 0, injuries: [], talents, powers, items, fixed: { spd: h.spd } };
  if (h.anc === 'anc.human') {
    const flat = scores(db, { anc: h.anc, bg: h.bg, cls: h.cls }), n = h.ab.findIndex((x, i) => x !== flat[i]);
    if (n >= 0) picks['anc.human.versatile'] = ABILITIES[n];
  }
  return record(db, { id, name: h.name, anc: h.anc, bg: h.bg, cls: h.cls, picks, talents, powers, items });
}
