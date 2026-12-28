// What a scenario, a Secondary Objective, or a Weather result says about itself. Data plus a few small functions of the state.
import type { G } from '../engine/core.ts';
import type { CustomFile } from '../engine/content.ts';
import type { Choice, Json, Mode, Obj, ObjMake, RuleSpec, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import type { J } from './judge.ts';
import type { Setup } from './setup.ts';

/** A file `src/scenarios/<name>.scn.ts`: definitions, the rules they use, and handlers that the vocabulary cannot say. */
export interface ScenarioFile extends CustomFile {
  batch: string;
  /** Manuscript lines. */
  source: string;
  scenarios?: ScenarioDef[];
  secondaries?: SecondaryDef[];
  weathers?: WeatherDef[];
  /** Compiled like a batch of effects. Keys are ledger ids, or `fx.<batch>.<name>` for helpers. */
  specs?: Record<string, RuleSpec>;
  numbers?: Record<string, string>;
}

/** Something on the board that is not a combatant. */
export interface ObjDef {
  /** The mark on the map where it stands, or a square. */
  at: string | Sq;
  /** Its name in the state. Default: the mark. */
  key?: string;
  /** 'chest', 'objective', 'marker', 'token', ... The picture follows from it. */
  kind: string;
  name: string;
  /** Ways to use it, as paths of acts: `<rule>#act.<id>`. */
  acts?: string[];
  /** It can be picked up, carried, given, and placed as 11027 says. A path replaces the default way to pick it up. */
  carry?: boolean | string;
  /** Coin Value when extracted, as an expression, such as `5 * coin`. `coin` is 2 + 4 x APL. */
  cv?: string;
  /** Counts as a Primary Objective marker: for the Collapse clock, and for distances. */
  primary?: boolean;
  /** Treasure rolls that it yields when opened (7.6.1). Gives it the default act unless `acts` is set. */
  rolls?: { n?: number; mode?: 'adv' | 'dis'; /** Only if the text says that its rewards are banked immediately (14685). */ banked?: boolean };
  /** Hidden face. Nobody knows it unless `known` says so. */
  secret?: Json;
  known?: Side[];
  /** What it is, for Checks that are made about it: words of about() in docs/EFFECTS.md, such as 'mechanical', 'lock', or 'inscription'. */
  tags?: string[];
  /** Blocks nothing by itself. Extra facts for rules: `exit: 1` makes it a way out, for one party alone with `side`, and `pass: true` lets combatants stand on it. */
  x?: Record<string, Json>;
  /** Paths of its rule and of the rule of whoever carries it (in `specs`). The other words are those of the op `object`. */
  rule?: string; bear?: string;
  hp?: ObjMake['hp']; av?: ObjMake['av']; broken?: boolean; single?: ObjMake['single']; light?: ObjMake['light']; terrain?: ObjMake['terrain'];
}

/** A Monster Group that belongs to the scenario. */
export interface GroupDef {
  name: string;
  /** Each Monster: its profile, and the mark where it starts. */
  units: { m: string; at: string | Sq; name?: string; key?: string; /** It is a Primary Objective: distances to 'primary' are measured to it too. */ primary?: boolean; /** Its exact place is a party's choice: `by`. The terms are in `ScenarioDef.posts`, under its `key`. */ place?: true; /** Set once that party has chosen (13645). */ exact?: true }[];
  /** Who places those with `place`. Default: the loser of the Setup Roll-off. */
  by?: 'winner' | 'loser';
  awake?: boolean;
  /** Mark of the Guard Point. Default: 9.3. */
  guard?: string;
  hostileToAll?: boolean;
  /** Facts for the scenario's rules. */
  x?: Record<string, Json>;
}
/** Where a Random Monster Group goes: one for each printed instruction (10.6.5). */
export interface RandomDef {
  /** Mark of its start. Default: g1, g2, ... */
  at?: string;
  awake?: boolean;
  /** A fixed Group in place of a roll. */
  fixed?: (s: State) => { mon: string; n: number }[];
  /** Not on the board at first: arrives at the start of this round, at the middle of an edge chosen at random, or where `edge` says. */
  round?: number;
  edge?: (g: G) => Sq;
  /** Not on the board until a rule calls `arriveGroup`. */
  wait?: boolean;
  /** Parties alternate placing it, at least so far from these (`placing.ts`). Every Monster of the Group keeps these terms, not only the first. */
  place?: SpotSpec;
  /** The same terms for a place that the text names and nobody chooses, such as "in icy streets" (13513). Every Monster of the Group keeps them. */
  spot?: SpotSpec;
  /** The instruction is one for each Final Random Monster Group (13448), so `place`, `spot`, and `first` hold for those that repeat it too (10.6.5). */
  each?: true;
  /** Who places the first of these Groups, if the text or a ruling says it (R-263). Write it on every one that has `place`. */
  first?: 'winner' | 'loser';
  guard?: string;
  x?: Record<string, Json>;
}

/** Where a marker may be placed. Distances in inches, in Grid Mode. */
export interface SpotSpec {
  /** [what, inches]: 'edge', 'primary', 'zone' (any deployment zone), 'centre', 'monsters', 'markers', 'objects', a mark, or a tag of the terrain. */
  min?: [string, number][];
  max?: [string, number][];
  /** Only squares of this kind of ground: a type, a tag, or what the map calls it. Several words are any of them: 'tree ruin'. */
  on?: 'open' | 'cover' | 'difficult' | 'water' | 'deep' | 'shallow' | 'high' | 'low' | 'tree' | string;
  /** Not on squares of these kinds: 'building doorway'. */
  off?: string;
  /** For a Group: on the same piece of terrain of this kind as the mark where it starts, such as one building among several (13514). */
  same?: string;
  /** Beside terrain of this kind or tag. */
  by?: string;
  /** Footprint in squares. Default 1. */
  size?: number;
  /** The squares that it will cover once everything is chosen, if they are not its footprint: other markers keep off them (`held`), and they keep off other markers. */
  covers?: (s: State, q: Sq) => Sq[] | null;
  /** For ground that must find its room: every square where it may be laid, with all the squares that it covers from there. No other square is offered. */
  lays?: (s: State) => Map<Sq, Sq[]>;
  /** Those of its squares (`l`) that nobody can cross. They cut nothing off from the rest of the battlefield while there is any other place. */
  solid?: (s: State, q: Sq, l: Sq[]) => Sq[];
  /** Squares that nothing else may take, though it does not cover them: a way in. */
  free?: (s: State, l: Sq[]) => Sq[];
  /** What it covers may reach into a deployment zone, as a trail does that leads off the board. */
  leads?: true;
  /** It designates something that lies on the board already (11181): the squares of whatever may be chosen, whoever or whatever stands there. The choice is `named(s, key)`. */
  of?: (s: State) => Sq[];
  test?: (s: State, q: Sq) => boolean;
}

export interface JudgeDef {
  /** Competitive play: what ends the adventure now, in the book's words, or null. */
  ends?: (j: J) => string | null;
  /** Solo and cooperative play: is the printed objective met, apart from getting Heroes out? */
  done: (j: J) => boolean;
  /** Why the objective cannot be completed any more, or null. Heroes who are gone are counted already. */
  lost?: (j: J) => string | null;
  /** How many Heroes must be extracted in solo and cooperative play: 1, or at least half (10.6.10). */
  out: 'one' | 'half';
  /** Pays what is only known at the end, with `j.pay`. Runs once, before Coin Values are compared. */
  pay?: (j: J) => void;
  /** What the winner gains by winning (-1: a draw), once the winner is known, and so without a part in the comparison. In solo and cooperative play it is called with 0 on a victory. */
  prize?: (j: J, winner: Side | -1) => void;
  /** The party that the Victory Conditions name, or null when Coin Value decides. */
  winner?: (j: J) => Side | null;
  /** Has this party done what its printed objective (or its role) asks? Only for the mark in the report. Default: it won by the Victory Conditions and not by Coin Value, or the scenario is about Coin Value alone. */
  met?: (j: J, side: Side) => boolean;
  /** The Coin Value that is compared, if it is narrower than everything (18033). */
  total?: (j: J, side: Side) => number;
  /** Printed Tiebreaker: the higher number wins, and equal numbers are a draw. */
  tie: (j: J, side: Side) => number;
  /** Lines for the progress panel. */
  progress?: (j: J) => { label: string; n: number; of?: number; side?: Side }[];
}

/** What the rival AI should want, given afresh for every state. Weights are in coins. */
export interface Goal {
  /** 'use' an object, or with `u` and `act` a combatant, 'hold' a place, 'kill' a Monster, 'spare' one: any damage to it by this party costs `worth`. 'carry' an object out, 'guard' something, 'exit'. */
  k: 'use' | 'hold' | 'kill' | 'spare' | 'carry' | 'guard' | 'exit' | 'deny';
  obj?: number; u?: Uid; sq?: Sq;
  /** With `u`: the path of what a Hero beside that combatant does, `<rule>#act.<id>`. */
  act?: string;
  worth: number;
  /** For whom only. */
  who?: Uid;
  /** Nothing is done from beside it: a Hero has to step onto one of these squares. */
  enter?: Sq[];
  /** It is done from beside these squares, and not from beside the object. */
  by?: Sq[];
}

/** One instruction to place terrain: pieces of the map by their ids, whose size and usual place come from there. */
export interface TerrainDef {
  ids: string[];
  /** 'turns': the sides alternate, starting with the loser of the Setup Roll-off, and go on alternating over the entries that follow. */
  who: 'winner' | 'turns';
  /** In the question: "Place a piece of cover." */
  what: string;
  /** The party chooses among these kinds of terrain (KINDS in src/setup/terrain.ts). Default: the kind on the map. */
  kinds?: string[];
  /** Inches from the centre, at most. */
  centre?: number;
  /** One in each quarter of the battlefield. */
  quarters?: true;
  /** A road or a river from edge to edge: the party chooses only which way it runs. */
  across?: true;
  /** What the scenario itself does not require (11107): it keeps to the ground that it was drawn for, off every marker, and solid terrain stays out of the deployment zones, and Blocking Terrain more than 2" from other Blocking Terrain. */
  rest?: true;
}

export interface ScenarioDef {
  id: string;
  /** Last round. */
  rounds: number;
  /** Rules that hold during the whole adventure (ids in `specs`). */
  rules?: string[];
  roles?: { how: 'secret' | 'd2'; names: [string, string]; pve: string };
  /** `zones` on the map, the first for the winner's choice. 'roles': the role decides. 'same': both parties use one. */
  deploy: {
    zones: string[]; by?: 'choice' | 'roles' | 'same';
    /** What the zone is called in the question: 'corner', 'short edge', 'long edge'. */
    word: string;
    /** The winner chooses among every edge that the board can be turned to, before any terrain stands (17641). Their zone is then the one at that edge, and the other zone lies opposite. */
    edges?: boolean;
    /** Inches that must lie between opposing Heroes. */
    gap?: number;
    /** Squares for the k-th Hero that a party places, when only some of the zone will do. */
    slot?: (s: State, side: Side, k: number) => Sq[] | null;
  };
  /** Squares from which this combatant may leave by the scenario's own route, or null when it gives none. */
  exits?: (s: State, u: Unit) => Sq[] | null;
  /** Treasure must be carried off the battlefield in competitive play too. */
  carryLoot?: boolean;
  /** What the scenario leaves to one party before anything stands. The answer is in `s.scen[key]`, `a.choice(key)`, and `scen('key')`. */
  choices?: { key: string; title: string; who?: 'winner' | 'loser'; options: (a: Setup) => Choice[] }[];
  /** Where a party may put the Monsters with `place`, by key. They stand here and not in the Group, because a kept battle holds no functions. */
  posts?: Record<string, SpotSpec>;
  /** The squares that its own objects cover once they are laid out (`prepare`, `ready`), where that is more than those objects say before: no marker of a Secondary Objective may obstruct them (11181). */
  lays?: (s: State) => Sq[];
  /** Who places what: marks that the parties alternate placing, and where they may go. */
  placing?: { marks: string[]; first: 'winner' | 'loser'; what: string; /** Default: whatever the printed distances of the map allow. */ spot?: SpotSpec }[];
  /** Terrain that the parties place themselves, in the printed order, when they play with the variant 'by-hand' (17639). Otherwise the map from the seed stands, which keeps the same limits. */
  terrain?: TerrainDef[];
  /** The map is drawn again once a party has chosen something about it, so that nobody can lay terrain before. */
  redrawn?: true;
  objects?: (a: Setup) => ObjDef[];
  groups?: (a: Setup) => GroupDef[];
  /** What a Monster of the bestiary is called here, by its id, where it shares its name with one that the objective speaks of. */
  names?: Record<string, string>;
  /** Groups kept free for a later deployment that happens once (10.6.4). */
  reserve?: number;
  random?: RandomDef[];
  /** A different number of Random Monster Groups. */
  finalGroups?: number;
  minionSwarm?: boolean;
  /** Can a party carry or lead out more than the primary objective asks for (15525)? Say so only where `spoils` in spoils.ts cannot see it: something that a handler written in code brings. */
  spoils?: boolean;
  clock?: 'clock.collapse' | 'clock.swarm' | 'clock.ritual' | 'clock.pursuit';
  /** Anything else: once every marker stands and before the Monsters are placed, and after the parties have deployed. */
  prepare?: (a: Setup) => void;
  ready?: (a: Setup) => void;
  judge: JudgeDef;
  goals?: (j: J, side: Side) => Goal[];
}

export interface SecondaryDef {
  id: string;
  /** Rules while it is in play. */
  rules?: string[];
  /** Its markers, in the order they are placed. With `n` (a number, or dice such as '1d3') there are several, called key1, key2, and so on. */
  place?: { key: string; n?: string | number; what: string; spot: SpotSpec; obj?: Omit<ObjDef, 'at' | 'key'>; group?: Omit<GroupDef, 'units'> & { units: { m: string; n: string | number }[]; /** Worth no CV. */ noCv?: boolean } }[];
  /** Groups that it may bring later, once each: they keep room under the limit of six (10.6.4). */
  reserve?: number;
  /** Runs after its markers stand. `lies`: the squares that each was to cover when it was chosen. */
  prepare?: (a: Setup, sq: Record<string, Sq>, lies?: Record<string, Sq[]>) => void;
  /** Once every Monster has its place. */
  settled?: (s: State) => void;
  /** As in ScenarioDef: a handler written in code brings something that a party can carry or lead out. */
  spoils?: boolean;
  /**
   * Its Reward is known only when the adventure is over (11242): asked once somebody has won, before the grade, whether it is completed. Say here what the
   * `battleEnd` that pays it asks. It only looks: `j.s`, and who won.
   */
  late?: (j: J, winner: Side) => boolean;
  /** It prints no Reward: a pure hazard, which counts as completed (14841). */
  hazard?: boolean;
  goals?: (j: J, side: Side) => Goal[];
}

export interface WeatherDef {
  id: string;
  rules?: string[];
  /** Markers that the parties alternate placing, loser first. */
  place?: { key: string; n: string | number; what: string; spot: SpotSpec; obj?: Omit<ObjDef, 'at' | 'key'> }[];
  prepare?: (a: Setup, sq: Sq[]) => void;
}

/** One reward or one carried thing in a party's account. */
export interface Coin {
  n: number;
  why: string;
  banked: boolean;
  /** 'cv' Monster Coin Value, 'loot' extracted or counted treasure, 'objective' an extracted objective, 'primary' and 'secondary' rewards, 'other'. */
  kind?: 'cv' | 'loot' | 'objective' | 'primary' | 'secondary' | 'other';
  ent?: string;
  /** The Monster that it was paid for. */
  u?: number;
  /** Things that came with it, counted at list price. */
  items?: { e: string; q: number; qual?: string[]; plus?: number }[];
  /** List price of those things. */
  worth?: number;
  /** Who found it, and would lose it with a fall into the Chasm (13052). */
  by?: Uid;
}
export type { Mode, Obj };
