// The Bestiary from the Blue Dragon to the Crocodile (9730 to 9903).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addCond, endCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('monsters-12'); });
const tagsOf = (id: string): string[] => (db.monsters as unknown as { get(k: string): { tags: string[] } }).get(id).tags;

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** The base damage dice of each damage roll. */
const dice = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c)).toBe(false); } };
/** 4 damage of a type, without AV, and what of it was suffered. */
const burn = (t: Table, who: string, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 4, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const addc = (t: Table, who: string, c: CondName): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); };

const DRAGON = 'mon.blue-dragon', BOG = 'mon.bogling', GOB = 'mon.swamp-goblin', ZOMB = 'mon.zombie', STIRGE = 'mon.stirge', WISP = 'mon.will-o-wisp', WAR = 'mon.lizardfolk-warrior', HUNT = 'mon.lizardfolk-hunter', CROC = 'mon.crocodile';
const huge = (extra: string[] = []): string[] => ['DDD.A.....', 'DDD.......', 'DDD.......', ...extra];

describe('Blue Dragon', () => {
  it('mon.blue-dragon (9730): the statistics of the profile', () => {
    expect(field(huge(), { D: DRAGON }).u('D')).toMatchObject({ hp: 78, av: 6, sz: 3, lvl: 10 });
  });
  it('mon.blue-dragon.lightning-breath (9739): on a 5 or 6, 4d8 lightning along the line, and the activation ends', () => {
    const t = field(['DDD.A..B..', 'DDD.......', 'DDD.......'], { D: DRAGON });
    t.dice([6, 5, 'AI Step 1'], [8, 2, 'Lightning Breath'], [8, 3, 'Lightning Breath'], [8, 4, 'Lightning Breath'], [8, 5, 'Lightning Breath']).start('D');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([46, 46]);
    expect(attacks(t)).toEqual([]);
    expect(t.left).toBe(0);
  });
  it('mon.blue-dragon.lightning-breath (9739): on a 4 it is passed over, and they use the Multi-Attack', () => {
    const t = field(['DDDA', 'DDD.', 'DDD.'], { D: DRAGON }).say('no').dice([6, 4, 'AI Step 1'], [12, 5, 'Bite'], [6, 2, 'Bite'], [10, 3, 'Claws'], [10, 4, 'Claws']).start('D');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
  });
  it('mon.blue-dragon.multi-attack (9742): one Bite and two Claws', () => {
    const t = field(['DDDA', 'DDD.', 'DDD.'], { D: DRAGON }).dice([6, 1, 'AI Step 1'], [12, 5, 'Bite'], [6, 2, 'Bite'], [10, 3, 'Claws'], [10, 4, 'Claws']).start('D');
    expect(t.u('A').hp).toBe(60 - 7 - 3 - 4);
    expect(t.left).toBe(0);
  });
  it('mon.blue-dragon.bite (9743): 1d12 piercing and 1d6 lightning', () => {
    const t = field(['DDDA', 'DDD.', 'DDD.'], { D: DRAGON }, { A: { rules: ['sa.immune'] } }).dice([6, 1, 'AI Step 1'], [12, 9, 'Bite'], [6, 4, 'Bite'], [10, 2, 'Claws'], [10, 2, 'Claws']).start('D');
    expect(t.u('A').hp).toBe(60 - 13 - 4);
    const types = JSON.stringify(t.evs('damage')[0]);
    expect(types).toMatch(/lightning/);
    expect(types).toMatch(/piercing/);
  });
  it('mon.blue-dragon.claws (9744): 1d10 slashing', () => {
    const t = field(['DDDA', 'DDD.', 'DDD.'], { D: DRAGON }).dice([6, 1, 'AI Step 1'], [12, 2, 'Bite'], [6, 2, 'Bite'], [10, 7, 'Claws'], [10, 8, 'Claws']).start('D');
    expect(t.u('A').hp).toBe(60 - 4 - 7 - 8);
    expect(JSON.stringify(t.evs('damage')[1])).toMatch(/slashing/);
  });
  it('mon.blue-dragon.fly (9747): 12" of flight covers what their Speed of 6" does not', () => {
    const t = field(['DDD...........A', 'DDD............', 'DDD............'], { D: DRAGON }).dice([6, 1, 'AI Step 1'], [12, 5, 'Bite'], [6, 2, 'Bite'], [10, 3, 'Claws'], [10, 4, 'Claws']).start('D');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
    expect(at(t, 'D')[0]).toBeGreaterThan(6 + 2);
  });
  it('mon.blue-dragon.burrow (9748): they have 4" of Burrow', () => {
    const t = field(huge(), { D: DRAGON });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('D')], 'burrow')).toBe(8); });
  });
  it('mon.blue-dragon.immune (9749): no lightning damage, never Frightened, and fire in full', () => {
    const t = field(huge(), { D: DRAGON });
    expect([burn(t, 'D', 'lightning'), burn(t, 'D', 'fire')]).toEqual([0, 4]);
    immune(t, 'D', ['frightened']);
  });
  it('mon.blue-dragon.frightful-presence (9750): a SPI Check within 6" at the start of an activation, and not beyond', () => {
    const t = field(['DDD.....A', 'DDD......', 'DDD......'], { D: DRAGON }).dice([20, 2, 'Frightful']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
    const ok = field(['DDD.....A', 'DDD......', 'DDD......'], { D: DRAGON }).dice([20, 19, 'Frightful']).start('A');
    expect(has(ok, 'A', 'frightened')).toBe(false);
    const far = field(['DDD...............A', 'DDD................', 'DDD................'], { D: DRAGON }).dice().start('A');
    expect(has(far, 'A', 'frightened')).toBe(false);
    // A Monster is not asked.
    const mon = field(['DDDW', 'DDD.', 'DDD.'], { D: DRAGON, W: { m: WAR, side: 0 } }).free().start('W');
    expect(has(mon, 'W', 'frightened')).toBe(false);
  });
});

describe('Bogling', () => {
  it('mon.bogling (9754): the statistics of the profile', () => {
    expect(field(['AG'], { G: BOG }).u('G')).toMatchObject({ hp: 6, av: 0, sz: 0, lvl: 1 });
  });
  it('mon.bogling.spear (9763): 1d6 piercing in melee', () => {
    const t = field(['AG'], { G: BOG }).dice([6, 5, 'Spear']).start('G');
    expect(t.u('A').hp).toBe(55);
  });
  it('mon.bogling.mud-dart (9764): 1d4 + 1 at 4", after 4" of movement and not farther', () => {
    const t = field(['G...A'], { G: BOG }).dice([4, 3, 'Mud Dart']).start('G');
    expect(t.u('A').hp).toBe(56);
    expect(attacks(t)).toEqual(['Mud Dart>A']);
    const far = field(['G............A'], { G: BOG }).dice().start('G');
    expect(attacks(far)).toEqual([]);
  });
  it('mon.bogling.small (9767): they are Small', () => {
    expect(field(['AG'], { G: BOG }).u('G').sz).toBe(0);
  });
  it('mon.bogling.swim (9768): a Swim Speed of 6"', () => {
    const t = field(['AG'], { G: BOG });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('G')], 'swim')).toBe(12); });
  });
  it('mon.bogling.amphibious (9769): across 6 squares of Deep Water at full Speed, and attacks in it without Disadvantage', () => {
    const t = field(['G=======A'], { G: BOG }).dice([4, 3, 'Mud Dart']).start('G');
    expect(attacks(t)).toEqual(['Mud Dart>A']);
    expect([at(t, 'G'), dice(t)]).toEqual([[4, 0], [1]]);
  });
  it('mon.bogling.resistant (9770): half poison damage', () => {
    const t = field(['AG'], { G: BOG });
    expect(burn(t, 'G', 'poison')).toBe(2);
    expect(burn(t, 'G', 'fire')).toBe(4);
  });
  it('mon.bogling.darkvision (9771): they see an enemy in Darkness within 9"', () => {
    const t = field(['G...A'], { G: BOG }, {}, { dark: true }).dice([4, 3, 'Mud Dart']).start('G');
    expect(attacks(t)).toEqual(['Mud Dart>A']);
  });
});

describe('Swamp Goblin', () => {
  it('mon.swamp-goblin (9773): the statistics of the profile', () => {
    expect(field(['AG'], { G: GOB }).u('G')).toMatchObject({ hp: 6, av: 0, sz: 0 });
  });
  it('mon.swamp-goblin.lurk (9782): in Cover they become Hidden and still attack, and in the open they do not', () => {
    const t = field(['G......A'], { G: GOB }).dice([4, 2, 'Blowpipe'], [20, 19, 'Blowpipe']).start('G');
    expect(notes(t).length).toBeGreaterThan(0);
    expect(has(t, 'G', 'hidden')).toBe(false);
    const c = field(['A......c.G'], { G: GOB });
    c.set((s) => { s.units[c.id('G')].sq = c.sq(7, 0); }).free().start('G');
    expect(c.evs('cond').some((e) => e.c === 'hidden')).toBe(true);
    expect(attacks(c)).toEqual(['Blowpipe>A']);
  });
  it('mon.swamp-goblin.bog-knife (9785): 1d4 slashing', () => {
    const t = field(['AG'], { G: GOB }).dice([4, 3, 'Bog Knife']).start('G');
    expect(t.u('A').hp).toBe(57);
  });
  it('mon.swamp-goblin.blowpipe (9786): damage, then a STR Check or Poisoned [d4]; none on a pass or without damage', () => {
    const shot = (roll: number, av = 0): Table => field(['G.....A'], { G: GOB }, { A: { av } }).dice([4, 2, 'Blowpipe'], ...(av ? [] : [[20, roll, 'Blowpipe'] as [number, number, string]])).start('G');
    const t = shot(2);
    expect(t.u('A').hp).toBe(57);
    expect(t.u('A').cond.find((x) => x.c === 'poisoned')?.d).toBe(4);
    expect(has(shot(19), 'A', 'poisoned')).toBe(false);
    expect(has(shot(2, 30), 'A', 'poisoned')).toBe(false);
    // The knife poisons nobody.
    expect(has(field(['AG'], { G: GOB }).dice([4, 3, 'Bog Knife']).start('G'), 'A', 'poisoned')).toBe(false);
  });
  it('mon.swamp-goblin.small (9789): they are Small', () => {
    expect(field(['AG'], { G: GOB }).u('G').sz).toBe(0);
  });
  it('mon.swamp-goblin.swim (9790): a Swim Speed of 5"', () => {
    const t = field(['AG'], { G: GOB });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('G')], 'swim')).toBe(10); });
  });
  it('mon.swamp-goblin.amphibious (9791): Shallow Water costs them nothing', () => {
    const t = field(['G~~~~~~~~~~~A'], { G: GOB }).say('no').dice([4, 2, 'Blowpipe'], [20, 19, 'Blowpipe']).start('G');
    expect(attacks(t)).toEqual(['Blowpipe>A']);
    expect(at(t, 'G')).toEqual([4, 0]);
  });
  it('mon.swamp-goblin.nimble (9792): after an attack they Shift 1" toward the nearest Cover', () => {
    const t = field(['AG...c'], { G: GOB }).dice([4, 3, 'Bog Knife']).start('G');
    expect(at(t, 'G')).toEqual([2, 0]);
  });
  it('mon.swamp-goblin.darkvision (9793): they shoot an enemy in Darkness', () => {
    const t = field(['G.....A'], { G: GOB }, {}, { dark: true }).free().start('G');
    expect(attacks(t)).toEqual(['Blowpipe>A']);
  });
});

describe('Zombie', () => {
  it('mon.zombie (9795): the statistics of the profile', () => {
    expect(field(['AZ'], { Z: ZOMB }).u('Z')).toMatchObject({ hp: 6, av: 0, sz: 1 });
  });
  it('mon.zombie.slam (9804): 1d6 blunt, after shambling 3"', () => {
    const t = field(['Z...A'], { Z: ZOMB }).dice([6, 4, 'Slam']).start('Z');
    expect(t.u('A').hp).toBe(56);
    expect(attacks(field(['Z........A'], { Z: ZOMB }).dice().start('Z'))).toEqual([]);
  });
  it('mon.zombie.swim (9807): a Swim Speed of 3"', () => {
    const t = field(['AZ'], { Z: ZOMB });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('Z')], 'swim')).toBe(6); });
  });
  it('mon.zombie.undead (9808): never Poisoned, Bleeding, Frightened, or Sleeping', () => {
    immune(field(['AZ'], { Z: ZOMB }), 'Z', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
  });
  it('mon.zombie.immune (9809): no poison damage', () => {
    expect(burn(field(['AZ'], { Z: ZOMB }), 'Z', 'poison')).toBe(0);
  });
  it('mon.zombie.vulnerable (9810): double fire damage', () => {
    expect(burn(field(['AZ'], { Z: ZOMB }), 'Z', 'fire')).toBe(6);
  });
});

describe('Stirge', () => {
  const bite = (t: Table, roll = 3): Table => t.dice([4, roll, 'Blood Drain']).start('S');
  it('mon.stirge (9812): the statistics of the profile', () => {
    expect(field(['AS'], { S: STIRGE }).u('S')).toMatchObject({ hp: 6, av: 0, sz: 0 });
  });
  it('mon.stirge.blood-drain (9821): they regain 1 HP, and the target becomes Bleeding, which ends once it has cost HP', () => {
    const t = field(['AS'], { S: { m: STIRGE, hp: 4 } });
    bite(t);
    expect([t.u('S').hp, t.u('A').hp, has(t, 'A', 'bleeding')]).toEqual([5, 57, true]);
    t.end().start('A').end();
    expect([t.u('A').hp, has(t, 'A', 'bleeding')]).toEqual([55, false]);
    t.start('A').end();
    expect(t.u('A').hp).toBe(55);
  });
  it('mon.stirge.blood-drain (9821): no damage brings neither, and a target who was Bleeding already keeps theirs (R-176)', () => {
    const none = field(['AS'], { S: { m: STIRGE, hp: 4 } }, { A: { av: 30 } });
    bite(none);
    expect([none.u('S').hp, has(none, 'A', 'bleeding')]).toEqual([4, false]);
    const was = field(['AS'], { S: { m: STIRGE, hp: 4 } });
    addc(was, 'A', 'bleeding');
    bite(was);
    expect(was.u('S').hp).toBe(5);
    was.end().start('A').end();
    expect([was.u('A').hp, has(was, 'A', 'bleeding')]).toEqual([55, true]);
  });
  it('mon.stirge.blood-drain (9821): once their Bleeding is healed, a later Bleeding is not ended by it', () => {
    const t = field(['AS'], { S: STIRGE });
    bite(t);
    t.run((g) => { endCond(g, g.s.units[t.id('A')], 'bleeding'); });
    addc(t, 'A', 'bleeding');
    t.end().start('A').end();
    expect(has(t, 'A', 'bleeding')).toBe(true);
  });
  it('mon.stirge.small (9824): they are Small', () => {
    expect(field(['AS'], { S: STIRGE }).u('S').sz).toBe(0);
  });
  it('mon.stirge.beast (9825): they are a Beast', () => {
    const t = field(['AS'], { S: STIRGE });
    expect(tagsOf(STIRGE)).toContain('beast');
  });
  it('mon.stirge.fly (9826): 7" of flight covers what their Speed of 2" does not', () => {
    const t = field(['S......A'], { S: STIRGE }).dice([4, 3, 'Blood Drain']).start('S');
    expect(attacks(t)).toEqual(['Blood Drain>A']);
  });
  it('mon.stirge.nimble (9827): after an attack they Shift 1" toward Cover', () => {
    const t = field(['AS...c'], { S: STIRGE });
    bite(t);
    expect(at(t, 'S')).toEqual([2, 0]);
  });
  it('mon.stirge.echolocation (9828): they find a Hidden enemy within 9"', () => {
    const t = field(['S.....A'], { S: STIRGE }, { A: { hidden: true } });
    bite(t);
    expect(attacks(t)).toEqual(['Blood Drain>A']);
  });
});

describe("Will-o'-Wisp", () => {
  const rest = (rows: string[]): Table => field(rows, { W: { m: WISP, asleep: true } });
  const awake = (t: Table): boolean => t.s.groups[0].awake;
  it('mon.will-o-wisp (9830): the statistics of the profile', () => {
    expect(field(['AW'], { W: WISP }).u('W')).toMatchObject({ hp: 11, av: 0, sz: 0, lvl: 2 });
  });
  it('mon.will-o-wisp.shock (9839): 1d10 + 4 lightning', () => {
    const t = field(['AW'], { W: WISP }).dice([10, 5, 'Shock']).start('W');
    expect(t.u('A').hp).toBe(51);
  });
  it('mon.will-o-wisp.small (9842): they are Small', () => {
    expect(field(['AW'], { W: WISP }).u('W').sz).toBe(0);
  });
  it('mon.will-o-wisp.fly (9843): 8" of flight covers what their Speed of 4" does not', () => {
    const t = field(['W.......A'], { W: WISP }).dice([10, 5, 'Shock']).start('W');
    expect(attacks(t)).toEqual(['Shock>A']);
  });
  it('mon.will-o-wisp.incorporeal (9844): through terrain that nothing else passes, and Resistant to weapons without magic', () => {
    const t = field(['W.i.A', '..i..', '..i..', ...Array(9).fill('..i')], { W: WISP }).dice([10, 5, 'Shock']).start('W');
    expect(attacks(t)).toEqual(['Shock>A']);
    const w = field(['AW'], { W: WISP, A: { ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } }).dice([10, 6, 'Longsword']).start('A').act('attack:0', 'W');
    // 6 + 3, halved.
    expect(w.u('W').hp).toBe(11 - 4);
  });
  it('mon.will-o-wisp.deceptive-light (9845): an enemy may walk close and be seen, and they stay scenery', () => {
    const t = rest(['A........W']).start('A').move(4, 0);
    expect(awake(t)).toBe(false);
  });
  it('mon.will-o-wisp.deceptive-light (9845): an enemy who ends an activation within 4" with LOS wakes them, and not at 5" or behind a wall', () => {
    expect(awake(rest(['A....W']).start('A').end())).toBe(false);
    expect(awake(rest(['A...W']).start('A').end())).toBe(true);
    expect(awake(rest(['A.#.W', '..#..', '..#..']).start('A').end())).toBe(false);
  });
  it('mon.will-o-wisp.deceptive-light (9845): damage wakes them', () => {
    const t = rest(['A..........W']);
    burn(t, 'W', 'fire');
    expect(awake(t)).toBe(true);
  });
  it('mon.will-o-wisp.immune (9846): no poison damage, and never Bleeding or Sleeping', () => {
    const t = field(['AW'], { W: WISP });
    expect(burn(t, 'W', 'poison')).toBe(0);
    immune(t, 'W', ['bleeding', 'sleeping']);
  });
  it('mon.will-o-wisp.darkvision (9847): they strike an enemy in Darkness', () => {
    const t = field(['W...A'], { W: WISP }, {}, { dark: true }).dice([10, 5, 'Shock']).start('W');
    expect(attacks(t)).toEqual(['Shock>A']);
  });
});

describe('Lizardfolk Warrior', () => {
  it('mon.lizardfolk-warrior (9849): the statistics of the profile', () => {
    expect(field(['AL'], { L: WAR }).u('L')).toMatchObject({ hp: 16, av: 1, sz: 1, lvl: 2 });
  });
  it('mon.lizardfolk-warrior.heavy-club (9858): 1d6 + 3 blunt', () => {
    expect(field(['AL'], { L: WAR }).dice([6, 4, 'Heavy Club']).start('L').u('A').hp).toBe(53);
  });
  it('mon.lizardfolk-warrior.javelin (9859): 1d6 + 2 at range', () => {
    const t = field(['L...........A'], { L: WAR }).dice([6, 4, 'Javelin']).start('L');
    expect(attacks(t)).toEqual(['Javelin>A']);
    expect(t.u('A').hp).toBe(54);
  });
  it('mon.lizardfolk-warrior.swim (9862): a Swim Speed of 6"', () => {
    const t = field(['AL'], { L: WAR });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('L')], 'swim')).toBe(12); });
  });
  it('mon.lizardfolk-warrior.amphibious (9863): through Deep Water to the target, and no Disadvantage there', () => {
    const t = field(['L===========A'], { L: WAR }).dice([6, 4, 'Javelin']).start('L');
    expect(attacks(t)).toEqual(['Javelin>A']);
    expect(dice(t)).toEqual([1]);
  });
  it('mon.lizardfolk-warrior.pack-tactics (9864): Advantage with another ally at the target, and not alone', () => {
    const t = field(['LAM'], { L: WAR, M: WAR }).dice([6, 1, 'Heavy Club'], [6, 5, 'Heavy Club']).start('L');
    expect(t.u('A').hp).toBe(52);
    expect(dice(field(['LA.M'], { L: WAR, M: WAR }).start('L'))).toEqual([1]);
  });
  it('mon.lizardfolk-warrior.resistant (9865): half poison damage', () => {
    expect(burn(field(['AL'], { L: WAR }), 'L', 'poison')).toBe(2);
  });
});

describe('Lizardfolk Hunter', () => {
  const cover = (rows: string[], h: Partial<Who> = {}, m: Partial<Who> = {}): Table => {
    const t = field(rows, { H: { m: HUNT, ...m } }, { A: h });
    return t.set((s) => { s.units[t.id('H')].sq = t.sq(7, 0); });
  };
  it('mon.lizardfolk-hunter (9867): the statistics of the profile', () => {
    expect(field(['AH'], { H: HUNT }).u('H')).toMatchObject({ hp: 11, av: 0, sz: 1, lvl: 2 });
  });
  it('mon.lizardfolk-hunter.lurk (9876): from Cover they Hide, and then shoot with Ambush; the harpoon drags the target 2"', () => {
    const t = cover(['A......c.H']).dice([10, 3, 'Harpoon'], [10, 2, 'Harpoon'], [6, 5, 'Harpoon'], [20, 2, 'Harpoon']).start('H');
    expect(t.evs('cond').some((e) => e.c === 'hidden')).toBe(true);
    expect(attacks(t)).toEqual(['Barbed Harpoon>A']);
    expect(t.u('A').hp).toBe(60 - 7 - 5);
    expect(at(t, 'A')).toEqual([2, 0]);
    expect(t.left).toBe(0);
  });
  it('mon.lizardfolk-hunter.barbed-harpoon (9879): a passed STR Check holds, and no damage asks nothing', () => {
    const t = field(['A.......H'], { H: HUNT }).dice([10, 3, 'Harpoon'], [20, 19, 'Harpoon']).start('H');
    expect([t.u('A').hp, at(t, 'A')]).toEqual([53, [0, 0]]);
    const none = field(['A.......H'], { H: HUNT }, { A: { av: 30 } }).dice([10, 3, 'Harpoon']).start('H');
    expect([none.left, at(none, 'A')]).toEqual([0, [0, 0]]);
  });
  it('mon.lizardfolk-hunter.ambush (9884): no extra die when they were not Hidden, and one even when the target sees through it (D-712)', () => {
    expect(field(['A.......H'], { H: HUNT }).dice([10, 3, 'Harpoon'], [20, 19, 'Harpoon']).start('H').u('A').hp).toBe(53);
    const seen = cover(['A......c.H'], { rules: [{ r: 'sa.echolocation', v: { x: 9 } }] }).dice([10, 3, 'Harpoon'], [10, 2, 'Harpoon'], [6, 6, 'Harpoon'], [20, 19, 'Harpoon']).start('H');
    expect(seen.u('A').hp).toBe(47);
    const hid = field(['A.......H'], { H: { m: HUNT, hidden: true } }).dice([10, 3, 'Harpoon'], [10, 2, 'Harpoon'], [6, 6, 'Harpoon'], [20, 19, 'Harpoon']).start('H');
    expect(hid.u('A').hp).toBe(60 - 7 - 6);
  });
  it('mon.lizardfolk-hunter.swim (9882): a Swim Speed of 6"', () => {
    const t = field(['AH'], { H: HUNT });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('H')], 'swim')).toBe(12); });
  });
  it('mon.lizardfolk-hunter.amphibious (9883): Shallow Water costs them nothing', () => {
    const t = field(['AH~'], { H: HUNT });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('H')], 'walk')).toBe(12); });
  });
  it('mon.lizardfolk-hunter.keen-senses (9885): an enemy within 9" and in LOS cannot stay Hidden', () => {
    const t = field(['A.......H'], { H: HUNT });
    immune(t, 'A', ['hidden']);
    const far = field(['A..........H'], { H: HUNT });
    addc(far, 'A', 'hidden');
    expect(has(far, 'A', 'hidden')).toBe(true);
  });
});

describe('Crocodile', () => {
  const two = ['CC.', 'CCA', '.EE', '.EE'];
  it('mon.crocodile (9887): the statistics of the profile', () => {
    expect(field(['CCA', 'CC.'], { C: CROC }).u('C')).toMatchObject({ hp: 15, av: 1, sz: 2, lvl: 2 });
  });
  it('mon.crocodile.bite (9896): 1d10 + 1, then a STR Check or Immobilized until the end of the round', () => {
    const t = field(['CCA', 'CC.'], { C: CROC }).dice([10, 4, 'Bite'], [20, 2, 'Bite']).start('C');
    expect([t.u('A').hp, has(t, 'A', 'immobilized')]).toEqual([55, true]);
    t.end().round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    const ok = field(['CCA', 'CC.'], { C: CROC }).dice([10, 4, 'Bite'], [20, 19, 'Bite']).start('C');
    expect(has(ok, 'A', 'immobilized')).toBe(false);
  });
  it('mon.crocodile.death-roll (9902): a second Crocodile bites the Immobilized target with Advantage', () => {
    const t = field(two, { C: CROC, E: CROC }).dice([10, 4, 'Bite'], [20, 2, 'Bite']).start('C');
    expect(dice(t)).toEqual([1]);
    t.end().dice([10, 2, 'Bite'], [10, 9, 'Bite'], [20, 19, 'Bite']).start('E');
    expect(t.u('A').hp).toBe(60 - 5 - 10);
    expect(t.left).toBe(0);
  });
  it('mon.crocodile.beast (9899): they are a Beast', () => {
    expect(tagsOf(CROC)).toContain('beast');
  });
  it('mon.crocodile.swim (9900): a Swim Speed of 7"', () => {
    const t = field(['CCA', 'CC.'], { C: CROC });
    t.run((g) => { expect(speedOf(g.s, g.s.units[t.id('C')], 'swim')).toBe(14); });
  });
  it('mon.crocodile.amphibious (9901): 6 squares of Deep Water to their prey, and no Disadvantage', () => {
    const t = field(['CC========A', '..========.'], { C: CROC }).dice([10, 4, 'Bite'], [20, 19, 'Bite']);
    t.set((s) => { s.units[t.id('C')].sq = t.sq(2, 0); }).start('C');
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(dice(t)).toEqual([1]);
  });
  it('mon.crocodile.tremorsense (9903): they find a Hidden enemy on the ground within 9"', () => {
    const t = field(['CC....A', 'CC.....'], { C: CROC }, { A: { hidden: true } }).dice([10, 4, 'Bite'], [20, 19, 'Bite']).start('C');
    expect(attacks(t)).toEqual(['Bite>A']);
  });
});
