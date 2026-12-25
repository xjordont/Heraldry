// Loads the rules into the engine, once, from the data that the Codex has already read.
import type { Db } from '../data/load.ts';
import { init } from '../engine/index.ts';
import { CUSTOM_FILES, EFFECT_FILES, SCENARIO_FILES } from '../gen/content.ts';

let open: { db: Db; problems: string[] } | null = null;
/** Returns what could not be read: an empty list in a finished game. */
export function openEngine(db: Db): string[] {
  if (open?.db !== db) open = { db, problems: init(db.raw as never, { effects: EFFECT_FILES, customs: CUSTOM_FILES, scenarios: SCENARIO_FILES }) };
  return open.problems;
}
