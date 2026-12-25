import { describe, expect, it } from 'vitest';
import { cases, hold } from './odds-oracle.ts';

describe('the odds against the engine itself', () => {
  it('holds for attacks and Powers of ready-made Heroes, part 2 of 2', async () => {
    const { attacks } = await cases();
    expect(attacks.length).toBeGreaterThanOrEqual(110);
    hold('attacks and Powers', attacks, 1, 2);
  }, 900_000);
});
