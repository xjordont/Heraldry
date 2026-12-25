import { describe, expect, it } from 'vitest';
import { cases, hold } from './odds-oracle.ts';

describe('the odds against the engine itself', () => {
  it('holds for Reactions to Monsters and to Heroes, and for none', async () => {
    const { reactions } = await cases();
    expect(reactions.length).toBeGreaterThan(90);
    hold('Reactions', reactions);
  }, 900_000);
});
