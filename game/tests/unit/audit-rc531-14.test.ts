// RC531 audit, job 14: the clauses that the 30 last wording fixes of RC531 (editorial/history/RC531.json, BOOK-xx) changed, in rule.4-5, the Sample
// Heroes, and the Pale City Scrying Shard with 10.5.10. Every expected result is worked out by hand from source/Heraldry_RC531.md; numbers in names are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { ready, table, type Table, type Who } from '../kit.ts';
import { grips } from '../../src/engine/legal.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';

beforeAll(async () => { await load('scn-pale-city-2', 'weather-2', 'sec-pale-city'); await ready('heroes'); });

const dis = (t: Table): string[] => (t.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis;
const basic = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'basic' } as never);
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 0, ...x });

describe('rule.4-5', () => {
  // RC531 1491 (BOOK-02): "Dodge and Parry each answer one damage instance." Block left the line: one Block of a whole use is one pool (1489, 5.5.1).
  it('rule.4-5 (1491): a Dodge answers one instance of an Arcane Salvo, and the other two strike', () => {
    const P = 'pow.arcane.arcane-salvo';
    const t = table({ rows: ['A...B'], who: { A: { plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 9, nrg: 30, rec: { powers: [P] } }, B: { plain: [0, 5, 0, 0], side: 1, hp: 60, luck: 0, ap: 1 } } } as never);
    // INT 0: each instance is 1d4 + 2 arcane. The first (1 + 2) is Dodged with 12 + 5; the second is 2 + 2, the third 3 + 2. B has 1 AP: one Dodge.
    t.start('A').say('react.dodge').dice([20, 15], [4, 1], [20, 12], [4, 2], [4, 3]).act(`power:${P}`, 'B', 'B', 'B');
    expect([t.left, 60 - t.u('B').hp, t.u('B').ap, t.evs('damage').length]).toEqual([0, 4 + 5, 0, 2]);
  });
});

/* ------------------------------------------------ Agile (3653) and Versatile (3669), as the sheets now print them */

const AGILE: [string, number, string][] = [
  ['ironscar', 16820, 'wpn.dagger'], ['sootfinger', 16928, 'wpn.rapier'], ['redhand', 17118, 'wpn.dagger'], ['cairnwrath', 17156, 'wpn.dagger'],
  ['galefletch', 17229, 'wpn.dagger'], ['furrowroot', 17381, 'wpn.sling'], ['gnawthought', 17457, 'wpn.dagger'], ['ashborn', 17496, 'wpn.dagger'],
  ['stormcrook', 17536, 'wpn.sling'], ['nightloom', 17608, 'wpn.rapier'], ['gildmirror', 17681, 'wpn.rapier'],
];
describe('Agile on the sheets', () => {
  for (const [h, line, e] of AGILE) {
    it(`hero.basic.${h} (${line}): Agile: the second attack of the activation with the Agile weapon has no Disadvantage, and the third has`, () => {
      const ranged = e === 'wpn.sling', t = basic([ranged ? 'A...B' : 'AB...'], { A: { hero: `hero.basic.${h}`, ap: 9 }, B: foe() }).start('A').free();
      const u = t.u('A'), i = u.items.findIndex((x) => x.e === e), g = grips(t.s, u).find((x) => x.h.main === i && Object.keys(x.h).length === 1);
      if (g) t.act('gear', { opts: [g.id] });
      const w = t.u('A').weapons.findIndex((x) => x.w === e), out: string[][] = [];
      // The Sling has Reload: it is reloaded for 1 AP before each attack after the first.
      for (let k = 0; k < 3; k++) { if (ranged && k) t.act(`reload:${w}`); t.act(`attack:${w}`, 'B'); out.push(dis(t)); }
      expect(out).toEqual([[], [], ['Multiple Attacks']]);
    });
  }
  for (const [h, line, n] of [['blackknife', 16891, 2], ['silkshade', 17572, 3]] as const) {
    it(`hero.basic.${h} (${line}): Agile: the first throw of the second Throwing Knife is the second attack with that entry, and has no Disadvantage`, () => {
      const t = basic(['A...B'], { A: { hero: `hero.basic.${h}`, ap: 9 }, B: foe() }).start('A').free();
      const w = t.u('A').weapons.findIndex((x) => x.w === 'wpn.throwing-knives'), out: string[][] = [];
      for (let k = 0; k < n; k++) { t.act(`attack:${w}:thrown`, 'B'); out.push(dis(t)); }
      // Each knife is thrown once in an activation: Blackknife has thrown both; the third knife of Silkshade is the third attack with the entry.
      expect(out).toEqual([[], [], ['Multiple Attacks']].slice(0, n));
      if (n === 2) expect(t.no(`attack:${w}:thrown`, 'B')).toBeTruthy();
    });
  }
  it('hero.basic.cairnwrath (17153): Versatile: with the other hand empty the Battleaxe attacks and Parries with 1d10, and beside the Dagger with 1d8', () => {
    const go = (dagger: boolean, d: number): number[] => {
      const t = basic(['AB...'], { A: { hero: 'hero.basic.cairnwrath', ap: 9 }, B: foe({ plain: [3, 0, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.mace', q: 1 }] } as never }) }).start('A').free();
      const u = t.u('A'), axe = u.items.findIndex((x) => x.e === 'wpn.battleaxe'), dg = u.items.findIndex((x) => x.e === 'wpn.dagger');
      if (dagger) t.act('gear', { opts: [grips(t.s, u).find((x) => x.h.main === axe && x.h.off === dg)!.id] });
      t.act('attack:0', 'B');
      const a = (t.evs('damage.roll').at(-1) as unknown as { dice: { d: number }[] }).dice[0].d;
      t.end();
      t.say('react.parry').start('B').act('attack:0', 'A');
      const p = (t.evs('parry').at(-1) as unknown as { dice: { d: number }[] }).dice[0].d;
      return [a, p, d];
    };
    expect([go(false, 10), go(true, 8)]).toEqual([[10, 10, 10], [8, 8, 8]]);
  });
});

/* ------------------------------------------------ the Scrying Shard, and when a Secondary Objective is completed */

describe('sec-pale-city, 10.5.10', () => {
  const SHARD = 'sec.pale-city.oracles-frozen-scrying-shard';
  // RC531 11719 (BOOK-28): "Secretly look at one face-down marker on the battlefield, if any, then return it face down. That party gains 2 × (2 + (4 × APL)) Coins."
  // RC531 14952 (BOOK-05): "A Secondary Objective is completed when the party first gains any reward that its entry prints, a Success payout included."
  it('sec.pale-city.oracles-frozen-scrying-shard (11719): with no face-down marker a success still pays 2 x (2 + 4) = 12 and cracks the shard', () => {
    const t: Scene = scene('scn.pale-city-3', { size: 2, sec: SHARD }).clear(true);
    // The adventure lays out face-down markers; take them all away.
    expect(t.s.objs.some((o) => o.secret !== undefined)).toBe(true);
    t.set((s) => { for (const o of s.objs) { delete o.secret; delete o.known; } for (const u of s.units) u.rules = []; });
    expect(secondaryDone(t.s, SHARD)).toBe(false);
    t.put('A1', 'scrying').start('A1').dice([20, 19]).act(t.way('scrying', 'gaze'));
    const paid = ((t.s.parties[0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === SHARD).reduce((n, c) => n + c.n, 0);
    expect([paid, t.s.objs.some((o) => o.key === 'scrying' && !o.gone), t.left, t.asked.some((q) => q.point === 'pick')]).toEqual([12, false, 0, false]);
  });
  it('rule.10-5-10 (14952): the Success payout of the Scrying Shard completes it', () => {
    const t: Scene = scene('scn.pale-city-3', { size: 2, sec: SHARD }).clear(true);
    t.set((s) => { for (const o of s.objs) { delete o.secret; delete o.known; } for (const u of s.units) u.rules = []; });
    t.put('A1', 'scrying').start('A1').dice([20, 19]).act(t.way('scrying', 'gaze'));
    expect(secondaryDone(t.s, SHARD)).toBe(true);
  });
});
