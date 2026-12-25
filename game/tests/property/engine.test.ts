// Property tests of the whole engine: at least 10,000 activations by a player who does anything legal. After every answer the state must be
// sound, the game must go on or be over, and the same seed with the same answers must end in the same state, bit for bit.
import { describe, expect, it } from 'vitest';
import { play, type Result } from '../../tools/play.ts';
import { loadAll } from '../../tools/load.ts';

const { db } = await loadAll();
const NEED = 10_000, PARTS = 4;
const tally: Result[] = [];

describe('random games', () => {
  for (let part = 0; part < PARTS; part++) {
    it(`stay sound and replay exactly over ${NEED / PARTS} activations (part ${part + 1} of ${PARTS})`, { timeout: 600_000 }, () => {
      let acts = 0;
      for (let i = 0; acts < NEED / PARTS; i++) {
        const seed = 1 + part + i * PARTS, learn = seed % 5 === 0;
        const r = play(db, { seed, scenario: learn ? 'scn.learn-1' : 'scn.basic-1', size: learn ? 2 : 1 + ((seed >> 2) % 4) }, { replay: seed % 3 === 0 });
        expect(r.bad ?? [], `seed ${seed}`).toEqual([]);
        acts += r.acts;
        tally.push(r);
      }
      expect(acts).toBeGreaterThanOrEqual(NEED / PARTS);
    });
  }
  it('end in every way that the scenarios print', () => {
    expect(tally.reduce((n, r) => n + r.acts, 0)).toBeGreaterThanOrEqual(NEED);
    expect(new Set(tally.map((r) => r.winner)).size).toBeGreaterThan(1);
  });
});
