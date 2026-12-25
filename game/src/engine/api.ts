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
}

/** Legal answers to one Need. */
export interface Targets {
  units: { u: Uid; no?: string; cover?: boolean }[];
  /** Legal squares, or legal origins for an area. */
  squares: Sq[];
  objects: number[];
  picks: { id: string; label: string; no?: string }[];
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
}
/** A Move or Shift, and the button of the attack that follows it. `ap` is the cost of both. */
export interface Approach { mode: MoveMap['mode']; path: PathInfo; button: string; label: string; ap: number }

/** Everything a battle needs beyond its options. Built by src/setup, or by a campaign. */
export interface BattleSetup {
  parties: {
    side: 0 | 1; name: string; heroes: HeroRecord[]; hirelings?: HirelingRecord[]; leader?: number;
    /** Ids of the Legendary Artifacts that the party controls and does not bring: in Storage, or with a Hero who stays behind (3475). What the Heroes and Hirelings above carry is known without it. */
    owned?: string[];
  }[];
  /** Fixed map for tests. Otherwise the generator makes one. */
  map?: import('./types.ts').MapData;
  carried?: Record<string, import('./types.ts').Json>;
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
