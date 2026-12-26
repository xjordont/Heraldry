// Independent audit of the Bestiary from the Harpy to the Forest Troll (7987-8161). Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { TAG, type CondName, type DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { grid } from '../../src/engine/geom.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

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
const types = (t: Table): string[] => t.evs('damage').map((e) => String(e.type));
const cond = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); return has(t, who, c); };
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const force = (t: Table, who: string, from: string, k: 'push' | 'pull' | 'slide'): void => { t.run((g) => { g.push('forced', { u: t.id(who), k, d: 3, from: t.id(from), by: t.id(from), sid: -1, ...(k === 'slide' ? { dir: 2 } : {}) }); }); };
const difficult = (t: Table, x: number, y = 0): boolean => !!(grid(t.s).tags[t.sq(x, y)] & TAG.difficult);
const profile = (m: string): Record<string, unknown> => { const u = field(['AWW', '.WW'], { W: m }).u('W'); return { hp: u.hp, av: u.av, spd: u.spd / 2, lvl: u.lvl, cv: u.mon?.cv, sz: u.sz }; };
const phase = (t: Table, who: string): number => { const was = t.u(who).hp; t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); return t.u(who).hp - was; };
const HARPY = 'mon.harpy', SHAMAN = 'mon.goblin-shaman', CAPTAIN = 'mon.bandit-captain', BEAR = 'mon.dire-bear', APE = 'mon.blood-ape', OGRE = 'mon.ogre', DRYAD = 'mon.dryad-grovewarden', TROLL = 'mon.forest-troll', BANDIT = 'mon.basic.bandit';
const S1 = 'AI Step 1', S2 = 'AI Step 2';

describe('audit: Harpy', () => {
  it('audit mon.harpy (7987): the whole profile', () => { expect(profile(HARPY)).toEqual({ hp: 16, av: 1, spd: 4, lvl: 3, cv: 6, sz: 1 }); });
  it('audit mon.harpy.diving-snatch (7996): passes over an Invisible enemy to the nearest visible one, and Slides them the full 4" in the rolled direction', () => {
    const t = field(['.A.......W', '......B...', '', '', '', '', ''], { W: HARPY }, { B: { cond: { invisible: true } } }).dice([6, 4, S1], [8, 5, 'Talons'], [8, 5, '']).start('W');
    expect(attacks(t)).toEqual(['Talons>A']);
    expect(at(t, 'A')).toEqual([1, 4]); // 5 is South
    expect([lost(t, 'A'), t.left]).toEqual([6, 0]);
  });
  it('audit mon.harpy.talons (7999): slashing, and AV applies', () => {
    const t = field(['AW'], { W: HARPY }, { A: { av: 3 } }).dice([8, 5, 'Talons']).start('W');
    expect([lost(t, 'A'), types(t)]).toEqual([3, ['slashing']]);
  });
  it('audit mon.harpy.fly (8002): the full 8" over Difficult Terrain and a pit', () => {
    const t = field(['A.dddooddW'], { W: HARPY }).dice([6, 6, S1], [8, 1, 'Talons'], [8, 1, '']).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
  });
});

describe('audit: Goblin Shaman', () => {
  it('audit mon.goblin-shaman (8004): the whole profile', () => { expect(profile(SHAMAN)).toEqual({ hp: 19, av: 1, spd: 6, lvl: 3, cv: 8, sz: 0 }); });
  it('audit mon.goblin-shaman.spiteful-hex (8013): exactly 12", one attack, no step, and AV is no help against necrotic damage', () => {
    const t = field(['A...........W'], { W: SHAMAN }).dice([8, 2, 'Hex Bolt']).start('W');
    expect([attacks(t), lost(t, 'A'), has(t, 'A', 'weakened'), at(t, 'W')]).toEqual([['Hex Bolt>A'], 3, true, [12, 0]]);
    const no = field(['A...........W'], { W: SHAMAN }, { A: { av: 5 } }).dice([8, 4, 'Hex Bolt']).start('W');
    expect([lost(no, 'A'), has(no, 'A', 'weakened')]).toEqual([5, true]);
  });
  it('audit mon.goblin-shaman.gnarled-staff (8016): of two Engaged enemies the one with the lowest HP, and blunt', () => {
    const t = field(['AWB'], { W: SHAMAN }, { B: { hp: 20 } }).dice([6, 3, 'Gnarled Staff']).start('W');
    expect([attacks(t), lost(t, 'B', 20), types(t)]).toEqual([['Gnarled Staff>B'], 4, ['blunt']]);
  });
  it('audit mon.goblin-shaman.hex-bolt (8017): necrotic', () => { expect(types(field(['A....W'], { W: SHAMAN }).dice([8, 2, 'Hex Bolt']).start('W'))).toEqual(['necrotic']); });
  it('audit mon.goblin-shaman.small (8020): Size S from the profile, one square', () => { const u = field(['AW'], { W: SHAMAN }).u('W'); expect([u.sz, u.tags.includes('living')]).toEqual([0, true]); });
  it('audit mon.goblin-shaman.resistant (8021): 7 arcane becomes 3, and necrotic stays whole', () => {
    const t = field(['A..W'], { W: SHAMAN });
    expect([harm(t, 'W', 7, 'arcane'), harm(t, 'W', 7, 'necrotic')]).toEqual([3, 7]);
  });
  it('audit mon.goblin-shaman.darkvision (8022): does not ignore Invisible', () => {
    expect(attacks(field(['A.....W'], { W: SHAMAN }, { A: { cond: { invisible: true } } }, { dark: true }).start('W'))).toEqual([]);
  });
});

describe('audit: Bandit Captain', () => {
  it('audit mon.bandit-captain (8024): the whole profile', () => { expect(profile(CAPTAIN)).toEqual({ hp: 32, av: 2, spd: 6, lvl: 4, cv: 15, sz: 1 }); });
  it('audit mon.bandit-captain.press-the-advantage (8033): the order needs no LOS to the Bandit', () => {
    const t = field(['A.....W', '#######', '.......', 'C.....B'], { W: CAPTAIN, B: BANDIT }).dice([6, 4, S1], [6, 4, 'Shortbow'], [10, 5, 'Heavy Crossbow']).start('W');
    expect(attacks(t)).toEqual(['Shortbow>C', 'Heavy Crossbow>A']);
    expect([lost(t, 'C'), lost(t, 'A')]).toEqual([6, 8]);
  });
  it('audit mon.bandit-captain.press-the-advantage (8033): the nearest enemy, 1" before 1.5", whatever their HP', () => {
    const t = field(['C.........', '.BA......W'], { W: CAPTAIN, B: BANDIT }, { C: { hp: 20 } }).dice([6, 4, S1], [2, 1, 'Press the Advantage'], [6, 4, 'Shortsword'], [10, 5, 'Heavy Crossbow']).start('W');
    expect(attacks(t)[0]).toBe('Shortsword>A');
  });
  it('audit mon.bandit-captain.longsword (8036): slashing, less AV', () => {
    const t = field(['AW'], { W: CAPTAIN }, { A: { av: 3 } }).dice([10, 5, 'Longsword']).start('W');
    expect([lost(t, 'A'), types(t)]).toEqual([6, ['slashing']]);
  });
  it('audit mon.bandit-captain.heavy-crossbow (8037): piercing', () => { expect(types(field(['A......W'], { W: CAPTAIN }).dice([10, 5, 'Heavy Crossbow']).start('W'))).toEqual(['piercing']); });
  it('audit mon.bandit-captain.stalwart (8040): the same slashing Critical Hit makes a Bear Bleed, and not the Captain', () => {
    const hit = (m: string, rows: string[]): Table => field(rows, { A: { plain: [0, 0, 0, 0], hp: 40, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, W: m }).start('A').dice([8, 8, 'Longsword'], [8, 3, 'Longsword']).act('attack:0', 'W');
    expect(has(hit(BEAR, ['AWW', '.WW']), 'W', 'bleeding')).toBe(true);
    const t = hit(CAPTAIN, ['AW']);
    expect([has(t, 'W', 'bleeding'), t.u('W').hp]).toEqual([false, 32 - 9]);
  });
  it('audit mon.bandit-captain.dirty-fighting (8041): the crossbow too, and two conditions add 2 once', () => {
    expect(lost(field(['A......W'], { W: CAPTAIN }, { A: { cond: { immobilized: true } } }).dice([10, 5, 'Heavy Crossbow']).start('W'), 'A')).toBe(10);
    expect(lost(field(['AW'], { W: CAPTAIN }, { A: { cond: { immobilized: true, prone: true } } }).dice([10, 5, 'Longsword'], [10, 4, 'Longsword']).start('W'), 'A')).toBe(11);
  });
});

describe('audit: Dire Bear', () => {
  it('audit mon.dire-bear (8043): the whole profile', () => { expect(profile(BEAR)).toEqual({ hp: 33, av: 2, spd: 7, lvl: 4, cv: 12, sz: 2 }); });
  it('audit mon.dire-bear.maul-down (8052): Advantage only against the Prone one of two targets', () => {
    // A falls to the Bite, and the Claws go to B, who is Prone.
    const t = field(['AWW', 'BWW'], { W: BEAR }, { A: { hp: 3 }, B: { cond: { prone: true } } }).dice([10, 5, 'Bite'], [20, 5, 'Injuries'], [8, 6, 'Claws'], [8, 2, 'Claws']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>B']);
    expect([lost(t, 'B'), t.left]).toEqual([6, 0]);
  });
  it('audit mon.dire-bear.multi-attack (8055): the second attack goes on to another enemy', () => {
    const t = field(['AWW', 'BWW'], { W: BEAR }, { A: { hp: 3 } }).dice([10, 5, 'Bite'], [20, 5, 'Injuries'], [8, 4, 'Claws']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>B']);
  });
  it('audit mon.dire-bear.bite (8056) and claws (8057): AV against each, in their own types', () => {
    const t = field(['AWW', '.WW'], { W: BEAR }, { A: { av: 2 } }).dice([10, 7, 'Bite'], [8, 5, 'Claws'], [20, 15, '']).start('W');
    expect([lost(t, 'A'), types(t)]).toEqual([5 + 3, ['piercing', 'slashing']]);
  });
  it('audit mon.dire-bear.beast (8060): Beast, living, and nothing more', () => { expect(field(['AWW', '.WW'], { W: BEAR }).u('W').tags.filter((x) => ['beast', 'living', 'undead', 'fey'].includes(x)).sort()).toEqual(['beast', 'living']); });
  it('audit mon.dire-bear.overbear (8061): one attack on each of two targets asks for no Check', () => {
    expect(checks(field(['AWW', 'BWW'], { W: BEAR }, { A: { hp: 3 } }).dice([10, 5, 'Bite'], [20, 5, 'Injuries'], [8, 4, 'Claws']).start('W'))).toBe(0);
  });
  it('audit mon.dire-bear.resistant (8062): 7 piercing becomes 3', () => { const t = field(['A..WW', '...WW'], { W: BEAR }); expect([harm(t, 'W', 7, 'piercing'), harm(t, 'W', 7, 'blunt')]).toEqual([3, 7]); });
  it('audit mon.dire-bear.keen-senses (8063): out of LOS, somebody within 9" stays Hidden', () => { expect(cond(field(['WW.#.A', 'WW.#..', '...#..', '...#..'], { W: BEAR }), 'A', 'hidden')).toBe(true); });
});

describe('audit: Blood Ape', () => {
  const low = (hp = 16): Who => ({ m: APE, hp });
  it('audit mon.blood-ape (8065): the whole profile', () => { expect(profile(APE)).toEqual({ hp: 33, av: 2, spd: 6, lvl: 5, cv: 17, sz: 1 }); });
  it('audit mon.blood-ape.beat-the-chest (8074): the nearest Engaged enemy, 1" before 1.5", and not the one with the lowest HP', () => {
    const t = field(['B..', '.WA'], { W: low() }, { B: { hp: 20 } }).dice([6, 4, S1], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel'], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel']).start('W');
    expect(attacks(t)).toEqual(['Pummel>A', 'Pummel>A']);
    expect([lost(t, 'A'), t.left]).toEqual([10, 0]);
  });
  it('audit mon.blood-ape.beat-the-chest (8074): when the first falls, the second Pummel takes the nearest of the others too', () => {
    const t = field(['B..', '.WA', '.C.'], { W: low() }, { A: { hp: 3 }, B: { hp: 20 } }).dice([6, 4, S1], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel'], [20, 5, 'Injuries'], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel']).start('W');
    expect(attacks(t)).toEqual(['Pummel>A', 'Pummel>C']);
  });
  it('audit mon.blood-ape.multi-attack (8077): both Pummels at the Engaged enemy with the lowest HP', () => {
    expect(attacks(field(['AWB'], { W: APE }, { B: { hp: 20 } }).dice([8, 3, 'Pummel'], [8, 4, 'Pummel']).start('W'))).toEqual(['Pummel>B', 'Pummel>B']);
  });
  it('audit mon.blood-ape.pummel (8078): blunt, less AV each time', () => {
    const t = field(['AW'], { W: APE }, { A: { av: 2 } }).dice([8, 5, 'Pummel'], [8, 6, 'Pummel']).start('W');
    expect([lost(t, 'A'), types(t)]).toEqual([3 + 4, ['blunt', 'blunt']]);
  });
  it('audit mon.blood-ape.beast (8081): Beast and living', () => { expect(field(['AW'], { W: APE }).u('W').tags).toEqual(expect.arrayContaining(['beast', 'living'])); });
  it('audit mon.blood-ape.climb (8082) and brachiation (8084): up a ledge without a Check and at full Speed', () => {
    const t = field(['########', 'A.22...W', '########'], { W: { m: APE } }).start('W');
    expect(checks(t)).toBe(0);
    // Three squares, 2" up, and one more square: 6".
    expect([...at(t, 'W'), t.u('W').z]).toEqual([3, 1, 2]);
  });
  it('audit mon.blood-ape.brachiation (8084): 6" through Difficult Terrain bring them to blows', () => {
    const t = field(['AddddddW'], { W: APE }).dice([8, 2, 'Pummel'], [8, 2, 'Pummel'], [20, 15, ''], [8, 2, 'Pummel']).start('W');
    expect([at(t, 'W'), lost(t, 'A')]).toEqual([[1, 0], 4]);
  });
  it('audit mon.blood-ape.frenzy (8083): 16 of 33 is at or below half, 17 is not', () => {
    const roll = (hp: number, n: number): number => { const t = field(['AW'], { W: low(hp) }); t.dice(...(hp <= 16 ? [[6, 1, S1] as [number, number, string]] : []), ...Array.from({ length: n }, (): [number, number, string] => [8, 2, 'Pummel'])).start('W'); expect(t.left).toBe(0); return lost(t, 'A'); };
    expect([roll(16, 4), roll(17, 2)]).toEqual([8, 4]);
  });
  it('audit mon.blood-ape.standing-leap (8085): over a pit of 3" without a DEX Check, 1" for each 1"', () => {
    const t = field(['#######', 'A.ooo.W', '#######'], { W: APE }).dice([8, 2, 'Pummel'], [8, 2, 'Pummel'], [20, 15, ''], [8, 2, 'Pummel']).start('W');
    expect(at(t, 'W')).toEqual([1, 1]);
  });
  // 7763: "may Jump". Whoever is too far from the enemy still moves their whole Speed toward them (step 3 of 9.5 C, and 7707).
  it('audit mon.blood-ape.standing-leap (8085): toward an enemy out of reach on open ground, still the full 6"', () => {
    const t = field(['A..........W'], { W: APE }).start('W');
    expect(at(t, 'W')).toEqual([5, 0]);
  });
  it('audit mon.blood-ape.pounce (8086): nothing after 3"', () => {
    const t = field(['A...W'], { W: APE }).dice([8, 2, 'Pummel'], [8, 5, 'Pummel']).start('W');
    expect([lost(t, 'A'), checks(t), t.left]).toEqual([7, 0, 0]);
  });
  it('audit mon.blood-ape.keen-senses (8087): out of LOS, somebody within 9" stays Hidden', () => { expect(cond(field(['W.#.A', '..#..', '..#..'], { W: APE }), 'A', 'hidden')).toBe(true); });
});

describe('audit: Ogre', () => {
  it('audit mon.ogre (8111): the whole profile', () => { expect(profile(OGRE)).toEqual({ hp: 46, av: 3, spd: 4, lvl: 6, cv: 31, sz: 2 }); });
  it('audit mon.ogre.great-club (8120): blunt, less AV', () => {
    const t = field(['AOO', '.OO'], { O: OGRE }, { A: { av: 4 } }).dice([12, 7, 'Great Club']).start('O');
    expect([lost(t, 'A'), types(t)]).toEqual([5, ['blunt']]);
  });
  // 8123 "the nearest other combatant adjacent": 604 counts an orthogonal square as 1", and a diagonal one as 1.5".
  it('audit mon.ogre.sweeping-blow (8123): the orthogonal neighbour is nearer than the diagonal one', () => {
    const t = field(['A..B', '.OO.', '.OOC'], { O: OGRE }, { A: { hp: 30 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect([lost(t, 'A', 30), lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([16, 0, 5, 0]);
  });
  it('audit mon.ogre.sweeping-blow (8123): a lone diagonal neighbour is struck, the lower HP decides between two equally near, and equals are a die (R-174, 7685)', () => {
    const one = field(['A..B', '.OO.', '.OO.'], { O: OGRE }, { A: { hp: 30 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect(lost(one, 'B')).toBe(5);
    const two = field(['.A..', '.OOB', '.OOC'], { O: OGRE }, { A: { hp: 30 }, B: { hp: 35 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect([lost(two, 'B', 35), lost(two, 'C')]).toEqual([5, 0]);
    const even = field(['.A..', '.OOB', '.OOC'], { O: OGRE }, { A: { hp: 30 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [2, 2, 'Sweeping Blow'], [8, 5, 'Sweeping Blow']).start('O');
    expect([lost(even, 'B'), lost(even, 'C')]).toEqual([0, 5]);
  });
  it('audit mon.ogre.heavy (8124): neither Push, Pull, nor Slide', () => {
    const t = field(['A..OO...', '...OO...'], { O: OGRE });
    for (const k of ['push', 'pull', 'slide'] as const) force(t, 'O', 'A', k);
    expect(at(t, 'O')).toEqual([3, 0]);
  });
});

describe('audit: Dryad Grovewarden', () => {
  it('audit mon.dryad-grovewarden (8126): the whole profile', () => { expect(profile(DRYAD)).toEqual({ hp: 40, av: 2, spd: 6, lvl: 7, cv: 40, sz: 1 }); });
  it('audit mon.dryad-grovewarden.binding-roots (8135): the nearest within exactly 10", and Immobilized outlasts the round', () => {
    const t = field(['A.........W', '', '', '', '', '', '', '', '', '', 'B'], { W: DRYAD }).dice([6, 4, S1], [20, 2, '']).start('W');
    expect([has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), lost(t, 'A')]).toEqual([true, false, 0]);
    t.round();
    expect([has(t, 'A', 'immobilized'), difficult(t, 0)]).toEqual([true, false]); // 1924: until the end of their next activation
  });
  it('audit mon.dryad-grovewarden.thorn-volley (8136): also while Engaged, one roll of 2d6 less AV once, and then the attack', () => {
    const t = field(['AW'], { W: DRYAD }, { A: { av: 2 } }).dice([6, 4, S2], [6, 3, ''], [6, 4, ''], [10, 5, 'Entangling Staff'], [20, 15, '']).start('W');
    expect([lost(t, 'A'), types(t), t.left]).toEqual([5 + 5, ['piercing', 'blunt'], 0]);
  });
  it('audit mon.dryad-grovewarden.entangling-staff (8139): a passed Check leaves them as they are, and AV counts', () => {
    const t = field(['AW'], { W: DRYAD }, { A: { av: 2 } }).dice([6, 1, S2], [10, 5, 'Entangling Staff'], [20, 19, '']).start('W');
    expect([lost(t, 'A'), has(t, 'A', 'slowed'), types(t)]).toEqual([5, false, ['blunt']]);
  });
  it('audit mon.dryad-grovewarden.fey (8142): Fey, and a Plant, but no Beast', () => { const g = field(['A..W'], { W: DRYAD }).u('W').tags; expect([g.includes('fey'), g.includes('plant'), g.includes('beast')]).toEqual([true, true, false]); });
  it('audit mon.dryad-grovewarden.plant (8143): poison damage itself still counts', () => { const t = field(['A..W'], { W: DRYAD }); expect([cond(t, 'W', 'poisoned'), cond(t, 'W', 'bleeding'), harm(t, 'W', 6, 'poison')]).toEqual([false, false, 6]); });
});

describe('audit: Forest Troll', () => {
  const rows = ['AWW', 'BWW'];
  it('audit mon.forest-troll (8145): the whole profile', () => { expect(profile(TROLL)).toEqual({ hp: 62, av: 4, spd: 6, lvl: 8, cv: 54, sz: 2 }); });
  it('audit mon.forest-troll.multi-attack (8154) and rend (8159): when the first target falls, the Bite takes the other, without a Check', () => {
    const t = field(rows, { W: TROLL }, { A: { hp: 3 } }).dice([12, 5, 'Rending Claws'], [20, 5, 'Injuries'], [10, 4, 'Bite']).start('W');
    expect([attacks(t), checks(t), has(t, 'B', 'bleeding')]).toEqual([['Rending Claws>A', 'Bite>B'], 0, false]);
  });
  it('audit mon.forest-troll.rending-claws (8155) and bite (8156): AV against each, in their own types', () => {
    const t = field(['AWW', '.WW'], { W: TROLL }, { A: { av: 3 } }).dice([12, 9, 'Rending Claws'], [10, 7, 'Bite'], [20, 15, '']).start('W');
    expect([lost(t, 'A'), types(t)]).toEqual([6 + 4, ['slashing', 'piercing']]);
  });
  it('audit mon.forest-troll.rend (8159): a passed STR Check, one for the pair', () => {
    const t = field(['AWW', '.WW'], { W: TROLL }).dice([12, 4, 'Rending Claws'], [10, 3, 'Bite'], [20, 19, '']).start('W');
    expect([checks(t), has(t, 'A', 'bleeding')]).toEqual([1, false]);
  });
  it('audit mon.forest-troll.regenerate (8160): never above the maximum, and fire still counts after a later wound', () => {
    expect(phase(field(rows, { W: { m: TROLL, hp: 60 } }), 'W')).toBe(2);
    const t = field(rows, { W: { m: TROLL, hp: 40 } });
    harm(t, 'W', 2, 'fire'); harm(t, 'W', 3, 'slashing'); t.round();
    expect(phase(t, 'W')).toBe(0);
  });
  it('audit mon.forest-troll.vulnerable (8161): double fire, and acid as it is', () => { const t = field(rows, { W: TROLL }); expect([harm(t, 'W', 7, 'fire'), harm(t, 'W', 7, 'acid')]).toEqual([14, 7]); });
});

/* The second auditor: only what was corrected, or waited for the engine. */
describe('closing audit', () => {
  it('close mon.bandit-captain.press-the-advantage (8033): the nearest Bandit has nobody within 12", and the next one does not step in', () => {
    // B stands 2" from the Captain and 14" from A. D stands 3" from the Captain and 9" from A, but is not the nearest.
    const t = field(['A........D..W.B'], { W: CAPTAIN, B: BANDIT, D: BANDIT }).dice([6, 4, S1], [10, 5, 'Heavy Crossbow'], [10, 6, 'Heavy Crossbow']).start('W');
    // D gives A Cover from the Captain: two dice, and the lower counts.
    expect([attacks(t), lost(t, 'A'), t.left]).toEqual([['Heavy Crossbow>A'], 8, 0]);
  });
  it('close mon.bandit-captain.press-the-advantage (8033): one free attack that costs the Bandit no AP, and an Engaged Captain still acts', () => {
    // The Bandit's own Dirty Fighting: 1d6 + 3 + 2 against an Immobilized enemy.
    const t = field(['CB.....WA'], { W: CAPTAIN, B: BANDIT }, { C: { cond: { immobilized: true } } }), ap = t.u('B').ap;
    t.dice([6, 4, S1], [2, 1, 'Press the Advantage'], [6, 4, 'Shortsword'], [10, 5, 'Longsword']).start('W');
    expect([attacks(t), lost(t, 'C'), lost(t, 'A'), t.u('B').ap, t.left]).toEqual([['Shortsword>C', 'Longsword>A'], 9, 9, ap, 0]);
  });
  it('close mon.blood-ape.beat-the-chest (8074): a Knocked Out neighbour is not Engaged (1475), so they act normally, without Advantage', () => {
    // The nearest visible enemy is still their Primary Target, and is attacked by step 3 of the script (7673): two dice for each Pummel (Frenzy), and no d6 for the step.
    const t = field(['BW...C'], { W: { m: APE, hp: 16 } }, { B: { hp: 0 } }).dice([8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 4, 'Pummel'], [8, 5, 'Pummel']).start('W');
    expect([attacks(t), lost(t, 'C'), t.left]).toEqual([['Pummel>B', 'Pummel>B'], 0, 0]);
  });
  it('close mon.blood-ape.beat-the-chest (8074): when the only Engaged enemy falls, the activation ends where they stand', () => {
    const t = field(['AW...C'], { W: { m: APE, hp: 16 } }, { A: { hp: 3 } }).dice([6, 4, S1], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel'], [20, 5, 'Injuries']).start('W');
    expect([attacks(t), at(t, 'W'), t.left]).toEqual([['Pummel>A'], [1, 0], 0]);
  });
  it('close mon.blood-ape.beat-the-chest (8074): both Pummels at one enemy, also when AV stops the first and an equal stands on the other side', () => {
    // Equally near and equally hurt: a die takes A (7687). "The nearest Engaged enemy" is one enemy for both attacks.
    const t = field(['AWB'], { W: { m: APE, hp: 16 } }, { A: { av: 9 }, B: { av: 9 } }).dice([2, 1, 'Primary Target'], [6, 4, S1], [2, 1], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel'], [8, 7, 'Pummel'], [8, 7, 'Pummel'], [8, 1, 'Pummel']).start('W');
    expect([attacks(t), lost(t, 'A'), at(t, 'W'), t.left]).toEqual([['Pummel>A', 'Pummel>A'], 5, [1, 0], 0]);
  });
  it('close mon.blood-ape.standing-leap (8085): a pit of 5" is a leap of exactly 6", and a pit too wide for what is left stops them at its edge', () => {
    const full = field(['########', 'A.oooooW', '########'], { W: APE }).dice([8, 2, 'Pummel'], [8, 2, 'Pummel'], [20, 15, ''], [8, 2, 'Pummel']).start('W');
    expect([at(full, 'W'), checks(full)]).toEqual([[1, 1], 1]); // the one Check is A's, against Pounce
    // 3" on foot, and the leap over 3" of pit would cost 4" more.
    const edge = field(['############', 'A....ooo...W', '############'], { W: APE }).start('W');
    expect([at(edge, 'W'), checks(edge)]).toEqual([[8, 1], 0]);
  });
  it('close mon.blood-ape.standing-leap (8085): four diagonal squares are the full 6"', () => {
    const t = field(['A.......', ...Array.from({ length: 6 }, () => '........'), '.......W'], { W: APE }).start('W');
    expect(at(t, 'W')).toEqual([3, 3]);
  });
  // 469 and 961: more than 1" of height between them is not adjacent. So C, 1" to the side and 3" up, is no candidate, and B is the nearest who is.
  it('close mon.ogre.sweeping-blow (8123): whoever stands beside them but 3" higher is not adjacent, and does not shield the diagonal neighbour', () => {
    const up = field(['A..B..', '.OO...', '.OO3.C'], { O: OGRE }, { A: { hp: 30 }, B: { av: 2 } });
    up.set((s) => { const c = s.units[up.id('C')]; c.sq = up.sq(3, 2); c.z = 6; });
    expect(up.u('C').z).toBe(6);
    up.dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    // 12 + 2 + 2 to A, and 5 less AV 2 to B.
    expect([lost(up, 'A', 30), lost(up, 'B'), lost(up, 'C'), up.left]).toEqual([16, 3, 0, 0]);
  });
  it('close mon.ogre.sweeping-blow (8123): an Invisible combatant is one too, and the target never', () => {
    const inv = field(['A..', 'OOB', 'OO.'], { O: OGRE }, { A: { hp: 30 }, B: { cond: { invisible: true } } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect([lost(inv, 'B'), inv.left]).toEqual([5, 0]);
    const alone = field(['A..', 'OO.', 'OO.'], { O: OGRE }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club']).start('O');
    expect([lost(alone, 'A'), alone.left]).toEqual([16, 0]);
  });
});

describe('sweep 2: Beat the Chest, and Sweeping Blow', () => {
  it('sweep mon.blood-ape.beat-the-chest (8074): half of 33 is 16.5, so 17 HP is above it and 16 HP is not', () => {
    const t = field(['AW'], { W: { m: APE, hp: 17 } }).dice([8, 2, 'Pummel'], [8, 3, 'Pummel']).start('W');
    expect([lost(t, 'A'), t.left]).toEqual([5, 0]);
    const u = field(['AW'], { W: { m: APE, hp: 16 } }).dice([6, 4, S1], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel'], [8, 2, 'Pummel'], [8, 3, 'Pummel'], [8, 1, 'Pummel']).start('W');
    expect([lost(u, 'A'), u.left]).toEqual([10, 0]);
  });
  it('sweep mon.ogre.sweeping-blow (8123, R-174): an ally of the Ogre is struck like anybody, and their AV counts', () => {
    const t = field(['A..', 'OOB', 'OO.'], { O: OGRE, B: { m: BANDIT, hp: 40, av: 2 } }, { A: { hp: 30 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect([lost(t, 'A', 30), lost(t, 'B'), t.left]).toEqual([16, 3, 0]);
  });
});
