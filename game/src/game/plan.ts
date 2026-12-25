// What a battle is made from: everything that is chosen, dealt, or rolled before the engine starts. A plan is plain data, so the same plan
// and the same decisions always give the same battle. `makePlan` fills in whatever the player leaves open.
import { picker, type Pick } from '../ai/random.ts';
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { GameOptions, Side } from '../engine/types.ts';
import { SCN, T } from '../scenarios/index.ts';
import { printed } from '../setup/heroes.ts';
import { bestLeader, quickParty, STYLES, type Style } from '../setup/party.ts';
import { partyName } from './names.ts';

export type RivalLevel = 'recruit' | 'veteran' | 'captain' | 'warlord';
export const LEVELS: readonly RivalLevel[] = ['recruit', 'veteran', 'captain', 'warlord'];
export interface PartyPlan { name: string; heroes: HeroRecord[]; leader: number }
export interface Plan {
  v: 1;
  /** Where it came from: it decides which screen "again" leads to, and what the save says. */
  from: 'learn' | 'play' | 'skirmish';
  mode: GameOptions['mode'];
  scenario: string;
  size: number;
  /** Level of every Hero. */
  level: number;
  /** The player's party first. */
  parties: PartyPlan[];
  /** A Weather result, or 'none'. Absent: rolled. */
  weather?: string;
  /** What GameOptions.variants takes. 'auto-setup' places everything for both parties. */
  variants: string[];
  seed: number;
  /** `hidden`: the player did not choose the style, and learns it from the report. */
  rival?: { level: RivalLevel; style: Style; hidden?: boolean };
}
/** What may be asked for. Whatever is absent is dealt or rolled from the seed. */
export type Wish = Partial<Omit<Plan, 'parties' | 'rival' | 'v'>> & { parties?: (PartyWish | null | undefined)[]; rival?: { level?: RivalLevel; style?: Style } };
/** A party as it is, or ids of printed Heroes, or a style to build toward. */
export type PartyWish = PartyPlan | { name?: string; ids: string[]; leader?: number } | { name?: string; style?: Style };

/* --------------------------------------------------------- what can be played */

export interface Adventure {
  id: string;
  name: string;
  flavour: string;
  /** 'learn' and 'basic' for the two of the appendices, otherwise a Climate. */
  climate: string;
  intro: boolean;
  rounds: number;
  modes: GameOptions['mode'][];
  sizes: [least: number, most: number];
}
type Row = { id: string; name: string; flavour?: string; climate?: string; intro?: boolean; rounds?: number };
export const profileOf = (scenario: string): GameOptions['profile'] => (scenario.startsWith('scn.learn-') ? 'learn' : scenario.startsWith('scn.basic-') ? 'basic' : 'core');
/** Every scenario whose definition is in this build, in the order of the book. The list grows by itself. Call openEngine first. */
export function adventures(db: Db): Adventure[] {
  const raw = db.raw as unknown as { quickplay: Row[]; scenarios: Row[] };
  return [...raw.quickplay, ...raw.scenarios].filter((x) => SCN.scenarios.has(x.id) && T.maps.has(x.id)).map((x) => {
    const p = profileOf(x.id);
    return { id: x.id, name: x.name, flavour: db.flavourOf(x as never) ?? '', climate: p === 'core' ? x.climate ?? '' : p, intro: !!x.intro, rounds: SCN.scenarios.get(x.id)!.rounds, modes: p === 'core' ? ['pve', 'pvpve'] : ['pvpve'], sizes: p === 'learn' ? [2, 2] : p === 'basic' ? [2, 4] : [1, 4] };
  });
}
/** Why this plan's scenario cannot be played so, or null. */
export function planNo(db: Db, w: { [K in 'scenario' | 'mode' | 'size' | 'level']: Plan[K] }): string | null {
  const a = adventures(db).find((x) => x.id === w.scenario);
  if (!a) return 'That scenario is not in this build.';
  if (!a.modes.includes(w.mode)) return `${a.name} is played against a rival party.`;
  if (w.size < a.sizes[0] || w.size > a.sizes[1]) return `${a.name} takes ${a.sizes[0] === a.sizes[1] ? a.sizes[0] : `${a.sizes[0]} to ${a.sizes[1]}`} Heroes in each party.`;
  if (profileOf(w.scenario) !== 'core' && w.level !== 1) return `The Heroes of ${a.name} are of Level 1.`;
  return null;
}

/* ----------------------------------------------------------------- dealing */

/** Ids of the 24 Heroes of Basic Mode. */
export const roster = (db: Db): string[] => (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id).filter((h) => h.startsWith('hero.basic.'));
const FRONT = new Set(['fighter', 'paladin', 'berserker']), CARE = new Set(['cleric', 'druid', 'paladin']), FAR = new Set(['wizard', 'ranger', 'sorcerer', 'psion', 'druid']);
const cls = (db: Db, id: string): string => (db.raw as unknown as { heroes: { id: string; cls: string }[] }).heroes.find((h) => h.id === id)!.cls.slice(4);
/** How much a party of printed Heroes gains by one more: somebody in front, somebody who heals, somebody who strikes from afar, and no class twice. */
export function wants(db: Db, own: readonly string[], id: string): number {
  const c = cls(db, id), have = own.map((x) => cls(db, x)), none = (s: Set<string>): boolean => !have.some((x) => s.has(x));
  return (FRONT.has(c) && none(FRONT) ? 5 : 0) + (CARE.has(c) && none(CARE) ? 4 : 0) + (FAR.has(c) && none(FAR) ? 3 : 0) - (have.includes(c) ? 6 : 0) - (FRONT.has(c) && have.filter((x) => FRONT.has(x)).length > 1 ? 2 : 0);
}
/** The next Hero of a draft, for whoever does not choose by hand. */
export function draftPick(db: Db, own: readonly string[], taken: readonly string[], pick: Pick): string {
  const l = roster(db).filter((x) => !taken.includes(x)), v = l.map((x) => wants(db, own, x) + pick(4)), top = Math.max(...v);
  return l[v.indexOf(top)];
}
/** Who chooses next in the draft of Basic Mode (B.3): A 1, B 2, A 2, B 2, A 1, and it stops when both parties are full. `have` counts the Heroes of A and of B. */
export function draftTurn(have: readonly [number, number], size: number): { who: 0 | 1; n: number } | null {
  const steps: [0 | 1, number][] = [[0, 1], [1, 2], [0, 2], [1, 2], [0, 1]], left = [...have] as [number, number], full: [number, number] = [0, 0];
  for (const [who, n] of steps) {
    const take = Math.min(n, size - full[who]);
    if (left[who] < take) return { who, n: take - left[who] };
    left[who] -= take; full[who] += take;
  }
  return null;
}
const LEARN = [{ name: 'Road Wardens', ids: ['hero.learn.edric', 'hero.learn.mara'] }, { name: 'Black Briar Raiders', ids: ['hero.learn.varek', 'hero.learn.senna'] }];

/** Styles that suit a party of printed or built Heroes, weighted: a rival plays what its Heroes can do. */
export function styleFor(db: Db, l: readonly HeroRecord[], pick: Pick): Style {
  const c = l.map((h) => h.cls.slice(4)), n = (s: string[]): number => c.filter((x) => s.includes(x)).length;
  const w: Record<Style, number> = {
    coinhounds: 2 + n(['rogue', 'ranger', 'trickster', 'assassin']), 'wolf-pack': 2 + 2 * n(['berserker', 'fighter', 'assassin']), shieldwall: 1 + 2 * n(['paladin', 'fighter', 'cleric']),
    skirmishers: 1 + 2 * n(['ranger', 'rogue', 'wizard']), 'carrion-crows': 2 + n(['trickster', 'rogue', 'druid']), hexers: 1 + 2 * n(['wizard', 'sorcerer', 'psion', 'druid', 'trickster']),
  };
  let r = pick(STYLES.reduce((s, x) => s + w[x], 0));
  return STYLES.find((x) => (r -= w[x]) < 0) ?? 'coinhounds';
}
/** Fills in everything that a wish leaves open. Call openEngine first. Throws, in plain words, when the wish cannot be played. */
export function makePlan(db: Db, w: Wish = {}): Plan {
  const seed = (w.seed ?? 1) >>> 0, pick = picker(seed ^ 0x9e3779b9), all = adventures(db), from = w.from ?? 'skirmish';
  for (let i = 0; i < 4; i++) pick(2); // The first numbers of near seeds are alike.
  const open = all.filter((a) => (!w.mode || a.modes.includes(w.mode)) && (w.size === undefined || (w.size >= a.sizes[0] && w.size <= a.sizes[1])) && a.climate !== 'learn');
  const scenario = w.scenario ?? open[pick(open.length)]?.id ?? all[0].id, a = all.find((x) => x.id === scenario);
  if (!a) throw new Error('That scenario is not in this build.');
  const profile = profileOf(scenario), mode = w.mode ?? a.modes[a.modes.length - 1], size = w.size ?? Math.min(a.sizes[1], Math.max(a.sizes[0], profile === 'basic' ? 3 : mode === 'pve' ? 3 : 4)), level = profile === 'core' ? w.level ?? 1 : 1;
  const no = planNo(db, { scenario, mode, size, level });
  if (no) throw new Error(no);
  const parties: PartyPlan[] = [], used: string[] = [];
  let style = w.rival?.style;
  for (const side of (mode === 'pvpve' ? [0, 1] : [0]) as Side[]) {
    const p = w.parties?.[side];
    const wish = p ?? {}, name = wish.name ?? (profile === 'learn' ? LEARN[side].name : partyName(side as 0 | 1, pick, parties[0]?.name));
    if ('heroes' in wish) { parties.push({ ...wish, name }); used.push(...wish.heroes.map((h) => h.id)); continue; }
    let ids = 'ids' in wish ? wish.ids : profile === 'learn' ? LEARN[side].ids : null;
    if (profile === 'basic' && !ids) { ids = []; const other = w.parties?.[1 - side], taken = [...used, ...(other && 'ids' in other ? other.ids : [])]; while (ids.length < size) { const h = draftPick(db, ids, [...taken, ...ids], pick); ids.push(h); } }
    if (ids) { const heroes = ids.map((h) => printed(db, h)); parties.push({ name, heroes, leader: ('leader' in wish ? wish.leader : undefined) ?? (profile === 'learn' ? 0 : bestLeader(db, heroes)) }); used.push(...ids); continue; }
    // The rival draws its style first, and builds toward it.
    const own = 'style' in wish ? wish.style : side ? (style ??= STYLES[pick(STYLES.length)]) : undefined;
    const made = quickParty(db, pick, { size, lvl: level, id: side ? 'rival.' : 'own.', ...(own ? { style: own } : {}), not: parties.flatMap((x) => x.heroes.map((h) => h.name)) });
    parties.push({ name, heroes: made.heroes, leader: made.leader });
  }
  const bad = parties.find((p) => p.heroes.length !== size);
  if (bad) throw new Error(`${bad.name}: this battle takes ${size} Heroes, and the party has ${bad.heroes.length}.`);
  return {
    v: 1, from, mode, scenario, size, level, parties, variants: [...(w.variants ?? [])], seed, ...(w.weather ? { weather: w.weather } : {}),
    ...(mode === 'pvpve' ? { rival: { level: w.rival?.level ?? 'recruit', style: style ?? styleFor(db, parties[1].heroes, pick), ...(w.rival?.style ? {} : { hidden: true }) } } : {}),
  };
}
export const optionsOf = (p: Plan): GameOptions => ({ seed: p.seed, mode: p.mode, profile: profileOf(p.scenario), scenario: p.scenario, size: p.size, variants: p.variants, ...(p.weather ? { weather: p.weather } : {}) });
