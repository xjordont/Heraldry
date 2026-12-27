import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';

const FULL = 'fx.druidic-1-test.full', GALE = 'fx.druidic-1-test.gale';
beforeAll(async () => {
  await ready('druidic-1');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(GALE, GALE, { name: 'gale', mods: [{ q: 'speed', v: -2 }] });
});
const P = 'pow.druidic.';
/** SPI 2, 9 AP, 9 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 3, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
/** STR 3 and DEX 3, a Longsword (1d10) unless another is named. */
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
/** Where a question about a granted path can lead. */
const reach = (t: Table): Map<number, unknown> => {
  const q = t.ask!, u = t.s.units[q.u], out = new Map<number, unknown>();
  for (let i = 0, n = 1; i < n; i++) {
    const p = legal.somePath(t.s, u, q.ctx, (len) => { n = len; return i; });
    if (p) out.set(p.at(-1)![0], p);
  }
  return out;
};
const walkTo = (t: Table, x: number, y: number): Table => t.decide({ n: t.ask!.n, act: t.ask!.ctx.mode === 'shift' ? { k: 'shift', path: reach(t).get(t.sq(x, y)) as never } : { k: 'move', mode: 'walk', path: reach(t).get(t.sq(x, y)) as never } });
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const summoned = (t: Table, key: string) => t.s.units.filter((u) => u.key === key);

describe('damage and pulls', () => {
  it('pow.druidic.thorn-shot (6739): 1d8 + SPI piercing at 12", and a failed STR Check Pulls 1"', () => {
    const t = put(['A....B'], { A: mage(['thorn-shot']), B: foe() }).start('A');
    act(t.dice(PASS, [8, 4], [20, 2]), 'thorn-shot', 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.u('A').nrg]).toEqual([6, t.sq(4, 0), 8]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
    act(t.dice(PASS, [8, 4], [20, 19]), 'thorn-shot', 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
  });
  it('pow.druidic.vine-lash (6759): 1d8 + 1 piercing within 4" for no NRG, and a failed STR Check Pulls 1"', () => {
    const t = put(['A...B.C'], { A: mage(['vine-lash']), B: foe(), C: foe() }).start('A');
    expect(no(t, 'vine-lash', 'C')).not.toBeNull();
    act(t.dice(PASS, [8, 4], [20, 2]), 'vine-lash', 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.u('A').nrg, t.u('A').ap]).toEqual([5, t.sq(3, 0), 9, 8]);
  });
  it('pow.druidic.thorn-dart (6781): 1d10 + SPI piercing for 2 AP and 2 NRG', () => {
    const t = put(['A...B'], { A: mage(['thorn-dart']), B: foe() }).start('A');
    act(t.dice(PASS, [10, 7]), 'thorn-dart', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([9, 7, 7]);
  });
  it('pow.druidic.thorn-lash (6787): 1d8 + SPI piercing, and a Pull of 2" with no Check', () => {
    const t = put(['A....B'], { A: mage(['thorn-lash']), B: foe() }).start('A');
    act(t.dice(PASS, [8, 5]), 'thorn-lash', 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.left]).toEqual([7, t.sq(3, 0), 0]);
  });
  it('pow.druidic.gust (6848): Pushes 4" directly away, with no damage when nothing is struck', () => {
    const t = put(['AB........'], { A: mage(['gust']), B: foe() }).start('A');
    act(t.dice(PASS), 'gust', 'B');
    expect([t.u('B').sq, dmg(t, 'B'), t.u('A').nrg]).toEqual([t.sq(5, 0), 0, 7]);
  });
  it('pow.druidic.gust (6848): on a Collision the pushed one suffers 1d4 + SPI blunt', () => {
    const t = put(['AB.#......'], { A: mage(['gust']), B: foe() }).start('A');
    act(t.dice(PASS, [4, 3]), 'gust', 'B');
    expect(t.u('B').sq).toBe(t.sq(2, 0));
    const d = t.evs('damage').filter((e) => e.ent === `${P}gust`);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ type: 'blunt', n: 5 });
  });
  it('pow.druidic.earthen-spike (6854): 1d8 + SPI piercing, and Prone', () => {
    const t = put(['A...B'], { A: mage(['earthen-spike']), B: foe() }).start('A');
    act(t.dice(PASS, [8, 4]), 'earthen-spike', 'B');
    expect([dmg(t, 'B'), conds(t, 'B').includes('prone'), t.u('A').ap]).toEqual([6, true, 7]);
  });
  it('pow.druidic.tanglefoot (6860): a failed STR Check Immobilizes until the end of the round, and a passed one does nothing', () => {
    const t = put(['A...B'], { A: mage(['tanglefoot']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 19]), 'tanglefoot', 'B');
    expect(conds(t, 'B')).not.toContain('immobilized');
    act(t.dice(PASS, [20, 2]), 'tanglefoot', 'B');
    expect([conds(t, 'B').includes('immobilized'), t.u('A').nrg]).toEqual([true, 9]);
    t.end().round();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.druidic.seedbomb (6878): 1d8 + SPI poison to enemies in a 2" square alone', () => {
    const t = put(['A.....', '...BC.', '...D..', '....E.', '......'], { A: mage(['seedbomb']), B: foe(), C: foe(), D: mage([], { side: 0 }), E: foe() }).start('A');
    act(t.dice(PASS, [8, 4]), 'seedbomb', { at: [3, 1] });
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([6, 6, 0, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'poison' });
  });
});

describe('areas', () => {
  it('pow.druidic.trail-sign (6745): an Aura 3" around a point within 8" is Difficult Terrain until the round ends', () => {
    const rows = Array.from({ length: 9 }, () => '...............');
    rows[0] = 'A..............';
    const t = put(rows, { A: mage(['trail-sign']) }).start('A');
    expect(no(t, 'trail-sign', [12, 4])).not.toBeNull();
    act(t.dice(PASS), 'trail-sign', [6, 4]);
    expect(t.s.zones).toHaveLength(1);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.druidic.trail-sign (6745): moving through it costs double', () => {
    const t = put(['A.........'], { A: mage(['trail-sign']), }).start('A');
    act(t.dice(PASS), 'trail-sign', [4, 0]);
    expect(() => t.move(4, 0)).toThrow();
    t.end().round().start('A').move(4, 0);
    expect(t.u('A').sq).toBe(t.sq(4, 0));
  });
  it('pow.druidic.entangling-roots (6793): enemies in a 4" square who fail a STR Check are Immobilized until the round ends', () => {
    const t = put(['A.......', '...BC...', '...D....', '........', '.......E'], { A: mage(['entangling-roots']), B: foe(), C: foe(), D: mage([], { side: 0 }), E: foe() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 19]), 'entangling-roots', { at: [3, 1] });
    expect(['B', 'C', 'D', 'E'].map((w) => conds(t, w).includes('immobilized'))).toEqual([true, false, false, false]);
    expect(t.left).toBe(0);
    t.end().round();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.druidic.fog-bank (6811): LOS through the 4" square is blocked until the round ends, for no NRG', () => {
    const rows = ['A..........B', '............', '............', '............', '............'];
    const t = put(rows, { A: mage(['fog-bank', 'thorn-dart']), B: foe() }).start('A');
    act(t.dice(PASS), 'fog-bank', { at: [5, 1] });
    expect(t.u('A').nrg).toBe(9);
    expect(no(t, 'thorn-dart', 'B')).not.toBeNull();
    t.end().round().start('A');
    expect(no(t, 'thorn-dart', 'B')).toBeNull();
  });
  it('pow.druidic.mud-patch (6817): a 5" square is Difficult and Slippery Terrain until the round ends', () => {
    const t = put(Array.from({ length: 7 }, (_, i) => (i ? '..........' : 'A.........')), { A: mage(['mud-patch']) }).start('A');
    act(t.dice(PASS), 'mud-patch', { at: [5, 3] });
    expect(t.u('A').nrg).toBe(9);
    // x 3 to 7 by y 1 to 5: each square costs double, and a Terrain Check is due on the slippery ground.
    expect(() => t.move(3, 3)).toThrow();
    t.dice([20, 19]).move(3, 1);
    expect(t.evs('check').at(-1)).toMatchObject({ ab: 'DEX' });
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
});

describe('help and protection', () => {
  it('pow.druidic.falcon-eye (6751): the next ranged attack ignores Cover, and only that one', () => {
    const t = put(['ACB'], { A: armed(0, 'wpn.shortbow', { ap: 9, nrg: 9, rules: [FULL], rec: { items: [{ e: 'wpn.shortbow', q: 1 }], powers: [`${P}falcon-eye`] } }), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'falcon-eye');
    t.dice([6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([7, 0]);
    // The next one has Cover again, and a second attack has Disadvantage anyway, so end the round in between.
    t.end().round().start('A').dice([6, 4], [6, 2]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([12, 0]);
  });
  it('pow.druidic.falcon-eye (6751): it ends with the round', () => {
    const t = put(['ACB'], { A: armed(0, 'wpn.shortbow', { ap: 9, nrg: 9, rules: [FULL], rec: { items: [{ e: 'wpn.shortbow', q: 1 }], powers: [`${P}falcon-eye`] } }), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'falcon-eye');
    t.end().round().start('A').dice([6, 4], [6, 2]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('pow.druidic.verdant-touch (6765): removes one of Bleeding, Burning, or Poisoned, and gives Temporary HP 2 until the round ends', () => {
    const t = put(['AB', '..'], { A: mage(['verdant-touch']), B: mage([], { side: 0, cond: { bleeding: true, burning: true } }) }).start('A');
    act(t.dice(PASS), 'verdant-touch', 'B');
    expect([conds(t, 'B').length, t.u('B').thp, t.u('A').nrg]).toEqual([1, 2, 9]);
    act(t.dice(PASS), 'verdant-touch', 'A');
    expect(t.u('A').thp).toBe(2);
    t.end().round();
    expect(t.u('B').thp).toBe(0);
  });
  it('pow.druidic.verdant-touch (6765): 1" reaches a diagonal neighbour (2.6, owner), and no enemy', () => {
    const t = put(['A.', '.B', 'C.'], { A: mage(['verdant-touch']), B: mage([], { side: 0 }), C: foe() }).start('A');
    expect(no(t, 'verdant-touch', 'B')).toBeNull();
    expect(no(t, 'verdant-touch', 'C')).not.toBeNull();
  });
  it('pow.druidic.pebble-ward (6771): +3 AV the next time AV is applied, and not the time after', () => {
    const t = put(['AB'], { A: mage(['pebble-ward']), B: armed() }).start('A');
    act(t.dice(PASS), 'pebble-ward', 'A');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(6);
    t.dice([10, 6], [10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(15);
  });
  it('pow.druidic.pebble-ward (6771): an ally within 6", and it ends with the round', () => {
    const t = put(['AB.....C'], { A: mage(['pebble-ward']), B: mage([], { side: 0 }), C: mage([], { side: 0 }) }).start('A');
    expect(no(t, 'pebble-ward', 'C')).not.toBeNull();
    act(t.dice(PASS), 'pebble-ward', 'B');
    t.end().round();
    expect(t.u('B').rules.map((r) => r.r).join()).not.toMatch(/grant|Pebble/);
    expect(t.u('B').rules).toHaveLength(1);
  });
  it('pow.druidic.ironbark (6799): +1 AV until the end of the round, and two do not stack', () => {
    const t = put(['AB'], { A: mage(['ironbark']), B: armed() }).start('A');
    act(t.dice(PASS), 'ironbark', 'A');
    act(t.dice(PASS), 'ironbark', 'A');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(8);
    t.end().round().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(17);
  });
  it('pow.druidic.regrowth (6805): an ally, not the caster, regains 1d10 + SPI HP', () => {
    const t = put(['AB.C'], { A: mage(['regrowth']), B: mage([], { side: 0, hp: 5 }), C: foe() }).set((s) => { s.units[1].hpMax = 20; }).start('A');
    expect(no(t, 'regrowth', 'A')).not.toBeNull();
    expect(no(t, 'regrowth', 'C')).not.toBeNull();
    act(t.dice(PASS, [10, 6]), 'regrowth', 'B');
    expect([t.u('B').hp, t.u('A').ap, t.u('A').nrg]).toEqual([13, 7, 8]);
  });
  it("pow.druidic.predators-focus (6836): the ally's next weapon damage roll gains 1d6 of its type, once", () => {
    const t = put(['AB.', '.C.'], { A: mage(['predators-focus']), B: foe(), C: armed(0) }).start('A');
    expect(no(t, 'predators-focus', 'B')).not.toBeNull();
    act(t.dice(PASS), 'predators-focus', 'C');
    t.end().start('C').dice([10, 6], [6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([13, 0]);
    t.dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([22, 0]);
  });
  it("pow.druidic.predators-focus (6836): it is lost at the end of the target's next activation", () => {
    const t = put(['AB.', '.C.'], { A: mage(['predators-focus']), B: foe(), C: armed(0) }).start('A');
    act(t.dice(PASS), 'predators-focus', 'C');
    t.end().start('C').end().round().start('C').dice([10, 6]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it("pow.druidic.rivers-veil (6842): the next ranged attack against the target has Disadvantage, and only that one", () => {
    const t = put(['A...B'], { A: mage(['rivers-veil']), B: armed(1, 'wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'rivers-veil', 'A');
    t.end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.end().round().start('B').dice([6, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([11, 0]);
  });
  it("pow.druidic.rivers-veil (6842): a melee attack neither suffers it nor uses it up", () => {
    const t = put(['AB', 'C.'], { A: mage(['rivers-veil']), B: armed(), C: armed(1, 'wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'rivers-veil', 'A');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([9, 0]);
    expect(t.u('A').rules.length).toBeGreaterThan(1);
  });
  it('pow.druidic.primal-reflex (6866): +2 AV against the triggering attack', () => {
    const t = put(['AB..', '....'], { A: mage(['primal-reflex']), B: armed() }).start('B');
    t.stop = true;
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    t.answer(t.ask!.options.find((o) => o.id.includes('primal'))!.id);
    // The Shift waits until the attack has resolved (6870, owner).
    walkTo(t, 0, 1);
    expect([dmg(t, 'A'), t.u('A').sq, t.u('A').nrg]).toEqual([7, t.sq(0, 1), 8]);
  });
  it('pow.druidic.primal-reflex (6866): the Shift of up to 2" comes after the attack, which is not avoided (6870, owner)', () => {
    const t = put(['..AB', '....'], { A: mage(['primal-reflex']), B: armed() }).start('B');
    t.stop = true;
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    t.answer(t.ask!.options.find((o) => o.id.includes('primal'))!.id);
    expect(reach(t).has(t.sq(0, 0))).toBe(true);
    expect(reach(t).size).toBeGreaterThan(1);
    walkTo(t, 0, 0);
    expect([dmg(t, 'A'), t.left]).toEqual([7, 0]);
  });
  it('pow.druidic.natures-grasp (6872): a Move of an enemy within 12" costs it 1d4 + SPI piercing and stops it', () => {
    const t = put(['A.................', '.............B....'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp');
    t.dice(PASS, [4, 3]);
    t.move(9, 1);
    expect([dmg(t, 'B'), t.u('A').nrg, t.u('A').ap]).toEqual([5, 7, 8]);
    expect(t.u('B').sq).not.toBe(t.sq(9, 1));
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('pow.druidic.natures-grasp (6872): a Boss suffers the damage and goes on', () => {
    const t = put(['A.................', '.............B....'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).set((s) => { s.units[1].mon = { boss: true } as never; }).start('B').say('natures-grasp');
    t.dice(PASS, [4, 3]);
    t.move(9, 1);
    expect([dmg(t, 'B'), t.u('B').sq]).toEqual([5, t.sq(9, 1)]);
  });
  it('pow.druidic.natures-grasp (6872): a Shift that ends within range counts, and an ally or a far mover does not', () => {
    const t = put(['A..B..............', '.................C'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }), C: foe({ ap: 3 }) }).start('B').say('natures-grasp');
    t.dice(PASS, [4, 3]).shift(4, 0);
    expect(dmg(t, 'B')).toBe(5);
    t.end().start('C').say('natures-grasp').move(16, 1);
    expect(dmg(t, 'C')).toBe(0);
  });
  it('pow.druidic.bramble-ward (6892): the first enemy to damage the ally with a melee attack suffers 1d6 + SPI piercing', () => {
    const t = put(['.A.', 'CB.'], { A: mage(['bramble-ward']), B: mage([], { side: 0, hp: 60 }), C: armed() }).start('A');
    expect(no(t, 'bramble-ward', 'A')).not.toBeNull();
    act(t.dice(PASS), 'bramble-ward', 'B');
    t.end().start('C').dice([10, 6], [6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'C'), t.left]).toEqual([6, 0]);
    t.dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect([dmg(t, 'C'), t.left]).toEqual([6, 0]);
  });
  it('pow.druidic.bramble-ward (6892): a ranged attack does not set it off', () => {
    const t = put(['A..', 'B..', '...', 'C..'], { A: mage(['bramble-ward']), B: mage([], { side: 0, hp: 60 }), C: armed(1, 'wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'bramble-ward', 'B');
    t.end().start('C').dice([6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'C'), t.left]).toEqual([0, 0]);
  });
  it('pow.druidic.wild-step (6898): moves up to 6" through Difficult Terrain at no extra cost, without a Reflex Attack', () => {
    const t = put(['Addddddd', 'B.......'], { A: mage(['wild-step']), B: armed(1, 'wpn.longsword', { ap: 1 }) }).start('A').say('react.reflex');
    t.stop = true;
    act(t.dice(PASS), 'wild-step');
    expect(reach(t).has(t.sq(7, 0))).toBe(false);
    walkTo(t, 6, 0);
    expect([t.u('A').sq, t.u('A').hp, t.u('A').nrg]).toEqual([t.sq(6, 0), 20, 7]);
  });
  it('pow.druidic.weather-shift-blue-skies (6823): Weather penalties are suppressed until the round ends', () => {
    const t = put(['A...B'], { A: mage(['weather-shift-blue-skies']), B: foe() });
    t.set((s) => { s.global.push({ id: s.nextId++, r: GALE, own: -1, d: { k: 'forever' }, wx: 1 } as never); }).start('A');
    expect(speedOf(t.s, t.u('A'), 'walk')).toBe(6);
    act(t.dice(PASS), 'weather-shift-blue-skies');
    expect([speedOf(t.s, t.u('A'), 'walk'), speedOf(t.s, t.u('B'), 'walk')]).toEqual([10, 10]);
    t.end().round();
    expect(speedOf(t.s, t.u('A'), 'walk')).toBe(6);
  });
  it('pow.druidic.weather-shift-blue-skies (6823): a Shortbow reaches 2" farther, and a Power does not', () => {
    const range = 12;
    const rows = [`A${'.'.repeat(range)}B.`];
    const t = put(rows, { A: armed(0, 'wpn.shortbow', { ap: 9, nrg: 9, rules: [FULL], rec: { items: [{ e: 'wpn.shortbow', q: 1 }], powers: [`${P}weather-shift-blue-skies`, `${P}thorn-lash`] } }), B: foe() }).start('A');
    const before = t.no('attack:0', 'B');
    act(t.dice(PASS), 'weather-shift-blue-skies');
    expect([before === null, t.no('attack:0', 'B')]).toEqual([false, null]);
    expect(no(t, 'thorn-lash', 'B')).not.toBeNull();
  });
});

describe('summons', () => {
  it('pow.druidic.summon-sprite (6828): places one Sprite within 6" for 2 AP and 2 NRG, with its statistics and flight', () => {
    const t = put(['A........'], { A: mage(['summon-sprite']) }).start('A');
    expect(no(t, 'summon-sprite', [7, 0])).not.toBeNull();
    act(t.dice(PASS), 'summon-sprite', [3, 0]);
    const [u, ...more] = summoned(t, 'mon.summon.sprite');
    expect(more).toHaveLength(0);
    expect(u).toMatchObject({ sq: t.sq(3, 0), side: 0, hp: 3, av: 0, sz: 0, kind: 'summon' });
    expect([speedOf(t.s, u, 'walk'), speedOf(t.s, u, 'fly'), t.u('A').ap, t.u('A').nrg]).toEqual([16, 16, 7, 7]);
  });
  it('pow.druidic.summon-burrow-badger (6884): places one Burrow Badger within 6", with its statistics', () => {
    const t = put(['A........'], { A: mage(['summon-burrow-badger']) }).start('A');
    expect(no(t, 'summon-burrow-badger', [7, 0])).not.toBeNull();
    act(t.dice(PASS), 'summon-burrow-badger', [2, 0]);
    const [u, ...more] = summoned(t, 'mon.summon.burrow-badger');
    expect(more).toHaveLength(0);
    expect(u).toMatchObject({ sq: t.sq(2, 0), side: 0, hp: 5, av: 1, sz: 0 });
    expect(speedOf(t.s, u, 'walk')).toBe(12);
    t.end();
    expect(t.s.active).toBe(u.id);
  });
});
