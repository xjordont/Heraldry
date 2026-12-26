import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { TAG, type CondName, type DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { grid } from '../../src/engine/geom.ts';
import { amount, mods } from '../../src/engine/query.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-2', 'monsters-basic', 'universal-1', 'universal-2'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const apply = (t: Table, who: string, c: CondName): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); };
const takes = (t: Table, who: string, c: CondName): boolean => { apply(t, who, c); return has(t, who, c); };
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };

const difficult = (t: Table, x: number, y = 0): boolean => !!(grid(t.s).tags[t.sq(x, y)] & TAG.difficult);
const HARPY = 'mon.harpy', SHAMAN = 'mon.goblin-shaman', CAPTAIN = 'mon.bandit-captain', BEAR = 'mon.dire-bear', APE = 'mon.blood-ape', OGRE = 'mon.ogre', DRYAD = 'mon.dryad-grovewarden', TROLL = 'mon.forest-troll';
const BANDIT = 'mon.basic.bandit', GOBLIN = 'mon.basic.goblin';
const stats = (m: string, rows = ['AW', '.W']) => field(rows, { W: m }).u('W');
const gate = (n: number): Roll => [6, n, 'AI Step 1'];

describe('Harpy', () => {
  it('mon.harpy (7987): the profile', () => { expect(stats(HARPY, ['AW'])).toMatchObject({ hp: 16, av: 1, lvl: 3, sz: 1 }); });
  it('mon.harpy.talons (7999): 1d8 + 1 slashing in melee', () => {
    const t = field(['AW'], { W: HARPY }).dice([8, 5, 'Talons']).start('W');
    expect(lost(t, 'A')).toBe(6);
    expect(t.evs('slide')).toHaveLength(0);
  });
  it('mon.harpy.diving-snatch (7996): flies to the enemy, rakes with Talons, and Slides them', () => {
    const t = field(['....A......W'], { W: HARPY }).dice(gate(4), [8, 5, 'Talons'], [8, 7, '']).start('W');
    expect(lost(t, 'A')).toBe(6);
    // 7 is West: 4" from column 4.
    expect(at(t, 'A')).toEqual([0, 0]);
    expect(at(t, 'W')).toEqual([5, 0]);
    expect(attacks(t)).toEqual(['Talons>A']);
  });
  it('mon.harpy.diving-snatch (7996): no Slide when the damage does not get through', () => {
    const t = field(['A......W.'], { W: HARPY }, { A: { av: 30 } }).dice(gate(4), [8, 5, 'Talons']).start('W');
    expect(at(t, 'A')).toEqual([0, 0]);
    expect(t.left).toBe(0);
  });
  it('mon.harpy.diving-snatch (7996): not on a 3, and not while Engaged', () => {
    const low = field(['A......W.'], { W: HARPY }).dice(gate(3), [8, 5, 'Talons']).start('W');
    expect(at(low, 'A')).toEqual([0, 0]);
    const near = field(['...AW....'], { W: HARPY }).dice([8, 5, 'Talons']).start('W');
    expect(at(near, 'A')).toEqual([3, 0]);
  });
  it('mon.harpy.diving-snatch (7996): the nearest enemy, and only one within reach of the flight', () => {
    const two = field(['B............A....W'], { W: HARPY }).dice(gate(4), [8, 5, 'Talons'], [8, 3, '']).start('W');
    expect(attacks(two)).toEqual(['Talons>A']);
    const far = field(['A...........W'], { W: HARPY }).start('W');
    expect(far.evs('attack')).toHaveLength(0);
    expect(far.evs('slide')).toHaveLength(0);
  });
  it('mon.harpy.fly (8002): a Fly Speed of 8"', () => {
    const t = field(['A........W'], { W: HARPY }).dice(gate(4), [8, 5, 'Talons'], [8, 3, '']).start('W');
    // Eight squares in one flight.
    expect(lost(t, 'A')).toBe(6);
    expect(at(t, 'W')).toEqual([1, 0]);
  });
});

describe('Goblin Shaman', () => {
  it('mon.goblin-shaman (8004): the profile', () => { expect(stats(SHAMAN, ['AW'])).toMatchObject({ hp: 19, av: 1, lvl: 3, sz: 0 }); });
  it('mon.goblin-shaman.spiteful-hex (8013): Hex Bolt at the nearest enemy within 12", Weakened until the end of the round', () => {
    const t = field(['B...........A...W'], { W: SHAMAN }).dice([8, 4, 'Hex Bolt']).start('W');
    expect(lost(t, 'A')).toBe(5);
    expect(lost(t, 'B')).toBe(0);
    expect(has(t, 'A', 'weakened')).toBe(true);
    expect(at(t, 'W')).toEqual([16, 0]);
    t.round();
    expect(has(t, 'A', 'weakened')).toBe(false);
  });
  it('mon.goblin-shaman.spiteful-hex (8013): no Weakened without damage, and nobody beyond 12"', () => {
    const t = field(['A...W'], { W: SHAMAN }).dice([8, 1, 'Hex Bolt']).start('W');
    expect(has(t, 'A', 'weakened')).toBe(false);
    const far = field(['A............W'], { W: SHAMAN }).start('W');
    expect(far.evs('attack')).toHaveLength(0);
  });
  it('mon.goblin-shaman.gnarled-staff (8016): 1d6 + 1 blunt, and no Hex while Engaged', () => {
    const t = field(['AW'], { W: SHAMAN }).dice([6, 4, 'Gnarled Staff']).start('W');
    expect(lost(t, 'A')).toBe(5);
    expect(has(t, 'A', 'weakened')).toBe(false);
  });
  it('mon.goblin-shaman.hex-bolt (8017): 1d8 + 1 necrotic at range', () => {
    const t = field(['A......W'], { W: SHAMAN }).dice([8, 7, 'Hex Bolt']).start('W');
    expect(t.evs('damage')).toHaveLength(1);
    expect(lost(t, 'A')).toBe(8);
  });
  it('mon.goblin-shaman.small (8020): Size S', () => { expect(stats(SHAMAN, ['AW']).sz).toBe(0); });
  it('mon.goblin-shaman.resistant (8021): arcane is halved, fire is not', () => {
    const t = field(['A..W'], { W: SHAMAN });
    expect(harm(t, 'W', 8, 'arcane')).toBe(4);
    expect(harm(t, 'W', 8, 'fire')).toBe(8);
  });
  it('mon.goblin-shaman.darkvision (8022): the dark gives no Cover within 9", and does at 10"', () => {
    const at9 = field(['A........W'], { W: SHAMAN }, {}, { dark: true }).dice([8, 4, 'Hex Bolt']).start('W');
    expect([lost(at9, 'A'), at9.left]).toEqual([5, 0]);
    const at10 = field(['A.........W'], { W: SHAMAN }, {}, { dark: true }).dice([8, 4, 'Hex Bolt'], [8, 2, 'Hex Bolt']).start('W');
    expect([lost(at10, 'A'), at10.left]).toEqual([3, 0]);
  });
});

describe('Bandit Captain', () => {
  it('mon.bandit-captain (8024): the profile', () => { expect(stats(CAPTAIN, ['AW'])).toMatchObject({ hp: 32, av: 2, lvl: 4, sz: 1 }); });
  it('mon.bandit-captain.press-the-advantage (8033): the nearest allied Bandit attacks free, then the Captain acts', () => {
    const t = field(['A.........W', '...........', '......B....'], { W: CAPTAIN, B: BANDIT }).dice(gate(4), [6, 4, 'Shortbow'], [10, 5, 'Heavy Crossbow']).start('W');
    expect(attacks(t).map((x) => x.split('>')[0])).toEqual(['Shortbow', 'Heavy Crossbow']);
    expect(t.left).toBe(0);
  });
  it('mon.bandit-captain.press-the-advantage (8033): the enemy nearest to the Bandit', () => {
    const t = field(['....................', 'C...........A.....W.', '....................', '....B...............'], { W: CAPTAIN, B: BANDIT }).dice(gate(4), [6, 4, 'Shortbow'], [10, 5, 'Heavy Crossbow']).start('W');
    expect(attacks(t)[0]).toBe('Shortbow>C');
  });
  it('mon.bandit-captain.press-the-advantage (8033): only the nearest of two Bandits attacks', () => {
    const t = field(['A.........W.', '............', '.........B..', '............', '...D........'], { W: CAPTAIN, B: BANDIT, D: BANDIT }).dice(gate(4), [6, 4, 'Shortbow'], [10, 5, 'Heavy Crossbow']).start('W');
    expect(t.last.filter((e) => e.t === 'attack').map((e) => t.u(e.u as number).name)).toEqual(['B', 'W']);
  });
  it('mon.bandit-captain.press-the-advantage (8033): not on a 3, and not a Goblin; a Resting Bandit is moved and stays Resting (R-08)', () => {
    // Where the step has no legal Bandit, its d6 is never rolled.
    const go = (b: string | Who, ...g: Roll[]) => attacks(field(['A.........W', '...........', '......B....'], { W: CAPTAIN, B: b }).dice(...g, [10, 5, 'Heavy Crossbow']).start('W'));
    expect(go(BANDIT, gate(3))).toEqual(['Heavy Crossbow>A']);
    expect(go(GOBLIN)).toEqual(['Heavy Crossbow>A']);
    expect(go({ m: BANDIT, group: 2, asleep: true }, gate(3))).toEqual(['Heavy Crossbow>A']);
  });
  it('mon.bandit-captain.longsword (8036): 1d10 + 4 slashing', () => {
    const t = field(['AW'], { W: CAPTAIN }).dice([10, 5, 'Longsword']).start('W');
    expect(lost(t, 'A')).toBe(9);
  });
  it('mon.bandit-captain.heavy-crossbow (8037): 1d10 + 3 piercing within 18"', () => {
    const t = field(['A...........W'], { W: CAPTAIN }).dice([10, 5, 'Heavy Crossbow']).start('W');
    expect(lost(t, 'A')).toBe(8);
    expect(at(t, 'W')).toEqual([12, 0]);
  });
  it('mon.bandit-captain.stalwart (8040): a melee Critical Hit has no rider and no other effect, but still explodes', () => {
    const t = field(['AW'], { A: { plain: [0, 0, 0, 0], hp: 40, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, W: CAPTAIN });
    t.start('A').dice([8, 8, 'Longsword'], [8, 3, 'Longsword']).act('attack:0', 'W');
    expect(t.u('W').hp).toBe(32 - (11 - 2));
    expect(['prone', 'bleeding', 'stunned', 'slowed'].filter((c) => has(t, 'W', c as CondName))).toEqual([]);
    expect(t.left).toBe(0);
  });
  it('mon.bandit-captain.dirty-fighting (8041): 2 more against Prone, Stunned, or Immobilized, and nothing else', () => {
    const by = (c?: CondName): number => { const two = c === 'prone' || c === 'stunned', d: Roll = [10, 5, 'Longsword']; return lost(field(['AW'], { W: CAPTAIN }, { A: c ? { cond: { [c]: true } } : {} }).dice(d, ...(two ? [d] : [])).start('W'), 'A'); };
    expect([by(), by('prone'), by('stunned'), by('immobilized'), by('slowed')]).toEqual([9, 11, 11, 11, 9]);
  });
});

describe('Dire Bear', () => {
  it('mon.dire-bear (8043): the profile', () => { expect(stats(BEAR)).toMatchObject({ hp: 33, av: 2, lvl: 4, sz: 2 }); });
  it('mon.dire-bear.maul-down (8052): moves to the nearest enemy and mauls them', () => {
    const t = field(['A....WW', '.....WW'], { W: BEAR }).dice([10, 5, 'Bite'], [8, 4, 'Claws'], [20, 15, '']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A']);
    expect(lost(t, 'A')).toBe(9);
  });
  it('mon.dire-bear.maul-down (8052): Advantage on the base dice against a Prone target, and not otherwise', () => {
    const t = field(['AWW', '.WW'], { W: BEAR }, { A: { cond: { prone: true } } }).dice([10, 2, 'Bite'], [10, 7, 'Bite'], [8, 6, 'Claws'], [8, 1, 'Claws'], [20, 15, '']).start('W');
    expect(lost(t, 'A')).toBe(13);
    expect(t.left).toBe(0);
  });
  it('mon.dire-bear.multi-attack (8055): one Bite and one Claws', () => {
    const t = field(['AWW', '.WW'], { W: BEAR }).dice([10, 5, 'Bite'], [8, 4, 'Claws'], [20, 15, '']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A']);
  });
  it('mon.dire-bear.bite (8056): 1d10 piercing', () => { expect(lost(field(['AWW', '.WW'], { W: BEAR }, { A: { av: 0 } }).dice([10, 7, 'Bite'], [8, 2, 'Claws'], [20, 15, '']).start('W'), 'A')).toBe(9); });
  it('mon.dire-bear.claws (8057): 1d8 slashing', () => { expect(lost(field(['AWW', '.WW'], { W: BEAR }).dice([10, 2, 'Bite'], [8, 7, 'Claws'], [20, 15, '']).start('W'), 'A')).toBe(9); });
  it('mon.dire-bear.beast (8060): a Beast', () => { expect(stats(BEAR).tags).toContain('beast'); });
  it('mon.dire-bear.overbear (8061): a STR Check or Prone when both attacks damage them', () => {
    const t = field(['AWW', '.WW'], { W: BEAR }).dice([10, 5, 'Bite'], [8, 4, 'Claws'], [20, 2, '']).start('W');
    expect(has(t, 'A', 'prone')).toBe(true);
    const ok = field(['AWW', '.WW'], { W: BEAR }).dice([10, 5, 'Bite'], [8, 4, 'Claws'], [20, 18, '']).start('W');
    expect(has(ok, 'A', 'prone')).toBe(false);
    expect(checks(ok)).toBe(1);
  });
  it('mon.dire-bear.overbear (8061): no Check when only one of them damages', () => {
    const t = field(['AWW', '.WW'], { W: BEAR }, { A: { av: 5 } }).dice([10, 9, 'Bite'], [8, 4, 'Claws']).start('W');
    expect(checks(t)).toBe(0);
  });
  it('mon.dire-bear.resistant (8062): piercing is halved, slashing is not', () => {
    const t = field(['A..WW', '...WW'], { W: BEAR });
    expect(harm(t, 'W', 8, 'piercing')).toBe(4);
    expect(harm(t, 'W', 8, 'slashing')).toBe(8);
  });
  it('mon.dire-bear.keen-senses (8063): nobody within 9" and LOS stays Hidden', () => {
    const t = field(['WW.......A', 'WW', '', '', '', '', '', '', '', '', '', '', 'B'], { W: BEAR });
    for (const x of ['A', 'B']) apply(t, x, 'hidden');
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
  });
});

describe('Blood Ape', () => {
  const half = { W: { m: APE, hp: 16 } };
  it('mon.blood-ape (8065): the profile', () => { expect(stats(APE, ['AW'])).toMatchObject({ hp: 33, av: 2, lvl: 5, sz: 1 }); });
  it('mon.blood-ape.beat-the-chest (8074): at half, both Pummels with Advantage on the nearest Engaged enemy', () => {
    // Two base dice (Frenzy) and one more for Advantage, for each attack. The lowest of each three is dropped.
    const t = field(['AW'], half).dice(gate(4), [8, 2, 'Pummel'], [8, 6, 'Pummel'], [8, 3, 'Pummel'], [8, 2, 'Pummel'], [8, 7, 'Pummel'], [8, 4, 'Pummel']).start('W');
    expect(attacks(t)).toEqual(['Pummel>A', 'Pummel>A']);
    expect([lost(t, 'A'), t.left]).toEqual([9 + 11, 0]);
  });
  it('mon.blood-ape.beat-the-chest (8074): otherwise they act normally: above half, and on a 3', () => {
    const above = field(['AW'], { W: { m: APE, hp: 17 } }).dice([8, 2, 'Pummel'], [8, 6, 'Pummel']).start('W');
    expect([lost(above, 'A'), above.left]).toEqual([8, 0]);
    const low = field(['AW'], half).dice(gate(3), [8, 2, 'Pummel'], [8, 2, 'Pummel'], [8, 2, 'Pummel'], [8, 2, 'Pummel']).start('W');
    expect([lost(low, 'A'), low.left]).toEqual([8, 0]);
  });
  it('mon.blood-ape.multi-attack (8077): two Pummel attacks after moving in', () => {
    const t = field(['A...W'], { W: APE }).dice([8, 3, 'Pummel'], [8, 4, 'Pummel']).start('W');
    expect(attacks(t)).toEqual(['Pummel>A', 'Pummel>A']);
  });
  it('mon.blood-ape.pummel (8078): 1d8 blunt', () => { expect(lost(field(['AW'], { W: APE }).dice([8, 5, 'Pummel'], [8, 6, 'Pummel']).start('W'), 'A')).toBe(11); });
  it('mon.blood-ape.beast (8081): a Beast', () => { expect(stats(APE, ['AW']).tags).toContain('beast'); });
  it('mon.blood-ape.climb (8082): a Climb Speed of 6"', () => {
    const t = field(['A...W'], { W: APE });
    expect(t.u('W').tags).toContain('beast');
    let v = 0; t.run((g) => { v = mods(g.s, 'climb', t.id('W'), {}).reduce((n, x) => n + amount(x), 0); });
    expect(v).toBe(6);
  });
  it('mon.blood-ape.frenzy (8083): one more base die at or below half Max HP', () => {
    const t = field(['AW'], half).dice(gate(1), [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 4, 'Pummel'], [8, 5, 'Pummel']).start('W');
    expect(lost(t, 'A')).toBe(14);
  });
  it('mon.blood-ape.brachiation (8084): Difficult Terrain costs nothing more', () => {
    const t = field(['A..ddddW'], { W: APE }).dice([8, 2, 'Pummel'], [8, 5, 'Pummel'], [20, 15, ''], [8, 2, 'Pummel'], [8, 2, 'Pummel']).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('mon.blood-ape.standing-leap (8085): a standing leap of 6"', () => {
    const t = field(['A...W'], { W: APE });
    let v = 0; t.run((g) => { for (const x of mods(g.s, 'custom', t.id('W'), { e: { k: 'leap', u: t.id('W') } })) v = Math.max(v, amount(x)); });
    expect(v).toBe(6);
  });
  it('mon.blood-ape.pounce (8086): Advantage and a Prone Check after 4" straight', () => {
    const t = field(['A.....W'], { W: APE }).dice([8, 2, 'Pummel'], [8, 5, 'Pummel'], [20, 2, ''], [8, 3, 'Pummel'], [8, 1, 'Pummel']).start('W');
    expect(has(t, 'A', 'prone')).toBe(true);
  });
  it('mon.blood-ape.keen-senses (8087): nobody within 9" and LOS stays Hidden', () => {
    const t = field(['W........A.B'], { W: APE });
    for (const x of ['A', 'B']) apply(t, x, 'hidden');
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
  });
});

describe('Ogre', () => {
  it('mon.ogre (8111): the profile', () => { expect(stats(OGRE)).toMatchObject({ hp: 46, av: 3, lvl: 6, sz: 2 }); });
  it('mon.ogre.great-club (8120): 1d12 + 2 blunt after closing in', () => {
    const t = field(['A...OO', '....OO'], { O: OGRE }).dice([12, 7, 'Great Club']).start('O');
    expect(lost(t, 'A')).toBe(9);
  });
  it('mon.ogre.sweeping-blow (8123): on a Critical Hit, one other adjacent combatant suffers 1d8', () => {
    const t = field(['A...', 'OOB.', 'OO..'], { O: OGRE }, { A: { hp: 39 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([39 - 16, 35]);
    const pal = field(['A...', 'OOW.', 'OO..'], { O: OGRE, W: GOBLIN }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 3, 'Sweeping Blow']).start('O');
    expect(pal.u('W').hp).toBe(3);
    const none = field(['A...', 'OO..', 'OO.B'], { O: OGRE }, { A: { hp: 39 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club']).start('O');
    expect(lost(none, 'B')).toBe(0);
    const plain = field(['A...', 'OOB.', 'OO..'], { O: OGRE }, { A: { hp: 39 } }).dice([12, 11, 'Great Club']).start('O');
    expect([plain.u('A').hp, plain.u('B').hp]).toEqual([39 - 13, 40]);
  });
  it('mon.ogre.heavy (8124): Immune to forced movement', () => {
    const t = field(['A..OO...', '...OO...'], { O: OGRE }), was = t.u('O').sq;
    t.run((g) => { g.push('forced', { u: t.id('O'), k: 'push', d: 4, from: t.id('A'), by: t.id('A'), sid: -1 }); });
    expect(t.u('O').sq).toBe(was);
  });
});

describe('Dryad Grovewarden', () => {
  it('mon.dryad-grovewarden (8126): the profile', () => { expect(stats(DRYAD, ['AW'])).toMatchObject({ hp: 40, av: 2, lvl: 7, sz: 1 }); });
  it('mon.dryad-grovewarden.binding-roots (8135): STR Check or Immobilized, difficult ground until the end of the round, and it ends the activation', () => {
    const t = field(['A.....W'], { W: DRYAD }).dice(gate(4), [20, 2, '']).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(t.last.filter((e) => e.t === 'damage')).toHaveLength(0);
    expect(at(t, 'W')).toEqual([6, 0]);
    expect(difficult(t, 0)).toBe(true);
    expect(difficult(t, 1)).toBe(false);
    t.round();
    expect(difficult(t, 0)).toBe(false);
  });
  it('mon.dryad-grovewarden.binding-roots (8135): a passed Check changes nothing, the ground neither (D-667), and beyond 10" or Engaged it is not used', () => {
    const t = field(['A.....W'], { W: DRYAD }).dice(gate(4), [20, 19, '']).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(difficult(t, 0)).toBe(false);
    const far = field(['A..........W'], { W: DRYAD }).start('W');
    expect(difficult(far, 0)).toBe(false);
    const near = field(['AW'], { W: DRYAD }).dice([6, 1, 'AI Step 2'], [10, 2, 'Entangling Staff'], [20, 15, '']).start('W');
    expect(difficult(near, 0)).toBe(false);
  });
  it('mon.dryad-grovewarden.binding-roots (8135): the whole space of a Large enemy becomes difficult', () => {
    const t = field(['AA....W', 'AA.....'], { W: DRYAD });
    t.set((s) => { s.units[t.id('A')].sz = 2; }).dice(gate(4), [20, 2, '']).start('W');
    expect([difficult(t, 0, 0), difficult(t, 1, 0), difficult(t, 0, 1), difficult(t, 1, 1), difficult(t, 2, 0)]).toEqual([true, true, true, true, false]);
  });
  it('mon.dryad-grovewarden.thorn-volley (8136): 2d6 piercing within 10", and then the activation goes on', () => {
    const t = field(['A...W'], { W: DRYAD }).dice(gate(1), [6, 4, 'AI Step 2'], [6, 3, ''], [6, 4, ''], [10, 5, 'Entangling Staff'], [20, 15, '']).start('W');
    expect(lost(t, 'A')).toBe(7 + 7);
    expect(at(t, 'W')).toEqual([1, 0]);
    const low = field(['A...W'], { W: DRYAD }).dice(gate(1), [6, 3, 'AI Step 2'], [10, 5, 'Entangling Staff'], [20, 15, '']).start('W');
    expect(lost(low, 'A')).toBe(7);
  });
  it('mon.dryad-grovewarden.entangling-staff (8139): 1d10 + 2, and a STR Check or Slowed only after damage', () => {
    const t = field(['AW'], { W: DRYAD }).dice([6, 1, 'AI Step 2'], [10, 5, 'Entangling Staff'], [20, 2, '']).start('W');
    expect(lost(t, 'A')).toBe(7);
    expect(has(t, 'A', 'slowed')).toBe(true);
    expect(checks(t)).toBe(1);
    const no = field(['AW'], { W: DRYAD }, { A: { av: 30 } }).dice([6, 1, 'AI Step 2'], [10, 5, 'Entangling Staff']).start('W');
    expect(checks(no)).toBe(0);
  });
  it('mon.dryad-grovewarden.fey (8142): Fey', () => { expect(stats(DRYAD, ['AW']).tags).toContain('fey'); });
  it('mon.dryad-grovewarden.plant (8143): Immune to Poisoned and Bleeding only', () => {
    const t = field(['A..W'], { W: DRYAD });
    expect([takes(t, 'W', 'poisoned'), takes(t, 'W', 'bleeding'), takes(t, 'W', 'prone')]).toEqual([false, false, true]);
  });
});

describe('Forest Troll', () => {
  const rows = ['AWW', '.WW'];
  it('mon.forest-troll (8145): the profile', () => { expect(stats(TROLL)).toMatchObject({ hp: 62, av: 4, lvl: 8, sz: 2 }); });
  it('mon.forest-troll.multi-attack (8154): one Rending Claws and one Bite, after moving in', () => {
    const t = field(['A...WW', '....WW'], { W: TROLL }).dice([12, 4, 'Rending Claws'], [10, 3, 'Bite'], [20, 15, '']).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Bite>A']);
  });
  it('mon.forest-troll.rending-claws (8155): 1d12 slashing', () => { expect(lost(field(rows, { W: TROLL }).dice([12, 9, 'Rending Claws'], [10, 2, 'Bite'], [20, 15, '']).start('W'), 'A')).toBe(11); });
  it('mon.forest-troll.bite (8156): 1d10 piercing', () => { expect(lost(field(rows, { W: TROLL }).dice([12, 2, 'Rending Claws'], [10, 7, 'Bite'], [20, 15, '']).start('W'), 'A')).toBe(9); });
  it('mon.forest-troll.rend (8159): STR Check or Bleeding only when both attacks damage them', () => {
    const t = field(rows, { W: TROLL }).dice([12, 4, 'Rending Claws'], [10, 3, 'Bite'], [20, 2, '']).start('W');
    expect(has(t, 'A', 'bleeding')).toBe(true);
    const one = field(rows, { W: TROLL }, { A: { av: 5 } }).dice([12, 9, 'Rending Claws'], [10, 3, 'Bite']).start('W');
    expect(checks(one)).toBe(0);
  });
  it('mon.forest-troll.regenerate (8160): 5 HP at the start of the Monster Phase, unless fire or acid touched them since their last activation', () => {
    const heal = (type?: DmgType): number => {
      const t = field(rows, { W: { m: TROLL, hp: 30 } });
      if (type) harm(t, 'W', 6, type);
      const was = t.u('W').hp; t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
      return t.u('W').hp - was;
    };
    expect([heal(), heal('slashing'), heal('fire'), heal('acid')]).toEqual([5, 5, 0, 0]);
    const later = field(rows, { W: { m: TROLL, hp: 30 } }, { A: { av: 30 } });
    harm(later, 'W', 6, 'fire');
    later.dice([12, 2, 'Rending Claws'], [10, 2, 'Bite']).start('W').end();
    const was = later.u('W').hp; later.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
    expect(later.u('W').hp - was).toBe(5);
  });
  it('mon.forest-troll.vulnerable (8161): more from fire, not from slashing', () => {
    const t = field(['A..WW', '...WW'], { W: TROLL });
    expect(harm(t, 'W', 8, 'fire')).toBeGreaterThan(harm(t, 'W', 8, 'slashing'));
  });
});
