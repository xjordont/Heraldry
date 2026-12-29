import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { sizeNow } from '../../src/engine/unit.ts';

const FULL = 'fx.druidic-2-test.full';
beforeAll(async () => {
  await ready('druidic-2', 'druidic-1', 'summons');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
});
const P = 'pow.druidic.';
/** SPI 2, 9 AP, 9 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 7, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
/** STR 3 and DEX 3, a Longsword (1d10) unless another is named. */
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const PASS: [number, number] = [20, 15];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const spd = (t: Table, w: string): number => speedOf(t.s, t.u(w), 'walk');
const cost = (t: Table): number[] => [t.u('A').ap, t.u('A').nrg];
const open = (w: number, h: number): string[] => Array.from({ length: h }, () => '.'.repeat(w));
/** A on an open field, with a Power, and others at [x, y]. */
const field = (w: number, h: number, a: Who, at: Record<string, [Who, number, number]>, x: Partial<TableOpts> = {}): Table => {
  const rows = open(w, h).map((r) => r.split(''));
  rows[0][0] = 'A';
  for (const [k, [, cx, cy]] of Object.entries(at)) rows[cy][cx] = k;
  return put(rows.map((r) => r.join('')), { A: a, ...Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v[0]])) }, x);
};

describe('single targets', () => {
  it('pow.druidic.call-lightning (6909): 3d6 + SPI lightning at 24", for 2 AP and 3 NRG', () => {
    const t = field(30, 1, mage(['call-lightning']), { B: [foe(), 24, 0], C: [foe(), 26, 0] }).start('A');
    expect(no(t, 'call-lightning', 'C')).not.toBeNull();
    act(t.dice(PASS, [6, 3], [6, 4], [6, 5]), 'call-lightning', 'B');
    expect([dmg(t, 'B'), ...cost(t), t.left]).toEqual([14, 7, 6, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'lightning' });
  });
  it('pow.druidic.winter-bite (6933): 2d8 + SPI ice at 18", and 4" less Speed until the round ends', () => {
    const t = field(24, 1, mage(['winter-bite']), { B: [foe(), 18, 0], C: [foe(), 20, 0] }).start('A');
    expect(no(t, 'winter-bite', 'C')).not.toBeNull();
    const was = spd(t, 'B');
    act(t.dice(PASS, [8, 4], [8, 5]), 'winter-bite', 'B');
    expect([dmg(t, 'B'), was - spd(t, 'B'), ...cost(t)]).toEqual([11, 8, 7, 6]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    t.end().round();
    expect(spd(t, 'B')).toBe(was);
  });
  it('pow.druidic.stone-shell (6968): +2 AV on the caster until the round ends, for 1 AP and 1 NRG', () => {
    const t = put(['AB'], { A: mage(['stone-shell']), B: armed() }).start('A');
    act(t.dice(PASS), 'stone-shell');
    expect(cost(t)).toEqual([8, 8]);
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(7);
    t.end().round().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(7 + 9);
  });
});

describe('areas', () => {
  it('pow.druidic.thorn-burst (6915): 2d10 + SPI piercing to the enemies alone in a 4" square within 18"', () => {
    const t = field(24, 6, mage(['thorn-burst']), { B: [foe(), 8, 1], C: [foe(), 11, 4], D: [pal(), 9, 2], E: [foe(), 12, 1] }).start('A');
    act(t.dice(PASS, [10, 4], [10, 5]), 'thorn-burst', { at: [9, 2] });
    expect(['A', 'B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([0, 11, 11, 0, 0]);
    expect([...cost(t), t.left]).toEqual([7, 5, 0]);
    expect(no(t, 'thorn-burst', { at: [22, 1] })).not.toBeNull();
  });
  const growth = () => field(20, 8, mage(['spike-growth']), { B: [foe({ ap: 3 }), 10, 2], C: [foe({ ap: 3 }), 5, 2], D: [pal({ ap: 3 }), 9, 2] });
  it('pow.druidic.spike-growth (6921): 1d8 + SPI piercing the first time an enemy starts an activation in it, and no more that round', () => {
    const t = growth().start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    expect([dmg(t, 'B'), ...cost(t)]).toEqual([0, 7, 7]);
    t.end().dice([8, 5]).start('B');
    expect(dmg(t, 'B')).toBe(7);
    t.move(13, 2).move(10, 2);
    expect([dmg(t, 'B'), t.left]).toEqual([7, 0]);
    t.end().start('D');
    expect(dmg(t, 'D')).toBe(0);
  });
  it('pow.druidic.spike-growth (6921): an enemy who enters suffers it once, and nobody after the round', () => {
    const t = growth().start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().start('C').dice([8, 2]).move(9, 3);
    expect([dmg(t, 'C'), t.left]).toEqual([4, 0]);
    t.move(5, 2).move(9, 3);
    expect(dmg(t, 'C')).toBe(4);
    t.end().round().dice().start('B').end();
    expect(dmg(t, 'B')).toBe(0);
  });
  it('pow.druidic.wall-of-vines (6927): a wall that blocks movement and LOS until the round ends', () => {
    const t = field(20, 12, mage(['wall-of-vines', 'call-lightning']), { B: [foe({ ap: 3 }), 10, 0] }).start('A');
    const wall = { at: [6, 0] as [number, number], dir: t.sq(6, 1) };
    act(t.dice(PASS), 'wall-of-vines', wall);
    expect(cost(t)).toEqual([7, 6]);
    expect(t.s.zones).toHaveLength(1);
    expect(no(t, 'call-lightning', 'B')).toMatch(/LOS|sight|Blocking/i);
    t.end().round().start('A');
    expect(no(t, 'call-lightning', 'B')).toBeNull();
  });
  it('pow.druidic.wall-of-vines (6927): 1d6 + SPI slashing the first time each enemy comes beside it, and not for allies', () => {
    const t = field(20, 12, mage(['wall-of-vines']), { B: [foe({ ap: 3 }), 10, 2], D: [pal({ ap: 3 }), 3, 2] }).start('A');
    act(t.dice(PASS), 'wall-of-vines', { at: [6, 0], dir: t.sq(6, 1) });
    expect(dmg(t, 'B')).toBe(0);
    t.end().start('B').dice([6, 4]).move(7, 2);
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
    t.move(10, 2).move(7, 3);
    expect(dmg(t, 'B')).toBe(6);
    t.end().start('D').move(5, 2);
    expect(dmg(t, 'D')).toBe(0);
  });
  it('pow.druidic.wall-of-vines (6927): it is laid only where nobody stands', () => {
    const t = field(20, 12, mage(['wall-of-vines']), { B: [foe(), 6, 2] }).start('A');
    expect(no(t, 'wall-of-vines', { at: [6, 0], dir: t.sq(6, 1) })).not.toBeNull();
  });
  it('pow.druidic.quicksand (6939): Difficult Terrain, and 4" less Speed to an enemy who starts there, for that activation', () => {
    const t = field(20, 8, mage(['quicksand']), { B: [foe({ ap: 3 }), 10, 2], D: [pal({ ap: 3 }), 9, 2], C: [foe({ ap: 3 }), 15, 6] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS), 'quicksand', { at: [8, 1] });
    expect([...cost(t), spd(t, 'B')]).toEqual([8, 8, was]);
    t.end().start('B');
    expect(was - spd(t, 'B')).toBe(8);
    t.end();
    expect(spd(t, 'B')).toBe(was);
    t.start('D');
    expect(spd(t, 'D')).toBe(was);
    t.end().start('C');
    expect(spd(t, 'C')).toBe(was);
    expect(t.s.zones).toHaveLength(1);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.druidic.renewal (6945): 1d8 + SPI HP to each ally within 6" of a point within 12", and not the caster', () => {
    const hurt = { hp: 5 };
    const t = field(30, 3, mage(['renewal'], hurt), { B: [pal(hurt), 10, 0], C: [pal(hurt), 15, 0], D: [foe(hurt), 9, 1], E: [pal(hurt), 19, 0] }).start('A');
    expect(no(t, 'renewal', { at: [27, 0] })).not.toBeNull();
    act(t.dice(PASS, [8, 4]), 'renewal', { at: [10, 0] });
    expect(['A', 'B', 'C', 'D', 'E'].map((w) => t.u(w).hp)).toEqual([5, 11, 11, 5, 5]);
    expect([...cost(t), t.left]).toEqual([7, 7, 0]);
  });
  it('pow.druidic.pack-hunt (6951): +2" Speed and 1 more damage on weapon attacks for the allies who are there, until the round ends', () => {
    const t = field(24, 3, mage(['pack-hunt']), { B: [armed(0), 10, 0], C: [foe(), 11, 0], E: [pal(), 22, 1] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS), 'pack-hunt', { at: [10, 0] });
    expect([...cost(t), spd(t, 'B') - was, spd(t, 'E') - was, spd(t, 'A') - was, spd(t, 'C') - was]).toEqual([8, 8, 4, 0, 0, 0]);
    t.end().start('B').dice([10, 6]).act('attack:0', 'C');
    expect(dmg(t, 'C')).toBe(10);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
    t.end().round().start('B').dice([10, 6]).act('attack:0', 'C');
    expect([dmg(t, 'C'), spd(t, 'B')]).toEqual([10 + 9, was]);
  });
  it('pow.druidic.spore-cloud (6957): 1d6 + SPI poison to enemies, whose attack damage is rolled with Disadvantage until the round ends', () => {
    const t = field(20, 6, mage(['spore-cloud']), { B: [armed(1), 8, 1], C: [pal(), 9, 1] }).start('A');
    act(t.dice(PASS, [6, 4]), 'spore-cloud', { at: [8, 1] });
    expect([dmg(t, 'B'), dmg(t, 'C'), ...cost(t)]).toEqual([6, 0, 7, 5]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'poison' });
    t.end().start('B').dice([10, 8], [10, 2]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([5, 0]);
    t.end().round().start('B').dice([10, 8]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([5 + 11, 0]);
  });
  it('pow.druidic.river-surge (7019): enemies are Pushed 4" from the centre of the square and fall Prone, and allies are not', () => {
    const t = field(24, 12, mage(['river-surge']), { B: [foe(), 11, 4], C: [foe(), 8, 4], D: [pal(), 9, 5] }).start('A');
    act(t.dice(PASS), 'river-surge', { at: [9, 4] });
    // Directly East and West of the centre: 4 squares each.
    expect([t.u('B').sq, t.u('C').sq]).toEqual([t.sq(15, 4), t.sq(4, 4)]);
    expect([conds(t, 'B').includes('prone'), conds(t, 'C').includes('prone'), conds(t, 'D').includes('prone'), dmg(t, 'B'), ...cost(t)]).toEqual([true, true, false, 0, 7, 8]);
  });
});

describe('weather and ritual', () => {
  it('pow.druidic.weather-shift-downpour (6963): fire damage rolls lose 1d6, to no less than 0, and lightning deals 1d4 more', () => {
    const t = field(20, 1, mage(['weather-shift-downpour', 'call-lightning']), { B: [foe(), 10, 0] }).start('A');
    act(t.dice(PASS), 'weather-shift-downpour');
    expect(cost(t)).toEqual([7, 7]);
    act(t.dice(PASS, [6, 3], [6, 3], [6, 3], [4, 3]), 'call-lightning', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([14, 0]);
    t.end().round().start('A');
    act(t.dice(PASS, [6, 3], [6, 3], [6, 3]), 'call-lightning', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([25, 0]);
  });
  it('pow.druidic.weather-shift-downpour (6963): a fire roll loses the die, and never goes below 0', () => {
    C.addRule('fx.druidic-2-test.ember', 'fx.druidic-2-test.ember', { name: 'ember', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'fire' }] }] });
    const t = field(20, 1, mage(['weather-shift-downpour'], { rules: ['fx.druidic-2-test.ember'] }), { B: [foe(), 3, 0] }).start('A');
    act(t.dice(PASS), 'weather-shift-downpour');
    t.dice([8, 7], [6, 3]).act('ability:fx.druidic-2-test.ember#act.use', 'B');
    expect(dmg(t, 'B')).toBe(4);
    t.dice([8, 2], [6, 6]).act('ability:fx.druidic-2-test.ember#act.use', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([4, 0]);
  });
  it('pow.druidic.wild-dominion (7025): Druidic damage rolls deal 1d6 more of their own type until the round ends', () => {
    const t = field(20, 1, mage(['wild-dominion', 'call-lightning'], { nrg: 20 }), { B: [foe(), 10, 0] }).start('A');
    act(t.dice(PASS), 'wild-dominion');
    expect(cost(t)).toEqual([7, 15]);
    act(t.dice(PASS, [6, 2], [6, 2], [6, 2], [6, 5]), 'call-lightning', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([13, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'lightning' });
    t.end().round().start('A');
    act(t.dice(PASS, [6, 2], [6, 2], [6, 2]), 'call-lightning', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([21, 0]);
  });
  it('pow.druidic.wild-dominion (7025): a damage roll that is no Druidic Power gets nothing from it', () => {
    C.addRule('fx.druidic-2-test.spark', 'fx.druidic-2-test.spark', { name: 'spark', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'fire' }] }] });
    const t = field(20, 1, mage(['wild-dominion'], { rules: ['fx.druidic-2-test.spark'] }), { B: [foe(), 3, 0] }).start('A');
    act(t.dice(PASS), 'wild-dominion');
    t.dice([8, 5]).act('ability:fx.druidic-2-test.spark#act.use', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('pow.druidic.wild-dominion (7025): Druidic healing restores 1d6 more', () => {
    const t = field(20, 1, mage(['wild-dominion', 'renewal']), { B: [pal({ hp: 5 }), 10, 0] }).start('A');
    act(t.dice(PASS), 'wild-dominion');
    act(t.dice(PASS, [8, 4], [6, 5]), 'renewal', { at: [10, 0] });
    expect([t.u('B').hp, t.left]).toEqual([16, 0]);
  });
  it('pow.druidic.wild-dominion (7025): the delayed rolls of Spike Growth are Druidic rolls too', () => {
    const t = field(20, 8, mage(['wild-dominion', 'spike-growth']), { B: [foe({ ap: 3 }), 10, 2] }).start('A');
    act(t.dice(PASS), 'wild-dominion');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().dice([8, 5], [6, 3]).start('B');
    expect([dmg(t, 'B'), t.left]).toEqual([10, 0]);
  });
});

describe('reactions', () => {
  const roots = (side: Who) => put(['AB'], { A: mage(['roots-of-retaliation']), B: side });
  it('pow.druidic.roots-of-retaliation (6973): a melee attacker who damages the caster is Immobilized until its activation ends', () => {
    const t = roots(armed()).start('B');
    t.say('roots-of-retaliation').dice([10, 6], PASS).act('attack:0', 'A');
    expect([dmg(t, 'A') > 0, conds(t, 'B').includes('immobilized'), ...cost(t)]).toEqual([true, true, 8, 7]);
    t.end();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.druidic.roots-of-retaliation (6973): nothing when the attack does no damage, and no offer against a ranged attack', () => {
    const t = roots(armed()).set((s) => { s.units[0].av = 20; }).start('B');
    t.say('roots-of-retaliation').dice([10, 2]).act('attack:0', 'A');
    expect([conds(t, 'B').includes('immobilized'), ...cost(t)]).toEqual([false, 9, 9]);
    const r = put(['A....B'], { A: mage(['roots-of-retaliation']), B: armed(1, 'wpn.shortbow') }).start('B');
    r.say('roots-of-retaliation').free().act('attack:0', 'A');
    expect(cost(r)).toEqual([9, 9]);
  });
  it('pow.druidic.roots-of-retaliation (6973): with no activation in progress, the Immobilized lasts until the round ends', () => {
    C.addRule('fx.druidic-2-test.late', 'fx.druidic-2-test.late', { name: 'late', on: [{ at: 'roundStart', do: [{ op: 'attack', who: 'self', at: 'enemies(self, melee)' }] }] });
    const t = roots(armed(1, 'wpn.longsword', { rules: ['fx.druidic-2-test.late'] }));
    t.say('roots-of-retaliation').dice([10, 6], PASS).round();
    expect([dmg(t, 'A') > 0, conds(t, 'B').includes('immobilized')]).toEqual([true, true]);
    t.free().round();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it("pow.druidic.natures-intercept (6979): +2 AV for an ally within 6\" against that attack, and then a Push of 2\" on the attacker", () => {
    const t = put(['A...BC........'], { A: mage(['natures-intercept']), B: armed(0), C: armed(1) }).start('C');
    t.say('natures-intercept').dice(PASS, [10, 6]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.u('C').sq, ...cost(t)]).toEqual([7, t.sq(7, 0), 8, 6]);
    expect(t.u('B').av).toBe(0);
  });
  it('pow.druidic.natures-intercept (6979): not for an ally beyond 6", and not for the caster', () => {
    const far = put([`A${'.'.repeat(12)}BC....`], { A: mage(['natures-intercept']), B: armed(0), C: armed(1) }).start('C');
    far.say('roots-of-retaliation').dice([10, 6]).act('attack:0', 'B');
    expect([dmg(far, 'B'), ...cost(far)]).toEqual([9, 9, 9]);
    const me = put(['AC....'], { A: mage(['natures-intercept']), C: armed(1) }).start('C');
    me.say('natures-intercept').dice([10, 6]).act('attack:0', 'A');
    expect(cost(me)).toEqual([9, 9]);
  });
});

describe('summons', () => {
  const rows = [
    ['pow.druidic.summon-dire-wolf (6985)', 'summon-dire-wolf', 'mon.summon.dire-wolf', 6, 3, [8, 1, 0, 7]],
    ['pow.druidic.summon-great-hawk (6992)', 'summon-great-hawk', 'mon.summon.great-hawk', 12, 3, [12, 2, 0, 5]],
    ['pow.druidic.summon-thornwight (7000)', 'summon-thornwight', 'mon.summon.thornwight', 6, 4, [5, 1, 1, 8]],
  ] as const;
  for (const [name, p, key, range, nrg, [speed, sz, av, hp]] of rows) {
    it(`${name}: one Summon within ${range}" with the printed statistics, which activates at once`, () => {
      const t = field(30, 4, mage([p]), {}).start('A');
      expect(no(t, p, [range + 2, 0])).not.toBeNull();
      act(t.dice(PASS), p, [range, 0]);
      const u = t.s.units.filter((x) => x.key === key);
      expect(u).toHaveLength(1);
      expect([u[0].hp, u[0].av, speedOf(t.s, u[0], 'walk'), u[0].sq, ...cost(t)]).toEqual([hp, av, speed * 2, t.sq(range, 0), 7, 9 - nrg]);
      t.end();
      expect(t.s.active).toBe(u[0].id);
      expect(sizeNow(t.s, u[0])).toBe(sz);
    });
  }
  it('pow.druidic.summon-great-hawk (6992): it has Fly 12"', () => {
    const t = field(30, 4, mage(['summon-great-hawk']), {}).start('A');
    act(t.dice(PASS), 'summon-great-hawk', [6, 0]);
    expect(speedOf(t.s, t.s.units.find((x) => x.key === 'mon.summon.great-hawk')!, 'fly')).toBe(24);
  });
});

describe('what the Summons bite with', () => {
  const attacks = [
    ['pow.druidic.summon-dire-wolf (6985)', 'dire-wolf', 'bite', 8],
    ['pow.druidic.summon-great-hawk (6992)', 'great-hawk', 'rake', 6],
    ['pow.druidic.summon-thornwight (7000)', 'thornwight', 'barbed-club', 6],
  ] as const;
  for (const [name, k, a, die] of attacks) {
    it(`${name}: the printed damage and rider of its ${a}`, () => {
      const t = field(30, 4, mage([`summon-${k}`]), { B: [foe({ ap: 3 }), 6, 0] }).start('A');
      act(t.dice(PASS), `summon-${k}`, [k === 'great-hawk' ? 4 : 5, 0]);
      t.end();
      const was = spd(t, 'B');
      const n = k === 'thornwight' ? 2 : 1;
      t.dice(...Array.from({ length: n }, () => [die, die - 2] as [number, number])).act(`nat:mon.summon.${k}.${a}`, 'B');
      expect(dmg(t, 'B')).toBe(n * (die - 2));
      if (k === 'dire-wolf') expect(was - spd(t, 'B')).toBe(4);
      if (k === 'great-hawk') expect(t.u('B').rules.map((r) => C.rules.get(r.r)?.name)).toContain('Great Hawk Rake');
      // 2" directly away from the Thornwight, which stands to the West.
      if (k === 'thornwight') expect(t.u('B').sq).toBe(t.sq(8, 0));
    });
  }
});

describe('Monster Groups', () => {
  const beast = (x: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', group: 1, hp: 40, ...x });
  const orc = (x: Partial<Who> = {}): Who => ({ m: 'mon.orc', group: 1, hp: 40, ...x });
  const tree = (t: Table, w: string): number => t.u(w).sq;
  const zombie = (x: Partial<Who> = {}): Who => ({ m: 'mon.zombie', group: 1, hp: 40, ...x });
  it('pow.druidic.monster-lure (7007): R-12: the Group goes for the enemy of its own that the caster chose, ally of the caster or not', () => {
    const at = (cast: boolean): number => {
      const t = field(40, 6, mage(['monster-lure']), { W: [zombie(), 12, 0], P: [pal({ hp: 60 }), 14, 0], R: [foe({ hp: 60 }), 9, 0] });
      t.start('A');
      if (cast) { act(t.dice(PASS), 'monster-lure', 'W', 'P'); expect(cost(t)).toEqual([8, 8]); }
      t.end().free().start('W');
      return tree(t, 'W');
    };
    // R is an ally of the Group, and no target for it.
    expect([at(true), at(false)]).toEqual([13, 13]);
  });
  // RC532 7085: "Choose one visible enemy of that group within 12" of any Monster in that Group. When that group activates this round, that enemy is its Primary Target."
  it('pow.druidic.monster-lure (7007): not at an enemy beyond 12" of the Group, nor at one of its allies; and 12" is the Range', () => {
    const t = field(70, 6, mage(['monster-lure']), { W: [zombie(), 12, 0], P: [pal({ hp: 60 }), 14, 0], Q: [pal({ hp: 60 }), 30, 0], R: [foe(), 16, 0], X: [zombie({ group: 2 }), 40, 0] }).start('A');
    expect(no(t, 'monster-lure', 'X')).not.toBeNull();
    expect(['P', 'Q'].map((w) => no(t, 'monster-lure', 'W', w) === null)).toEqual([true, false]);
  });  it('pow.druidic.monster-lure (7007): a Group hostile to all is not neutral', () => {
    const t = field(20, 3, mage(['monster-lure']), { W: [zombie(), 8, 0] }).set((s) => { s.groups[0].hostileToAll = true; }).start('A');
    expect(no(t, 'monster-lure', 'W')).not.toBeNull();
  });
  it('pow.druidic.beast-pacification (7013): no attacks by the whole Group this round, and only a Group of Beasts alone', () => {
    const t = field(30, 4, mage(['beast-pacification']), { W: [beast(), 8, 0], V: [beast(), 8, 2], P: [pal({ hp: 60 }), 10, 0], X: [orc({ group: 2 }), 6, 3] }).start('A');
    expect(no(t, 'beast-pacification', 'X')).not.toBeNull();
    act(t.dice(PASS), 'beast-pacification', 'W');
    expect(cost(t)).toEqual([8, 8]);
    t.end().free().start('W');
    t.end().start('V');
    expect(t.evs('attack')).toHaveLength(0);
    expect(dmg(t, 'P')).toBe(0);
    t.end().round().start('W');
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('pow.druidic.beast-pacification (7013): damage to one of them frees the whole Group', () => {
    const t = field(30, 4, mage(['beast-pacification', 'call-lightning']), { W: [beast(), 8, 0], V: [beast(), 8, 2], P: [pal({ hp: 60 }), 9, 2] }).start('A');
    act(t.dice(PASS), 'beast-pacification', 'W');
    act(t.dice(PASS, [6, 1], [6, 1], [6, 1]), 'call-lightning', 'W');
    t.end().free().start('V');
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('pow.druidic.beast-pacification (7013): a mixed Group cannot be chosen', () => {
    const t = field(20, 4, mage(['beast-pacification']), { W: [beast(), 8, 0], O: [orc(), 8, 2] }).start('A');
    expect(no(t, 'beast-pacification', 'W')).not.toBeNull();
  });
});
