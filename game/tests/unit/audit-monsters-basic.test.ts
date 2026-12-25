// The audit of the batch monsters-basic: whole activations by the printed AI on small boards, each step worked out by hand from the manuscript.
// Distances: a square is 1", and a diagonal step counts 1.5".
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { maxHp } from '../../src/engine/query.ts';
import type { AiNote, CondName } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-basic'); });

const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? { plain: [0, 0, 0, 0], hp: 40, ...h[ch] } : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table, reflex = false): string[] => t.last.filter((e) => e.t === 'attack' && !!e.reflex === reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** The sizes of the dice of each damage roll, without those that exploded. */
const sizes = (t: Table): number[][] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { d: number; k: string }[]).filter((d) => d.k !== 'boom' && d.k !== 'explode').map((d) => d.d).sort((a, b) => a - b));
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { s.units[t.id(who)].sq = t.sq(x, y); });
const give = (t: Table, who: string, c: CondName): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c); });

const WOLF = 'mon.learn.dire-wolf', GOBLIN = 'mon.basic.goblin', SKEL = 'mon.basic.skeleton-warrior', BANDIT = 'mon.basic.bandit', OGRE = 'mon.basic.ogre';
const SATYR = 'mon.satyr-reveler', BEAR = 'mon.gorebeak-bear', GARG = 'mon.gargoyle', WYRM = 'mon.ice-wyrm', VOID = 'mon.the-ancient-void-dragon';

describe('stat lines', () => {
  it('audit: every stat line as printed', () => {
    const line = (m: string, o: Partial<TableOpts> = {}): (number | undefined)[] => { const u = field(['A.........M'], { M: m }, {}, o).u('M'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(line(WOLF)).toEqual([15, 1, 8, 2, 0, 1]);         // 16221
    expect(line(GOBLIN)).toEqual([6, 0, 6, 1, 1, 0]);        // 17585
    expect(line(SKEL)).toEqual([6, 0, 5, 1, 1, 1]);          // 17599
    expect(line(BANDIT)).toEqual([16, 1, 6, 2, 3, 1]);       // 17611
    expect(line(OGRE)).toEqual([46, 3, 4, 6, 31, 2]);        // 17624
    expect(line(SATYR)).toEqual([15, 1, 7, 2, 4, 1]);        // 7901
    expect(line(BEAR)).toEqual([38, 2, 7, 5, 20, 2]);        // 8095
    expect(line(GARG)).toEqual([29, 2, 5, 5, 16, 1]);        // 8381
    expect(line(VOID, { size: 3 })).toEqual([252, 6, 9, 10, 200, 3]); // 10187
    // 13691: 5 x 3 x 9 / 2 = 67, 3 + 2, 7, and 4 x 18; then the smallest and the largest Level.
    expect(line(WYRM, { apl: 4, size: 3 })).toEqual([67, 5, 6, 7, 72, 2]);
    expect(line(WYRM, { apl: 1, size: 1 })).toEqual([15, 3, 6, 6, 24, 2]);
    expect(line(WYRM, { apl: 8, size: 4 })).toEqual([130, 7, 6, 10, 136, 2]);
  });
});

describe('universal abilities', () => {
  it('audit sa.charge (7729): exactly 4" counts and 3" does not, and the 1d6 is of the primary type', () => {
    // Beak 1d10, the step 1d8, Charge 1d6, and Pounce a second d10.
    const four = field(['A....GG', '.....GG'], { G: BEAR }).start('G'), three = field(['A...GG', '....GG'], { G: BEAR }).start('G');
    expect(sizes(four)).toEqual([[6, 8, 10, 10]]);
    expect(sizes(three)).toEqual([[8, 10]]);
    expect((four.last.find((e) => e.t === 'damage')!.parts as { type: string }[]).every((p) => p.type === 'piercing')).toBe(true);
  });
  it('audit sa.charge and sa.pounce (7729, 7755, R-165): in a Multi-Attack after the run, only the first attack', () => {
    const t = field(['A.....GG', '......GG'], { G: BEAR }, { A: { hp: 200 } }).set((s) => { s.units[1].mon!.shaken = true; }).start('G');
    expect(notes(t)[0].by).toBe('visible');
    expect(attacks(t)).toEqual(['Goring Beak>A', 'Claws>A']);
    expect(sizes(t).map((l) => l.filter((d) => d === 6).length)).toEqual([1, 0]);
  });
  it('audit sa.pounce (7755): no Check when the attack deals no damage', () => {
    const t = field(['A.....GG', '......GG'], { G: BEAR }, { A: { av: 200 } }).dice([10, 4, 'Goring'], [10, 5, 'Goring'], [6, 2, 'Goring'], [8, 3, 'Goring']).start('G');
    expect([t.u('A').hp, checks(t), t.left]).toEqual([40, 0, 0]);
  });
  it('audit sa.fly (7740): over Impassable Terrain, and farther than on foot', () => {
    const t = field(['A...i....O', '....i.....', '....i.....'].concat(Array(9).fill('....i.....')), { O: GARG }).start('O');
    expect(notes(t)[0]).toMatchObject({ name: 'Dive', mode: 'fly', steps: 8 });
    expect(at(t, 'O')).toEqual([1, 0]);
  });
  it('audit sa.heavy (7742): forced movement only, so they still fall Prone', () => { expect(has(give(field(['A..O.', '.....'], { O: OGRE }), 'O', 'prone'), 'O', 'prone')).toBe(true); });
  it('audit sa.keen-senses (7746): whoever is Hidden loses it at 9", but not at 10", and not with another Monster', () => {
    const go = (m: string, x: number): boolean => { const t = put(field(['GG........cc...A', 'GG........cc....'], { G: m }), 'A', 11, 0); give(t, 'A', 'hidden'); expect(has(t, 'A', 'hidden')).toBe(true); t.start('A'); if (x !== 11) t.move(x, 0); return has(t, 'A', 'hidden'); };
    expect([go(BEAR, 11), go(BEAR, 10), go(WYRM, 10)]).toEqual([true, false, true]);
  });
  it('audit sa.keen-senses (7746): a Resting Group wakes for a Hidden enemy who moves to 6" out of LOS, and other Monsters do not', () => {
    const go = (m: string): [boolean, boolean] => { const t = field(['GG..#....A', 'GG..#.....', '....#.....', '....#.....', '....#.....', '....#.....', '....#.....'], { G: { m, asleep: true } }); give(t, 'A', 'hidden'); t.start('A').move(7, 0); return [t.s.groups[0].awake, has(t, 'A', 'hidden')]; };
    expect(go(BEAR)).toEqual([true, true]);
    expect(go(WYRM)).toEqual([false, true]);
  });
  it('audit sa.nimble (7750): after a Total Miss too, and whoever stands in Cover stays', () => {
    const t = field(['AG...c'], { G: GOBLIN }).dice([4, 1, 'Jagged Blade']).start('G');
    expect([t.u('A').hp, at(t, 'G')]).toEqual([40, [2, 0]]);
    const in1 = put(field(['A.G', '.cc'], { G: GOBLIN }), 'G', 1, 1).start('G');
    expect(at(in1, 'G')).toEqual([1, 1]);
  });
  it('audit sa.pack-tactics (7752): an ally of another kind and Group, diagonal to the target', () => {
    const t = field(['WA.', '..X'], { W: WOLF, X: { m: SKEL, group: 2 } }, { A: { av: 200 } }).start('W');
    expect(sizes(t)).toEqual([[8, 8]]);
  });
  it('audit sa.still-form (7764): no waking while an enemy moves past or stands 3.5" away, and damage wakes them', () => {
    const t = field(['A......O', '........'], { O: { m: GARG, asleep: true } }).start('A').move(5, 0);
    expect(t.s.groups[0].awake).toBe(false);
    t.end();
    expect(t.s.groups[0].awake).toBe(true);
    const far = field(['A...', '...O'], { O: { m: GARG, asleep: true } }).start('A').end();
    expect(far.s.groups[0].awake).toBe(false);
    far.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['fire'], tg: [far.id('O')], aff: [far.id('O')] }); g.push('harm', { u: -1, sid: src.id, tg: [far.id('O')], base: [], flat: [{ n: 9, type: 'fire' }], plain: true, noAv: true }); });
    expect(far.s.groups[0].awake).toBe(true);
  });
  it('audit sa.terror-aura (7768, 1882): 7" away is safe, and Frightened is of the Wyrm and lasts through the next activation', () => {
    expect(checks(field(['A......WW', '.......WW'], { W: WYRM }).start('A'))).toBe(0);
    const t = field(['A.....WW', '......WW'], { W: WYRM }).dice([20, 3, 'Terror Aura']).start('A');
    expect(t.u('A').cond.find((c) => c.c === 'frightened')!.by).toBe(t.id('W'));
    // It began within this activation, so the next one is the one after it (1886).
    expect(has(t.end(), 'A', 'frightened')).toBe(true);
    expect(has(t.dice([20, 18, 'Terror Aura'], [20, 17, 'Terror Aura']).start('A').end(), 'A', 'frightened')).toBe(false);
  });
});

describe('Basic Mode and learning profiles', () => {
  it('audit mon.learn.dire-wolf (16225): Takedown needs no movement, and whoever is Prone already is bitten with Advantage', () => {
    const t = field(['AW'], { W: WOLF }, { A: { cond: { prone: true } } }).dice([8, 4, 'Bite'], [8, 7, 'Bite'], [20, 2, 'Takedown']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone')]).toEqual([32, true]);
  });
  it('audit mon.basic.bandit (17616, 17620, 1958): the bow at a Prone target far away: Disadvantage, and 2 more', () => {
    const t = field(['A......B'], { B: BANDIT }, { A: { cond: { prone: true } } }).dice([6, 5, 'Shortbow'], [6, 4, 'Shortbow']).start('B');
    expect(t.u('A').hp).toBe(40 - 4 - 2 - 2);
  });
  it('audit mon.basic.skeleton-warrior (17603, 17607): Prone still works, and a Critical Hit makes them bleed', () => {
    const t = field(['AS'], { S: SKEL }).dice([6, 6, 'Burial Blade'], [6, 2, 'Burial Blade']).start('S');
    expect([t.u('A').hp, has(t, 'A', 'bleeding')]).toEqual([32, true]);
    expect(has(give(t, 'S', 'prone'), 'S', 'prone')).toBe(true);
  });
  it('audit mon.basic.ogre (17632): the nearest other combatant, not the one with the fewest HP, and nobody 2" away', () => {
    // The Ogre fills columns 1 and 2 of rows 1 and 2. B is 1" away, and C, diagonal, 1.5".
    const t = field(['CA..', 'BOO.', '.OO.'], { O: OGRE }, { A: { hp: 30 }, B: { hp: 40 }, C: { hp: 31 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect(['A', 'B', 'C'].map((x) => t.u(x).hp)).toEqual([14, 35, 31]);
    const far = field(['A...', 'OO.B', 'OO..'], { O: OGRE }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club']).start('O');
    expect([far.u('B').hp, far.left]).toEqual([40, 0]);
  });
});

describe('tags, immunities, and copies of universal abilities', () => {
  const hurt = (t: Table, who: string, type: 'poison' | 'arcane' | 'ice' | 'fire' | 'slashing', plain = true): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 5, type }], plain: true, ...(plain ? { noAv: true } : {}) }); }); return was - t.u(who).hp; };
  it('audit sa.undead (7772): Immune to the condition Poisoned, not to poison damage, and not to Weakened', () => {
    const t = field(['A...S'], { S: SKEL });
    expect([hurt(t, 'S', 'poison'), has(give(t, 'S', 'poisoned'), 'S', 'poisoned'), has(give(t, 'S', 'weakened'), 'S', 'weakened')]).toEqual([5, false, true]);
  });
  it('audit mon.satyr-reveler.resistant (7912): 5 arcane is 2, and slashing is whole', () => { const t = field(['A...R'], { R: SATYR }); expect([hurt(t, 'R', 'arcane'), hurt(t, 'R', 'slashing')]).toEqual([2, 5]); });
  it('audit sa.fey and mon.satyr-reveler.fey (7738, 7910): the tag, and no immunity with it', () => {
    const t = field(['A...R..G'], { R: SATYR, G: GOBLIN });
    expect([t.u('R').tags.includes('fey'), t.u('G').tags.includes('fey')]).toEqual([true, false]);
    for (const c of ['poisoned', 'bleeding', 'frightened', 'weakened'] as const) expect(has(give(t, 'R', c), 'R', c)).toBe(true);
  });
  it('audit sa.small and mon.basic.goblin (7761, 17590): one square, and 9" is too far for the sling, so they come to 8"', () => {
    const t = field(['A...........G'], { G: GOBLIN }).start('G');
    expect(t.u('G').sz).toBe(0);
    expect(notes(t)[0]).toMatchObject({ by: 'visible', steps: 4 });
    expect(attacks(t)).toEqual(['Short Sling>A']);
  });
  it('audit mon.gargoyle.immune, mon.gargoyle.claws, and mon.gargoyle.bite (8394, 8388, 8389): Frightened and Prone work on them, and poison and Poisoned do not', () => {
    const t = field(['AO'], { O: GARG });
    expect([hurt(t, 'O', 'poison'), hurt(t, 'O', 'fire')]).toEqual([0, 5]);
    expect((['frightened', 'prone', 'bleeding', 'sleeping'] as const).map((c) => has(give(t, 'O', c), 'O', c))).toEqual([true, true, false, false]);
    const hit = field(['AO'], { O: GARG }, { A: { av: 3 } }).dice([8, 5, 'Claws'], [8, 6, 'Bite']).start('O');
    expect(hit.u('A').hp).toBe(40 - 2 - 3);
  });
  it('audit mon.gargoyle.still-form (8393): their whole Group wakes, but by its own LOS', () => {
    const t = field(['A..O....P'], { O: { m: GARG, asleep: true }, P: { m: GARG, asleep: true } }).start('A').end();
    expect(t.s.groups[0].awake).toBe(true);
  });
  it('audit mon.ice-wyrm.immune and mon.ice-wyrm.vulnerable (13703, 13704, 7775): fire is doubled after mitigation, and physical damage meets the AV of 3', () => {
    const t = field(['A..WW', '...WW'], { W: WYRM }, {}, { apl: 1 });
    expect([hurt(t, 'W', 'ice', false), hurt(t, 'W', 'slashing', false), hurt(t, 'W', 'fire', false)]).toEqual([0, 2, 10]);
  });
  it('audit mon.ice-wyrm.terror-aura (13707): they pass with a high roll, and another Monster rolls nothing', () => {
    const t = field(['A...WW', '....WW'], { W: WYRM }).dice([20, 18, 'Terror Aura']).start('A');
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
    expect(checks(field(['X..WW....A', '...WW.....'], { W: WYRM, X: SKEL }).start('X'))).toBe(0);
  });
  it('audit sa.ice-glide and mon.ice-wyrm.ice-glide (7743, 13708): Slippery ice asks nothing of them, and walking on ice costs a Bear double', () => {
    const go = (m: string): AiNote => notes(field(Array(12).fill('..ddd.....').map((r: string, y) => (y === 0 ? 'A.ddd.WW..' : y === 1 ? '..ddd.WW..' : r)), { W: m }, {}, { feature: { d: { sem: ['ice'] } as never } }).set((s) => { const u = s.units[1]; u.mon!.shaken = true; }).start('W'))[0];
    expect(go(WYRM)).toMatchObject({ mode: 'walk', steps: 5, cost: 5 });
    expect(go(BEAR).steps!).toBeLessThan(5);
    const slick = field(Array(12).fill('..sss.....').map((r: string, y) => (y === 0 ? 'A.sss.WW..' : y === 1 ? '..sss.WW..' : r)), { W: WYRM }, {}, { feature: { s: { sem: ['ice'] } as never } }).set((s) => { s.units[1].mon!.shaken = true; }).start('W');
    expect([checks(slick), has(slick, 'W', 'prone'), notes(slick)[0].cost]).toEqual([0, false, 5]);
  });
  it('audit mon.gorebeak-bear.goring-beak, mon.gorebeak-bear.claws, mon.gorebeak-bear.charge, mon.gorebeak-bear.pounce, and mon.gorebeak-bear.keen-senses (8102 to 8109): types, a run of 4", and 9" for the senses', () => {
    const t = field(['AGG', '.GG'], { G: BEAR }).dice([10, 4, 'Goring Beak'], [8, 3, 'Claws'], [20, 15, 'Pin']).start('G');
    expect(t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type])).toEqual([[4, 'piercing'], [3, 'slashing']]);
    // 1d10 twice with the higher kept, 1d6 of Charge, 1d8 of the step, and then the STR Check of Pounce.
    const run = field(['A....GG', '.....GG'], { G: BEAR }).dice([10, 4, 'Goring'], [10, 7, 'Goring'], [6, 2, 'Goring'], [8, 3, 'Goring'], [20, 3, 'Pounce']).start('G');
    expect([run.u('A').hp, has(run, 'A', 'prone'), run.left]).toEqual([40 - 12, true, 0]);
    expect(t.u('G').rules.find((r) => r.r === 'sa.keen-senses')!.v).toMatchObject({ x: 9 });
  });
});

describe('two more of Basic Mode', () => {
  it('audit mon.basic.ogre (17632, 7788, 7685): between two equally near, the one with the fewer HP', () => {
    const t = field(['.A..', 'BOOC', '.OO.'], { O: OGRE }, { A: { hp: 30 }, B: { hp: 40 }, C: { hp: 31 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect(['A', 'B', 'C'].map((x) => t.u(x).hp)).toEqual([14, 40, 26]);
  });
  it('audit mon.basic.bandit (17620): a Stunned target suffers 2 more, and a Slowed one does not', () => {
    const by = (c: CondName): number => { const t = field(['AB'], { B: BANDIT }, { A: { hp: 40, cond: { [c]: true } } }).start('B'), d = t.last.find((e) => e.t === 'damage.roll')!; return (d.total as number) - (d.dice as { r: number; kept: boolean }[]).filter((x) => x.kept).reduce((n, x) => n + x.r, 0); };
    expect([by('stunned'), by('slowed')]).toEqual([5, 3]);
  });
});

describe('Satyr Reveler', () => {
  it('audit mon.satyr-reveler.lulling-pipes (7904): 8" yes, 8.5" no, and a Hidden enemy is passed over', () => {
    expect(notes(field(['A.......R'], { R: SATYR }).dice([6, 4, 'Lulling Pipes'], [20, 3, 'Lulling Pipes']).start('R'))[0].name).toBe('Lulling Pipes');
    expect(notes(field(['A........', '........R'], { R: SATYR }).start('R'))[0].by).toBe('visible');
    const t = put(field(['A..R....B', 'cc.......'], { R: SATYR }), 'A', 0, 1);
    give(t, 'A', 'hidden');
    expect(has(t, 'A', 'hidden')).toBe(true);
    t.dice([6, 5, 'Lulling Pipes'], [20, 3, 'Lulling Pipes']).start('R');
    expect([has(t, 'A', 'sleeping'), has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([false, true, true]);
  });
  it('audit mon.satyr-reveler.curved-knife and mon.satyr-reveler.fleet (7907, 7911): a Total Miss, and still the Shift of 2"', () => {
    const t = field(['AR....c'], { R: SATYR }).dice([6, 1, 'Curved Knife']).start('R');
    expect([t.u('A').hp, at(t, 'R')]).toEqual([40, [3, 0]]);
  });
  it('audit mon.satyr-reveler.fleet (7911): no attack and no Shift when an enemy walks away, because Monsters take no Reactions (7578)', () => {
    const t = field(['..AR....c'], { R: SATYR }).start('A').move(0, 0);
    expect([t.u('A').hp, at(t, 'R'), at(t, 'A')]).toEqual([40, [3, 0], [0, 0]]);
  });
});

describe('Gorebeak Bear', () => {
  it('audit mon.gorebeak-bear.charging-gore (8098): at a Knocked Out enemy they run and make no attack', () => {
    const t = field(['A.....GG', '......GG'], { G: BEAR }, { A: { hp: 0 } }).start('G');
    expect(notes(t).map((n) => n.name)).toEqual(['Charging Gore']);
    expect([attacks(t), at(t, 'G')]).toEqual([[], [1, 0]]);
  });
  it('audit mon.gorebeak-bear.multi-attack and mon.gorebeak-bear.pin (8101, 8107): the Claws go on to another enemy, and nobody is pinned', () => {
    const t = field(['AGG', 'BGG'], { G: BEAR }, { A: { hp: 3 } }).dice([10, 4, 'Goring Beak'], [20, 2, 'Injuries'], [8, 3, 'Claws']).start('G');
    expect([attacks(t), t.u('A').hp, t.u('B').hp, t.left]).toEqual([['Goring Beak>A', 'Claws>B'], 0, 37, 0]);
  });
  it('audit mon.gorebeak-bear.pin (8107): Immobilized until the end of the round, not only until the activation of the target ends', () => {
    const t = field(['AGG', '.GG'], { G: BEAR }).dice([10, 4, 'Goring Beak'], [8, 3, 'Claws'], [20, 2, 'Pin']).start('G').free();
    t.start('A').end();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(has(t.round(), 'A', 'immobilized')).toBe(false);
  });
});

describe('Gargoyle', () => {
  it('audit mon.gargoyle.dive (8384): both attacks at the enemy whom the Dive is for, not at a weaker one whom an ally holds', () => {
    const t = field(['....OCX', '....B..'], { O: GARG, X: SKEL }, { C: { hp: 5 } }).start('O');
    expect(notes(t).map((n) => [n.name, n.tgt])).toEqual([['Dive', t.id('B')]]);
    expect(attacks(t)).toEqual(['Claws>B', 'Bite>B']);
  });
  it('audit mon.gargoyle.dive (8384): out of an engagement with somebody whom an ally holds, to a free enemy', () => {
    const t = field(['XAO.....B'], { O: GARG, X: SKEL }).start('O');
    expect(notes(t)[0]).toMatchObject({ name: 'Dive', tgt: t.id('B') });
    expect(attacks(t)).toEqual(['Claws>B', 'Bite>B']);
    expect(notes(t)).toHaveLength(1);
  });
  it('audit mon.gargoyle.fly (8392) and mon.gargoyle.dive (8384): out of reach there is no Dive, and they fly 8" closer', () => {
    const t = field(['A..........O'], { O: GARG }).start('O');
    expect(notes(t)[0].skip[0].name).toBe('Dive');
    expect(notes(t)[0]).toMatchObject({ by: 'visible', mode: 'fly', steps: 8 });
    expect([at(t, 'O'), attacks(t)]).toEqual([[3, 0], []]);
  });
});

describe('Ice Wyrm', () => {
  const spent = (t: Table): Table => t.set((s) => { const u = s.units[t.id('W')]; u.mon!.spent['mon.ice-wyrm.frost-breath'] = true; u.used['round:recharge:mon.ice-wyrm.frost-breath'] = 1; });
  it('audit mon.ice-wyrm.frost-breath (13695): one roll of 2d6 + APL for both enemies, and allied Monsters are spared', () => {
    const t = field(['WW.X.A', 'WW...B'], { W: WYRM, X: SKEL }, { A: { hp: 39 } }, { apl: 4 }).dice([6, 3, 'Frost Breath'], [6, 4, 'Frost Breath']).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.u('X').hp, t.left]).toEqual([28, 29, 6, 0]);
    expect([has(t, 'A', 'slowed'), has(t, 'X', 'slowed')]).toEqual([true, false]);
  });
  it('audit mon.ice-wyrm.frost-breath (13695, 7644): a 5 brings it back in the next round, also while Engaged', () => {
    const t = field(['WWA', 'WW.'], { W: WYRM }, { A: { hp: 200 } }, { apl: 4 }).start('W');
    expect(notes(t)[0].name).toBe('Frost Breath');
    t.set((s) => { s.round++; for (const u of s.units) u.used = {}; }).dice([6, 5, 'Recharge'], [6, 1, 'Frost'], [6, 1, 'Frost']).start('W');
    expect([notes(t)[0].name, t.left]).toEqual(['Frost Breath', 0]);
  });
  it('audit mon.ice-wyrm.tail-sweep (13706): 2" and not 3", at APL 1 with 1 ice damage, and never the Primary Target', () => {
    const t = spent(field(['.AWW...', '..WW.B.', '.......', '.....C.'], { W: WYRM }, { A: { hp: 200 } }, { apl: 1 })).start('W');
    const d = t.last.filter((e) => e.t === 'damage' && e.u !== t.id('A'));
    expect(d.map((e) => e.u)).toEqual([t.id('B')]);
    const p = d[0].parts as { type: string; raw: number }[];
    expect(p.find((x) => x.type === 'ice')!.raw).toBe(1);
    expect(p.find((x) => x.type === 'blunt')!.raw).toBeLessThanOrEqual(8);
    expect([has(t, 'B', 'prone'), has(t, 'C', 'prone')]).toEqual([true, false]);
  });
  it('audit mon.ice-wyrm.bite, mon.ice-wyrm.claws, and mon.ice-wyrm.multi-attack (13698, 13699, 13705): APL 5 adds 2', () => {
    const t = spent(field(['AWW', '.WW'], { W: WYRM }, {}, { apl: 5 })).dice([6, 1, 'Recharge'], [12, 5, 'Bite'], [4, 2, 'Bite'], [8, 3, 'Claws'], [4, 1, 'Claws'], [8, 1, 'Claws'], [4, 1, 'Claws']).start('W');
    // 5 + 2 + 2, then 3 + 2 + 1, then a Total Miss, because every base die shows 1 (1548).
    expect([t.u('A').hp, t.left]).toEqual([40 - 9 - 6, 0]);
  });
});

describe('The Ancient Void Dragon', () => {
  const none: [number, number, string][] = [[6, 5, 'AI Step 1'], [6, 4, 'AI Step 2']];
  const breath: [number, number, string][] = [[6, 6, 'AI Step 1'], [8, 2, 'Unmaking'], [8, 3, 'Unmaking'], [8, 4, 'Unmaking'], [8, 5, 'Unmaking']];
  it('audit mon.the-ancient-void-dragon.unmaking-breath (10190): allied combatants in the cone suffer too', () => {
    const t = field(['WWWX.....', 'WWWY....A', 'WWWZ.....'], { W: VOID, X: WOLF, Y: WOLF, Z: WOLF }).dice(breath[0], [3, 1, 'Unmaking'], ...breath.slice(1)).start('W');
    expect(t.u('A').hp).toBe(26);
    const l = ['X', 'Y', 'Z'].filter((x) => t.u(x).hp === 1);
    expect(l.length).toBeGreaterThan(0);
    for (const x of l) expect(maxHp(t.s, t.u(x))).toBe(12);
  });
  it('audit mon.the-ancient-void-dragon.unmaking-breath (10190, 500): a second one does not lower the Max HP further, and nobody in reach means no step', () => {
    const t = field(['WWW.A', 'WWW..', 'WWW..'], { W: VOID }, { A: { hp: 100 } }).dice(...breath).start('W');
    t.set((s) => { s.round++; for (const u of s.units) u.used = {}; s.units[t.id('W')].mon!.bossActs = 0; }).dice(...breath).start('W');
    expect(notes(t)[0].name).toBe('Unmaking Breath');
    expect(maxHp(t.s, t.u('A'))).toBe(97);
    expect(notes(field(['WWW.........A', 'WWW..........', 'WWW..........'], { W: VOID }).dice([6, 6, 'nothing']).free().start('W'))[0].name).not.toBe('Unmaking Breath');
  });
  it('audit mon.the-ancient-void-dragon.unmaking-breath (10190, 7691): the cone covers the most enemy combatants, and the Knocked Out are such (461)', () => {
    const t = field(['.....WWW..A', 'C....WWW..B', '.....WWW...'], { W: VOID }, { A: { hp: 0 }, B: { hp: 0 } }).dice(breath[0], ...breath.slice(1)).start('W');
    expect(notes(t)[0].name).toBe('Unmaking Breath');
    expect(['A', 'B', 'C'].map((x) => maxHp(t.s, t.u(x)))).toEqual([17, 17, 40]);
  });
  it('audit mon.the-ancient-void-dragon.wingbeat (10191): everybody within 3" and nobody at 4", 3" away and Prone, and never an ally', () => {
    const l = Array.from({ length: 80 }, (_, i) => field(['WWWX..C.....', 'WWWA........', 'WWW..B......'], { W: VOID, X: WOLF }, { A: { hp: 200 }, B: { hp: 200 }, C: { hp: 200 } }, { seed: i + 1 }).start('W'))
      .filter((t) => notes(t)[0].name === 'Wingbeat');
    expect(l.length).toBeGreaterThan(5);
    for (const t of l) {
      expect(t.last.filter((e) => e.t === 'check').map((e) => t.u(e.u as number).name).sort()).toEqual(['A', 'B']);
      expect([has(t, 'C', 'prone'), has(t, 'X', 'prone'), at(t, 'C'), at(t, 'X')]).toEqual([false, false, [6, 0], [3, 0]]);
      if (has(t, 'B', 'prone')) expect(at(t, 'B')[0]).toBe(8);
    }
    expect(l.some((t) => has(t, 'A', 'prone') && has(t, 'B', 'prone'))).toBe(true);
  });
  it('audit mon.the-ancient-void-dragon.multi-attack (10194): when the first falls, the Claws go to the next who stands', () => {
    const t = field(['WWWA', 'WWWB', 'WWW.'], { W: VOID }, { A: { hp: 5 } }).dice(...none, [8, 3, 'Void Bite'], [8, 4, 'Void Bite'], [6, 2, 'Void Bite'], [20, 2, 'Injuries'], [8, 2, 'Claws'], [8, 3, 'Claws']).start('W');
    expect([attacks(t), t.u('B').hp]).toEqual([['Void Bite>A', 'Claws>B', 'Claws>B'], 40 - 5 - 6]);
  });
  it('audit mon.the-ancient-void-dragon.multi-attack (10194, 7749): the Claws are skipped when the nearest who stands is 2" away, although somebody Knocked Out is in reach', () => {
    const t = field(['WWWA.', 'WWW.B', 'WWW..'], { W: VOID }, { A: { hp: 0 } }).start('W', { later: 1 });
    expect(t.last.filter((e) => e.t === 'attack' && (e.tg as number[]).includes(t.id('A')))).toEqual([]);
    expect(attacks(t)[0]).toBe('Void Bite>B');
    const falls = field(['WWWA.', 'WWW.B', 'WWW..'], { W: VOID }, { A: { hp: 5 } }).dice(...none, [8, 3, 'Void Bite'], [8, 4, 'Void Bite'], [6, 2, 'Void Bite'], [20, 2, 'Injuries']).start('W');
    expect([attacks(falls), falls.left]).toEqual([['Void Bite>A'], 0]);
  });
  it('audit mon.the-ancient-void-dragon.multi-attack (10194, 7705): they leave the Knocked Out for somebody who stands farther away', () => {
    const t = field(['WWWA........', 'WWW........B', 'WWW.........'], { W: VOID }, { A: { hp: 0 } });
    for (let i = 1; i < 6; i++) { const u = field(['WWWA........', 'WWW........B', 'WWW.........'], { W: VOID }, { A: { hp: 0 } }, { seed: i }).start('W'); if (notes(u).at(-1)!.by !== 'step') expect(attacks(u)[0]).toBe('Void Bite>B'); }
    expect(t.u('A').hp).toBe(0);
  });
  it('audit mon.the-ancient-void-dragon.void-bite and mon.the-ancient-void-dragon.claws (10195, 10196): types, and Reach of 2" for the Bite alone', () => {
    const t = field(['WWWA', 'WWW.', 'WWW.'], { W: VOID }).dice(...none, [8, 3, 'Void Bite'], [8, 4, 'Void Bite'], [6, 2, 'Void Bite'], [8, 2, 'Claws'], [8, 3, 'Claws']).start('W');
    const p = t.last.filter((e) => e.t === 'damage').map((e) => (e.parts as { type: string; raw: number }[]).map((x) => `${x.raw} ${x.type}`));
    expect(p).toEqual([['11 piercing', '2 necrotic'], ['5 slashing'], ['6 slashing']]);
  });
  it('audit mon.the-ancient-void-dragon.fly (10199): 14" through the air, and the attack', () => {
    const t = field(['WWW...........A.', 'WWW.............', 'WWW.............'], { W: VOID }).start('W', {});
    expect(notes(t)[0]).toMatchObject({ by: 'visible', mode: 'fly' });
    expect(attacks(t)[0]).toBe('Void Bite>A');
  });
  it('audit mon.the-ancient-void-dragon.resistant and mon.the-ancient-void-dragon.immune (10200, 10201): weapon damage alone, and what every Boss is Immune to', () => {
    const t = field(['WWW.A', 'WWW..', 'WWW..'], { W: VOID }), was = t.u('W').hp;
    t.run((g) => { const src = openSrc(g, { k: 'power', by: t.id('A'), ent: 'test', name: 'Test', types: ['slashing'], tg: [t.id('W')], aff: [t.id('W')] }); g.push('harm', { u: t.id('A'), sid: src.id, tg: [t.id('W')], base: [], flat: [{ n: 9, type: 'slashing' }], plain: true, noAv: true }); });
    expect(was - t.u('W').hp).toBe(9);
    for (const c of ['frightened', 'silenced'] as const) expect(has(give(t, 'W', c), 'W', c)).toBe(false);
  });
  const hex = (t: Table, by: string, ...l: CondName[]): Table => t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id(by), ent: 'test', name: 'Hex', harmful: true, tg: [t.id('W')], aff: [t.id('W')] }); for (const c of l) addCond(g, g.s.units[t.id('W')], c, { by: t.id(by), src }); });
  it('audit mon.the-ancient-void-dragon.unyielding-will (10203, R-179): an ally and an effect that could do nothing do not spend it, and it returns each round', () => {
    const t = field(['WWW.A', 'WWW.X', 'WWW..'], { W: VOID, X: WOLF });
    hex(t, 'X', 'weakened');
    expect(has(t, 'W', 'weakened')).toBe(true);
    hex(t, 'A', 'frightened'); hex(t, 'A', 'slowed');
    expect(has(t, 'W', 'slowed')).toBe(false);
    hex(t, 'A', 'slowed');
    expect(has(t, 'W', 'slowed')).toBe(true);
    hex(t.round(), 'A', 'bleeding');
    expect(has(t, 'W', 'bleeding')).toBe(false);
  });
  it('audit mon.the-ancient-void-dragon.unyielding-will (10203): the Bleeding of the first Critical Hit of a round is ignored, and that of the second is not', () => {
    const t = field(['WWW.', 'WWWA', 'WWW.'], { W: VOID }, { A: { hp: 40, ap: 3, plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } }).dice([20, 15, 'Star-Devouring']).start('A').free();
    t.dice([10, 10, 'Longsword'], [10, 7, 'Longsword']).act('attack:0', 'W');
    expect([has(t, 'W', 'bleeding'), t.left]).toEqual([false, 0]);
    // The second weapon attack of the activation has Disadvantage: two dice, and both show 10.
    t.dice([10, 10, 'Longsword'], [10, 10, 'Longsword'], [10, 7, 'Longsword']).act('attack:0', 'W');
    expect([has(t, 'W', 'bleeding'), t.left]).toEqual([true, 0]);
  });
  it('audit mon.the-ancient-void-dragon.star-devouring-presence (10202, 1884): Frightened of the Dragon, also at exactly 12" and without LOS', () => {
    const t = field(['WWW.....#.....A', 'WWW.....#......', 'WWW.....#......', '........#......', '........#......', '........#......'], { W: VOID }).dice([20, 3, 'Star-Devouring']).start('A');
    expect(t.u('A').cond.find((c) => c.c === 'frightened')!.by).toBe(t.id('W'));
  });
});

describe('The Ancient Void Dragon, the second sweep', () => {
  const none: [number, number, string][] = [[6, 5, 'AI Step 1'], [6, 4, 'AI Step 2']], breath: [number, number, string][] = [[6, 6, 'AI Step 1'], [8, 2, 'Unmaking'], [8, 3, 'Unmaking'], [8, 4, 'Unmaking'], [8, 5, 'Unmaking']];
  it('audit mon.the-ancient-void-dragon.multi-attack (10194): with nobody above 0 HP in sight all three go to the nearest Knocked Out enemy', () => {
    const t = field(['WWWA....', 'WWW....B', 'WWW.....'], { W: VOID }, { A: { hp: 0 }, B: { hp: 0 } }).dice(...none).free().start('W');
    const l = attacks(t);
    expect(l[0]).toBe('Void Bite>A');
    expect(l.slice(1).every((x) => x.startsWith('Claws>'))).toBe(true);
  });
  it('audit mon.the-ancient-void-dragon.unmaking-breath (10190): it ends the activation, a Knocked Out and a standing enemy count alike, and the lost Max HP stay lost', () => {
    const t = field(['WWW..A', 'WWW..B', 'WWW...'], { W: VOID }, { A: { hp: 0 }, B: { hp: 40 } }).dice(...breath).start('W');
    expect([notes(t)[0].name, attacks(t), t.left]).toEqual(['Unmaking Breath', [], 0]);
    expect([t.u('B').hp, maxHp(t.s, t.u('A')), maxHp(t.s, t.u('B'))]).toEqual([26, 17, 37]);
    t.round().round();
    expect(maxHp(t.s, t.u('B'))).toBe(37);
  });
  it('audit mon.the-ancient-void-dragon (10183, 10185): 84 HP for each step of Boss Scale, AV 6, Speed 9" and 14" in the air, Level 10, 200c, and Huge', () => {
    const one = (size: number): number => table({ rows: ['WWW...A', 'WWW....', 'WWW....'], who: { W: { m: VOID }, A: { plain: [0, 0, 0, 0] } }, size, mode: 'pve' }).u('W').hpMax;
    expect([1, 2, 3, 4].map((n) => one(n) - one(1) * n)).toEqual([0, 0, 0, 0]);
    const t = field(['WWW...A', 'WWW....', 'WWW....'], { W: VOID }), u = t.u('W');
    expect([one(1), u.av, u.spd, u.lvl, u.mon!.cv, u.sz]).toEqual([84, 6, 18, 10, 200, 3]);
  });
});
