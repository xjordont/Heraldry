// The engine's contract: every type that crosses a module boundary.
// Only the lead changes this file. See docs/CONTRACTS.md for how the pieces work together.

/* ------------------------------------------------------------------ basics */

/** Index into State.units. Never reused. -1 means "nobody". */
export type Uid = number;
/** Board square: y * map.w + x. -1 means "off the board". */
export type Sq = number;
/** A distance or movement cost in half inches. 1" is 2, a diagonal step is 3. */
export type Half = number;
/** 0: the player's party. 1: the rival party. 2: Monsters and neutral combatants. */
export type Side = 0 | 1 | 2;
export const MONSTERS: Side = 2;
/** S, M, L, H. */
export type SizeCode = 0 | 1 | 2 | 3;
export type Ability = 'STR' | 'DEX' | 'INT' | 'SPI';
export const ABILITIES: Ability[] = ['STR', 'DEX', 'INT', 'SPI'];

export type DmgType =
  | 'acid' | 'arcane' | 'blunt' | 'fire' | 'holy' | 'ice'
  | 'lightning' | 'necrotic' | 'piercing' | 'poison' | 'psychic' | 'slashing';
export const PHYSICAL: ReadonlySet<DmgType> = new Set<DmgType>(['blunt', 'piercing', 'slashing']);

export type CondName =
  | 'bleeding' | 'blinded' | 'burning' | 'cursed' | 'frightened' | 'hidden' | 'immobilized' | 'invisible'
  | 'knockedOut' | 'poisoned' | 'prone' | 'silenced' | 'sleeping' | 'slowed' | 'stunned' | 'weakened';
export const NEGATIVE: ReadonlySet<CondName> = new Set<CondName>([
  'bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'poisoned', 'prone',
  'silenced', 'sleeping', 'slowed', 'stunned', 'weakened',
]);

export type Tradition = 'arcane' | 'divine' | 'druidic' | 'sorcery' | 'psychic';
export type Climate = 'greenmark' | 'ashlands' | 'undermarches' | 'pale-city' | 'sun-drowned' | 'mire';

/** Any plain JSON value. Frame variables and scenario state hold nothing else. */
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json | undefined };

/* --------------------------------------------------------------------- map */

export const T_OPEN = 0;
export const T_COVER = 1;
export const T_IMPASSABLE = 2;
export const T_BLOCKING = 3;

/** Terrain tag bits, one Uint16 per square. */
export const TAG = {
  natural: 1, difficult: 2, dangerous: 4, slippery: 8, shallow: 16, deep: 32,
  /** Chasm or pit: Impassable, gives no Cover, and forced movement over its edge falls. */
  pit: 64,
  /** Stairs, ramps, and slopes: a level change of 1" is walked, not climbed. */
  stair: 128,
  door: 256, bridge: 512,
  /** Gives Cover to its occupant without changing its type (smoke, some hazards). */
  cover: 1024,
  climbable: 2048, flammable: 4096, breakable: 8192, indoors: 16384,
} as const;
export type TagName = keyof typeof TAG;

export interface Feature {
  id: string;
  name: string;
  type: 0 | 1 | 2 | 3;
  tags: number;
  cells: Sq[];
  /** Height of its top surface above the ground, in inches. */
  h?: number;
  /** Dangerous Terrain effect: damage roll and type, or a rule path. */
  hazard?: { roll?: string; type?: DmgType; rule?: string; name?: string };
  /** Program that replaces the HP loss and the Prone of a fall that ends in it (11518, 13052). `self` is who fell, and `amount` the inches. */
  fall?: string;
  /** Free semantic labels a scenario can ask for: 'doorway', 'ford', 'gate', 'standing-stone', ... */
  sem?: string[];
  /** Drawing hint for the board: pattern key from the figures' symbol set. */
  art?: string;
}

/** Immutable once a battle starts. Shared by reference between copies of the state. */
export interface MapData {
  id: string;
  w: number;
  h: number;
  /** Terrain type per square. */
  type: Uint8Array;
  tags: Uint16Array;
  /** Surface height per square, in inches. Pits hold a negative depth. */
  elev: Int8Array;
  /** Index into features of the feature that names the square, or -1. */
  feat: Int16Array;
  features: Feature[];
  /** Named squares, rectangles, and points a scenario refers to. */
  marks: Record<string, Sq[]>;
  /** Deployment zones by side, exits by name. */
  zones: Record<string, Sq[]>;
  dark: boolean;
  climate: Climate | 'none';
}

/** A change to terrain during play: a conjured wall, an opened door, a collapsed floor. */
export interface TerrainPatch {
  id: number;
  cells: Sq[];
  type?: 0 | 1 | 2 | 3;
  addTags?: number;
  clearTags?: number;
  elev?: number;
  name?: string;
  /** Uses the zone's own expiry when it belongs to one. */
  zone?: number;
  /** The terrain feature that stood here is gone, and with it its name, its hazard, and its labels. */
  raze?: boolean;
  /** What made it, for whoever ignores terrain of that cause: bits of `CAUSE`. */
  cause?: number;
  /** Blocking Terrain for the LOS and the areas of Powers of these Tiers alone (4726): bit t for Tier t. */
  wall?: number;
  /** Goes with this object: a deployed Pavise, a Barricade. */
  obj?: number;
  /** The parties that do not know of it: bit 0 for party 0, bit 1 for party 1. Their view is without it, and their Heroes may walk into it. */
  hid?: number;
}
/** Causes of Difficult and Slippery Terrain that a rule may ignore by name (`ignoreTerrain`). Ice stands for ice, snow, and frost (7743), and web for a Webbed Section (12277). path.ts packs them into a key that has room for seven. */
export const CAUSE = { natural: 1, weather: 2, ice: 4, rain: 8, wind: 16, water: 32, web: 64 } as const;
export type CauseName = keyof typeof CAUSE;

/* ------------------------------------------------------------------- dice */

/** Four independent integer streams. 32-bit state each. */
export interface Rng { setup: number; dice: number; rd: number; cos: number }
export type Stream = keyof Rng;

/** One scripted roll for tests: the die size, the face, and a word the reason must contain. */
export interface ScriptRoll { d: number; r: number; why?: string }

/* ------------------------------------------------------------------- units */

/** 'thing' is the body of an object with HP (15883): it can be attacked, and it is nobody's enemy, ally, or neighbour. */
export type UnitKind = 'hero' | 'hireling' | 'companion' | 'summon' | 'monster' | 'npc' | 'thing';

/** When something stops. Every ongoing thing has one. */
export type Expiry =
  | { t: 'roundEnd'; r: number }              // End of Round step 2 of round r
  | { t: 'roundStart'; r: number }            // after Initiative of round r
  | { t: 'actEnd'; u: Uid; n: number }        // end of u's nth activation from now (0: the current one)
  | { t: 'actStart'; u: Uid; n: number }      // start of u's nth activation from now
  | { t: 'adventure' }
  | { t: 'lasting' }                          // never in a battle: the Hero takes it along (10405)
  | { t: 'src'; id: number }                  // ends when Source id finishes
  | { t: 'zone'; id: number };                // ends with zone id

export interface CondInst {
  c: CondName;
  /** Who applied it (-1: nobody). Decides the immunity that follows it. */
  by: Uid;
  /** Poisoned die size. */
  d?: number;
  until?: Expiry;
  /** The ends of other copies, on other clocks: it lasts until the last of all of them has come (1850). Replaced, never edited in place. */
  also?: Expiry[];
  /** Entry that applied it, for the log. */
  ent?: string;
  /** Free data (Frightened: the source unit). */
  of?: Uid;
}

/** A rule attached to a unit, a zone, a party, or the scenario. */
export interface RuleInst {
  /** Path of the RuleSpec: an entry id, or a nested rule such as 'pow.arcane.blur#do.0.rule'. */
  r: string;
  /** Instance id, unique in the game. */
  id: number;
  /** Who made it (-1: innate). */
  own: Uid;
  until?: Expiry;
  /** Numbers fixed when the rule was attached (rolled values, caster scores). */
  v?: Record<string, number>;
  /** Item slot that supplies it, so that unequipping removes it. */
  slot?: string;
  off?: boolean;
  /** 1: the adventure's Weather or Cavern Condition. 2: a Weather Shift, which suppresses it while it lasts (5315). */
  wx?: 1 | 2;
  /** The Power, scroll, or other effect that made it, by the id of its Source: all it does about AP is one bonus AP effect (8.2). */
  fx?: number;
  /** Inventory index of the one weapon it speaks for: a weapon under a Power or a scroll. */
  item?: number;
}

export interface WeaponInst {
  /** Weapon entry id. */
  w: string;
  /** Inventory index that this weapon came from. */
  i: number;
  hands: 1 | 2;
  /** Reload weapons: true when fired. */
  spent?: boolean;
  /** Thrown weapons: how many remain, and how many are out this activation. */
  qty?: number;
  out?: number;
  /** Poison or oil on it. */
  coat?: Coat | null;
  /** One of two weapons that are a single item (4766). They stand side by side in the list. */
  pair?: boolean;
}
/** What is on a weapon. Replaced, never edited. `uses` is how many attacks it still lasts, when it counts them. */
export interface Coat { r: string; by: Uid; until: Expiry; uses?: number; /** The other coatings on the weapon, which wait: one attack uses one of them (4318, R-90). */ more?: Coat[] }

/** The tables of 7.6 without their tier. */
export type LootTable = 'potions' | 'poisons' | 'scrolls' | 'arcane-scrolls' | 'divine-scrolls' | 'special-items' | 'special-weapons' | 'special-armour-and-shields' | 'enhanced-weapon-table' | 'enhanced-armour-table' | 'enhanced-shield-table';
export interface ItemInst {
  /** Entry id: weapon, armour, shield, potion, scroll, gear, or special item. */
  e: string;
  q: number;
  /** Quality entry ids and enchantment. */
  qual?: string[];
  plus?: number;
  /** equipped slot, or undefined when carried in the Inventory or Consumables. */
  slot?: Slot;
  charges?: number;
  name?: string;
  spent?: boolean;
  coat?: Coat | null;
  /** That of the second weapon of a pair. */
  coat2?: Coat | null;
  /** Found in this adventure and not yet secured (R-54): how many of them the find still counts, and the object of loot that holds them, if one does. */
  loot?: { q: number; o?: number };
  /** It is a Light Source with this Aura for a time, wherever it goes (4196). Replaced, never edited. */
  lit?: { n: number; until: Expiry };
  out?: number;
}
export type Slot =
  | 'main' | 'off' | 'both' | 'chest' | 'head' | 'cloak' | 'gloves' | 'boots' | 'belt'
  | 'neck' | 'ring1' | 'ring2' | 'relic' | 'worn' | 'consumable';

/** Natural attacks: Monsters, Summons, Hirelings, companions, and Wild Shape forms. */
export interface NatAttack {
  id: string;
  name: string;
  kind: 'melee' | 'ranged' | 'both';
  /** Melee distance in inches (1 normal, 2 Reach) and range in inches. */
  reach: number;
  range?: number;
  /** Damage expression, first type primary: '1d8+1 piercing + 1d6 fire'. */
  dmg: { roll: string; type: DmgType }[];
  /** Its damage has one of these types, and a die with as many sides decides when it is declared (13501). `dmg` then has the first of them. */
  rolled?: DmgType[];
  /** Extra text rules, by RuleSpec path. */
  rules?: string[];
  thrown?: boolean;
  /** Its weapon traits: 'finesse'. */
  traits?: string[];
  /** The ability score that joins its damage. */
  ab?: 'STR' | 'DEX' | 'best';
  /** True: it counts as a melee weapon for rules (2338). False: it is no weapon at all, and rules about weapons pass it by (3221). Left out: a Monster's own attack. */
  weapon?: boolean;
  /** Not part of the normal attack choice (used only by an ability). */
  special?: boolean;
  /** Its owner's profile lists Reload, so it needs one after each ranged attack (1291). */
  reload?: boolean;
}

export interface MonsterState {
  /** Monster entry id. */
  m: string;
  lvl: number;
  cv: number;
  boss?: boolean;
  /** Spent Recharge abilities by rule path. */
  spent: Record<string, boolean>;
  /** Set by an AP change (9.1): no AI Steps and Disadvantage on the first attack roll of the next activation. */
  shaken?: boolean;
  shakenNow?: boolean;
  /** The next attack damage roll has Disadvantage for that reason. */
  shakenRoll?: boolean;
  /** Most recent attacker, for tie-breaks. */
  lastHit: Uid;
  /** Those who hurt it before, the most recent first (R-328). Replaced, never changed in place. */
  hits?: Uid[];
  /** Primary Target of the current activation (9.5), chosen before its start-of-activation abilities. */
  primary?: Uid;
  /** Bosses: activations this round, and Heroes that have triggered Relentless Assault. */
  bossActs?: number;
  /** Bosses: Boss Scale, fixed when they are placed (10163). */
  scale?: number;
  noCv?: boolean;
}

export interface Unit {
  id: Uid;
  /** Profile key: 'hero:<rosterId>', 'mon.dire-wolf', 'summon.<entry>', ... */
  key: string;
  name: string;
  kind: UnitKind;
  side: Side;
  /** Monster Group number; 0 for party combatants. */
  group: number;
  /** Current Size, which the footprint and every rule use. */
  sz: SizeCode;
  /** Their own Size, only while an effect changes it (633). */
  sz0?: SizeCode;
  /** The form that has taken the place of the body (3220, 4273): the attached rule that holds it, the entry that made it, whose form it is, what its attacks add and how many base dice they roll, the rules that came with it, and what it replaced. Never edited in place. */
  form?: { id: number; ent: string; k: string; sz: SizeCode; ab?: Ability[]; dice?: number; also: number[]; was: { spd: Half; av: number; nat: string[] } };
  /** Top-left square of the footprint. -1 when off the board. */
  sq: Sq;
  /** Elevation in inches. */
  z: number;
  /** 'in': on the board. Everything else is off the board but may still exist. */
  at: 'in' | 'swallowed' | 'burrowed' | 'banished' | 'reserve' | 'escaped' | 'dead' | 'gone';
  /** Who swallowed or banished it, and the square it left. */
  by?: Uid;
  fromSq?: Sq;

  lvl: number;
  /** Ability scores, or null for Monsters. */
  ab: [number, number, number, number] | null;
  hp: number;
  /** Base Max HP before modifiers. */
  hpMax: number;
  thp: number;
  ap: number;
  /** Normal AP maximum; 0 for Monsters. */
  apMax: number;
  /** AP and NRG committed to a pending Reaction. */
  apHeld: number;
  nrgHeld: number;
  nrg: number;
  nrgMax: number;
  luck: number;
  luckMax: number;
  spd: Half;
  av: number;
  wounds: number;
  injuries: number[];

  cond: CondInst[];
  /** Immunity after a condition ends: until the end of the next activation. */
  lock: { c: CondName; until: Expiry }[];
  rules: RuleInst[];

  weapons: WeaponInst[];
  items: ItemInst[];
  nat: string[];
  powers: string[];
  tags: string[];
  cls?: string;
  anc?: string;
  bg?: string;

  /** Activation ledger. */
  acted: boolean;
  acting: boolean;
  /** Activations started so far in the game; the clock behind actStart and actEnd expiries. */
  acts: number;
  /** Weapon attacks that count toward the Multiple Attacks chain this activation. */
  chain: number;
  spentAp: number;
  /** Once-only ledgers: key is '<scope>:<rule path>', scope one of act, turn, round, adv. */
  used: Record<string, number>;
  /** Objective indices carried. */
  carry: number[];
  mon: MonsterState | null;
  leader?: boolean;
  /** Not a combatant now: the body of an object, or an inert Monster (14126). It can be damaged, fails every Check, and takes no conditions, movement, or healing. */
  still?: 1;
  /** The one Power or scroll effect that has given, refunded, or saved this combatant AP this round (8.2), by the id of its Source. */
  apBonus?: number;
  /** Part of `ap`: AP that end at a moment, and that only some kinds of action may take (op `ap` with `until`). Replaced, never edited in place. */
  purse?: { n: number; for?: string; until: Expiry }[];
  /** Small per-unit scratch for custom rules. */
  x?: Record<string, Json>;
}

/* ----------------------------------------------------------------- objects */

/** Anything on the board that is not a combatant: objectives, chests, markers, light sources, doors. */
export interface Obj {
  id: number;
  /** 'chest', 'satchel', 'marker', 'token', 'door', 'light', 'guard', ... */
  kind: string;
  key: string;
  name: string;
  sq: Sq;
  cells?: Sq[];
  z?: number;
  /** Carrier, or -1. */
  held: Uid;
  /** Coin Value when extracted, and who has claimed it. */
  cv?: number;
  owner?: Side | -1;
  gone?: boolean;
  /** Which sides know the hidden face. Undefined: open to all. */
  known?: Side[];
  /** Hidden face, removed by viewFor when the side does not know it. */
  secret?: Json;
  /** Objective markers can be carried, claimed, or opened by these interactions (scenario paths). */
  acts?: string[];
  /** Rule at work while it is on the battlefield and nobody carries it. Its Auras and `within` are measured from the object. */
  r?: string;
  /** Rule that works for whoever carries it. */
  bear?: string;
  /** Who placed it (-1: nobody): decides who an ally or an enemy is for its rules. */
  own?: Uid;
  /** Numbers fixed when it was placed. */
  v?: Record<string, number>;
  /** Taken off the battlefield then. */
  until?: Expiry;
  /** Combatants of kind 'thing' that stand for it while it has HP. */
  body?: Uid[];
  /** What it is, for the Checks of an Interact with it: words of ABOUT in content.ts ('trap', 'magical'), besides its kind. */
  tags?: string[];
  x?: Record<string, Json>;
}

/** An area that stays: an Aura on the ground, a wall, a gate, Magical Darkness, a hazard. */
export interface Zone {
  id: number;
  /** RuleSpec path that gives it its modifiers and triggers, or '' for none. */
  r: string;
  /** The entry that made it, when `r` does not say so. */
  ent?: string;
  own: Uid;
  side: Side | -1;
  name: string;
  cells: Sq[];
  /** Moves with this unit when set (Aura on a combatant). */
  on?: Uid;
  radius?: number;
  until: Expiry;
  light?: boolean;
  dark?: 'normal' | 'magical';
  /** LOS to and from its squares ends after this many inches (12980, 13259, 14306). With `dark`, light and Darkvision lift it. */
  dim?: number;
  cover?: boolean;
  hazard?: boolean;
  /** With `hazard`: a trap, whose rule says whom it harms. Its ground is no Dangerous Terrain (R-334). */
  trap?: boolean;
  /** Its rule reaches those who stand beside its squares, not only those in them: a wall that can be touched. */
  rim?: boolean;
  /** An Illusory wall (`noLos` 3 over open ground) that these parties know for one, as bits. Nobody sees what the other party knows. */
  open?: number;
  /** `noLos`: it blocks LOS. 1 through it, 2 also to and from it, 3 as Blocking Terrain does, for areas too, 4 through it and between two of its squares that touch at a corner (D-569), 5 through it except within the range of Superior Darkvision (D-686). */
  v?: Record<string, number>;
  /** Centre of the area: its square, and the size of the block of squares when the centre lies on a corner (2). */
  at?: Sq;
  asz?: SizeCode;
  /** The origin square of an area with even sides, one of the four in its middle (R-193). */
  org?: Sq;
  /** Suppresses inside it what Powers have left on combatants and on the ground ('powers'), or only the areas of Powers and of special items ('areas'). */
  quell?: 'powers' | 'areas';
  /** No Power or scroll is declared by a caster inside, at anything inside, or along a sight line that crosses it (8944). */
  seal?: boolean;
  /** The Weather or the Cavern Condition has laid it. `off` during a Weather Shift: its rule, its Cover, and its veil rest, and its terrain and Darkness stay (5315). */
  wx?: 1;
  off?: boolean;
}

/* ----------------------------------------------------------------- sources */

export type SrcKind =
  | 'attack' | 'power' | 'scroll' | 'ability' | 'item' | 'hazard' | 'condition' | 'zone'
  | 'riposte' | 'check' | 'move' | 'loss' | 'rule';

/** A Reaction declared against a Source and waiting for its moment. */
export interface Declared {
  /** ReactSpec path. */
  r: string;
  u: Uid;
  /** Combatant it protects, or -1. */
  for: Uid;
  k: 'dodge' | 'block' | 'parry' | 'reflex' | 'reduce' | 'commit' | 'after' | 'mark';
  /** pending, done, or released. */
  st: 0 | 1 | 2;
  ap: number;
  nrg: number;
  v?: Record<string, Json>;
}

/**
 * One attack, Power, hazard, or other effect while it resolves. Every limit that the rules set "per source"
 * lives here: who reacted, who is protected, and the reduction left in each pool.
 */
export interface Src {
  id: number;
  k: SrcKind;
  by: Uid;
  /** Entry id that the log and the rules link to. */
  ent: string;
  name: string;
  side: Side | -1;
  harmful: boolean;
  damaging: boolean;
  area: boolean;
  melee: boolean;
  ranged: boolean;
  thrown?: boolean;
  /** Weapon attack: index into the attacker's weapons, or a natural attack id. */
  weapon?: number;
  nat?: string;
  tier?: number;
  trad?: Tradition;
  types: DmgType[];
  /** Chosen targets, and everyone it would affect. */
  tg: Uid[];
  aff: Uid[];
  /** Rule limits that apply to it. */
  noDodge?: boolean;
  noReact?: boolean;
  /** Deals damage without rolling any damage dice: a Dodge is rolled when it is declared (5.5). */
  flat?: boolean;
  /** Granted by a Reaction: does not provoke a ranged Reflex Attack, does not join the chain. */
  viaReaction?: boolean;
  /** Reaction ledgers. */
  reacted: Uid[];
  protectedUnits: Uid[];
  rx: Declared[];
  /** Damage reduction left for each protected combatant. */
  pool: Record<number, number>;
  /** Dodge results: 1 avoided, 0 failed. */
  dodged: Record<number, 0 | 1>;
  /** Combatants that ignore its conditions and forced movement (Resist Power). */
  ward: Uid[];
  cancelled?: boolean;
  /** Its declaration windows that have closed. */
  opened: string[];
  crit?: boolean;
  tm?: boolean;
  /** Final damage each combatant suffered from it. */
  dealt: Record<number, number>;
  /** Luck has been spent on its damage roll. */
  luck?: boolean;
  v?: Record<string, Json>;
}

/* ------------------------------------------------------------------ frames */

/**
 * One pending piece of rules. The stack is the whole of what is unfinished, so a state can be saved,
 * copied, and searched at any decision. `v` holds plain data only.
 */
export interface Frame {
  op: string;
  step: number;
  v: Record<string, any>;
}

/* ------------------------------------------------------------------- state */

export type Phase = 'setup' | 'initiative' | 'party' | 'monster' | 'end' | 'over';
export type Mode = 'pve' | 'pvpve';
export type Profile = 'core' | 'learn' | 'basic';

/** Rule switches for the appendices. Data the engine consults, never a fork of it. */
export interface RuleProfile {
  id: Profile;
  wounds: boolean;
  injuries: boolean;
  luck: boolean;
  /** Basic Mode: damage or HP loss while Knocked Out removes the Hero from the game. */
  koDamageRemoves: boolean;
  /** Learn to Play: Knocked Out Heroes cannot be healed back or targeted by Monsters. */
  koIsOut: boolean;
  freeGear: boolean;
  gearLimits: boolean;
  monsterAi: 'core' | 'learn';
  rounds?: number;
}

export interface PartyState {
  side: Side;
  name: string;
  heroes: Uid[];
  leader: Uid;
  passed: boolean;
  /** The party's account. `kind`, `ent`, `items`, and `worth` as in src/scenarios/types.ts. */
  coins: { n: number; why: string; banked: boolean; kind?: string; ent?: string; items?: { e: string; q: number; qual?: string[]; plus?: number }[]; worth?: number; /** Who found it and would lose it (13052). */ by?: Uid }[];
  /** Rules that the party holds (op `grant { to: 'party' }`): each speaks for every combatant of the side, and has one count of uses for them all. */
  rules?: RuleInst[];
  /** Setup choices, secret roles, face-down tokens. */
  secret?: Json;
  x: Record<string, Json>;
}

/** To whom a Monster Group is hostile, for the ops `hostile` and `arrive`. */
export type Hostile = 'all' | 'parties' | 'party' | 'rival' | 'none';
export type Mild = '' | 'all' | 'heroes';
export interface GroupState {
  n: number;
  name: string;
  units: Uid[];
  awake: boolean;
  acted: boolean;
  guard: Sq;
  /** Groups that treat every other combatant as an enemy. */
  hostileToAll?: boolean;
  /**
   * Parties that this Group is at peace with (op `hostile`): for each side, 'all' of its combatants or its 'heroes' alone. They are neither enemies
   * nor allies. With 'all' for both it does not activate, and other Monsters ignore it (11597). Replaced as a whole, never changed in place.
   */
  mild?: [Mild, Mild];
  x?: Record<string, Json>;
}

export interface GameOptions {
  seed: number;
  mode: Mode;
  profile: Profile;
  scenario: string;
  size: number;
  /** Tests: fail on any roll that is not in the list. */
  script?: ScriptRoll[];
  variants?: string[];
  weather?: string;
}

export interface State {
  v: 1;
  rules: RuleProfile;
  opts: GameOptions;
  map: MapData;
  patches: TerrainPatch[];
  /** Changes whenever patches or zones that alter terrain change. */
  terrKey: string;
  rng: Rng;
  scriptAt: number;
  /** Next id for rules, zones, sources, and patches. */
  nextId: number;

  round: number;
  phase: Phase;
  /** True while the Monster Phase comes first this round. */
  monstersFirst: boolean;
  /** Initiative winner this round and last round. */
  init: Side;
  initPrev: Side | -1;
  /** Side whose turn it is to activate. */
  turn: Side;
  active: Uid;

  units: Unit[];
  objs: Obj[];
  zones: Zone[];
  groups: GroupState[];
  parties: (PartyState | null)[];
  srcs: Src[];
  stack: Frame[];
  /** Rules that belong to the battle: weather, scenario rules, Pressure Clock. */
  global: RuleInst[];
  /** Who damaged whom: key 'by>to', total HP. */
  damage: Record<string, number>;
  apl: number;
  scen: Record<string, Json>;
  /** The question the engine is waiting on. */
  ask: Ask | null;
  over: Outcome | null;
  /** Decisions taken so far. */
  turnNo: number;
}

export interface Outcome {
  winner: Side | -1;
  /** 'major', 'costly', 'withdrawal', 'catastrophe' in PvE; 'win', 'loss', 'draw' in PvPvE. */
  grade: string;
  why: string;
  coins: [number, number];
  /** As src/scenarios/judge.ts writes it, and `lasting`: { u, rule, v? } for each effect that a Hero takes along. */
  detail?: Json;
}

/* --------------------------------------------------------------- decisions */

export type AskPoint =
  | 'initiative.order'   // which side activates first
  | 'activate'           // choose a combatant to activate
  | 'act'                // choose an action, or end the activation
  | 'react'              // declare one Reaction, or none
  | 'luck'               // spend Luck on this roll, or not
  | 'pick'               // choose among listed options
  | 'units'              // choose combatants from a list
  | 'square'             // choose a square from a list
  | 'order'              // order simultaneous effects
  | 'deploy'             // place a combatant
  | 'setup';             // a scenario or preparation choice

export interface Choice {
  id: string;
  label: string;
  /** Why it is not available. Absent when legal. */
  no?: string;
  u?: Uid;
  sq?: Sq;
  cost?: { ap?: number; nrg?: number; hp?: number; luck?: number };
  data?: Json;
}

export interface Ask {
  n: number;
  side: Side;
  point: AskPoint;
  /** The combatant that decides, or -1 for the party. */
  u: Uid;
  title: string;
  /** Rule reference: an entry id for the Codex. */
  ent?: string;
  /** Complete list, unless `domain` is set. */
  options: Choice[];
  min?: number;
  max?: number;
  /** Described domain that legal.ts can enumerate and check. */
  domain?: 'act' | 'path' | 'sel';
  ctx: Record<string, any>;
}

/** Answer to an Ask. `pick` holds option ids; `act` a full action. */
export interface Decision {
  n: number;
  pick?: string[];
  act?: ActionDecl;
}

/** A path step: the square entered, the elevation there, and how. */
export type PathStep = [sq: Sq, how: 'w' | 'c' | 'j' | 'f'];

/** One chosen target, point, or area for one TargetSpec. */
export interface Sel {
  u?: Uid[];
  sq?: Sq[];
  o?: number[];
  /** Area placement: origin square and, for cones and lines, a direction square. */
  at?: Sq;
  dir?: Sq;
  /** Placement of an even-sized rectangle around its origin (0 to 3). */
  rot?: number;
}

export type ActionDecl =
  /** `exit`: the movement ends beyond the battlefield, by this kind of route (10.5.9). The path may then be empty. */
  | { k: 'move'; mode: 'walk' | 'fly' | 'swim'; path: PathStep[]; exit?: string }
  | { k: 'shift'; path: PathStep[]; exit?: string }
  | { k: 'attack'; w: number; w2?: number; nat?: string; how: 'melee' | 'ranged' | 'thrown'; t: Uid[]; sweep?: boolean; two?: boolean; opts?: string[] }
  | { k: 'push'; t: Uid }
  | { k: 'trip'; w: number; t: Uid; ab: 'STR' | 'DEX' }
  /** `by`: the act through which it is cast (ActSpec.power). */
  | { k: 'power'; p: string; sel: Sel[]; emp?: number; opts?: string[]; by?: string }
  | { k: 'scroll'; i: number; sel: Sel[]; opts?: string[] }
  | { k: 'item'; i: number; sel: Sel[]; opts?: string[] }
  | { k: 'ability'; r: string; sel: Sel[]; opts?: string[] }
  | { k: 'stand' } | { k: 'hide' } | { k: 'wait' } | { k: 'end' } | { k: 'douse' }
  | { k: 'spot'; t: Uid }
  /** `w` is a held weapon, or -1 - n for attack n of the combatant's own profile. */
  | { k: 'reload'; w: number }
  | { k: 'interact'; o: number; how: string; sel?: Sel[] }
  | { k: 'wake'; t: Uid }
  | { k: 'bandage'; t: Uid; i: number }
  | { k: 'gear'; main?: number; off?: number; both?: number }
  | { k: 'drop'; i: number }
  /** Answers to a question about targets, and to one about a path. */
  | { k: 'sel'; sel: Sel[] };

/* ------------------------------------------------------------------ events */

/**
 * Everything that happens, in order. The board, the log, sound, and prompts are views of this list.
 * If the interface has to work something out, the event is missing a field.
 */
export interface Ev {
  t: EvType;
  u?: Uid;
  by?: Uid;
  to?: Uid;
  src?: number;
  ent?: string;
  [k: string]: any;
}

/** Event `ai`: one decision of a Monster (9.5). src/monsters/trace.ts puts it into words. Distances are in inches. */
export interface AiNote {
  u: Uid;
  /** The instruction that fired: an AI Step, an ability without a trigger, or steps 2 to 5 of the script. */
  by: 'step' | 'use' | 'engaged' | 'visible' | 'search' | 'guard' | 'idle' | 'steered';
  /** Why no AI Step was evaluated: 'none' printed, 'later' activation of a Boss, 'shaken' (9.1), a 'rule', or 'done' already. Empty: they were. */
  none: string;
  skip: { id: string; name: string; n: number; why: string }[];
  step?: string; name?: string; n?: number; ends?: boolean; roll?: { r: number; need: number };
  /** With whom the Monster is Engaged. */
  eng: Uid[];
  /** Every visible enemy with distance and HP, the Primary Target (-1: none), and the rule that decided it. */
  cands: { u: Uid; d: number; hp: number }[]; prim: Uid; why: string;
  /** The Primary Target that the Monster gave up for a Blocked Route. */
  blocked?: Uid;
  /** Whom this decision concerns (-1: nobody), and everyone who is tied for it. */
  tgt: Uid; tied?: Uid[];
  /** The route: end square, cost, squares, movement mode, distance still to go, and whether it ends early because of an enemy on the way. */
  to?: Sq; cost?: number; steps?: number; mode?: string; left?: number; met?: boolean;
  /** Names of the attacks, whether Random Determination picks one of them, and the name of the Multi-Attack. */
  atk?: string[]; any?: boolean; multi?: string;
}

export type EvType =
  | 'game.start' | 'game.over' | 'round.start' | 'round.end' | 'phase' | 'initiative' | 'pass'
  | 'act.start' | 'act.end' | 'action' | 'ap' | 'nrg' | 'luck' | 'held'
  | 'roll' | 'check' | 'damage.roll' | 'av' | 'damage' | 'hploss' | 'heal' | 'thp'
  | 'src.start' | 'src.end' | 'react.window' | 'react' | 'react.release' | 'dodge' | 'block' | 'parry' | 'riposte'
  | 'attack' | 'totalmiss' | 'crit' | 'cast' | 'cast.result' | 'backlash' | 'blood'
  | 'move.start' | 'step' | 'move.stop' | 'move.end' | 'teleport' | 'forced' | 'collision' | 'fall' | 'place' | 'remove'
  | 'cond' | 'cond.end' | 'rule' | 'rule.end' | 'zone' | 'zone.end' | 'terrain'
  | 'ko' | 'wound' | 'injury' | 'death' | 'defeat' | 'summon' | 'wake' | 'ai' | 'rd'
  | 'interact' | 'pickup' | 'drop' | 'claim' | 'coins' | 'extract' | 'item' | 'secret' | 'question'
  | 'scenario' | 'clock' | 'weather' | 'reinforce' | 'note';

export interface StepResult {
  state: State;
  events: Ev[];
  next: Ask | null;
}

/* ------------------------------------------------------------ effect specs */

/** Expression text: 'self.lvl + 1', 'tgt.prone && dist(self, tgt) <= 2'. See docs/CONTRACTS.md, section 6. */
export type Expr = string;
/** A number or an expression that gives one. */
export type Val = number | Expr;
/** Dice expression: '2d8 + INT', '(self.lvl)d6'. */
export type Dice = string;

export interface Cost { ap?: number; nrg?: number; luck?: number; hp?: Val; wound?: number; /** Something carried that is used up: an item id, and how many (default 1). */ item?: { e: string; q?: number } }
/**
 * How often a modifier, a trigger, or an ability works. 'act', 'turn', and 'round': once in that span. 'adventure': once for each combatant for as long as
 * the rule lasts. 'source': once for each attack, Power, or other Source. 'next': once, and then the granted rule ends. 'recharge': a Monster's Recharge.
 */
export type Limit = 'act' | 'turn' | 'round' | 'adventure' | 'source' | 'next' | 'recharge'
  /** Once an adventure for the whole party, however many of its members have the rule (2562). */
  | 'party';

/** Questions that a rule may answer or change. The list is closed: an unknown key fails the build. */
export type QKey =
  // statistics of the rule's holder (or of combatants in its aura)
  | 'speed' | 'speedMax' | 'speedMin' | 'speedHalve' | 'av' | 'ad' | 'shieldAv' | 'hpMax' | 'nrgMax' | 'luckMax' | 'apMax'
  | 'str' | 'dex' | 'int' | 'spi' | 'size' | 'fly' | 'swim' | 'climb' | 'burrow' | 'sight' | 'hideDist' | 'reach'
  /** Inches added to the melee distance of the holder's melee attacks, on top of Reach and of `reach`. */
  | 'reachPlus'
  | 'range' | 'rangeSet' | 'rangeMax' | 'darkvision' | 'superDark' | 'light'
  /** Added to the DEX Pen of Chest armour, never past 0. e('str') is its STR Req. */
  | 'dexPen'
  /** Named: equipment that does nothing for the holder: 'chest', 'shield', 'hands', 'weapons', 'armour', and 'wards', the protection of Powers (docs/EFFECTS.md, section 5). */
  | 'gearOff'
  /** Named: whoever made this rule decides in place of the holder, in the holder's own activation: 'path' (where they move), 'targets' (of attacks, Powers, and abilities), 'attacks' (a Monster: all of it, in place of its script). Never into Dangerous Terrain or off the battlefield. */
  | 'steer'
  // Checks made by the holder
  | 'check' | 'checkAdv' | 'checkDis' | 'checkAuto' | 'dodge' | 'cast' | 'castAdv' | 'castDis'
  /** With `v`: a Casting Check that passes with this total or more is a Critical Cast, unless the die is a natural 1 (4987). Without `v` every one is, whatever the die shows, and a natural 1 does no harm (4999). */
  | 'critCast'
  // damage rolls of the holder's attacks and effects
  | 'dmg' | 'dmgAdv' | 'dmgDis' | 'noAdv' | 'noDis' | 'baseDice' | 'bonusDice' | 'dieStep' | 'critOn' | 'noCrit' | 'noExplode'
  | 'ignoreAv' | 'ignoreCover' | 'ignoreResist' | 'ignoreElev' | 'noChain' | 'dmgType' | 'setDie' | 'rerollOnes' | 'bumpDie' | 'maxDie'
  /** Named, as `ignoreResist`: types of the holder's damage that Immune does not stop (9162). */
  | 'ignoreImmune'
  /** Every damage die of the roll that shows this number or less is rolled again once: base dice after Advantage, exploding and bonus dice as they fall (3040). */
  | 'rerollLow'
  /** That much of the physical damage gets past AV, whatever the AV is (4750). */
  | 'sureDmg'
  /** Added to what each target finally suffers from the holder's attack or effect, after everything else and never below 0 (2482). */
  | 'finalDmg'
  /** HP that the holder's healing restores beyond its roll: a number or dice, for each of those who are healed (2950, 7025). `tgt` is who is healed. */
  | 'heal'
  // attacks and effects against the holder
  | 'defAdv' | 'defDis' | 'defAv' | 'defAvMult' | 'defCrit' | 'defNoCrit' | 'reduce' | 'resist' | 'immune' | 'vulnerable'
  | 'defDmg' | 'untargetable' | 'cover' | 'noCover'
  /** A Critical Hit against the holder brings no universal rider (5.3). With 'all' it brings no other Critical Hit effect either. Exploding dice stay in both cases (4834, 7762). */
  | 'defNoRider'
  /** HP loss of the holder is less by this much. Not a cost, and not a loss that cannot be reduced (2434). e('what') is what causes it. */
  | 'reduceLoss'
  /** Nothing brings the holder back above 0 HP, and no rule, trigger, or act with the tag 'undying' works for them (5172, 5801). */
  | 'noRise'
  /** No effect removes the holder from play while they have HP left (4854). */
  | 'noRemove'
  /** Named: what no effect takes from the holder: 'ap', 'nrg', or both (7298). Costs are paid as always. */
  | 'noLose'
  /** The number of exploding dice of a damage roll against the holder that do not count: the best, or the first with `type: 'first'` (3733, 4725). */
  | 'dropExplode'
  /** Advantage on the holder's roll of Chest AD, and of shield AD in a Block (11200): one more die, and the lowest is ignored (17967). */
  | 'adAdv' | 'shieldAdv'
  /** Each AD die and each Parry base die of the holder counts as its maximum instead of being rolled (4953). */
  | 'maxAd'
  // permissions
  | 'condImmune' | 'noAct' | 'noReact' | 'noMove' | 'noShift' | 'noJump' | 'noClimb' | 'noHeal' | 'noPower' | 'noAttack'
  | 'noHide' | 'noForced' | 'noProne' | 'noReflex' | 'noProvoke' | 'canParry' | 'canReact' | 'handsMax' | 'noShield'
  | 'moveThrough' | 'ignoreTerrain' | 'ignoreHazard' | 'jumpFree' | 'climbFree' | 'seeInvisible' | 'seeHidden' | 'blindsight'
  | 'hideAnywhere' | 'stayHidden' | 'attackMax' | 'noTerrainCheck'
  /** Cannot be teleported, by anybody. */
  | 'noTeleport'
  /** Cannot willingly move closer to `tgt`: asked once for each other combatant on the battlefield. */
  | 'shun'
  /** Cannot willingly move more than `v` inches from the rule's maker, or from the place that `type` names: 'obj:<key>', 'mark:<name>', or 'v:<name>' for a square that the rule keeps. */
  | 'leash'
  /** In the rule of a zone: whoever makes it true cannot willingly enter. `self` is who would enter. `type: 'avoid'`: a route without a player goes around it if it can. `type: 'hazard'`: they may enter, but it is a hazard to them: a failed Jump stops before it (1405), and a Monster takes another way that is as short (7698). */
  | 'barred'
  /** In the rule of a zone: whoever makes it true (`self`) cannot target anything along a sight line that crosses its squares: combatants, objects, squares, and the origins of areas (5114, R-125). Nobody else's LOS changes. */
  | 'noPast'
  /** In the rule of a zone: whoever makes it true (`self`) neither opens nor destroys the terrain and the objects there (5114). */
  | 'noRaze'
  /** Treats all ground as Difficult Terrain. */
  | 'allDifficult'
  /** Inches of the additional cost of Difficult Terrain that each Move action ignores. `type`: 'act' (all movement of an activation, counted together), 'natural' (natural and weather-made terrain only), or both words. */
  | 'waive'
  /** Inches added to a Push, Pull, or Slide: `forcedOn` for whoever is moved, `forcedBy` for whoever moves them (`type: 'may'`: up to that much). */
  | 'forcedOn' | 'forcedBy'
  /** Trip: Sizes above one's own. Spot: the distance in inches in place of 12. `noSpot`: a Hidden combatant whom `tgt` cannot Spot. */
  | 'tripSize' | 'spotRange' | 'noSpot'
  /** Named: which part of Blinded the holder ignores: 'sight' (LOS of 2"), 'dis' (Disadvantage), or 'all'. */
  | 'ignoreBlind'
  /** Weather and zones do not limit the holder's LOS (`sight` mods and `dim` zones). */
  | 'sightFree'
  /** Who is Hidden gains no benefit from it against the holder. */
  | 'noHiddenAdv'
  // costs
  | 'costAp' | 'costNrg' | 'costBlood' | 'standCost'
  // Monsters
  | 'priority' | 'perception' | 'noAiSteps'
  /** `tgt` does not count where the holder, a Monster, places an Area of Effect (16094). The area affects them all the same, and an Aura, which nobody places, counts them. */
  | 'uncounted'
  | 'plainTie'
  /**
   * The holder does not wake `tgt` by coming near or into sight. On a Monster of a Resting Group: no trigger of 9.4 wakes it, `e('why')` = 'near', 'seen', 'noise', or 'damaged'
   * ("become Awake only as described below", 11537), or with `v: 6` only when 1d6 rolls that or more (11241).
   */
  | 'noWake'
  /** Inches that the holder counts as closer to `tgt`, a Monster that chooses its Primary Target, and for nothing else (2180). */
  | 'aiCloser'
  /** Nothing that this Source does has any effect on the holder, nor what a trigger does inside it or on its own: `if: "atk.of('power') || atk.of('scroll') || atk.of('special')"` (12583). */
  | 'unaffected'
  /** Disadvantage on the Casting Check of a Power or scroll that targets the holder or includes them in its area (14365). `tgt` casts. */
  | 'castDisOn'
  /** A d20 of the holder that shows this number or more is rolled again, and the lower result counts (14594). */
  | 'rerollHigh'
  // rewards and campaign numbers that a battle consults
  | 'coins' | 'treasureAdv'
  /** Named: actions the holder cannot take ('push trip', 'item', 'ability', 'free', ...). See docs/EFFECTS.md. */
  | 'noUse'
  /** Named: what the holder cannot gain ('ap', 'nrg', 'luck', 'thp'). HP is noHeal. */
  | 'noGain'
  /** Named: types of damage that the holder may Block besides physical damage, or 'all'. */
  | 'canBlock'
  /** The holder gets nothing out of what an ally does: `by` is the ally, and e('kind') says what (docs/EFFECTS.md, section 5). */
  | 'noBoon'
  /** Inches added to the distance at which the holder can Interact with objects. e('okind') is the kind of the object (2181). */
  | 'interactReach'
  /** The holder does not count for objectives: contesting, claiming, and holding (10.5). */
  | 'noContest'
  /** An enemy effect gives the holder none of its conditions. With `once`, spent on the first effect that would give one. */
  | 'condWard' | 'condSkip'
  /** The d20 of a Check counts as this natural number. */
  | 'checkNat'
  // the coating on a weapon (7.14): damage that joins the attack after mitigation
  | 'venom'
  /**
   * The Weather, the Cavern Condition, and every rule of the scenario with the tag 'climate' do nothing to the holder (4864). `v`: only one with this word in its
   * `tags`. `type`: only this part of it, 'speed' (what it does to Speed, 4859) or 'aim' (its Disadvantage on damage rolls, 4860).
   */
  | 'noWeather' | 'powerWall'
  /** Asked of an attacker or the user of an effect: Reactions against this Source that nobody may use. `v`: 'all', 'damage' (what would reduce, prevent, redirect, or negate it), 'dodge', 'block', 'parry', or 'reflex'. */
  | 'barRx'
  /** The holder takes up no space: it blocks no movement and gives no Cover, and others may stand in its squares (8669). It has no `if`. */
  | 'noSpace'
  /** The holder is Engaged with nobody, and nobody with the holder, however near they are (14053). It has no `if`. */
  | 'noEngage'
  /** Multiplies the listed range of an attack, Power, or ability of the holder. */
  | 'rangeMult'
  | 'custom';

export interface Mod {
  q: QKey;
  /** Amount, dice (dmg, bonusDice, reduce), or a name (resist: 'fire'). Default 1 for flags. */
  v?: Val | Dice;
  /** Damage type for dmg, bonusDice; ability for check mods; condition for condImmune. */
  type?: string;
  if?: Expr;
  /** Printed limit: first attack each round, once per activation, and so on. One attack or Power is one use, whatever else the rule changes about it. */
  once?: Limit;
  /** How many uses the limit gives (default 1): "your next two weapon attacks". */
  uses?: Val;
  /** The lowest that a reduction of a cost or a Range goes: "to a minimum of 1 AP". It never raises what is lower already. */
  min?: Val;
  /** The holder decides before the roll whether to use it. The text labels the button. */
  may?: string;
  /** `dmg` only: the text speaks of damage, not of damage rolls, so that it adds to a fixed amount as well (op `damage` with `fixed`). */
  fixed?: true;
  /** "Your next damage instance": a Total Miss does not use it up (RC532 1602). */
  inst?: true;
  /** Item, enhancement, or untyped: decides stacking under 7.4. */
  stack?: 'item' | 'slot' | 'none';
  /** `barred` of type hazard only, in a rule of the whole battle, which has no place of its own: the squares, as a list. */
  cells?: Expr;
  /** `barred` of type hazard only: it reaches whoever passes in the air above it too (R-334). */
  air?: true;
}

/**
 * A shared limit. `n` uses at most, of those that `per` picks out: words of 'unit', 'party', 'object', and 'round' (left out: all of them together).
 * Each use counts by itself. With `key` it reads that tally instead, which only the op `tally` advances: "1 Step per party per round, on a success".
 */
export interface Cap { n: Val; per?: string; key?: string }

/** Moments a rule can wait for. Closed list. */
export type Hook =
  | 'roundStart' | 'roundEnd' | 'monsterPhaseStart' | 'monsterPhaseEnd' | 'partyPhaseStart' | 'partyPhaseEnd'
  | 'actStart' | 'actEnd' | 'battleStart' | 'battleEnd'
  | 'attackDeclared' | 'attackRolled' | 'attackCrit' | 'attackMissed' | 'attackDamaged' | 'attackDone'
  /** Once for each target of an attack that was neither dodged nor a Total Miss, when its damage is known. `self` is the attacker, `tgt` that target, and `amount` the damage, which may be 0. */
  | 'attackHit'
  | 'damaged' | 'dealtDamage' | 'lostHp' | 'healed' | 'defeats' | 'zeroBefore' | 'zeroAfter' | 'wounded' | 'died'
  /** Damage is about to be suffered: `amount` is what is left of it after AV, reductions, and Resistance, and is above 0. `self` is who would suffer it. The op `mitigate` answers it. */
  | 'incoming'
  | 'checkRolled' | 'checkFailed' | 'checkPassed' | 'checkCrit' | 'castDeclared' | 'castDone' | 'castFailed' | 'critCast' | 'bloodPrice'
  | 'moveStart' | 'moveStep' | 'moveEnd' | 'enters' | 'leaves' | 'forcedEnd' | 'collided' | 'fell' | 'teleported' | 'resized'
  | 'condGained' | 'condEnded' | 'hiddenLost' | 'dodged' | 'blocked' | 'parried' | 'reactionUsed' | 'apSpent'
  | 'interacted' | 'pickedUp' | 'dropped' | 'claimed' | 'extracted' | 'itemUsed' | 'scrollRead' | 'woke' | 'summoned' | 'placed'
  | 'attached' | 'removed'
  /** An ability, a tool, or an item is used, and paid for: before its effect. e('kind') is the path of the act, e('ent') its entry, e('what') `ability interact item step` (`step`: an AI Step), and e('harmful'). */
  | 'abilityUsed'
  /** A bell or a chime rings (op `ring`). `kind` is which. */
  | 'rung'
  /** The party has found treasure. `self` is who found it, `$items` and `$potions` are the entries among it, and `amount` the coins. Everyone in the Active Party answers, on their feet or not. */
  | 'treasure'
  /** An attack, Power, ability, or other Source is over. `self` is its user. A zone answers when it touched a square of the zone, and `within` measures from the nearest square that it touched. */
  | 'resolved'
  /** An action that `self` declared is finished, effect and all. `kind` says which, and e('ok') whether it did what it was for. What a rule grants does not fire it. */
  | 'actionDone'
  /** An object with HP is down to 0 HP, just before it leaves the battlefield. `by` destroyed it, `kind` is what it is, and e('type') the type of the damage. */
  | 'destroyed'
  /** A tally has changed. `kind` is its name, `amount` its new total, and e('d') the change. `self` is who changed it. */
  | 'tally'
  /** The coating of a weapon has taken effect on a target (7.14). `self` is the attacker. */
  | 'venomed'
  /** For a Push or a Trip it comes before the Check, without a Source: e('kind') is 'push' or 'trip', and `divert` answers it. `self` is chosen by an attack, Power, scroll, ability, or item, or stands in its area: once for each Source, after redirection, and before any Check or die against them. `by` uses it. The ops `spare` and `divert` answer it. */
  | 'aimed';

export interface Trigger {
  at: Hook;
  /** Whose event: the holder's own (default), or that of others the holder can care about. */
  who?: 'self' | 'ally' | 'enemy' | 'any' | 'allyOrSelf';
  /** Within this many inches of the holder, 'adj' for adjacent (2.6), or 'melee' for the melee distance of the attack. */
  within?: Val;
  if?: Expr;
  once?: Limit;
  /** How many uses the limit gives (default 1). */
  uses?: Val;
  /** Ask the holder's controller first. The text labels the button. */
  may?: string;
  cost?: Cost;
  /** For the rule of a zone: it runs once for the whole zone, whoever is in it. 'area' is everyone inside, and damage to them is one roll. */
  whole?: boolean;
  /** For the rule of a weapon: it answers whatever its wielder does, by any means, and not only attacks with the weapon (D-478). */
  byAny?: true;
  /** `enters` only: a step from one such square to another counts too, "enter or be moved into a space within 2\"" (4640). */
  inside?: true;
  /** It waits until the Source that caused the event has resolved for everyone: "after the triggering effect resolves". Its `if`, limit, cost, and `may` are read then. Without a Source it runs at once. */
  after?: boolean;
  do: Op[];
}

export interface TargetSpec {
  /** 'feature' is a square of a terrain piece, a door, or a wall. The op `terrain` with `whole` then takes all of it. */
  t: 'unit' | 'point' | 'square' | 'area' | 'self' | 'object' | 'item' | 'feature';
  /** Up to n choices (default 1). */
  n?: Val;
  /** Fewer than n is allowed when true ("up to"). */
  upTo?: boolean;
  /** With `upTo`: one has to be chosen all the same while this is true. */
  due?: Expr;
  who?: 'enemy' | 'ally' | 'allyOrSelf' | 'any' | 'other' | 'monster' | 'hero' | /** Who has died, measured to the space where they fell. 'melee' is then adjacent. */ 'corpse';
  /** Range in inches from the user. 'melee' uses the melee band. */
  range?: Val | 'melee' | 'global';
  /** False when the entry ignores LOS. */
  los?: boolean;
  if?: Expr;
  /** Within so many inches of an earlier choice, by TargetSpec index. Nothing is legal while that one was left empty. */
  near?: [index: number, inches: Val];
  /** Not one that an earlier TargetSpec chose. */
  distinct?: boolean;
  /** `t: 'unit'`: each within so many inches of each other one. */
  together?: Val;
  /** `t: 'unit'`: "each within X of the previous target". They are all different, their order counts, and the first is measured from the last choice of the TargetSpec before. */
  chain?: Val;
  /** `t: 'area'`: only over squares without combatants, objects, or Impassable or Blocking Terrain. A wall always is. */
  empty?: boolean;
  /** `t: 'area'`: it may not overlap an area that an earlier TargetSpec of the same shape chose. */
  apart?: boolean;
  /** `t: 'square'`: not adjacent to an enemy of the user. */
  clear?: boolean;
  /** Set by the loader: the user teleports to this square, so whoever can fly may choose empty air (1355). */
  air?: boolean;
  /** A line as long as the effect's Range, for an entry that prints a width alone (718): `line: ['range', 1]` with `range`. It starts at the user. */
  shape?: { cone: Val } | { line: [length: Val, width: Val] } | { burst: Val } | { aura: Val } | { rect: [Val, Val] } | { /** 1" thick, from a square in one of 8 directions, where nobody stands (R-10). */ wall: Val };
  /** Whom an area affects. */
  hits?: 'enemy' | 'ally' | 'allyOrSelf' | 'any' | 'other';
  /** The target may not be Hidden or Invisible unless this is set. */
  unseen?: boolean;
  /** For t: 'square': a legal path leads there, no longer than the range, from the object or the combatant chosen in this TargetSpec. */
  path?: number;
  /** For t: 'unit': only somebody whom the user could attack now, in this way. Give the op `attack` of the entry the same words. */
  attack?: { how?: 'melee' | 'ranged' | 'weapon' | 'any'; with?: Expr };
  label?: string;
  /** Which one a Monster takes (docs/EFFECTS.md, section 13). Left out: the nearest. An expression about tgt takes the highest value. */
  rank?: 'near' | 'low' | 'high' | 'primary' | Expr;
  /** Those for whom this is true come first. The others count only when there are none. */
  prefer?: Expr;
}

/** An activated ability: a button on the action bar. */
/**
 * Which Power a rule casts. `p` is an expression that gives its id, and the user need not know that Power. Without `p`: any Power that they know or have cast
 * in this activation. `with` chooses among them. It reads e('ent'), e('tier'), e('trad'), e('ap') and e('nrg') as printed, e('damaging'), e('heals'),
 * e('done') = how often they have cast it successfully in this activation, and e('again') = how often this very rule has cast it in this activation.
 * `p` names one instead: an expression for its id, or for its short name, as a choice of Hero creation is kept ("self.x('pick:<entry>')").
 */
export interface PowerPick { p?: Expr; with?: Expr; /** Its text allows Empower options although it spends no NRG. Without it, `nrg: 0` offers none (5360). */ empower?: true }
export interface ActSpec {
  id: string;
  /**
   * The button casts a Power: it aims, previews, and resolves like that Power, and `cost` takes the place of the printed AP and NRG (2355, 3034). Empower
   * still adds its own NRG, but there is none without an NRG cost, unless `empower: true` (5360). There is one button for each Power that fits. A Reaction Power waits for its own trigger instead. `do` is empty.
   */
  power?: PowerPick;
  name?: string;
  cost: Cost;
  limit?: Limit;
  uses?: Val;
  if?: Expr;
  /** Why `if` says no, for an object: the first of these that does not hold gives the words. They only explain, and decide nothing. */
  needs?: string[][];
  target?: TargetSpec[];
  harmful?: boolean;
  /** Ends Hidden and Invisible when it resolves (harmful abilities do this without being told). */
  do: Op[];
  /** Others it will affect besides its targets, so that they can react: 'enemies(tgt, 2)'. */
  affects?: Who[];
  /** Using it is an Interact action: its Checks have the kind 'interact', and it ends with an `actionDone` of that kind. */
  interact?: boolean;
  /** Inches from which an object, or the holder of an act with `for`, can be used: 2 needs LOS as well. Left out: adjacent. */
  reach?: Val;
  /** Not for the holder (unless 'any' or 'allyOrSelf'), but for others who are beside them: "a Hero adjacent to the Stag may Interact". `self` is who uses it, and `tgt` the holder. */
  for?: 'any' | 'other' | 'ally' | 'allyOrSelf' | 'enemy';
  /** Limits that combatants share: "4 total across both parties". */
  caps?: Cap[];
  /** On an object: it completes, claims, or contests nothing, so that whoever cannot contest objectives may use it too. */
  open?: boolean;
  /** Options chosen at declaration. */
  opts?: { id: string; label: string; cost?: Cost; if?: Expr }[];
  tags?: EffectTag[];
}
/** What the rules text says of an effect. Other rules ask `tagged('sound')`. The last four are for the surroundings (4221): weather, terrain, and scenario rules. */
export type EffectTag = 'explosion' | 'sound' | 'speech' | 'tremor' | 'stone' | 'heat' | 'cold' | 'gas' | 'smoke';

export type Window =
  | 'redirect'      // target redirection, first
  | 'declare'       // an attack or damaging effect, before its dice
  | 'cast'          // a Power is declared, before the Casting Check
  | 'resolve'       // a Power will resolve, before its dice or effects
  | 'leave'         // an enemy leaves melee distance with a Move
  | 'shift'         // an enemy declares a Shift out of melee distance
  | 'left'          // an enemy has left melee distance during their activation, step by step
  | 'enter'         // an enemy enters a distance
  | 'step'          // the same, at each step of a Move or a Shift
  | 'stop'          // a Move or a Shift has ended, here
  | 'check'         // a Check has been rolled (failed, or a natural 20)
  | 'blood'         // HP lost from Blood Price
  | 'loss'          // an effect will take HP without damage, before it does (4.5)
  | 'fall'          // a combatant falls, before the HP loss and Prone
  | 'use'           // a Special Ability is declared, harmful or not
  | 'actStart' | 'actEnd';

/** What a committed Reaction may wait for besides a hook. `baseOne`: a retained base damage die of the attack shows a 1. `force`: forced movement or Prone, which it makes them ignore. `check`: a Check has been rolled, before Luck. */
export type Moment = Hook | 'baseOne' | 'force' | 'check';
/** `who` and `within`: whose event, as in a Trigger. Left out, it is that of the combatant whom the Reaction protects, or of the reacting one. In `if`, `it` is whom the event is about, and e() reads its facts. */
export interface Commit { at: Moment | Moment[]; who?: Trigger['who']; within?: Val; if?: Expr }

export interface ReactSpec {
  id: string;
  name?: string;
  /** One window, or several for one Reaction: whoever declines it in one is not asked again in another for the same Source. */
  on?: Window | Window[];
  /** Instead of `on`: the core Reaction may be bought together with this, for both costs. `do` runs when the Dodge, the Parry, or the Block has succeeded, after a Riposte, and `reroll` rolls a failed Dodge once more. */
  with?: 'dodge' | 'parry' | 'block';
  cost: Cost;
  /** 'source': only one of this name against each Source, whoever uses it. */
  limit?: Limit;
  /** Legal when true. `self` is the reacting combatant, `atk` the source, `by` its user, `tgt` the affected combatant. */
  if?: Expr;
  /** The combatant it protects: uses that combatant's one protective Reaction. 'watch' chooses one as 'choose' does, and leaves them that Reaction. */
  protects?: 'self' | 'tgt' | 'choose' | 'watch' | 'none';
  /** Choose one affected combatant for `tgt` when `protects` is 'choose' or 'watch'. */
  who?: 'ally' | 'allyOrSelf' | 'self' | 'enemy' | 'any';
  /** Waits for a result (1433): the cost is committed, and released if the moment never comes. A Critical Hit is `attackCrit`, and 0 HP `zeroBefore`. When no damaging Source brings the moment, the same Reaction is offered at that very moment (1435). */
  commit?: Moment | Commit;
  /** 'tgt': whom it protects or watches takes no other Reaction against this Source, and it is offered only until they have taken one. */
  bars?: 'tgt';
  /** What it does to the source at once. */
  effect?:
    | { k: 'cancel' } | /** Never of an Area of Effect, nor to somebody who is a target already. `legal`: offered only when they would be a legal target (2665); without it, an attack upon somebody out of its reach fails (1535). */ { k: 'redirect'; to: 'self' | 'choose'; legal?: true }
    /** 'all' is every point of it. `for: 'area'`: one roll for everybody whom it affects, or for those that `who` names when it is declared. `do` runs once the amount is known (1433): `amount` was stopped, and e('left') came through. */
    | { k: 'reduce'; roll: Dice | 'all'; types?: string[]; for?: 'tgt' | 'area'; who?: Who }
    | { k: 'ward' } | { k: 'reroll'; adv?: boolean } | { k: 'dodge' } | { k: 'block' } | { k: 'parry' } | { k: 'none' };
  do?: Op[];
  /** Resolves after the source finishes instead of at once. */
  after?: boolean;
  target?: TargetSpec[];
  /** True when the Reaction is itself a Power or scroll that can be countered. */
  power?: string;
}

/**
 * A rule: passive modifiers, triggers, abilities, and Reactions. Talents, traits, items, conditions, zones,
 * weather, Monster abilities, and ongoing effects are all RuleSpecs.
 */
export interface RuleSpec {
  /** Ledger id. Nested rules leave it out. */
  id?: string;
  name?: string;
  mods?: Mod[];
  on?: Trigger[];
  acts?: ActSpec[];
  reacts?: ReactSpec[];
  /** Modifiers and triggers that apply to others near the holder. */
  aura?: { r: Val; who: 'ally' | 'allyOrSelf' | 'enemy' | 'any' | 'other'; los?: boolean; /** True for a printed "Aura X" (2.7.3 geometry). Otherwise "within X" (grid distance). */ area?: boolean; if?: Expr; mods?: Mod[]; on?: Trigger[]; name?: string }[];
  /** Choices that the holder makes when an attack is declared. The other parts of the entry ask pick('id'). */
  atkOpts?: { id: string; label: string; if?: Expr; limit?: Limit }[];
  /** Same-named copies: keep the strongest (default), or stack. */
  stack?: boolean;
  /** Compares same-named copies. Default: the first number in `v`, the modifiers, the Auras, or the triggers, with dice by their average, and the lower one for a limit such as speedMax. */
  strength?: Val;
  /** The words of EffectTag, `ice`, `sand`, `thirst` (a Waterskin negates it), and `fatigue` for a Weather or Cavern Condition (`noWeather`), `climate` for a rule of a scenario that counts as weather, `dangerous` for the rule of dangerous ground, `trap` for what the op `spring` sets off, and `parry` for what counts as a Parry. `curse`, `control` (possession and hostile control), `form` (form changes and transformations), and `disguise` are classes of the op `dispel`. */
  tags?: (EffectTag | 'ice' | 'sand' | 'climate' | 'thirst' | 'fatigue' | 'dangerous' | 'trap' | 'parry' | 'undying' | 'curse' | 'control' | 'form' | 'disguise')[];
  /** Unique behaviour lives in <batch>.custom.ts under this name. */
  custom?: string;
  /** Multi-Attack only: its variants, of which the first whose `if` holds is used (docs/EFFECTS.md, section 13). */
  multi?: MultiSpec[];
}
/** One way to make a Multi-Attack. What it leaves out is as the generated data and the normal target priorities have it. */
export interface MultiSpec {
  if?: Expr;
  /** Attacks in order, by natural attack id. Left out: those of the generated data. */
  seq?: { nat: string; n?: number }[];
  /** 'engaged' is step 2 of the script and the default. 'near' is the nearest visible enemy, whether Engaged or not. */
  pick?: 'engaged' | 'near' | 'low' | 'high' | Expr;
  /** Those for whom this is true come first. */
  prefer?: Expr;
  /** Every target once before anyone is attacked twice, or never twice. */
  spread?: 'first' | 'only';
}

export interface PowerSpec {
  id: string;
  target?: TargetSpec[];
  /** Overrides who counts as harmed; default follows the ops. */
  harmful?: boolean;
  /** Others it will affect besides its targets, so that they can react: 'enemies(tgt, 2)'. */
  affects?: Who[];
  react?: Omit<ReactSpec, 'cost' | 'id'>;
  do: Op[];
  /** Critical Cast group (8.2), or the Power's own rider. */
  crit?: 'damage' | 'heal' | 'buff' | 'control' | 'none' | Op[];
  emp?: { nrg: number; label?: string; do?: Op[]; set?: Record<string, Val>; target?: TargetSpec[] }[];
  if?: Expr;
  /** "Can be cast only once per round" (5807). */
  limit?: 'act' | 'round' | 'adventure';
  opts?: ActSpec['opts'];
  /** Dodge is refused because a Check covers the whole effect. */
  checked?: boolean;
  /** Blood Price beyond the printed number (8.4): `add` HP more, and `always` also after a Casting Check that succeeds. */
  blood?: { add?: Val; always?: boolean };
  /** Would it make a Monster roll a Check (5288)? Left out, it follows from the ops, those of the chosen Empower included. */
  monsterCheck?: boolean;
  /** What counts for this Power alone, from its Casting Check on: "Ignore Cover" is `{ q: 'ignoreCover' }`. */
  mods?: Mod[];
  custom?: string;
  tags?: EffectTag[];
}

/** AI and interface metadata. Authored, never printed as rules text. */
export interface Meta {
  role?: ('damage' | 'control' | 'heal' | 'buff' | 'move' | 'protect' | 'summon' | 'utility' | 'economy' | 'debuff')[];
  /** Rough worth of one use in HP-equivalents, for the rival's first pass. */
  worth?: Val;
  /** When to think of it: 'open', 'focus', 'escape', 'hurt', 'objective', 'crowd'. */
  when?: string[];
  risk?: 'none' | 'self' | 'allies';
}

/** What each data/effects/<batch>.ts file exports. */
export interface EffectFile {
  batch: string;
  /** Line ranges the author worked from. */
  source: string;
  rules?: Record<string, RuleSpec & { meta?: Meta }>;
  powers?: Record<string, PowerSpec & { meta?: Meta }>;
  /** Items used from the action bar: potions, poisons, gear, scrolls that share no Power. */
  uses?: Record<string, ActSpec & { meta?: Meta }>;
  /** Numbers in a spec that do not appear in the entry's text, each with its reason. */
  numbers?: Record<string, string>;
}

/** One instruction. The vocabulary is closed; `custom` calls a named handler. */
export type Op =
  | { op: 'damage'; /** The amount is known, and no damage roll of the Power: only what speaks of its damage in general (`fixed` on a mod) adds to it. */ fixed?: true; to: Who; roll: Dice; type: DmgType | Expr; also?: { roll: Dice; type: DmgType }[]; half?: Expr; if?: Expr; ignoreAv?: boolean; as?: string; sep?: boolean; noDodge?: boolean }
  /** Adds dice to what the current Source's damage roll does to one combatant, before mitigation (hook attackRolled). */
  | { op: 'extra'; to: Who; roll: Dice | 'baseDie'; /** The text calls it a base damage die: it explodes (R-36). */ base?: boolean; /** 'exploded': the type of the die that a Critical Hit has added (2322). */ type?: DmgType | 'exploded'; if?: Expr }
  /** `sure`: the text says that the loss cannot be prevented, or with 'reduce' only that it cannot be reduced. */
  | { op: 'lose'; to: Who; roll: Dice; if?: Expr; as?: string; sure?: boolean | 'reduce'; /** The printed entry that causes it, where the rule that says so is only a part of that entry and has an id of its own. */ ent?: string }
  /** Hook incoming: so much of the damage that `self` is about to suffer is not suffered. */
  | { op: 'mitigate'; n: Val | Dice | 'all'; if?: Expr }
  | { op: 'heal'; to: Who; roll: Dice; if?: Expr; as?: string }
  /** `set`: exactly `n` from now on, also when they had more: 0 takes it all away. */
  | { op: 'thp'; to: Who; n: Val; set?: boolean; if?: Expr }
  | { op: 'cond'; to: Who; c: CondName | Expr; d?: number; until?: Until; if?: Expr }
  /** `of`: only a condition whose maker (`by`) fits: "Frightened caused by an Undead" is `by.undead`. For Frightened, `by` is whom they fear. */
  | { op: 'uncond'; to: Who; c: CondName | CondName[] | 'negative' | 'any'; n?: Val; may?: boolean; of?: Expr; if?: Expr }
  /**
   * Ends ongoing effects (3408): what lasts for a time on a combatant or on the ground, and no passive benefit. `of` names one or more classes. By what made
   * them: 'power scroll potion poison item ability'. By the `tags` of the rule: 'curse control form disguise'. 'summon': Summons. And conditions by
   * name: 'cursed'. 'poison' takes in Poisoned and every condition that a poison gave. `to`: those on these combatants. `within`: those within so many inches of the user, zones
   * and walls included, which `zones: true` adds to a `to` that stands in them. The user chooses `n` of them (1), or all go. `bonus`: only what helps its holder.
   * `with` chooses by tgt (the holder), by (who made it), e('ent'), e('made'), and e('tier'). Afterwards `$ended` is how many. `ongoing(of, 20, true)` counts them for an `if`.
   */
  | { op: 'dispel'; of: string; to?: Who; within?: Val; los?: boolean; zones?: boolean; n?: Val; all?: boolean; may?: boolean; bonus?: boolean; with?: Expr; if?: Expr }
  | { op: 'check'; who: Who; ab: Ability | 'cast' | 'best' | Ability[]; adv?: Expr; dis?: Expr; against?: string; pass?: Op[]; fail?: Op[]; crit?: Op[]; fumble?: Op[]; if?: Expr; as?: string; /** Is it a Terrain Check (529)? In a rule of a scenario or a Secondary Objective it is, unless this says false (R-333). */ terrain?: boolean; /** The total that passes, if the entry prints one. Otherwise 12. */ tn?: Val; /** What the Check is about, in words of ABOUT (content.ts): 'mechanical lock'. Read with about('lock'). */ about?: string }
  /** `upTo`: the controller also chooses how far, and may leave the target where it is. */
  | { op: 'push' | 'pull'; to: Who; d: Val; from?: Who | 'point'; /** Straight in this direction in place of `from`: as for a Slide. */ dir?: 'random' | 'last' | Expr; upTo?: boolean; if?: Expr; collide?: Op[] }
  /** `dir`: 'choose' one straight direction (default); 'random' (10.1); 'last', the direction in which they were last moved by force or fell; or an expression with a 1d8 of 10.1 rolled before. */
  | { op: 'slide'; to: Who; d: Val; dir?: 'choose' | 'random' | 'last' | Expr; /** Directly away from here, as a Push goes: a combatant, or 'point'. */ from?: Who | 'point'; /** Toward this place, each square nearer to it, as a Pull goes. `clear`: it stops before it would be adjacent to it. */ toward?: Who | 'point'; clear?: true; upTo?: boolean; if?: Expr; collide?: Op[] }
  /** `straight`: one direction, and with `toward` or `away` every square of it. `must`: no choice to stay, and a straight one goes as far as it can. `through`: enemy spaces too. `clear`: never beside an enemy. `steps`: a free way, of which every step ends nearer to `toward` or farther from `away`. `dir`: a 1d8 of 10.1. It sets the names `walked` and `passed`. */
  | { op: 'shift' | 'move'; who: Who; d: Val; may?: boolean; if?: Expr; free?: boolean; toward?: Who | 'point'; away?: Who | 'point'; noReflex?: boolean; straight?: boolean; steps?: true; must?: boolean; through?: boolean; clear?: boolean; dir?: 'random' | Expr; /** The user decides for them, and may not lead them into Dangerous Terrain. */ steer?: boolean }
  | { op: 'teleport'; who: Who; d: Val; of?: Who; los?: boolean; /** Not beside an enemy of whoever is teleported. */ clear?: boolean; /** Near a combatant, or in an act of a zone 'there': beside the squares of the zone that the user is not beside. */ near?: [Who | 'there', Val | 'adj']; /** Only squares for which this is true: `$sq` is the square. */ where?: Expr; may?: boolean; if?: Expr; /** A square chosen at declaration ('t0', '$name') instead of a question now. */ to?: string }
  /** Ends the movement that somebody is making, in a trigger on `enters`, `leaves`, `moveStart`, or `moveStep`. `back`: on the square before, as if this one had not been entered. */
  | { op: 'halt'; who: Who; back?: boolean; if?: Expr }
  /** This attack may not affect them. When no target is left, its attacker chooses another legal one that was not rejected before, and without one the attack is lost (1457). */
  | { op: 'divert'; who: Who; if?: Expr }
  | { op: 'attack'; who: Who; at: Who | 'choose'; how?: 'melee' | 'ranged' | 'any' | 'weapon'; count?: Val; dis?: boolean; adv?: boolean; /** The text itself calls it a free attack: it creates no other free attack (3405). */ free?: boolean; noAbility?: boolean; chain?: boolean; mods?: Mod[]; may?: boolean; range?: Val; if?: Expr; /** Only this natural attack. */ nat?: string; /** Only with an attack for which this is true: "atk.ab == 'STR'". */ with?: Expr; /** Only with the weapon or the natural attack of the current attack. */ same?: boolean; /** An ally of theirs too. */ any?: boolean; /** Random Determination among everything that is legal. */ pick?: 'random'; /** The user decides for them. */ steer?: boolean }
  | { op: 'grant'; /** The die of a Critical Cast goes to the first damage roll of this rule (8.2). */ crit?: true; /** Or who holds it instead of a combatant: 'party' (the user's: it speaks for each of them, and its uses are counted once for all), 'rival', or 'scenario' (a rule of the whole battle, for what waits for a later moment). */ to: Who | 'party' | 'rival' | 'scenario'; rule: RuleSpec | string; until?: Until; v?: Record<string, Val | Dice>; if?: Expr; /** The rule speaks for one weapon alone: a chosen item, or one that the user chooses among those of the target. */ weapon?: `t${number}` | 'choose' }
  /** Puts oil, poison, or another coating on a weapon (7.14). Its rule is this entry's own, unless `rule` gives another. One on a weapon at a time. */
  | { op: 'coat'; item: `t${number}`; to?: Who; rule?: RuleSpec | string; until?: 'roundEnd' | 'adventure'; /** Gone after this many attacks with the weapon. */ uses?: Val; if?: Expr }
  /**
   * A form takes the place of the body (3220, 4273): Speed, Size, AV, and attacks are those of `of`, a Wild Shape Form or a Monster profile, or of a Monster that its owner picks among those
   * with this tag and at most this LVL. Its movement traits come with it, and the rule of a Wild Shape Form. Of a Monster only one melee attack, by choice. `ab`: the higher of these is
   * added to its damage. `dice`: so many base dice in place of each. `rule` holds for as long. Without room for the new Size nothing happens (633). `self.form` is the entry that made it.
   */
  | { op: 'form'; to: Who; of: string | { tag: string; lvl: number }; ab?: Ability[]; dice?: Val; rule?: RuleSpec | string; v?: Record<string, Val | Dice>; until?: Until; if?: Expr }
  /** `own`: only those that the user made, for a mark on somebody. `rule: 'form'`: the form that they have taken, or else one effect that changes their Size. */
  | { op: 'revoke'; to: Who; rule: string; own?: boolean; if?: Expr }
  | { op: 'zone'; at: 'area' | 'point' | 'map' | Place; shape?: TargetSpec['shape']; /** Its rule reaches those beside its squares too. `enters` then means every step to a square beside it: "touches the wall" (R-10). */ rim?: boolean; /** Only the squares for which this is true: `$sq` is the square. */ where?: Expr; rule?: RuleSpec | string; until?: Until; name?: string; on?: Who; /** An Aura is laid around the combatant where they stand now, and stays there. */ still?: boolean; light?: boolean; dark?: 'normal' | 'magical'; /** Inches after which LOS to and from its squares ends (0: none). With `dark`, light and Darkvision lift it. */ dim?: Val; cover?: boolean; hazard?: boolean | 'trap'; /** Blocks LOS through it, also to and from it ('opaque'), or as Blocking Terrain does, for areas too ('wall'). */ veil?: 'through' | 'opaque' | 'wall' | 'sheet' | 'night'; quell?: Zone['quell']; seal?: boolean; terrain?: { type?: 0 | 1 | 2 | 3; tags?: TagName[]; clear?: TagName[]; h?: number; /** What made it, for `ignoreTerrain`: 'weather ice rain wind water'. What a Weather makes counts as weather by itself. */ cause?: string; /** Tiers of Powers, '1 2', for whose LOS and areas it is Blocking Terrain (4726). */ powerWall?: string }; /** The die of a Critical Cast goes to the first damage roll of its rule (8.2). */ crit?: true; v?: Record<string, Val | Dice>; if?: Expr }
  /** Ends the zone whose rule is running or that this program made, the one that a name holds, every zone of that name or rule, or with 'mine' every zone that the user has made with this entry. `at`: only those that share a square with that place. */
  | { op: 'endZone'; zone?: 'mine' | string; at?: Who | 'area' | 'point'; if?: Expr }
  /** Lays an area at a place in the middle of a program, and sets `area`, `cells`, and `point` as a chosen area does. A cone or a line needs `toward` or `dir` (a 1d8 of 10.1, kept as the name `dir`), and `both` runs a line to both sides. */
  | { op: 'area'; at: Who; shape: NonNullable<TargetSpec['shape']>; toward?: Who; dir?: 'random' | Expr; both?: boolean; hits?: TargetSpec['hits']; where?: Expr; /** What the text calls it, as in PowerSpec. */ tags?: EffectTag[]; as?: string; if?: Expr }
  /** Somebody chooses an area now, and it sets the same names. */
  | { op: 'pickArea'; who?: Who; from: TargetSpec; title: string; tags?: EffectTag[]; as?: string; if?: Expr }
  /** Changes terrain, for good unless `until` is there. Whoever then stands on nothing falls, and whoever stands in solid terrain is moved to the nearest legal space. */
  | { op: 'terrain'; at: 'area' | 'point' | 'map' | 'zone' | `t${number}` | Who; shape?: TargetSpec['shape']; where?: Expr; /** All of the terrain piece that stands there. */ whole?: boolean; type?: 0 | 1 | 2 | 3; add?: TagName[]; clear?: TagName[] | 'all'; h?: number; /** As in `zone`. */ cause?: string; /** Objects there are destroyed when this is true. */ objects?: Expr; until?: Until; name?: string; /** Neither party knows of it (11613). */ hidden?: true; if?: Expr }
  /** Hidden terrain on these squares is known from now on, to the user's party or to all. `n('found')` is the number of its squares. */
  | { op: 'unveil'; at: 'area' | 'point' | 'map' | 'zone' | `t${number}` | Who; shape?: TargetSpec['shape']; where?: Expr; to: 'party' | 'all'; if?: Expr }
  /** A Weather Shift (5315), or with `do` the end of the adventure's Weather or a new roll for it (11931). */
  | { op: 'weather'; rule?: RuleSpec | string; until?: Until; v?: Record<string, Val | Dice>; do?: 'end' | 'roll'; if?: Expr }
  /**
   * For `ap` alone, AP that wait for no later moment: `until: 'curActEnd'` = "which must be spent during the current activation" (4276). They are spent before
   * any other AP, and what is left of them then is lost. `for: 'move shift attack'`: only on these kinds of action, the words of `spentOn` (4539).
   */
  | { op: 'ap' | 'nrg' | 'luck'; to: Who; n: Val | Dice; if?: Expr; bonus?: boolean; until?: Until; for?: string }
  | { op: 'summon'; key: string; n?: Val; /** 'choose' (default), 'near' the user, or a place. */ at?: 'point' | 'choose' | 'near' | Place; range?: Val; /** With a place: each may stand anywhere within this many inches of it, in LOS and range of the user. */ within?: Val; monster?: boolean; /** Activates right after the current activation. Left out: only if a Power or a scroll created it (3.3, 8.2). Otherwise its side may choose it later. 'nextRound': not before the next round (3148). */ act?: boolean | 'nextRound'; if?: Expr }
  /**
   * Off the battlefield. 'gone': for the rest of the adventure, and a Hero is Defeated but not dead (13052). 'escaped': with what they carry. Until op `back`: 'swallowed' by
   * whose rule this is (7766), and 'burrowed', which still activates (14053). `rule` (values `v`) holds for as long as they are away like that. The swallowed can escape as 7766 prints it, unless `rule` has an act `escape` of its own.
   */
  | { op: 'remove'; who: Who; how: 'banished' | 'gone' | 'defeated' | 'dead' | 'escaped' | 'swallowed' | 'burrowed'; rule?: RuleSpec | string; v?: Record<string, Val | Dice>; until?: Until; if?: Expr }
  /** A rule puts them, without movement and without a teleport, in the nearest legal space to where they are, or to `at`, of those for which `where` is true: `$sq` is the space. A tie is rolled. */
  | { op: 'place'; who: Who; at?: Who; where?: Expr; if?: Expr }
  /** Brings back whoever is banished, swallowed, or burrowed: to the nearest legal space to `at`, or else to where they were, or beside the Monster that they were in. Out of a Monster they come Prone. */
  | { op: 'back'; who: Who; at?: Place; if?: Expr }
  | { op: 'if'; if: Expr; then: Op[]; else?: Op[] }
  /**
   * `own: true`: each of them is a separate effect, for damage, mitigation, Luck, and Reactions, and all Reactions are declared before the first one rolls
   * (1439, 4487). `of: 't0 + t1 + t2'` then names somebody again who was chosen twice. `n('i')` counts them. `share`: the user distributes so many points among them
   * first (5517), and `n('share')` is what this one got.
   */
  | { op: 'each'; of: Who; do: Op[]; if?: Expr; own?: true; share?: Val }
  | { op: 'repeat'; n: Val; do: Op[] }
  | { op: 'choose'; who?: Who; title: string; opts: { label: string; if?: Expr; do: Op[] }[]; random?: boolean }
  | { op: 'may'; who?: Who; label: string; cost?: Cost; do: Op[]; else?: Op[]; if?: Expr }
  | { op: 'pickUnits'; who?: Who; from: TargetSpec; as: string; title: string; random?: boolean }
  | { op: 'pickSquare'; who?: Who; from: TargetSpec; as: string; title: string; random?: boolean }
  | { op: 'table'; die: number; rows: [from: number, to: number, ops: Op[]][]; adv?: boolean; dis?: boolean; as?: string }
  | { op: 'set'; key: string; v: Val | Dice }
  | { op: 'endAct'; who: Who; if?: Expr; /** Someone who has not activated yet loses this round's activation. */ skip?: boolean }
  /** An activation at once, out of turn. Afterwards they have activated this round, whether they had before or not (1078). */
  | { op: 'extraAct'; who: Who; if?: Expr }
  /** A bell or a chime rings: fires the hook `rung`. */
  /**
   * Casts a Power now, with a Casting Check and all the rest: the user chooses which (PowerPick), how to Empower it, and its targets. `ap` and `nrg` take the
   * place of the printed costs: 0 is "ignoring its AP cost", and what is left out is paid as printed. `tag` marks the casting for `atk.tag('searing')`, its Blood
   * Price included. `mods` count for this casting alone. Afterwards `$cast` is 1 if it succeeded. No Reaction Powers. (3157, 4291, 4551)
   */
  | ({ op: 'cast'; who?: Who; ap?: Val; nrg?: Val; may?: boolean; tag?: string; mods?: Mod[]; if?: Expr } & PowerPick)
  /**
   * Sets off every trap and hazard within `r` inches of `at` that the user would set off, and spares the user (4658): zones with `hazard`, and rules with the tag `trap` or
   * `dangerous`, and objects of the kind or tag `trap` or `hazard`. The first trigger of each on `enters`, `moveStep`, `moveEnd`, or `forcedEnd` runs and is used up. `$sprung` (or `as`) is how many.
   */
  | { op: 'spring'; at?: Place; r?: Val; as?: string; if?: Expr }
  | { op: 'ring'; kind?: 'bell' | 'chime'; if?: Expr }
  /**
   * Resting Groups become Awake: 'all', the user's own 'group', that of a Who, 'group:<name>' (as `inGroup`), or the 'nearest' one. `r`: only within so many inches of `at`, from which
   * the nearest is measured as well: 'point' if there is one, or else the user. `maxLvl`: only Groups of this total LVL or less. `else` runs when nobody woke, and `$woken` (or `as`) holds the Monsters.
   */
  | { op: 'wake'; who: Who | 'all' | 'group' | 'nearest'; r?: Val; at?: Place; maxLvl?: Val; as?: string; else?: Op[]; if?: Expr }
  /** `banked` only if the text says that the coins are banked at once. `kind`: 'secondary' for the entries of 10.2, otherwise 'primary', unless you say 'loot' or 'other'. */
  | { op: 'coins'; to?: 'party' | 'rival'; n: Val | Dice; why?: string; banked?: boolean; kind?: 'primary' | 'secondary' | 'loot' | 'other'; carried?: boolean }
  /**
   * `n` Treasure rolls (1) of the current treasure tier, or with `table` so many rolls on that table of the tier instead (or of the highest tier below it that has one). The find goes to the party at once in
   * competitive play, and in solo play a Hero has to carry it out (10.5.9). `banked`: the text says that the rewards are banked immediately (14685). `carried` here, in `coins`, and in `item`: the text says that it is carried loot in every mode (13454).
   */
  | { op: 'treasure'; tier?: Val; mode?: 'adv' | 'dis' | 'normal'; n?: Val; table?: LootTable; to?: Who; carried?: boolean; banked?: boolean }
  /**
   * `e`: an entry, or `'$potions'`, a saved list of entries, or `'wpn.*'`, every mundane weapon, of which the controller chooses one. `qual` and `plus`: its qualities ('qual.w.silvered') and its
   * enchantment. It goes into the pack of `to`, unless it is `carried`.
   */
  | { op: 'item'; to: Who; e: string; n?: Val; take?: boolean; qual?: string[]; plus?: number; carried?: boolean }
  | { op: 'use'; r: string; key?: Limit }
  /** Hook zeroBefore: the combatant is left on this many HP instead of being reduced to 0, and `then` runs once they are. */
  | { op: 'survive'; to: Who; hp: Val; then?: Op[]; if?: Expr }
  /** Once the Source at hand has resolved for everyone, or for a Reaction the Source that it answers: a second part of the entry. `if` is read then. Without a Source it runs at once. */
  | { op: 'later'; do: Op[]; if?: Expr }
  /** The Source at hand, or for a Reaction the one that it answers, is cancelled. What it cost stays spent. */
  | { op: 'cancel'; if?: Expr }
  /** Hook aimed, or a Reaction: the Source at hand, or the one that is answered, does nothing to them. */
  | { op: 'spare'; who?: Who; if?: Expr }
  /** Each party chooses one opposing Hero on the battlefield, in secret (12663). When both have chosen, both choices are told, and then `do` runs for each party: `self` is its Leader and `tgt` the chosen Hero. A party that does not exist chooses at random (14775), and nobody is chosen where there is nobody. */
  | { op: 'secret'; title: string; do: Op[]; if?: Expr }
  /** Marks Wounds on a Hero (default 1), and the third is death, or with a negative `n` takes them away: '-tgt.wounds' is all of them (4293, 4418). */
  | { op: 'wound'; to: Who; n?: Val; if?: Expr }
  /** Sets the Coin Value of a Monster for the final count, also after its defeat (5018). A Monster that is worth no Coins stays so. */
  | { op: 'cv'; to: Who; v: Val; if?: Expr }
  /** Returns dead Heroes to play (4481): Prone, in the space where they died or the nearest legal one, with this HP, so many Wounds, and no other condition. `hp` sees them alive again: 'max(1, half(tgt.maxHp))'. `noRise` prevents it. */
  | { op: 'raise'; to: Who; hp: Val; wounds: Val; if?: Expr }
  /** Hook zeroAfter: this fall marks no Wound, unless it is the third, and makes no Injuries Roll. `injury`: they make the Injuries Roll all the same (11288). */
  | { op: 'nowound'; to: Who; injury?: boolean; if?: Expr }
  /** A Monster meets the substitute for lost AP (9.1): no AI Steps in their next activation, and Disadvantage on their next attack damage roll. Others are left alone. */
  | { op: 'shake'; to: Who; if?: Expr }
  /** Rerolls the Check that this program answers (hook checkRolled, window 'check'). The new result stands. `adv`: with Advantage. */
  | { op: 'reroll'; adv?: boolean; if?: Expr }
  /** Hook checkFailed: the Check stays failed, and its consequences are ignored. */
  | { op: 'pardon'; if?: Expr }
  /** They take the Hide action at no cost, if they could take it now (4.3.2). `may` asks. */
  | { op: 'hide'; who: Who; may?: boolean; if?: Expr }
  | { op: 'note'; text: string }
  // For Monsters, from src/monsters/ops.ts (docs/EFFECTS.md, section 13). `able` means "if able": the AI Step is valid without it.
  /** The Monster moves toward somebody, or a place: 'guard', 'edge', 'cover', 'point', or a name that holds a square. It sets the names `walked` (inches) and `passed`. */
  | { op: 'approach'; to: Who; d?: Val; mode?: 'walk' | 'fly' | 'swim' | 'burrow' | 'shift'; line?: boolean; full?: boolean; nat?: string; /** They end adjacent, not merely within melee distance. */ beside?: boolean; /** `d` is a distance of its own, whatever their Speed. */ far?: boolean; within?: Val; most?: boolean; pass?: Val; extra?: boolean; able?: boolean; if?: Expr }
  /** The Monster makes their attacks: the Multi-Attack or a legal attack (step 2), or `n` attacks with `nat`. It sets the names `hit`, `killed`, `crit`, and `hurt`. */
  | { op: 'strike'; at?: Who; nat?: string; n?: Val; pick?: MultiSpec['pick']; prefer?: Expr; spread?: MultiSpec['spread']; how?: 'melee' | 'ranged'; adv?: Expr; dis?: Expr; free?: boolean; range?: Val; mods?: Mod[]; able?: boolean; if?: Expr }
  /** The Monster uses an ability of theirs that another rule holds, '<id>#act.<act>', with its own targets. */
  | { op: 'ability'; id: string; able?: boolean; if?: Expr }
  /** Spends a Recharge ability, by its id. */
  | { op: 'spend'; id: string; if?: Expr }
  | ObjectOp
  /** Counts something for the scenario or for a limit: adds `n` (default 1), or sets it `to` a number, for `who` (default self), their party, and the object at hand. `max` and `min` bound the total of what `per` picks out. */
  | { op: 'tally'; key: string; who?: Who; n?: Val; to?: Val; min?: Val; max?: Val; per?: string; as?: string; if?: Expr }
  /** A reward that is paid once: by default to the first party alone, with `per` once for each of these. `do` runs for whoever claims it. */
  | { op: 'claim'; key?: string; per?: string; do: Op[]; else?: Op[]; if?: Expr }
  /** An NPC follows a Hero (11029), or stops when `with` is left out. The last one to lead them leads. */
  | { op: 'escort'; who: Who; with?: Who; if?: Expr }
  /**
   * Monsters Placed After Setup (11037): a `group` that waits, by its name, number, or fact, or new `units` as one Group for each `key`. `at`: a place, 'edge:random', or
   * 'edge:nearest' to `near`, with `mid` the middle of it, and `free` only edges of no deployment zone. `within`: anywhere within so many inches. `cap`: most of
   * this Group on the battlefield at once (6 Minions when nothing is said), and `total` in the whole adventure (14593). `random`: one roll on the Random Monster Table of the adventure, or by chance
   * one of its encounters with a total LVL of `maxLvl` or less, and of these `types` alone ('beast goblin'); `else` runs when there is none (11268). It is a new Group each time. They are worth 0 CV
   * unless it is `cv: true` (11035), and act in the Monster Phase that is going on only if `ready`. `$arrived` (or `as`) holds them: grant them what else the text says.
   */
  | { op: 'arrive'; /** Not Monsters but NPCs, who belong to nobody and do not activate. 'prey': the Monsters attack them (11277). `worth`: Coins to the party that leads them off the battlefield. */ npc?: true | 'prey'; worth?: Val; group?: string; units?: { m: string; n?: Val | Dice }[]; random?: true | { maxLvl?: Val; types?: string }; at?: Place; near?: Place; mid?: boolean; free?: boolean; /** Inches, or 'adj' for adjacent (2.6), diagonally too. Left out: 3. */ within?: Val | 'adj'; /** Each touches the edge of the battlefield on which `at` lies, also whoever had to wait for room (12223). */ rim?: boolean; /** A rule that each has for the adventure, also whoever had to wait for room. */ rule?: string; name?: string; key?: string; awake?: boolean; hostile?: Hostile; cap?: Val; total?: Val; cv?: boolean; ready?: boolean; as?: string; else?: Op[]; if?: Expr }
  /**
   * Allegiance of the Monster Groups of `who`: hostile to 'all' others, Monsters too, to both 'parties' (as every Group is without this), to the user's 'party' or its 'rival' alone and
   * at peace with the other, or to 'none': then they do not activate, are nobody's enemy, and wake only by the op `wake` (11597). `spare`: at peace with the Heroes of that party (14228).
   */
  | { op: 'hostile'; who: Who; to: Hostile; spare?: 'party' | 'rival'; if?: Expr }
  /** The user's party controls a Monster from now on: it activates in the Party Phase with `ap` AP a round and the attacks of its profile, and carries nothing (13655). `off`: back to its Group. */
  | { op: 'control'; who: Who; to?: 'party' | 'rival'; ap?: Val; off?: boolean; if?: Expr }
  /** Runs `do` for a party: `self` is its Leader. 'winner' and 'loser' are those of the Setup Roll-off, 'each' is both in turn, and an expression gives a side, or -1 for nobody. */
  | { op: 'party'; side: 'winner' | 'loser' | 'each' | Expr; do: Op[]; else?: Op[]; if?: Expr }
  /** A combatant is no combatant for a while: inert, treated as terrain, and still an object to attack (14126). `off` wakes it. */
  | { op: 'still'; who: Who; off?: boolean; if?: Expr }
  /** `who` stand on the body of `on`, `h` inches above its feet (14126). `off`: they are placed in the nearest legal space on the ground, and fall from there. */
  | { op: 'mount'; who: Who; on?: Who; h?: Val; off?: true; if?: Expr }
  | { op: 'custom'; fn: string; a?: Record<string, Json>; /** It harms or tests whoever set it off (R-331). */ harm?: true };

/** What an object is made of, for the op `object` and for ObjDef. */
export interface ObjMake {
  /** Its rule while nobody carries it: `on`, `aura`, `acts` (ways to use it with Interact), and `mods` for its body when it has HP. */
  rule?: RuleSpec | string;
  /** The rule of whoever carries it. */
  bear?: RuleSpec | string;
  /** It can be picked up, carried, given, and placed (11023). A path names another way to pick it up. */
  carry?: boolean | string;
  /** Coin Value when extracted. */
  cv?: Val;
  /** HP and AV: attacks and damaging effects may target it (15883). At 0 HP the hook `destroyed` runs, and it is removed, unless `broken` leaves it there as a wreck. */
  hp?: Val; av?: Val; broken?: boolean;
  /** Damage does not add up: one source must do this much at once, of these types or by an 'explosion' (13524). */
  single?: { n: Val; types?: string };
  /** Inches of its light. It can be put out: fact `out`. */
  light?: Val;
  /** The terrain that it is while it stands. */
  terrain?: { type?: 0 | 1 | 2 | 3; tags?: TagName[]; h?: number; /** Tiers of Powers, '1 2', for whose LOS and areas it is Blocking Terrain (4726). */ powerWall?: string };
  /** Combatants may stand on it. */
  pass?: boolean;
  /** Words for its Checks (`about`). */
  tags?: string[];
  /** Facts that o('name') reads: { locked: 1 }. */
  x?: Record<string, Val>;
}
/**
 * Everything that happens to an object of the battlefield. `of` says which: 'obj' (default: the one at hand), 'obj:<key>', 'kind:<kind>' for all of a kind,
 * 'nearest:<kind or key>', 'carried' for what `to` carries, 't0' for a chosen one, or '$name'. `place` makes a new one, and `set` changes what it writes.
 * `use` is an Interact with it from afar: no distance, no AP. `take` puts it into the hands of `to`, and `drop` on the ground beside whoever has it.
 */
export type ObjectOp = ObjMake & {
  op: 'object'; how: 'place' | 'set' | 'remove' | 'take' | 'drop' | 'move' | 'reveal' | 'use' | 'mend' | 'break';
  of?: string;
  kind?: string; name?: string; key?: string;
  /** Where: a Place, and 'area' for the squares of a chosen area as one object. `each`: one object for every square of it. */
  at?: string; each?: boolean;
  /** `place`: it is the item that is being used, which leaves the bag and comes back when it is picked up. */
  item?: boolean;
  to?: Who;
  /** `mend`: HP regained. */
  n?: Val | Dice;
  until?: Until;
  /** The name under which the program finds it afterwards. */
  as?: string;
  if?: Expr;
};

/**
 * Who an op applies to (who.ts reads the words): a role ('self', 'tgt', 'by', 'own', 'it', 'tgt.maker', 'self.primary'), a choice ('t0' to 't9', 't0.first',
 * 't0.rest', 'area'), the Source's 'targets' or 'affected', a saved name ('$name'), 'passed' for a movement, a query ('enemies(self, 3)',
 * 'allies(tgt, adj, it.orc)', 'heroes()'), 'nearest(<query>)', or several of these with + between them, each combatant once.
 */
export type Who = string;
/**
 * Where something is or goes: a Who (their own squares), 'sq:<Who>' (where they stand now, without going along), 'point', 't0' or '$name' for a square,
 * 'centre', 'edge:nearest', 'edge:random', 'terrain:<tag or label>' (the nearest), 'obj', 'obj:<key>', 'mark:<name>', or 'v:<name>' for a place that
 * the rule kept: `grant { v: { home: "at(obj)" } }`.
 */
export type Place = string;

export type Until =
  | 'roundEnd' | 'nextRoundEnd' | 'nextRoundStart' | 'actEnd' | 'nextActEnd' | 'nextActStart'
  | 'ownActEnd' | 'ownNextActEnd' | 'ownNextActStart' | 'adventure' | 'source' | 'zone'
  /** The end of the activation in progress, whoever's it is, or of the round when there is none. */
  | 'curActEnd'
  /** Beyond the adventure, until something removes it: the result lists it for each Hero (op `grant` only). */
  | 'lasting'
  /** The end of a later round: 'roundEnd+2' is the second round after this one. */
  | `roundEnd+${number}`;
