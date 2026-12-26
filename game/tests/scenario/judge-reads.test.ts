// The judge of a scenario and its goals are asked by everybody: the board, the rival, and the one who helps. A question may not change the battle, or the
// same answers played again would end in another state. Found by a campaign whose battle in scn.greenmark-6 could not be played again.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type SceneOpts } from './kit.ts';
import { J } from '../../src/scenarios/judge.ts';
import { DEF, SCN } from '../../src/scenarios/registry.ts';
import { look } from '../../src/rival/look.ts';

beforeAll(async () => { await load(); });

describe('questions about a scenario', () => {
  const bad: string[] = [];
  const ask = (id: string, o: SceneOpts): void => {
    const s = scene(id, { size: 2, ...o }).s, def = DEF.of(s)!, j = new J(s, def), was = JSON.stringify(s);
    const sec = ((s.scen.sec ?? []) as string[]).map((x) => SCN.secondaries.get(x));
    for (const side of [0, 1] as const) for (const f of [() => def.goals?.(j, side), () => def.judge.done(j), () => def.judge.lost?.(j), () => def.judge.progress?.(j), () => def.judge.total?.(j, side), ...sec.map((x) => () => x?.goals?.(j, side)), () => look(s, side).goals()]) {
      try { f(); } catch { /* Not every question has an answer in every mode. */ }
      if (JSON.stringify(s) !== was) { bad.push(`${id} ${o.sec} ${o.mode}`); return; }
    }
  };
  it('no goal, no judge, and no progress line changes the state', () => {
    for (const mode of ['pve', 'pvpve'] as const) {
      for (const id of SCN.scenarios.keys()) if (/^scn\.(greenmark|ashlands|undermarches|pale-city|sun-drowned|mire)-\d$/.test(id)) ask(id, { mode, sec: 'none' });
      for (const id of SCN.secondaries.keys()) ask(`scn.${id.split('.')[1]}-1`, { mode, sec: id });
    }
    expect(bad).toEqual([]);
  });
});
