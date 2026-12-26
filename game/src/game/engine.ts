// Loads the rules into the engine, once, from the data that the Codex has already read.
import type { Db } from '../data/load.ts';
import { opening } from '../engine/index.ts';
import type { Steps } from '../engine/steps.ts';
import { CUSTOM_FILES, EFFECT_FILES, SCENARIO_FILES } from '../gen/content.ts';

let open: { db: Db; problems: string[] } | null = null, half: { db: Db; g: Steps<string[]> } | null = null;
/** Returns what could not be read: an empty list in a finished game. */
export function openEngine(db: Db): string[] {
  while (open?.db !== db) step(db);
  return open.problems;
}
/** The same in steps. Whoever comes in between, at once or in steps, goes on from there. */
export function* openingEngine(db: Db): Steps<string[]> {
  while (open?.db !== db) { step(db); yield; }
  return open.problems;
}
function step(db: Db): void {
  if (half?.db !== db) half = { db, g: opening(db.raw as never, { effects: EFFECT_FILES, customs: CUSTOM_FILES, scenarios: SCENARIO_FILES }) };
  // What fails begins anew the next time.
  try { const r = half.g.next(); if (r.done) { open = { db, problems: r.value }; half = null; } } catch (e) { half = null; throw e; }
}
