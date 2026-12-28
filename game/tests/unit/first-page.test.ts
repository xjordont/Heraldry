// Every adventure from the first question of its setup on: the page shows its goals, its way out, and its terms before anything stands on the map.
import { describe, expect, it } from 'vitest';
import * as legal from '../../src/engine/legal.ts';
import { newBattle } from '../../src/game/battle.ts';
import { briefing, known } from '../../src/game/brief.ts';
import { makePlan } from '../../src/game/plan.ts';
import { HAND } from '../../src/game/variants.ts';
import { wayOut } from '../../src/game/ways.ts';
import { progress } from '../../src/scenarios/judge.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { picker } from '../../src/ai/random.ts';
import { step } from '../../src/engine/index.ts';
import { loadAll } from '../../tools/load.ts';

const { db } = await loadAll(), ids = ['scn.basic-1', ...db.scenarios.all.map((s: { id: string }) => s.id).filter((id: string) => !/^scn\.(learn|basic)-1$/.test(id))];
describe('a battle whose Heroes the player places', () => {
  it.each(ids)('%s begins, and can be looked at from its first question on', { timeout: 60_000 }, (id) => {
    for (const mode of (id === 'scn.basic-1' ? ['pvpve'] : ['pve', 'pvpve']) as ('pve' | 'pvpve')[]) for (const variants of [[], [HAND]]) for (const size of [2, 4]) {
      const where = `${mode} ${variants} ${size}`, plan = makePlan(db, { from: 'skirmish', seed: size, scenario: id, mode, size, level: 3, variants }), b = newBattle(plan, { db, id: 'first' }); let s = b.state, asked = 0;
      expect(s.ask, where).not.toBeNull();
      for (let n = 0; n < 400 && !s.over && (s.phase === 'setup' || n - asked < 25); n++) {
        if (s.phase === 'setup') asked = n;
        progress(s); wayOut(s); known(db, s, [], { mode, size } as never);
        if (!n) for (const g of briefing(db, s, plan, []).goals) { expect(g.done, `${where}: ${g.name}`).toBeFalsy(); expect(g.of, `${where}: ${g.name}`).not.toBe(0); } if (s.ask) expect(legal.check(s, scripted(s, s.ask, picker(n)))).toBeNull();
        s = step(s, scripted(s, s.ask!, picker(n))).state;
      }
      expect(asked, where).toBeGreaterThan(0); expect(s.phase, where).not.toBe('setup');
    }
  });
});
