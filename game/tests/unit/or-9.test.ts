// The owner's settled rulings (docs/owner/open-rulings.md): the campaign, the errata from the readings, and sections 11 and 12. One short test for each reading that
// the build had otherwise. D-1037 is tested in camp-core, D-1043 in audit-camp-journeys, and D-1073 in camp-crew.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { openCampaign, type Campaign } from '../../src/campaign/index.ts';
import { rumours } from '../../src/campaign/rumours.ts';
import { contractFacts } from '../../src/campaign/town.ts';
import { emptyOcc, fallPlaces, gridOf } from '../../src/engine/geom.ts';
import { sum } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { TAG, type MapData } from '../../src/engine/types.ts';
import { qualityNo } from '../../src/setup/create.ts';
import { bloodSays } from '../../src/ui/acts.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openCampaign(db); });
const man = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });

describe('the campaign', () => {
  it('D-4: what a party does in the Town Phase is news when that phase ends', () => {
    const said = (c: Campaign): string => rumours(c, 0).map((x) => x.text).join(' ');
    const t = Camp.at('rival').dice([6, 1, 'Core Scenario'], [10, 5, 'Event']);
    t.run((k) => { k.die(1, k.c.parties[1].heroes[0].hero.id, 'Died in The Whispering Grove', 'rule.11-2-3.step-2-resolve-the-fallen'); });
    const set = (phase: string): string => { const c = structuredClone(t.c); c.phase = 'town'; c.log.at(-1)!.ph = phase as never; c.log.at(-1)!.adv = c.n = Math.max(1, c.n); return said(c); };
    expect(set('town')).not.toContain('died in'); expect(set('battle')).toContain('died in'); expect(set('town')).toContain('on the Roster of');
  });
  it('D-1068: a Group counts for the party that defeats its last Monster', () => {
    const c = Camp.at('rival').to('battle').c, s = structuredClone(new Camp(c).state());
    s.units = [...s.units.slice(0, 8), ...[8, 9].map((id) => ({ ...s.units[0], id, kind: 'monster', side: 2, group: 1, at: 'dead' }) as never)];
    s.groups = [{ n: 1, name: 'Goblins', units: [8, 9], awake: true }] as never; s.scen.$kills = { 8: 0, 9: 1 } as never; s.scen.$felled = { 1: 1 } as never;
    expect(contractFacts(c, s).map((x) => x.groups)).toEqual([0, 1]);
  });
  it('D-1080, as RC532 has it: Charge adds its damage to every attack after the 4" of the same activation', () => {
    // 15735: "If the Boar moved at least 4" in a straight line before this attack during the same activation, the attack deals an additional 3 damage".
    const nat = `nat:pet.wild-boar.attack`, t = table({ rows: ['H....B..'], who: { H: { hire: 'pet.wild-boar', ap: 4 }, B: man({ side: 1, hp: 40 }) } }).start('H').move(4, 0);
    const lost = (...more: [number, number][]): number => { const was = t.u('B').hp; t.dice([8, 5, 'Tusks'], ...more).act(nat, 'B'); return was - t.u('B').hp; };
    // The second attack of an activation rolls with Disadvantage: two dice.
    const a = lost(); expect([a, lost([8, 5])]).toEqual([9, 9]);
  });
  it('D-1052: "ignore the first" keeps the condition away, so that nothing begins and nothing ends', () => {
    C.addRule('fx.or-9.skip', 'fx.or-9.skip', { name: 'Quiet Stream', mods: [{ q: 'condSkip', once: 'adventure', if: "e('c') == 'burning'" }] });
    const t = table({ rows: ['A..B'], who: { A: man({ rules: ['fx.or-9.skip'] }), B: man({ side: 1 }) } }).start('A'), burn = (): boolean => { t.ev = []; t.run((g) => { addCond(g, g.s.units[t.id('A')], 'burning', {}); }); return t.u('A').cond.some((x) => x.c === 'burning'); };
    expect([burn(), t.evs('cond').length, t.evs('cond.end').length, burn()]).toEqual([false, 0, 0, true]);
  });
});

describe('sections 11 and 12, and the errata', () => {
  it('R-336: a fall ends on the nearest legal point no higher than the origin, the floor of a pit included', () => {
    const t = table({ rows: ['22o..'].concat(Array(4).fill('#####')), who: { A: man() } }), m: MapData = { ...t.s.map, elev: t.s.map.elev.slice() }, o = emptyOcc(m.w, m.h);
    for (let q = 0; q < m.elev.length; q++) if (m.tags[q] & TAG.pit) m.elev[q] = -4;
    o.who[3] = 9;
    expect(fallPlaces(gridOf(m), o, 3, 1, 2, 0).places).toEqual([2, 4]);
    o.who[2] = o.who[4] = 9; expect(fallPlaces(gridOf(m), o, 3, 1, 2, 0).places).toEqual([1, 5]); expect(fallPlaces(gridOf(m), o, 3, 1, 1, 0).places).not.toContain(1);
  });
  it('D-1133: the forecast of a Sorcery names the chance of a Critical Cast', () => {
    const t: Table = table({ rows: ['A..B'], who: { A: man(), B: man({ side: 1 }) } });
    expect(bloodSays(t.u('A'), { n: 1, p: 0.3, back: 0.05, crit: 0.05 })).toContain('<b>5%</b> for a <b>Critical Cast</b>'.replaceAll(/<\/?b>/g, '**'));
  });
  // RC532 7749: "A listed ranged attack extends the Monster's perception to that attack's range, for that attack only."
  it('Frostbow (9142): the White Court Archer shoots at 18"', () => {
    const t = table({ rows: ['M.................A'], who: { M: { m: 'mon.white-court-archer', spd: 0 }, A: man() } }).free().start('M');
    expect(t.last.filter((e) => e.t === 'attack').map((e) => e.name)).toEqual(['Frostbow']);
  });
  it('Enchanted armour (RC532 3833): only armour with an AD die', () => {
    const line = (a: { id: string }): number | undefined => { const q = db.qualities.all.find((x) => /^qual\.a\.enchanted-1/.test(x.id))!.id; return qualityNo(db, { e: a.id, qual: [q] }, q)?.line; };
    const l = db.armours.all.filter((a) => !/shield|buckler/i.test(a.id)); expect(l.some((a) => line(a) === 3833)).toBe(true); expect(l.some((a) => line(a) === undefined)).toBe(true);
  });
});
