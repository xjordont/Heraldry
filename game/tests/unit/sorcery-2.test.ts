import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { flag } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';

const FULL = 'fx.sorcery-2-test.full', WARD = 'fx.sorcery-2-test.ward';
beforeAll(async () => {
  await ready('sorcery-2');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(WARD, WARD, { name: 'ward', mods: [{ q: 'immune', v: 'fire' }] });
});
const P = 'pow.sorcery.';
/** SPI 2, 9 AP, 20 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 20, lvl: 5, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.includes('.') ? i : P + i)), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const sword = (x: Partial<Who> = {}): Who => foe({ plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; if (who.A && u.side === 0 && u.kind === 'hero') u.nrg = 20; } });
const open = (n: number, w = 12): string[] => Array.from({ length: n }, () => '.'.repeat(w));
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2], CRIT: [number, number] = [20, 20];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const at = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];
const area = (x: number, y: number, extra: object = {}) => ({ at: [x, y] as [number, number], ...extra });

describe('areas and chains', () => {
  it('pow.sorcery.volatile-fireball (6485): one roll of 3d4 + SPI fire for every enemy in a 4" square, and no ally', () => {
    const t = put(['A.........', '..........', '....BC....', '....D..E..', '....F.....'], { A: mage(['volatile-fireball']), B: foe(), C: foe(), D: pal(), E: foe(), F: foe({ rules: [WARD] }) }).start('A');
    act(t.dice(PASS, [4, 3], [4, 3], [4, 2]), 'volatile-fireball', area(4, 2));
    expect(['B', 'C', 'D', 'E', 'F'].map((w) => dmg(t, w))).toEqual([10, 10, 0, 0, 0]);
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').hp]).toEqual([7, 17, 20]);
    expect(t.left).toBe(0);
  });
  it('pow.sorcery.volatile-fireball (6485): Range 24", and Blood 2 after a failed Casting Check', () => {
    const t = put(['A' + '.'.repeat(29)], { A: mage(['volatile-fireball']), B: foe() }).start('A');
    expect(no(t, 'volatile-fireball', area(27, 0))).not.toBeNull();
    act(t.dice(FAIL, [4, 1], [4, 2], [4, 1]), 'volatile-fireball', area(20, 0));
    expect(t.u('A').hp).toBe(18);
  });
  it('pow.sorcery.chain-shock (6491): 2d6 + SPI to the first, one roll of 2d4 + SPI to two more, each within 6" of the one before', () => {
    const t = put(['........C.......E', '.................', 'A...B............', '.................', '...........D.....'], { A: mage(['chain-shock']), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    expect(no(t, 'chain-shock', 'B', ['D'])).not.toBeNull();
    expect(no(t, 'chain-shock', 'B', ['B'])).not.toBeNull();
    expect(no(t, 'chain-shock', 'B', ['C', 'D', 'E'])).not.toBeNull();
    act(t.dice(PASS, [6, 3], [6, 4], [4, 1], [4, 2]), 'chain-shock', 'B', ['C', 'D']);
    expect(['B', 'C', 'D'].map((w) => dmg(t, w))).toEqual([9, 5, 5]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'lightning' });
    expect(t.left).toBe(0);
  });
  it('pow.sorcery.chain-shock (6491): "up to": one target alone is enough, and every target is in Range', () => {
    const t = put(['A.......................B'], { A: mage(['chain-shock']), B: foe() }).start('A');
    expect(no(t, 'chain-shock', 'B')).not.toBeNull();
    const u = put(['A.B'], { A: mage(['chain-shock']), B: foe() }).start('A');
    act(u.dice(PASS, [6, 3], [6, 4]), 'chain-shock', 'B');
    expect(dmg(u, 'B')).toBe(9);
    expect(u.left).toBe(0);
  });
  it('pow.sorcery.shardstorm (6580): one roll of 2d6 + SPI piercing to every enemy in a 4" square', () => {
    const t = put(['A.....', '..BC..', '..D...'], { A: mage(['shardstorm']), B: foe(), C: foe(), D: pal() }).start('A');
    act(t.dice(PASS, [6, 3], [6, 4]), 'shardstorm', area(2, 0));
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D'), t.u('A').nrg]).toEqual([9, 9, 0, 17]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('pow.sorcery.shatterwave (6503): 2d8 + SPI lightning, and each is Pushed 2" directly away from the chosen centre (R-193; one diagonal step, 1.5")', () => {
    const t = put(['ABCD......', ...open(9, 10)], { A: mage(['shatterwave']), B: foe(), C: foe(), D: pal() }).set((s) => { const w = s.map.w; [s.units[1].sq, s.units[2].sq, s.units[3].sq] = [3 * w + 3, 5 * w + 5, 3 * w + 5]; }).start('A');
    act(t.dice(PASS, [8, 5], [8, 4]), 'shatterwave', area(4, 4));
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D')]).toEqual([11, 11, 0]);
    expect([at(t, 'B'), at(t, 'C'), at(t, 'D')]).toEqual([[2, 2], [6, 6], [5, 3]]);
  });
});

describe('single targets', () => {
  it('pow.sorcery.soul-burn (6497): 2d8 + SPI psychic at 18", and the caster loses 1 AP more', () => {
    const t = put(['A.................B', 'C'.padEnd(19, '.')], { A: mage(['soul-burn']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [8, 5], [8, 4]), 'soul-burn', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([11, 6, 17]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic' });
  });
  it('pow.sorcery.soul-burn (6497): the loss stops at 0 AP', () => {
    const t = put(['A.B'], { A: mage(['soul-burn'], { ap: 2 }), B: foe() }).start('A');
    act(t.dice(PASS, [8, 5], [8, 4]), 'soul-burn', 'B');
    expect(t.u('A').ap).toBe(0);
  });
  it('pow.sorcery.frost-coffin (6509): a failed STR Check Immobilizes, and the first AP that they spend this round costs 1d6 + SPI ice, once', () => {
    const t = put(['A...B.......'], { A: mage(['frost-coffin']), B: sword({ ap: 9 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'frost-coffin', 'B');
    expect(conds(t, 'B')).toContain('immobilized');
    expect(dmg(t, 'B')).toBe(0);
    t.end().start('B').dice([6, 4]).act('wait');
    expect(dmg(t, 'B')).toBe(6);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    t.act('wait');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
  });
  it('pow.sorcery.frost-coffin (6509): a passed Check does nothing, and the damage is gone with the round', () => {
    const t = put(['A...B'], { A: mage(['frost-coffin']), B: sword({ ap: 9 }) }).start('A');
    act(t.dice(PASS, [20, 18]), 'frost-coffin', 'B');
    expect(conds(t, 'B')).not.toContain('immobilized');
    act(t.dice(PASS, [20, 2]), 'frost-coffin', 'B');
    t.end().round().start('B').act('wait');
    expect(dmg(t, 'B')).toBe(0);
  });
  it('pow.sorcery.frost-coffin (6509): a Monster is Immobilized without rolling, and its spent AP never costs it damage (R-11)', () => {
    const t = put(['A.....W'], { A: mage(['frost-coffin']), W: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS), 'frost-coffin', 'W');
    expect(conds(t, 'W')).toContain('immobilized');
    t.free().end().start('W');
    expect(t.evs('damage')).toHaveLength(0);
  });
  it('pow.sorcery.rift-jab (6515): the caster teleports to a chosen square within 1" of the target, then deals 2d6 + SPI arcane', () => {
    const t = put(['ABC.........', ...open(4, 12)], { A: mage(['rift-jab']), B: foe(), C: foe() }).set((s) => { s.units[1].sq = 2 * s.map.w + 8; s.units[2].sq = 2 * s.map.w + 9; }).start('A');
    expect(no(t, 'rift-jab', 'B', [7, 1])).not.toBeNull();   // diagonal: not within 1" (R-218)
    expect(no(t, 'rift-jab', 'B', [6, 2])).not.toBeNull();
    expect(no(t, 'rift-jab', 'B', [9, 2])).not.toBeNull();   // occupied
    act(t.dice(PASS, [6, 3], [6, 4]), 'rift-jab', 'B', [8, 1]);
    expect([at(t, 'A'), dmg(t, 'B'), t.u('A').nrg]).toEqual([[8, 1], 9, 16]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
  });
  it('pow.sorcery.rift-jab (6515): the destination is in the Range and in LOS', () => {
    const t = put(['A...........B..'], { A: mage(['rift-jab']), B: foe() }).start('A');
    expect(no(t, 'rift-jab', 'B', [13, 0])).not.toBeNull();
    expect(no(t, 'rift-jab', 'B', [11, 0])).toBeNull();
  });
  it('pow.sorcery.vital-surge (6521): +2 AP for 1 AP and 0 NRG, and 2 HP are lost whatever the Casting Check shows, once', () => {
    for (const die of [PASS, FAIL]) {
      const t = put(['A...'], { A: mage(['vital-surge'], { ap: 3, av: 5 }) }).start('A');
      act(t.dice(die), 'vital-surge');
      expect([t.u('A').ap, t.u('A').hp, t.u('A').nrg]).toEqual([4, 18, 20]);
      expect(no(t, 'vital-surge')).toMatch(/round|once/i);
    }
  });
  it('pow.sorcery.vital-surge (6521): Empower 1 NRG makes the Blood Price 1', () => {
    const t = put(['A...'], { A: mage(['vital-surge']) }).start('A');
    act(t.dice(FAIL), 'vital-surge', { opts: ['emp:0'] });
    expect([t.u('A').hp, t.u('A').nrg]).toEqual([19, 19]);
  });
  it('pow.sorcery.overcharge (6527): +1 damage of the primary type on Sorcery damage rolls until the end of the round', () => {
    const t = put(['A...B'], { A: mage(['overcharge', 'soul-burn']), B: foe({ hp: 90 }) }).start('A');
    act(t.dice(FAIL), 'overcharge');
    expect([t.u('A').nrg, t.u('A').hp]).toEqual([16, 17]);
    act(t.dice(PASS, [8, 5], [8, 4]), 'soul-burn', 'B');
    expect(dmg(t, 'B')).toBe(12);
    t.end().round().start('A');
    act(t.dice(PASS, [8, 5], [8, 4]), 'soul-burn', 'B');
    expect(dmg(t, 'B')).toBe(23);
  });
  it('pow.sorcery.overcharge (6527): no other damage gains it, and the delayed damage of a Sorcery does', () => {
    const t = put(['A...B'], { A: mage(['overcharge', 'frost-coffin', 'pow.arcane.arcane-dart'], { plain: [0, 0, 2, 2] }), B: sword({ ap: 9 }) }).start('A');
    act(t.dice(PASS), 'overcharge');
    t.dice(PASS, [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    const dart = dmg(t, 'B');
    expect(dart).toBe(3);
    act(t.dice(PASS, [20, 2]), 'frost-coffin', 'B');
    t.end().start('B').dice([6, 4]).act('wait');
    expect(dmg(t, 'B') - dart).toBe(7);
  });
  it('pow.sorcery.stormskin (6532): +2 AV and no Push or Pull, for an ally or oneself, until the end of the round', () => {
    const t = put(['A...B.......C'], { A: mage(['stormskin', 'gravity-lash', 'crackling-jolt']), B: pal(), C: foe() }).start('A');
    expect(no(t, 'stormskin', 'C')).not.toBeNull();
    expect(no(t, 'stormskin', 'A')).toBeNull();
    const av = () => t.u('B').av;
    const before = av();
    act(t.dice(PASS), 'stormskin', 'B');
    const k = (kind: string) => flag(t.s, 'noForced', t.id('B'), { e: { kind } });
    expect([k('push'), k('pull'), k('slide')]).toEqual([true, true, false]);
    act(t.dice(PASS), 'gravity-lash', 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
    expect([t.u('A').nrg, before]).toEqual([16, before]);
    t.free().end().round();
    expect(k('push')).toBe(false);
  });
  it('pow.sorcery.stormskin (6532): the AV takes 2 from physical damage', () => {
    const t = put(['AB.....', '.C.....'], { A: mage(['stormskin']), B: pal(), C: sword() }).start('A');
    act(t.dice(PASS), 'stormskin', 'B');
    t.end().start('C').dice([10, 5]).act('attack:0', 'B');
    expect(dmg(t, 'B')).toBe(8 - 2);
  });
  it('pow.sorcery.black-flame (6538): 3d6 + SPI fire, and a Monster uses no AI Step until the end of its next activation', () => {
    const t = put(['A.....W'], { A: mage(['black-flame']), W: { m: 'mon.dire-wolf', hp: 60 } }).start('A');
    act(t.dice(PASS, [6, 3], [6, 3], [6, 3]), 'black-flame', 'W');
    expect(dmg(t, 'W')).toBe(11);
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(true);
    t.free().end().round();
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(true);
    t.start('W').end();
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(false);
  });
  it('pow.sorcery.black-flame (6538): a Hero is only burned', () => {
    const t = put(['A.....B'], { A: mage(['black-flame']), B: foe() }).start('A');
    act(t.dice(PASS, [6, 3], [6, 3], [6, 3]), 'black-flame', 'B');
    expect([dmg(t, 'B'), flag(t.s, 'noAiSteps', t.id('B'))]).toEqual([11, false]);
  });
  it('pow.sorcery.element-roulette (6599): 1d4 picks fire, ice, lightning, or arcane, and 3d6 + SPI of it is dealt', () => {
    ['fire', 'ice', 'lightning', 'arcane'].forEach((type, i) => {
      const t = put(['A...B'], { A: mage(['element-roulette']), B: foe() }).start('A');
      act(t.dice(PASS, [4, i + 1], [6, 3], [6, 3], [6, 3]), 'element-roulette', 'B');
      expect([dmg(t, 'B'), t.u('A').nrg]).toEqual([11, 18]);
      expect(t.evs('damage')[0]).toMatchObject({ type });
    });
  });
  it('pow.sorcery.element-roulette (6599): a Critical Cast adds one die of the rolled type', () => {
    const t = put(['A...B'], { A: mage(['element-roulette']), B: foe() }).start('A');
    act(t.dice(CRIT, [4, 2], [6, 3], [6, 3], [6, 3], [6, 4]), 'element-roulette', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([15, 0]);
  });
});

describe('Reactions', () => {
  it('pow.sorcery.spite-barrier (6544): 2d6 + SPI off the damage, and 1d6 + SPI arcane back within 6" after it', () => {
    const t = put(['AB.....'], { A: mage(['spite-barrier']), B: sword() }).start('B').say('spite-barrier');
    t.dice(PASS, [10, 9], [6, 1], [6, 2], [6, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('A').nrg, t.left]).toEqual([12 - 5, 6, 15, 0]);
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'arcane' });
  });
  it('pow.sorcery.spite-barrier (6544): not below 0, and no retaliation beyond 6"', () => {
    const u = put(['A.......B'], { A: mage(['spite-barrier']), B: mage(['soul-burn'], { side: 1 }) }).start('B').say('spite-barrier');
    u.dice(PASS, PASS, [8, 1], [8, 1], [6, 6], [6, 6]).act(`power:${P}soul-burn`, 'A');
    expect([dmg(u, 'A'), dmg(u, 'B'), u.left]).toEqual([0, 0, 0]);
    const t = put(['A......B'], { A: mage(['spite-barrier']), B: mage(['soul-burn'], { side: 1 }) }).start('B').say('spite-barrier');
    t.dice(PASS, PASS, [8, 5], [8, 4], [6, 1], [6, 1]).act(`power:${P}soul-burn`, 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.left]).toEqual([11 - 4, 0, 0]);
  });
  it('pow.sorcery.null-blink (6550): teleports up to 6" away, the attack then misses its reach, and the nearest enemy takes 1d6 + SPI arcane', () => {
    const t = put(['AB..........', '............'], { A: mage(['null-blink']), B: sword() }).start('B').say('null-blink');
    t.stop = false;
    t.say(String(t.sq(0, 5)));
    t.dice(PASS, [6, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('A').nrg]).toEqual([0, 6, 17]);
    expect(at(t, 'A')).toEqual([0, 5]);
  });
  it('pow.sorcery.null-blink (6550): an attack that can still reach goes on, and no enemy beyond 6" is struck', () => {
    const t = put(['AB..........'], { A: mage(['null-blink']), B: sword() }).start('B').say('null-blink');
    t.stop = true;
    t.dice(PASS).act('attack:0', 'A');
    while (t.ask && !t.ask.options.some((o) => o.sq !== undefined)) t.answer(t.ask.options.find((o) => o.id.includes('null-blink'))!.id);
    const far = t.ask!.options.filter((o) => o.sq !== undefined).map((o) => o.sq! % t.s.map.w);
    expect(Math.max(...far)).toBe(6);
  });
  it('pow.sorcery.chaos-field (6556): a Monster fails without rolling, loses its AI Steps and no AP, and a Hero who fails loses 1 AP', () => {
    const t = put(['A.........', '....WB....', '.....C....'], { A: mage(['chaos-field']), W: { m: 'mon.dire-wolf' }, B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 18]), 'chaos-field', area(3, 0));
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(true);
    expect([t.u('B').ap, t.u('C').ap, t.u('W').ap, t.left]).toEqual([2, 3, t.u('W').ap, 0]);
    expect(flag(t.s, 'noAiSteps', t.id('B'))).toBe(false);
  });
});

describe('ground, movement, and help', () => {
  it('pow.sorcery.heat-mirage (6562): LOS through the square is blocked until the end of the round', () => {
    const t = put(['A.........B', '...........'], { A: mage(['heat-mirage', 'soul-burn']), B: foe() }).start('A');
    act(t.dice(PASS), 'heat-mirage', area(4, 0));
    expect(no(t, 'soul-burn', 'B')).toMatch(/sight|LOS|see/i);
    t.end().round().start('A');
    expect(no(t, 'soul-burn', 'B')).toBeNull();
  });
  it('pow.sorcery.heat-mirage (6562): an enemy who starts an activation in it takes 1d6 + the SPI of the caster in fire, once, and no ally', () => {
    const t = put(['A.........', '....B.C...'], { A: mage(['heat-mirage']), B: foe(), C: pal() }).start('A');
    act(t.dice(PASS), 'heat-mirage', area(3, 0));
    t.end().dice([6, 4]).start('B');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
    t.end().start('B').end().start('C');
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([6, 0]);
  });
  it('pow.sorcery.gravity-lash (6568): a Pull of 4" toward the caster, and then 1d6 + SPI arcane to them and one adjacent combatant of choice', () => {
    const t = put(['A.........B', '#####K#Q###'], { A: mage(['gravity-lash']), B: foe(), K: foe(), Q: foe() }).start('A').say('West, 4', 'Q');
    act(t.dice(PASS, [6, 4]), 'gravity-lash', 'B');
    expect(at(t, 'B')).toEqual([6, 0]);
    expect([dmg(t, 'B'), dmg(t, 'K'), dmg(t, 'Q'), t.u('A').nrg]).toEqual([6, 0, 6, 18]);
  });
  it('pow.sorcery.gravity-lash (6568): the caster counts as a combatant, and nobody adjacent means no damage', () => {
    const t = put(['A....B'], { A: mage(['gravity-lash']), B: foe() }).start('A');
    act(t.dice(PASS, [6, 4]), 'gravity-lash', 'B');
    expect([at(t, 'B'), dmg(t, 'B'), dmg(t, 'A')]).toEqual([[1, 0], 6, 6]);
    const u = put(['A.........B'], { A: mage(['gravity-lash']), B: foe() }).start('A');
    act(u.dice(PASS), 'gravity-lash', 'B');
    expect([at(u, 'B'), dmg(u, 'B')]).toEqual([[6, 0], 0]);
  });
  it('pow.sorcery.wicked-haste (6574): an ally, not the caster, gains +4" Speed and 1 AP until the end of the round', () => {
    const t = put(['A.B.C'], { A: mage(['wicked-haste']), B: pal({ ap: 2 }), C: foe() }).start('A');
    expect(no(t, 'wicked-haste', 'A')).not.toBeNull();
    expect(no(t, 'wicked-haste', 'C')).not.toBeNull();
    const spd = speedOf(t.s, t.u('B'), 'walk');
    act(t.dice(PASS), 'wicked-haste', 'B');
    expect([speedOf(t.s, t.u('B'), 'walk'), t.u('B').ap, t.u('A').nrg]).toEqual([spd + 8, 3, 19]);
    t.end().round();
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(spd);
  });
  it('pow.sorcery.mindhook (6586): a failed SPI Check Slides them up to 3" toward their nearest enemy', () => {
    const t = put(['A.........B'], { A: mage(['mindhook']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect([at(t, 'B'), t.u('A').nrg]).toEqual([[7, 0], 17]);
    const u = put(['A...B'], { A: mage(['mindhook']), B: foe() }).start('A');
    act(u.dice(PASS, [20, 18]), 'mindhook', 'B');
    expect(at(u, 'B')).toEqual([4, 0]);
  });
  it('pow.sorcery.mindhook (6586): it stops before they are adjacent, also on a diagonal', () => {
    const t = put(['A...B'], { A: mage(['mindhook']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([2, 0]);
    const u = put(['AB...', ...open(4, 5)], { A: mage(['mindhook']), B: foe() }).set((s) => { s.units[0].sq = 0; s.units[1].sq = 3 * s.map.w + 3; }).start('A');
    act(u.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(u, 'B')).toEqual([2, 2]);
  });
  it('pow.sorcery.mindhook (6586): the caster chooses among tied nearest enemies', () => {
    const t = put(['A.....B.....C'], { A: mage(['mindhook']), B: foe(), C: pal() }).start('A').say('C');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([9, 0]);
  });
  it('pow.sorcery.summon-rift-hound (6592): one Rift Hound within 6", which replaces the one from before', () => {
    const t = put(['A.........', '..........'], { A: mage(['summon-rift-hound']) }).start('A');
    expect(no(t, 'summon-rift-hound', [8, 0])).not.toBeNull();
    act(t.dice(PASS), 'summon-rift-hound', [3, 0]);
    const hounds = () => t.s.units.filter((u) => u.key === 'mon.summon.rift-hound' && u.at === 'in');
    expect(hounds()[0]).toMatchObject({ hp: 7, av: 0 });
    expect(t.u('A').nrg).toBe(16);
    t.free().end().end().round().start('A');
    act(t.dice(PASS), 'summon-rift-hound', [5, 0]);
    expect(hounds()).toHaveLength(1);
  });
});
