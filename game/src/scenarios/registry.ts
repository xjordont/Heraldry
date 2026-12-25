// The definitions of every scenario, Secondary Objective, and Weather result, by ledger id.
import type { State } from '../engine/types.ts';
import { KINDS } from '../setup/terrain.ts';
import { T } from './data.ts';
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
  for (const d of SCN.scenarios.values()) {
    if (d.deploy.edges && (d.deploy.zones.join() !== 'A,B' || (d.deploy.by ?? 'choice') !== 'choice')) no.push(`${d.id}: deploy.edges is a choice of the winner between the zones A and B`);
    const on = new Set(((T.maps.get(d.id)?.elements ?? []) as { id: string }[]).map((x) => x.id));
    for (const x of d.terrain ?? []) {
      for (const k of x.kinds ?? []) if (!KINDS[k]) no.push(`${d.id}: no kind of terrain "${k}"`);
      for (const i of x.ids) if (!on.has(i)) no.push(`${d.id}: no terrain "${i}" on its map`);
    }
  }
  return no;
}
export const DEF = { of: (s: State): ScenarioDef | undefined => SCN.scenarios.get(s.opts.scenario) };
