// What the engine offers to everything outside it. Types only: src/engine/index.ts implements it.
// The interface, the bots, the rival, and the tests use this and nothing deeper.
import type { ActionDecl, Ask, Decision, Ev, GameOptions, Half, PathStep, Sel, Side, Sq, State, StepResult, Uid } from './types.ts';

export type ActionGroup = 'move' | 'fight' | 'power' | 'item' | 'other';

/** One button on the action bar. Listed even when it is not available, with the reason in `no`. */
export interface ActionButton {
  /** Stable id: 'move', 'shift', 'attack:0', 'attack:0+1', 'nat:<id>', 'power:<id>', 'item:3', 'ability:<rule>', 'stand', ... */
  id: string;
  group: ActionGroup;
  label: string;
  /** Entry for the Codex and the card. */
  ent?: string;
  cost: { ap: number; nrg?: number; hp?: number };
  no?: string;
  /** Choices still to make before it can be declared, in order. Empty: declare at once. */
  need: Need[];
  /** Options such as Empower, two hands, or Sweep. */
  opts?: { id: string; label: string; cost?: { ap?: number; nrg?: number }; no?: string }[];
}

export interface Need {
  k: 'path' | 'unit' | 'square' | 'area' | 'dir' | 'object' | 'item' | 'pick';
  /** Which Sel it fills in: `u`, `sq`, `at`, `dir`, or `o` of sel[i]. A pick goes into the options instead. */
  i: number;
  label: string;
  min: number;
  max: number;
  /** How many needs there are in all, when a target has to be named more than once: this is number `i` of them, counted from 0. */
  of?: number;
}

/** Legal answers to one Need. */
export interface Targets {
  units: { u: Uid; no?: string; cover?: boolean }[];
  /** Legal squares, or legal origins for an area. */
  squares: Sq[];
  objects: number[];
  picks: { id: string; label: string; no?: string }[];
  /** It is harmful: whoever is chosen suffers from it, on whatever side they are. */
  harms?: true;
  min: number;
  max: number;
  /** The choice that these answers belong to: the first that `sel` and `opts` leave open. Absent when nothing is open. */
  need?: Need;
}

export interface MoveMap {
  mode: 'walk' | 'shift' | 'fly' | 'swim';
  /** Cheapest cost in half inches for each anchor square, or -1. */
  cost: Int16Array;
  /** The most that this Move or Shift can spend. */
  max: Half;
}

export interface PathInfo {
  path: PathStep[];
  cost: Half;
  /** Enemies whose Reflex Attack it could provoke. */
  provokes: Uid[];
  /** Monster Groups that it would wake. */
  wakes: number[];
  /** Checks and Dangerous Terrain on the way, in words. */
  risks: string[];
  staysHidden?: boolean;
}

export interface Preview {
  /** Squares covered by an area, and combatants affected. */
  cells: Sq[];
  hits: Uid[];
  /** For each affected combatant: exact odds without Reactions. */
  odds: { u: Uid; avg: number; lo: number; hi: number; ko: number; none: number; crit?: number; cover?: boolean }[];
  /** Chosen targets, without those that are only in the area. */
  tg?: Uid[];
  /** For a Move or Shift. */
  path?: PathInfo;
  /** Chance that a Casting Check or other Check passes, from 0 to 1. */
  check?: number;
  /** Of a Sorcery, which takes effect whatever its Check shows: the HP that its Blood Price costs, the chance to pay it, of a backlash, and of a Critical Cast. */
  blood?: { n: number; p: number; back: number; crit: number };
  /** Who has to pass a Check against it: which, the chance to fail it, and whether they are Immune to what a failure brings. A Monster fails without a roll. */
  tests?: { u: Uid; ab: string; fail: number; immune?: true }[];
  /** Who would regain HP, or gain Temporary HP: how much on average and usually, without what goes to waste. `room`: the HP that they lack now. `no`: why it cannot be. */
  gains?: { u: Uid; k: 'hp' | 'thp'; avg: number; lo: number; hi: number; room: number; no?: string }[];
  /** Conditions that it ends, and those of them that each target has now. */
  lifts?: { u: Uid; c: import('./types.ts').CondName[]; had: import('./types.ts').CondName[]; /** Only one of them. */ one?: true }[];
  /** All that it does is to restore, to give Temporary HP, or to end conditions, and nobody would have anything of it. */
  waste?: true;
  /** What rules besides ability, weapon, and enchantment add to the damage of this attack: 'Ambush Archer', '+2'. */
  adds?: { why: string; n: string }[];
  /** Plain warnings: friendly fire, provokes, loses Hidden, cannot pay for a Reaction. */
  notes: string[];
  /** Reactions that each side could still declare. */
  reactions: { u: Uid; name: string; ap: number }[];
}

export interface EngineApi {
  newGame(opts: GameOptions, setup: BattleSetup): StepResult;
  step(s: State, d: Decision): StepResult;
  viewFor(s: State, side: Side): State;
  filterEvents(evs: Ev[], side: Side): Ev[];
  sampleState(view: State, aiSeed: number): State;
  /** Every combatant decision goes through these. */
  actions(s: State, u: Uid): ActionButton[];
  /** What a button still asks for with these options: an Empower option may aim differently. */
  needs(s: State, u: Uid, button: string, opts?: string[]): Need[];
  targets(s: State, u: Uid, button: string, sel: Sel[], opts?: string[]): Targets;
  moves(s: State, u: Uid, mode: MoveMap['mode']): MoveMap;
  path(s: State, u: Uid, mode: MoveMap['mode'], to: Sq, via?: Sq[]): PathInfo | null;
  declare(s: State, u: Uid, button: string, sel: Sel[], opts?: string[]): ActionDecl;
  /** null when legal, otherwise the reason. */
  check(s: State, d: Decision): string | null;
  preview(s: State, u: Uid, act: ActionDecl): Preview;
  /** A safe default answer: the first legal option, or ending the activation. */
  fallback(s: State, ask: Ask): Decision;
}

/** Questions that the interface asks before a player commits (src/engine/advice.ts). Ask them of a view, so that no number tells a secret. */
export interface AdviceApi {
  /** Legal answers to a question whose domain is 'sel': to the first of its choices that `sel` leaves open. `part`: what is chosen of it so far. */
  selects(s: State, ask: Ask, sel?: Sel[], part?: Sel): Targets;
  /** The squares that the area on the table covers when it is placed there. */
  area(s: State, u: Uid, button: string, sel: Sel[], opts?: string[]): Sq[];
  /** The cheapest legal Move and attack against someone out of reach, or null. The attack is judged from where the Move ends. */
  approach(s: State, u: Uid, target: Uid): Approach | null;
  /** What a Reaction prompt is about, and what each of its options leaves of it. Null when the state does not say. */
  react(s: State, ask: Ask): ReactOdds | null;
  /** Is a Luck Point worth it here? */
  luck(s: State, ask: Ask): LuckOdds | null;
}
/** A Move or Shift, and the button of the attack that follows it. `ap` is the cost of both. */
export interface Approach { mode: MoveMap['mode']; path: PathInfo; button: string; label: string; ap: number }
/** Chances run from 0 to 1. `ko`: to reach 0 HP. `lo` to `hi` is the 10th to the 90th percentile. */
export interface ReactOdds {
  /** The Power that it is about shows a natural 20: a Critical Cast (8.2). 'dice': it rolls one more base damage die, which the chances count already. */
  crit?: 'dice' | 'other';
  /** Whom it is about: of those under attack, the one in the greatest danger. -1 when nobody of this side is. */
  u: Uid;
  /** Without a Reaction. */
  ko: number; avg: number; lo: number; hi: number;
  /** AP that the combatant who is asked can still spend, and how many enemies can still attack them this round. */
  ap: number; enemies: number;
  /** The one who attacks now is not among them, and could do so again. */
  again?: boolean;
  /** The same for everyone who may react to this. */
  folk?: { u: Uid; ap: number; enemies: number; again: boolean; waits: boolean }[];
  /** They have not activated yet, and could not any more at 0 AP (3.3.2). */
  waits: boolean;
  /** More is at stake than damage, or something else altogether: `ko` and `avg` alone cannot tell whether a Reaction is worth it. */
  vague?: boolean;
  options: ReactChance[];
}
export interface ReactChance {
  id: string;
  /** The chance that it works, when that is left to dice. */
  works?: number;
  /** What is left after it for the one whom it protects. */
  ko: number; avg: number;
  ap: number;
  note?: string;
  /** Whom it protects, if that is not `u` of the prompt, and what they face without it. */
  for?: Uid; was?: { ko: number; avg: number };
  /** It costs the last AP of somebody who has not activated yet. */
  last?: boolean;
  /** Of a Reflex Attack: how its damage dice are rolled, once everything is counted. */
  mode?: -1 | 0 | 1;
  /** It would take away what an ally gives. */
  gift?: true;
}
/** `better`: the chance that a new roll is better for the side that is asked. */
export interface LuckOdds { better: number; matters: boolean; stake?: string }

/** Everything a battle needs beyond its options. Built by src/setup, or by a campaign. */
export interface BattleSetup {
  parties: {
    side: 0 | 1; name: string; heroes: HeroRecord[]; hirelings?: HirelingRecord[]; leader?: number;
    /** Ids of the Legendary Artifacts that the party controls and does not bring: in Storage, or with a Hero who stays behind (3475). What the Heroes and Hirelings above carry is known without it. */
    owned?: string[];
    /** What earlier adventures and the road left behind, applied in this order after HP, NRG, and Luck are full (15299). */
    start?: Start[];
  }[];
  /** Fixed map for tests. Otherwise the generator makes one. */
  map?: import('./types.ts').MapData;
  /** Facts of the campaign that the setup sequence and scenarios read as `s.scen.carried` (docs/CAMPAIGN.md). */
  carried?: Record<string, import('./types.ts').Json>;
}
/** One thing that a Hero (`u`: index in `heroes`) or a party begins an adventure with. */
export type Start =
  /** Lost already, never below 1 HP. */
  | { k: 'hp'; u: number; n: number }
  /** Luck above or below full: 1 above the maximum at most. */
  | { k: 'luck'; u: number; n: number }
  /** A condition from the start, applied after deployment: until the end of their first activation, or with `own` for as long as the condition says. Frightened comes from the nearest enemy. */
  | { k: 'cond'; u: number; c: import('./types.ts').CondName; d?: number; until?: 'act' | 'own'; ent?: string }
  /** A RuleSpec for the whole adventure, for one Hero, or for every Hero of the party. */
  | { k: 'rule'; u?: number; r: string; v?: Record<string, number> }
  /** A RuleSpec of the battle itself. `s.parties[side].x[r]` counts how often the party brought it. */
  | { k: 'global'; r: string }
  /** Modifier of the next Injuries Roll (11748). */
  | { k: 'injury'; u: number; n: number };
/** What a scenario leaves to the campaign besides Coins and items (chapter 10). A scenario calls `lasting` in setup.ts, and the campaign reads the list when the battle is over. */
export interface Lasting {
  side: 0 | 1;
  /** The Hero whom it belongs to. Without one, `who` says it: every Hero of the party, or one whom the party chooses. Without either, it is the party's. */
  u?: Uid;
  who?: 'each' | 'choose';
  ent: string; name: string;
  /** Kept or lost with the rewards of this kind (14848 to 14853), as in `credit`. 'mark' stays whatever the result. */
  kind?: 'primary' | 'secondary' | 'objective' | 'loot' | 'other' | 'mark';
  /** In the next adventure only: Luck, a RuleSpec for the Hero (or for every Hero of the party), or one of the battle itself. */
  next?: { k: 'luck'; n: number } | { k: 'rule'; r: string; v?: Record<string, number> } | { k: 'global'; r: string };
  /** A RuleSpec that goes into every adventure until something with the limit 'adventure' or 'party' in it has been used. */
  boon?: string;
  /** Sold in Town for n Coins, and two of them together for `pair` on top of that (11792). `luck`: whoever carries it into an adventure has that much more (14007). */
  /** `r`: a RuleSpec that whoever carries it has in every adventure, until something with the limit 'adventure' in it has been used, and then the thing is gone (11317). */
  goods?: { n: number; pair?: number; luck?: number; r?: string };
}

/** A Hero as plain data: what a roster stores and the builder makes. */
export interface HeroRecord {
  id: string;
  name: string;
  anc: string;
  bg: string;
  cls: string;
  lvl: number;
  /** STR, DEX, INT, SPI after creation and Level gains, before items and conditions. */
  ab: [number, number, number, number];
  hpMax: number;
  hp?: number;
  luckMax: number;
  nrgMax: number;
  wounds: number;
  injuries: number[];
  talents: string[];
  powers: string[];
  items: import('./types.ts').ItemInst[];
  /** Choices made at creation: ancestry options, chosen forms, and so on. */
  picks?: Record<string, string>;
  /** Permanent bonuses and marks from play: rules that the Hero brings into every battle, such as those that `Outcome.detail.lasting` named (10405). */
  marks?: string[];
  portrait?: string;
  /** Appendix profiles only: printed exceptions. */
  fixed?: { ad?: string; spd?: number };
}
export interface HirelingRecord { id: string; entry: string; name: string; hp?: number; items?: import('./types.ts').ItemInst[] }
