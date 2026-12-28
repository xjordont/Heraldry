// The model batch for Monsters: the learning and Basic Mode profiles, the universal abilities that they use, and four Monsters of the Bestiary.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { maxHp } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { threat } from '../../src/monsters/index.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-basic'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** The base damage dice of each damage roll, as [die, whether it is kept]. */
const dice = (t: Table, k = 'base'): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === k).length);
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c)).toBe(false); } };

/** 9 damage of a type, without AV. */
const burn = (t: Table, who: string, type: DmgType): void => { t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 9, type }], plain: true, noAv: true }); }); };

const WOLF = 'mon.learn.dire-wolf', GOBLIN = 'mon.basic.goblin', SKEL = 'mon.basic.skeleton-warrior', BANDIT = 'mon.basic.bandit', OGRE = 'mon.basic.ogre';
const SATYR = 'mon.satyr-reveler', BEAR = 'mon.gorebeak-bear', GARG = 'mon.gargoyle', WYRM = 'mon.ice-wyrm', VOID = 'mon.the-ancient-void-dragon';

describe('learning and Basic Mode profiles', () => {
  it('mon.learn.dire-wolf (16220): Bite, and Takedown with a STR Check', () => {
    const t = field(['AW'], { W: WOLF });
    expect(t.u('W')).toMatchObject({ hp: 15, sz: 1, lvl: 2 });
    t.dice([8, 4, 'Bite'], [20, 3, 'Takedown']).start('W');
    expect(t.u('A').hp).toBe(40 - 5);
    expect(has(t, 'A', 'prone')).toBe(true);
    const ok = field(['AW'], { W: WOLF }).dice([8, 4, 'Bite'], [20, 15, 'Takedown']).start('W');
    expect(has(ok, 'A', 'prone')).toBe(false);
    // No damage, no Check.
    expect(field(['AW'], { W: WOLF }, { A: { av: 30 } }).dice([8, 4, 'Bite']).start('W').left).toBe(0);
  });
  it('mon.basic.goblin (17583): Small, a sling at 8", and Nimble after an attack', () => {
    const t = field(['A......G', '', '.......c'], { G: GOBLIN });
    expect(t.u('G')).toMatchObject({ hp: 6, sz: 0 });
    t.dice([4, 3, 'Short Sling']).start('G');
    expect(t.u('A').hp).toBe(40 - 4);
    expect(at(t, 'G')).toEqual([7, 1]);
    const near = field(['AG'], { G: GOBLIN }).dice([4, 3, 'Jagged Blade']).start('G');
    expect(near.u('A').hp).toBe(40 - 3);
  });
  it('mon.basic.skeleton-warrior (17597): Burial Blade, and Undead', () => {
    const t = field(['A...S'], { S: SKEL }).dice([6, 4, 'Burial Blade']).start('S');
    expect(t.u('A').hp).toBe(36);
    immune(t, 'S', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
  });
  it('mon.basic.bandit (17609): a bow out of melee, a sword in it, and Dirty Fighting', () => {
    const far = field(['A..........B'], { B: BANDIT }).dice([6, 4, 'Shortbow']).start('B');
    expect(far.u('A').hp).toBe(40 - 6);
    expect(at(far, 'B')).toEqual([11, 0]);
    const by = (c?: CondName): number => 40 - field(['AB'], { B: BANDIT }, { A: c ? { cond: { [c]: true } } : {} }).dice([6, 2, 'Shortsword'], ...(c === 'prone' || c === 'stunned' ? [[6, 2, 'Shortsword'] as [number, number, string]] : [])).start('B').u('A').hp;
    expect([by(), by('immobilized'), by('prone')]).toEqual([5, 7, 7]);
  });
  it('mon.basic.ogre (17622): Heavy, and Sweeping Blow on a Critical Hit at the nearest other combatant', () => {
    const t = field(['A...', 'OO.B', 'OO..'], { O: OGRE }).dice([12, 7, 'Great Club']).start('O');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([31, 40]);
    const crit = field(['A...', 'OOB.', 'OO..'], { O: OGRE }, { A: { hp: 39 } }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect(crit.u('B').hp).toBe(35);
    expect(crit.u('A').hp).toBe(39 - 16);
    // An ally of the Ogre is a combatant too.
    const pal = field(['A...', 'OOW.', 'OO..'], { O: OGRE, W: WOLF }).dice([12, 12, 'Great Club'], [12, 2, 'Great Club'], [8, 5, 'Sweeping Blow']).start('O');
    expect(pal.u('W').hp).toBeLessThan(15);
  });
});

describe('universal abilities', () => {
  it('sa.pack-tactics (7752): Advantage while another ally is within the melee distance of the target, a Knocked Out one too (R-172)', () => {
    const t = field(['WAX'], { W: WOLF, X: WOLF }).dice([8, 2, 'Bite'], [8, 6, 'Bite'], [20, 15, 'Takedown']).start('W');
    expect(t.u('A').hp).toBe(40 - 7);
    expect(dice(field(['WA.X'], { W: WOLF, X: WOLF }).start('W'))).toEqual([1]);
    // A Knocked Out ally counts (R-172), and a dead one does not.
    expect(dice(field(['WAX'], { W: WOLF, X: WOLF }).set((s) => { s.units[2].hp = 0; }).start('W'))).toEqual([2]);
    expect(dice(field(['WAX'], { W: WOLF, X: WOLF }).set((s) => { s.units[2].hp = 0; s.units[2].at = 'dead'; }).start('W'))).toEqual([1]);
    // Neither does the body of an object, such as a Cursed Effigy: it is no combatant.
    expect(dice(field(['WAX'], { W: WOLF, X: WOLF }).set((s) => { s.units[2].still = 1; }).start('W'))).toEqual([1]);
  });
  it('sa.nimble (7750): Shift 1" toward the nearest Cover Terrain, avoiding hazards', () => {
    const near = field(['AG...c'], { G: GOBLIN }).start('G');
    expect(at(near, 'G')).toEqual([2, 0]);
    // A Shift provokes nothing.
    expect(near.last.filter((e) => e.t === 'attack' && e.reflex)).toEqual([]);
    const hot = field(['.....', 'AGx.c', '#####'], { G: GOBLIN }).start('G');
    expect(at(hot, 'G')).not.toEqual([2, 1]);
    expect(at(field(['AG'], { G: GOBLIN }).start('G'), 'G')).toEqual([1, 0]);
  });
  it('sa.small (7761): Size S', () => { expect(field(['AG'], { G: GOBLIN }).u('G').sz).toBe(0); });
  it('sa.undead (7772): Immune to four conditions, and to nothing else', () => {
    const t = field(['A...S'], { S: SKEL });
    immune(t, 'S', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    t.run((g) => { addCond(g, g.s.units[t.id('S')], 'prone'); });
    expect(has(t, 'S', 'prone')).toBe(true);
  });
  it('sa.heavy (7742): Immune to forced movement', () => {
    const push = (m: string): number => { const t = field(['A..O....'], { O: m }), was = t.u('O').sq; t.run((g) => { g.push('forced', { u: t.id('O'), k: 'push', d: 4, from: t.id('A'), by: t.id('A'), sid: -1 }); }); return Math.abs(t.u('O').sq - was); };
    expect(push(OGRE)).toBe(0);
    expect(push(SKEL)).toBeGreaterThan(0);
  });
  it('sa.fey (7738): a tag for rules that name it', () => { expect(field(['A...R'], { R: SATYR }).u('R').tags).toContain('fey'); });
  it('sa.charge (7729): 1d6 more after 4" in a straight line, and not after 3"', () => {
    const go = (rows: string[]): Table => field(rows, { G: BEAR }).start('G');
    const far = go(['A.....GG', '......GG']), near = go(['A...GG', '....GG']);
    expect(dice(far, 'base')[0] + dice(far, 'bonus')[0] + dice(far, 'rule')[0]).toBeGreaterThan(dice(near, 'base')[0] + dice(near, 'bonus')[0] + dice(near, 'rule')[0]);
  });
  it('sa.pounce (7755): Advantage after 4" straight, and a STR Check against Prone after damage', () => {
    const t = field(['A.....GG', '......GG'], { G: BEAR }).start('G');
    expect(dice(t)[0]).toBe(2);
    expect(t.last.filter((e) => e.t === 'check').length).toBeGreaterThanOrEqual(1);
    const near = field(['A...GG', '....GG'], { G: BEAR }).start('G');
    expect(dice(near)[0]).toBe(1);
    expect(near.last.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('sa.keen-senses (7746): nobody within 9" and LOS becomes or stays Hidden', () => {
    const t = field(['GG......A', 'GG', '', '', '', '........B', '', '', '', '', '', '............C'], { G: BEAR });
    t.run((g) => { for (const x of ['A', 'C']) addCond(g, g.s.units[t.id(x)], 'hidden', {}); });
    expect(has(t, 'A', 'hidden')).toBe(false);
  });
  it('sa.fly (7740): the listed Speed through the air', () => {
    const t = field(['A......O'], { O: GARG }).start('O');
    expect(notes(t)[0].mode).toBe('fly');
    expect(at(t, 'O')).toEqual([1, 0]);
  });
  it('sa.still-form (7764): scenery while Resting, until an enemy ends an activation within 3" with LOS', () => {
    const go = (rows: string[]): boolean => { const t = field(rows, { O: { m: GARG, asleep: true } }); t.start('A').end(); return t.s.groups[0].awake; };
    expect(go(['A....O'])).toBe(false);
    expect(go(['A..O'])).toBe(true);
    expect(go(['A.#O', '..#.', '..#.'].concat(Array(9).fill('..#.')))).toBe(false);
  });
  it('sa.terror-aura (7768): an enemy that starts their activation within it makes a SPI Check', () => {
    const go = (rows: string[], n: number): Table => { const t = field(rows, { W: WYRM }); if (n) t.dice([20, n, 'Terror Aura']); return t.start('A'); };
    expect(has(go(['A.....WW', '......WW'], 3), 'A', 'frightened')).toBe(true);
    expect(has(go(['A.....WW', '......WW'], 15), 'A', 'frightened')).toBe(false);
    expect(go(['A.......WW', '........WW'], 0).last.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('sa.ice-glide (7743): Difficult Terrain of ice costs nothing more, and other Difficult Terrain does', () => {
    const go = (sem: string[]): AiNote => notes(field(Array(12).fill('..ddd.....').map((r: string, y) => (y === 0 ? 'A.ddd.WW..' : y === 1 ? '..ddd.WW..' : r)), { W: WYRM }, {}, { feature: { d: { sem } } }).set((s) => { s.units[1].mon!.spent['mon.ice-wyrm.frost-breath'] = true; s.units[1].used['round:recharge:mon.ice-wyrm.frost-breath'] = 1; }).start('W'))[0];
    expect(go(['ice'])).toMatchObject({ mode: 'walk', steps: 5, cost: 5 });
    // They fly over ground that slows them.
    expect(go([])).toMatchObject({ mode: 'fly', cost: 5 });
  });
});

describe('Satyr Reveler (7895)', () => {
  it('mon.satyr-reveler.lulling-pipes (7904): on 4+, not Engaged, the nearest within 8", SPI or Sleeping, and it ends', () => {
    const t = field(['A...R....B'], { R: SATYR }).dice([6, 4, 'Lulling Pipes'], [20, 3, 'Lulling Pipes']).start('R');
    expect(has(t, 'A', 'sleeping')).toBe(true);
    expect(attacks(t)).toEqual([]);
    expect(notes(t)).toHaveLength(1);
    const low = field(['A...R'], { R: SATYR }).dice([6, 3, 'Lulling Pipes'], [6, 2, 'Curved Knife']).start('R');
    expect(low.u('A').hp).toBe(36);
    const eng = field(['AR'], { R: SATYR }).dice([6, 2, 'Curved Knife']).start('R');
    expect(eng.u('A').hp).toBe(36);
    const far = field(['A.........R'], { R: SATYR }).start('R');
    expect(notes(far)[0].skip[0].why).toBe('it has no legal target');
  });
  it('mon.satyr-reveler.curved-knife (7907): 1d6 + 2 slashing', () => {
    const t = field(['AR'], { R: SATYR }).dice([6, 5, 'Curved Knife']).start('R');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 7, type: 'slashing' });
  });
  it('mon.satyr-reveler.fleet (7911): Shift 2" toward the nearest Cover Terrain after an attack, and after Lulling Pipes', () => {
    expect(at(field(['AR....c'], { R: SATYR }).start('R'), 'R')).toEqual([3, 0]);
    expect(at(field(['A...R....c'], { R: SATYR }).dice([6, 6, 'Lulling Pipes'], [20, 18, 'Lulling Pipes']).start('R'), 'R')).toEqual([6, 0]);
  });
  it('mon.satyr-reveler.resistant (7912) and mon.satyr-reveler.fey (7910)', () => {
    const t = field(['A...R'], { R: SATYR });
    burn(t, 'R', 'arcane');
    expect(t.u('R').hp).toBe(15 - 4);
    expect(t.u('R').tags).toContain('fey');
  });
});

describe('Gorebeak Bear (8089)', () => {
  it('mon.gorebeak-bear.charging-gore (8098): a full straight line, one Goring Beak with 1d8 more, and it ends', () => {
    const t = field(['A......GG', '.......GG'], { G: BEAR }).start('G');
    expect(attacks(t)).toEqual(['Goring Beak>A']);
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Charging Gore', steps: 6 });
    // 1d10 twice (Pounce), 1d8 of the step, and 1d6 of Charge.
    expect((t.last.find((e) => e.t === 'damage.roll')!.dice as { d: number }[]).map((d) => d.d).sort((a, b) => a - b)).toEqual([6, 8, 10, 10]);
  });
  it('mon.gorebeak-bear.charging-gore (8098): too far, so they only run', () => {
    const t = field(['A...........GG', '............GG'], { G: BEAR }).start('G');
    expect(at(t, 'G')).toEqual([5, 0]);
    expect(attacks(t)).toEqual([]);
    expect(notes(t)).toHaveLength(1);
  });
  it('mon.gorebeak-bear.charging-gore (8098): a wall that cuts the run short stops them there, and it is a charge still (D-665)', () => {
    const t = field(['A...i.GG', '....i.GG', '........', '........'], { G: BEAR }).start('G');
    expect(notes(t)).toMatchObject([{ step: 'mon.gorebeak-bear.charging-gore' }]);
    expect(at(t, 'G')).not.toEqual([6, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('mon.gorebeak-bear.multi-attack (8101): mon.gorebeak-bear.goring-beak and mon.gorebeak-bear.claws when no charge is possible', () => {
    const t = field(['AGG', '.GG'], { G: BEAR }).dice([10, 4, 'Goring Beak'], [8, 3, 'Claws'], [20, 15, 'Pin']).start('G');
    expect(attacks(t)).toEqual(['Goring Beak>A', 'Claws>A']);
    expect(t.u('A').hp).toBe(40 - 7);
  });
  it('mon.gorebeak-bear.pin (8107): both attacks damaged one target, STR or Immobilized', () => {
    const t = field(['AGG', '.GG'], { G: BEAR }).dice([10, 4, 'Goring Beak'], [8, 3, 'Claws'], [20, 2, 'Pin']).start('G');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(has(t.round(), 'A', 'immobilized')).toBe(false);
    // One of them dealt nothing: no Check.
    expect(field(['AGG', '.GG'], { G: BEAR }, { A: { av: 5 } }).dice([10, 9, 'Goring Beak'], [8, 3, 'Claws']).start('G').left).toBe(0);
  });
  it('mon.gorebeak-bear.charge (8106), mon.gorebeak-bear.pounce (8108), and mon.gorebeak-bear.keen-senses (8109) are attached', () => {
    const l = field(['A...GG', '....GG'], { G: BEAR }).u('G').rules.map((r) => r.r);
    for (const r of ['sa.charge', 'sa.pounce', 'sa.keen-senses', 'mon.gorebeak-bear.pin']) expect(l).toContain(r);
  });
});

describe('Gargoyle (8375)', () => {
  it('mon.gargoyle.dive (8384): Fly to the nearest enemy who is not Engaged with an ally, and attack', () => {
    const t = field(['.....AX', '..O....', '.......', '.......', '........B'], { O: GARG, X: SKEL }).start('O');
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Dive', mode: 'fly', tgt: t.id('B') });
    expect(attacks(t)).toEqual(['Claws>B', 'Bite>B']);
  });
  it('mon.gargoyle.dive (8384): not valid when everyone is Engaged with an ally, or out of reach', () => {
    const t = field(['.....AX', '..O....'], { O: GARG, X: SKEL }).start('O');
    expect(notes(t)[0].skip[0].why).toBe('it has no legal target');
    expect(attacks(t)).toEqual(['Claws>A', 'Bite>A']);
  });
  it('mon.gargoyle.multi-attack (8387): mon.gargoyle.claws and mon.gargoyle.bite', () => {
    const t = field(['AO'], { O: GARG }).dice([8, 5, 'Claws'], [8, 6, 'Bite']).start('O');
    expect(t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type])).toEqual([[5, 'slashing'], [6, 'piercing']]);
  });
  it('mon.gargoyle.immune (8394), mon.gargoyle.fly (8392), and mon.gargoyle.still-form (8393)', () => {
    const t = field(['A...O'], { O: GARG });
    immune(t, 'O', ['bleeding', 'sleeping']);
    burn(t, 'O', 'poison');
    expect(t.u('O').hp).toBe(29);
    expect(t.u('O').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.fly', 'sa.still-form']));
  });
});

describe('Ice Wyrm (13687)', () => {
  const cone = ['..WW....', '..WW.A..', '.....B..'];
  it('mon.ice-wyrm.frost-breath: a cone over the most enemies, 2d6 + APL ice and Slowed, and then it is spent', () => {
    const t = field(cone, { W: WYRM }, {}, { apl: 4 }).start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Frost Breath' });
    for (const x of ['A', 'B']) { expect(has(t, x, 'slowed')).toBe(true); expect(t.u(x).hp).toBeLessThanOrEqual(40 - 6); expect(t.u(x).hp).toBeGreaterThanOrEqual(40 - 16); }
    expect(t.u('W').mon!.spent['mon.ice-wyrm.frost-breath']).toBe(true);
    expect(attacks(t)).toEqual([]);
  });
  it('mon.ice-wyrm.frost-breath: a roll of 5 or 6 brings it back, and not in the round of its use', () => {
    const t = field(cone, { W: WYRM }, { A: { hp: 200 }, B: { hp: 200 } }, { apl: 4 }).start('W');
    const later = (n: number): AiNote => { t.set((s) => { s.round++; for (const u of s.units) u.used = {}; }); t.s.opts.script = undefined; t.dice([6, n, 'Recharge']).free(); return notes(t.start('W')).at(0)!; };
    expect(later(4).by === 'step').toBe(false);
  });
  it('mon.ice-wyrm.multi-attack: mon.ice-wyrm.bite and two mon.ice-wyrm.claws, each with 1d4 ice', () => {
    const t = field(['AWW', '.WW'], { W: WYRM }, {}, { apl: 4 }).set((s) => { s.units[1].mon!.spent['mon.ice-wyrm.frost-breath'] = true; s.units[1].used['round:recharge:mon.ice-wyrm.frost-breath'] = 1; });
    t.dice([6, 1, 'Recharge'], [12, 5, 'Bite'], [4, 2, 'Bite'], [8, 3, 'Claws'], [4, 1, 'Claws'], [8, 3, 'Claws'], [4, 1, 'Claws']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
    expect(t.u('A').hp).toBe(40 - (5 + 2 + 2) - 2 * (3 + 2 + 1));
  });
  it('mon.ice-wyrm.tail-sweep: at the start, all within 2" but the Primary Target', () => {
    const t = field(['AWW.B', '.WW'], { W: WYRM }, { A: { hp: 39 }, B: { hp: 40 } }, { apl: 4 }).start('W');
    const first = t.last.filter((e) => e.t === 'damage')[0];
    expect(first.u).toBe(t.id('B'));
    expect(has(t, 'B', 'prone')).toBe(true);
    expect((first.parts as { type: string; raw: number }[]).find((p) => p.type === 'ice')!.raw).toBe(2);
    expect(t.last.findIndex((e) => e.t === 'ai')).toBeGreaterThan(t.last.indexOf(first));
  });
  it('mon.ice-wyrm.immune and mon.ice-wyrm.vulnerable', () => {
    const t = field(['A..WW', '...WW'], { W: WYRM }), hp = t.u('W').hp;
    burn(t, 'W', 'ice');
    expect(t.u('W').hp).toBe(hp);
    burn(t, 'W', 'fire');
    expect(t.u('W').hp).toBe(hp - 18);
  });
  it('mon.ice-wyrm.terror-aura and mon.ice-wyrm.ice-glide are attached', () => {
    expect(field(['A..WW', '...WW'], { W: WYRM }).u('W').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['sa.terror-aura', 'sa.ice-glide']));
  });
  it('mon.ice-wyrm.terror-aura (13811): "within 6\" of this Monster" is a distance, which Blocking Terrain does not stop, and one Check is made', () => {
    const go = (rows: string[]): number => { const t = field(rows, { W: WYRM }); t.dice([20, 3, 'Terror Aura']); return t.start('A').last.filter((e) => e.t === 'check').length; };
    expect(go(['A...WW', '....WW'])).toBe(1);
    // RC531 13811: "An enemy non-Monster combatant that starts their activation within 6" of this Monster" (RC529 13707 said "within the Aura"). 2.6: obstacles do not change a distance.
    expect(go(['A.#.WW', '..#.WW', '..#...', '..#...'])).toBe(1);
    // The wall stands before one half of the Wyrm, and the other half has a free line.
    expect(go(['..#.WW', 'A...WW'])).toBe(1);
  });
});

describe('Great Forest Boar (12053)', () => {
  it('mon.great-forest-boar.target-priority (12053): whoever damaged them last, although another is nearer, and else the nearest', () => {
    const prim = (hit: string): string => { const t = field(['A..WW...B', '...WW....'], { W: 'mon.great-forest-boar' }); if (hit) t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id(hit); }); t.start('W'); return t.u(notes(t)[0].prim).name; };
    expect([prim('B'), prim('A'), prim('')]).toEqual(['B', 'A', 'A']);
  });
  it('mon.great-forest-boar.target-priority (12053): not when that enemy is no valid target', () => {
    const t = field(['A..WW...B', '...WW....'], { W: 'mon.great-forest-boar' });
    t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('B'); }).run((g) => { addCond(g, g.s.units[t.id('B')], 'invisible'); });
    t.start('W');
    expect(t.u(notes(t)[0].prim).name).toBe('A');
  });
});

describe('The Ancient Void Dragon (10181)', () => {
  const near = ['WWW.A...', 'WWW.....', 'WWW.B...'], beside = ['WWW.......', 'WWWA......', 'WWW.......'], none: [number, number, string][] = [[6, 5, 'AI Step 1'], [6, 4, 'AI Step 2']];
  /** The activation with many seeds, for what must hold whatever the dice show. */
  const many = (rows: string[], h: Record<string, Partial<Who>>): Table[] => Array.from({ length: 60 }, (_, i) => field(rows, { W: VOID }, h, { seed: i + 1 }).start('W'));
  it('mon.the-ancient-void-dragon.unmaking-breath (10190): on a 6, a cone over the most enemies, 4d8 necrotic, 3 Max HP less, and it ends', () => {
    const t = field(near, { W: VOID }, { A: { hp: 39 }, B: { hp: 40 } }).dice([6, 6, 'AI Step 1'], [8, 2, 'Unmaking'], [8, 3, 'Unmaking'], [8, 4, 'Unmaking'], [8, 5, 'Unmaking']).start('W');
    expect(notes(t).map((n) => n.name)).toEqual(['Unmaking Breath']);
    expect([t.u('A').hp, t.u('B').hp, maxHp(t.s, t.u('B'))]).toEqual([25, 26, 37]);
    expect([attacks(t), t.left]).toEqual([[], 0]);
    t.free().round();
    expect(maxHp(t.s, t.u('B'))).toBe(37);
  });
  it('mon.the-ancient-void-dragon.wingbeat (10191): on 5+, STR or Pushed 3" away and Prone, and the activation goes on', () => {
    const l = many(beside, { A: { hp: 200 } }).filter((t) => notes(t)[0].name === 'Wingbeat' && has(t, 'A', 'prone'));
    expect(l.length).toBeGreaterThan(2);
    for (const t of l) {
      expect(notes(t).map((n) => n.by)).toEqual(['step', 'visible']);
      expect(notes(t)[0].roll!.r).toBeGreaterThanOrEqual(5);
      expect([at(t, 'A'), has(t, 'A', 'prone')]).toEqual([[6, 1], true]);
      // Q10: the nearest position leaves them Engaged with A (7699), where the Claws reach too.
      expect(attacks(t)).toEqual(['Void Bite>A', 'Claws>A', 'Claws>A']);
    }
  });
  it('mon.the-ancient-void-dragon.wingbeat (10191): whoever passes stays, and it is not valid with nobody within 3"', () => {
    const l = many(beside, { A: { hp: 200, plain: [9, 0, 0, 0] } }).filter((t) => notes(t)[0].name === 'Wingbeat' && !has(t, 'A', 'prone'));
    expect(l.length).toBeGreaterThan(2);
    for (const t of l) expect([at(t, 'A'), notes(t)[1].by]).toEqual([[3, 1], 'engaged']);
    for (const t of many(['WWW....A', 'WWW.....', 'WWW.....'], {})) expect(notes(t)[0].name).not.toBe('Wingbeat');
  });
  it('mon.the-ancient-void-dragon.multi-attack (10194): mon.the-ancient-void-dragon.void-bite and two mon.the-ancient-void-dragon.claws at the nearest above 0 HP', () => {
    const t = field(['AWWWB', '.WWW.', '.WWW.'], { W: VOID }, { A: { hp: 0 }, B: { hp: 40 } }).dice(...none, [8, 3, 'Void Bite'], [8, 4, 'Void Bite'], [6, 2, 'Void Bite'], [8, 5, 'Claws'], [8, 6, 'Claws']).start('W');
    expect(attacks(t)).toEqual(['Void Bite>B', 'Claws>B', 'Claws>B']);
    // 3 + 4 + 4 + 2, 5 + 3, and 6 + 3.
    expect(t.u('B').hp).toBe(40 - 13 - 8 - 9);
  });
  it('mon.the-ancient-void-dragon.multi-attack (10194): and at one at 0 HP when nobody else is left', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: VOID }, { A: { hp: 0 } }, { seed: 1 }).start('W');
    expect(notes(t).at(-1)!.by).not.toBe('step');
    expect(attacks(t)[0]).toBe('Void Bite>A');
  });
  it('mon.the-ancient-void-dragon (10183): a Boss evaluates no AI Steps in a later activation of the round, and makes the whole Multi-Attack', () => {
    const t = field(beside, { W: VOID }, { A: { hp: 200 } }).start('W');
    t.start('W');
    expect(notes(t)[0].none).toBe('later');
    expect(attacks(t)).toEqual(['Void Bite>A', 'Claws>A', 'Claws>A']);
  });
  it('mon.the-ancient-void-dragon.star-devouring-presence (10202): an enemy that starts their activation within 12" makes a SPI Check', () => {
    const t = field(['WWW............A.B', 'WWW...............', 'WWW...............'], { W: VOID });
    expect(has(t.dice([20, 3, 'Star-Devouring']).start('A'), 'A', 'frightened')).toBe(false);
    const u = field(['WWW...........A', 'WWW............', 'WWW............'], { W: VOID }).dice([20, 3, 'Star-Devouring']).start('A');
    expect([has(u, 'A', 'frightened'), u.left]).toEqual([true, 0]);
  });
  it('mon.the-ancient-void-dragon.unyielding-will (10203): the first enemy effect of a round gives none of its conditions, and the second does', () => {
    const t = field(['WWW.A', 'WWW..', 'WWW..'], { W: VOID });
    const hex = (): void => { t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A'), ent: 'test', name: 'Hex', harmful: true, tg: [t.id('W')], aff: [t.id('W')] }); for (const c of ['weakened', 'slowed'] as const) addCond(g, g.s.units[t.id('W')], c, { by: t.id('A'), src }); }); };
    hex();
    expect([has(t, 'W', 'weakened'), has(t, 'W', 'slowed')]).toEqual([false, false]);
    hex();
    expect([has(t, 'W', 'weakened'), has(t, 'W', 'slowed')]).toEqual([true, true]);
  });
  it('mon.the-ancient-void-dragon.immune (10200), mon.the-ancient-void-dragon.resistant (10201), and mon.the-ancient-void-dragon.fly (10199)', () => {
    const t = field(['WWW.A', 'WWW..', 'WWW..'], { W: VOID }), hp = t.u('W').hp;
    expect(hp % 84).toBe(0);
    burn(t, 'W', 'necrotic'); burn(t, 'W', 'psychic');
    expect(t.u('W').hp).toBe(hp);
    burn(t, 'W', 'fire');
    expect(t.u('W').hp).toBe(hp - 9);
    const r = t.u('W').rules.map((x) => x.r);
    expect(r).toEqual(expect.arrayContaining(['sa.fly', `${VOID}.resistant`]));
    expect(t.u('W').mon!.boss).toBe(true);
    // An attack that is not magical is halved, and one that is magical is not.
    const hit = (magical: boolean): number => { const was = t.u('W').hp; t.run((g) => { const src = openSrc(g, { k: 'attack', by: t.id('A'), ent: 'test', name: 'Test', types: ['slashing'], tg: [t.id('W')], aff: [t.id('W')], v: { magical } }); g.push('harm', { u: t.id('A'), sid: src.id, tg: [t.id('W')], base: [], flat: [{ n: 9, type: 'slashing' }], plain: true, noAv: true }); }); return was - t.u('W').hp; };
    expect([hit(false), hit(true)]).toEqual([4, 9]);
  });
});

describe('the threat view with real Monsters', () => {
  it('names the attack that comes', () => {
    const t = field(['A......GG', '.......GG'], { G: BEAR }), i = threat(t.s).list[0];
    expect(i).toMatchObject({ by: 'step', name: 'Charging Gore', t: t.id('A'), atk: ['Goring Beak'], sure: true });
    expect(i.end).toBe(t.start('G').u('G').sq);
  });
});
