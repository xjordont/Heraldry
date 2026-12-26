import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { heal } from '../../src/engine/unit.ts';
import { best, sum } from '../../src/engine/query.ts';

const FULL = 'fx.arcane-3.full';
beforeAll(async () => { await ready('arcane-3', 'arcane-2', 'arcane-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });
const p = (s: string): string => `pow.arcane.${s}`;
const cast = (s: string): string => `power:pow.arcane.${s}`;
const mage = (s: string | string[], x: Partial<Who> = {}, int = 2): Who => ({ plain: [0, 0, int, 0], ap: 9, nrg: 9, hp: 40, luck: 0, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(p), lvl: 5, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ap: 9, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const row = (n: number): string[] => ['.'.repeat(n)];

describe('arcane Tier 3', () => {
  const t0 = (x: number, y: number): number => y * 24 + x;
  const at = (x: number, y: number): never => ({ at: [x, y] }) as never;
  const emp = { opts: ['emp:0'] };
  const rules = (t: Table, who: string, ent: string): number => t.u(who).rules.filter((r) => r.r.startsWith(`pow.arcane.${ent}`)).length;

  it('pow.arcane.meteor-impact (5783): 4d6 + INT fire and 2d6 arcane to the enemies in a 4x4 square', () => {
    const t = put(['A.......', '..BC....', '..P.....'], { A: mage('meteor-impact', { nrg: 9 }), B: foe(), C: foe(), P: pal() }).start('A');
    t.dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 4], [6, 1], [6, 2]).act(cast('meteor-impact'), at(3, 1));
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'P'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([15, 15, 0, 6, 2, 0]);
  });
  it('pow.arcane.meteor-impact (5783): Empower raises the fire damage alone to 5d6', () => {
    const t = put(['A.......', '..B.....'], { A: mage('meteor-impact'), B: foe() }).start('A');
    t.dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [6, 1], [6, 2]).act(cast('meteor-impact'), at(3, 1), emp);
    expect([lost(t, 'B'), t.u('A').nrg, t.left]).toEqual([20, 1, 0]);
  });
  it('pow.arcane.chain-lightning (5790): 4d6 + INT, then one roll of 3d6 + INT for two more, each within 6" of the one before', () => {
    const t = put(['A..B.....', '.........', '.........', '.........', '...C.....', 'D........'], { A: mage('chain-lightning'), B: foe(), C: foe(), D: foe() }).start('A').free().dice([20, 15], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1]);
    t.act(cast('chain-lightning'), 'B', ['C', 'D']);
    const rolls = t.evs('damage.roll').map((e) => [(e.dice as unknown[]).length >= 3, e.tg]);
    expect([rolls.length, rolls[0][1], rolls[1][1], t.u('A').ap, t.u('A').nrg]).toEqual([2, [t.id('B')], [t.id('C'), t.id('D')], 6, 1]);
  });
  it('pow.arcane.chain-lightning (5790): a gap of more than 6" breaks the chain, and Empower adds a fourth after the third', () => {
    const rows = ['A...B...', '........', '........', '........', '........', '....C...', '........', '........', 'D.......', '........', '....E...'];
    const t = put(rows, { A: mage('chain-lightning'), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    expect(t.no(cast('chain-lightning'), 'B', ['D'])).not.toBeNull();
    expect(t.no(cast('chain-lightning'), 'B', ['C', 'D', 'E'])).not.toBeNull();
    expect(t.no(cast('chain-lightning'), 'B', ['C', 'D', 'E'], emp)).toBeNull();
    t.dice([20, 15], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1]).act(cast('chain-lightning'), 'B', ['C', 'D', 'E'], emp);
    expect([t.u('A').nrg, t.evs('damage.roll').at(-1)!.tg]).toEqual([0, [t.id('C'), t.id('D'), t.id('E')]]);
  });
  it('pow.arcane.disintegrate (5797): 6d8 + INT arcane, and who it leaves at 0 HP cannot be brought back this round', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 10 }) }).start('A').dice([20, 15], [8, 2], [8, 2], [8, 2], [8, 2], [8, 2], [8, 2], [20, 15]).act(cast('disintegrate'), 'B');
    expect([t.u('B').hp, conds(t, 'B').includes('knockedOut'), rules(t, 'B', 'disintegrate'), t.u('A').ap, t.u('A').nrg]).toEqual([0, true, 1, 6, 1]);
    t.run((g) => { heal(g, g.s.units[t.id('B')], 5, {}); });
    expect(t.u('B').hp).toBe(0);
    t.round().run((g) => { heal(g, g.s.units[t.id('B')], 5, {}); });
    expect(t.u('B').hp).toBe(5);
  });
  it('pow.arcane.disintegrate (5797): a survivor keeps no ban, and Empower makes them pass a SPI Check or lose 2 AP', () => {
    const six: [number, number][] = [[8, 2], [8, 2], [8, 2], [8, 2], [8, 2], [8, 2]];
    const t = put(['AB'], { A: mage('disintegrate', { nrg: 9 }), B: foe() }).start('A').dice([20, 15], ...six, [20, 2]).act(cast('disintegrate'), 'B', emp);
    expect([lost(t, 'B'), rules(t, 'B', 'disintegrate'), t.u('B').ap, t.u('A').nrg, t.left]).toEqual([14, 0, 7, 0, 0]);
    const pass = put(['AB'], { A: mage('disintegrate'), B: foe() }).start('A').dice([20, 15], ...six, [20, 19]).act(cast('disintegrate'), 'B', emp);
    expect(pass.u('B').ap).toBe(9);
    const plain = put(['AB'], { A: mage('disintegrate'), B: foe() }).start('A').dice([20, 15], ...six).act(cast('disintegrate'), 'B');
    expect([plain.u('B').ap, plain.left]).toEqual([9, 0]);
  });
  it('pow.arcane.time-break (5804): 2 AP now, 1 AP less at the start of the next activation, once per round', () => {
    const t = put(['A...B'], { A: mage('time-break', { ap: 2 }), B: foe() }).start('A').dice([20, 15]).act(cast('time-break'));
    expect([t.u('A').ap, t.u('A').nrg, t.no(cast('time-break'))]).toEqual([3, 9, 'Already used this round.']);
    t.end();
    expect(t.u('A').ap).toBe(1);
    t.round().start('A');
    expect(t.u('A').ap).toBe(2);
    t.end().round().start('A');
    expect(t.u('A').ap).toBe(3);
  });
  it('pow.arcane.antimagic-zone (5809): no Power is cast from inside the 6x6 zone, and ongoing Power effects rest there, until the round ends', () => {
    const WARD = 'pow.arcane.arcane-ward#fx.arcane-3.ward';
    C.addRule(WARD, 'pow.arcane.arcane-ward', { name: 'Ward', mods: [{ q: 'speed', v: 2 }] });
    const t = put(['A.........', '..........', '.....B....', '..........', '..........', '..........'], { A: mage('antimagic-zone'), B: mage('arcane-dart', { side: 1 }) });
    t.set((s) => { s.units[t.id('B')].rules.push({ r: WARD, id: 77, own: t.id('B'), until: { t: 'roundEnd', r: s.round } } as never); });
    const was = speedOf(t.s, t.u('B'), 'walk');
    t.start('A').dice([20, 15]).act(cast('antimagic-zone'), at(5, 2));
    expect([t.u('A').ap, t.u('A').nrg, t.s.zones[0].cells.length, speedOf(t.s, t.u('B'), 'walk')]).toEqual([6, 7, 36, was - 4]);
    t.end().start('B');
    expect(t.no(cast('arcane-dart'), 'A')).not.toBeNull();
    t.end().round().start('B');
    expect(t.no(cast('arcane-dart'), 'A')).toBeNull();
  });
  it('pow.arcane.antimagic-zone (5809): a scroll may be read inside, for the text names casting alone (R-101, 4552)', () => {
    const t = put(['A.........', '..........', '.....B....'], { A: mage('antimagic-zone'), B: foe({ rec: { items: [{ e: 'scr.arcane.t1.scroll-of-thunderwave', q: 1 }], cls: 'cls.wizard', lvl: 5 } as never }) });
    const read = (x: Table): string | null => x.no('item:0', { at: [1, 1] } as never);
    const free = put(['A.........', '..........', '.....B....'], { A: mage('antimagic-zone'), B: foe({ rec: { items: [{ e: 'scr.arcane.t1.scroll-of-thunderwave', q: 1 }], cls: 'cls.wizard', lvl: 5 } as never }) }).start('B');
    t.start('A').dice([20, 15]).act(cast('antimagic-zone'), at(5, 2)).end().start('B');
    expect([read(free), read(t)]).toEqual([null, null]);
  });
  it('pow.arcane.gravity-well (5815): everyone in the square is Pulled 2" toward the origin, and a Collision costs 2d6 + INT arcane', () => {
    const t = put(['A...........', '............', '....BPC.....', '............'], { A: mage('gravity-well'), B: foe(), C: foe(), P: pal() }).start('A');
    t.dice([20, 15], [6, 3], [6, 4]).act(cast('gravity-well'), at(5, 2));
    expect([t.u('P').sq, t.u('B').sq, t.u('C').sq, lost(t, 'B'), lost(t, 'C'), lost(t, 'P'), t.u('A').nrg, t.left]).toEqual([t.sq(5, 2), t.sq(4, 2), t.sq(6, 2), 9, 9, 0, 4, 0]);
    expect(rules(t, 'B', 'gravity-well')).toBe(0);
  });
  it('pow.arcane.gravity-well (5815): a free Pull is no Collision, and Empower makes it 4"', () => {
    const rows = ['A.............', '..............', '..............', '..........B...'];
    const near = put(rows, { A: mage('gravity-well'), B: foe() }).start('A').dice([20, 15]).act(cast('gravity-well'), at(9, 3));
    expect([lost(near, 'B'), near.left]).toEqual([0, 0]);
    const far = put(['A.............', '..........B...'], { A: mage('gravity-well'), B: foe() }).start('A').dice([20, 15], [6, 3], [6, 4]).act(cast('gravity-well'), at(8, 1), emp);
    expect([far.u('B').sq, far.u('A').nrg]).toEqual([far.sq(8, 1), 3]);
  });
  it('pow.arcane.arcane-cataclysm (5822): 4d8 + INT to the enemies in an 8x8 square on you, and 1d8 to yourself', () => {
    const rows = ['...........', '...........', '...........', '...........', '....PAB....', '...........', '...........', '........C.D', '...........'];
    const t = put(rows, { A: mage('arcane-cataclysm'), P: pal(), B: foe(), C: foe(), D: foe() }).start('A');
    t.dice([20, 15], [8, 1], [8, 2], [8, 3], [8, 1], [8, 5]).act(cast('arcane-cataclysm'), at(5, 4));
    expect([lost(t, 'B'), lost(t, 'P'), lost(t, 'D'), lost(t, 'A'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([9, 0, 0, 5, 6, 2, 0]);
    expect(t.no(cast('arcane-cataclysm'), at(2, 2))).not.toBeNull();
  });
  const beastly = (x: Partial<Who> = {}): Table => put(['A.......W...', '............', '.P..........'], { A: mage('dominate-beast'), P: pal(), W: { m: 'mon.dire-wolf', ...x } });
  it('pow.arcane.dominate-beast (5828): you choose the movement and attacks of a Beast, a Monster, in its next activation', () => {
    const t = beastly().start('A').dice([20, 15]).act(cast('dominate-beast'), 'W');
    expect([rules(t, 'W', 'dominate-beast'), t.u('A').ap, t.u('A').nrg]).toEqual([1, 7, 8]);
    t.end().free().stop = true;
    t.start('W');
    expect([t.s.ask!.side, t.s.ask!.u]).toEqual([0, t.id('W')]);
    const late = beastly().start('A').dice([20, 15]).act(cast('dominate-beast'), 'W').end().round();
    late.free().start('W');
    expect(late.asked.filter((a) => a.title.includes('move how'))).toHaveLength(0);
    const man = put(['AB'], { A: mage('dominate-beast'), B: foe() }).start('A');
    expect(man.no(cast('dominate-beast'), 'B')).not.toBeNull();
    const rat = put(['A..W'], { A: mage('dominate-beast'), W: { m: 'mon.goblin' } }).start('A');
    expect(rat.no(cast('dominate-beast'), 'W')).not.toBeNull();
  });
  it('pow.arcane.dominate-beast (5828): nothing for one that has activated, though the NRG is spent; Empower adds +2" Speed then', () => {
    const t = beastly().free().start('W').end().start('A').dice([20, 15]).act(cast('dominate-beast'), 'W');
    expect([rules(t, 'W', 'dominate-beast'), t.u('A').nrg]).toEqual([0, 8]);
    const fast = beastly().start('A').dice([20, 15]).act(cast('dominate-beast'), 'W', emp);
    const was = speedOf(fast.s, fast.u('W'), 'walk');
    fast.end().free().stop = true;
    fast.start('W');
    expect([speedOf(fast.s, fast.u('W'), 'walk') - was, fast.u('A').nrg]).toEqual([4, 7]);
  });
  const counter = (s: string, x: Partial<Who> = {}, opts: { opts: string[] }[] = []): Table => {
    const t = put(['A...B'], { A: mage(s, x), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak').dice([20, 15]);
    return t.act(cast(s), 'B', ...opts);
  };
  it('pow.arcane.absolute-spellbreak (5835): cancels a declared Power; a Tier 3 caster gets back all NRG but 1, and no AP', () => {
    const t = counter('disintegrate');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg, t.u('B').ap, t.u('B').nrg, t.left]).toEqual([0, 6, 8, 7, 6, 0]);
  });
  it('pow.arcane.absolute-spellbreak (5835): below Tier 3 no NRG comes back, and beyond 24" it is not offered', () => {
    const t = counter('arcane-overload');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([0, 6]);
    const far = put(['A.........................B'], { A: mage('time-break'), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak').dice([20, 15]).act(cast('time-break'));
    expect([far.u('A').ap, far.u('B').nrg]).toEqual([10, 9]);
  });
  it('pow.arcane.foresight (5841): a failed Check of yours is rolled again, and the second result stands', () => {
    const t = put(['AB'], { A: mage('mind-shatter'), B: mage('foresight', { side: 1 }) }).start('A').say('Foresight');
    t.dice([20, 15], [8, 1], [8, 1], [8, 1], [8, 1], [20, 2], [20, 15], [20, 19]).act(cast('mind-shatter'), 'B');
    expect([t.u('B').ap, t.u('B').nrg, t.left]).toEqual([8, 3, 0]);
    const bad = put(['AB'], { A: mage('mind-shatter'), B: mage('foresight', { side: 1 }) }).start('A').say('Foresight');
    bad.dice([20, 15], [8, 1], [8, 1], [8, 1], [8, 1], [20, 5], [20, 15], [20, 2]).act(cast('mind-shatter'), 'B');
    expect([bad.u('B').ap, bad.left]).toEqual([6, 0]);
  });
  it('pow.arcane.foresight (5841): an enemy natural 20 on a Casting Check that targets you is rolled again; no other roll of theirs is', () => {
    const t = put(['AB'], { A: mage('arcane-overload'), B: mage('foresight', { side: 1 }) }).start('A').say('Foresight');
    t.dice([20, 20], [20, 15], [20, 3]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), t.u('B').nrg, t.left]).toEqual([0, 3, 0]);
    const own = put(['AB..C'], { A: mage('arcane-overload'), B: mage('foresight', { side: 1 }), C: foe() }).start('A').say('Foresight');
    own.free().dice([20, 20]);
    own.free().act(cast('arcane-overload'), 'C');
    expect(own.u('B').nrg).toBe(9);
  });
  it('pow.arcane.foresight (5841): a Check that follows damage is answered by a Foresight declared before the dice, and paid only if it fails', () => {
    const duel = (): Table => put(['AB'], { A: mage('mind-shatter'), B: mage('foresight', { side: 1 }) }).start('A').say('Foresight');
    const t = duel().dice([20, 15], [8, 1], [8, 1], [8, 1], [8, 1], [20, 19]).act(cast('mind-shatter'), 'B');
    expect([t.u('B').ap, t.u('B').nrg, t.u('B').apHeld, t.left]).toEqual([9, 9, 0, 0]);
  });
  it('pow.arcane.storm-of-annihilation (5846): 6d6 + INT lightning along a line 1" wide, 24" long, enemies only', () => {
    const t = put(['A.........B......P......C.D'], { A: mage('storm-of-annihilation'), B: foe(), C: foe(), D: foe(), P: pal() }).start('A');
    t.dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 1], [6, 2], [6, 3]).act(cast('storm-of-annihilation'), { at: [0, 0], dir: 1 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'P'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([14, 14, 0, 0, 6, 3, 0]);
  });
  it('pow.arcane.storm-of-annihilation (5846): Empower Pushes each damaged enemy 2" at right angles, to the side that the caster chooses on the line', () => {
    const rows = ['..........', '..........', '..........', 'A...B.....', '..........', '..........', '..........'];
    const go = (side: string): Table => put(rows, { A: mage('storm-of-annihilation'), B: foe() }).start('A').say(side).dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 1], [6, 2], [6, 3]).act(cast('storm-of-annihilation'), { at: [0, 3], dir: 3 * 24 + 9 } as never, emp);
    expect([go('North').u('B').sq, go('South').u('B').sq]).toEqual([go('North').sq(4, 1), go('South').sq(4, 5)]);
    expect(go('North').u('A').nrg).toBe(2);
  });
  it('pow.arcane.storm-of-annihilation (5846): no way but the right angle is offered, and a line along the edge of the board is no different', () => {
    const t = put(['A...B.....', '..........', '..........'], { A: mage('storm-of-annihilation'), B: foe() }).start('A').say('South').dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 1], [6, 2], [6, 3]).act(cast('storm-of-annihilation'), { at: [0, 0], dir: 9 } as never, emp);
    // R-108 (owner): how far is a choice, and the way is not.
    expect([t.u('B').sq, t.asked.filter((a) => a.title.includes('which way')).flatMap((a) => a.options.map((o) => o.label.split(',')[0])).filter((l) => l !== 'South')]).toEqual([t.sq(4, 2), []]);
  });
  it('pow.arcane.storm-of-annihilation (5846): an enemy that the Power did not damage is not Pushed', () => {
    C.addRule('fx.arcane-3.grounded', 'fx.arcane-3.grounded', { name: 'Grounded', mods: [{ q: 'immune', v: 'lightning' }] });
    const rows = ['..........', '..........', '..........', 'A...B.....', '..........'];
    const t = put(rows, { A: mage('storm-of-annihilation'), B: foe({ rules: ['fx.arcane-3.grounded'] }) }).start('A').dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 1], [6, 2], [6, 3]).act(cast('storm-of-annihilation'), { at: [0, 3], dir: 3 * 24 + 9 } as never, emp);
    expect([lost(t, 'B'), t.u('B').sq, t.left]).toEqual([0, t.sq(4, 3), 0]);
  });
  it('pow.arcane.rift-step (5853): teleport up to 18" to a space you see, beside an enemy if you like', () => {
    const t = put(['A................B...'], { A: mage('rift-step'), B: foe() }).start('A');
    expect(t.no(cast('rift-step'))).toBeNull();
    t.say('Q1').dice([20, 15]).act(cast('rift-step'));
    expect([t.u('A').sq, t.u('A').ap, t.u('A').nrg]).toEqual([t.sq(16, 0), 7, 8]);
  });
  it('pow.arcane.reality-warp (5858): a failed SPI Check teleports them within 8" where you choose, then 2d6 + INT arcane', () => {
    const rows = ['A.B.....................'];
    const t = put(rows, { A: mage('reality-warp'), B: foe() }).start('A').say('K1').dice([20, 15], [20, 2], [6, 3], [6, 4]).act(cast('reality-warp'), 'B');
    expect([t.u('B').sq, lost(t, 'B'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([10, 9, 6, 5, 0]);
    const pass = put(rows, { A: mage('reality-warp'), B: foe() }).start('A').dice([20, 15], [20, 19]).act(cast('reality-warp'), 'B');
    expect([pass.u('B').sq, lost(pass, 'B'), pass.left]).toEqual([2, 0, 0]);
  });
  it('pow.arcane.reality-warp (5858): Empower reaches 12"', () => {
    const t = put(['A.B.....................'], { A: mage('reality-warp'), B: foe() }).start('A').say('O1').dice([20, 15], [20, 2], [6, 3], [6, 4]).act(cast('reality-warp'), 'B', emp);
    expect([t.u('B').sq, t.u('A').nrg]).toEqual([14, 4]);
  });
  it('pow.arcane.arcane-gate (5866): two gates on empty squares, and whoever is beside one steps to beside the other, once an activation, until the round ends', () => {
    const t = put(['A.............', '..............', '.P............'], { A: mage('arcane-gate'), P: pal({ ap: 3 }) }).start('A');
    expect(t.no(cast('arcane-gate'), { sq: [t.sq(1, 2), t.sq(12, 1)] } as never)).not.toBeNull();
    t.dice([20, 15]).act(cast('arcane-gate'), { sq: [t.sq(1, 1), t.sq(12, 1)] } as never);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 8]);
    t.end().start('P');
    const go = legal.actions(t.s, t.s.ask!.u).find((x) => !x.no && x.id.includes('act.step'))!.id;
    t.say('M1').act(go);
    expect([t.u('P').sq, t.u('P').ap, t.no(go)]).toEqual([t.sq(12, 0), 3, expect.any(String)]);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.arcane.arcane-gate (5866): it is for who is adjacent to a gate, not who stands on one', () => {
    const t = put(['A.............', '..............', '.P............'], { A: mage('arcane-gate'), P: pal({ ap: 3 }) }).start('A').dice([20, 15]).act(cast('arcane-gate'), { sq: [t0(1, 1), t0(12, 1)] } as never).end().start('P').move(1, 1);
    expect(legal.actions(t.s, t.s.ask!.u).filter((x) => !x.no && x.id.includes('act.step'))).toHaveLength(0);
  });
  it('pow.arcane.prismatic-burst (5873): 1d6 chooses the type of 4d8 + INT on the enemies, past Resistant to it', () => {
    const go = (face: number, x: Partial<Who> = {}): Table => put(['A.......', '..B.....'], { A: mage('prismatic-burst'), B: foe(x) }).start('A').dice([20, 15], [6, face], [8, 1], [8, 2], [8, 3], [8, 4]).act(cast('prismatic-burst'), at(3, 1));
    const t = go(5);
    expect([lost(t, 'B'), t.u('A').nrg, t.evs('damage').at(-1)!.type, t.left]).toEqual([12, 3, 'psychic', 0]);
    expect([1, 2, 3, 4, 6].map((f) => go(f).evs('damage').at(-1)!.type)).toEqual(['fire', 'ice', 'lightning', 'arcane', 'holy']);
    C.addRule('fx.arcane-3.cold', 'fx.arcane-3.cold', { name: 'Cold', mods: [{ q: 'resist', v: 'fire' }] });
    expect(lost(go(1, { rules: ['fx.arcane-3.cold'] }), 'B')).toBe(12);
  });
  it('pow.arcane.prismatic-burst (5873): Empower rolls twice, and you choose', () => {
    const t = put(['A.......', '..B.....'], { A: mage('prismatic-burst'), B: foe() }).start('A').say('Holy').dice([20, 15], [6, 1], [6, 6], [8, 1], [8, 2], [8, 3], [8, 4]).act(cast('prismatic-burst'), at(3, 1), emp);
    expect([t.evs('damage').at(-1)!.type, t.u('A').nrg, t.left]).toEqual(['holy', 2, 0]);
  });
  it('pow.arcane.mind-shatter (5880): 4d8 + INT psychic, and 2 AP lost on a failed SPI Check, not below 0', () => {
    const t = put(['AB'], { A: mage('mind-shatter'), B: foe({ ap: 1 }) }).start('A').dice([20, 15], [8, 1], [8, 2], [8, 3], [8, 4], [20, 2]).act(cast('mind-shatter'), 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.u('A').ap, t.u('A').nrg]).toEqual([12, 0, 6, 5]);
    const pass = put(['AB'], { A: mage('mind-shatter'), B: foe() }).start('A').dice([20, 15], [8, 1], [8, 2], [8, 3], [8, 4], [20, 19]).act(cast('mind-shatter'), 'B');
    expect(pass.u('B').ap).toBe(9);
  });
  const lord = (opts: { opts: string[] }[] = []): Table => put(['A...B'], { A: mage(['arcane-dominion', 'arcane-overload', 'arcane-dart'], { nrg: 9 }), B: foe() }).start('A').dice([20, 15]).act(cast('arcane-dominion'), ...opts);
  it('pow.arcane.arcane-dominion (5885): a Power costs 1 AP less, not below 1, and its damage rolls deal 1d6 arcane more', () => {
    const t = lord();
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').av]).toEqual([7, 6, 0]);
    t.dice([20, 15], [4, 2], [6, 5]).act(cast('arcane-dart'), 'B');
    expect([t.u('A').ap, lost(t, 'B'), t.left]).toEqual([6, 7, 0]);
  });
  it('pow.arcane.arcane-dominion (5885): the 2 AP Power costs 1, self damage gains nothing, Empower gives +2 AV, and it ends with the round', () => {
    const t = lord([{ opts: ['emp:0'] }]);
    expect([sum(t.s, 'av', t.id('A')), t.u('A').nrg]).toEqual([2, 5]);
    t.dice([20, 15], [8, 2], [8, 2], [8, 2], [6, 5], [4, 3]).act(cast('arcane-overload'), 'B');
    expect([t.u('A').ap, lost(t, 'A'), t.left]).toEqual([6, 3, 0]);
    t.end().round().start('A');
    expect([sum(t.s, 'av', t.id('A')), rules(t, 'A', 'arcane-dominion')]).toEqual([0, 0]);
  });
  const sphere = (opts: { opts: string[] }[] = []): Table => put(['A.........', '..........', '....BC....', '..........'], { A: mage('vacuum-sphere'), B: mage('arcane-aegis', { side: 1 }), C: foe() }).start('A');
  it('pow.arcane.vacuum-sphere (5891): 3d6 + INT arcane, no Reactions, and 1d6 + INT for each enemy the first time they leave', () => {
    const t = sphere().dice([20, 15], [6, 1], [6, 2], [6, 3]).act(cast('vacuum-sphere'), at(4, 2));
    expect([lost(t, 'B'), lost(t, 'C'), t.u('A').ap, t.u('A').nrg, rules(t, 'C', 'vacuum-sphere')]).toEqual([8, 8, 6, 5, 1]);
    t.end().start('C').dice([6, 3]).move(8, 2);
    expect(lost(t, 'C')).toBe(8 + 5);
    t.move(5, 2).move(8, 2);
    expect([lost(t, 'C'), t.left]).toEqual([13, 0]);
    t.end().start('B').dice([6, 4]).move(2, 2);
    expect(lost(t, 'B')).toBe(8 + 6);
  });
  it('pow.arcane.vacuum-sphere (5891): one who was not affected pays nothing to leave, and it is all gone in the next round', () => {
    const t = sphere().dice([20, 15], [6, 1], [6, 2], [6, 3]).act(cast('vacuum-sphere'), at(4, 2)).end().round().start('C').move(8, 2);
    expect([lost(t, 'C'), rules(t, 'C', 'vacuum-sphere')]).toEqual([8, 0]);
    const out = put(['A.........', '..........', '.B........', '..........'], { A: mage('vacuum-sphere'), B: foe() }).start('A').dice([20, 15]).act(cast('vacuum-sphere'), at(6, 2)).end().start('B').move(5, 2).move(1, 2);
    expect([lost(out, 'B'), out.left]).toEqual([0, 0]);
  });
  it('pow.arcane.vacuum-sphere (5891): Empower makes it 6"x6"', () => {
    const t = sphere().dice([20, 15], [6, 1], [6, 2], [6, 3]).act(cast('vacuum-sphere'), at(4, 2), emp);
    expect([t.s.zones[0].cells.length, t.u('A').nrg]).toEqual([36, 4]);
  });
  it('pow.arcane.null-lance (5898): 5d8 + INT arcane, and one ongoing Power effect on the target ends', () => {
    const WARD = 'pow.arcane.arcane-ward#fx.arcane-3.ward2';
    C.addRule(WARD, 'pow.arcane.arcane-ward', { name: 'Ward2', mods: [{ q: 'speed', v: 2 }] });
    const t = put(['AB'], { A: mage('null-lance'), B: foe() });
    t.set((s) => { s.units[t.id('B')].rules.push({ r: WARD, id: 78, own: t.id('B'), until: { t: 'roundEnd', r: s.round } } as never); });
    t.start('A').dice([20, 15], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5]).act(cast('null-lance'), 'B');
    expect([lost(t, 'B'), t.u('B').rules.length, t.u('A').ap, t.u('A').nrg, t.left]).toEqual([17, 0, 7, 2, 0]);
  });
  const fall = (x: Partial<Who> = {}, hp = 5): Table => put(['AB.....', '.P.....'], { A: swing({ side: 0 }), B: foe({ hp }), P: mage('chrono-reversal', { side: 1, ...x }) });
  it('pow.arcane.chrono-reversal (5904): an ally who would fall is on 1 HP, teleports 3", and is Slowed without Reactions', () => {
    const t = fall().start('A').say('Chrono Reversal', 'D1').dice([10, 6], [20, 15]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('B').sq, conds(t, 'B'), rules(t, 'B', 'chrono-reversal'), t.u('P').ap, t.u('P').nrg, t.left]).toEqual([1, 0, 3, ['slowed'], 1, 7, 4, 0]);
    t.end().round();
    expect(rules(t, 'B', 'chrono-reversal')).toBe(0);
  });
  it('pow.arcane.chrono-reversal (5904): not for one who has already Dodged against that attack', () => {
    const t = fall().start('A').say('Dodge', 'Chrono Reversal', 'D1');
    t.dice([10, 6], [20, 2], [20, 5]).act('attack:0', 'B');
    expect([t.u('P').ap, t.u('P').nrg, rules(t, 'B', 'chrono-reversal'), t.left]).toEqual([9, 9, 0, 0]);
  });
  it('pow.arcane.chrono-reversal (5904): Empower adds 12 Temporary HP, and a blow that would not fell them costs nothing', () => {
    const t = fall().start('A').say('Temporary HP 12', 'D1').dice([10, 6], [20, 15]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('P').nrg]).toEqual([1, 12, 3]);
    const fine = fall({}, 40).start('A').say('Chrono Reversal').dice([10, 6]).act('attack:0', 'B');
    expect([fine.u('P').ap, fine.u('P').nrg, fine.left]).toEqual([9, 9, 0]);
  });
});
