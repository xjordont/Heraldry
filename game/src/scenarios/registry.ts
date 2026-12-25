// The definitions of every scenario, Secondary Objective, and Weather result, by ledger id.
import type { State } from '../engine/types.ts';
import type { ScenarioDef, ScenarioFile, SecondaryDef, WeatherDef } from './types.ts';

export const SCN = {
  scenarios: new Map<string, ScenarioDef>(),
  secondaries: new Map<string, SecondaryDef>(),
  weathers: new Map<string, WeatherDef>(),
};
export function register(files: [string, ScenarioFile][]): string[] {
  const no: string[] = [];
  SCN.scenarios.clear(); SCN.secondaries.clear(); SCN.weathers.clear();
  const put = <T extends { id: string }>(m: Map<string, T>, l: T[] | undefined, f: string): void => { for (const x of l ?? []) { if (m.has(x.id)) no.push(`${f}: ${x.id} is defined twice`); m.set(x.id, x); } };
  for (const [f, x] of files) { put(SCN.scenarios, x.scenarios, f); put(SCN.secondaries, x.secondaries, f); put(SCN.weathers, x.weathers, f); }
  return no;
}
export const DEF = { of: (s: State): ScenarioDef | undefined => SCN.scenarios.get(s.opts.scenario) };
