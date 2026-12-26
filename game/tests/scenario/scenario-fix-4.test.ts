// What a third look at the 36 scenarios found: a Pressure Plate inside a solid wall, the plural of a Locus, and a panel between rivals that did not say how a Core counts.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { canPlace, emptyOcc, grid } from '../../src/engine/geom.ts';
import type { Ev, Sq } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { walkable } from '../../src/scenarios/placing.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log, plural } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); await load(); });
const PLATE = 'sec.sun-drowned.ancient-tomb-entrance-hazard';
const board = (n: number, o: SceneOpts = {}): Scene => scene(`scn.sun-drowned-${n}`, { size: 2, sec: PLATE, ...o }) as Scene;
const stands = (t: Scene, q: Sq): boolean => canPlace(grid(t.s), emptyOcc(t.s.map.w, t.s.map.h), q, 1) && !!walkable(t.s)[q];
/** The squares of the walls of a ruin, and of the doorways of a tomb. */
const walls = (t: Scene): Set<Sq> => new Set(t.s.map.features.filter((f) => f.sem?.includes('ruin') || f.art === 'ruin').flatMap((f) => f.cells));
const doors = (t: Scene): Sq[] => t.s.map.features.filter((f) => f.sem?.includes('doorway')).flatMap((f) => f.cells);

describe('sec.sun-drowned.ancient-tomb-entrance-hazard (11706): the Pressure Plate lies in an entrance', () => {
  for (const n of [1, 2, 3, 4, 5, 6]) it(`scn.sun-drowned-${n}: on ground that can be walked to, never in a wall, on every board`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 4]) for (const seed of [1, 2, 3, 4]) {
      const t = board(n, { mode, size, seed }), q = t.obj('plate').sq, at = `${mode} ${size} seed ${seed}: ${q}`, w = t.s.map.w;
      expect(stands(t, q), at).toBe(true);
      // The tomb of scenario 3 has doorways. The ruins of 2 and 5 have a wall with a gap: part of it on either side of the plate, in one line.
      if (n === 3) expect(doors(t), at).toContain(q);
      if (n === 2 || n === 5) {
        const wall = walls(t), side = (d: number): boolean => [1, 2, 3].some((i) => wall.has(q + d * i));
        expect((side(1) && side(-1)) || (side(w) && side(-w)), at).toBe(true);
      }
    }
  }, 120_000);
  for (const n of [2, 3, 5]) it(`scn.sun-drowned-${n} (11710): a Hero walks onto it, and the scything blade swings`, () => {
    for (const seed of [1, 2]) {
      const t = board(n, { seed }).clear(true) as Scene, q = t.obj('plate').sq, w = t.s.map.w, from = [1, -1, w, -w].map((d) => q + d).find((x) => stands(t, x) && !t.s.objs.some((o) => o.sq === x))!;
      // Without Chest armour, so that nothing takes the edge off the blade.
      t.set((s) => { const u = s.units[t.id('A1')]; for (const x of u.items) if (x.slot === 'chest') delete x.slot; u.rules = u.rules.filter((x) => !x.r.startsWith('bg.') && !x.r.startsWith('anc.')); });
      t.put('A1', from).start('A1');
      expect(t.u('A1').sq).toBe(from);
      const hp = t.u('A1').hp;
      t.dice([20, 2], [10, 7]).move(q % w, (q / w) | 0).free();
      expect([t.u('A1').sq, t.obj('plate').x!.sprung], `seed ${seed}`).toEqual([q, 1]);
      // 1d10, and the die shows 7.
      expect(hp - t.u('A1').hp, `seed ${seed}`).toBe(7);
    }
  });
});

describe('scn.sun-drowned-2 calls its pillars by the plural of the book', () => {
  it('(13900): Elemental Loci, in the log and in the briefing', () => {
    expect([plural('Elemental Locus'), plural('Locus'), plural('Royal Sarcophagus')]).toEqual(['Elemental Loci', 'Loci', 'Royal Sarcophagi']);
    const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.sun-drowned-2', mode: 'pve', size: 2, variants: ['auto-setup'] }), r = begin(plan), l = new Log({ name: (e) => nameOf(e) });
    for (const e of r.events) l.add(e as Ev, r.state);
    const said = l.lines.map((x) => x.text).join('\n') + JSON.stringify(briefing(db, r.state, plan, []));
    expect(said).toContain('Elemental Loci');
    expect(said).not.toMatch(/Locuses/);
  });
});

describe('scn.sun-drowned-2 can be completed by every party', () => {
  for (const size of [1, 2, 3, 4]) it(`(13900): three Loci, the Brazier, the Altar, and out, in time, size ${size}`, () => {
    const t = scene('scn.sun-drowned-2', { size }).clear(true) as Scene, again = (): Scene => t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }) as Scene;
    for (const k of ['lc1', 'lc2', 'lc3']) { again().put('A1', k).start('A1').dice([20, 20]).act(t.way(k)).free().end().free(); t.clear(true); }
    again().use('A1', 'brazier').end();
    again().put('A1', 'altar').start('A1').dice([20, 20]).act(t.way('altar')).free().end().free();
    for (let i = 1; i <= Math.ceil(size / 2); i++) { expect(t.end_).toBeNull(); t.set((s) => { const u = s.units[t.id(`A${i}`)]; u.ap = u.apMax; u.acted = false; }); t.leave(`A${i}`); }
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
});

describe('scn.pale-city-4 tells both ways of playing how a Core counts', () => {
  const goals = (mode: Plan['mode']) => { const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.pale-city-4', mode, size: 2, variants: ['auto-setup'] }); return briefing(db, begin(plan).state, plan, []).goals; };
  for (const mode of ['pve', 'pvpve'] as const) it(`(13657): taken with Interact, and carried off by an edge, once, ${mode}`, () => {
    const l = goals(mode).filter((g) => /Beside a (?:Clockwork )?Core: Interact \[1 AP\] to take it\. Whoever carries it then leaves by an edge of the map\./.test(g.text ?? ''));
    expect(l.map((g) => g.name)).toEqual([mode === 'pve' ? 'Clockwork Cores extracted' : expect.stringContaining('highest total Coin Value')]);
  });
});
