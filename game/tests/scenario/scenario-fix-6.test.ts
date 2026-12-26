// What a sixth look at the 36 scenarios found: a way out that does not count was promised as a victory and ticked as done, and four things that the log told badly.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { view } from '../../src/engine/space.ts';
import { teleSquares } from '../../src/engine/move.ts';
import { cloneState } from '../../src/engine/clone.ts';
import type { Ev, State } from '../../src/engine/types.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan } from '../../src/game/plan.ts';
import { lastOut } from '../../src/game/tasks.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready, table } from '../kit.ts';
import { load, scene, type Scene } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-6'); setDb(db); await load(); });
const told = (evs: Ev[], s: State): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of evs) l.add(e, s); return l.lines.map((x) => x.text); };

describe('The Trial of the Gateway: the way out is the Gateway', () => {
  const G2 = 'scn.ashlands-2', EDGE = 36 * 4;
  const gate = (size: number, open = true, points = 3): Scene => (scene(G2, { size }).clear(true) as Scene).set((s) => { if (open) s.scen.opened = 1; s.scen.$tally = tally(points) as never; });
  /** What the op `tally` leaves after so many Trials: made by the real thing, so that nothing here depends on how it is kept. */
  const tally = (n: number): unknown => { const t = scene(G2, { size: 1 }).clear(true) as Scene; for (const k of ['pe1', 'pe2', 'pe3'].slice(0, n)) { t.set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; }).put('A1', k).start('A1').dice([20, 20]).act(t.way(k)); t.free().end(); } return (t.s.scen as Record<string, unknown>).$tally; };
  const row = (t: Scene): { now?: number; of?: number; done?: boolean } => { const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: G2, mode: 'pve', size: 2, variants: ['auto-setup'] }); return briefing(db, t.s, plan, []).goals.find((g) => /leaves? the battlefield$/.test(g.name))!; };

  it('scn.ashlands-2 (12558): the warning promises a victory in the archway, and at no other edge', () => {
    const t = gate(2);
    expect(t.j.def.judge.done(t.j)).toBe(true);
    t.put('A1', EDGE);
    expect(lastOut(t.s, t.id('A1'))).toMatch(/^\*\*This is not the way out that the objective asks for\*\*, so .+ will not count as extracted\.$/);
    t.put('A1', t.s.map.marks.arch[0]);
    expect(lastOut(t.s, t.id('A1'))).toBe('The adventure ends with your victory. Whatever the others still carry is lost.');
    // The look at it changes nothing.
    expect([t.u('A1').at, t.end_]).toEqual(['in', null]);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.ashlands-2 (12558): the warning of the last Hero is that of a Withdrawal, and what it says comes true', () => {
    const t = gate(2).put('A1', EDGE).leave('A1') as Scene;
    expect(t.end_).toBeNull();
    t.put('A2', EDGE);
    expect(lastOut(t.s, t.id('A2'))).toMatch(/^\*\*This ends the adventure as a Withdrawal\*\*/);
    const u = cloneState(t.s);
    t.put('A2', t.s.map.marks.arch[0]);
    expect(lastOut(t.s, t.id('A2'))).toBeNull();
    t.set((s) => { Object.assign(s, u); }).leave('A2');
    expect(t.end_).toMatchObject({ grade: 'withdrawal' });
  });
  it('scn.ashlands-2 (12558): the panel counts nobody who left by an edge, and everybody who left through the Gateway', () => {
    const t = gate(2, false).leave('A1') as Scene;
    expect([t.u('A1').at, row(t)]).toMatchObject(['escaped', { now: 0, of: 1, done: false }]);
    const y = gate(4).put('A1', 0) as Scene;
    y.put('A1', y.s.map.marks.arch[0]).leave('A1');
    expect(row(y)).toMatchObject({ now: 1, of: 2, done: false });
  });
  it('12490: what the last Hero carries out can complete the objective, and then it is no Withdrawal', () => {
    const t = scene('scn.ashlands-1', { size: 1 }).clear(true) as Scene;
    t.set((s) => { for (const k of ['lens', 'or1']) { const o = s.objs.find((x) => x.key === k)!; o.held = t.id('A1'); s.units[t.id('A1')].carry.push(o.id); } });
    expect(lastOut(t.s, t.id('A1'))).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
});

describe('the log names what does it', () => {
  it("the Broodmother's Web Barrage has a line of its own, with its name (12276)", () => {
    const t = scene('scn.greenmark-4', { size: 2 }).clear() as Scene, b = t.s.units.find((u) => u.key === 'mon.broodmother-spider')!;
    t.set((s) => { for (const u of s.units) if (u.mon && u.id !== b.id) u.at = 'gone'; s.units[b.id].mon!.lastHit = t.id('A1'); }).put('A1', b.sq + 4).put('A2', b.sq + 6);
    t.ev = [{ t: 'move.start', u: b.id + 1, mode: 'fly' }, { t: 'step', u: b.id + 1, sq: 9, cost: 5 }, { t: 'move.end', u: b.id + 1, from: 0, sq: 9 }] as unknown as Ev[];
    t.free().start(b.id as never);
    const l = told(t.ev, t.s);
    expect(l[0]).toMatch(/flies 2\.5" to J1\.$/);
    expect(l[1]).toMatch(/^Broodmother Spider uses \*\*Web Barrage\*\*\. .+ becomes \*\*Immobilized\*\*\..* \*\*Webbed Section\*\* covers/);
  });
  it('what a Monster suffers or does as they begin never ends the line of another', () => {
    const t = table({ rows: ['A.W.V'], who: { A: { plain: [0, 0, 0, 0] }, W: { m: 'mon.dire-wolf' }, V: { m: 'mon.dire-wolf' } } }), [w, v] = [t.id('W'), t.id('V')];
    const l = told([{ t: 'move.start', u: w, mode: 'walk' }, { t: 'step', u: w, sq: 1, cost: 2 }, { t: 'move.end', u: w, from: 2, sq: 1 }, { t: 'act.end', u: w, ap: 0 }, { t: 'act.start', u: v }, { t: 'cond', u: 0, by: v, c: 'frightened' }, { t: 'cond', u: 0, by: v, c: 'slowed' }] as unknown as Ev[], t.s);
    expect(l).toHaveLength(2);
    expect(l[1]).toMatch(/^A becomes .+ A becomes /);
  });
  const six = (): Scene => scene('scn.ashlands-6', { size: 2, lvl: 2, mode: 'pvpve', variants: ['role:Sealers,Openers'] }).clear() as Scene;
  it('a failed attempt to re-seal a Binding Point costs the Hero who tried, and says nothing of anybody else (12905)', () => {
    const t = six().set((s) => { s.objs.find((o) => o.key === 'bp2')!.x!.state = 2; }).put('A1', 'bp2').start('A1') as Scene;
    t.ev = []; t.dice([20, 20], [20, 1], [4, 2]).act(t.way('bp2', 'act.reseal')).free();
    const l = told(t.ev, t.s);
    expect(l.join(' ')).not.toContain('nobody else');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatch(/They fail, with a natural 1\. 1d4 = 2, total 2\. .+ takes 2 necrotic damage/);
  });
  it('the damage of Vault Pressure bears its name, and not that of a Monster who is not there (12883)', () => {
    const t = six(), cell = t.s.map.features.find((f) => f.id === 'cham')!.cells[14];
    t.set((s) => { s.units[t.id('A1')].ab![3] = -30; }).put('A1', cell); t.ev = []; t.round();
    const l = told(t.ev, t.s).join(' ');
    expect(l).toMatch(/takes \d psychic damage from \*\*Vault Pressure\*\*/);
    expect(l).not.toContain('Vault Presence');
  });
  it('Blood Surge says what the lost HP are for, and leaves no bare number behind (3141)', () => {
    const t = table({ rows: ['A...B...'], who: { A: { plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl: 5, hp: 20, rec: { talents: ['tal.sorcerer.blood-surge'], powers: ['pow.sorcery.chaos-bolt'] } }, B: { plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0 } } }).start('A').say('yes', '1 HP').dice([20, 15], [12, 5]);
    t.ev = []; t.act('power:pow.sorcery.chaos-bolt', 'B').free();
    const l = told(t.ev, t.s).join(' ');
    expect(l).toContain('total 5. A loses 1 HP to **Blood Surge** and falls from 20 HP to 19 HP. **Blood Surge** adds 1 arcane.');
    expect(l).not.toMatch(/\. \d+ HP\. /);
  });
});

describe('the Pale Court Magistrate (13577, D-1143)', () => {
  it('teleports to the nearest space that they see, though the Primary Target is out of sight from there', () => {
    let hidden = 0;
    for (let seed = 1; seed <= 12 && !hidden; seed++) {
      const t = scene('scn.pale-city-3', { size: 1, seed }).clear() as Scene, k = t.s.objs.find((o) => o.kind === 'sarcophagus')!.key;
      t.put('A1', k).start('A1').dice([20, 19]).act(t.way(k, 'open')).free(); if (t.s.ask?.point === 'act') t.end();
      const m = t.s.units.find((u) => u.key === 'mon.pale-court-magistrate')!, w = t.s.map.w;
      t.set((s) => { for (const u of s.units) if (u.mon && u.id !== m.id) u.at = 'gone'; });
      for (let q = 0; q < w * t.s.map.h && !hidden; q++) {
        t.put('A1', q); const a = t.u('A1'), me = t.s.units[m.id];
        if (a.sq !== q || distHalf(w, a.sq, 1, me.sq, me.sz) > 40 || !view(t.s, me, a, 99, true).ok) continue;
        const l = teleSquares(t.s, me, { d: 8, by: me, los: true }), d = (x: number): number => distHalf(w, x, me.sz, a.sq, 1), best = Math.min(d(me.sq), ...l.map(d)), c = l.filter((x) => d(x) === best);
        if (best === d(me.sq) || !c.length || c.some((x) => view(t.s, { ...me, sq: x }, a, 99, true).ok)) continue;
        t.set((s) => { s.units[m.id].acted = false; }); t.ev = []; t.free().start(m.id as never);
        const e = t.evs('teleport')[0] as unknown as { sq: number } | undefined;
        if (!e) continue;
        expect(c).toContain(e.sq); expect(t.evs('attack')).toHaveLength(0);
        // 7675: back toward the Guard Point.
        expect(t.s.units[m.id].sq).toBe(me.sq); hidden++;
      }
    }
    expect(hidden).toBe(1);
  });
});
