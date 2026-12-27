import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { flag } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';

const FULL = 'fx.audit-sorcery-2.full';
beforeAll(async () => {
  await ready('sorcery-2');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 30 }] });
});
const P = 'pow.sorcery.';
/** SPI 2, 9 AP, 30 NRG, 20 HP. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 30, hp: 20, lvl: 5, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.includes('.') ? i : P + i)), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const sword = (x: Partial<Who> = {}): Who => foe({ plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; if (u.x !== undefined && u.kind === 'hero' && u.nrg > 0) u.nrg = 30; } });
const PASS: [number, number] = [20, 15], CRIT: [number, number] = [20, 20];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const at = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];
const area = (x: number, y: number) => ({ at: [x, y] as [number, number] });
const place = (t: Table, ...xy: [number, number][]): Table => t.set((s) => { xy.forEach(([x, y], i) => { s.units[i].sq = y * s.map.w + x; }); });
const open = (n: number, w = 12): string[] => Array.from({ length: n }, () => '.'.repeat(w));
const dice = (n: number, d: number, r: number): [number, number][] => Array.from({ length: n }, () => [d, r]);

describe('Mindhook (6586)', () => {
  it('pow.sorcery.mindhook (6590): it is a Slide, so Stormskin (6535) does not stop it', () => {
    const t = put(['A.....B....C'], { A: mage(['mindhook']), B: mage(['stormskin'], { side: 1 }), C: foe() }).start('B');
    act(t.dice(PASS), 'stormskin', 'B');
    t.end().start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([3, 0]);
    expect(t.evs('forced')[0]).toMatchObject({ k: 'slide' });
  });
  it('pow.sorcery.mindhook (6590): a Critical Cast lengthens it by 2", and it still stops before they are adjacent', () => {
    const t = put(['A...B'], { A: mage(['mindhook']), B: foe() }).start('A').say('critMove');
    act(t.dice(CRIT, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([2, 0]);
    const u = put(['A.........B'], { A: mage(['mindhook']), B: foe() }).start('A').say('critMove');
    act(u.dice(CRIT, [20, 2]), 'mindhook', 'B');
    expect(at(u, 'B')).toEqual([5, 0]);
  });
  it('pow.sorcery.mindhook (6590): with one more target, each goes toward its own nearest enemy', () => {
    const t = put(['........C', 'A........', '.........', '........B'], { A: mage(['mindhook']), B: foe(), C: foe() }).start('A').say('target', 'C');
    act(t.dice(CRIT, [20, 2], [20, 2]), 'mindhook', 'B');
    expect(t.evs('forced').map((e) => (e as never as { u: number }).u)).toEqual([t.id('B'), t.id('C')]);
    expect([at(t, 'B')[0], at(t, 'C')[0]].every((x) => x <= 6)).toBe(true);
  });
  it('pow.sorcery.mindhook (6590): Difficult Terrain takes 2" of the 3" (1385), also when only one square of room is left', () => {
    const t = put(['A.dB'], { A: mage(['mindhook']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([2, 0]);
  });
  it('pow.sorcery.mindhook (6590): the nearest enemy counts also when the caster cannot see them', () => {
    const t = put(['A......B...C', '............'], { A: mage(['mindhook']), B: pal(), C: foe({ hidden: true }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([9, 0]);
  });
  it('pow.sorcery.mindhook (6590): who is adjacent already stays, and a Monster fails without rolling', () => {
    const t = put(['AB......W'], { A: mage(['mindhook']), B: foe(), W: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([1, 0]);
    const u = put(['A.......W'], { A: mage(['mindhook']), W: { m: 'mon.dire-wolf' } }).start('A');
    act(u.dice(PASS), 'mindhook', 'W');
    expect(at(u, 'W')).toEqual([5, 0]);
  });
});

describe('the others', () => {
  it('pow.sorcery.volatile-fireball (6489): with Overcharge, one more fire damage for each enemy', () => {
    const t = put(['A...BC'], { A: mage(['volatile-fireball', 'overcharge']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'overcharge');
    act(t.dice(PASS, ...dice(3, 4, 2)), 'volatile-fireball', area(4, 0));
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([9, 9]);
  });
  it('pow.sorcery.chain-shock (6495) and pow.sorcery.overcharge (6530): two damage rolls, 1 more on each, and none from a second Overcharge', () => {
    const t = put(['A..B...', '.......', '......C'], { A: mage(['chain-shock', 'overcharge']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'overcharge'); act(t.dice(PASS), 'overcharge');
    act(t.dice(PASS, [6, 3], [6, 4], [4, 1], [4, 2]), 'chain-shock', 'B', ['C']);
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([10, 6]);
  });
  it('pow.sorcery.soul-burn (6501): a Critical Cast adds 1d8, and a failure costs Blood 2 beside the AP', () => {
    const t = put(['A...B'], { A: mage(['soul-burn']), B: foe() }).start('A');
    act(t.dice(CRIT, [8, 2], [8, 3], [8, 4]), 'soul-burn', 'B');
    expect([dmg(t, 'B'), t.u('A').ap]).toEqual([11, 6]);
    act(t.dice([20, 2], [8, 2], [8, 3]), 'soul-burn', 'B');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([18, 3]);
  });
  it('pow.sorcery.shatterwave (6507): walls beside them stop the Push', () => {
    const t = place(put(['AB..........', '............', '.####.......', '..#.........', '..#.........', ...open(6)], { A: mage(['shatterwave']), B: foe() }), [11, 10], [3, 3]).start('A');
    // R-193: the centre is the chosen square (4, 4), so there is one way for B to go.
    act(t.dice(PASS, ...dice(2, 8, 4)), 'shatterwave', area(4, 4));
    expect(dmg(t, 'B')).toBe(10);
    expect([at(t, 'B'), t.evs('collision').length]).toEqual([[3, 3], 1]);
  });
  it('pow.sorcery.frost-coffin (6513): once Immobilized is gone, spending AP costs nothing', () => {
    const t = put(['A...B'], { A: mage(['frost-coffin']), B: foe({ ap: 5 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'frost-coffin', 'B');
    t.set((s) => { s.units[t.id('B')].cond = []; }).end().start('B').act('wait');
    expect(dmg(t, 'B')).toBe(0);
  });
  it('pow.sorcery.frost-coffin (6513): AP spent on a Reaction is AP spent', () => {
    const t = put(['AB', '..'], { A: { ...mage(['frost-coffin'], { plain: [3, 3, 0, 2] }), rec: { powers: [`${P}frost-coffin`], items: [{ e: 'wpn.longsword', q: 1 }] } }, B: foe({ ap: 5 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'frost-coffin', 'B');
    t.say('react.dodge').dice([6, 4], [10, 5], [20, 20]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
  });
  it('pow.sorcery.rift-jab (6519): a Large target is measured from its nearest square, on every side, and a diagonal neighbour is within 1" (2.6, owner)', () => {
    const t = place(put(['AW..........', ...open(7)], { A: mage(['rift-jab']), W: { m: 'mon.ogre', hp: 60 } }), [0, 0], [5, 3]).start('A');
    expect(t.u('W').sz).toBe(2);
    expect(no(t, 'rift-jab', 'W', [7, 4])).toBeNull();
    expect(no(t, 'rift-jab', 'W', [6, 5])).toBeNull();
    expect(no(t, 'rift-jab', 'W', [4, 3])).toBeNull();
    expect(no(t, 'rift-jab', 'W', [7, 5])).toBeNull();
    expect(no(t, 'rift-jab', 'W', [7, 6])).not.toBeNull();
    expect(no(t, 'rift-jab', 'W', [8, 5])).not.toBeNull();
    expect(no(t, 'rift-jab', 'W', [8, 4])).not.toBeNull();
  });
  it('pow.sorcery.rift-jab (6518): the destination has to be in LOS', () => {
    const u = put(['A..#.', '..B#.', '.....'], { A: mage(['rift-jab']), B: foe() }).start('A');
    expect(no(u, 'rift-jab', 'B', [2, 0])).toBeNull();
    expect(no(u, 'rift-jab', 'B', [3, 1])).not.toBeNull();
  });
  it('pow.sorcery.vital-surge (6524): may be cast again in the next round', () => {
    const t = put(['A...'], { A: mage(['vital-surge']) }).start('A');
    act(t.dice(PASS), 'vital-surge');
    t.end().round().start('A');
    expect(no(t, 'vital-surge')).toBeNull();
  });
  it('pow.sorcery.stormskin (6536): two casts of it are still +2 AV', () => {
    const t = put(['AB'], { A: mage(['stormskin']), B: sword() }).start('A');
    act(t.dice(PASS), 'stormskin', 'A'); act(t.dice(PASS), 'stormskin', 'A');
    t.end().start('B').dice([10, 7]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(10 - 2);
  });
  it('pow.sorcery.black-flame (6542): a Boss loses its AI Steps as well', () => {
    const t = put(['A.......W', ...open(3, 9)], { A: mage(['black-flame']), W: { m: 'mon.the-ancient-void-dragon' } }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS, ...dice(3, 6, 3)), 'black-flame', 'W');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(true);
  });
  it('pow.sorcery.spite-barrier (6549): from an area, only what the caster suffers is reduced, and the retaliation comes once', () => {
    const t = put(['A.C.B'], { A: mage(['spite-barrier']), C: pal(), B: mage(['shardstorm'], { side: 1, hp: 60 }) }).start('B').say('spite-barrier');
    t.dice(PASS, PASS, [6, 3], [6, 4], [6, 1], [6, 2], [6, 5]).act(`power:${P}shardstorm`, area(1, 0));
    expect([dmg(t, 'A'), dmg(t, 'C'), dmg(t, 'B'), t.left]).toEqual([4, 9, 7, 0]);
  });
  it('pow.sorcery.spite-barrier (6549): a hazard is a source too, and nobody is there to strike back at', () => {
    const t = put(['Ax..B'], { A: mage(['spite-barrier']), B: foe() }, { feature: { x: { hazard: { roll: '9', type: 'fire' } } as never } }).start('A').say('spite-barrier');
    t.dice(PASS, [6, 1], [6, 2]).move(1, 0);
    expect([dmg(t, 'A'), dmg(t, 'B'), t.left]).toEqual([9 - 5, 0, 0]);
  });
  it('pow.sorcery.null-blink (6555): out of sight of a ranged attacker, the attack has no effect', () => {
    const t = put(['...A......B', '....###....', '....###....', '...........'], { A: mage(['null-blink']), B: foe({ plain: [0, 3, 0, 0], rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'main' }] } }) }).start('B');
    t.say('null-blink', String(t.sq(3, 2)));
    t.dice(PASS).act('attack:0', 'A');
    expect([at(t, 'A'), dmg(t, 'A'), dmg(t, 'B')]).toEqual([[3, 2], 0, 0]);
  });
  it('pow.sorcery.null-blink (6555): the nearest enemy is measured from the new space', () => {
    const t = put(['AB......C'], { A: mage(['null-blink']), B: sword(), C: foe() }).start('B').say('null-blink', '6');
    t.dice(PASS, [6, 4]).act('attack:0', 'A');
    expect([at(t, 'A'), dmg(t, 'A'), dmg(t, 'B'), dmg(t, 'C')]).toEqual([[6, 0], 0, 0, 6]);
  });
  it('pow.sorcery.chaos-field (6560): AP does not fall below 0, and an ally rolls nothing', () => {
    const t = put(['A...BC'], { A: mage(['chaos-field']), B: foe({ ap: 0 }), C: pal() }).start('A');
    act(t.dice(PASS, [20, 2]), 'chaos-field', area(4, 0));
    expect([t.u('B').ap, t.u('C').ap, t.left]).toEqual([0, 3, 0]);
  });
  it('pow.sorcery.heat-mirage (6566): two of them burn an enemy once, and who only walks in is not burned', () => {
    const t = put(['A....B...C'], { A: mage(['heat-mirage']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'heat-mirage', area(4, 0)); act(t.dice(PASS), 'heat-mirage', area(3, 0));
    t.end().dice([6, 1]).start('B').end().start('C').move(7, 0);
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([3, 0, 0]);
  });
  it('pow.sorcery.gravity-lash (6572): the damage of an adjacent target that cannot move, and the roll is shared', () => {
    const t = put(['AB', 'C.'], { A: mage(['gravity-lash']), B: foe(), C: pal() }).start('A').say('2');
    act(t.dice(PASS, [6, 5]), 'gravity-lash', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'A')]).toEqual([7, 7, 0]);
  });
  it('pow.sorcery.wicked-haste (6578): the AP is gone with the round, and a second cast adds no Speed', () => {
    const t = put(['A.B'], { A: mage(['wicked-haste']), B: pal({ ap: 1 }) }).start('A'), spd = speedOf(t.s, t.u('B'), 'walk');
    act(t.dice(PASS), 'wicked-haste', 'B');
    expect(t.u('B').ap).toBe(2);
    act(t.dice(PASS), 'wicked-haste', 'B');
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(spd + 2 * 4);
    const twin = put(['A.B'], { A: mage([]), B: pal({ ap: 1 }) }).start('A').end().round();
    t.end().round();
    expect(t.u('B').ap).toBe(twin.u('B').ap);
  });
  it('pow.sorcery.shardstorm (6584): AV takes from piercing damage, for each target alone', () => {
    const t = put(['A..BC'], { A: mage(['shardstorm']), B: foe({ av: 3 }), C: foe() }).start('A');
    act(t.dice(PASS, [6, 3], [6, 4]), 'shardstorm', area(3, 0));
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([6, 9]);
  });
  it('pow.sorcery.summon-rift-hound (6597): 2d6 + the SPI of the caster arcane, and whoever it damages has no Reactions this round', () => {
    const t = put(['A.B', '...'], { A: mage(['summon-rift-hound']), B: foe() }).start('A');
    act(t.dice(PASS), 'summon-rift-hound', [1, 0]);
    t.end();
    const h = t.s.units.find((u) => u.key === 'mon.summon.rift-hound')!;
    if (!h.acting) t.start(h.id);
    t.dice([6, 3], [6, 4]).act('nat:mon.summon.rift-hound.bite', 'B');
    expect([dmg(t, 'B'), flag(t.s, 'noReact', t.id('B'))]).toEqual([9, true]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
    t.free().end().round();
    expect(flag(t.s, 'noReact', t.id('B'))).toBe(false);
  });
  it('pow.sorcery.element-roulette (6603): Overcharge adds 1 of the rolled type', () => {
    const t = put(['A...B'], { A: mage(['element-roulette', 'overcharge']), B: foe() }).start('A');
    act(t.dice(PASS), 'overcharge');
    act(t.dice(PASS, [4, 3], ...dice(3, 6, 2)), 'element-roulette', 'B');
    expect(dmg(t, 'B')).toBe(9);
    expect(t.evs('damage').map((e) => (e as never as { type: string }).type)).toEqual(['lightning']);
  });
});

describe('the second audit: Mindhook (6586)', () => {
  it('pow.sorcery.mindhook (6590): each square may be chosen (1369), so it bends round whoever stands in the straight way', () => {
    // West is taken by X. One square northwest (1.5"), then one southwest (1.5"): the caster chooses the second square as well.
    const t = put(['.........', 'A....XB..'], { A: mage(['mindhook']), B: foe(), X: foe() }).start('A').say('Round a corner to E2');
    // X on the line gives Cover, so the Casting Check has Disadvantage.
    act(t.dice(PASS, PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([4, 1]);
  });
  it('pow.sorcery.mindhook (6590): an enemy whom the caster could not choose with a Power is still their nearest enemy', () => {
    const SANCT = 'fx.audit-sorcery-2.sanctuary';
    C.addRule(SANCT, SANCT, { name: 'sanctuary', mods: [{ q: 'untargetable' }] });
    const t = put(['A......B....C', '.............'], { A: mage(['mindhook']), B: pal(), C: foe({ rules: [SANCT] }) }).start('A');
    expect(no(t, 'mindhook', 'C')).not.toBeNull();
    act(t.dice(PASS, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([10, 0]);
  });
  it('pow.sorcery.mindhook (6589): 12" and no farther, and the caster is a combatant too', () => {
    const t = put(['A...........BC'], { A: mage(['mindhook']), B: foe(), C: foe() }).start('A');
    expect(no(t, 'mindhook', 'B')).toBeNull();
    expect(no(t, 'mindhook', 'C')).not.toBeNull();
    act(t.dice(PASS, [20, 2]), 'mindhook', 'A');
    expect([at(t, 'A'), t.u('A').ap, t.u('A').nrg]).toEqual([[3, 0], 7, 27]);
  });
  it('pow.sorcery.mindhook (6586): after a failed Casting Check it resolves, and Blood 2 is paid', () => {
    const t = put(['A.........B'], { A: mage(['mindhook']), B: foe() }).start('A');
    act(t.dice([20, 5], [20, 2]), 'mindhook', 'B');
    expect([at(t, 'B'), t.u('A').hp, dmg(t, 'B')]).toEqual([[7, 0], 18, 0]);
  });
  it('pow.sorcery.mindhook (6590): a Critical Cast through a chosen tie is still 5", and stops short of the chosen enemy', () => {
    const t = put(['A......B......C'], { A: mage(['mindhook']), B: foe(), C: pal() }).start('A').say('critMove', 'C');
    act(t.dice(CRIT, [20, 2]), 'mindhook', 'B');
    expect(at(t, 'B')).toEqual([12, 0]);
  });
  it('pow.sorcery.mindhook (6590): a Large target stops before any of its squares is adjacent', () => {
    const t = place(put(['AW..........', ...open(3)], { A: mage(['mindhook']), W: { m: 'mon.dire-wolf' } }), [0, 0], [5, 0]);
    t.set((s) => { s.units[1].sz = 2; }).start('A');
    act(t.dice(PASS), 'mindhook', 'W');
    expect(at(t, 'W')).toEqual([2, 0]);
  });
});

describe('sweep 2: Mindhook', () => {
  it('sweep pow.sorcery.mindhook (6590, 10165): forced movement is no restriction, so a Boss is Slid like any Monster', () => {
    const t = put(['A...........W'], { A: mage(['mindhook']), W: { m: 'mon.the-hollow-crown-of-the-ashlands' } }).start('A');
    act(t.dice(PASS, PASS), 'mindhook', 'W');
    expect([at(t, 'W'), !!t.u('W').mon!.shaken, t.left]).toEqual([[9, 0], false, 0]);
  });
});
