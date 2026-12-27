// The audit of Salttide's Reckoning (14545) and The Serpent's Sunken Hoard (14627). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { table, type Table } from '../kit.ts';
import { addCond, endCond } from '../../src/engine/unit.ts';
import { ctx, d20 } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/index.ts';
import { TAG } from '../../src/engine/types.ts';
import { reinforce } from '../../src/scenarios/arrivals.ts';

const M5 = 'scn.mire-5', M6 = 'scn.mire-6', SAL = 'mon.edrava-salttide', SERP = 'mon.great-swamp-serpent', HOARD = `${M6}.retrieving-hoard`;
beforeAll(async () => { await load('scn-mire-3'); if (!C.rules.has('fx.test.still')) C.addRule('fx.test.still', 'fx.test.still', { name: 'No Steps', mods: [{ q: 'noAiSteps' }] }); if (!C.rules.has('fx.test.proof')) C.addRule('fx.test.proof', 'fx.test.proof', { name: 'Proof', mods: [{ q: 'immune', v: 'necrotic' }] }); });

const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const plain = { plain: [0, 0, 0, 0] };
const hero = { plain: [0, 0, 0, 0], hp: 60 };
const rivals = (o: object = {}): Scene => { for (let seed = 1; seed < 30; seed++) { const t = scene(M5, { mode: 'pvpve', seed, ...o }); if ((t.s.scen.roles as string[])[0] === 'Cursebreakers') return t.clear(); } throw new Error('no seed'); };
const round = (t: Scene, n: number): Scene => t.set((s) => { s.round = n; });
const effigies = (t: Scene) => t.j.objs('effigy');
const smash = (t: Scene, i: number, by: string): Scene => t.hurt(effigies(t)[i].body![0] as never, by, 99).judge();
const open = (n = 20, h = 12): string[] => Array.from({ length: h }, () => '.'.repeat(n));
const put = (rows: string[], l: Record<string, [number, number]>): string[] => { const r = rows.map((x) => x.split('')); for (const k in l) r[l[k][1]][l[k][0]] = k; return r.map((x) => x.join('')); };
const field = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { S: { m: SAL }, ...who } } as never);
const den = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { W: { m: SERP }, ...who } } as never);
const noSteps = (t: Table): Table => t.set((s) => { s.global.push({ r: 'fx.test.still', id: s.nextId++, own: -1 }); });
const serpents = (t: Scene) => t.s.units.filter((u) => u.key === SERP && u.at === 'in');
const near = (t: Scene, who: string): Scene => t.put(who, 'hc1').run((g) => g.fire('moveEnd', { u: t.id(who), e: {} }));

describe('scn.mire-5, audited', () => {
  it('scn.mire-5 (14621): a Pact made after the ritual completed wins nothing', () => {
    const t = round(rivals(), 7).round();
    expect(t.s.scen.ritualDone).toBe(1);
    t.set((s) => { s.scen.pact = 1; }).judge();
    expect(t.end_).toBeNull();
    t.ops('A1', [{ op: 'coins', n: 5, kind: 'loot' }]).round();
    expect(t.end_).toMatchObject({ winner: 0, why: 'Round 8 is over.' });
  });
  it('scn.mire-5.curse-ritual (14608): the Pact broken in Round 7 completes the ritual for nobody', () => {
    const t = round(rivals(), 7).set((s) => { s.scen.pact = 1; });
    t.hurt('sal', 'B1', 1).round();
    expect([t.s.scen.ritualDone, t.end_]).toEqual([1, null]);
  });
  it('scn.mire-5 (14551): until the ritual the Usurpers want to stand by Salttide, not to kill them', () => {
    const t = rivals(), g = () => t.j.def.goals!(t.j, 1), sal = t.u('sal');
    expect(g().some((x) => x.k === 'kill' && x.u === sal.id)).toBe(false);
    expect(g()).toContainEqual({ k: 'hold', sq: sal.sq, worth: 4 * t.j.coin });
    round(t, 8);
    expect(g().some((x) => x.k === 'kill' && x.u === sal.id)).toBe(true);
  });
  it('scn.mire-5.cursed-effigies (14610): 6" reaches, 6.5" does not, a Monster is no Hero, and who is Knocked Out still is one', () => {
    const t = scene(M5, { size: 1 }).clear(), e = effigies(t)[0].sq;
    const at = (d: number): number => { for (let q = 0; q < 36 * 36; q++) if (t.gap(q, e) === d && t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 1.5)) return q; throw new Error('none'); };
    t.put('A1', at(6.5)).fire('roundStart');
    expect(has(t, 'A1', 'cursed')).toBe(false);
    t.put('A1', at(6)).set((s) => { s.units[t.id('A1')].hp = 0; }).fire('roundStart');
    expect(has(t, 'A1', 'cursed')).toBe(true);
    expect(has(t, 'sal', 'cursed')).toBe(false);
  });
  it('scn.mire-5.cursed-effigies (14610): three broken Effigies never make Salttide take more than the damage', () => {
    const t = rivals();
    for (let i = 0; i < 3; i++) t.hurt(effigies(t)[i].body![0] as never, 'B1', 99);
    const was = t.u('sal').hp;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '5', type: 'blunt' }], { x: t.id('sal') });
    expect(was - t.u('sal').hp).toBe(5);
  });
  it('scn.mire-5.scenario-minions (14606): the two Crocodiles are Skirmishers, and stay two with 4 Heroes', () => {
    expect(scene(M5, { size: 4 }).clear().s.units.filter((u) => u.key === 'mon.crocodile' && u.at === 'in')).toHaveLength(2);
  });
  it('scn.mire-5.salttides-pact (14612): an ineffective blow is no damage, and the Pact needs a living Hero of Party B in solo play too', () => {
    const t = round(rivals(), 5).set((s) => { s.scen.pact = 1; s.units[s.units.find((u) => u.key === SAL)!.id].av = 50; });
    t.ops('B1', [{ op: 'damage', to: '$x', roll: '3', type: 'blunt' }], { x: t.id('sal') });
    expect(t.s.scen.pact).toBe(1);
    const p = round(scene(M5).clear(), 5);
    p.put('A1', 'sal').start('A1');
    expect(p.no(`ability:${M5}.salttides-pact#act.pact@${p.id('sal')}`)).not.toBeNull();
  });
  it('scn.mire-5.claiming-salttides-counting-stone (14614): Salttide defeated by a hazard leaves the Stone as well, and only one', () => {
    const t = rivals().fell('sal');
    expect(t.s.objs.filter((o) => o.key === 'stone' && !o.gone)).toHaveLength(1);
  });
});

describe('mon.edrava-salttide, audited', () => {
  it('mon.edrava-salttide (14574): the Boss Deployment field makes no Boss (10.6.7)', () => { expect(!!scene(M5).u('sal').mon!.boss).toBe(false); });
  it('mon.edrava-salttide.target-priority (14582): with Party B alone in sight under the Pact, nobody is attacked', () => {
    const t = field(['SB..........'], { B: { ...plain, side: 1 } }).set((s) => { s.scen.roles = ['Cursebreakers', 'Power Usurpers']; s.scen.pact = 1; });
    t.free().start('S');
    expect([t.u('B').hp, t.s.zones.length]).toEqual([20, 0]);
  });
  it('mon.edrava-salttide.powercasting (14584): a cloud rather than roots though both would do, and 5" apart is too far for one cloud', () => {
    const t = field(put(open(), { S: [0, 5], A: [4, 5], B: [9, 5] }), { A: plain, B: plain }).dice([20, 20]).start('S');
    expect([t.s.zones.map((z) => z.name), t.left]).toEqual([['Grasping Roots'], 0]);
    const u = field(put(open(), { S: [0, 5], A: [4, 5], B: [7, 5] }), { A: plain, B: plain }).start('S');
    expect(u.s.zones.map((z) => z.name)).toEqual(['Salttide Cloud']);
  });
  it('mon.edrava-salttide.powercasting (14584): 8" is near enough, and 8.5" is not', () => {
    const at = (x: number, y: number): number => field(put(open(), { S: [0, 0], A: [x, y] }), { A: plain }).free().start('S').s.zones.length;
    expect(at(8, 0)).toBe(1);
    expect(at(8, 1)).toBe(0);
  });
  it('mon.edrava-salttide.staff-of-mires (14587): APL 6 adds 3', () => {
    const t = noSteps(table({ rows: ['SA'], apl: 6, who: { S: { m: SAL }, A: { ...plain, hp: 20 } } } as never)).set((s) => { s.apl = 6; }).dice([8, 5]).start('S');
    expect(20 - t.u('A').hp).toBe(8);
  });
  it('mon.edrava-salttide.curse-bolt (14588): no damage, no Check', () => {
    const t = noSteps(field(['S.....A'], { A: { ...plain, rules: ['fx.test.proof'] } })).dice([8, 8], [8, 1]).start('S');
    expect([t.u('A').hp, has(t, 'A', 'weakened'), t.left]).toEqual([20, false, 0]);
  });
  it('mon.edrava-salttide.undead (14592): Immune to the condition (7772), and not to poison damage', () => {
    const t = scene(M5).clear(), was = t.u('sal').hp;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '9', type: 'poison' }], { x: t.id('sal') });
    expect(was - t.u('sal').hp).toBe(9);
    t.run((g) => addCond(g, t.u('sal'), 'poisoned', { d: 6 } as never));
    expect(has(t, 'sal', 'poisoned')).toBe(false);
  });
  it('mon.edrava-salttide.summon-bog-minions (14593): not before the Recharge, and Minion Swarm adds one', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 5; seed++) {
      const t = scene(M5, { size: 4, seed }).clear();
      const bog = () => t.s.units.filter((u) => (u.key === 'mon.bogling' || u.key === 'mon.zombie') && u.at === 'in').length;
      const act = (): void => { t.set((s) => { const u = s.units[t.id('sal')]; u.at = 'in'; u.ap = u.apMax; u.acted = false; u.hp = u.hpMax >> 1; }).start('sal'); if (t.s.ask?.point === 'act') t.end(); };
      for (const w of ['A1', 'A2', 'A3', 'A4']) t.put(w, 0);
      act();
      let n = bog();
      expect([2, 3]).toContain(n);
      // The Recharge die: only a 5 or a 6 brings more, and never more than 6 stand.
      for (let i = 0; i < 12 && n < 6; i++) {
        // 14812: no more than two reinforcement events in one Monster Phase, and 7644: once a round. Each of these stands for a new round.
        t.set((x) => { delete x.scen.$sent; x.units[t.id('sal')].used = {}; });
        act();
        const d = t.last.filter((e) => e.t === 'roll' && JSON.stringify(e).includes('Recharge')).map((e) => (e as unknown as { r: number }).r);
        expect(d).toHaveLength(1);
        expect(bog() > n).toBe(d[0] >= 5);
        seen.add(d[0] >= 5); n = bog();
        expect(n).toBeLessThanOrEqual(6);
      }
    }
    expect(seen.size).toBe(2);
  });
  it('mon.edrava-salttide.aura-of-misfortune (14594): 17 stands, and Salttide\'s own allies are spared', () => {
    const go = (who: string, die: number): [number, number] => {
      const f = field(put(open(10, 3), { S: [0, 0], A: [2, 0], G: [0, 2] }), { A: plain, G: { m: 'mon.bogling' } });
      let n = 0;
      f.start('A').dice([20, die]).run((g) => { n = d20(g, f.id(who), 'test'); });
      return [n, f.left];
    };
    expect(go('A', 17)).toEqual([17, 0]);
    expect(go('G', 19)).toEqual([19, 0]);
  });
});

describe('scn.mire-6, audited', () => {
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): six Groups keep the Serpent below for now, and the next Hero who comes near calls them', () => {
    const t = scene(M6, { size: 2 }).clear();
    t.run((g) => { for (let i = 0; i < 6; i++) reinforce(g, { key: `x${i}`, units: [{ m: 'mon.bogling', n: 1 }], sq: i * 5 }); });
    near(t, 'A1');
    expect(serpents(t)).toHaveLength(0);
    t.clear(true);
    near(t, 'A2');
    expect(serpents(t)).toHaveLength(1);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): a Monster near the pool calls nobody, and a Hero who is pushed there does', () => {
    const t = scene(M6, { size: 1 }).clear();
    t.run((g) => { reinforce(g, { key: 'x', units: [{ m: 'mon.bogling', n: 1 }], sq: t.cells('hc1')[0] }); });
    expect(serpents(t)).toHaveLength(0);
    t.put('A1', 'hc1').run((g) => g.fire('forcedEnd', { u: t.id('A1'), e: {} }));
    expect(serpents(t)).toHaveLength(1);
    expect(serpents(t)[0].mon!.boss ?? false).toBe(false);
  });
  it('scn.mire-6.retrieving-hoard (14685): with less than 3 AP nobody hauls, and Treasure in items is banked at list price', () => {
    let items = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M6, { mode: 'pvpve', seed, size: 1 }).clear(), k = t.j.objs('hoard')[0].key;
      t.put('A1', k).set((s) => { s.units[t.id('A1')].ap = 2; }).start('A1');
      expect(t.no(t.way(k))).toMatch(/AP/);
      t.end();
      for (let n = 0; n < 40 && !t.j.objs('hoard')[0].gone; n++) { t.put('A1', k).set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; }).start('A1').act(t.way(k)); if (t.s.ask?.point === 'act') t.end(); }
      const l = t.s.parties[0]!.coins as { ent?: string; banked: boolean; n: number; worth?: number; items?: unknown[] }[];
      expect(l.every((c) => c.banked && c.ent === HOARD)).toBe(true);
      expect(t.j.def.judge.total!(t.j, 0)).toBe(l.reduce((n, c) => n + c.n + (c.worth ?? 0), 0));
      if (l.some((c) => c.items?.length)) { items++; expect(l.find((c) => c.items?.length)!.worth).toBeGreaterThan(0); }
    }
    expect(items).toBeGreaterThan(0);
  });
});

describe('scn.mire-6, its endings audited', () => {
  it('scn.mire-6 (14691): with one Chest retrieved, neither other Coins nor the killing blow outweigh it', () => {
    const t = near(scene(M6, { mode: 'pvpve' }).clear(), 'A1');
    t.set((s) => { const o = s.objs.find((x) => x.kind === 'hoard')!; o.gone = true; (s.parties[0]!.coins as object[]).push({ n: 1, why: 'x', banked: true, kind: 'loot', ent: HOARD }); });
    (t as unknown as { names: Record<string, number> }).names.W = serpents(t)[0].id;
    t.ops('B1', [{ op: 'coins', n: 50, kind: 'loot' }]).fell('W', 'B1').judge();
    expect(t.end_).toBeNull();
    round(t, 8).round();
    expect(t.end_).toMatchObject({ winner: 0 });
    // 14692: 2 x (2 + 4 x 1), once.
    expect((t.s.parties[1]!.coins as { why: string; n: number }[]).filter((c) => c.why.startsWith('Killing blow')).map((c) => c.n)).toEqual([12]);
  });
  it('mon.great-swamp-serpent (14655): 1 Hero at APL 8 meets 35 HP, AV 6, LVL 10 at most, and 136 Coins', () => {
    const u = serpents(near(scene(M6, { size: 1, lvl: 8 }).clear(), 'A1'))[0];
    expect([u.hpMax, u.av, u.lvl, u.mon!.cv]).toEqual([35, 6, 10, 136]);
  });
  it('mon.great-swamp-serpent.target-priority (14659): 1" from the pool counts, a diagonal neighbour too (2.6, owner), and 2" does not', () => {
    const t = near(scene(M6, { size: 2 }).clear(), 'A1'), W = serpents(t)[0].id;
    (t as unknown as { names: Record<string, number> }).names.W = W;
    const at = (d: number, far: boolean): number => { const l = [...Array(36 * 36).keys()].filter((q) => t.gap(q, 'sinkhole') === d && t.s.map.type[q] === 0).sort((x, y) => t.gap(x, t.u('W').sq) - t.gap(y, t.u('W').sq)); return l[far ? l.length - 1 : 0]; };
    t.put('A1', at(2, false)).put('A2', at(1.5, true)).start('W');
    expect(t.u('W').mon!.primary).toBe(t.id('A2'));
  });
});

describe('mon.great-swamp-serpent, audited', () => {
  it('mon.great-swamp-serpent.vicious-coils (14671): Disadvantage for the DEX Check too, and also when the Serpent is far away', () => {
    const t = den(put(open(12, 6), { W: [0, 0], A: [2, 0] }), { A: { plain: [0, 3, 0, 0], hp: 60 } }).dice([12, 12], [12, 3]).start('W');
    t.free().end().set((s) => { s.units[t.id('A')].sq = 11; }).start('A');
    const way = `ability:${t.u('A').rules.find((r) => r.r.includes('crushing-bite'))!.r}#act.escape`;
    t.dice([20, 2], [20, 19]).act(way);
    expect([has(t, 'A', 'immobilized'), t.left]).toEqual([true, 0]);
  });
  const bitten = (rows: string[], who: Record<string, unknown> = {}): Table => { const t = den(rows, { A: hero, ...who }).dice([12, 12], [12, 3]).start('W'); t.free().end().round(); return t; };
  it('mon.great-swamp-serpent.constrict (14661): a held enemy who is not the Primary Target is crushed too, although Tail Lash pushes them first', () => {
    const t = bitten(put(open(12, 8), { W: [4, 4], A: [6, 4] }));
    expect(has(t, 'A', 'immobilized')).toBe(true);
    // Somebody else is now the weaker Engaged enemy: a new Primary Target.
    const u = den(put(open(12, 8), { W: [4, 4], A: [6, 4], B: [3, 4] }), { A: hero, B: { ...hero, hp: 60 } });
    u.set((s) => { s.units[u.id('A')].hp = 50; }).dice([8, 1, 'Tail Lash'], [12, 12, 'Crushing Bite'], [12, 3]).start('W');
    expect(has(u, 'A', 'immobilized')).toBe(true);
    u.free().end().round();
    const w = u.s.map.w, W = u.u('W');
    u.set((s) => { const a = s.units[u.id('A')], b = s.units[u.id('B')]; a.hp = 60; b.hp = 5; a.sq = W.sq + 2; b.sq = W.sq + 2 * w; });
    // Tail Lash 1d8, then the 2d6 + 1 of Constrict.
    u.dice([8, 2, 'Tail Lash'], [6, 3, 'Constrict'], [6, 4, 'Constrict']).start('W');
    expect([60 - u.u('A').hp, u.left]).toEqual([10, 0]);
    expect(u.u('W').mon!.primary).toBe(u.id('B'));
    expect(has(u, 'A', 'immobilized')).toBe(false);
    // It ends the activation: no Bite at the Primary Target.
    expect(u.u('B').hp).toBe(5);
  });
  it('mon.great-swamp-serpent.constrict (14661): no Check covers it, so it can be Dodged (5.5.2)', () => {
    const t = bitten(['W.A', '...']);
    t.set((s) => { s.units[t.id('A')].ap = 3; }).say('react.dodge').dice([6, 4], [6, 5], [20, 20]);
    const hp = t.u('A').hp;
    t.start('W');
    expect(t.u('A').hp).toBe(hp);
  });
  it('mon.great-swamp-serpent.crushing-bite (14664): freed by a cure, they are not crushed afterwards', () => {
    const t = bitten(['W.A', '...']);
    C.addProg('fx.audit.u#do', 'fx.audit.u', [{ op: 'uncond', to: 'self', c: 'negative' }]);
    const a = t.id('A');
    t.run((g) => g.push('prog', { ps: [{ p: 'fx.audit.u#do', i: 0 }], c: ctx({ self: a, tgt: a, by: a, own: a, ent: 'fx.audit.u' }) } as never));
    expect([has(t, 'A', 'immobilized'), t.u('A').x?.grip]).toEqual([false, undefined]);
    expect(t.u('A').rules.some((r) => r.r.includes('crushing-bite'))).toBe(false);
    const hp = t.u('A').hp;
    t.dice([12, 2]).start('W');
    expect(hp - t.u('A').hp).toBe(3);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): 3" reaches, 3.5" does not, and a Dodge saves from the damage and the Push', () => {
    const go = (x: number, y: number, dodge = false): [number, boolean] => {
      const t = den(put(open(14, 12), { W: [4, 4], A: [6, 4], B: [x, y] }), { A: { ...hero, hp: 10 }, B: hero }), at = t.u('B').sq;
      if (dodge) t.set((s) => { s.units[t.id('B')].ap = 3; }).say('react.dodge').dice([8, 5], [20, 20], [12, 2]); else t.free();
      t.start('W');
      return [60 - t.u('B').hp, t.u('B').sq !== at];
    };
    expect(go(4, 8)[1]).toBe(true);
    expect(go(3, 8)[1]).toBe(false);
    expect(go(4, 8, true)).toEqual([0, false]);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): the Primary Target alone within 3" brings no roll', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 2]).start('W');
    expect([60 - t.u('A').hp, t.left]).toEqual([3, 0]);
  });
  it("mon.great-swamp-serpent.serpents-fury (14672): a Critical Hit then asks both, and a success against poison leaves the coils", () => {
    const t = den(['W.A', '...'], { A: hero });
    t.set((s) => { s.units[t.id('W')].hp = 1; }).dice([12, 12], [12, 1], [20, 20]).start('W');
    expect([has(t, 'A', 'immobilized'), has(t, 'A', 'poisoned'), t.left]).toEqual([true, false, 0]);
  });
  it('mon.great-swamp-serpent.amphibious (14668): 8" through Deep Water, and 4" on land', () => {
    const go = (c: string): number => { const t = den([`W${c.repeat(11)}A`, c.repeat(13)], { A: hero }).free().start('W'); return t.u('W').sq % t.s.map.w; };
    expect([go('='), go('.')]).toEqual([8, 4]);
  });
});

/* ------------------------------------------------------------ The closing audit of the corrections */

const flipped = (): Scene => { for (let seed = 1; seed < 30; seed++) { const t = scene(M5, { mode: 'pvpve', seed }); if ((t.s.scen.roles as string[])[0] !== 'Cursebreakers') return t.clear(); } throw new Error('no seed'); };
/** A is held by the Bite of the activation before, and B stands by. */
const coiled = (rows: string[], who: Record<string, unknown> = {}): Table => {
  const t = den(rows, { A: hero, ...who }).dice([12, 12], [12, 3]).start('W');
  expect(has(t, 'A', 'immobilized')).toBe(true);
  t.free().end().round();
  return t;
};

describe('scn-mire-3, closed', () => {
  it('scn.mire-5 (14621): with the roles the other way round, the party with the Pact wins as the ritual completes, and not before', () => {
    const t = round(flipped(), 6).set((s) => { s.scen.pact = 1; }).round();
    expect(t.end_).toBeNull();
    round(t, 7).round();
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.mire-5 (14596): both Crocodiles start in the water beside the Ritual Island, with no part of their Large bodies on it', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M5, { seed, mode: seed % 2 ? 'pve' : 'pvpve', size: 1 + (seed % 4) }).clear(), w = t.s.map.w, isl = t.cells('isl');
      const g = t.s.groups[t.u('sal').group - 1], l = g.units.map((i) => t.s.units[i]).filter((u) => u.key === 'mon.crocodile');
      expect(l).toHaveLength(2);
      for (const u of l) {
        const body = [u.sq, u.sq + 1, u.sq + w, u.sq + w + 1];
        expect(body.map((q) => [t.s.map.tags[q] & TAG.shallow, isl.includes(q)]), `seed ${seed}`).toEqual(body.map(() => [TAG.shallow, false]));
        expect(Math.min(...body.map((q) => t.gap(q, 'isl')))).toBeLessThanOrEqual(1.5);
      }
    }
  });
  it('scn.mire-5 (14621): the Pact wins nothing when a majority of the Effigies does not remain, whoever broke them', () => {
    const t = round(rivals(), 7).set((s) => { s.scen.pact = 1; });
    smash(smash(t, 0, 'B1'), 1, 'B1').round();
    expect([t.s.scen.ritualDone, t.end_]).toEqual([undefined, null]);
  });
  it('scn.mire-5 (14551): once the ritual cannot complete, the Usurpers no longer spare Salttide', () => {
    const t = rivals(), kills = () => t.j.def.goals!(t.j, 1).some((x) => x.k === 'kill' && x.u === t.u('sal').id);
    smash(t, 0, 'B1');
    expect(kills()).toBe(false);
    smash(t, 1, 'B1');
    expect(kills()).toBe(true);
  });
  it('mon.great-swamp-serpent.constrict (14661): nobody is Engaged with who is Knocked Out (1475), so the held Hero at 0 HP is not crushed', () => {
    const t = coiled(put(open(12, 8), { W: [4, 4], A: [6, 4], B: [11, 0] }), { B: hero });
    t.set((s) => { const a = s.units[t.id('A')], b = s.units[t.id('B')]; a.hp = 0; if (!a.cond.some((x) => x.c === 'immobilized')) a.cond.push({ c: 'immobilized' } as never); b.sq = s.units[t.id('W')].sq - 1; }).start('W');
    expect(t.evs('roll').filter((e) => JSON.stringify(e).includes('Constrict'))).toHaveLength(0);
  });
  it('mon.great-swamp-serpent.constrict (14661): a Bite that could not Immobilize holds nobody, whatever Immobilizes them later', () => {
    C.addRule('fx.test.free', 'fx.test.free', { name: 'Free', mods: [{ q: 'condImmune', v: 'immobilized' }] });
    const t = den(['W.A', '...'], { A: { ...hero, rules: ['fx.test.free'] } }).dice([12, 12], [12, 3]).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(false);
    t.free().end().round();
    t.set((s) => { const a = s.units[t.id('A')]; a.rules = a.rules.filter((r) => r.r !== 'fx.test.free'); a.cond.push({ c: 'immobilized' } as never); });
    expect(has(t, 'A', 'immobilized')).toBe(true);
    const hp = t.u('A').hp;
    t.dice([12, 2]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([3, true]);
  });
  it('mon.great-swamp-serpent.constrict (14661): AV counts against the blunt damage, and a held enemy who is no longer adjacent is not crushed', () => {
    const t = coiled(['W.A', '...']);
    t.set((s) => { s.units[t.id('A')].av = 4; });
    const hp = t.u('A').hp;
    t.dice([6, 4], [6, 5]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([6, false]);
    const u = coiled(['W.A.......', '..........']), was = u.u('A').hp;
    // 1" of open ground between them: not Engaged as the activation begins, though the Serpent then reaches them.
    u.set((s) => { s.units[u.id('A')].sq = 3; }).dice([12, 2]).start('W');
    expect([was - u.u('A').hp, has(u, 'A', 'immobilized')]).toEqual([3, true]);
  });
  it('mon.great-swamp-serpent.constrict (14661): a held enemy whom nobody sees any more is still crushed after Tail Lash', () => {
    const t = den(put(open(12, 8), { W: [4, 4], A: [6, 4], B: [3, 4] }), { A: { ...hero, hp: 50 }, B: hero });
    t.dice([8, 1, 'Tail Lash'], [12, 12, 'Crushing Bite'], [12, 3]).start('W');
    t.free().end().round();
    t.set((s) => { s.units[t.id('B')].hp = 5; s.units[t.id('B')].sq = s.units[t.id('W')].sq + 2 * s.map.w; s.units[t.id('A')].hp = 60; });
    t.run((g) => addCond(g, t.u('A'), 'invisible', {} as never));
    t.dice([8, 2, 'Tail Lash'], [6, 3, 'Constrict'], [6, 4, 'Constrict']).start('W');
    expect([60 - t.u('A').hp, t.left]).toEqual([10, 0]);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): one roll for "each such enemy" (R-267, 750)', () => {
    const t = den(put(open(14, 12), { W: [5, 5], A: [7, 5], B: [5, 9], C: [5, 2] }), { A: { ...hero, hp: 10 }, B: hero, C: hero });
    const w = t.s.map.w, b = t.u('B').sq, c = t.u('C').sq;
    t.dice([8, 5, 'Tail Lash'], [12, 2]).start('W');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([5, 5]);
    expect([t.u('B').sq, t.u('C').sq, t.left]).toEqual([b + 2 * w, c - 2 * w, 0]);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): AV stops the damage and not the Push, and one Dodge saves only the one who Dodges', () => {
    const t = den(put(open(14, 12), { W: [5, 5], A: [7, 5], B: [5, 9], C: [5, 2] }), { A: { ...hero, hp: 10 }, B: { ...hero, av: 9 }, C: hero });
    const w = t.s.map.w, b = t.u('B').sq, c = t.u('C').sq;
    t.set((s) => { s.units[t.id('A')].ap = 0; s.units[t.id('B')].ap = 0; s.units[t.id('C')].ap = 3; }).say('react.dodge').dice([8, 5, 'Tail Lash'], [20, 20], [12, 2]).start('W');
    expect([t.u('B').hp, t.u('B').sq]).toEqual([60, b + 2 * w]);
    expect([t.u('C').hp, t.u('C').sq]).toEqual([60, c]);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): a Move that only passes within 6" calls them, and once defeated they never rise again', () => {
    const t = scene(M6, { size: 2 }).clear(), w = t.s.map.w;
    // A straight way of one row that starts and ends beyond 6", and is within 6" between.
    const free = (q: number): boolean => t.s.map.type[q] === 0 && !t.s.map.tags[q] && t.s.units.every((u) => u.at !== 'in' || t.gap(q, u.sq) > 2);
    const ways: number[][] = [];
    for (let y = 0; y < w; y++) for (let x = 0; x + 5 < w; x++) for (const d of [1, w, w + 1, w - 1]) for (const n of [3, 4, 5]) {
      const l = Array.from({ length: n }, (_, i) => y * w + x + i * d);
      if (l.every((q) => q < w * w && free(q)) && t.gap(l[0], 'sinkhole') > 6 && t.gap(l[n - 1], 'sinkhole') > 6 && l.some((q) => t.gap(q, 'sinkhole') <= 6)) ways.push(l);
    }
    const went = ways.some((l) => {
      t.put('A1', l[0]).set((x) => { x.units[t.id('A1')].spd = 12; }).start('A1');
      try { t.move(l.at(-1)! % w, (l.at(-1)! / w) | 0, ...l.slice(1, -1).map((q): [number, number] => [q % w, (q / w) | 0])); return true; } catch { t.end(); return false; }
    });
    expect([went, serpents(t).length]).toEqual([true, 1]);
    if (t.s.ask?.point === 'act') t.end();
    const W = serpents(t)[0];
    t.set((s) => { s.units[W.id].at = 'dead' as never; });
    near(t, 'A2');
    expect(serpents(t)).toHaveLength(0);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): after a failure, an Interact within 6" is enough, and one beyond 6" is not', () => {
    const t = scene(M6, { size: 2 }).clear();
    const at = (d: number): number => [...Array(36 * 36).keys()].find((q) => t.gap(q, 'sinkhole') === d && t.s.map.type[q] === 0)!;
    t.put('A1', at(6.5)).run((g) => g.fire('interacted', { u: t.id('A1'), e: {} }));
    expect(serpents(t)).toHaveLength(0);
    t.put('A1', at(6)).run((g) => g.fire('interacted', { u: t.id('A1'), e: {} }));
    expect(serpents(t)).toHaveLength(1);
    // The whole of a Large body is in Deep Water, Awake, and worth its Coins.
    const S = serpents(t)[0], w = t.s.map.w, pool = new Set(t.cells('sinkhole'));
    expect([S.sq, S.sq + 1, S.sq + w, S.sq + w + 1].every((q) => pool.has(q))).toBe(true);
    expect([t.s.groups.find((g) => g.units.includes(S.id))!.awake, S.mon!.cv]).toEqual([true, 4 * t.j.coin]);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): out of Deep Water, the lack of Cover ends Hidden as usual', () => {
    const rows = ['==........', '==........', ...open(10, 8)];
    const t = den(rows.map((x, y) => (y === 0 ? `W${x.slice(1)}` : y === 9 ? `${x.slice(0, 9)}A` : x)), { A: hero });
    t.set((s) => { s.map.tags[0] = s.map.tags[1]; s.units[t.id('W')].spd = 0; });
    t.start('W');
    expect(has(t, 'W', 'hidden')).toBe(true);
    t.free();
    if (t.s.ask?.point === 'act') t.end();
    t.set((s) => { s.units[t.id('W')].sq = 4 * s.map.w + 4; }).start('A').move(8, 9);
    expect(has(t, 'W', 'hidden')).toBe(false);
  });
});

/* ------------------------------------------------------------ The third audit (sweep-3 auditor d1) */

describe('scn-mire-3, sweep-3', () => {
  it('scn.mire-5 (14596, 11037): on every size and mode both Crocodiles are Awake with Salttide, on the board, and clear of everybody and of the Effigies', () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 3, 4]) for (const seed of [21, 22, 23]) {
      const t = scene(M5, { mode, size, seed }), why = `${mode} ${size} ${seed}`, sal = t.u('sal'), l = t.s.units.filter((u) => u.key === 'mon.crocodile' && u.group === sal.group), w = t.s.map.w;
      expect([l.length, t.s.groups[sal.group - 1].awake, l.every((u) => u.at === 'in')], why).toEqual([2, true, true]);
      const body = (u: { sq: number; sz: number }): number[] => { const n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * w); };
      const all = [...t.s.units.filter((u) => u.at === 'in').flatMap(body)], ef = effigies(t).map((o) => o.sq);
      for (const u of l) { expect(body(u).filter((q) => all.filter((x) => x === q).length > 1), why).toEqual([]); expect(body(u).some((q) => ef.includes(q)), why).toBe(false); }
    }
  });
  it('scn.mire-5 (14618): in Round 8 the ritual is not looked at again, and the Pact alone wins nothing', () => {
    const t = round(rivals(), 8).set((s) => { s.scen.pact = 1; }).ops('A1', [{ op: 'coins', n: 3, kind: 'loot' }]).round();
    expect(t.end_).toMatchObject({ winner: 0, why: 'Round 8 is over.' });
  });

  it('mon.great-swamp-serpent.constrict (14661): a hold that ended before the next activation is over, although another effect Immobilizes them by then', () => {
    const t = coiled(['W.A', '...']);
    t.run((g) => { endCond(g, g.s.units[t.id('A')], 'immobilized', {}); });
    t.set((s) => { const a = s.units[t.id('A')]; a.lock = []; a.cond.push({ c: 'immobilized' } as never); });
    const hp = t.u('A').hp;
    t.dice([12, 2]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([3, true]);
  });
  it('mon.great-swamp-serpent.constrict (14661, 1848): one who was Immobilized already when the Critical Bite came is held by it, and is crushed and free in the next activation', () => {
    const t = den(['W.A', '...'], { A: hero });
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'immobilized', { until: { t: 'roundEnd', r: 1 } } as never));
    t.dice([12, 12], [12, 3]).start('W').free().end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    const hp = t.u('A').hp;
    t.dice([6, 1], [6, 2]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized'), t.left]).toEqual([4, false, 0]);
  });
  it('mon.great-swamp-serpent.constrict (14661): only in the very next activation: a Dodge now, and the hold crushes no more later', () => {
    const t = coiled(['W.A', '...']);
    t.set((s) => { s.units[t.id('A')].ap = 3; }).say('react.dodge').dice([6, 4], [6, 5], [20, 20]).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.free().end().round().set((s) => { s.units[t.id('A')].ap = 0; });
    const hp = t.u('A').hp;
    t.dice([12, 2]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([3, true]);
  });

  it('mon.great-swamp-serpent.tail-lash (14669): 2" directly away on the other side too, a wall shortens the way and not the damage, and APL 5 adds 2', () => {
    const rows = put(open(16, 12), { W: [6, 5], A: [8, 5], B: [3, 5], C: [6, 8] });
    rows[10] = '#'.repeat(16);
    const t = den(rows, { A: { ...hero, hp: 10 }, B: hero, C: hero }).set((s) => { s.apl = 5; });
    const b = t.u('B').sq, c = t.u('C').sq, w = t.s.map.w;
    t.dice([8, 1, 'Tail Lash'], [12, 2]).start('W');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([3, 3]);
    expect([b - t.u('B').sq, (t.u('C').sq - c) / w]).toEqual([2, 1]);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): it comes in every activation, not once, and spares the Primary Target of that activation', () => {
    const t = den(put(open(14, 12), { W: [5, 5], A: [7, 5], B: [5, 8] }), { A: { ...hero, hp: 10 }, B: hero });
    const b = t.u('B').sq;
    t.dice([8, 1, 'Tail Lash'], [12, 2]).start('W').free().end().round();
    t.set((s) => { s.units[t.id('B')].sq = b; });
    const hp = [t.u('A').hp, t.u('B').hp];
    t.dice([8, 4, 'Tail Lash'], [12, 2]).start('W');
    expect([hp[0] - t.u('A').hp, hp[1] - t.u('B').hp, t.left]).toEqual([3, 4, 0]);
  });
});

describe('scn.mire-5, sweep 3', () => {
  it('scn.mire-5 (14612): the Usurpers are sent to the Pact in exactly the rounds in which the text lets them make it', () => {
    for (const hurt of [0, 1, 2, 3, 4, 5]) for (let r = Math.max(1, hurt); r <= 7; r++) {
      const t = round(rivals(), r).set((s) => { if (hurt) s.scen.hurtRound = hurt; }).put('B1', 'sal').start('B1');
      const wants = t.j.def.goals!(t.j, 1).some((g) => g.k === 'use' && g.u === t.u('sal').id);
      // Rounds that lie wholly between the blow, or the beginning, and this one.
      const full = r - hurt - 1 >= 2;
      expect(wants, `hurt in ${hurt}, now ${r}`).toBe(full);
      const act = t.j.def.goals!(t.j, 1).find((g) => g.act)?.act ?? `${M5}.salttides-pact#act.pact`;
      expect(!t.no(`ability:${act}@${t.u('sal').id}`), `legal, hurt in ${hurt}, now ${r}`).toBe(full);
    }
  });
  it('scn.mire-5 (14551, 14608): after the ritual, and when it has failed, nobody is spared, and the Cursebreakers never have a Pact to make', () => {
    const t = round(rivals(), 7), kinds = (side: 0 | 1): string[] => t.j.def.goals!(t.j, side).filter((g) => g.u === t.u('sal').id).map((g) => g.k);
    expect(kinds(1)).toContain('spare');
    expect(kinds(0)).toEqual(['kill']);
    t.round();
    expect(t.s.scen.ritualDone).toBeTruthy();
    expect(kinds(1)).toEqual(['kill']);
    const u = round(flipped(), 3), of = (side: 0 | 1): string[] => u.j.def.goals!(u.j, side).filter((g) => g.u === u.u('sal').id).map((g) => g.k).sort();
    expect([of(0), of(1)]).toEqual([['spare', 'use'], ['kill']]);
  });
});
