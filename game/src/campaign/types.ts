// The campaign as plain data, and the words in which its outcomes are written. docs/CAMPAIGN.md explains both.
import type { HeroRecord, HirelingRecord, Start } from '../engine/api.ts';
import type { Ability, Climate, ItemInst, Json, Rng, Side } from '../engine/types.ts';
import type { Draft, Format } from '../setup/create.ts';
import type { Style } from '../setup/party.ts';

/** Raise it with a step in save.ts whenever the shape below changes. */
export const VERSION = 1;
export type PhaseId = 'setup' | 'expedition' | 'skirmish' | 'aftermath' | 'town' | 'over';

/** An item with what the campaign knows about it. The engine copies the marks along with the item. */
export type Gear = ItemInst & {
  /** It cannot be sold: bought with a peddler's discount or a Vault Reserve, or scribed. */
  noSale?: 1;
  /** Base value for a sale, where it is not the listed price (15515). */
  worth?: number;
  /** Personal issue of a recruit, until they complete an adventure (15237). */
  issue?: 1;
  /** Brought out of this adventure: it counts as carried until Journey Home is resolved (15299). */
  road?: 1;
  /** Recovered on the battlefield from this dead Hero (15171). */
  from?: string;
  /** What it was before something changed it for one adventure (the Armoury). report() puts it back. */
  was?: { qual?: string[]; plus?: number };
};

export interface Member {
  hero: HeroRecord;
  /** The adventure after which they joined: 0 for the first Heroes. */
  joined: number;
  /** Adventures completed in the Active Party. */
  done: number;
  /** What is left after an adventure, until the Town Phase. */
  now?: { hp: number; nrg: number; luck: number };
  /** Modifier of the next Injuries Roll (11748). */
  injuryMod?: number;
  /** Rules that stay until something in Town lifts them, such as Heard the Song (10405). */
  marks: { r: string; name: string; v?: Record<string, number> }[];
  /** Resurrected in this campaign already (15494). */
  raised?: 1;
}
export interface Fallen { m: Member; adv: number; why: string; scenario?: string; round?: number; sq?: number }

/** A thing from an adventure that is no item: worth coins in Town, or luck on the road. */
export interface Goods {
  id: string; ent: string; name: string;
  /** Coins for one of them. 0: it cannot be sold alone. */
  n: number;
  /** Coins for two of them together, on top of `n` for each. It uses up both (11792). */
  pair?: number;
  /** Luck Points for whoever carries it into an adventure (14007). */
  luck?: number;
  /** A rule for whoever carries it into an adventure. Once it has been used, the thing is gone (11317, D-771). */
  r?: string;
  hero?: string;
}
/** A reward for any one future adventure, there until it has been used. */
export interface Boon { ent: string; name: string; r: string; hero?: string }
export interface Veteran { id: string; name: string; cls: string; /** The Town Phase that made them. */ made: number; comp?: string }

export interface Party {
  side: Side; name: string;
  /** The Roster, in the order of joining. */
  heroes: Member[];
  /** Ids of the Active Party of this adventure, or of the last one. Everyone else is on the Bench. */
  active: string[];
  leader: string;
  /** Retained death records (15167), and those who were never brought back. */
  dead: Fallen[]; graves: Fallen[];
  retired: { hero: HeroRecord; adv: number; coins: number }[];
  vets: Veteran[];
  hirelings: HirelingRecord[];
  /** Hireling id to the id of the Hero who commands them in this adventure. */
  command: Record<string, string>;
  coins: number;
  storage: Gear[];
  goods: Goods[];
  /** Completed Stronghold Components, in the order of building. */
  comps: string[];
  /** For the next battle, in the order in which it is applied. */
  next: Next[];
  boons: Boon[];
  /** For the very next Town Phase only. */
  mods: TownMod[];
  town?: Town;
  /** For the rival: how it plays. */
  style?: Style;
  /** What the author of a Town action keeps between phases: a commission, a contract. */
  x: Record<string, Json>;
}
export interface Town { tap: number; /** Of the party that completed the adventure (3240). */ apl: number; /** Vault Reserve (15664). */ reserve: number; /** How often an action or a benefit was used. */ used: Record<string, number> }

/* --------------------------------------------------------------- the battle */

export interface Account { why: string; n: number; worth?: number; items?: Gear[]; kind?: string; ent?: string; kept: boolean; /** Banked during play: no Costly Victory cuts it. */ safe?: boolean }
export interface HeroEnd { id: string; at: string; hp: number; nrg: number; luck: number; wounds: number; injuries: number[]; items: Gear[]; injuryMod: number; /** Boons that were used. */ used: string[]; marks: { r: string; v?: Record<string, number> }[]; sq: number; /** The round in which this Hero died, if it is known. */ died?: number }
export interface SideEnd { coins: number; cut: number; lines: Account[]; heroes: HeroEnd[]; /** Hirelings slain. */ slain: string[]; lasting: LastingFor[] }
/** The finished battle as the campaign keeps it. */
export interface Result { grade: string; winner: Side | -1; why: string; round: number; sides: (SideEnd | null)[]; /** Anything else that later steps want to know: Accept Contract. */ facts: Record<string, Json> }
/** `Result.facts.carried`: a carried objective that a Hero took off the battlefield, with the Coins printed on it. `lost`: it did not come home (15376). */
export interface CarriedOut { side: number; name: string; key: string; n: number; ent: string; lost?: 1 }
/** `Lasting` of the engine, with the Hero by the id of the Roster. */
export type LastingFor = Omit<import('../engine/api.ts').Lasting, 'side' | 'u'> & { hero?: string };

export interface Adventure {
  n: number; seed: number;
  climate: Climate | '';
  scenario: string;
  /** Weather settled by the campaign. Otherwise the battle rolls it. */
  weather?: string;
  apl: number[]; size: number;
  /** The Triumph Finale (11.5.4): what finale.ts rolled for it. */
  finale?: Record<string, Json>;
  result?: Result;
  /** The Journey result of each party. */
  home?: string[];
}

/* ------------------------------------------------------------- the campaign */

/** One line of the ledger. */
export interface Entry {
  i: number; adv: number; ph: PhaseId; side: Side;
  k: 'coins' | 'lost' | 'item' | 'wound' | 'injury' | 'level' | 'join' | 'death' | 'grave' | 'raise' | 'retire' | 'hire' | 'slain' | 'comp' | 'mark' | 'next' | 'fate';
  /** Coins, Wounds, or pieces: with its sign. */
  n?: number;
  hero?: string; name?: string; e?: string;
  why: string;
  ent?: string;
  /** Line of the manuscript. */
  line?: number;
  /** The other party hears of it at the Grand Hall. */
  pub?: 1;
}
export interface Frame { op: string; v: Record<string, any> }
export interface Option { id: string; label: string; no?: string; note?: string; ent?: string }
export interface CampAsk {
  n: number;
  /** 'pick' from the options, 'draft' (create a Hero), or 'battle' (play it, then call `report`). */
  k: 'pick' | 'draft' | 'battle';
  /** Who decides. */
  side: Side;
  /** Name of the question: 'town.act', 'journey.pick'. */
  at: string;
  key: string;
  title: string;
  ent?: string;
  options: Option[];
  min?: number; max?: number;
  /** No more than one of these (a rare ancestry in matched play). */
  one?: { ids: string[]; no: string };
  /** 'back' is an answer: nothing has been paid yet. */
  back?: 1;
  /** Free orders that are possible now (town.ts, ORDERS). They leave the question open. */
  orders?: string[];
  draft?: Draft; format?: Format;
}
export type DraftMove = { set: string; ids: string[] } | { roll: 'anc' | 'bg' | 'cls' | 'pkg' | 'cls.talent' | 'scrolls'; die?: number } | { name: string; /** The picture that a Hero of the player's own brings along. */ portrait?: string } | { quick: { cls?: string; anc?: string; bg?: string; style?: Style; name?: string } } | { done: true };
export type Order = { order: string; [k: string]: Json | undefined };
export type Answer = string | string[] | { draft: DraftMove } | Order;

export interface Options { seed: number; mode: 'solo' | 'rival'; /** Heroes of each party at the start. */ size?: number; names?: [string, string?]; /** Printed variants for every battle. */ variants?: string[]; style?: Style }
export interface Campaign {
  v: number;
  mode: 'solo' | 'rival';
  size: number;
  variants: string[];
  seed: number; rng: Rng;
  /** Number of the adventure: 0 during setup. */
  n: number;
  phase: PhaseId;
  parties: Party[];
  adv: Adventure | null;
  /** The adventures that are over. */
  past: { n: number; scenario: string; climate: string; weather?: string; grade: string; winner: Side | -1; active: string[][]; journey: string[] }[];
  log: Entry[];
  next: number;
  stack: Frame[];
  ask: CampAsk | null;
  /** Who shares in Triumph: nobody after a defeat. */
  over: { winners: Side[]; why: string; ent: string } | null;
  /** Tests: every roll, in order. */
  script?: Roll[]; at?: number;
}
export type Roll = [d: number, r: number, why?: string];
export type CampEv = { t: 'phase'; id: PhaseId; n: number } | { t: 'roll'; d: number; r: number; why: string; ent?: string } | { t: 'rd'; why: string; of: string[]; i: number } | { t: 'check'; side: Side; hero: string; ab: Ability; ok: boolean; d: number[]; total: number; why: string; ent?: string } | { t: 'result'; side: Side; ent: string } | { t: 'log'; x: Entry };

/* ------------------------------------------------------------ the vocabulary */

/** Dice and numbers added up: '1d8 + half', '-2'. `apl`: of the party in this adventure, `half`: half of it, rounded up, `coin`: 2 + (4 x APL). */
export type Num = number | string;
/** Something for the next adventure of the party. */
export type NextIn =
  /** Lost already, never below 1 HP. */
  | { k: 'hp'; n: Num }
  /** Above the maximum by 1 at most, and never below 0. */
  | { k: 'luck'; n: Num }
  /** From the start. `act` (default): until the end of their first activation. `own`: as long as the condition itself says. */
  | { k: 'cond'; c: Extract<Start, { k: 'cond' }>['c']; d?: number; until?: 'act' | 'own' }
  /** A RuleSpec that works for the whole adventure, for the chosen Heroes, or with `all` for every Hero of the party. `v.luck`: a Luck Point that this rule keeps for one use. It counts for the 1 above the maximum. */
  | { k: 'rule'; r: string; all?: true; v?: Record<string, number> }
  /** A RuleSpec of the battle itself. It asks `s.parties[side].x[r]` whose it is. */
  | { k: 'global'; r: string }
  /** More Random Monster Groups. */
  | { k: 'groups'; n: number }
  /** `one`: the Weather roll counts as 1. `twice`: roll twice, and choose. `again`: one reroll. */
  | { k: 'weather'; how: 'one' | 'twice' | 'again' }
  /** One more Core Scenario of the Climate to choose from. */
  | { k: 'scenario' }
  /** An automatic win of the Setup Roll-off, for them or for the other party. */
  | { k: 'rolloff'; to: 'us' | 'them' }
  /**
   * For the setup sequence and the scenarios: see "Between campaign and battle" in docs/CAMPAIGN.md. `forward`: this Hero may deploy up to n inches outside the zone, in any direction (15312, D-1043).
   * `regroup`: the party may reroll the result of n Random Monster Groups (15319).
   */
  | { k: 'fact'; key: string; n?: number; v?: Json };
export interface Next { ent: string; from: From; hero?: string; /** It waits until this Hero takes part again. */ wait?: 1; x: NextIn }
export type From = 'lasting' | 'town' | 'perk' | 'journey' | 'event';

export type TownMod = { ent: string; /** How often it still works. Left out: always. */ uses?: number; hero?: string } & (
  /** The Town Phase grants this many TAP instead of 4. */
  | { k: 'tap'; n: number }
  /** This many TAP more. */
  | { k: 'more'; n: number }
  /** Coins off the cost of an action at one of these places, or of one of these actions. */
  | { k: 'off'; n: number; at: string[] }
  /** An action at one of these places, or one of these actions, costs 0 TAP. */
  | { k: 'free'; at: string[] }
  /** A sale at this percentage. */
  | { k: 'sale'; pct: number });
type TownIn = TownMod extends infer M ? (M extends TownMod ? Omit<M, 'ent' | 'hero'> & { /** For the chosen Hero only. */ that?: true } : never) : never;

/** One instruction. A list of them is the result of a Journey, an Expedition event, a contract, or a moment of a Component. */
export type Out =
  | { o: 'coins'; n: Num; why?: string }
  | { o: 'item'; e?: string; /** One roll on this treasure table instead: 'tier-1-scrolls'. */ table?: string; q?: number }
  /** Treasure rolls at the party's APL. */
  | { o: 'treasure'; n?: number; mode?: 'normal' | 'adv' | 'dis' }
  /** Chooses the Heroes whom everything after it is about, among the living of the Active Party. */
  | { o: 'who'; how: 'random' | 'choose' | 'all'; n?: number; /** Fewer are allowed. */ upTo?: true; why?: string }
  /** The chosen Hero makes a Check. */
  | { o: 'check'; ab: Ability; pass?: Out[]; fail?: Out[] }
  | { o: 'choice'; title: string; of: { label: string; /** Coins to pay. Not possible with less in the Treasury. */ cost?: number; do?: Out[] }[] }
  | { o: 'wound'; n?: number }
  /** This lingering injury (3 to 19), if they do not have it already. */
  | { o: 'injury'; n: number }
  | { o: 'next'; x: NextIn }
  | { o: 'town'; m: TownIn }
  /** Loses one random item, or pays to keep it. `none`: what happens if there is no such item. */
  | { o: 'lose'; what: 'consumable' | 'mundane'; from: 'carried' | 'storage'; pay?: number; none?: Out[] }
  /** One purchase at once, at this percentage of the listed price. */
  | { o: 'buy'; what: 'consumable' | 'potion'; tiers: number[]; pct: number; noSale?: true; /** It goes to a Hero of the Active Party who can use it, and otherwise to Storage. */ hero?: true }
  /** A handler of HOOKS (outcomes.ts), for the rest. */
  | { o: 'custom'; fn: string; v?: Json };
