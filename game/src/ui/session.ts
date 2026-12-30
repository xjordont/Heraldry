// What the battle screen needs from a game, and nothing more. src/game/battle.ts makes one over the engine and the rival.
// src/ui/fake.ts is another, with invented states, for '#demo' and the tests.
import type { ReadonlySignal } from '@preact/signals';
import type { ActionButton, EngineApi, MoveMap, PathInfo, Preview, Targets } from '../engine/api.ts';
import type { ActionDecl, Ask, Decision, Ev, Half, PathStep, Sel, Sq, State, Uid } from '../engine/types.ts';
import type { LuckOdds, ReactOdds } from './orders.ts';

/** What one decision led to: the events in order, and how things stand after them. */
export interface Batch { evs: Ev[]; view: State }

/** The engine's questions, bound to the newest view. All of them answer at once. */
export interface Query {
  actions(u: Uid): ActionButton[];
  /** Answers to the first choice that `sel` and `opts` leave open, as EngineApi.targets gives them. */
  targets(u: Uid, button: string, sel: Sel[], opts?: string[]): Targets;
  moves(u: Uid, mode: MoveMap['mode']): MoveMap;
  path(u: Uid, mode: MoveMap['mode'], to: Sq, via?: Sq[]): PathInfo | null;
  declare(u: Uid, button: string, sel: Sel[], opts?: string[]): ActionDecl;
  check(d: Decision): string | null;
  preview(u: Uid, act: ActionDecl): Preview;
  fallback(ask: Ask): Decision;
  /** What an area need covers when it is placed there. Without it, only the origin is shown until the preview. */
  area?(u: Uid, button: string, sel: Sel[], opts?: string[]): Sq[];
  /** The cheapest legal Move and attack against someone out of reach (brief, section 13). Without it, walkUpTo() is used. */
  approach?(u: Uid, target: Uid): Approach | null;
  /** What a Reaction or a Luck Point is worth. May take a moment. */
  react?(ask: Ask): ReactOdds | null | Promise<ReactOdds | null>;
  /** The same for a prompt whose numbers do not tell all, so that `react` has no answer: `vague`, with its notes. */
  whole?(ask: Ask): ReactOdds | null;
  luck?(ask: Ask): LuckOdds | null | Promise<LuckOdds | null>;
  /** The same two for a question whose `domain` is 'path', within the limits of the rule that asks: how far, and toward or away from whom. */
  askMoves?(ask: Ask): MoveMap;
  askPath?(ask: Ask, to: Sq, via?: Sq[]): PathInfo | null;
  /** The question that comes after a plain 'yes', when it can be asked at once in its place. */
  foresee?(ask: Ask): Ask | null;
  /** Whatever a plain 'yes' leads to at once, of the same combatant. */
  follows?(ask: Ask): Ask | null;
  /** Legal answers for a question whose `domain` is 'sel'. */
  selects?(ask: Ask, sel: Sel[]): Targets;
  /** What the map points out beside the choices (src/game/ground.ts): the way out, how far an attack reaches, both edges at the start, and the steps of a path that carry a risk. */
  exits?(u: Uid): { cells: Sq[]; label?: string }[];
  range?(u: Uid, button: string): { cells: Sq[]; label?: string } | null;
  zones?(): { yours?: Sq[]; rival?: Sq[] } | null;
  /** A sound answer to a question of the setup, or null: 'Choose for me'. */
  /** Rules that may keep this combatant from falling to 0 HP, by name: the odds count them in without a word. */
  keeps?(u: Uid): string[];
  suggest?(ask: Ask): Decision | null;
  /** The ground that a marker of the setup would take from this square, and the ground that those before it have taken. */
  ground?(ask: Ask, at: Sq): Sq[] | null;
  taken?(): Sq[];
  risky?(u: Uid, p: Pick<PathInfo, 'path' | 'provokes' | 'wakes'>): number[];
}
/** Binds the engine's queries to the newest view. */
export function bindQuery(api: Pick<EngineApi, 'actions' | 'targets' | 'moves' | 'path' | 'declare' | 'check' | 'preview' | 'fallback'>, now: () => State): Query {
  return {
    actions: (u) => api.actions(now(), u), targets: (u, b, sel, o) => api.targets(now(), u, b, sel, o), moves: (u, m) => api.moves(now(), u, m), path: (u, m, to, via) => api.path(now(), u, m, to, via),
    declare: (u, b, sel, o) => api.declare(now(), u, b, sel, o), check: (d) => api.check(now(), d), preview: (u, a) => api.preview(now(), u, a), fallback: (a) => api.fallback(now(), a),
  };
}
/**
 * The cheapest Move that ends next to someone, and the first melee attack to follow it. Whether that attack is legal from
 * there is for the engine to say when the Move is over, so this promises nothing about it.
 */
export function walkUpTo(q: Query, s: State, u: Uid, target: Uid): Approach | null {
  const me = s.units[u], t = s.units[target], all = q.actions(u), move = all.find((b) => b.id === 'move' && !b.no), hit = all.find((b) => /^(attack|nat)\b/.test(b.id) && b.need[0]?.k === 'unit' && !/:thrown$|\/(ranged|thrown)$/.test(b.id) && (!b.no || /reach|range/i.test(b.no)));
  if (!move || !hit || t.sq < 0) return null;
  const m = q.moves(u, 'walk'), w = s.map.w, a = me.sz < 2 ? 1 : me.sz, b = t.sz < 2 ? 1 : t.sz, tx = t.sq % w, ty = Math.floor(t.sq / w);
  let best = -1;
  for (let y = Math.max(0, ty - a); y <= Math.min(s.map.h - 1, ty + b); y++) for (let x = Math.max(0, tx - a); x <= Math.min(w - 1, tx + b); x++) { const c = m.cost[y * w + x]; if (c > 0 && (best < 0 || c < m.cost[best])) best = y * w + x; }
  const path = best < 0 ? null : q.path(u, 'walk', best);
  return path && { mode: 'walk', path, button: hit.id, label: hit.label, ap: move.cost.ap + hit.cost.ap };
}
export interface Approach { mode: MoveMap['mode']; path: PathInfo; button: string; label: string; ap: number; /** What the attack would do from there. */ odds?: Preview['odds'][number]; /** What makes it harder there, and who can still answer it. */ notes?: string[]; reactions?: Preview['reactions'] }

export interface Session {
  /** Names this game in the list of saves. */
  readonly id: string;
  readonly title: string;
  /** The newest state, as the player may know it. The screen shows the events first, and arrives here after them. */
  readonly view: ReadonlySignal<State>;
  /** The question for the player, or null while the rival decides or when the game is over. */
  readonly ask: ReadonlySignal<Ask | null>;
  /** A plain line while something else is deciding: 'The rival is thinking.' */
  readonly busy: ReadonlySignal<string | null>;
  readonly canUndo: ReadonlySignal<boolean>;
  /** The Luck button can reroll the last roll now. */
  readonly canLuck?: ReadonlySignal<boolean>;
  /** Batches not shown yet. The screen takes them from the front. */
  readonly queue: ReadonlySignal<readonly Batch[]>;
  /** What happened before this battle was opened again, for the log. */
  readonly history?: readonly Batch[];
  take(): Batch | undefined;
  /** Null when the decision was taken, otherwise the reason that it is not legal. */
  submit(d: Decision, /** The player's settings or the game gave the answer, so undo does not stop there. */ auto?: boolean): string | null;
  undo(): void;
  /** Spends Luck on the last roll after the fact, if a Hero of the player's could have spent it there and nothing has begun since. */
  again?(): { done: true } | { n: number } | { no: string };
  readonly q: Query;
  /** Objectives, limits, and clocks, worked out by the scenario's own code. */
  readonly brief: ReadonlySignal<Briefing>;
  /** What the player may give up, and what it would mean. */
  leave?: { withdraw?: { no?: string; text: string; /** Absent where leaving is walked, and the text says how. */ go?: () => void }; concede: { text: string; go: () => void } };
}
export interface Briefing {
  /** Scenario entry, for its text and picture. */
  ent?: string;
  name: string;
  /** What to do, in a few words for one line, where the place itself does not say it: 'Defeat the Great Forest Boar'. */
  aim?: string;
  rounds: number;
  goals: { name: string; text?: string; /** 0 to 1, or a count. */ now?: number; of?: number; done?: boolean; side?: 0 | 1; secondary?: boolean; /** Its card. */ ent?: string }[];
  clock?: { name: string; now: number; of: number; /** For one line, where a count alone would mislead: 'Pursuit 2'. */ short?: string; text?: string; ent?: string };
  weather?: { name: string; text?: string; ent?: string };
  coins?: [ours: number, theirs?: number];
  /** After the battle: what happened and why, one paragraph for each. */
  /** What wins, what loses, the round limit, and the way out, in the words of the book. */
  facts?: { head: string; text: string }[];
  report?: { grade: string; lines: string[]; coins: { n: number; why: string; /** A looted item at its list price, and not Coins. */ item?: true }[]; rival?: string; /** What the rivals took home, line by line, as `coins` has it for the player. */ theirs?: { n: number; why: string; item?: true }[]; /** The rivals' decisions in order, each with its reason. */ whys?: readonly { r: number; say: string }[] };
}

/* ------------------------------------------------------------- the board */

/** What the board draws on top of the map. Everything is optional, and nothing here is a rule. */
export interface Marks {
  active?: Uid;
  /** The combatant whose card is open. */
  shown?: Uid;
  reach?: MoveMap;
  /** `bad`: steps that carry a risk, counted from the start as 0. */
  path?: { path: PathStep[]; from: Sq; cost: Half; provokes: Uid[]; wakes: number[]; bad?: number[] };
  exits?: { cells: Sq[]; label?: string }[];
  range?: { cells: Sq[]; label?: string };
  deploy?: { yours?: Sq[]; rival?: Sq[]; both?: Sq[] };
  /** Squares that something else will cover. */
  shut?: Sq[];
  /** Words or numbers on squares. */
  words?: { sq: Sq; text: string }[];
  /** Squares or origins that may be chosen. */
  squares?: Sq[];
  /** Squares that the chosen area covers. */
  area?: Sq[];
  /** The area can still be moved or turned. */
  loose?: boolean;
  units?: { u: Uid; as: 'legal' | 'cover' | 'no' | 'chosen' | 'hit' }[];
  objects?: { o: number; chosen?: boolean }[];
  /** Line of attack from the active combatant. */
  line?: { from: Uid; to: Uid; cover?: boolean };
}
export interface BoardPort {
  /** What to draw now. While `playing`, the board shows the events itself, and this follows it. */
  readonly view: ReadonlySignal<State>;
  readonly playing: ReadonlySignal<boolean>;
  readonly marks: ReadonlySignal<Marks>;
  /** Pixels at each edge that sheets and bars cover. Keep the acting combatant and the target out of them. */
  readonly inset: ReadonlySignal<{ top: number; right: number; bottom: number; left: number }>;
  readonly still: ReadonlySignal<boolean>;
  /** Something is chosen on the map: it stays under the finger, whatever opens beside it. */
  readonly held?: ReadonlySignal<boolean>;
  /** True while something else is written over the map, so that the board writes no banner there. */
  readonly quiet?: ReadonlySignal<boolean>;
  /** True when the tap was used. */
  onSquare(sq: Sq): boolean;
  onUnit(u: Uid): void;
  onObject(o: number): void;
  /** The keyboard's cursor moved, or the mouse did. -1: off the map. */
  onCursor?(sq: Sq): void;
  onHover?(sq: Sq): void;
}
export type Speed = 'normal' | 'fast' | 'instant';
export interface Board {
  /** Shows events, and ends at `after`. */
  play(evs: readonly Ev[], o: { after: State; speed: Speed }): Promise<void>;
  /** Called with the place of each event as it appears, in order. */
  onEvent(f: (i: number) => void): void;
  skip(): void;
  /** Brings these into view. `move`: also one Move around the combatant, at 28 pixels a square or more. `lost`: only if what is chosen (all but the first combatant) is out of view. `gentle`: not if the player has moved the map since. */
  look(at: { units?: Uid[]; /** Of these, whom the question is about: their faces have to show, where there is no room for all of them. */ core?: Uid[]; squares?: Sq[]; move?: boolean; lost?: boolean; /** Others who could be chosen instead: they come into view as well, as long as the map keeps its scale. */ also?: Uid[]; gentle?: boolean; /** The whole map. */ whole?: boolean }): void;
  /** Middle of a square on the page, and whether it can be seen there. For the test hook. */
  where?(sq: Sq): { x: number; y: number; seen: boolean };
  destroy(): void;
}
export type MountBoard = (el: HTMLElement, port: BoardPort) => Board;
