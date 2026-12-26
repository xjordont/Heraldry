// What the page and the rival's worker say to each other. A request carries everything that its answer depends on, so an answer does not depend on what
// was asked before, and a battle that is opened again goes on as it would have.
import type { Ask, Decision, State } from '../engine/types.ts';
import type { Level, Way } from '../rival/taste.ts';

export interface Question { /** What one side may know, and nothing else. */ view: State; ask: Ask; level: Level; /** The hidden style, and perhaps a second. */ style?: Way | null; /** A seed of the rival's own: never the seed of the game. */ seed: number; /** The player asked for a rival who spares the Knocked Out. */ mercy?: boolean }
/** One decision, why it was taken in one plain sentence, and what it cost. */
export interface Answer { decision: Decision; reason: string; nodes: number }
export type ToWorker = { t: 'open'; /** The packed rules data of the page (#hs-data). */ data: string } | ({ t: 'ask'; id: number } & Question) | { t: 'drop'; id: number };
export type FromWorker = { t: 'ready'; problems: string[] } | ({ t: 'answer'; id: number } & Answer) | { t: 'failed'; id: number; why: string };
