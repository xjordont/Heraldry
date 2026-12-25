// Independent audit of the Bestiary from the Blue Dragon to the Crocodile (9730-9903). Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { speedOf } from '../../src/engine/move.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond, endCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('monsters-12', 'monsters-basic', 'universal-1', 'universal-2'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const base = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const types = (t: Table): string => JSON.stringify(t.evs('damage'));
const cond = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); return has(t, who, c); };
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const speed = (t: Table, who: string, k: 'fly' | 'swim' | 'burrow' | 'walk'): number => speedOf(t.s, t.u(who), k) / 2;
const tags = (id: string): string[] => (db.monsters as unknown as { get(k: string): { tags: string[] } }).get(id).tags;
const profile = (m: string): number[] => { const u = field(['A.WWW', '..WWW', '..WWW'].map((r, i) => (SIZE[m] === 3 ? r : SIZE[m] === 2 ? ['A.WW.', '..WW.', '.....'][i] : ['A.W..', '.....', '.....'][i])), { W: m }).u('W'); return [u.hp, u.av, u.spd / 2, u.lvl, u.mon?.cv ?? -1, u.sz]; };

const DRAGON = 'mon.blue-dragon', BOG = 'mon.bogling', GOB = 'mon.swamp-goblin', ZOMB = 'mon.zombie', STIRGE = 'mon.stirge', WISP = 'mon.will-o-wisp', WAR = 'mon.lizardfolk-warrior', HUNT = 'mon.lizardfolk-hunter', CROC = 'mon.crocodile';
const SIZE: Record<string, number> = { [DRAGON]: 3, [CROC]: 2 };
/** The Crocodile's place in the list of combatants. */
const t0 = (s: Table['s']): number => s.units.findIndex((u) => !!u.mon);
const S1 = 'AI Step 1';
/** The Dragon in the corner, and row 0 after it. */
const lair = (row: string, ...more: string[]): string[] => [`DDD${row}`, `DDD${more[0] ?? ''}`, `DDD${more[1] ?? ''}`, ...more.slice(2)];
const breath = (n: number): [number, number, string][] => [[6, 5, S1], [8, n, 'Lightning Breath'], [8, n, 'Lightning Breath'], [8, n, 'Lightning Breath'], [8, n, 'Lightning Breath']];

describe('audit: Blue Dragon', () => {
  it('audit mon.blue-dragon (9730): the whole profile', () => { expect(profile(DRAGON)).toEqual([78, 6, 6, 10, 106, 3]); });
  it('audit mon.blue-dragon.lightning-breath (9739): reaches 16", beyond the usual 12" of perception, and not 17"', () => {
    const t = field(lair(`${'.'.repeat(15)}A`), { D: DRAGON }).dice(...breath(2)).start('D');
    expect([lost(t, 'A'), at(t, 'D'), t.left]).toEqual([8, [0, 0], 0]);
    const far = field(lair(`${'.'.repeat(16)}A`), { D: DRAGON }).free().start('D');
    expect(lost(far, 'A')).toBe(0);
  });
  it('audit mon.blue-dragon.lightning-breath (9739): covers two rather than the nearest one, spares nobody in the line, and AV is no help', () => {
    const t = field(lair('....BWC', '', '', '', 'A'), { D: DRAGON, W: WAR }, { B: { av: 9 } }).dice(...breath(2)).start('D');
    expect([lost(t, 'A'), lost(t, 'B'), lost(t, 'C'), lost(t, 'W', 16)]).toEqual([0, 8, 8, 8]);
    expect(attacks(t)).toEqual([]);
  });
  it('audit mon.blue-dragon.multi-attack (9742): when the Bite fells one, the Claws go to the next', () => {
    const t = field(lair('A', 'B'), { D: DRAGON }, { A: { hp: 1 } }).dice([6, 1, S1], [12, 5, 'Bite'], [6, 2, 'Bite'], [20, 5, 'Injuries'], [10, 3, 'Claws'], [10, 4, 'Claws']).start('D');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>B', 'Claws>B']);
    expect(lost(t, 'B')).toBe(7);
  });
  it('audit mon.blue-dragon.bite (9743) and mon.blue-dragon.claws (9744): AV stops piercing and slashing, never the lightning', () => {
    const t = field(lair('A'), { D: DRAGON }, { A: { av: 3 } }).dice([6, 1, S1], [12, 2, 'Bite'], [6, 4, 'Bite'], [10, 7, 'Claws'], [10, 2, 'Claws']).start('D');
    expect(lost(t, 'A')).toBe(0 + 4 + 4 + 0);
  });
  it('audit mon.blue-dragon.fly (9747) and mon.blue-dragon.burrow (9748): 12" and 4", over Impassable Terrain in the air', () => {
    const t = field(['DDD..ii.......A', 'DDD..ii........', 'DDD..ii........'], { D: DRAGON });
    expect([speed(t, 'D', 'fly'), speed(t, 'D', 'burrow'), speed(t, 'D', 'walk')]).toEqual([12, 4, 6]);
    t.dice([6, 1, S1], [12, 2, 'Bite'], [6, 4, 'Bite'], [10, 7, 'Claws'], [10, 2, 'Claws']).start('D');
    expect(lost(t, 'A')).toBe(15);
  });
  it('audit mon.blue-dragon.immune (9749): lightning alone, and Frightened alone', () => {
    const t = field(lair('A'), { D: DRAGON });
    expect([harm(t, 'D', 9, 'lightning'), harm(t, 'D', 9, 'ice')]).toEqual([0, 9]);
    expect([cond(t, 'D', 'frightened'), cond(t, 'D', 'slowed')]).toEqual([false, true]);
  });
  it('audit mon.blue-dragon.frightful-presence (9750): 6" and not 7", a Hidden Hero too, and only at the start', () => {
    const near = field(lair('.....A'), { D: DRAGON }, { A: { hidden: true } }).dice([20, 3, 'Frightful']).start('A');
    expect(has(near, 'A', 'frightened')).toBe(true);
    const t = field(lair('......A'), { D: DRAGON }).dice().start('A').move(7, 0);
    expect(has(t, 'A', 'frightened')).toBe(false);
  });
});

describe('audit: Bogling', () => {
  it('audit mon.bogling (9754): the whole profile', () => { expect(profile(BOG)).toEqual([6, 0, 4, 1, 1, 0]); });
  it('audit mon.bogling.spear (9763): Engaged, they stab and never throw; piercing against AV', () => {
    const t = field(['AG'], { G: BOG }, { A: { av: 2 } }).dice([6, 5, 'Spear']).start('G');
    expect([attacks(t), lost(t, 'A')]).toEqual([['Spear>A'], 3]);
    expect(types(t)).toMatch(/piercing/);
  });
  it('audit mon.bogling.mud-dart (9764): from 8" they walk 4" and throw, from 9" they cannot', () => {
    const t = field(['G.......A'], { G: BOG }).dice([4, 2, 'Mud Dart']).start('G');
    expect([at(t, 'G'), lost(t, 'A')]).toEqual([[4, 0], 3]);
    const no = field(['G........A'], { G: BOG }).dice().start('G');
    expect([at(no, 'G'), lost(no, 'A')]).toEqual([[4, 0], 0]);
  });
  it('audit mon.bogling.swim (9768) and mon.bogling.amphibious (9769): 6" of Deep Water, not 4", and no Disadvantage in melee there', () => {
    const t = field(['G=========A'], { G: BOG }).dice([4, 2, 'Mud Dart']).start('G');
    expect([at(t, 'G'), attacks(t)]).toEqual([[6, 0], ['Mud Dart>A']]);
    const w = field(['G=A'], { G: BOG });
    w.set((s) => { s.units[w.id('G')].sq = w.sq(1, 0); }).dice([6, 4, 'Spear']).start('G');
    expect([lost(w, 'A'), base(w)]).toEqual([4, [1]]);
  });
  it('audit mon.bogling.resistant (9770): 5 poison damage becomes 2, blunt stays', () => {
    const t = field(['AG'], { G: BOG });
    expect([harm(t, 'G', 5, 'poison'), harm(t, 'G', 3, 'blunt')]).toEqual([2, 3]);
  });
});

describe('audit: what several of them share', () => {
  it('audit mon.bogling.small (9767), mon.swamp-goblin.small (9789), mon.stirge.small (9824), mon.will-o-wisp.small (9842): Sz S in play', () => {
    for (const m of [BOG, GOB, STIRGE, WISP]) expect([m, profile(m)[5]]).toEqual([m, 0]);
  });
  it('audit mon.stirge.beast (9825), mon.crocodile.beast (9899): Beasts, and nobody else in the batch', () => {
    expect([DRAGON, BOG, GOB, ZOMB, STIRGE, WISP, WAR, HUNT, CROC].filter((m) => tags(m).includes('beast'))).toEqual([STIRGE, CROC]);
  });
  it("audit mon.bogling.darkvision (9771), mon.swamp-goblin.darkvision (9793), mon.will-o-wisp.darkvision (9847): Darkness is no Cover within 9\", for a shot or for Hide, and is at 10\"", () => {
    const shot = (m: string, n: number): number[] => base(field([`W${'.'.repeat(n - 1)}A`], { W: m }, {}, { dark: true }).free().start('W'));
    // The Goblin Lurks in the Darkness and shoots from Hidden with Advantage; Cover would cancel it. The Warrior, without Darkvision, has Disadvantage.
    expect([shot(BOG, 4), shot(GOB, 8), shot(WAR, 6)]).toEqual([[1], [2], [2]]);
    for (const m of [BOG, GOB, WISP]) {
      const hide = (n: number): string | null => field([`W${'.'.repeat(n - 1)}A`], { W: m }, {}, { dark: true }).start('A').no('hide');
      expect([m, hide(9) === null, hide(10) === null]).toEqual([m, false, true]);
    }
  });
  it('audit mon.swamp-goblin.swim (9790), mon.zombie.swim (9807), mon.lizardfolk-warrior.swim (9862), mon.lizardfolk-hunter.swim (9882): the printed inches in Deep Water', () => {
    for (const [m, n, gap] of [[ZOMB, 3, 8], [WAR, 6, 11]] as [string, number, number][]) {
      const t = field([`W${'='.repeat(gap)}A`], { W: m }).free().start('W');
      expect([m, speed(t, 'W', 'swim'), at(t, 'W')[0]]).toEqual([m, n, n]);
    }
    // From 12" to 8", which at double cost 5" would not pay for.
    const g = field([`W${'='.repeat(11)}A`], { W: GOB }).free().start('W');
    expect([speed(g, 'W', 'swim'), at(g, 'W'), attacks(g)]).toEqual([5, [4, 0], ['Blowpipe>A']]);
    const h = field([`W${'='.repeat(11)}A`], { W: HUNT }).free().start('W');
    expect([speed(h, 'W', 'swim'), attacks(h)]).toEqual([6, ['Barbed Harpoon>A']]);
  });
  it('audit mon.swamp-goblin.amphibious (9791), mon.lizardfolk-warrior.amphibious (9863), mon.lizardfolk-hunter.amphibious (9883): attacks out of Deep Water have no Disadvantage', () => {
    for (const m of [GOB, WAR, HUNT]) {
      const t = field(['W=...A'], { W: m });
      t.set((s) => { s.units[t.id('W')].sq = t.sq(1, 0); }).free().start('W');
      expect([m, base(t)]).toEqual([m, [1]]);
    }
  });
});

describe('audit: Swamp Goblin', () => {
  const reeds = (rows: string[]): Table => { const t = field(rows, { G: GOB }); return t.set((s) => { s.units[t.id('G')].sq = t.sq(rows[0].indexOf('c'), 0); }); };
  it('audit mon.swamp-goblin (9773): the whole profile', () => { expect(profile(GOB)).toEqual([6, 0, 5, 1, 1, 0]); });
  it('audit mon.swamp-goblin.lurk (9782): not with an enemy within 2" (Hide distance), but at 3"', () => {
    const hid = (rows: string[]): boolean => reeds(rows).free().start('G').evs('cond').some((e) => e.c === 'hidden');
    expect(hid(['A.c..G'])).toBe(false);
    expect(hid(['A..c..G'])).toBe(true);
  });
  it('audit mon.swamp-goblin.bog-knife (9785): slashing, stopped by AV', () => {
    const t = field(['AG'], { G: GOB }, { A: { av: 1 } }).dice([4, 3, 'Bog Knife']).start('G');
    expect(lost(t, 'A')).toBe(2);
    expect(types(t)).toMatch(/slashing/);
  });
  it('audit mon.swamp-goblin.blowpipe (9786): from 12" they come to 8", and a second dart keeps one Poisoned [d4]', () => {
    const t = field(['G...........A'], { G: GOB }).dice([4, 2, 'Blowpipe'], [20, 1, 'Blowpipe']).start('G');
    expect([at(t, 'G'), lost(t, 'A')]).toEqual([[4, 0], 3]);
    t.end().dice([4, 2, 'Blowpipe'], [20, 1, 'Blowpipe']).start('G');
    expect(t.u('A').cond.filter((c) => c.c === 'poisoned').map((c) => c.d)).toEqual([4]);
  });
  it('audit mon.swamp-goblin.nimble (9792): never through a hazard, and not without Cover', () => {
    // Straight ahead is a hazard: they go round it, for a diagonal costs a Shift 1" (1343).
    expect(at(field(['AGx.c'], { G: GOB }).free().start('G'), 'G')).toEqual([2, 1]);
    expect(at(field(['AG...'], { G: GOB }).free().start('G'), 'G')).toEqual([1, 0]);
  });
});

describe('audit: Zombie', () => {
  it('audit mon.zombie (9795): the whole profile', () => { expect(profile(ZOMB)).toEqual([6, 0, 3, 1, 1, 1]); });
  it('audit mon.zombie.slam (9804): blunt, stopped by AV, at 4" and not at 5"', () => {
    const t = field(['Z...A'], { Z: ZOMB }, { A: { av: 1 } }).dice([6, 4, 'Slam']).start('Z');
    expect(lost(t, 'A')).toBe(3);
    expect(types(t)).toMatch(/blunt/);
    expect(attacks(field(['Z....A'], { Z: ZOMB }).dice().start('Z'))).toEqual([]);
  });
  it('audit mon.zombie.undead (9808): the four, and no more', () => {
    const t = field(['AZ'], { Z: ZOMB });
    expect((['poisoned', 'bleeding', 'frightened', 'sleeping', 'weakened', 'stunned'] as CondName[]).map((c) => cond(t, 'Z', c))).toEqual([false, false, false, false, true, true]);
  });
  it('audit mon.zombie.immune (9809) and mon.zombie.vulnerable (9810): poison none, fire doubled, and the rest plain', () => {
    const t = field(['AZ'], { Z: { m: ZOMB, hp: 50 } });
    expect([harm(t, 'Z', 5, 'poison'), harm(t, 'Z', 5, 'fire'), harm(t, 'Z', 5, 'necrotic')]).toEqual([0, 10, 5]);
  });
});

describe('audit: Stirge', () => {
  it('audit mon.stirge (9812): the whole profile', () => { expect(profile(STIRGE)).toEqual([6, 0, 2, 1, 1, 0]); });
  it("audit mon.stirge.blood-drain (9821): a lasting Bleeding that comes on top of theirs is the longer one, and stays (1850)", () => {
    const t = field(['AS'], { S: STIRGE }).dice([4, 3, 'Blood Drain']).start('S').end();
    cond(t, 'A', 'bleeding');
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([5, true]);
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([7, true]);
  });
  it('audit mon.stirge.blood-drain (9821): two Stirges give one Bleeding, which ends after one loss, and never more than their maximum HP', () => {
    const t = field(['SAR'], { S: STIRGE, R: { m: STIRGE, hp: 5 } }).dice([4, 2, 'Blood Drain'], [4, 2, 'Blood Drain']).start('S').end().start('R').end();
    expect([t.u('S').hp, t.u('R').hp]).toEqual([6, 6]);
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([2 + 2 + 2, false]);
  });
  it('audit mon.stirge.blood-drain (9821): after it has ended, a new one comes once the immunity of 1850 is over, and ends as well', () => {
    const t = field(['AS'], { S: { m: STIRGE, hp: 3 } }).dice([4, 2, 'Blood Drain'], [4, 2, 'Blood Drain'], [4, 2, 'Blood Drain']).start('S').end().start('A').end().start('S').end();
    expect([t.u('S').hp, has(t, 'A', 'bleeding')]).toEqual([5, false]);
    t.start('A').end().start('S').end();
    expect([t.u('S').hp, has(t, 'A', 'bleeding')]).toEqual([6, true]);
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([3 * 2 + 2 + 2, false]);
  });
  it('audit mon.stirge.fly (9826): 7" over Difficult Terrain', () => {
    const t = field(['SddddddA'], { S: STIRGE }).free().start('S');
    expect([speed(t, 'S', 'fly'), attacks(t)]).toEqual([7, ['Blood Drain>A']]);
  });
  it('audit mon.stirge.nimble (9827): the Shift is 1", and brings no Reflex Attack', () => {
    const t = field(['AS....c'], { S: STIRGE }).dice([4, 2, 'Blood Drain']).say('reflex').start('S');
    expect([at(t, 'S'), t.u('S').hp]).toEqual([[2, 0], 6]);
  });
  it('audit mon.stirge.echolocation (9828): not at 10", and not while Silenced', () => {
    expect(at(field(['S.........A'], { S: STIRGE }, { A: { hidden: true } }).free().start('S'), 'S')).toEqual([0, 0]);
    const t = field(['S.....A'], { S: { m: STIRGE, cond: { silenced: true } } }, { A: { hidden: true } }).free().start('S');
    expect(attacks(t)).toEqual([]);
  });
});

describe("audit: Will-o'-Wisp", () => {
  const rest = (rows: string[], h: Partial<Who> = {}): Table => field(rows, { W: { m: WISP, asleep: true } }, { A: h });
  const awake = (t: Table): boolean => t.s.groups[0].awake;
  it('audit mon.will-o-wisp (9830): the whole profile', () => { expect(profile(WISP)).toEqual([11, 0, 4, 2, 3, 0]); });
  it('audit mon.will-o-wisp.shock (9839): lightning, which AV does not stop', () => {
    const t = field(['AW'], { W: WISP }, { A: { av: 5 } }).dice([10, 2, 'Shock']).start('W');
    expect(lost(t, 'A')).toBe(6);
    expect(types(t)).toMatch(/lightning/);
  });
  it('audit mon.will-o-wisp.fly (9843): 8" and no more', () => {
    expect(speed(field(['AW'], { W: WISP }), 'W', 'fly')).toBe(8);
    expect(attacks(field(['W.........A'], { W: WISP }).dice().start('W'))).toEqual([]);
  });
  it('audit mon.will-o-wisp.incorporeal (9844): a magical weapon hurts in full, a spell too, and they never end in another model', () => {
    const w = field(['AW'], { W: WISP, A: { ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, plus: 1 } as never] } } }).free().start('A').act('attack:0', 'W');
    const roll = w.evs('damage')[0];
    expect(11 - w.u('W').hp).toBe(Math.min(11, roll.n as number));
    expect(harm(field(['AW'], { W: WISP }), 'W', 7, 'fire')).toBe(7);
    const t = field(['WBA'], { W: WISP }, { B: { cond: { invisible: true } } }).free().start('W');
    expect(at(t, 'W')).not.toEqual(at(t, 'B'));
  });
  it('audit mon.will-o-wisp.deceptive-light (9845): Hidden breaks no LOS, so a Hidden enemy at 4" wakes them too; ending a Move there does not', () => {
    const t = rest(['A......W']).start('A').move(5, 0);
    expect(awake(t)).toBe(false);
    t.end();
    expect(awake(t)).toBe(true);
    expect(awake(rest(['A...W'], { hidden: true }).start('A').end())).toBe(true);
  });
  it('audit mon.will-o-wisp.deceptive-light (9845): they do nothing against someone who walks past, and an attack that damages wakes them', () => {
    const t = field(['.....', 'A.W..', '.....'], { W: { m: WISP, asleep: true } }).start('A').move(4, 0, [2, 0]);
    expect([awake(t), lost(t, 'A')]).toEqual([false, 0]);
    const w = field(['AW'], { W: { m: WISP, asleep: true }, A: { ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } }).free().start('A').act('attack:0', 'W');
    expect([awake(w), w.u('W').hp < 11]).toEqual([true, true]);
  });
  it('audit mon.will-o-wisp.immune (9846): Poisoned and Frightened are not in the list', () => {
    const t = field(['AW'], { W: WISP });
    expect([harm(t, 'W', 6, 'poison'), cond(t, 'W', 'bleeding'), cond(t, 'W', 'sleeping'), cond(t, 'W', 'frightened')]).toEqual([0, false, false, true]);
  });
});

describe('audit: Lizardfolk Warrior', () => {
  it('audit mon.lizardfolk-warrior (9849): the whole profile', () => { expect(profile(WAR)).toEqual([16, 1, 6, 2, 3, 1]); });
  it('audit mon.lizardfolk-warrior.heavy-club (9858): the club when Engaged, blunt against AV', () => {
    const t = field(['AL'], { L: WAR }, { A: { av: 2 } }).dice([6, 4, 'Heavy Club']).start('L');
    expect(lost(t, 'A')).toBe(5);
    expect(types(t)).toMatch(/blunt/);
  });
  it('audit mon.lizardfolk-warrior.javelin (9859): thrown from exactly 6" without a step', () => {
    const t = field(['L.....A'], { L: WAR }).dice([6, 2, 'Javelin']).start('L');
    expect([at(t, 'L'), lost(t, 'A')]).toEqual([[0, 0], 4]);
  });
  it('audit mon.lizardfolk-warrior.pack-tactics (9864): an ally of another Group counts, a second enemy does not', () => {
    const t = field(['LAM'], { L: WAR, M: { m: BOG, group: 2 } }).dice([6, 2, 'Heavy Club'], [6, 5, 'Heavy Club']).start('L');
    expect(lost(t, 'A')).toBe(8);
    expect(base(field(['LAB'], { L: WAR }).free().start('L'))).toEqual([1]);
  });
  it('audit mon.lizardfolk-warrior.resistant (9865): 7 poison damage becomes 3', () => {
    const t = field(['AL'], { L: WAR });
    expect([harm(t, 'L', 7, 'poison'), harm(t, 'L', 7, 'acid')]).toEqual([3, 7]);
  });
});

describe('audit: Lizardfolk Hunter', () => {
  it('audit mon.lizardfolk-hunter (9867): the whole profile', () => { expect(profile(HUNT)).toEqual([11, 0, 6, 2, 3, 1]); });
  it('audit mon.lizardfolk-hunter.lurk (9876): in Cover with an enemy at 2" they do not Hide', () => {
    const t = field(['A.c..H'], { H: HUNT });
    t.set((s) => { s.units[t.id('H')].sq = t.sq(2, 0); }).free().start('H');
    expect(t.evs('cond').some((e) => e.c === 'hidden')).toBe(false);
  });
  it('audit mon.lizardfolk-hunter.barbed-harpoon (9879): from exactly 10", the Pull is 2" toward them, and an adjacent target cannot come closer', () => {
    const t = field(['A.........H'], { H: HUNT }).dice([10, 2, 'Harpoon'], [20, 1, 'Harpoon']).start('H');
    expect([at(t, 'H'), at(t, 'A'), lost(t, 'A')]).toEqual([[10, 0], [2, 0], 6]);
    const near = field(['..AH'], { H: HUNT }).free().start('H');
    expect(at(near, 'A')).toEqual([2, 0]);
  });
  it('audit mon.lizardfolk-hunter.ambush (9884): one attack with one AV, and the next one, no longer Hidden, without it', () => {
    const t = field(['A.......H'], { H: { m: HUNT, hidden: true } }, { A: { av: 3 } }).dice([10, 3, 'Harpoon'], [10, 2, 'Harpoon'], [6, 5, 'Harpoon'], [20, 19, 'Harpoon']).start('H');
    expect([lost(t, 'A'), has(t, 'H', 'hidden')]).toEqual([7 + 5 - 3, false]);
    t.end().dice([10, 3, 'Harpoon'], [20, 19, 'Harpoon']).start('H');
    expect(lost(t, 'A')).toBe(9 + 4);
  });
  it('audit mon.lizardfolk-hunter.keen-senses (9885): takes Hidden away at 9", and not behind a wall', () => {
    expect(cond(field(['A........H'], { H: HUNT }), 'A', 'hidden')).toBe(false);
    expect(cond(field(['A...#....H', '....#.....', '....#.....'], { H: HUNT }), 'A', 'hidden')).toBe(true);
  });
});

describe('audit: Resting, with Keen Senses', () => {
  it('audit mon.lizardfolk-hunter.keen-senses (9885): a Hidden enemy who comes within 6" wakes a Resting group with a Hunter, and none with a Warrior', () => {
    const wakes = (m: string): boolean => { const t = field(['A....c....W'], { W: { m, asleep: true } }, { A: { hidden: true } }).start('A').move(5, 0).end(); return t.s.groups[0].awake; };
    expect([wakes(HUNT), wakes(WAR)]).toEqual([true, false]);
  });
});

describe('audit: Crocodile', () => {
  it('audit mon.crocodile (9887): the whole profile', () => { expect(profile(CROC)).toEqual([15, 1, 4, 2, 3, 2]); });
  it('audit mon.crocodile.bite (9896): Immobilized outlasts their own activation until the end of the round, and no damage asks no Check', () => {
    const t = field(['CCA', 'CC.'], { C: CROC }).dice([10, 4, 'Bite'], [20, 2, 'Bite']).start('C').end().start('A').end();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    const no = field(['CCA', 'CC.'], { C: CROC }, { A: { av: 20 } }).dice([10, 4, 'Bite']).start('C');
    expect([has(no, 'A', 'immobilized'), no.left]).toEqual([false, 0]);
  });
  it('audit mon.crocodile.swim (9900) and mon.crocodile.amphibious (9901): 7" through Deep Water, where 4" on land do not reach', () => {
    const t = field(['..=========A', '..=========.', 'CC..........', 'CC..........'], { C: CROC }).set((s) => { s.units[t0(s)].sq = 2; }).dice([10, 4, 'Bite'], [20, 19, 'Bite']).start('C');
    expect([attacks(t), base(t), lost(t, 'A')]).toEqual([['Bite>A'], [1], 5]);
    expect(attacks(field(['CC.......A', 'CC........'], { C: CROC }).dice().start('C'))).toEqual([]);
  });
  it('audit mon.crocodile.death-roll (9902): against somebody Immobilized by anything, and only the Bite of a Crocodile', () => {
    const t = field(['CCA', 'CC.'], { C: CROC }, { A: { cond: { immobilized: true } } }).dice([10, 1, 'Bite'], [10, 6, 'Bite'], [20, 19, 'Bite']).start('C');
    expect(lost(t, 'A')).toBe(7);
    expect(base(field(['AL'], { L: WAR }, { A: { cond: { immobilized: true } } }).free().start('L'))).toEqual([1]);
    // Another condition is no reason.
    expect(base(field(['CCA', 'CC.'], { C: CROC }, { A: { cond: { slowed: true } } }).free().start('C'))).toEqual([1]);
  });
  it('audit mon.crocodile.tremorsense (9903): nobody at 10" is found', () => {
    const t = field(['CC.........A', 'CC..........'], { C: CROC }, { A: { hidden: true } }).free().start('C');
    expect(at(t, 'C')).toEqual([0, 0]);
  });
});

// The second audit, of the corrected entry. 1860: 2 HP at the end of their activation. 1852: a condition that an enemy gave, once ended, is not given again until the end of their next activation.
describe('audit: Blood Drain, closed', () => {
  const bitten = (rows = ['AS'], a: Partial<Who> = {}, s: Partial<Who> = {}): Table => field(rows, { S: { m: STIRGE, ...s } }, { A: a }).dice([4, 2, 'Blood Drain']).start('S').end();
  it('closer mon.stirge.blood-drain (9821): the end of rounds does not end it, nor does the death of the Stirge; the first loss does', () => {
    const t = bitten().round().round();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([2, true]);
    harm(t, 'S', 20, 'fire');
    expect(t.u('S').at).not.toBe('in');
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([4, false]);
    t.start('A').end();
    expect(lost(t, 'A')).toBe(4);
  });
  it('closer mon.stirge.blood-drain (9821): HP lost to anything else does not end it; a loss that Temporary HP absorb is an HP loss as well (1584)', () => {
    const t = bitten();
    harm(t, 'A', 7, 'fire');
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([9, true]);
    t.set((s) => { s.units[t.id('A')].thp = 5; }).start('A').end();
    expect([lost(t, 'A'), t.u('A').thp, has(t, 'A', 'bleeding')]).toEqual([9, 3, false]);
  });
  it('closer mon.stirge.blood-drain (9821): 1 HP comes back for 3 damage, and whoever cannot be Bleeding costs the Stirge nothing', () => {
    const t = field(['AS'], { S: { m: STIRGE, hp: 1 } }, { A: { rules: ['sa.undead'] } }).dice([4, 3, 'Blood Drain']).start('S').end();
    expect([t.u('S').hp, has(t, 'A', 'bleeding')]).toEqual([2, false]);
  });
  it('closer mon.stirge.blood-drain (9821): a lasting copy, once it is healed, leaves nothing behind: the next Bleeding of a Stirge ends after one loss, and a lasting one after that stays', () => {
    const t = bitten();
    cond(t, 'A', 'bleeding');
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([4, true]);
    t.run((g) => { endCond(g, g.s.units[t.id('A')], 'bleeding'); });
    t.start('A').end();
    expect(lost(t, 'A')).toBe(4);
    t.dice([4, 2, 'Blood Drain']).start('S').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([6, true]);
    t.start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([8, false]);
    cond(t, 'A', 'bleeding');
    t.start('A').end().start('A').end();
    expect([lost(t, 'A'), has(t, 'A', 'bleeding')]).toEqual([12, true]);
  });
  it('closer mon.stirge.blood-drain (9821): two of them bitten, each loses once, and the loss of one does not end the Bleeding of the other', () => {
    const t = field(['ASB'], { S: STIRGE }).dice([4, 2, 'Blood Drain']);
    t.set((s) => { s.units[t.id('A')].hp = 50; }).start('S').end();
    t.set((s) => { s.units[t.id('B')].hp = 40; }).dice([4, 2, 'Blood Drain']).start('S').end();
    expect([has(t, 'A', 'bleeding'), has(t, 'B', 'bleeding')]).toEqual([true, true]);
    t.start('A').end();
    expect([t.u('A').hp, has(t, 'A', 'bleeding'), t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([46, false, 38, true]);
    t.start('B').end();
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([36, false]);
  });
  it('closer mon.stirge.blood-drain (9821): the loss that takes a Hero to 0 HP is the one loss, and they return without it', () => {
    // 4 HP, less 2 and 2. Injury 16: "Returns to 1 HP and immediately Stands" (1840).
    const t = bitten(['AS'], { hp: 4 }).dice([20, 16, 'Injuries']).start('A').end();
    expect([t.u('A').hp, has(t, 'A', 'bleeding')]).toEqual([1, false]);
    t.start('A').end();
    expect(t.u('A').hp).toBe(1);
  });
});
