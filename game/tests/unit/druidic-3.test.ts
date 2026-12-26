import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';
import { sizeNow } from '../../src/engine/unit.ts';

const FULL = 'fx.druidic-3-test.full';
beforeAll(async () => {
  await ready('druidic-3', 'druidic-2', 'summons');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 30 }] });
});
const P = 'pow.druidic.';
/** SPI 2, 9 AP, 20 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 20, lvl: 9, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const zombie = (x: Partial<Who> = {}): Who => ({ m: 'mon.zombie', group: 1, hp: 40, ...x });
const beast = (x: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', group: 1, hp: 40, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const open = (w: number, h: number): string[] => Array.from({ length: h }, () => '.'.repeat(w));
/** A at the top left (or at `me`) with a Power, and others at [x, y]. */
const field = (w: number, h: number, a: Who, at: Record<string, [Who, number, number]>, me: [number, number] = [0, 0]): Table => {
  const rows = open(w, h).map((r) => r.split(''));
  rows[me[1]][me[0]] = 'A';
  for (const [k, [, cx, cy]] of Object.entries(at)) rows[cy][cx] = k;
  return put(rows.map((r) => r.join('')), { A: a, ...Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v[0]])) });
};
const PASS: [number, number] = [20, 15];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const spd = (t: Table, w: string): number => speedOf(t.s, t.u(w), 'walk');
const cost = (t: Table): number[] => [t.u('A').ap, t.u('A').nrg];
/** A rule that lets its holder deal so much damage of a type, with no Check. */
const zap = (type: 'fire' | 'ice'): string => {
  const id = `fx.druidic-3-test.zap-${type}`;
  C.addRule(id, id, { name: id, acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type }] }] });
  return id;
};
/** Puts A's one weapon in hand. */
const wield = (t: Table): Table => t.set((s) => {
  const u = s.units[t.id('A')], e = u.items[0].e, two = e.includes('bow');
  Object.assign(u, { weapons: [{ w: e, i: 0, hands: two ? 2 : 1 }] });
  u.items[0].slot = (two ? 'both' : 'main') as never;
});
const useZap = (t: Table, type: string, who: string): Table => t.act(`ability:fx.druidic-3-test.zap-${type}#act.use`, who);
const d6 = (...r: number[]): [number, number][] => r.map((x) => [6, x]);

describe('single targets and areas', () => {
  it('pow.druidic.tempest-strike (7036): 5d6 + SPI lightning at 24", for 3 AP and 5 NRG', () => {
    const t = field(30, 1, mage(['tempest-strike']), { B: [foe(), 24, 0], C: [foe(), 26, 0] }).start('A');
    expect(no(t, 'tempest-strike', 'C')).not.toBeNull();
    act(t.dice(PASS, ...d6(1, 2, 3, 4, 5)), 'tempest-strike', 'B');
    expect([dmg(t, 'B'), ...cost(t), t.left]).toEqual([17, 6, 15, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'lightning' });
  });
  it('pow.druidic.earthshaker (7042): 4d6 + SPI blunt and Prone for the enemies in a 6" square', () => {
    const t = field(20, 8, mage(['earthshaker']), { B: [foe(), 7, 1], C: [foe(), 12, 6], D: [pal(), 9, 3], E: [foe(), 13, 1] }).start('A');
    act(t.dice(PASS, ...d6(1, 2, 3, 4)), 'earthshaker', { at: [9, 3] });
    expect(['B', 'C', 'D', 'E'].map((w) => [dmg(t, w), conds(t, w).includes('prone')])).toEqual([[12, true], [12, true], [0, false], [0, false]]);
    expect([...cost(t), t.left]).toEqual([7, 14, 0]);
  });
  it('pow.druidic.volcano-bloom (7053): 3d8 + SPI fire to every combatant in the 4" square, allies too', () => {
    const t = field(20, 8, mage(['volcano-bloom']), { B: [foe(), 8, 1], D: [pal(), 11, 4], E: [foe(), 12, 1] }).start('A');
    act(t.dice(PASS, [8, 2], [8, 3], [8, 4]), 'volcano-bloom', { at: [9, 2] });
    expect([dmg(t, 'B'), dmg(t, 'D'), dmg(t, 'E'), ...cost(t), t.left]).toEqual([11, 11, 0, 7, 14, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
  });
  it('pow.druidic.volcano-bloom (7053): the caster is a combatant in the area too', () => {
    const t = field(10, 8, mage(['volcano-bloom']), {}, [3, 3]).start('A');
    act(t.dice(PASS, [8, 2], [8, 3], [8, 4]), 'volcano-bloom', { at: [3, 3] });
    expect(dmg(t, 'A')).toBe(11);
  });
  it('pow.druidic.greater-renewal (7065): 2d8 + SPI HP to each ally within 6" of the point, and not the caster', () => {
    const hurt = { hp: 2 };
    const t = field(30, 3, mage(['greater-renewal'], hurt), { B: [pal(hurt), 10, 0], C: [pal(hurt), 15, 0], D: [foe(hurt), 9, 1], E: [pal(hurt), 19, 0] }).start('A');
    expect(no(t, 'greater-renewal', { at: [27, 0] })).not.toBeNull();
    act(t.dice(PASS, [8, 4], [8, 5]), 'greater-renewal', { at: [10, 0] });
    expect(['A', 'B', 'C', 'D', 'E'].map((w) => t.u(w).hp)).toEqual([2, 13, 13, 2, 2]);
    expect([...cost(t), t.left]).toEqual([7, 15, 0]);
  });
  it('pow.druidic.avatar-of-the-wild (7071): +2 AV, +2" Speed, and 1d8 more of the weapon\'s type on melee damage, until the round ends', () => {
    const t = field(20, 1, mage(['avatar-of-the-wild'], { plain: [3, 3, 0, 2], rec: { items: [{ e: 'wpn.dagger', q: 1 }] } }), { B: [armed(), 1, 0] }).start('A');
    const was = spd(t, 'A');
    act(t.dice(PASS), 'avatar-of-the-wild');
    expect([spd(t, 'A') - was, ...cost(t)]).toEqual([4, 7, 16]);
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(7);
    t.end().round();
    expect(spd(t, 'A')).toBe(was);
  });
  it('pow.druidic.avatar-of-the-wild (7071): the 1d8 goes on a melee attack and on no ranged one', () => {
    for (const [w, at, die, want] of [['wpn.longsword', 1, 8, 5 + 3 + 4], ['wpn.shortbow', 4, 6, 5 + 3]] as const) {
      const t = field(20, 1, mage(['avatar-of-the-wild'], { plain: [3, 3, 0, 2], rec: { items: [{ e: w, q: 1 }] } }), { B: [foe(), at, 0] }).start('A');
      act(t.dice(PASS), 'avatar-of-the-wild');
      wield(t);
      t.dice([die, 5], ...(w === 'wpn.longsword' ? [[8, 4] as [number, number]] : [])).act('attack:0', 'B');
      expect([dmg(t, 'B'), t.left]).toEqual([want, 0]);
    }
  });
});

describe('walls, rings, and silence', () => {
  it('pow.druidic.primeval-barrier (7059): an 8" wall that blocks LOS, and 2d6 + SPI piercing once for each enemy who comes beside it', () => {
    const t = field(20, 12, mage(['primeval-barrier', 'tempest-strike']), { B: [foe({ ap: 3 }), 10, 2], D: [pal({ ap: 3 }), 3, 2] }).start('A');
    act(t.dice(PASS), 'primeval-barrier', { at: [6, 0], dir: t.sq(6, 1) });
    expect([t.s.zones[0].cells.length, ...cost(t), dmg(t, 'B')]).toEqual([8, 7, 16, 0]);
    t.end().start('D').move(5, 2);
    expect(dmg(t, 'D')).toBe(0);
    t.end().start('B').dice(...d6(3, 4)).move(7, 2);
    expect([dmg(t, 'B'), t.left]).toEqual([9, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
    t.move(10, 2).move(7, 3);
    expect(dmg(t, 'B')).toBe(9);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.druidic.primeval-barrier (7059): LOS does not pass it, and nobody is under it', () => {
    const t = field(20, 12, mage(['primeval-barrier', 'tempest-strike']), { B: [foe(), 10, 0], C: [foe(), 6, 3] }).start('A');
    expect(no(t, 'primeval-barrier', { at: [6, 0], dir: t.sq(6, 1) })).not.toBeNull();
    // C stands beside it and touches it (R-10).
    act(t.dice(PASS, ...d6(3, 4)), 'primeval-barrier', { at: [5, 0], dir: t.sq(5, 1) });
    expect(no(t, 'tempest-strike', 'B')).toMatch(/LOS|sight|Blocking/i);
  });
  const ring = () => field(20, 20, mage(['wildfire-ring']), { B: [foe({ ap: 3 }), 15, 10], C: [foe({ ap: 3 }), 11, 10], D: [pal({ ap: 3 }), 15, 9] }, [9, 9]).start('A');
  it('pow.druidic.wildfire-ring (7137): 3d8 + SPI fire to an enemy the first time they cross out, once a round', () => {
    const t = ring();
    act(t.dice(PASS), 'wildfire-ring', { at: [9, 9] });
    expect([t.s.zones[0].cells.length, ...cost(t), dmg(t, 'C')]).toEqual([36, 8, 14, 0]);
    t.end().start('C').dice([8, 1], [8, 2], [8, 3]).move(15, 11);
    expect([dmg(t, 'C'), t.left]).toEqual([8, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
    t.move(11, 11);
    expect(dmg(t, 'C')).toBe(8);
  });
  it('pow.druidic.wildfire-ring (7137): in, too, and allies are not affected, and it stays where it was cast', () => {
    const t = ring();
    act(t.dice(PASS), 'wildfire-ring', { at: [9, 9] });
    const cells = [...t.s.zones[0].cells];
    t.move(9, 13);
    expect(t.s.zones[0].cells).toEqual(cells);
    t.end().start('D').move(10, 9);
    expect(dmg(t, 'D')).toBe(0);
    t.end().start('B').dice([8, 1], [8, 2], [8, 3]).move(11, 11);
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
    t.move(15, 10);
    expect(dmg(t, 'B')).toBe(8);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.druidic.natures-silence (7148): a failed SPI Check stops Powers, Special Abilities, and Reactions until the round ends', () => {
    const t = field(20, 8, mage(['natures-silence']), { B: [foe({ rec: { powers: [`${P}tempest-strike`] }, ap: 3, nrg: 9, rules: [zap('fire')] }), 8, 1], C: [foe(), 9, 1], D: [pal(), 10, 1] }).start('A');
    act(t.dice(PASS, [20, 2], [20, 19]), 'natures-silence', { at: [9, 2] });
    expect([...cost(t), t.left]).toEqual([7, 15, 0]);
    const names = (w: string): string[] => t.u(w).rules.map((r) => C.rules.get(r.r)?.name ?? '');
    expect([names('B').includes("Nature's Silence"), names('C').includes("Nature's Silence"), names('D').includes("Nature's Silence")]).toEqual([true, false, false]);
    t.end().start('B');
    expect(t.no(`power:${P}tempest-strike`, 'A')).not.toBeNull();
    expect(t.no('ability:fx.druidic-3-test.zap-fire#act.use', 'A')).not.toBeNull();
    expect([flag(t.s, 'noReact', t.id('B')), flag(t.s, 'noReact', t.id('C'))]).toEqual([true, false]);
    t.end().round().start('B');
    expect(t.no('ability:fx.druidic-3-test.zap-fire#act.use', 'A')).toBeNull();
  });
  it('pow.druidic.natures-silence (7148): a Boss instead loses AI Steps and has Disadvantage on one attack damage roll', () => {
    const t = field(20, 8, mage(['natures-silence']), { W: [beast(), 8, 1], P: [pal({ hp: 60 }), 10, 1] }).set((s) => { s.units[1].mon!.boss = true; }).start('A');
    act(t.dice(PASS), 'natures-silence', { at: [9, 2] });
    const names = t.u('W').rules.map((r) => C.rules.get(r.r)?.name ?? '').filter((n) => n.startsWith("Nature's"));
    expect(names.sort()).toEqual(["Nature's Silence: first damage roll", "Nature's Silence: no AI Steps"]);
    expect([flag(t.s, 'noAiSteps', t.id('W')), flag(t.s, 'noReact', t.id('W')), flag(t.s, 'noPower', t.id('W'))]).toEqual([true, false, false]);
    // Their activation comes when A's ends. Disadvantage on its first damage roll: a second die, and the lower counts.
    t.dice([8, 6], [8, 2]).end();
    // 1d8 + 2, and the lower die is 2.
    expect([dmg(t, 'P'), t.left]).toEqual([4, 0]);
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(false);
  });
});

describe('weather', () => {
  it('pow.druidic.weather-shift-blizzard (7048): -2" Speed for whoever is not flying, and 1d6 more ice damage, until the round ends', () => {
    const t = field(20, 1, mage(['weather-shift-blizzard'], { rules: [zap('ice')] }), { B: [foe(), 3, 0] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS), 'weather-shift-blizzard');
    expect([was - spd(t, 'B'), ...cost(t)]).toEqual([4, 7, 16]);
    useZap(t.dice([8, 5], [6, 3]), 'ice', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
    t.end().round();
    expect(spd(t, 'B')).toBe(was);
  });
  it('pow.druidic.weather-shift-blizzard (7048): ranged attacks and non-area damaging ranged Powers beyond 12" roll with Disadvantage', () => {
    const t = field(30, 14, mage(['weather-shift-blizzard', 'tempest-strike'], { nrg: 30 }), { B: [foe(), 13, 0], C: [foe(), 0, 12] }).start('A');
    act(t.dice(PASS), 'weather-shift-blizzard');
    act(t.dice(PASS, ...d6(5, 5, 5, 5, 5, 1)), 'tempest-strike', 'B');
    // One die more, and the highest is dropped.
    expect([dmg(t, 'B'), t.left]).toEqual([23, 0]);
    act(t.dice(PASS, ...d6(1, 2, 3, 4, 5)), 'tempest-strike', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([17, 0]);
  });
  it('pow.druidic.weather-shift-blizzard (7048): a flier keeps their Speed, and an Area of Effect beyond 12" rolls as usual', () => {
    C.addRule('fx.druidic-3-test.wings', 'fx.druidic-3-test.wings', { name: 'wings', mods: [{ q: 'fly', v: 6 }] });
    const t = field(30, 8, mage(['weather-shift-blizzard', 'earthshaker'], { nrg: 30 }), { B: [foe({ rules: ['fx.druidic-3-test.wings'] }), 14, 1] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS), 'weather-shift-blizzard');
    expect(spd(t, 'B')).toBe(was);
    act(t.dice(PASS, ...d6(1, 2, 3, 4)), 'earthshaker', { at: [14, 2] });
    expect([dmg(t, 'B'), t.left]).toEqual([12, 0]);
  });
  it('pow.druidic.weather-shift-galefront (7109): a Range of 6" goes no lower, and being Pushed beside a feature needs the Check too (D-610)', () => {
    const t = put(['A.....C...', '..........', '....B..#..', '..........'], { A: mage(['weather-shift-galefront'], { rec: { items: [{ e: 'wpn.javelin', q: 1 }] } }), B: foe(), C: foe() });
    t.start('A');
    act(t.dice(PASS), 'weather-shift-galefront');
    wield(t);
    expect(t.no('attack:0:thrown', 'C')).toBeNull();
    C.addRule('fx.druidic-3-test.nudge', 'fx.druidic-3-test.nudge', { name: 'nudge', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'push', to: 'tgt', d: 1 }] }] });
    t.set((s) => { s.units[0].rules.push({ r: 'fx.druidic-3-test.nudge' } as never); s.units[t.id('B')].sq = 2 * s.map.w + 5; });
    t.dice([20, 2]).act('ability:fx.druidic-3-test.nudge#act.use', 'B');
    expect(conds(t, 'B')).toContain('prone');
  });
  it('pow.druidic.weather-shift-galefront (7109): ranged weapons lose 2" of Range, to no less than 6", and Pushes go 2" farther', () => {
    const t = field(40, 1, mage(['weather-shift-galefront'], { plain: [3, 3, 0, 2], rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } }), { B: [foe(), 11, 0] }).start('A');
    wield(t);
    expect(t.no('attack:0', 'B')).toBeNull();
    act(t.dice(PASS), 'weather-shift-galefront');
    wield(t);
    expect(cost(t)).toEqual([7, 15]);
    const far = t.no('attack:0', 'B');
    expect(far).not.toBeNull();
    C.addRule('fx.druidic-3-test.shove', 'fx.druidic-3-test.shove', { name: 'shove', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'push', to: 'tgt', d: 2 }] }] });
    t.set((s) => { s.units[0].rules.push({ r: 'fx.druidic-3-test.shove' } as never); }).act('ability:fx.druidic-3-test.shove#act.use', 'B');
    expect(t.u('B').sq).toBe(t.sq(15, 0));
    t.end().round().start('A').act('ability:fx.druidic-3-test.shove#act.use', 'B');
    expect(t.u('B').sq).toBe(t.sq(17, 0));
  });
  it('pow.druidic.weather-shift-galefront (7109): a move that ends beside a terrain feature needs a DEX Check, and Monsters fail it', () => {
    const t = put(['A.........', '..........', '....#.....', '..........', 'B........W'], { A: mage(['weather-shift-galefront']), B: foe({ ap: 3 }), W: zombie() }).start('A');
    act(t.dice(PASS), 'weather-shift-galefront');
    t.end().start('B').dice().move(1, 4);
    expect(conds(t, 'B')).not.toContain('prone');
    t.dice([20, 2]).move(3, 2);
    expect([conds(t, 'B').includes('prone'), t.left]).toEqual([true, 0]);
    t.end().start('W').free();
    expect(t.evs('cond').length).toBeGreaterThan(0);
  });
  it('pow.druidic.weather-shift-galefront (7109): a Monster fails without a roll', () => {
    const t = put(['A.........', '..........', '..#.......', '.....W....'], { A: mage(['weather-shift-galefront']), W: zombie() }).start('A');
    act(t.dice(PASS), 'weather-shift-galefront');
    t.end().dice().start('W');
    const w = t.u('W');
    const beside = Math.abs((w.sq % t.s.map.w) - 2) <= 1 && Math.abs(Math.floor(w.sq / t.s.map.w) - 2) <= 1;
    if (beside) expect(conds(t, 'W')).toContain('prone');
    expect(beside).toBe(true);
  });
  it('pow.druidic.weather-shift-heat-haze (7114): targets beyond 12" have Cover, fire deals 1d6 more, and ice 1d6 less', () => {
    const t = field(30, 1, mage(['weather-shift-heat-haze'], { rules: [zap('fire'), zap('ice')] }), { B: [foe(), 3, 0] }).start('A');
    act(t.dice(PASS), 'weather-shift-heat-haze');
    expect(cost(t)).toEqual([7, 17]);
    useZap(t.dice([8, 5], [6, 3]), 'fire', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
    useZap(t.dice([8, 5], [6, 2]), 'ice', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([11, 0]);
    useZap(t.dice([8, 2], [6, 6]), 'ice', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([11, 0]);
  });
  it('pow.druidic.weather-shift-heat-haze (7114): a shot at 13" is against Cover, and one at 12" is not', () => {
    const shot = (x: number, shift: boolean): number => {
      const t = field(30, 1, mage(['weather-shift-heat-haze'], { plain: [3, 3, 0, 2], rec: { items: [{ e: 'wpn.longbow', q: 1 }] } }), { B: [foe(), x, 0] }).start('A');
      if (shift) act(t.dice(PASS), 'weather-shift-heat-haze');
      wield(t);
      t.free().act('attack:0', 'B');
      return t.evs('damage')[0]?.n as number ?? -1;
    };
    // Same seed, same dice: Cover takes something from the roll at 13" and nothing at 12".
    expect(shot(12, true)).toBe(shot(12, false));
    expect(shot(13, true)).not.toBe(shot(13, false));
  });
  it('pow.druidic.verdant-dominion (7143): Druidic damage and healing get 1d8 more until the round ends, and nothing else does', () => {
    const t = field(20, 6, mage(['verdant-dominion', 'tempest-strike', 'greater-renewal'], { nrg: 30, rules: [zap('fire')] }), { B: [foe(), 10, 0], C: [pal({ hp: 2 }), 5, 4] }).start('A');
    act(t.dice(PASS), 'verdant-dominion');
    expect(cost(t)).toEqual([8, 24]);
    useZap(t.dice([8, 3]), 'fire', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([3, 0]);
    act(t.dice(PASS, ...d6(1, 1, 1, 1, 1), [8, 6]), 'tempest-strike', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([3 + 13, 0]);
    act(t.dice(PASS, [8, 1], [8, 1], [8, 5]), 'greater-renewal', { at: [5, 3] });
    expect([t.u('C').hp, t.left]).toEqual([11, 0]);
    t.end().round().start('A');
    act(t.dice(PASS, ...d6(1, 1, 1, 1, 1)), 'tempest-strike', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([16 + 7, 0]);
  });
});

describe('reactions', () => {
  it('pow.druidic.storm-shelter (7076): 2d8 + SPI off the Area of Effect for each ally within 6" of a point, for 1 AP and 5 NRG', () => {
    const t = field(30, 6, mage(['storm-shelter']), { B: [pal(), 8, 1], C: [pal(), 9, 1], E: [foe({ rec: { powers: [`${P}earthshaker`] }, ap: 3, nrg: 9 }), 20, 1] }).start('E');
    t.stop = true;
    t.dice(PASS, PASS, ...d6(3, 3, 3, 3), [8, 2], [8, 3]).act(`power:${P}earthshaker`, { at: [9, 2] });
    // A chooses the Reaction, and then the point that it protects around.
    t.answer(t.ask!.options.find((o) => o.id.includes('storm-shelter'))!.id);
    t.decide({ n: t.ask!.n, act: { k: 'sel', sel: [{ sq: [t.sq(9, 1)] }] } });
    t.stop = false;
    while (t.ask && t.ask.domain !== 'act') t.answer('no');
    expect([...cost(t)]).toEqual([8, 15]);
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([5, 5]);
  });
  it('pow.druidic.vengeance-of-thorns (7082): 3d6 + SPI piercing and a Push of 2" on the enemy who damaged the caster', () => {
    const t = field(10, 1, mage(['vengeance-of-thorns']), { B: [armed(), 1, 0] }).start('B');
    t.say('vengeance-of-thorns').dice([10, 6], PASS, ...d6(1, 2, 3)).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('B').sq, ...cost(t), t.left]).toEqual([9, 8, t.sq(3, 0), 8, 15, 0]);
    expect(t.evs('damage')[1]).toMatchObject({ type: 'piercing' });
  });
  it('pow.druidic.vengeance-of-thorns (7082): nothing is spent when the attack does no damage, and a Power that harms sets it off too', () => {
    const t = field(10, 1, mage(['vengeance-of-thorns']), { B: [armed(), 1, 0] }).set((s) => { s.units[0].av = 20; }).start('B');
    t.say('vengeance-of-thorns').dice([10, 2]).act('attack:0', 'A');
    expect([dmg(t, 'B'), ...cost(t)]).toEqual([0, 9, 20]);
    const p = field(30, 1, mage(['vengeance-of-thorns']), { B: [foe({ rec: { powers: [`${P}tempest-strike`] }, ap: 3, nrg: 9 }), 20, 0] }).start('B');
    p.say('vengeance-of-thorns').dice(PASS, ...d6(1, 1, 1, 1, 1), PASS, ...d6(1, 2, 3)).act(`power:${P}tempest-strike`, 'A');
    expect([dmg(p, 'B'), ...cost(p)]).toEqual([8, 8, 15]);
  });
});

describe('summons', () => {
  const rows = [
    ['pow.druidic.summon-bear-guardian (7088)', 'summon-bear-guardian', 'mon.summon.bear-guardian', 6, 1, 1, 10],
    ['pow.druidic.summon-treant (7095)', 'summon-treant', 'mon.summon.treant', 4, 3, 2, 12],
  ] as const;
  for (const [name, p, key, speed, sz, av, hp] of rows) {
    it(`${name}: one Summon within 6" with the printed statistics`, () => {
      const t = field(30, 4, mage([p]), {}).start('A');
      expect(no(t, p, [8, 0])).not.toBeNull();
      act(t.dice(PASS), p, [4, 0]);
      const u = t.s.units.filter((x) => x.key === key);
      expect(u).toHaveLength(1);
      expect([u[0].hp, u[0].av, speedOf(t.s, u[0], 'walk'), sizeNow(t.s, u[0]), ...cost(t)]).toEqual([hp, av, speed * 2, sz, 7, 14]);
    });
  }
  it('pow.druidic.summon-bear-guardian (7088): the Maul is 2d8 slashing and Pushes 2" directly away', () => {
    const t = field(30, 4, mage(['summon-bear-guardian']), { B: [foe(), 5, 0] }).start('A');
    act(t.dice(PASS), 'summon-bear-guardian', [4, 0]);
    t.end().dice([8, 3], [8, 4]).act('nat:mon.summon.bear-guardian.maul', 'B');
    expect([dmg(t, 'B'), t.u('B').sq]).toEqual([7, t.sq(7, 0)]);
  });
  it('pow.druidic.summon-treant (7095): the Slam is 2d6 blunt, and an allied Hero within 2" has +2 AV', () => {
    const t = field(30, 4, mage(['summon-treant']), { B: [foe(), 7, 0] }).start('A');
    act(t.dice(PASS), 'summon-treant', [4, 0]);
    t.end().dice([6, 3], [6, 4]).act('nat:mon.summon.treant.slam', 'B');
    expect(dmg(t, 'B')).toBe(7);
    const av = (): number => sum(t.s, 'av', t.id('A'));
    expect(av()).toBe(0);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(3, 0); });
    expect(av()).toBe(2);
  });
  it('pow.druidic.summon-carrion-hounds (7102): two Hounds, each within 3" of a point within 12", with the printed statistics', () => {
    const t = field(30, 8, mage(['summon-carrion-hounds']), {}).start('A');
    expect(no(t, 'summon-carrion-hounds', [14, 1])).not.toBeNull();
    act(t.dice(PASS), 'summon-carrion-hounds', [10, 3]);
    const l = t.s.units.filter((x) => x.key === 'mon.summon.carrion-hound');
    expect(l.map((u) => [u.hp, u.av, speedOf(t.s, u, 'walk'), sizeNow(t.s, u)])).toEqual([[5, 1, 16, 1], [5, 1, 16, 1]]);
    for (const u of l) expect(Math.max(Math.abs((u.sq % 30) - 10), Math.abs(Math.floor(u.sq / 30) - 3))).toBeLessThanOrEqual(3);
    expect(cost(t)).toEqual([7, 14]);
  });
  it('pow.druidic.summon-carrion-hounds (7102): the Bite is 2d6 piercing, once an activation, with no Reactions for whom it damages', () => {
    const t = field(30, 8, mage(['summon-carrion-hounds']), { B: [foe(), 6, 3] }).start('A');
    act(t.dice(PASS), 'summon-carrion-hounds', [5, 3]);
    t.stop = true;
    t.end();
    if (t.ask?.point === 'activate') t.answer(t.ask.options[0].id);
    t.stop = false;
    const hound = t.u(t.s.active);
    t.set((s) => { s.units[hound.id].sq = t.sq(5, 3); });
    t.dice([6, 3], [6, 4]).act('nat:mon.summon.carrion-hound.bite', 'B');
    expect(dmg(t, 'B')).toBe(7);
    expect(t.u('B').rules.map((r) => C.rules.get(r.r)?.name)).toContain('Carrion Hound Bite');
    expect(t.no('nat:mon.summon.carrion-hound.bite', 'B')).not.toBeNull();
  });
});

describe('Monster Groups', () => {
  it('pow.druidic.monster-stampede (7119): each Monster goes up to 6" to its nearest enemy, and each within 1" deals 1d6 + SPI blunt', () => {
    const t = field(30, 8, mage(['monster-stampede']), { W: [zombie(), 12, 1], V: [zombie(), 12, 5], P: [pal({ hp: 60 }), 17, 1], Q: [foe(), 26, 5] }).start('A');
    act(t.dice(PASS, [6, 3], [6, 4]), 'monster-stampede', 'W');
    // W is 5" from P and ends beside them. V is 14" from Q, and 6" is as far as it goes, toward the nearer P.
    expect(t.u('W').sq).toBe(t.sq(16, 1));
    expect([...cost(t)]).toEqual([7, 16]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'blunt' });
    expect(t.s.units.filter((u) => u.kind === 'monster').map((u) => u.acted)).toEqual([false, false]);
  });
  it('pow.druidic.monster-stampede (7119): two that reach the same enemy each deal their own damage, and a diagonal neighbour is not within 1"', () => {
    const t = field(30, 8, mage(['monster-stampede']), { W: [zombie(), 12, 3], V: [zombie(), 22, 3], P: [pal({ hp: 60 }), 17, 3] }).start('A');
    act(t.dice(PASS, [6, 3], [6, 4]), 'monster-stampede', 'W');
    expect([t.u('W').sq, t.u('V').sq, dmg(t, 'P'), t.left]).toEqual([t.sq(16, 3), t.sq(18, 3), 11, 0]);
  });
  it('pow.druidic.monster-stampede (7119): the caster is an enemy of the Monster as any other, and one that is out of reach does nothing to them', () => {
    const t = field(30, 3, mage(['monster-stampede']), { W: [zombie(), 11, 0] }).start('A');
    act(t.dice(PASS), 'monster-stampede', 'W');
    expect([t.u('W').sq, dmg(t, 'A'), t.left]).toEqual([t.sq(5, 0), 0, 0]);
  });
  it('pow.druidic.monster-stampede (7119): a Monster that sees no enemy does not move', () => {
    const t = put(['A.....#..W', '......#...', '######....'], { A: mage(['monster-stampede']), W: zombie() }).start('A');
    if (!no(t, 'monster-stampede', 'W')) { act(t.dice(PASS), 'monster-stampede', 'W'); expect(t.u('W').sq).toBe(t.sq(9, 0)); }
    else expect(no(t, 'monster-stampede', 'W')).toMatch(/LOS|sight|Blocking/i);
  });
  it('pow.druidic.beast-commander (7125): you choose the movement and the targets of the Group in its next activation', () => {
    const t = field(30, 4, mage(['beast-commander']), { W: [beast(), 8, 0], X: [zombie({ group: 2 }), 6, 3], P: [pal({ hp: 60 }), 14, 0] }).start('A');
    expect(no(t, 'beast-commander', 'X')).not.toBeNull();
    act(t.dice(PASS), 'beast-commander', 'W');
    expect(cost(t)).toEqual([7, 16]);
    t.end().free();
    t.stop = true;
    t.start('W');
    expect(t.ask?.u !== undefined && t.ask.side).toBe(0);
  });
  it('pow.druidic.beast-commander (7125): after the Group has activated it has no effect, and the NRG is spent', () => {
    const t = field(30, 4, mage(['beast-commander']), { W: [beast(), 8, 0] }).set((s) => { s.units[1].acted = true; }).start('A');
    t.set((s) => { s.units[1].acted = true; });
    act(t.dice(PASS), 'beast-commander', 'W');
    expect([t.u('W').rules.some((r) => C.rules.get(r.r)?.name === 'Beast Commander'), ...cost(t)]).toEqual([false, 7, 16]);
  });
  it('pow.druidic.maelstrom (7131): 3d6 + SPI blunt and a Pull of 3" toward the centre, for enemies alone', () => {
    const t = field(30, 12, mage(['maelstrom']), { B: [foe(), 8, 4], C: [foe(), 13, 4], E: [pal(), 9, 6] }).start('A');
    // 725: "Choose the origin square before measuring a cone, line, or placed area", and 737: "The origin must be one of the central squares".
    // So (10, 4) is the centre (R-193). B stops there, and C, one step short of it, collides with B for 1d6 more.
    act(t.dice(PASS, ...d6(1, 2, 3), [6, 4]), 'maelstrom', { at: [10, 4] });
    expect([dmg(t, 'B'), t.u('B').sq, dmg(t, 'C'), t.u('C').sq, dmg(t, 'E'), ...cost(t)]).toEqual([8, t.sq(10, 4), 12, t.sq(11, 4), 0, 7, 15]);
  });
  it('pow.druidic.maelstrom (7131): whoever suffers a Collision takes 1d6 blunt more', () => {
    const rows = open(30, 12).map((r) => r.split(''));
    rows[11][20] = 'A'; rows[4][8] = 'B'; rows[4][9] = 'E'; rows[5][9] = 'F'; rows[3][9] = 'G';
    const t = put(rows.map((r) => r.join('')), { A: mage(['maelstrom']), B: foe(), E: pal(), F: pal(), G: pal() }).start('A');
    act(t.dice(PASS, ...d6(1, 2, 3), [6, 4]), 'maelstrom', { at: [10, 4] });
    expect([dmg(t, 'B'), t.u('B').sq, t.left]).toEqual([12, t.sq(8, 4), 0]);
  });
});
