// The owner's settled rulings (docs/owner/open-rulings.md) on the Triumph Finale, and sections 11 and 12: one short test for each reading that the build had otherwise.
import { beforeAll, describe, expect, it } from 'vitest';
import { openCampaign } from '../../src/campaign/index.ts';
import { heroes } from '../../src/campaign/bench.ts';
import { newGame, step } from '../../src/engine/index.ts';
import { putAt } from '../../src/engine/battle.ts';
import { stand } from '../../src/engine/setup.ts';
import { G2 } from '../../src/engine/space.ts';
import { C, legal, ready, Table, type Db } from '../kit.ts';
import { T } from '../../src/scenarios/data.ts';
import type { State } from '../../src/engine/types.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { load, scene, type Scene } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openCampaign(db); await load('basic-1', 'sec-undermarches', 'sec-sun-drowned', 'scn-undermarches-1', 'scn-sun-drowned-1', 'scn-sun-drowned-2', 'scn-sun-drowned-3'); });

const fin = (slug: string, ground = 'scn.greenmark-1'): State => {
  let r = newGame({ seed: 3, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: 2, weather: 'none', variants: [`ground:${ground}`, 'boss:mon.the-last-colossus', 'sec:none'] }, { parties: [{ side: 0, name: 'Party', heroes: heroes(9, 9), leader: 0 }] });
  for (let i = 0; i < 300 && r.state.ask && !(r.state.phase === 'party' && r.state.round === 1); i++) r = step(r.state, legal.fallback(r.state, r.state.ask)!);
  return r.state;
};
const beside = (t: Scene): number => { const o = t.obj('lodestone'), g = G2(t.s); return [1, -1, t.s.map.w, -t.s.map.w].map((d) => o.sq + d).find((q) => g.type[q] < 2 && g.elev[q] === g.elev[o.sq])!; };
const held = (t: Scene): boolean => t.u('A1').cond.some((c) => c.c === 'immobilized');

describe('the Triumph Finale', () => {
  it('D-1090: every edge has room to deploy, in the nearest legal spaces where terrain leaves too little', () => {
    for (const c of ['undermarches-2', 'pale-city-5', 'mire-3']) { const s = fin('the-gauntlet', `scn.${c}`); for (const e of ['edgeN', 'edgeE', 'edgeS', 'edgeW']) expect(s.map.zones[e].length).toBeGreaterThanOrEqual(12); }
  });
  it('D-1092: an attack against a required objective is a required scenario action, whatever its result', () => {
    const s = fin('the-arcane-anchors'), t = new Table(s, {}), id = s.parties[0]!.heroes[0], pillar = s.objs.find((o) => o.kind === 'pillar')!, was = JSON.stringify(s.scen.$did ?? {});
    t.run((g) => { g.fire('attackDone', { u: id, tgt: pillar.body![0], e: {} } as never); });
    expect(JSON.stringify(t.s.scen.$did ?? {})).not.toBe(was);
  });
  it('D-1140: when the last Hero has left, the party concedes, and that is a Defeat', () => {
    const t = new Table(fin('the-gauntlet'), {});
    t.set((s) => { for (const i of s.parties[0]!.heroes) s.units[i].at = 'escaped'; }).run((g) => { verdict(g, false); });
    expect(t.s.over).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
});

describe('sections 11 and 12, and the errata', () => {
  it('D-1128: the Lodestone holds whoever is put beside it, and not those who are beside it when a round starts', () => {
    const t = scene('scn.undermarches-1', { size: 2, sec: 'sec.undermarches.the-lodestone-anomaly' }).clear(true), q = beside(t);
    t.set((s) => { stand(s, s.units[t.id('A1')], q); }).fire('roundStart'); expect(held(t)).toBe(false);
    t.run((g) => { putAt(g, g.s.units[t.id('A1')], q, 'swap'); }); expect(held(t)).toBe(true);
  });
  it('D-1126: the STR Check against the Cryptstrangler is no Interact Check', () => {
    const l = [...C.progs].filter(([k]) => k.startsWith('sec.undermarches.predators-treasure-lure')).map(([, v]) => JSON.stringify(v)).join(); expect(l).toContain('"terrain":false');
  });
  it('D-820, D-1137: a board without an archway gets a Tomb Entrance with the plate inside', () => {
    const l = [1, 2, 3].flatMap((k) => [1, 2].map((seed) => scene(`scn.sun-drowned-${k}`, { size: 2, seed, sec: 'sec.sun-drowned.ancient-tomb-entrance-hazard' }))), made = l.filter((t) => t.s.patches.some((p) => p.name === 'Tomb Entrance'));
    expect(l.every((t) => t.obj('plate'))).toBe(true); expect(made.length).toBeGreaterThan(0);
    for (const t of made) { const l4 = t.s.patches.filter((x) => x.name === 'Tomb Entrance').flatMap((x) => x.cells); expect(l4).toHaveLength(4); expect(l4).toContain(t.obj('plate').sq); }
  });
  it('Tier 5 Enhanced Shields (15105): no Artifact, and every result from 1 to 20 is taken', () => {
    const l = T.tables.get('tier-5-enhanced-shield-table')!.entries as { roll: [number, number]; item?: { e: string } }[], of = (n: number) => l.filter((x) => n >= x.roll[0] && n <= x.roll[1]).map((x) => x.item?.e);
    for (let n = 1; n <= 20; n++) expect(of(n)).toHaveLength(1); expect(of(17)).toEqual(['itm.gorgon-faced-wall-shield']); expect(l.some((x) => x.item?.e === 'itm.the-aegis')).toBe(false);
  });
});
