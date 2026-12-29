// RC531 audit, job 03: the clauses that RC530 and RC531 added to 2.8 to 2.10, 9.1 to 9.7, five potions, the Tomb Herald, the learning game, and the Frostbow.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { holdNo } from '../../src/engine/actors.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { abilitiesOf, grips } from '../../src/engine/legal.ts';
import { covered, losToSq, terrainAt } from '../../src/engine/space.ts';
import { attacksOf } from '../../src/engine/unit.ts';
import { load, scene } from '../scenario/kit.ts';
import { C, table, type Table, type Who } from '../kit.ts';

const FULL = 'fx.j03.full';
beforeAll(async () => {
  await load('scn-sun-drowned-2', 'learn-1', 'potion-1', 'arcane-3', 'monsters-basic', 'monsters-8', 'monsters-14');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
});

const plain = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const gloom = (t: Table, cells: number[]): Table => t.set((s) => { s.zones.push({ id: s.nextId++, r: '', own: -1, side: -1, name: 'Gloom', dark: 'normal', cells, until: { t: 'roundEnd', r: 9 } } as never); });

describe('9.1 to 9.7', () => {
  it('rule.9-1 (7648): every attack of a Monster is a weapon attack, melee or ranged by its range, and none is magical', () => {
    const t = table({ rows: ['W.R'], who: { W: { m: 'mon.dire-wolf' }, R: { m: 'mon.white-court-archer' } } });
    const of = (k: string) => attacksOf(t.s, t.u(k)).map((a) => [a.how, a.p.melee, a.p.ranged, a.p.magical, a.p.weapon]);
    expect(of('W')).toEqual([['melee', true, false, false, -1]]);
    expect(of('R').every(([how, , , magical]) => how !== 'thrown' && magical === false)).toBe(true);
    expect(of('R').some(([how, , ranged]) => how === 'ranged' && ranged)).toBe(true);
  });
  it('rule.9-3 (7680): a placement distance given for a Group holds for each of its Monsters: every Monster of Group 2 stands within 3" of a Chest', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene('scn.sun-drowned-4', { seed, size: 4 }), w = t.s.map.w;
      const chests = t.s.objs.filter((o) => o.kind === 'chest'), two = t.s.units.filter((u) => u.kind === 'monster' && u.group === 2 && u.sq >= 0);
      expect(two.length, `${seed}`).toBeGreaterThan(0);
      for (const u of two) expect(Math.min(...chests.map((o) => distHalf(w, u.sq, u.sz, o.sq, 1))), `${seed} ${u.name}`).toBeLessThanOrEqual(6);
    }
  });
  it('rule.9-5.core-ai-rules (7735, R-31): a gate that a Power opens is offered to a Hero beside it, and never to a Monster beside it', () => {
    const mage: Who = { plain: [0, 0, 2, 0], ap: 9, nrg: 9, hp: 40, luck: 0, rules: [FULL], rec: { powers: ['pow.arcane.arcane-gate'], lvl: 5 } };
    const t = table({ rows: ['A.............', '..............', 'P.M...........'], who: { A: mage, P: plain({ ap: 3 }), M: { m: 'mon.dire-wolf' } } })
      .set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
    t.dice([20, 15]).act('power:pow.arcane.arcane-gate', { sq: [t.sq(1, 1), t.sq(12, 1)] } as never).end();
    const gate = (k: string): number => abilitiesOf(t.s, t.u(k)).filter((a) => a.path.includes('arcane-gate')).length;
    expect([gate('P'), gate('M')]).toEqual([1, 0]);
  });
  it('rule.9-5.core-ai-rules (7737, D-716): a Monster that a Monster creates is placed in the creating Monster\'s LOS', () => {
    let made = 0;
    for (let seed = 1; seed <= 6; seed++) {
      // The Wight stands still, so that the LOS at the placement is the LOS afterwards.
      const t = table({ rows: ['#####.....', '#...#.....', '#.X......A', '#...#.....', '#####.....'], who: { X: { m: 'mon.blackwater-wight', spd: 0 }, A: plain() }, seed });
      for (let k = 0; k < 30 && !t.s.units.some((u) => u.key === 'mon.zombie'); k++) t.start('X').end().round();
      const z = t.s.units.find((u) => u.key === 'mon.zombie');
      if (!z) continue;
      made++;
      expect(losToSq(t.s, t.u('X'), z.sq), `${seed}`).toBe(true);
    }
    expect(made).toBeGreaterThan(0);
  });
  it('rule.9-5.standard-monster-ai-script (7758): a standing Primary Target already within Reach, whom no legal route lets the Monster Engage, is attacked from where the Monster stands', () => {
    const go = (rows: string[]): [number, number, number] => { const t = table({ rows, who: { A: plain(), W: { m: 'mon.undead-sentinel' } } }).free().start('W'); return [...xy(t, 'W'), t.evs('attack').length]; };
    // Pits close every square beside A. The Sentinel's Reach of 2" covers A from (2, 0).
    expect(go(['AoW', 'oo.'])).toEqual([2, 0, 1]);
    // RC532 7787: the same with a way to A, since they stop where the attack reaches.
    expect(go(['A.W', 'oo.'])).toEqual([2, 0, 1]);
    // Out of Reach and with no way to A, nothing is attacked.
    expect(go(['Aoo.W', 'ooo..', 'ooo..'])[2]).toBe(0);
  });
});

describe('2.8 and 2.9', () => {
  it('rule.2-8-4 (821, R-22): asked with no enemy named, a combatant is in Cover on Cover Terrain or in Darkness, and not in the open', () => {
    const t = table({ rows: ['A.cB', '....'], who: { A: plain(), B: plain({ side: 1 }) } });
    const cov = (k: string): boolean => terrainAt(t.s, t.u(k), 'any cover');
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 0); });
    expect([cov('A'), cov('B')]).toEqual([false, true]);
    gloom(t, [t.sq(0, 0)]);
    expect(cov('A')).toBe(true);
  });
  it('rule.2-8-4 (823, D-25): a Large target is in the Cover of Darkness only when the target square that gives the least Cover is in it', () => {
    const big = (cells: [number, number][]): boolean => {
      const t = table({ rows: ['A.....B.', '........'], who: { A: plain(), B: plain({ side: 1 }) } });
      t.set((s) => { s.units[t.id('B')].sz = 2; });
      gloom(t, cells.map(([x, y]) => t.sq(x, y)));
      return covered(t.s, t.u('A'), [t.id('B')]);
    };
    expect(big([[6, 0], [7, 0], [6, 1], [7, 1]])).toBe(true);
    expect(big([[7, 0], [6, 1], [7, 1]])).toBe(false);
  });
});

describe('Potions', () => {
  it('pot.t1.oil-of-arcane-stones (4270, R-91): a Total Miss is not one of the 3 attacks, so 3 more still deal the arcane 1d4', () => {
    const t = table({ rows: ['A....B..'], who: { A: { plain: [0, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.sling', q: 1 }, { e: 'pot.t1.oil-of-arcane-stones', q: 1 }] } }, B: { plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 0 } } }).start('A');
    t.act('item:1', { o: [0] } as never).end();
    const shot = (...r: [number, number][]): boolean => {
      t.start('A').set((s) => { s.units[t.id('A')].ap = 9; }); if (!t.no('reload:0')) t.act('reload:0');
      t.dice(...r).act('attack:0', 'B'); const hit = t.last.some((e) => e.t === 'damage' && /arcane/.test(JSON.stringify(e))); t.end(); return hit;
    };
    expect(shot([4, 1])).toBe(false);
    expect([shot([4, 2], [4, 2]), shot([4, 2], [4, 2]), shot([4, 2], [4, 2]), shot([4, 2]), t.left]).toEqual([true, true, true, false, 0]);
  });
  it('pot.t2.oil-of-slipperiness (4292, R-93): the potion\'s Check replaces the Slippery Terrain Check, so a later activation inside the area asks none', () => {
    const t = table({ rows: ['....A......B....', '................'], who: { A: { plain: [3, 3, 0, 0], rec: { items: [{ e: 'pot.t2.oil-of-slipperiness', q: 1 }] } }, B: { plain: [3, 3, 0, 0], side: 1, ap: 9 } } }).start('A');
    t.act('item:0').end().start('B');
    t.dice([20, 18]).move(7, 0);
    expect([xy(t, 'B'), t.left]).toEqual([[9, 0], 0]);
    t.free().end().round().start('B').dice().move(8, 0);
    expect([xy(t, 'B'), has(t, 'B', 'prone'), t.left]).toEqual([[8, 0], false, 0]);
  });
});

describe('The Tomb Herald (14096)', () => {
  const herald = (rows: string[], who: Record<string, Who>): Table => table({ rows, who: { G: { m: 'mon.tomb-herald' }, ...who } });
  it('mon.tomb-herald.terror-aura (14096): only the start of an activation within 3" calls for the SPI Check, not entering', () => {
    const walk = herald(['G......A', '........'], { A: plain() });
    walk.start('A').dice().move(2, 0);
    expect([has(walk, 'A', 'frightened'), walk.left]).toEqual([false, 0]);
    const start = herald(['G..A', '....'], { A: plain() });
    start.dice([20, 1, 'Terror Aura']).start('A');
    expect([has(start, 'A', 'frightened'), start.left]).toEqual([true, 0]);
  });
  it('mon.tomb-herald.terror-aura (14096): a wall between stops it (RC532 7858: "Blocking Terrain stops both, as it stops an Aura"), and a Monster never checks', () => {
    const t = herald(['G#A', '.#.', '.#.'], { A: plain(), X: { m: 'mon.dire-wolf', side: 1 } as never });
    t.dice().start('A');
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
  });
});

describe('The learning game (A.3, A.11)', () => {
  it('rule.a-3 (16281): a Shortbow needs both hands, even when the change is free', () => {
    const t = table({ rows: ['A.'], who: { A: { hero: 'hero.learn.mara' } }, profile: 'learn' } as never), u = t.u('A');
    const bow = u.items.findIndex((i) => i.e === 'wpn.shortbow'), dag = u.items.findIndex((i) => i.e === 'wpn.dagger');
    expect([holdNo(t.s, u, { main: bow, off: dag }), holdNo(t.s, u, { main: bow }), holdNo(t.s, u, { both: bow })]).toEqual([expect.stringMatching(/two hands/), expect.stringMatching(/two hands/), null]);
    expect(grips(t.s, u).some((g) => g.h.main === bow || g.h.off === bow)).toBe(false);
  });
  it('example.a-11.initial-positions-and-values (16528 to 16531): each Dire Wolf of the worked example stands within 2" of the Satchel, on its own side, outside the centre ruin', () => {
    // The worked example is played on the board in tests/golden/worked-example.test.ts: the ruin covers columns and rows 11 to 13.
    const src = readFileSync(join(import.meta.dirname, '../golden/worked-example.test.ts'), 'utf8'), at = (k: string): [number, number] => { const m = new RegExp(`${k}: \\[sq\\((\\d+), (\\d+)\\)\\]`).exec(src)!; return [Number(m[1]), Number(m[2])]; };
    const [sx, sy] = at('sat'), ruin = (x: number, y: number): boolean => x >= 11 && x <= 13 && y >= 11 && y <= 13;
    const side: Record<string, (x: number, y: number) => boolean> = { w1: (_, y) => y > sy, w2: (x) => x > sx, w4: (_, y) => y < sy };
    for (const w of ['w1', 'w2', 'w4']) {
      const [x, y] = at(w);
      expect([w, distHalf(24, y * 24 + x, 1, sy * 24 + sx, 1) <= 4, side[w](x, y), ruin(x, y)]).toEqual([w, true, true, false]);
    }
    // RC531 16531 (BOOK-07) measures Dire Wolf 3 from the ruin, not from the Satchel: "Within 2\" west of the centre ruin".
    const [x3, y3] = at('w3'), toRuin = Math.min(...[11, 12, 13].flatMap((rx) => [11, 12, 13].map((ry) => distHalf(24, y3 * 24 + x3, 1, ry * 24 + rx, 1))));
    expect([toRuin <= 4, x3 < 11, ruin(x3, y3)]).toEqual([true, true, false]);
    // 16523: the Satchel itself lies adjacent to the ruin, diagonals included, and outside it.
    expect([ruin(sx, sy), [11, 12, 13].some((rx) => [11, 12, 13].some((ry) => Math.max(Math.abs(rx - sx), Math.abs(ry - sy)) === 1))]).toEqual([false, true]);
  });
});
