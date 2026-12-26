/** What a playtester saw the rival do wrong: it stood in the way out with the prize, paced, waited in its corner, and hid from a storm that reveals. */
import { describe, expect, it } from 'vitest';
import { legal, step } from '../../src/engine/index.ts';
import { grid } from '../../src/engine/geom.ts';
import type { State } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';
import { begin } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import { STYLE_LIST, type Level } from '../../src/rival/taste.ts';
import { think } from '../../src/rival/think.ts';
import { loadAll } from '../../tools/load.ts';

const { db } = await loadAll();
interface Tally { exits: number; stayed: string[]; idle: string[]; hid: string[]; still: number }
/** Plays the first rounds, both sides at this level, and notes what nobody should do. */
function watch(scenario: string, seed: number, level: Level, size: number, rounds: number): Tally {
  const plan = makePlan(db, { seed, mode: 'pvpve', scenario, size, level: 1, rival: { level: 'veteran', style: STYLE_LIST[seed % STYLE_LIST.length] } });
  let s: State = begin(plan).state; const out: Tally = { exits: 0, stayed: [], idle: [], hid: [], still: 0 }, useful = new Set<string>();
  for (let i = 0; i < 6000 && !s.over && s.round <= rounds; i++) {
    const q = s.ask!, d = think(viewFor(s, q.side), q, { level, seed: seed + q.side }).decision, u = q.u >= 0 ? s.units[q.u] : undefined;
    if (q.point === 'act' && u) {
      const door = legal.actions(s, u.id).find((b) => b.id.startsWith('leave') && !b.no), to = door && legal.targets(s, u.id, door.id).squares[0];
      if (door && to !== undefined) {
        const go = legal.declare(s, u.id, door.id, [{ sq: [to] }]), end = go && legal.check(s, { n: q.n, act: go }) === null ? step(s, { n: q.n, act: go }).state : null;
        if (end?.over?.winner === q.side) { out.exits++; if (step(s, d).state.over?.winner !== q.side) out.stayed.push(`${u.name}, Round ${s.round}: ${d.act?.k}`); }
      }
      if (d.act?.k !== 'end' && d.act?.k !== 'wait') useful.add(`${s.round}:${u.id}`);
      else if (!useful.has(`${s.round}:${u.id}`) && s.round === 1) out.idle.push(`${u.name}: ${d.act.k}`);
      if (d.act?.k === 'hide' && u.ap === 1 && s.global.some((x) => x.r.includes('howling-sandstorm')) && !grid(s).hide[u.sq]) out.hid.push(u.name);
    }
    s = step(s, d).state;
  }
  return out;
}

describe('the rival plays as somebody who means to win', () => {
  it('leaves at once when that wins the battle, at every level', { timeout: 300_000 }, () => {
    let exits = 0;
    for (const level of ['recruit', 'veteran'] as const) for (let seed = 1; seed <= 10; seed++) { const t = watch('scn.ashlands-4', 90001000 + seed, level, 3, 99); exits += t.exits; expect(t.stayed, `${level} ${seed}`).toEqual([]); }
    expect(exits).toBeGreaterThan(0);
  });
  it('does not spend the first round in its corner', { timeout: 300_000 }, () => {
    const idle: string[] = []; for (let seed = 1; seed <= 4; seed++) idle.push(...watch('scn.sun-drowned-4', 90001000 + seed, 'captain', 4, 1).idle);
    expect(idle.length).toBeLessThanOrEqual(3);
  });
  it('does not hide with its last AP where the storm reveals it (11989)', { timeout: 300_000 }, () => {
    for (let seed = 1; seed <= 6; seed++) expect(watch('scn.sun-drowned-2', 90001000 + seed, 'veteran', 3, 6).hid).toEqual([]);
  });
});
