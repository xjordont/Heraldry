// What an audit of the owner's rulings found, worked out from the owner's own sentences (docs/owner/open-rulings.md).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene } from './kit.ts';
import { markerBlocks } from '../../src/engine/geom.ts';
import { takeLoot } from '../../src/scenarios/objects.ts';

beforeAll(async () => { await load('scn-undermarches-1', 'scn-undermarches-2', 'scn-undermarches-3', 'scn-ashlands-1', 'scn-ashlands-2', 'scn-ashlands-3', 'scn-mire-2', 'scn-mire-3', 'scn-sun-drowned-1'); });

describe('Unresolved markers (1333): a marker blocks its square unless its rule says otherwise', () => {
  const L: [string, string[]][] = [['scn.undermarches-1', ['Crystal Node']], ['scn.undermarches-2', ['Survey Map', "Cartographer's Stone"]], ['scn.undermarches-3', ['Gemstone Vein']], ['scn.undermarches-4', ['Battle Plans']],
    ['scn.undermarches-5', ['Heart of Shadow', 'Font of Light']], ['scn.ashlands-1', ['Star Lens', 'Bronze Orrery Fragment']], ['scn.ashlands-4', ['Archive Codex', 'Tablet Cache']], ['scn.ashlands-5', ["Kest's Reliquary", 'Saintly Bone Fragment']],
    ['scn.mire-3', ['Glimmering Geode']], ['scn.mire-6', ['Hoard Chest']], ['scn.sun-drowned-1', ['Wellspring']]];
  for (const [id, names] of L) it(`${id}: ${names.join(', ')}`, () => {
    const t = scene(id, { size: 4 });
    for (const n of names) { const l = t.s.objs.filter((o) => o.name === n); expect(l.length, n).toBeGreaterThan(0); for (const o of l) expect(markerBlocks(o), n).toBe(true); }
  });
});

describe('R-225 Chasm Fall (13052)', () => {
  it('scn.undermarches-2.chasm-fall (13052): in competitive play the unbanked treasure that they found is lost too, and equipment is not', () => {
    const t = scene('scn.undermarches-2', { mode: 'pvpve', size: 2 }).clear(), a = t.id('A1'), n = t.s.units[a].items.length;
    t.run((g) => { takeLoot(g, g.s.units[a], { coins: 24, items: [{ e: 'pot.potion-of-swimming', q: 1 }] }, 'Chest'); takeLoot(g, g.s.units[t.id('A2')], { coins: 7, items: [] }, 'Chest'); });
    expect(t.coins(0)).toBeGreaterThanOrEqual(31);
    t.ops('A1', [{ op: 'custom', fn: 'chasmGone' }]).free();
    const p = t.s.parties[0]!;
    expect(p.coins.reduce((m, c) => m + c.n, 0)).toBe(7);
    expect(p.coins.flatMap((c) => c.items ?? [])).toEqual([]);
    expect(t.u('A1').items.slice(0, n).every((x) => x.q > 0)).toBe(true);
  });
});
