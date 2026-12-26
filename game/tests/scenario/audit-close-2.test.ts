// The test that fails is red on purpose: it shows a finding.
// The second closing audit, on the boards of the scenarios: the Crumbling Ledge under the Potion of Levitation (13012, 13052, 4289), what a rule gives to a
// party whose Leader has fallen, and the panels of objectives that changed last.
import { beforeAll, describe, expect, it } from 'vitest';
import { inPit } from '../../src/engine/geom.ts';
import { C as K } from '../../src/engine/index.ts';
import { G2, on } from '../../src/engine/space.ts';
import { moved } from '../../src/engine/query.ts';
import { calls } from '../../src/scenarios/arrivals.ts';
import type { Op } from '../../src/engine/types.ts';
import { load, scene, type Scene } from './kit.ts';

const C = 'scn.undermarches-2', POTION = 'pot.t5.potion-of-levitation';
beforeAll(async () => { await load(); });

describe('close-audit-2 scn.undermarches-2.chasm-fall (13012, 13052, 4289): a failed Check of a Crumbling Ledge under the Potion of Levitation', () => {
  /** A1 on one end of a Crumbling Ledge of two squares or more, the potion drunk, and the Check failed. `to`: the square beside them on the same Ledge. */
  const failed = (): { t: Scene; to: number; dir: number } => {
    for (let seed = 1; seed < 12; seed++) {
      const t = scene(C, { size: 2, seed, rec: { A1: { items: [{ e: POTION, n: 1 }] as never } } }).clear(true) as Scene, f = t.s.map.features.find((x) => x.sem?.includes('crumbling-ledge') && x.cells.some((q) => x.cells.includes(q + 1)));
      if (!f) continue;
      const from = f.cells.find((q) => f.cells.includes(q + 1))!;
      t.set((s) => { for (const u of s.units) if (u.side !== 0) u.at = 'gone'; });
      t.put('A1', from); if (t.u('A1').sq !== from) continue;
      t.start('A1').act('item:0'); t.dice([20, 1], [20, 1]); t.end(); t.dice(); t.free();
      expect(on(t.u('A1'))).toBe(true);
      return { t, to: from + 1, dir: 2 };
    }
    throw new Error('no such Ledge');
  };
  it('falls at the end of the round, also when something has moved them to another square of that same Ledge', () => {
    const { t, to, dir } = failed();
    t.run((g) => g.push('forced', { u: t.id('A1'), k: 'slide', d: 1, by: -1, sid: -1, dir }));
    expect([t.u('A1').sq, on(t.u('A1')), inPit(G2(t.s), to, 1)]).toEqual([to, true, false]);
    t.round(); expect(on(t.u('A1'))).toBe(false);
  });
  it('is lost with the carried Survey Map at that moment, and not before', () => {
    const { t } = failed(), map = t.obj('map');
    t.set((s) => { const o = s.objs[map.id], u = s.units[t.id('A1')]; o.held = u.id; o.sq = -1; u.carry = [o.id]; });
    expect(t.s.objs[map.id].gone).toBeFalsy(); t.round();
    expect([on(t.u('A1')), !!t.s.objs[map.id].gone]).toEqual([false, true]);
  });
});

describe('close-audit-2: what a rule gives to a party whose Leader has fallen (2024)', () => {
  const G = 'scn.greenmark-1', XX = 'fx.close2.gift';
  // 2024: whoever has fallen or left stays the Party Leader, and the controller goes on choosing for the side.
  for (const lead of ['here', 'dead', 'escaped', 'none']) it(`its choices are asked, its Heroes and enemies can be named, and it gains, with a Leader who is: ${lead}`, () => {
    for (const side of [0, 1]) {
      const t = scene(G, { mode: 'pvpve', size: 3 }).clear(true) as Scene, p = t.s.parties[side]!, was = t.coins(side as 0);
      t.set((s) => { if (lead === 'none') s.parties[side]!.leader = -1; else if (lead !== 'here') { const u = s.units[p.leader]; u.at = lead as 'dead'; if (lead === 'dead') u.hp = 0; } moved(s); });
      const here = (k: number): number[] => t.s.parties[k]!.heroes.filter((i) => on(t.s.units[i])).sort((a, b) => a - b), who = `${side} ${lead}`;
      const seen: number[][] = []; t.stop = true;
      t.ops('', [{ op: 'party', side: String(side), do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero && tgt.hp > 0' }, as: 'own', title: 'Own' },
        { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: 'tgt.hero && tgt.hp > 0' }, as: 'foe', title: 'Foe' },
        { op: 'grant', to: '$own', until: 'adventure', rule: { name: XX, mods: [{ q: 'checkAdv' }] } },
        { op: 'choose', title: 'Which reward?', opts: [{ label: 'Nothing', do: [] }, { label: 'Coins', do: [{ op: 'coins', n: '2' }] }] },
      ] }] as unknown as Op[]);
      for (let i = 0; i < 3; i++) {
        expect(t.ask?.side, `${who}, question ${i + 1}`).toBe(side);
        seen.push(t.ask!.options.map((o) => o.u ?? -1).sort((a, b) => a - b));
        t.answer(i < 2 ? t.ask!.options[0].id : t.ask!.options.find((o) => o.label === 'Coins')!.id);
      }
      expect(seen.slice(0, 2), who).toEqual([here(side), here(1 - side)]);
      expect(t.coins(side as 0) - was, who).toBe(2);
      expect(t.s.units.filter((u) => u.rules.some((r) => K.rules.get(r.r)?.name === XX)).map((u) => u.side), who).toEqual([side]);
    }
  });
});

describe('close-audit-2: the panels of objectives', () => {
  const row = (t: Scene, label: string) => t.j.def.judge.progress!(t.j).find((x) => x.label === label);
  it('scn.greenmark-1 (12037): alone, the dead Boar is one step, and the Pelt another, which is done only when it has left', () => {
    const t = scene('scn.greenmark-1', { size: 2 }).clear() as Scene; t.fell('boar', 'A1');
    expect(row(t, 'The Boar is defeated')).toMatchObject({ n: 1, of: 1 }); expect(row(t, 'The Pelt is extracted')).toMatchObject({ n: 0, of: 1 });
    t.use('A1', 'pelt'); expect(row(t, 'The Pelt is extracted')).toMatchObject({ n: 0 }); t.leave('A1');
    expect(row(t, 'The Pelt is extracted')).toMatchObject({ n: 1 }); expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.greenmark-1 (12083): between two parties nobody is told of the Pelt as a step of their own', () => {
    const t = scene('scn.greenmark-1', { mode: 'pvpve', size: 2 }).clear() as Scene;
    expect(row(t, 'The Pelt is extracted')).toBeUndefined();
  });
  it('scn.mire-3 (14391, 14460): defeating a Wandering Mire Titan of the random table ends nothing', () => {
    const t = scene('scn.mire-3', { size: 2 }).clear() as Scene;
    t.set((s) => { const u = s.units[t.id('titan')], c = structuredClone(u); c.id = s.units.length; c.name = calls(s, 'mon.mire-titan'); c.key = 'mon.mire-titan'; c.mon = { ...c.mon!, m: 'mon.mire-titan' }; c.x = {}; c.sq = 2; c.group = s.groups.length + 1; s.units.push(c); s.groups.push({ ...structuredClone(s.groups[u.group - 1]), n: c.group, name: c.name, units: [c.id] }); moved(s); });
    const other = t.s.units.filter((u) => /Wandering Mire Titan/.test(u.name));
    expect(other).toHaveLength(1); expect(t.u('titan').name).toBe('Mire Titan');
    t.hurt(other[0].name, 'A1', 999).judge(); expect(t.end_).toBeNull(); expect(row(t, 'The Mire Titan is defeated')).toMatchObject({ n: 0 });
  });
  it('scn.greenmark-5 (12323, 12379): the other party has taken the Satchel out, and the step is done for the board, with the win theirs', () => {
    const t = scene('scn.greenmark-5', { mode: 'pvpve', size: 2 }).clear() as Scene, label = 'The Emissary or the Satchel is extracted';
    expect(row(t, label)).toMatchObject({ n: 0, of: 1 });
    t.set((s) => { s.objs.push({ id: s.objs.length, kind: 'satchel', key: 'satchel', name: 'Diplomatic Satchel', sq: -1, held: -1, gone: true, owner: 1, x: { out: 1 } } as never); }).judge();
    expect(row(t, label)).toMatchObject({ n: 1 }); expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('scn.undermarches-1 (12942) and scn.undermarches-3 (13078): between two parties every Node and Vein stays an open step, however many are out', () => {
    for (const [id, kind, label] of [['scn.undermarches-1', 'cluster', 'Crystal Nodes harvested'], ['scn.undermarches-3', 'gem', 'Gemstone Clusters mined']]) {
      const t = scene(id, { mode: 'pvpve', size: 4 }).clear(true) as Scene, of = row(t, label)!.of!;
      t.set((s) => { for (let i = 0; i < of - 1; i++) s.objs.push({ id: s.objs.length, kind, key: `x${i}`, name: 'Cluster', sq: -1, held: -1, gone: true, owner: 0, x: { out: 1 } } as never); });
      expect(row(t, label)!.of, id).toBe(of); expect(of).toBeGreaterThan(1);
    }
  });
  it('scn.pale-city-3 (13550): alone, the Heirlooms and the Heroes are what is asked for, with half of each rounded up', () => {
    for (const size of [1, 2, 3, 4]) {
      const t = scene('scn.pale-city-3', { size }).clear(true) as Scene, l = t.j.def.judge.progress!(t.j), open = l.filter((x) => x.of !== undefined);
      expect(open.map((x) => x.label)).toEqual(['Heirlooms extracted', 'Heroes extracted']);
      expect(open[1].of).toBe(Math.ceil(size / 2)); expect(l.find((x) => x.label === 'Sarcophagi opened')).toMatchObject({ n: 0 });
    }
  });
  it('scn.greenmark-3.bandit-reinforcements (12223): with a fallen Leader, a Hero who is there is asked for the edge, and nobody is asked for a Captain at half of their HP', () => {
    for (const half of [false, true]) {
      const t = scene('scn.greenmark-3', { mode: 'pvpve', size: 2 }) as Scene, cap = t.s.units.find((u) => /captain/i.test(u.name))!, p = t.s.parties[1]!; t.stop = true;
      t.set((s) => { s.scen.winner = 0; s.round = 3; const l = s.units[p.leader]; l.at = 'dead'; l.hp = 0; const u = s.units[cap.id]; u.at = 'in'; u.sq = 17 * s.map.w + 17; if (half) u.hp = Math.floor(u.hpMax / 2); moved(s); }).fire('roundEnd');
      if (half) { expect(t.ask?.title ?? '').not.toMatch(/edge/); continue; }
      expect(t.ask!.title).toMatch(/edge/); expect([t.ask!.side, on(t.s.units[t.ask!.u!])]).toEqual([1, true]); expect(p.heroes).toContain(t.ask!.u);
    }
  });
  it('scn.sun-drowned-3 (13965): alone, at every Party Size half of the Royal Sarcophagi that were placed, rounded up, are asked for', () => {
    for (const size of [1, 2, 3, 4]) {
      const t = scene('scn.sun-drowned-3', { size }).clear(true) as Scene, placed = t.s.objs.filter((o) => /Royal Sarcophagus/.test(o.name)).length;
      expect(placed).toBeGreaterThan(0); expect(row(t, 'Sarcophagi looted')).toMatchObject({ n: 0, of: Math.ceil(placed / 2) }); expect(row(t, 'Sarcophagus loot brought out')).toMatchObject({ n: 0, of: Math.ceil(placed / 2) });
    }
  });
});
