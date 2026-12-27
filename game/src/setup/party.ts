// Party building (6.1, 6.17): what a party may be, shopping with the pooled coins, and an automatic builder for one Hero or a whole party.
// A built Hero is played by somebody who knows the rules: the scores, Talents, Powers, and equipment belong together, and `misfits` says where they do not.
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { Ability, ItemInst } from '../engine/types.ts';
import { answered, asks, check, choose, draft, dress, equipNo, finish, gear, holds, isMelee, isRare, isSmall, itemName, SAVANT, scoresOf, sheet, stack, starting, stopsCasting, worth, type Ask, type Built, type Chance, type CheckOpts, type Fault, type Hands, type Want } from './create.ts';
import { gainAsks, gainLevel, type Answers } from './advance.ts';
import { ABILITIES, scores } from './heroes.ts';
import { itemId, setTables, type Finished } from '../scenarios/data.ts';
import { ware, wares } from '../scenarios/treasure.ts';

/* ---------------------------------------------------------------- the party */

export const PARTY_MAX = 4;
export interface PartyFormat extends CheckOpts { /** The Basic Mode draft lets a party have any number of rare ancestries (16630). */ draft?: boolean; /** Both sides field this many Heroes (3333). */ size?: number; /** Every Hero is of this Level (3334). */ lvl?: number; /** Two players: the other party, for the same number and Level. */ other?: readonly HeroRecord[]; /** Hirelings that come along to a one-off game, and whether its scenario allows them (3339). */ hirelings?: number; hires?: boolean }
/** Every rule of 6.1, 6.9, and 6.17 that this party breaks, and every rule that one of its Heroes breaks. */
export function checkParty(db: Db, l: readonly HeroRecord[], leader: number, o: PartyFormat = {}): Fault[] {
  const out: Fault[] = [], say = (code: string, line: number, text: string): void => { out.push({ code, text, line }); };
  if (l.length < 1 || l.length > PARTY_MAX) say('size', 2010, `A party has 1 to ${PARTY_MAX} Heroes, and this one has ${l.length}.`);
  const size = o.size ?? o.other?.length, lvl = o.lvl ?? o.other?.[0]?.lvl;
  if (size !== undefined && l.length !== size) say('size', 3333, `Both sides field ${size} Heroes, and this party has ${l.length}.`);
  if (lvl !== undefined) for (const h of l) if (h.lvl !== lvl) say('level', 3334, `Every Hero begins at Level ${lvl}, and ${h.name} is of Level ${h.lvl}.`);
  const rare = l.filter((h) => isRare(db, h.anc));
  if (!o.draft && !o.basic && rare.length > 1) say('rare', 2211, `A party may have only one Hero with a rare ancestry, and this one has ${rare.length}: ${rare.map((h) => h.name).join(', ')}.`);
  if (new Set(l.map((h) => h.id)).size !== l.length) say('twice', 2010, 'One Hero is in the party twice.');
  if (l.length && !l[leader]) say('leader', 2016, 'The party has no Party Leader.');
  if (o.hirelings && !o.hires) say('hirelings', 3339, 'One-off play uses no Hirelings unless the scenario allows them.');
  for (const h of l) for (const f of check(db, h, o)) out.push({ ...f, text: `${h.name || 'A Hero'}: ${f.text}` });
  return out;
}
export type Fate = 'die' | 'retire' | 'triumph';
/** Why this combatant may not become Party Leader, or null. The first nomination has no `now` (2016 to 2028). */
export function leaderNo(roster: readonly { id: string; entry?: string }[], id: string, now?: { id: string; fate?: Fate }): string | null {
  const x = roster.find((h) => h.id === id);
  if (now && !now.fate && now.id !== id) return 'Party Leader status cannot be changed voluntarily.';
  if (!x) return 'The Party Leader is one of the Heroes of the Roster.';
  if (x.entry !== undefined) return 'A Hireling cannot be Party Leader.';
  return now?.fate && now.id === id ? 'This Hero has met their Fate: nominate another one.' : null;
}
/** Who of several players on one side answers a question (2022 to 2026): whoever controls the combatant that it is about, and the player of the Party Leader for what the side decides as a whole. `control` names the player of each combatant. `standIn` is the player whom the others nominated because the player of the Party Leader takes no part. */
export function decider(q: { u: number }, control: Readonly<Record<number, string>>, leader: number, standIn?: string): string | null { return control[q.u] ?? standIn ?? control[leader] ?? null; }
/** The Hero who gives the most to the Initiative roll: INT + SPI (2020). */
export function bestLeader(db: Db, l: readonly HeroRecord[]): number { let at = 0; l.forEach((h, i) => { if (sheet(db, h).init > sheet(db, l[at]).init) at = i; }); return at; }

/* ---------------------------------------------------------------- the market */

/** One lot for sale: what one purchase gives, and its list price. */
export interface Good { it: ItemInst; name: string; price: number; tier: number }
const MARKET = new WeakMap<Db, Good[]>();
/** What Buy and Sell Goods sells at list price (15482), as the shop of the campaign sees it: `wares` in src/scenarios/treasure.ts holds the rule. Rare items and named special items need a commission, and a one-off party has no Town Phase for one. */
export function market(db: Db): readonly Good[] {
  let out = MARKET.get(db);
  if (out) return out;
  // The tables behind `wares` are the same data: whoever loads the scenarios fills them too.
  setTables(db.raw as unknown as Parameters<typeof setTables>[0]);
  // The Hammer is one thing with two rows, as gear and as a weapon (4646). Throwing Knives are sold three at a time (3688).
  out = wares(1).filter((w) => w.how === 'market' && !db.weapons.find(w.item.e)?.of).map((w) => { const it: ItemInst = { q: db.weapons.find(w.item.e)?.qty ?? 1, ...structuredClone(w.item) }; return { it, name: itemName(db, it), price: w.cost!, tier: w.tier }; });
  MARKET.set(db, out);
  return out;
}
/** The lot in which the market sells this item, or null when it does not. */
export const lot = (db: Db, it: Finished): Good | null => market(db).find((x) => itemId(x.it) === itemId(it)) ?? null;
/** Why this cannot be bought for a one-off party, or null (3336, 15482). */
export function buyNo(db: Db, it: Finished, coins: number): string | null {
  const p = lot(db, it);
  if (!p) return ware(it, 1).no ?? `${itemName(db, it as ItemInst)} is for sale only after a commission in the Town Phase.`;
  return p.price > coins ? `${p.name} costs ${p.price}c, and ${coins}c are left.` : null;
}
/** Buys one lot for a Hero, and gives back the Hero with it in the Inventory. */
export function buy(db: Db, h: HeroRecord, it: Finished, coins: number): { hero: HeroRecord; coins: number } {
  const no = buyNo(db, it, coins), p = lot(db, it)!;
  if (no) throw new Error(no);
  return { hero: { ...h, items: stack([...h.items, structuredClone(p.it)]) }, coins: coins - p.price };
}

/* -------------------------------------------------------------- what fits what */

interface Facts { h: HeroRecord; held: ReturnType<ReturnType<typeof gear>['weapon']>[]; chest: ReturnType<ReturnType<typeof gear>['armour']>; shield: boolean; powers: { id: string; tier: number; effect: string; reaction: boolean }[]; items: ItemInst[]; hirelings: boolean }
type W = NonNullable<Facts['held'][number]>;
const RANGE = new Set(['wpn.throwing-knives', 'wpn.javelin', 'wpn.net', 'wpn.lasso']);
const melee = (w: W): boolean => !w.traits.includes('ranged') && !RANGE.has(w.id), shot = (w: W): boolean => w.traits.includes('ranged') || w.traits.includes('thrown'), typeOf = (w: W): string | undefined => w.dice[0]?.type;
const any = (f: Facts, t: (w: W) => boolean): boolean => f.held.some((w) => !!w && t(w));
const deals = (e: string): boolean => /\b\d*d\d+\b[^.]*damage/.test(e.replace(/\*/g, '')), heals = (e: string): boolean => /regains?/.test(e), shoves = (e: string): boolean => /\*\*(Push|Pull|Slide)/.test(e);
const MELEE = ['a melee weapon in hand', (f: Facts): boolean => any(f, melee)] as const, RANGED = ['a ranged weapon in hand', (f: Facts): boolean => any(f, (w) => shot(w))] as const, BOW = ['a ranged weapon in hand', (f: Facts): boolean => any(f, (w) => w.traits.includes('ranged'))] as const, SHIELD = ['a shield in hand', (f: Facts): boolean => f.shield] as const;
const HEAVY = ['a two-handed melee weapon that uses STR', (f: Facts): boolean => any(f, (w) => melee(w) && w.hands === 2 && !w.traits.includes('finesse'))] as const, BLUNT = ['a blunt melee weapon in hand', (f: Facts): boolean => any(f, (w) => melee(w) && typeOf(w) === 'blunt')] as const;
const HIRE = ['a Hireling, and one-off play has none', (f: Facts): boolean => f.hirelings] as const, HEAL = ['a Power that restores HP', (f: Facts): boolean => f.powers.some((p) => p.tier > 0 && heals(p.effect))] as const, POISON = ['a poison to apply', (f: Facts): boolean => f.items.some((i) => i.e.startsWith('psn.'))] as const, SHOVE = ['a Power that pushes or pulls', (f: Facts): boolean => f.powers.some((p) => p.tier > 0 && shoves(p.effect))] as const;
/** What a Talent needs before it does anything. Talents that are not here always work. */
const NEEDS: Record<string, readonly [string, (f: Facts) => boolean]> = {
  'gen.bulwark': ['metal Chest armour', (f) => !!f.chest?.metal], 'gen.crusher': BLUNT, 'gen.vicious': MELEE, 'gen.shield-master': SHIELD, 'gen.counter-attack': MELEE, 'gen.heavy-strike': HEAVY, 'gen.headlong-rush': MELEE, 'gen.topple': HEAVY,
  'gen.weapon-specialist': ['a weapon of the chosen category in hand', (f) => { const c = f.h.picks?.['gen.weapon-specialist']; return any(f, (w) => (c === 'thrown' || c === 'ranged' ? w.traits.includes(c) : melee(w) && typeOf(w) === c)); }],
  'gen.keen-shot': ['a ranged weapon that deals piercing damage', (f) => any(f, (w) => shot(w) && typeOf(w) === 'piercing')], 'gen.finesse-strike': ['a Finesse weapon in hand', (f) => any(f, (w) => melee(w) && w.traits.includes('finesse'))], 'gen.marksman': RANGED, 'gen.tutelage': HIRE, 'gen.beast-keeper': HIRE,
  'gen.knowledge': ['a Power to cast', (f) => f.powers.length > 0], 'gen.inspiration': ['an ally', () => true],
  'tal.fighter.shield-drill': SHIELD, 'tal.fighter.combat-mastery': ['a weapon in hand', (f) => any(f, () => true)], 'tal.fighter.no-escape': MELEE, 'tal.fighter.duelists-riposte': ['a Parrying weapon in hand', (f) => any(f, (w) => melee(w) && w.traits.includes('parrying'))], 'tal.fighter.guard-break': MELEE, 'tal.fighter.relentless': MELEE, 'tal.fighter.spiked-armour': ['Chest armour', (f) => !!f.chest], 'tal.fighter.war-master': MELEE, 'tal.fighter.commanding-presence': MELEE, 'tal.fighter.killing-pursuit': MELEE,
  'tal.berserker.hewing-strike': MELEE, 'tal.berserker.blood-frenzy': MELEE, 'tal.berserker.reckless-charge': MELEE, 'tal.berserker.rage': MELEE, 'tal.berserker.bonebreaker': BLUNT, 'tal.berserker.smash': MELEE, 'tal.berserker.whirlwind': MELEE, 'tal.berserker.pain-fuelled': MELEE, 'tal.berserker.red-mist': ['a slashing melee weapon in hand', (f) => any(f, (w) => melee(w) && typeOf(w) === 'slashing')],
  'tal.rogue.backstab': MELEE, 'tal.assassin.poison-hand': POISON, 'tal.assassin.black-formula': POISON,
  'tal.ranger.ambush-archer': RANGED, 'tal.ranger.skirmish-shot': RANGED, 'tal.ranger.predators-patience': RANGED, 'tal.ranger.ambusher': RANGED,
  'tal.cleric.healing-hands': HEAL, 'tal.cleric.miracle-worker': HEAL, 'tal.cleric.battle-theurge': BLUNT, 'tal.cleric.sacred-champion': MELEE,
  'tal.paladin.sanctified-weapon': MELEE, 'tal.paladin.zealous-smite': MELEE, 'tal.paladin.crusaders-charge': MELEE,
  'tal.psion.master-telekinetic': SHOVE, 'tal.psion.force-blast': ['a Power that pushes or pulls', (f) => SHOVE[1](f) || f.h.talents.includes('tal.psion.kinetic-push')],
  'tal.trickster.arcane-gambit': MELEE, 'tal.trickster.spellthief': MELEE, 'tal.trickster.dazzle-strike': MELEE, 'tal.trickster.hexed-blade': MELEE,
  'tal.druid.natures-recovery': HEAL, 'tal.druid.wrath-of-the-wild': ['a Ritual of Tier 1 or higher that deals damage', (f) => f.powers.some((p) => p.tier > 0 && deals(p.effect))], 'tal.druid.packspeaker': ['a Ritual that places a Summon', (f) => f.powers.some((p) => p.id.includes('.summon-'))],
};
/** Talents that take each other's work away. */
const CLASH: readonly (readonly [string, string, string])[] = [
  ['tal.sorcerer.channel-vitality', 'tal.sorcerer.infernal-grace', 'Infernal Grace takes away the HP loss that Channel Vitality feeds on.'],
  ['tal.druid.wild-shape', 'tal.druid.barkskin', 'Barkskin cannot be used in Wild Shape.'],
];
const factsOf = (db: Db, h: HeroRecord, hirelings: boolean): Facts => {
  const g = gear(db), on = h.items.filter((i) => i.slot === 'main' || i.slot === 'off' || i.slot === 'both'), chest = h.items.find((i) => i.slot === 'chest');
  return { h, held: on.map((i) => g.weapon(i)), chest: chest ? g.armour(chest) : null, shield: on.some((i) => !!g.shield(i)), powers: h.powers.flatMap((p) => { const x = db.powers.find(p); return x ? [{ id: x.id, tier: x.tier, effect: x.effect, reaction: x.reaction }] : []; }), items: h.items, hirelings };
};
/** Where a legal Hero does not hang together: Talents that do nothing with this equipment, casting that the metal in use forbids, and equipment that nobody can use. In sentences, for a warning on the screen and for the tests of the builder. */
export function misfits(db: Db, h: HeroRecord, o: { hirelings?: boolean } = {}): string[] {
  const f = factsOf(db, h, !!o.hirelings), k = db.classes.get(h.cls), out: string[] = [], on = h.items.filter((i) => i.slot);
  for (const t of h.talents) { const n = NEEDS[t]; if (n && !n[1](f)) out.push(`${db.talents.get(t).name} needs ${n[0]}.`); }
  for (const [a, b, why] of CLASH) if (h.talents.includes(a) && h.talents.includes(b)) out.push(why);
  const stop = on.filter((i) => stopsCasting(db, k.powers?.trad, i));
  if (stop.length) out.push(`${h.name} cannot cast while the ${stop.map((i) => itemName(db, i)).join(' and the ')} ${stop.length === 1 ? 'is' : 'are'} equipped.`);
  if (h.anc === 'anc.deep-elf' && on.some((i) => stopsCasting(db, 'arcane', i))) out.push('Deep Elf Magic is an Arcane Spell, and metal equipment stops it.');
  if (!f.held.some(Boolean)) out.push(`${h.name} holds no weapon.`);
  const cast = k.cast ? h.ab[ABILITIES.indexOf(k.cast)] : 0;
  if (k.cast && cast < 0) out.push(`${h.name} casts with ${k.cast}, and it is ${cast}.`);
  return out;
}

/* ---------------------------------------------------------------- the styles */

export type Style = 'coinhounds' | 'wolf-pack' | 'shieldwall' | 'skirmishers' | 'carrion-crows' | 'hexers';
export const STYLES: readonly Style[] = ['coinhounds', 'wolf-pack', 'shieldwall', 'skirmishers', 'carrion-crows', 'hexers'];
/** What a Hero brings to a party, from 0 to 3. */
export interface Roles { melee: number; ranged: number; guard: number; heal: number; control: number; speed: number }
/** What a style looks for: roles, and Talents, Powers, backgrounds, and goods that it prefers. */
const LEAN: Record<Style, { roles: Partial<Roles>; likes: readonly string[]; goods: readonly string[] }> = {
  coinhounds: { roles: { speed: 4, ranged: 1, guard: 1 }, likes: ['fleet', 'acrobatic', 'tumble', 'quick-step', 'pickpocket', 'explorer', 'savvy', 'dimensional-step', 'thoughtstep', 'phase-step', 'astral-step', 'radiant-step', 'wild-step', 'holy-stride', 'rift-step', 'haste', 'wicked-haste', 'courier', 'merchant', 'noble', 'smuggler', 'scout'], goods: ['gear.lockpicks', 'pot.t1.smokestick', 'gear.caltrops'] },
  'wolf-pack': { roles: { melee: 4, speed: 1, control: 1 }, likes: ['weapon-specialist', 'headlong-rush', 'finesse-strike', 'inspiration', 'blood-frenzy', 'reckless-charge', 'marked-for-death', 'hunters-mark', 'predators-focus', 'pack-hunt', 'arcane-mark', 'oath-of-vengeance', 'coup-de-grace', 'commanding-presence', 'soldier', 'nomad'], goods: ['pot.t1.oil-of-lesser-sharpness', 'pot.t1.potion-of-aggression', 'psn.t1.basic-venom'] },
  shieldwall: { roles: { guard: 4, heal: 2, melee: 1 }, likes: ['shield-master', 'bulwark', 'firm-stance', 'intercessor', 'shield-drill', 'no-escape', 'iron-discipline', 'oath-of-protection', 'shield-of-faith', 'protective-prayer', 'verdant-ward', 'armour-of-faith', 'divine-guard', 'consecrated-ground', 'beacon-of-resolve', 'arcane-ward', 'mana-shield', 'ironbark', 'kinetic-barrier', 'farmer', 'soldier'], goods: ['pot.t1.fortifying-powder', 'pot.t1.healing-potion'] },
  skirmishers: { roles: { ranged: 4, speed: 2 }, likes: ['keen-shot', 'marksman', 'camouflage', 'skirmisher', 'fleet', 'ambush-archer', 'skirmish-shot', 'trailblazer', 'spell-lance', 'arcane-bolt', 'phase-step', 'scorch-step', 'inferno-flicker', 'scout', 'courier', 'thoughtstep'], goods: ['gear.caltrops', 'pot.t1.smokestick'] },
  'carrion-crows': { roles: { speed: 2, control: 2, ranged: 1 }, likes: ['camouflage', 'surprise-attack', 'monster-hunter', 'monster-lure', 'beast-pacification', 'vanish', 'quick-step', 'fade-from-sight', 'pickpocket', 'heartseeker', 'fog-bank', 'shepherd', 'smuggler', 'warp-nudge', 'telekinetic-pull'], goods: ['gear.signal-whistle', 'pot.t1.smokestick', 'gear.snare'] },
  hexers: { roles: { control: 4, ranged: 1 }, likes: ['knowledge', 'counterspell', 'turn-undead', 'thornwhip', 'throw-sand', 'arcane-snare', 'lull', 'static-field', 'entangling-roots', 'psychic-static', 'thought-snare', 'mental-scramble', 'sunder-will', 'ember-net', 'judgement', 'burning-hands', 'shardburst', 'seedbomb', 'razorwind', 'ice-prison', 'spirit-shackles', 'chaos-field'], goods: ['pot.t1.tanglefoot-bag', 'pot.t1.flash-pellet', 'pot.t1.alchemists-fire'] },
};

/* ---------------------------------------------------------------- the callings */

/** One way to play a class. Lists go from the most wanted to the least, by the last part of the id. */
interface Calling { id: string; cls: string; want: Want; /** Scores to raise, the primary score first. */ pri: readonly Ability[]; roles: Roles; general: readonly string[]; novice: readonly string[]; adept: readonly string[]; master: readonly string[]; t1?: readonly string[]; t2?: readonly string[]; t3?: readonly string[]; pkg: string; /** Weapons, armour, and shields that this calling is after; anything else is judged by its numbers. */ goods?: readonly string[] }
const role = (melee: number, ranged: number, guard: number, heal: number, control: number, speed: number): Roles => ({ melee, ranged, guard, heal, control, speed });
const w = (s: string): readonly string[] => s.split(' ');
const CALLINGS: readonly Calling[] = [
  { id: 'fighter.wall', cls: 'cls.fighter', want: { hold: 'shield', fights: true }, pri: ['STR', 'SPI', 'DEX'], roles: role(3, 0, 3, 0, 1, 0), pkg: 'acb', general: w('shield-master weapon-specialist firm-stance bulwark counter-attack fleet'), novice: w('shield-drill no-escape combat-mastery'), adept: w('iron-discipline guard-break relentless'), master: w('commanding-presence war-master killing-pursuit') },
  { id: 'fighter.reaver', cls: 'cls.fighter', want: { hold: 'two', fights: true }, pri: ['STR', 'DEX', 'SPI'], roles: role(3, 0, 1, 0, 1, 1), pkg: 'b', general: w('heavy-strike weapon-specialist headlong-rush topple vicious bulwark'), novice: w('combat-mastery no-escape'), adept: w('guard-break relentless iron-discipline'), master: w('war-master killing-pursuit commanding-presence') },
  { id: 'fighter.duelist', cls: 'cls.fighter', want: { hold: 'shield', fights: true }, pri: ['DEX', 'STR', 'INT'], roles: role(3, 0, 2, 0, 1, 2), pkg: 'c', general: w('weapon-specialist finesse-strike counter-attack shield-master skirmisher dodge-roll fleet'), novice: w('combat-mastery shield-drill no-escape'), adept: w('guard-break iron-discipline spiked-armour'), master: w('war-master commanding-presence killing-pursuit') },
  { id: 'berserker.cleaver', cls: 'cls.berserker', want: { hold: 'two', fights: true }, pri: ['STR', 'DEX', 'SPI'], roles: role(3, 0, 1, 0, 0, 2), pkg: 'ca', general: w('weapon-specialist headlong-rush heavy-strike vicious topple fleet'), novice: w('blood-frenzy reckless-charge rage hewing-strike'), adept: w('whirlwind smash deathless-rage'), master: w('red-mist last-stand pain-fuelled') },
  { id: 'berserker.crusher', cls: 'cls.berserker', want: { fights: true }, pri: ['STR', 'DEX', 'SPI'], roles: role(3, 0, 1, 0, 1, 1), pkg: 'ab', general: w('crusher weapon-specialist headlong-rush vicious fleet firm-stance'), novice: w('reckless-charge rage blood-frenzy hewing-strike'), adept: w('smash bonebreaker deathless-rage whirlwind'), master: w('last-stand pain-fuelled') },
  { id: 'berserker.shieldbreaker', cls: 'cls.berserker', want: { hold: 'shield', fights: true }, pri: ['STR', 'SPI', 'DEX'], roles: role(3, 0, 2, 0, 0, 1), pkg: 'cb', general: w('weapon-specialist shield-master headlong-rush firm-stance counter-attack'), novice: w('blood-frenzy rage reckless-charge hewing-strike'), adept: w('deathless-rage smash whirlwind'), master: w('last-stand pain-fuelled') },
  { id: 'rogue.blade', cls: 'cls.rogue', want: { fights: true }, pri: ['DEX', 'INT', 'STR'], roles: role(3, 0, 0, 0, 1, 3), pkg: 'ac', general: w('finesse-strike weapon-specialist surprise-attack tumble dodge-roll fleet acrobatic'), novice: w('backstab quick-step evasion pickpocket'), adept: w('opportunist fade-from-sight throw-sand scatter-caltrops'), master: w('leap-from-shadows impossible-fortune ghost') },
  { id: 'rogue.bow', cls: 'cls.rogue', want: { hold: 'ranged', fights: true }, pri: ['DEX', 'INT', 'SPI'], roles: role(0, 3, 0, 0, 1, 3), pkg: 'b', general: w('keen-shot marksman fleet camouflage surprise-attack weapon-specialist'), novice: w('quick-step evasion pickpocket'), adept: w('fade-from-sight scatter-caltrops throw-sand'), master: w('ghost impossible-fortune leap-from-shadows') },
  { id: 'assassin.blade', cls: 'cls.assassin', want: { fights: true }, pri: ['DEX', 'INT', 'STR'], roles: role(3, 0, 0, 0, 1, 2), pkg: 'bc', general: w('finesse-strike surprise-attack camouflage weapon-specialist tumble fleet'), novice: w('poison-hand marked-for-death vanish heartseeker'), adept: w('coup-de-grace cloak-killer shadow-jump silent-killer'), master: w('perfect-ambush death-mark black-formula') },
  { id: 'assassin.bow', cls: 'cls.assassin', want: { hold: 'ranged', fights: true }, pri: ['DEX', 'INT', 'STR'], roles: role(0, 3, 0, 0, 1, 2), pkg: 'a', general: w('keen-shot marksman camouflage surprise-attack weapon-specialist fleet'), novice: w('marked-for-death heartseeker poison-hand vanish'), adept: w('coup-de-grace silent-killer shadow-jump'), master: w('perfect-ambush death-mark black-formula') },
  { id: 'ranger.archer', cls: 'cls.ranger', want: { hold: 'ranged', fights: true }, pri: ['DEX', 'SPI', 'STR'], roles: role(0, 3, 0, 1, 2, 2), pkg: 'a', general: w('keen-shot marksman weapon-specialist fleet camouflage conviction'), novice: w('hunters-mark ambush-archer fieldcraft'), adept: w('skirmish-shot ambusher trailblazer hazard-setter'), master: w('predators-patience twin-hunt stalker'),
    t1: w('entangling-roots regrowth tanglefoot predators-focus fog-bank wild-step mud-patch'), t2: w('pack-hunt quicksand renewal spike-growth monster-lure') },
  { id: 'ranger.warden', cls: 'cls.ranger', want: { fights: true }, pri: ['SPI', 'STR', 'DEX'], roles: role(2, 1, 1, 2, 2, 1), pkg: 'bca', general: w('conviction inner-light fleet indomitable-spirit channel-energy courageous'), novice: w('hunters-mark monster-hunter fieldcraft'), adept: w('trailblazer hazard-setter'), master: w('twin-hunt stalker'),
    t1: w('regrowth entangling-roots tanglefoot ironbark thorn-lash natures-grasp'), t2: w('renewal pack-hunt call-lightning quicksand') },
  { id: 'cleric.healer', cls: 'cls.cleric', want: { hold: 'shield' }, pri: ['SPI', 'STR', 'INT'], roles: role(1, 1, 2, 3, 1, 0), pkg: 'acb', general: w('inner-light channel-energy indomitable-spirit intercessor guiding-presence sharp-mind'), novice: w('healing-hands protective-prayer'), adept: w('cleansing-light radiant-rebuke'), master: w('miracle-worker final-benediction'),
    t1: w('healing-touch armour-of-faith sacred-flame blessing purify divine-guard consecrated-ground'), t2: w('mass-healing-word beacon-of-resolve searing-lance guardian-angel benediction'), t3: w('mass-heal angelic-bulwark resurrection-light sunburst') },
  { id: 'cleric.judge', cls: 'cls.cleric', want: { hold: 'shield' }, pri: ['SPI', 'STR', 'DEX'], roles: role(1, 3, 1, 1, 2, 0), pkg: 'acb', general: w('sharp-mind channel-energy knowledge inner-light indomitable-spirit tactician'), novice: w('wrath-of-faith turn-undead protective-prayer'), adept: w('radiant-rebuke cleansing-light'), master: w('final-benediction miracle-worker'),
    t1: w('sacred-flame healing-touch guiding-light judgement lightbind dawnbolt radiant-step'), t2: w('searing-lance radiant-burst spirit-shackles blinding-radiance banish-weakness'), t3: w('divine-wrath hammer-of-dawn judgement-of-chains') },
  { id: 'cleric.templar', cls: 'cls.cleric', want: { hold: 'shield', fights: true }, pri: ['SPI', 'STR', 'DEX'], roles: role(2, 1, 3, 2, 0, 0), pkg: 'ab', general: w('inner-light intercessor conviction indomitable-spirit courageous'), novice: w('protective-prayer healing-hands wrath-of-faith'), adept: w('battle-theurge blessed-weapon'), master: w('sacred-champion miracle-worker'), 
    t1: w('healing-touch armour-of-faith smite divine-guard consecrated-ground blessing'), t2: w('divine-smite beacon-of-resolve consecrate-weapon mass-healing-word'), t3: w('angelic-bulwark mass-heal holy-cathedra') },
  { id: 'paladin.guardian', cls: 'cls.paladin', want: { hold: 'shield', fights: true }, pri: ['STR', 'SPI', 'DEX'], roles: role(3, 0, 3, 2, 0, 0), pkg: 'acb', general: w('shield-master inner-light bulwark intercessor weapon-specialist firm-stance'), novice: w('oath-of-protection lay-on-hands sanctified-weapon'), adept: w('shield-of-faith zealous-smite aura-of-courage'), master: w('crusaders-charge beacon-of-the-just avenging-step'),
    t1: w('healing-touch armour-of-faith divine-guard blessing smite consecrated-ground'), t2: w('beacon-of-resolve mass-healing-word divine-smite') },
  { id: 'paladin.crusader', cls: 'cls.paladin', want: { hold: 'two', fights: true }, pri: ['STR', 'SPI', 'DEX'], roles: role(3, 0, 2, 1, 1, 1), pkg: 'bca', general: w('weapon-specialist headlong-rush conviction bulwark inner-light vicious'), novice: w('sanctified-weapon lay-on-hands divine-challenge'), adept: w('zealous-smite holy-retribution aura-of-courage'), master: w('crusaders-charge avenging-step'),
    t1: w('smite healing-touch sacred-flame radiant-step armour-of-faith'), t2: w('divine-smite consecrate-weapon oath-of-vengeance holy-stride') },
  { id: 'wizard.evoker', cls: 'cls.wizard', want: {}, pri: ['INT', 'DEX', 'SPI'], roles: role(0, 3, 0, 0, 2, 1), pkg: 'bca', general: w('sharp-mind channel-energy knowledge tactician inner-light'), novice: w('arcane-reserve dimensional-step spell-savant counterspell'), adept: w('quick-cast spell-echo empowered-cantrip'), master: w('overchannel perfect-formula magic-resistance'),
    t1: w('arcane-bolt burning-hands mage-armour spell-lance ice-ray arcane-salvo phase-step arcane-snare shield-pulse'), t2: w('fireball lightning-line phantom-strike chain-spark shatter arcane-overload'), t3: w('storm-of-annihilation disintegrate meteor-impact') },
  { id: 'wizard.binder', cls: 'cls.wizard', want: {}, pri: ['INT', 'SPI', 'DEX'], roles: role(0, 2, 1, 0, 3, 1), pkg: 'acb', general: w('knowledge channel-energy sharp-mind tactician inner-light'), novice: w('spell-savant counterspell arcane-reserve dimensional-step'), adept: w('quick-cast arcane-resistance spell-echo'), master: w('perfect-formula magic-resistance overchannel'),
    t1: w('arcane-snare spell-lance arcane-ward static-field lull grease mage-armour energize disrupt-focus burning-hands'), t2: w('ice-prison web-field haste fireball gravity-knot sleep'), t3: w('mind-shatter gravity-well vacuum-sphere') },
  { id: 'psion.lance', cls: 'cls.psion', want: { hold: 'shield' }, pri: ['INT', 'DEX', 'STR'], roles: role(0, 3, 1, 0, 2, 1), pkg: 'cab', general: w('sharp-mind channel-energy knowledge tactician inner-light'), novice: w('mind-spear kinetic-push thoughtstep'), adept: w('psychic-echo ego-lash force-blast'), master: w('psychic-overload mindquake'),
    t1: w('mind-spike neural-jolt astral-step telekinetic-push deflection thought-snare mental-scramble'), t2: w('psychic-lance mind-scour neural-drain psychometric-surge'), t3: w('mind-rend-volley psychic-tempest thoughtstorm-lance') },
  { id: 'psion.mender', cls: 'cls.psion', want: { hold: 'shield' }, pri: ['INT', 'SPI', 'STR'], roles: role(0, 2, 1, 2, 3, 1), pkg: 'abc', general: w('channel-energy knowledge inner-light sharp-mind indomitable-spirit'), novice: w('kinetic-push mental-shield thoughtstep mind-spear'), adept: w('iron-mind ego-lash force-blast'), master: w('mindquake master-telekinetic'),
    t1: w('empathic-mend mind-spike thought-snare mental-scramble psychic-static telekinetic-pull focus-transfer'), t2: w('kinetic-barrier psychic-lance ego-whip mind-control psychic-renewal'), t3: w('total-recall mind-fortress synaptic-flood') },
  { id: 'trickster.blade', cls: 'cls.trickster', want: { fights: true }, pri: ['DEX', 'INT', 'SPI'], roles: role(3, 1, 0, 0, 2, 3), pkg: 'ac', general: w('finesse-strike tumble surprise-attack dodge-roll knowledge fleet'), novice: w('spellthief arcane-gambit sleight-of-spell smoke-and-mirrors'), adept: w('hexed-blade dazzle-strike blink-step false-double'), master: w('fatal-misdirection ascendant-deception phantom'),
    t1: w('mage-armour phase-step arcane-bolt arcane-snare static-field force-push'), t2: w('haste phantom-strike invisibility-veil blink') },
  { id: 'trickster.shade', cls: 'cls.trickster', want: { hold: 'ranged', fights: true }, pri: ['DEX', 'INT', 'SPI'], roles: role(0, 3, 0, 0, 2, 2), pkg: 'b', general: w('keen-shot marksman surprise-attack sharp-mind fleet camouflage'), novice: w('sleight-of-spell smoke-and-mirrors'), adept: w('blink-step false-double'), master: w('fatal-misdirection ascendant-deception phantom'),
    t1: w('arcane-bolt arcane-snare phase-step mage-armour grease lull'), t2: w('invisibility-veil web-field phantom-strike haste') },
  { id: 'sorcerer.storm', cls: 'cls.sorcerer', want: {}, pri: ['SPI', 'DEX', 'INT'], roles: role(0, 3, 0, 0, 2, 1), pkg: 'bca', general: w('sharp-mind channel-energy knowledge inner-light tactician'), novice: w('burning-soul blood-surge infernal-grace'), adept: w('volatile-gift blood-vortex warp-step'), master: w('cataclysmic-pulse living-conduit searing-blood'),
    t1: w('chaos-bolt hexflare shardburst scorch-step razorwind crackling-jolt'), t2: w('volatile-fireball black-flame shatterwave shardstorm chain-shock'), t3: w('infernal-rain catastrophe-sphere meteor-line') },
  { id: 'sorcerer.hexer', cls: 'cls.sorcerer', want: {}, pri: ['SPI', 'INT', 'DEX'], roles: role(0, 2, 1, 0, 3, 1), pkg: 'bca', general: w('knowledge channel-energy inner-light indomitable-spirit sharp-mind'), novice: w('blood-surge channel-vitality burning-soul'), adept: w('infernal-familiar warp-step blood-vortex'), master: w('living-conduit searing-blood cataclysmic-pulse'),
    t1: w('ember-net hexflare chaos-bolt sunder-will summon-cinder-imp frigid-grasp unstable-shield warp-nudge'), t2: w('frost-coffin chaos-field gravity-lash summon-rift-hound'), t3: w('chaos-dominion soul-sunder time-fracture') },
  { id: 'druid.mender', cls: 'cls.druid', want: { hold: 'shield' }, pri: ['SPI', 'DEX', 'INT'], roles: role(0, 2, 1, 3, 2, 0), pkg: 'bac', general: w('channel-energy inner-light sharp-mind indomitable-spirit guiding-presence'), novice: w('natures-recovery verdant-ward thornwhip'), adept: w('rootsnare barkskin stormcaller'), master: w('circle-renewal wrath-of-the-wild'),
    t1: w('regrowth thorn-dart entangling-roots ironbark tanglefoot seedbomb'), t2: w('renewal call-lightning quicksand pack-hunt'), t3: w('greater-renewal earthshaker storm-shelter') },
  { id: 'druid.storm', cls: 'cls.druid', want: { hold: 'shield' }, pri: ['SPI', 'DEX', 'INT'], roles: role(0, 3, 0, 1, 3, 0), pkg: 'cba', general: w('sharp-mind channel-energy knowledge inner-light tactician'), novice: w('thornwhip verdant-ward'), adept: w('stormcaller rootsnare'), master: w('wrath-of-the-wild circle-renewal'),
    t1: w('seedbomb thorn-dart entangling-roots earthen-spike regrowth tanglefoot'), t2: w('call-lightning thorn-burst winter-bite spike-growth'), t3: w('earthshaker maelstrom tempest-strike') },
  { id: 'druid.shaper', cls: 'cls.druid', want: { hold: 'shield' }, pri: ['SPI', 'INT', 'DEX'], roles: role(3, 0, 2, 2, 1, 2), pkg: 'bac', general: w('inner-light indomitable-spirit courageous channel-energy conviction'), novice: w('wild-shape natures-recovery thornwhip'), adept: w('rootsnare stormcaller'), master: w('great-shape circle-renewal'),
    t1: w('regrowth entangling-roots seedbomb tanglefoot thorn-dart'), t2: w('renewal thorn-burst pack-hunt call-lightning'), t3: w('greater-renewal avatar-of-the-wild earthshaker') },
];
/** The last part of an id. */
const tail = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
/** Ids in the lists of the builder that the data does not have. The tests want none. */
export function unknownNames(db: Db): string[] {
  const out: string[] = [];
  for (const c of CALLINGS) {
    const trad = db.classes.get(c.cls).powers?.trad;
    for (const x of c.general) if (!db.talents.has(`gen.${x}`)) out.push(`gen.${x}`);
    for (const [t, l] of [['novice', c.novice], ['adept', c.adept], ['master', c.master]] as const) for (const x of l) if (db.talents.find(`tal.${tail(c.cls)}.${x}`)?.tier !== t) out.push(`${c.id}: ${t} ${x}`);
    for (const [t, l] of [[1, c.t1], [2, c.t2], [3, c.t3]] as const) for (const x of l ?? []) if (db.powers.find(`pow.${trad}.${x}`)?.tier !== t) out.push(`${c.id}: Tier ${t} ${x}`);
  }
  const all = new Set([...db.talents.all, ...db.powers.all, ...db.backgrounds.all].map((x) => tail(x.id)));
  for (const s of STYLES) { for (const x of LEAN[s].likes) if (!all.has(x)) out.push(`${s}: ${x}`); for (const x of LEAN[s].goods) if (!lot(db, { e: x })) out.push(`${s}: ${x}`); }
  return out;
}

/* ------------------------------------------------------------------- choosing */

/** Draws one by weight. Nothing with a weight of 0 is ever drawn. */
function draw<T>(pick: Chance, l: readonly T[], weight: (x: T) => number): T | undefined {
  const ws = l.map((x) => Math.max(0, Math.round(weight(x)))), sum = ws.reduce((a, b) => a + b, 0);
  if (!sum) return undefined;
  let n = pick(sum);
  for (let i = 0; i < l.length; i++) { n -= ws[i]; if (n < 0) return l[i]; }
  return undefined;
}
/** Order of preference with what the style likes moved forward, and then one of the first three: usually the first. */
function prefer(pick: Chance, l: readonly string[], ok: (x: string) => boolean, likes: readonly string[] = []): string | undefined {
  const free = l.map((x, i) => ({ x, v: i - (likes.includes(tail(x)) ? 2.5 : 0) })).filter((x) => ok(x.x)).sort((a, b) => a.v - b.v).slice(0, 3);
  return draw(pick, free, (x) => [6, 3, 1][free.indexOf(x)])?.x;
}
const fitOf = (c: Calling, s: Style | undefined): number => { let n = 0; if (s) for (const [k, v] of Object.entries(LEAN[s].roles)) n += v * c.roles[k as keyof Roles]; return n; };
/** How well an ancestry carries a calling: its scores where they count, HP, and Speed. */
function carries(db: Db, c: Calling, anc: string): number {
  const a = db.ancestries.get(anc), v = (x: Ability): number => a.base[ABILITIES.indexOf(x)], human = a.traits.includes('anc.human.versatile') ? 1 : 0;
  let n = 3 * (v(c.pri[0]) + human) + 1.5 * v(c.pri[1]) + 0.5 * v(c.pri[2]) + (a.hp - 7) * (c.roles.guard + c.roles.melee > 3 ? 0.5 : 0.2) + (a.spd - 5) * 0.4;
  // A Small Hero cannot use Heavy weapons, and metal in use stops Deep Elf Magic (2355).
  if (isSmall(db, anc) && c.want.hold === 'two') n -= 5;
  if (anc === 'anc.deep-elf' && !METAL_FREE.includes(c.id)) n = -99;
  return n;
}
const METAL_FREE = ['rogue.bow', 'assassin.bow', 'ranger.archer', 'wizard.evoker', 'wizard.binder', 'sorcerer.storm', 'sorcerer.hexer', 'druid.mender', 'druid.storm', 'druid.shaper', 'trickster.blade', 'trickster.shade'];

/** Equips a Hero like `dress`, and among the best ways to use the hands takes the one that leaves the fewest misfits. `v` tells what the equipment is worth to this calling. */
function suit(db: Db, h: HeroRecord, want: Want): { hero: HeroRecord; v: number; bad: number } {
  const l = holds(db, h, want), fit = (x: Hands, hv: number): { hero: HeroRecord; v: number; bad: number } => {
    const hero = dress(db, h, want, x), chest = hero.items.find((i) => i.slot === 'chest'), a = chest ? gear(db).armour(chest) : null;
    return { hero, bad: misfits(db, hero).length, v: hv * (want.fights ? 1 : 0.35) + (a ? ((a.ad + 1) / 2 + a.adFlat + a.av + a.dexPen * (h.ab[1] > 2 ? 0.55 : 0.2) - Math.max(0, 6 - (a.maxSpeed ?? 9)) * 0.3) * 1.1 : 0) };
  };
  let best: ReturnType<typeof fit> | null = null;
  for (const x of l.slice(0, 40)) {
    if (x.v <= -8) break;
    const y = fit(x.x, x.v);
    if (!best || y.bad < best.bad) best = y;
    if (!best.bad) break;
  }
  return best ?? fit({}, -4);
}

/* ---------------------------------------------------------------------- names */

/** Names in the way of the ready-made Heroes: two plain words that tell where somebody comes from and what is said about them. */
const NAMES: Record<string, readonly [string, string]> = {
  human: ['Ash Barrow Bright Candle Cole Dusk Fallow Grey Harrow Hedge Lantern Marsh Mill Rook Salt Thatch Toll Wayne Winter Writ', 'bridge combe croft den fold ford garth hand hurst lock mark mere reeve row stead ward well wick wright yard'],
  halfling: ['Apple Barley Bramble Butter Button Clover Crumb Fennel Hazel Honey Kettle Nettle Oat Pepper Plum Tansy Thimble Turnip', 'bank brook burrow dapple down foot gate hatch heel jar ladle lea patch pocket step tuck whistle'],
  dwarf: ['Anvil Basalt Bellows Brand Cairn Chisel Coal Copper Deep Flint Forge Granite Hearth Iron Lode Ore Slag Stone Tin', 'back barrow beam bolt born brow delve girder grip hod hold jaw keel lamp lintel rivet shoulder vault'],
  elf: ['Alder Birch Cinder Dew Fern Frost Heron Larch Linden Mist Moth Rime Rowan Silver Star Swan Vesper Willow', 'branch cadence drift fall feather flight glance hollow lace leaf light reed rill shade song thread veil whisper'],
  gnome: ['Bobbin Brass Cog Copper Dial Fidget Flask Gimlet Glass Lens Pewter Quill Ratchet Solder Spindle Tinder Trinket Whittle', 'bit block case clasp dram fuse gauge hinge key latch nib peg pin spring stopper tally tick wick'],
  goblin: ['Bile Crack Fleck Gnaw Grub Jag Mould Nag Pox Rag Rust Scab Skid Slop Snag Spit Tallow Weevil', 'button claw drip ear finger flap grin heel knuckle nail nose pinch rattle snout splint tooth twist wart'],
  orc: ['Ash Bear Bone Brawn Dread Drum Elk Gore Hide Horn Hull Maw Ox Ram Scar Smoke Thunder Wolf', 'arm back breaker brand chest fist girth heave hoof jaw neck oath reaver skull splitter stride tusk yoke'],
  ratkin: ['Alley Attic Barrel Cellar Chitter Cistern Drain Gutter Lint Mildew Nibble Pantry Rafter Refuse Scurry Sewer Skitter Soot', 'bite chew creep dash fur gnaw hide nest nip nook paw pelt scrap scritch tail tuft twitch whisker'],
  'deep-elf': ['Bane Dusk Ebon Gloam Hush Ink Lull Mirk Murk Night Obsidian Onyx Pall Raven Shroud Sloe Umber Velvet', 'barb blossom chasm choir cowl dirge ember fathom glass lash mantle needle orchid silk spire thorn vigil web'],
  demonborn: ['Ash Bitter Brimstone Candle Char Coal Contrite Fallen Fever Furnace Gall Grief Pyre Scorch Sorrow Sulphur Tithe Wrath', 'bargain brand crown debt ember flame horn kiss lament mercy omen penance pledge scar spark tear toll wick'],
  drakeblood: ['Amber Basalt Bronze Cinder Copper Crag Dune Garnet Gold Jade Lava Ochre Opal Ruby Scale Slate Summit Verdigris', 'breath brow claw coil crest fang flare gaze maw plume ridge roar rend spine tail wake ward wing'],
};
/** A name for this ancestry that is neither printed in the book nor in `not`. */
export function nameFor(db: Db, anc: string, pick: Chance, not: readonly string[] = []): string {
  const [a, b] = (NAMES[tail(anc)] ?? NAMES.human).map((x) => x.split(' ')), used = new Set([...db.heroes.all.map((h) => h.name), ...not].map((x) => x.toLowerCase()));
  for (let n = 0; n < 500; n++) {
    const x = a[(pick(a.length) + n) % a.length], y = b[(pick(b.length) + n) % b.length], name = x + y;
    // Three equal letters in a row, or the same word twice, read badly.
    if (used.has(name.toLowerCase()) || x.toLowerCase() === y || /(.)\1\1/i.test(name) || name.length > 14) continue;
    return name;
  }
  return `${a[0]}${b[0]}`;
}

/* -------------------------------------------------------------------- building */

export interface HeroWish { id?: string; name?: string; lvl: number; cls?: string; anc?: string; bg?: string; style?: Style; /** One of `callings()`. */ calling?: string; /** Matched play: no difference for a chosen Hero, and kept for the check. */ matched?: boolean; /** Names, and ids of classes, ancestries, and backgrounds, that are not wanted. */ not?: readonly string[]; /** The party has a rare ancestry already. */ rare?: boolean; /** Coins to spend on top of the starting coins. With a party, the pool is spent together. */ coins?: number; /** Leave the starting coins unspent. */ save?: boolean }
export interface Sale { hero: string; name: string; price: number }
export interface Made extends Built { calling: string; roles: Roles; want: Want; /** Starting coins and added coins, before shopping. */ purse: number; bought: Sale[] }
/** The ways of playing a class that the builder knows. */
export const callings = (cls?: string): { id: string; cls: string; roles: Roles }[] => CALLINGS.filter((c) => !cls || c.cls === cls).map((c) => ({ id: c.id, cls: c.cls, roles: { ...c.roles } }));

/** A calling as whole ids, the most wanted first, for a page that suggests and does not decide. */
export interface Bent { id: string; cls: string; want: Want; /** Scores to raise, the primary score first. */ pri: readonly Ability[]; roles: Roles; general: string[]; novice: string[]; adept: string[]; master: string[]; /** Powers of Tier 1, 2, and 3. */ powers: string[][]; pkg: string[] }
export function bentOf(db: Db, id: string): Bent {
  const c = CALLINGS.find((x) => x.id === id), k = c && db.classes.get(c.cls), of = (l: readonly string[] | undefined, head: string): string[] => (l ?? []).map((x) => `${head}.${x}`);
  if (!c || !k) throw new Error(`There is no calling "${id}".`);
  return { id, cls: c.cls, want: { ...c.want }, pri: c.pri, roles: { ...c.roles }, general: of(c.general, 'gen'), novice: of(c.novice, `tal.${tail(c.cls)}`), adept: of(c.adept, `tal.${tail(c.cls)}`), master: of(c.master, `tal.${tail(c.cls)}`), powers: [c.t1, c.t2, c.t3].map((l) => of(l, `pow.${k.powers?.trad}`)), pkg: [...c.pkg].map((x) => `pkg.${tail(c.cls)}.${x}`) };
}
/** Sensible answers for the next Level of any legal Hero of this calling. */
export const levelUp = (db: Db, h: HeroRecord, calling: string, pick: Chance): Answers => { const c = CALLINGS.find((x) => x.id === calling)!; return gainFor(db, h, c, pick, [], planScores(db, c, Math.min(10, h.lvl + 1), pick)); };

/** Picks the Talent that fits best among those allowed: it has to do something with this equipment and these Powers, and must not clash. */
function talentFor(db: Db, h: HeroRecord, l: readonly string[], q: Ask, pick: Chance, likes: readonly string[]): string {
  const ok = (x: string): boolean => !!q.options.find((o) => o.id === x && !o.no);
  const test = (x: string): HeroRecord => ({ ...h, talents: [...h.talents, x], picks: { ...h.picks, ...(x === 'gen.weapon-specialist' ? { [x]: category(db, h) } : {}) } });
  const was = misfits(db, h).length, good = (x: string): boolean => ok(x) && misfits(db, test(x)).length <= was;
  return prefer(pick, l, good, likes) ?? prefer(pick, q.options.map((o) => o.id), good, likes) ?? q.options.find((o) => !o.no)!.id;
}
/** The category of Weapon Specialist for the weapon in hand (2628). */
export function category(db: Db, h: HeroRecord): string {
  const x = factsOf(db, h, false).held.find(Boolean);
  return !x ? 'blunt' : x.traits.includes('ranged') ? 'ranged' : !melee(x) ? 'thrown' : typeOf(x) ?? 'blunt';
}
function powersFor(pick: Chance, c: Calling, tier: 1 | 2 | 3, q: Ask, n: number, likes: readonly string[]): string[] {
  const l = ((tier === 1 ? c.t1 : tier === 2 ? c.t2 : c.t3) ?? []), ok = q.options.filter((o) => !o.no).map((o) => o.id), out: string[] = [], id = (x: string): string | undefined => ok.find((y) => tail(y) === x);
  // The first Power of the list is what the calling is about: it is always learned.
  if (l.length && id(l[0])) out.push(id(l[0])!);
  while (out.length < n) { const x = prefer(pick, l.map((y) => id(y) ?? ''), (y) => !!y && !out.includes(y), likes) ?? ok.find((y) => !out.includes(y)); if (!x) break; out.push(x); }
  return out.slice(0, n);
}
/** Scores raised at each Level. The primary score rises with every gain, and the others follow where they still help. A Level of 4, 6, or 8 that is not here takes a General Talent. */
type ScorePlan = Record<number, Ability[]>;
function planScores(db: Db, c: Calling, lvl: number, pick: Chance): ScorePlan {
  const out: ScorePlan = {};
  for (const x of db.heroTables.progression) if (x.level > 1 && x.level <= lvl) for (const g of x.grants) {
    if (g.t === 'scores') out[x.level] = [c.pri[0], pick(4) ? c.pri[1] : c.pri[2]];
    else if (g.t === 'choice' && (x.level === 4 || (x.level === 8 ? pick(3) > 0 : !pick(3)))) out[x.level] = [c.pri[0]];
  }
  return out;
}
/** The answers for one Level of a calling. */
function gainFor(db: Db, h: HeroRecord, c: Calling, pick: Chance, likes: readonly string[], plan: ScorePlan): Answers {
  const a: Answers = {}, k = db.classes.get(h.cls), next = h.lvl + 1;
  for (let n = 0; n < 20; n++) {
    const q = gainAsks(db, h, a).find((x) => (x.id === 'swap.out' ? k.archetype !== 'Martial' && a['swap.out'] === undefined : !answered(x)));
    if (!q) break;
    if (q.id === 'scores') a.scores = [...plan[next]];
    else if (q.id === 'choice') a.choice = [plan[next] ? 'scores' : 'general'];
    else if (q.id === 'general') a.general = [talentFor(db, h, c.general.map((x) => `gen.${x}`), q, pick, likes)];
    else if (q.id === 'gen.weapon-specialist') a[q.id] = [category(db, h)];
    else if (q.id === 'tal.druid.great-shape') a[q.id] = [q.options[pick(q.options.length)].id];
    else if (q.id === 'talent') { const t = q.options.map((o) => db.talents.get(o.id).tier)[0] as 'novice' | 'adept' | 'master'; a.talent = [talentFor(db, h, c[t].map((x) => `tal.${tail(c.cls)}.${x}`), q, pick, likes)]; }
    else if (q.id === SAVANT) a[q.id] = powersFor(pick, c, 1, q, 2, likes);
    else if (q.id === 'learn' || q.id === 'swap.in') { const top = Math.max(...q.options.map((o) => db.powers.get(o.id).tier)) as 1 | 2 | 3; a[q.id] = powersFor(pick, c, top, q, 1, likes); }
    else if (q.id === 'swap.out') {
      // At a Level that teaches nothing, a weaker Power gives way to one of the highest tier. Two Powers of Tier 1 are kept, and so is the first of the list.
      const top = Math.max(1, ...Object.entries(k.powers?.access ?? {}).filter(([, l]) => l <= next).map(([t]) => Number(t))), now = { ...h, talents: [...h.talents, ...(a.talent ?? []), ...(a.general ?? [])] }, own = h.powers.map((p) => db.powers.get(p)).filter((p) => p.tier > 0), low = own.filter((p) => p.tier === 1), list = c.t1 ?? [];
      const rank = (x: string): number => { const i = list.indexOf(tail(x)); return i < 0 ? 99 : i; }, out = low.length > 2 && top > 1 && own.filter((p) => p.tier === top).length < 3 && (top === 2 ? c.t2 : c.t3)?.length ? low.filter((p) => misfits(db, { ...now, powers: h.powers.filter((x) => x !== p.id) }).length <= misfits(db, now).length).sort((x, y) => rank(y.id) - rank(x.id))[0] : null;
      a['swap.out'] = out && rank(out.id) > 0 ? [out.id] : [];
    } else a[q.id] = q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id);
  }
  if (!a['swap.out']?.length) { delete a['swap.out']; delete a['swap.in']; }
  return a;
}
/** A club costs nothing (3639): whoever has no weapon to hold takes one. */
function armed(db: Db, h: HeroRecord, want: Want): HeroRecord {
  const best = holds(db, h, want).find((x) => x.v > -8), i = best && (best.x.both ?? best.x.main);
  return i !== undefined && gear(db).weapon(h.items[i]) && (!want.fights || want.hold === 'ranged' || isMelee(db, h.items[i].e)) ? h : { ...h, items: [...h.items, { e: 'wpn.club', q: 1 }] };
}
/** One coherent Hero of any Level from 1 to 10. */
export function quickHero(db: Db, pick: Chance, o: HeroWish): Made {
  if (!Number.isInteger(o.lvl) || o.lvl < 1 || o.lvl > 10) throw new Error('A Hero is of Level 1 to 10.');
  const not = o.not ?? [], likes = o.style ? LEAN[o.style].likes : [], some = <T>(x: T | undefined, l: string): T => { if (x === undefined) throw new Error(`Nothing is left to choose for the ${l}.`); return x; };
  const c = some(draw(pick, CALLINGS.filter((x) => (o.calling ? x.id === o.calling : o.cls ? x.cls === o.cls : !not.includes(x.cls))), (x) => { const v = o.anc ? carries(db, x, o.anc) : 0; return (4 + fitOf(x, o.style) ** 2) * (o.anc ? (v < -90 ? 1 : 20 * 1.5 ** v) : 10); }), 'class');
  const ancs = db.ancestries.all.filter((a) => (o.anc ? a.id === o.anc : !not.includes(a.id) && !(o.rare && a.rare))), top = Math.max(...ancs.map((a) => carries(db, c, a.id)));
  const anc = some(draw(pick, ancs, (a) => { const less = top - carries(db, c, a.id); return less > 6 ? 0 : 100 * 0.66 ** less * (a.rare ? 0.6 : 1); }) ?? ancs[0], 'ancestry').id;
  const want: Want = { ...c.want, ...(anc === 'anc.deep-elf' ? { free: true } : {}) };
  let d = draft(o.id ?? 'hero', '');
  d = choose(db, d, 'anc', anc);
  // A background is judged by its score, by what the calling can do with its rule, and by what its Hero can equip.
  const k = db.classes.get(c.cls), bgs = db.backgrounds.all.filter((b) => (o.bg ? b.id === o.bg : !not.includes(b.id)));
  const castWith = (id: string): number => (k.cast ? scores(db, { anc, bg: id, cls: c.cls, picks: { 'anc.human.versatile': c.pri[0] } })[ABILITIES.indexOf(k.cast)] : 1), able = Math.min(1, Math.max(...bgs.map((b) => castWith(b.id))));
  const bgWeight = (id: string): number => {
    const b = db.backgrounds.get(id), up = b.scores ? (Object.keys(b.scores)[0] as Ability) : null, i = up ? c.pri.indexOf(up) : -1;
    let n = up ? [26, 12, 5][i] ?? 1 : 8;
    const ab = scores(db, { anc, bg: id, cls: c.cls, picks: { 'anc.human.versatile': c.pri[0] } }), who = { anc, ab };
    for (const x of b.items) { const it: ItemInst = { e: x.e, q: x.q }; if (equipNo(db, who, it)) n *= 0.25; }
    // Nobody should cast with a score below +1 when the background can help it.
    if (castWith(id) < able) return 0;
    if (id === 'bg.apprentice') n *= k.nrg ? 1.6 : 0.5;
    if (id === 'bg.farmer' && c.roles.guard + c.roles.melee > 3) n *= 1.5;
    if (likes.includes(tail(id))) n *= 2.2;
    return Math.max(1, n * 4);
  };
  d = choose(db, d, 'bg', some(draw(pick, bgs, (b) => bgWeight(b.id)), 'background').id);
  d = choose(db, d, 'cls', c.cls);
  d.name = o.name ?? nameFor(db, anc, pick, not);
  const answer = (id: string, f: (q: Ask) => string[]): void => { const q = asks(db, d).find((x) => x.id === id); if (q && !answered(q)) d = choose(db, d, id, f(q)); };
  answer('anc.human.versatile', () => [c.pri[0]]);
  answer('anc.deep-elf.deep-elf-magic', (q) => [some(prefer(pick, k.powers?.trad === 'arcane' ? w('phase-step energize arcane-step mage-armour') : w('mage-armour phase-step arcane-snare energize'), (x) => q.options.some((y) => y.id === x), likes), 'Deep Elf Magic')]);
  answer('anc.demonborn.fiendish-legacy', (q) => [q.options[c.roles.melee > 1 ? 2 : 1 + pick(2)].id]);
  answer('anc.drakeblood.draconic-resistance', (q) => [q.options[pick(q.options.length)].id]);
  answer('powers', (q) => powersFor(pick, c, 1, q, q.need, likes));
  // The package that the calling is after, if its scores allow it, and otherwise the next.
  answer('pkg', (q) => {
    const ok = q.options.filter((x) => !x.no), l = [...c.pkg].map((y) => ok.find((x) => x.id.endsWith(`.${y}`))).filter((x) => !!x);
    // Whoever fights beside their Powers would rather have another package than a weapon that their scores do not carry.
    const hand = (id: string): number => holds(db, { anc, cls: c.cls, ab: scoresOf(db, d), items: starting(db, { ...d, a: { ...d.a, pkg: [id] } }) }, want)[0]?.v ?? -9;
    if (c.want.fights && k.cast === c.pri[0]) l.sort((x, y) => hand(y.id) - c.pkg.indexOf(y.id.slice(-1)) - hand(x.id) + c.pkg.indexOf(x.id.slice(-1)));
    return [(l[0] ?? ok[0]).id];
  });
  if (asks(db, d).some((x) => x.id === 'bg.apprentice')) { d = choose(db, d, 'bg.apprentice', pick(2) ? 'arcane' : 'divine'); const l = db.scrolls.all.filter((x) => x.tier === 1 && x.id.startsWith(`scr.${d.a['bg.apprentice'][0]}.`)); const x = [pick(l.length), pick(l.length), pick(l.length)]; d = { ...d, a: { ...d.a, scrolls: x.map((n) => l[n].id) }, dice: { ...d.dice, scrolls: x.map((n) => n + 1) } }; }
  const ab = scores(db, { anc, bg: d.a.bg[0], cls: c.cls, picks: { 'anc.human.versatile': d.a['anc.human.versatile']?.[0] ?? '' } });
  answer('bg.artisan', (q) => { const v = (x: string): number => { const e = x.slice(x.indexOf(':') + 1), it: ItemInst = { e, q: 1 }; return equipNo(db, { anc, ab }, it) ? -20 : e.startsWith('wpn.') ? worth(db, { ab }, it, true) + (c.want.fights ? 5 : 0) : 6; }; return [[...q.options].sort((x, y) => v(y.id) - v(x.id))[0].id]; });
  // Equipment comes before Talents: the scores of the final Level are planned, weapons and armour are bought for them, and the Talents are chosen to suit.
  const bare = finish(db, { ...d, a: { ...d.a, general: ['gen.fleet'], talent: [db.talents.all.find((t) => t.cls === c.cls && t.tier === 'novice')!.id] } }), plan = planScores(db, c, o.lvl, pick), last = [...bare.hero.ab] as HeroRecord['ab'];
  for (const l of Object.values(plan)) for (const x of l) last[ABILITIES.indexOf(x)]++;
  // A starting item that waited in Storage for a score comes out of it with the Level that brings the score, and is not bought twice.
  const waits = bare.storage.filter((x) => equipNo(db, { ...bare.hero, ab: last }, x)), own = [...bare.hero.items, ...bare.storage.filter((x) => !waits.includes(x))];
  const purse = bare.coins + (o.coins ?? 0), bought: Sale[] = [], kit = { hero: suit(db, armed(db, { ...bare.hero, items: own, ab: last, talents: [] }, want), want).hero, want }, coins = Math.min(1, purse) + fitOut(db, [kit], Math.max(0, purse - 1), bought), items = kit.hero.items;
  let h: HeroRecord = { ...kit.hero, powers: bare.hero.powers };
  const l1 = (id: 'general' | 'talent', l: readonly string[]): void => { const q = asks(db, d).find((x) => x.id === id)!, t = talentFor(db, h, l, q, pick, likes); d = choose(db, d, id, t); h = { ...h, talents: [...h.talents, t], picks: { ...h.picks, ...(t === 'gen.weapon-specialist' ? { [t]: category(db, h) } : {}) } }; };
  l1('general', c.general.map((x) => `gen.${x}`));
  answer('gen.weapon-specialist', () => [category(db, h)]);
  l1('talent', c.novice.map((x) => `tal.${tail(c.cls)}.${x}`));
  answer(SAVANT, (q) => powersFor(pick, c, 1, q, 2, likes));
  const b = finish(db, d), out: Made = { ...b, storage: waits, coins, calling: c.id, roles: { ...c.roles }, want, purse, bought };
  while (out.hero.lvl < o.lvl) { const a = gainFor(db, { ...out.hero, ab: last, items }, c, pick, likes, plan); out.hero = gainLevel(db, out.hero, a); out.gains.push(a); }
  out.hero = suit(db, { ...out.hero, items }, want).hero;
  if (!o.save) out.coins = shop(db, [out], out.coins, pick, o.style).coins;
  return out;
}

/* -------------------------------------------------------------------- shopping */

/** What a Hero has a use for, with how often, the most useful first. */
function wishes(db: Db, m: Made, style: Style | undefined, healer: boolean): { e: string; most: number; v: number }[] {
  const h = m.hero, out: { e: string; most: number; v: number }[] = [], k = db.classes.get(h.cls), add = (e: string, most: number, v: number): void => { out.push({ e, most, v }); };
  add('pot.t1.healing-potion', 2, 9); add('pot.t2.potion-of-greater-healing', 1, 4);
  if (m.want.fights) {
    if (h.talents.some((t) => t === 'tal.assassin.poison-hand' || t === 'tal.assassin.black-formula')) { add('psn.t1.basic-venom', 4, 8); add('psn.t1.rotgut-toxin', 3, 6); add('psn.t2.serpents-bite', 2, 5); }
    else add('psn.t1.basic-venom', 2, 4);
    add('pot.t1.oil-of-lesser-sharpness', 1, 3);
    if (m.roles.melee > 1) { add('pot.t1.potion-of-aggression', 2, 4); add('pot.t2.potion-of-rampage', 1, 3); }
  } else if (k.powers) {
    // Scrolls of the own tradition, for Powers that this Hero has not learned.
    const own = new Set(h.powers.map(tail));
    for (const x of k.powers.trad === 'arcane' ? w('arcane-bolt burning-hands thunderwave shield') : k.powers.trad === 'divine' ? w('cure-wounds guiding-bolt bless') : []) if (!own.has(x)) add(`scr.${k.powers.trad}.t1.scroll-of-${x}`, 1, 3);
    add('pot.t1.acid', 2, 4); add('pot.t1.alchemists-fire', 1, 3);
  }
  if (!healer) add('gear.bandages', 1, 5);
  if (m.roles.guard > 2) add('pot.t1.fortifying-powder', 1, 4);
  if (m.roles.control > 1) add('pot.t1.tanglefoot-bag', 1, 4);
  if (m.roles.speed > 1) add('gear.caltrops', 1, 3);
  add('pot.t1.antitoxin', 1, 2);
  if (style) for (const e of LEAN[style].goods) { const x = out.find((y) => y.e === e); if (x) { x.v += 3; x.most++; } else add(e, 1, 6); }
  return out.filter((x) => lot(db, { e: x.e }));
}
/** Buys the weapons, armour, and shields that help most for their price, as long as something helps. What a better purchase replaces is never bought at all. Changes the Heroes in place, and gives back what is left. */
function fitOut(db: Db, l: Pick<Made, 'hero' | 'want'>[], coins: number, bought: Sale[]): number {
  const kit = market(db).filter((x) => /^(wpn|arm|shd)\./.test(x.it.e)).map((x) => ({ ...x, id: itemId(x.it) })), mine: { m: (typeof l)[number]; it: ItemInst; price: number; sale: Sale }[] = [];
  type Offer = { m: (typeof l)[number]; it: ItemInst; v: number; hero: HeroRecord; price: number };
  // What each thing would do for a Hero stays true until that Hero gets something else.
  const offers = new Map<(typeof l)[number], Offer[]>();
  const look = (m: (typeof l)[number]): Offer[] => {
    const now = suit(db, m.hero, m.want), own = new Set(m.hero.items.map(itemId));
    return kit.flatMap((x): Offer[] => {
      if (x.price > left || equipNo(db, m.hero, x.it) || own.has(x.id)) return [];
      const y = suit(db, { ...m.hero, items: [...m.hero.items, structuredClone(x.it)] }, m.want), gain = y.v - now.v + 3 * (now.bad - y.bad);
      return gain < 0.75 || y.bad > now.bad ? [] : [{ m, it: x.it, v: gain / Math.sqrt(Math.max(1, x.price)), hero: y.hero, price: x.price }];
    });
  };
  let left = coins;
  for (let n = 0; n < 40; n++) {
    let best: Offer | null = null;
    for (const m of l) {
      if (!offers.has(m)) offers.set(m, look(m));
      for (const x of offers.get(m)!) if (x.price <= left && (!best || x.v > best.v)) best = x;
    }
    if (!best) break;
    const { m, it, price } = best, sale = { hero: m.hero.id, name: itemName(db, it), price };
    m.hero = best.hero; left -= price; offers.delete(m); bought.push(sale); mine.push({ m, it, price, sale });
    for (const b of [...mine]) {
      const i = b.m.hero.items.findIndex((x) => itemId(x) === itemId(b.it));
      if (b.m !== m || b.m.hero.items[i].slot) continue;
      m.hero = { ...m.hero, items: m.hero.items.filter((_, k) => k !== i) };
      // Coins that come back may pay for what was too dear before.
      left += b.price; offers.clear(); mine.splice(mine.indexOf(b), 1); bought.splice(bought.indexOf(b.sale), 1);
    }
  }
  return left;
}
/** Spends the pooled coins of a party at list price (3336): a potion for everybody, then the equipment that helps most for its price, and then what is useful in a fight. Changes the Heroes in place, and gives back what is left. */
export function shop(db: Db, l: Made[], coins: number, pick: Chance, style?: Style): { coins: number; bought: Sale[] } {
  const bought: Sale[] = [], healer = l.some((m) => m.roles.heal > 1);
  let left = coins;
  const take = (m: Made, it: Finished): void => { const p = lot(db, it)!.price, r = buy(db, m.hero, it, left); left = r.coins; m.hero = r.hero; bought.push({ hero: m.hero.id, name: itemName(db, it as ItemInst), price: p }); };
  for (const m of l) if (left >= 1 && !m.hero.items.some((i) => i.e === 'pot.t1.healing-potion')) take(m, { e: 'pot.t1.healing-potion' });
  left = fitOut(db, l, left, bought);
  const open = l.map((m) => ({ m, l: wishes(db, m, style, healer) }));
  for (let n = 0; n < 80 && left > 0; n++) {
    const can = open.flatMap(({ m, l: ws }) => ws.filter((x) => lot(db, x)!.price <= left && m.hero.items.filter((i) => i.e === x.e).reduce((s, i) => s + i.q, 0) < x.most).map((x) => ({ m, x, v: x.v * 3 - 2 * lot(db, x)!.price - 3 * m.hero.items.filter((i) => i.e === x.e).reduce((s, i) => s + i.q, 0) })));
    if (!can.length) break;
    const top = Math.max(...can.map((x) => x.v)), c = draw(pick, can.filter((x) => x.v >= top - 6), (x) => 1 + x.v - top + 6)!;
    take(c.m, { e: c.x.e });
  }
  for (const m of l) m.bought.push(...bought.filter((x) => x.hero === m.hero.id));
  return { coins: left, bought };
}

/* --------------------------------------------------------------------- parties */

export interface PartyWish { size: number; lvl: number; style?: Style; /** The battlefield is pitch-dark, and without a Light Source nobody sees anything there: one Coin of the pool is for a Torch. */ dark?: boolean; /** Coins that the format adds to the pool of starting coins. */ coins?: number; /** Classes that have to be in it, in the order of the Heroes. */ cls?: readonly string[]; /** Names, and ids of classes, ancestries, and backgrounds, that are not wanted. */ not?: readonly string[]; /** Prefix of the ids of the Heroes. */ id?: string }
export interface MadeParty { heroes: HeroRecord[]; /** Index of the Party Leader. */ leader: number; made: Made[]; style: Style | null; /** The pool before shopping (3336). */ pool: number; /** Unspent coins, which are discarded when the adventure begins. */ left: number; bought: Sale[] }
/** Is every need of a party met: somebody who fights at arm's length, somebody who shoots or casts, somebody who protects, and somebody who heals or controls? */
export function covers(l: readonly { roles: Roles }[]): { melee: boolean; ranged: boolean; guard: boolean; support: boolean } {
  const has = (f: (r: Roles) => boolean): boolean => l.some((x) => f(x.roles));
  return { melee: has((r) => r.melee > 1), ranged: has((r) => r.ranged > 1), guard: has((r) => r.guard > 1), support: has((r) => r.heal > 1 || r.control > 1) };
}
/** A light in the hands of whoever can spare one, since it shines only there (4652): from a free Hand, or else in place of a second weapon or a shield, which goes into the pack. A Torch is bought (1 Coin) if nobody has a light. */
function torch(db: Db, l: Made[], pay: boolean): boolean {
  const at = (m: Made, k: string): ItemInst | undefined => m.hero.items.find((i) => i.slot === k), own = (m: Made): number => m.hero.items.findIndex((i) => i.e === 'gear.lantern' || i.e === 'gear.torch');
  const cost = (m: Made): number => (at(m, 'both') ? 9 : !at(m, 'off') ? 0 : at(m, 'off')!.e.startsWith('wpn.') ? 2 : 3) + (own(m) >= 0 ? 0 : 1), m = l.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  if (l.some((x) => own(x) >= 0 && x.hero.items[own(x)].slot)) return false;
  const buys = own(m) < 0;
  if (buys && !pay) return false;
  const items = m.hero.items.map((i) => { if (at(m, 'both') || i.slot !== 'off') return i; const { slot: _, ...rest } = i; return rest as ItemInst; });
  if (buys) items.push({ e: 'gear.torch', q: 1 } as ItemInst);
  const k = items.findIndex((i) => i.e === 'gear.lantern' || i.e === 'gear.torch');
  if (!at(m, 'both')) items[k] = { ...items[k], slot: 'off' };
  m.hero = { ...m.hero, items };
  if (buys) m.bought.push({ hero: m.hero.id, name: itemName(db, items[k]), price: lot(db, { e: 'gear.torch' })!.price });
  return buys;
}
/** A whole party for 6.17: free Level gains, a sensible mix, one rare ancestry at most, and the pooled coins spent. */
export function quickParty(db: Db, pick: Chance, o: PartyWish): MadeParty {
  if (!Number.isInteger(o.size) || o.size < 1 || o.size > PARTY_MAX) throw new Error(`A party has 1 to ${PARTY_MAX} Heroes.`);
  const not = [...(o.not ?? [])], fixed = o.cls ?? [], free = CALLINGS.filter((c) => !not.includes(c.cls));
  // Several mixes are drawn, and the one that covers the most and suits the style best is taken. Three or four Heroes can cover everything, so they are drawn until they do.
  let best: { l: Calling[]; v: number; whole: boolean } | null = null;
  for (let n = 0; n < 24 || (o.size > 2 && n < 400 && !best?.whole); n++) {
    const l: Calling[] = [];
    for (let i = 0; i < o.size; i++) {
      const open = (fixed[i] ? CALLINGS.filter((c) => c.cls === fixed[i]) : free.filter((c) => !l.some((x) => x.cls === c.cls) && !fixed.includes(c.cls))), from = open.length ? open : free.length ? free : CALLINGS;
      l.push(draw(pick, from, (c) => 4 + fitOf(c, o.style) ** 2)!);
    }
    const c = covers(l), v = 1000 * Object.values(c).filter(Boolean).length + l.reduce((s, x) => s + fitOf(x, o.style), 0) * (o.style ? 2 : 0) + 6 * new Set(l.map((x) => x.cls)).size + pick(40);
    if (!best || v > best.v) best = { l, v, whole: Object.values(c).every(Boolean) };
  }
  const made: Made[] = [], names = [...not];
  let rare = false;
  best!.l.forEach((c, i) => {
    const taken = made.map((m) => m.hero.anc), m = quickHero(db, pick, { id: `${o.id ?? 'hero'}${i + 1}`, lvl: o.lvl, calling: c.id, style: o.style, rare, save: true, coins: Math.floor((o.coins ?? 0) / o.size), not: [...names, ...(i ? [taken[i - 1]] : [])] });
    made.push(m); names.push(m.hero.name);
    rare ||= isRare(db, m.hero.anc);
  });
  const spare = (o.coins ?? 0) % o.size, pool = made.reduce((s, m) => s + m.purse, spare), purses = made.reduce((s, m) => s + m.coins, spare), kept = o.dark && purses > 0 ? 1 : 0, r = shop(db, made, purses - kept, pick, o.style);
  if (o.dark && !torch(db, made, kept > 0)) r.coins += kept;
  for (const m of made) m.coins = 0;
  const heroes = made.map((m) => m.hero);
  return { heroes, leader: bestLeader(db, heroes), made, style: o.style ?? null, pool, left: r.coins, bought: made.flatMap((m) => m.bought) };
}
