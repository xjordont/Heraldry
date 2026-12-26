// The proving ground of tools/arena.ts: it deals the maps of all 36 scenarios, and a state that is only asked about, or that has been answered, is never written into.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { actions, needs, path, targets } from '../../src/engine/legal.ts';
import { goalNo, levelAt } from '../../src/engine/move.ts';
import { deal, loadArena, start } from '../../tools/arena.ts';
import { fingerprint, freeze } from '../../tools/invariants.ts';
import { TAG, type State } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { const a = await loadArena(); expect(a.problems).toEqual([]); db = a.db; });

describe('the maps of the arena', () => {
  it('every scenario comes up once in 72 battles, and half of the battles have a theme', () => {
    const l = Array.from({ length: 72 }, (_, i) => deal(db, i + 1)), plain = l.filter((d) => !d.theme);
    expect([plain.length, new Set(plain.map((d) => d.opts.scenario)).size]).toEqual([36, 36]);
  });
  it('a map comes back with solo and cooperative play as well as with rivals', () => {
    const by = new Map<string, Set<string>>();
    for (let seed = 1; seed <= 72 * 6; seed += 2) { const { opts } = deal(db, seed); by.set(opts.scenario, (by.get(opts.scenario) ?? new Set()).add(opts.mode)); }
    expect([...by.values()].filter((x) => x.size < 2)).toEqual([]);
  });
  it('the Chasm Crossing is laid out, and its Chasm has the rule of 13052', () => {
    let seed = 1; while (deal(db, seed).opts.scenario !== 'scn.undermarches-2') seed++;
    const s = start(deal(db, seed)), pits = Array.from(s.map.tags).flatMap((t, q) => (t & TAG.pit ? [q] : []));
    expect(pits.length).toBeGreaterThan(200); expect(pits.every((q) => /chasm/.test(s.map.features[s.map.feat[q]]?.fall ?? ''))).toBe(true);
    expect(s.map.features.filter((f) => f.fall).length).toBe(1);
  });
});

describe('a state that is asked about stays as it is', () => {
  it('a frozen state throws at whoever writes into it, however deep', () => {
    const s = freeze(start(deal(db, 1)));
    expect(() => { s.units[0].used.x = 1; }).toThrow(); expect(() => { s.units[0].sq = 3; }).toThrow(); expect(() => { s.scen.x = 1; }).toThrow();
    // The numbers of the map cannot be frozen, so the fingerprint tells.
    const was = fingerprint(s); s.map.elev[0] += 1; expect(fingerprint(s)).not.toBe(was); s.map.elev[0] -= 1; expect(fingerprint(s)).toBe(was);
  });
  it('its actions, their targets, the ways over the board, and the heights are read without a write', () => {
    let s: State = start(deal(db, 1));
    // The setup asks nothing about places, so somebody is put on the board as after the deployment.
    s = { ...s, units: s.units.map((u, i) => (u.kind === 'hero' && u.at !== 'in' ? { ...u, at: 'in' as const, sq: s.map.zones.A[i * 3], z: 0, ap: 3 } : u)) };
    freeze(s);
    const u = s.units.find((x) => x.kind === 'hero')!, v = s.units.find((x) => x.kind === 'hero' && x.side !== u.side) ?? s.units.find((x) => x.kind === 'hero' && x.id !== u.id)!;
    expect(levelAt(s, u.sq + 1, u)).toBe(s.map.elev[u.sq + 1]);
    expect([goalNo(s, u, { toward: v.id }, u.sq), goalNo(s, u, { toward: v.id }, v.sq + 1)]).toEqual(['You must end closer.', null]);
    expect(path(s, u.id, 'walk', u.sq + 1)?.path.length).toBeGreaterThan(0);
    for (const b of actions(s, u.id)) if (!b.no && needs(s, u.id, b.id, []).length) targets(s, u.id, b.id, [], []);
  });
});
