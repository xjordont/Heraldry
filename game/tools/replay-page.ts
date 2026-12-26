// The page of tools/replay.ts: plays recorded battles again, from their options and decisions alone.
import { loadDb } from '../src/data/load.ts';
import * as E from '../src/engine/index.ts';
import type { Decision } from '../src/engine/types.ts';
import { CUSTOM_FILES, EFFECT_FILES, SCENARIO_FILES } from '../src/gen/content.ts';
import { fingerprint } from './invariants.ts';

export interface Tape { seed: number; scenario: string; opts: unknown; setup: unknown; log: Decision[]; print: string }
(globalThis as unknown as { replayAll: unknown }).replayAll = async (data: string, tapes: Tape[]): Promise<string[]> => {
  E.init((await loadDb({ data })).raw as never, { effects: EFFECT_FILES, customs: CUSTOM_FILES, scenarios: SCENARIO_FILES });
  const bad: string[] = [];
  for (const t of tapes) try {
    let s = E.newGame(t.opts as never, t.setup as never).state;
    for (const d of t.log) s = E.step(s, d).state;
    const p = fingerprint(s);
    if (p !== t.print) bad.push(`${t.scenario} seed ${t.seed}: ${p}, and not ${t.print}`);
  } catch (e) { bad.push(`${t.scenario} seed ${t.seed}: ${(e as Error).message}`); }
  return bad;
};
