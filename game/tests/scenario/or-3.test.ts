// The owner's settled rulings, docs/owner/open-rulings.md, section 8, where they need a scenario. The IDs are those of that document.
import { beforeAll, expect, it } from 'vitest';
import { load, scene } from './kit.ts';

beforeAll(async () => { await load('scn-mire-2'); });

it('R-323 (590): what a Summon defeats earns its party Coin Value, as what a Hero defeats does (RC532 7638)', () => {
  const kills = (as: 'hero' | 'summon'): number => {
    const t = scene('scn.mire-3', { mode: 'pvpve', size: 2, variants: ['role:The Hunt,The Heist'] }).clear();
    if (as === 'summon') t.set((s) => { s.units[t.id('A2')].kind = 'summon'; });
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic' }], { x: t.id('titan') });
    return t.s.parties[0]!.coins.filter((c) => c.kind === 'cv').length;
  };
  expect([kills('hero'), kills('summon')]).toEqual([1, 1]);
});
