// RC531 second audit (auditor 4): "A located trigger is met if either combatant is in that location" (11114), in the Courtyard of scn.ashlands-2 (12590).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-ashlands-1'); });

const SNARE = 'pow.arcane.arcane-snare';
const mage = { powers: [SNARE], int: 5, items: [] };
const juice = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.nrg = 9; u.ap = 3; u.acted = false; });
/** B1 casts at A1, who stands 10" north of the Courtyard's middle mark, 3" outside it; B1 stands `dy` north of the mark. */
const court = (dy: number) => {
  const t = scene('scn.ashlands-2', { mode: 'pvpve', rec: { B1: mage } } as never), g = t.s.groups.find((x) => x.x?.court)!, w = t.s.map.w, l = t.s.map.marks.mid ?? t.s.map.zones.mid, q = l[l.length >> 1], x = q % w, y = (q / w) | 0;
  t.put('A1', (y - 10) * w + x); t.put('B1', (y - dy) * w + x);
  const inside = (k: string): boolean => { const u = t.u(k); return Math.max(Math.abs((u.sq % w) - x), Math.abs(((u.sq / w) | 0) - y)) <= 7; };
  return { t: juice(t, 'B1'), awake: () => !!t.s.groups[g.n - 1].awake, inside };
};

describe('audit rule.10 (11114) in the Courtyard (scn.ashlands-2, 12590)', () => {
  it('rule.10 (11114): a harmful Power from inside at an enemy outside wakes Group 1; the same Power with caster and target both outside does not', () => {
    const a = court(6), b = court(13);
    expect([a.inside('B1'), a.inside('A1'), b.inside('B1'), b.inside('A1'), a.awake(), b.awake()]).toEqual([true, false, false, false, false, false]);
    a.t.start('B1').dice([20, 15], [20, 15]).act(`power:${SNARE}`, 'A1');
    b.t.start('B1').dice([20, 15], [20, 15]).act(`power:${SNARE}`, 'A1');
    const held = (z: typeof a): boolean => z.t.u('A1').cond.some((c) => c.c === 'immobilized');
    expect([held(a), held(b), a.awake(), b.awake()]).toEqual([true, true, true, false]);
  });
});
