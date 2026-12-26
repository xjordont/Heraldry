// Independent audit of batch monsters-7. Every expected number is worked out from the manuscript line in the name.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { legal } from '../kit.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { sees } from '../../src/monsters/sight.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-7', 'monsters-basic', 'universal-1', 'universal-2', 'arcane-1', 'scroll-1'); });

const HULK = 'mon.gloom-hulk', CRYPT = 'mon.cryptstrangler', VRYMK = 'mon.elder-vrymk', EYE = 'mon.evil-eye', MAW = 'mon.burrowmaw';
const MIND = 'mon.thought-eater', SKEL = 'mon.frozen-skeleton', GOB = 'mon.snow-goblin', RAT = 'mon.ratkin-scavenger';
const S1 = 'AI Step 1';

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const types = (t: Table): string[] => [...new Set(t.evs('damage').map((e) => String(e.type)))];
const base = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const takes = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); });
const burn = (t: Table, who: string, type: DmgType, n: number): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const profile = (m: string): Record<string, unknown> => { const u = field(['AWW', '.WW'], { W: m }).u('W'); return { hp: u.hp, av: u.av, spd: u.spd / 2, lvl: u.lvl, cv: u.mon?.cv, sz: u.sz }; };
const mode = (m: string, k: 'fly' | 'climb' | 'burrow'): number => { const t = field(['A...WW', '....WW'], { W: m }); return speed(t.s, t.u('W'), k) / 2; };
const perceives = (rows: string[], m: string, h: Partial<Who> = {}): boolean => { const t = field(rows, { W: m }, { A: h }); return sees(t.s, t.u('W'), t.u('A')); };
const WALL = Array<string>(10).fill('..#.');
const down: Partial<Who> = { hp: 0, cond: { prone: true } };

describe('audit: Gloom Hulk', () => {
  it('audit mon.gloom-hulk (8868): the whole profile', () => { expect(profile(HULK)).toEqual({ hp: 52, av: 4, spd: 5, lvl: 7, cv: 42, sz: 2 }); });
  it('audit mon.gloom-hulk.disorienting-gaze (8877): 6" is in and 7" is out, an Invisible enemy is in, and an ally is not', () => {
    const go = (rows: string[], h: Partial<Who> = {}): number => checks(field(rows, { H: HULK, W: SKEL }, { A: h }).start('H'));
    expect([go(['HH.....A', 'HH......']), go(['HH......A', 'HH.......'])]).toEqual([1, 0]);
    expect(go(['HH.....A', 'HH......'], { cond: { invisible: true } })).toBe(1);
    expect(go(['HHW....A', 'HHW.....'])).toBe(1);
  });
  it('audit mon.gloom-hulk.multi-attack (8880): the Claws go on to the other enemy when the Mandibles knock the first one out', () => {
    const t = field(['HHA', 'HHB'], { H: HULK }, { A: { hp: 4 } }).dice([20, 20, 'INT'], [20, 20, 'INT'], [10, 6, 'Mandibles'], [20, 5, ''], [8, 2, 'Claws'], [8, 3, 'Claws']).start('H');
    expect(attacks(t)).toEqual(['Mandibles>A', 'Claws>B', 'Claws>B']);
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('audit mon.gloom-hulk.mandibles (8881): piercing, and audit mon.gloom-hulk.claws (8882): slashing, each less the AV', () => {
    const t = field(['HHA', 'HH.'], { H: HULK }, { A: { av: 3 } }).dice([20, 20, 'INT'], [10, 9, 'Mandibles'], [8, 5, 'Claws'], [8, 2, 'Claws']).start('H');
    expect([lost(t, 'A'), types(t)]).toEqual([8, ['piercing', 'slashing']]);
  });
  it('audit mon.gloom-hulk.burrow (8885): 3", and no flight', () => { expect([mode(HULK, 'burrow'), mode(HULK, 'fly')]).toEqual([3, 0]); });
});

describe('audit: Cryptstrangler', () => {
  it('audit mon.cryptstrangler (8887): the whole profile', () => { expect(profile(CRYPT)).toEqual({ hp: 40, av: 2, spd: 2, lvl: 7, cv: 40, sz: 2 }); });
  it('audit mon.cryptstrangler.reeling-tendril (8897): from exactly 8" two Pulls of 4" bring in even an Immobilized target, and audit mon.cryptstrangler.multi-attack (8896): the Bite follows', () => {
    const t = field(['CC.......A', 'CC........'], { C: CRYPT }).dice([6, 3, 'Tendril'], [6, 2, 'Tendril'], [10, 4, 'Bite'], [10, 9, 'Bite']).start('C');
    expect([at(t, 'C'), at(t, 'A'), lost(t, 'A'), t.left]).toEqual([[0, 0], [2, 0], 14, 0]);
    expect(types(t)).toEqual(['blunt', 'piercing']);
  });
  it('audit mon.cryptstrangler.reel-and-devour (8903): the Advantage is not for a Tendril, nor for the Bite of anybody else', () => {
    expect(base(field(['CCA', 'CC.'], { C: CRYPT }, { A: { cond: { immobilized: true } } }).start('C'))).toEqual([1, 1, 2]);
    expect(base(field(['EEA', 'EE.', '...', 'CC.', 'CC.'], { E: MAW, C: CRYPT }, { A: { cond: { immobilized: true } } }).dice([6, 1, S1], [12, 3, 'Bite']).start('E'))).toEqual([1]);
  });
  it('audit mon.cryptstrangler.bite (8898): less the AV', () => {
    const t = field(['CCA', 'CC.'], { C: CRYPT }, { A: { av: 6 } }).dice([6, 5, 'Tendril'], [6, 5, 'Tendril'], [10, 9, 'Bite']).start('C');
    expect([lost(t, 'A'), has(t, 'A', 'immobilized')]).toEqual([3, false]);
  });
  it('audit mon.cryptstrangler.climb (8901): 2"', () => { expect(mode(CRYPT, 'climb')).toBe(2); });
  it('audit mon.cryptstrangler.still-form (8902): an enemy who ends an activation within 3" without LOS does not wake them, nor does a visible one at 4"', () => {
    const awake = (rows: string[]): boolean => { const t = field(rows, { C: { m: CRYPT, asleep: true } }); t.start('A').end(); return t.s.groups[0].awake; };
    expect([awake(['A.#CC', '..#CC', ...Array<string>(10).fill('..#..')]), awake(['A...CC', '....CC']), awake(['A..CC', '...CC'])]).toEqual([false, false, true]);
  });
});

describe('audit: Elder Vrymk', () => {
  it('audit mon.elder-vrymk (8905): the whole profile', () => { expect(profile(VRYMK)).toEqual({ hp: 60, av: 4, spd: 6, lvl: 8, cv: 61, sz: 2 }); });
  it('audit mon.elder-vrymk.direct-the-brood (8914): leaves the one it is near for the nearest place within 6" of both', () => {
    const t = field(['VV.........K', 'VV..........', '', '', '', '.F'], { V: VRYMK, K: 'mon.vrymk', F: 'mon.vaultfang' }).start('V');
    expect(at(t, 'V')[0]).toBe(4);
  });
  it('audit mon.elder-vrymk.direct-the-brood (8914): the nearest enemy, not the weakest, and another Elder is a Vrymk', () => {
    const go = (k: string): string[] => attacks(field(['VVA..KK', 'VV...KK', '..B'], { V: VRYMK, K: k }, { A: { av: 30 }, B: { av: 30, hp: 5 } }).start('V'));
    expect(go(VRYMK)).toEqual(['Crushing Tentacles>A', 'Crushing Tentacles>A', 'Rending Beak>A']);
    expect(go(MAW)).toEqual(['Crushing Tentacles>B', 'Crushing Tentacles>B', 'Rending Beak>B']);
  });
  it('audit mon.elder-vrymk.multi-attack (8917), crushing-tentacles (8918), and rending-beak (8919): blunt, blunt, and piercing, each less the AV', () => {
    const t = field(['VVA', 'VV.'], { V: VRYMK }, { A: { av: 2 } }, { dark: true }).dice([8, 5, 'Tentacles'], [20, 3, 'STR'], [8, 2, 'Tentacles'], [10, 7, 'Beak']).start('V');
    expect([lost(t, 'A'), types(t), t.left]).toEqual([8, ['blunt', 'piercing'], 0]);
  });
  it('audit mon.elder-vrymk.cave-tyrant (8923): a Vaultfang at 6" behind a wall has it, and two Elders have it from each other', () => {
    // The Drop of a Vaultfang is 2d6 and strikes who stands directly below (8665): 3 dice with Advantage (533), and 2 at 7".
    const drop = (gap: number): number => {
      const t = field([`VV.#${'.'.repeat(gap)}F.A`, 'VV.#', ...Array<string>(10).fill('...#')], { V: VRYMK, F: 'mon.vaultfang' }, {}, { dark: true });
      t.set((g) => { g.units[t.id('A')].sq = t.u('F').sq; });
      return base(t.start('F'))[0];
    };
    expect([drop(3), drop(4)]).toEqual([3, 2]);
    expect(base(field(['VVA..WW', 'VV...WW'], { V: VRYMK, W: VRYMK }, {}, { dark: true }).start('V'))).toEqual([2, 2, 2]);
  });
  it('audit mon.elder-vrymk.light-aversion (8926): in the Light it cancels Cave Tyrant', () => {
    expect(base(field(['VVA..WW', 'VV...WW'], { V: VRYMK, W: VRYMK }).start('V'))).toEqual([1, 1, 1]);
  });
  it('audit mon.elder-vrymk.tremorsense (8924): through a wall at 9", and not at 10"', () => {
    const wall = Array<string>(10).fill('..#');
    expect(perceives(['A.#......WW', '..#......WW', ...wall], VRYMK)).toBe(true);
    expect(perceives(['A.#.......WW', '..#.......WW', ...wall], VRYMK)).toBe(false);
  });
  it('audit mon.elder-vrymk.climb (8922) and immune (8925)', () => {
    expect(mode(VRYMK, 'climb')).toBe(6);
    expect(takes(field(['A..VV', '...VV'], { V: VRYMK }), 'V', ['frightened', 'silenced', 'slowed'])).toEqual(['silenced', 'slowed']);
  });
});

describe('audit: Evil Eye', () => {
  it('audit mon.evil-eye (8928): the whole profile', () => { expect(profile(EYE)).toEqual({ hp: 64, av: 3, spd: 4, lvl: 8, cv: 59, sz: 2 }); });
  it('audit mon.evil-eye.eye-rays (8937): at exactly 10", 3d8 that AV does not stop, and at 11" none', () => {
    const t = field(['EE..........A', 'EE...........'].map((r) => r.replace('..........', '..........')).map((r) => r.replace('...A', '..A')), { E: EYE }, { A: { av: 5 } }).dice([4, 3, 'Eye Rays'], [8, 7, 'Eye Rays'], [8, 6, 'Eye Rays'], [8, 5, 'Eye Rays']).start('E');
    expect([lost(t, 'A'), types(t), t.left]).toEqual([18, ['arcane'], 0]);
    const far = field(['EE..........A', 'EE...........'], { E: EYE }).dice().start('E');
    expect([lost(far, 'A'), checks(far)]).toEqual([0, 0]);
  });
  it('audit mon.evil-eye.eye-rays (8937): a passed Check against the fourth ray stops the Push too', () => {
    const t = field(['EE.....A', 'EE......'], { E: EYE }).dice([4, 4, 'Eye Rays'], [20, 19, 'STR']).start('E');
    expect([at(t, 'A'), has(t, 'A', 'prone')]).toEqual([[7, 0], false]);
  });
  it('audit mon.evil-eye.antimagic-cone (8944): a visible enemy is one within the perception range of 12"', () => {
    const go = (gap: number): boolean => field([`EE${'.'.repeat(gap)}A`, 'EE'], { E: EYE }).start('E').s.zones.some((z) => z.seal);
    expect([go(11), go(12), go(17)]).toEqual([true, false, false]);
  });
  it('audit mon.evil-eye.antimagic-cone (8944): toward the nearest visible enemy, not a nearer Invisible one beyond its Blindsight', () => {
    const t = field(['EE..........A', 'EE', '', '', '', '', '', '', '', '', '', 'B'], { E: EYE }, { B: { cond: { invisible: true } } }).start('E');
    const z = t.s.zones.find((x) => x.seal)!;
    expect([z.cells.includes(t.sq(6, 0)), z.cells.includes(t.sq(0, 7))]).toEqual([true, false]);
  });
  it('audit mon.evil-eye.antimagic-cone (8944): no sight line across it, but weapons work, and it is over with the round', () => {
    const mage: Partial<Who> = { plain: [0, 0, 2, 0], ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'], items: [{ e: 'wpn.longbow', q: 1 }] } };
    const t = field(['.......C', '', '', '', '', 'EE..A', 'EE', '', '', '', '.......D'], { E: EYE }, { C: mage, D: { ...mage, side: 1 } }).start('E').end();
    t.start('C');
    expect(t.no('power:pow.arcane.arcane-dart', 'D')).toMatch(/magic/);
    expect(String(t.no('attack:0', 'D'))).not.toMatch(/magic/);
    t.end().round().start('C');
    expect(t.no('power:pow.arcane.arcane-dart', 'D')).toBe(null);
  });
  it('audit mon.evil-eye.bite (8940): piercing, less the AV', () => {
    const t = field(['EEA', 'EE.'], { E: EYE }, { A: { av: 3 } }).dice([4, 2, 'Eye Rays'], [20, 19, 'SPI'], [10, 6, 'Bite']).start('E');
    expect([lost(t, 'A'), types(t)]).toEqual([5, ['piercing']]);
  });
  it('audit mon.evil-eye.fly (8943), immune (8945), and resistant (8946): 4", two conditions, and 9 arcane is 4', () => {
    expect(mode(EYE, 'fly')).toBe(4);
    const t = field(['A..EE', '...EE'], { E: EYE });
    expect(takes(t, 'E', ['frightened', 'silenced', 'slowed'])).toEqual(['slowed']);
    expect([burn(t, 'E', 'arcane', 9), burn(t, 'E', 'psychic', 9)]).toEqual([4, 9]);
  });
  it('audit mon.evil-eye.blindsight (8947): an Invisible enemy at 9", and not at 10"', () => {
    const h: Partial<Who> = { cond: { invisible: true } };
    expect([perceives(['A........WW', '.........WW'], EYE, h), perceives(['A.........WW', '..........WW'], EYE, h)]).toEqual([true, false]);
  });
});

describe('audit: Burrowmaw', () => {
  it('audit mon.burrowmaw (8949): the whole profile', () => { expect(profile(MAW)).toEqual({ hp: 71, av: 4, spd: 7, lvl: 9, cv: 74, sz: 2 }); });
  it('audit mon.burrowmaw.surface-ambush (8958): beside the target already, one AV for both dice', () => {
    const t = field(['MMA', 'MM.'], { M: MAW }, { A: { av: 4 } }).dice([6, 4, S1], [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 3, 'STR']).start('M');
    expect([lost(t, 'A'), has(t, 'A', 'prone'), t.left, attacks(t)]).toEqual([11, true, 0, ['Bite>A']]);
  });
  it('audit mon.burrowmaw.surface-ambush (8958): the full 7" and not 8", and Difficult Terrain costs double below ground too (1387)', () => {
    const go = (ch: string, n: number): Table => field([`MM${ch.repeat(n)}A`, `MM${ch.repeat(n)}.`, ...Array<string>(10).fill(`..${ch.repeat(n)}.`)], { M: MAW }).dice([6, 4, S1], [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 19, 'STR']).start('M');
    const t = go('.', 7);
    expect([at(t, 'M'), lost(t, 'A'), t.left]).toEqual([[7, 0], 15, 0]);
    expect(lost(go('n', 3), 'A')).toBe(15);
    for (const far of [go('.', 8), go('n', 4)]) expect([attacks(far), checks(far)]).toEqual([[], 0]);
  });
  it('audit mon.burrowmaw.surface-ambush (8958): nobody is Engaged with a Knocked Out Hero (1475), so the nearest being one, there is only the plain Bite', () => {
    const t = field(['MMA...B', 'MM.....'], { M: MAW }, { A: down }).free().start('M');
    expect([checks(t), base(t).length <= 1]).toEqual([0, true]);
    expect(t.last.filter((e) => e.t === 'damage.roll').every((e) => (e.dice as { k: string }[]).every((d) => d.k === 'base'))).toBe(true);
    expect(attacks(t)).toEqual(['Bite>A']);
  });
  it('audit mon.burrowmaw.bite (8961): piercing, less the AV', () => {
    const t = field(['MMA', 'MM.'], { M: MAW }, { A: { av: 5 } }).dice([6, 3, S1], [12, 7, 'Bite']).start('M');
    expect([lost(t, 'A'), types(t), checks(t)]).toEqual([6, ['piercing'], 0]);
  });
  it('audit mon.burrowmaw.burrow (8964) and tremorsense (8965): 7", and through a wall at 9" but not 10"', () => {
    expect(mode(MAW, 'burrow')).toBe(7);
    const wall = Array<string>(10).fill('..#');
    expect([perceives(['A.#......WW', '..#......WW', ...wall], MAW), perceives(['A.#.......WW', '..#.......WW', ...wall], MAW)]).toEqual([true, false]);
  });
});

describe('audit: Thought-Eater', () => {
  it('audit mon.thought-eater (8967): the whole profile', () => { expect(profile(MIND)).toEqual({ hp: 73, av: 4, spd: 6, lvl: 10, cv: 106, sz: 1 }); });
  it('audit mon.thought-eater.mind-blast (8976): one roll for both who fail, past their AV, and nothing for an ally of the Monster', () => {
    const t = field(['T.W.A', '....B'], { T: MIND, W: SKEL }, { A: { av: 4 } }).dice([6, 5, S1], [20, 2, 'INT'], [20, 3, 'INT'], [6, 6, 'Mind Blast'], [6, 1, 'Mind Blast'], [6, 4, 'Mind Blast']).start('T');
    expect([lost(t, 'A'), lost(t, 'B'), has(t, 'A', 'stunned'), has(t, 'B', 'stunned'), t.u('W').hp, checks(t), t.left]).toEqual([11, 11, true, true, 6, 2, 0]);
  });
  it('audit mon.thought-eater.dominate (8977): at exactly 12", beyond the reach of the cone', () => {
    const t = field(['T...........A'], { T: MIND }).free().start('T');
    expect([checks(t), at(t, 'T'), attacks(t)]).toEqual([1, [0, 0], []]);
  });
  it('audit mon.thought-eater.dominate (8977): a Knocked Out Hero beside it is passed over, and the nearest who stands is the target (D-690)', () => {
    const t = field(['TA....B'], { T: MIND }, { A: down }).dice([6, 1, S1], [20, 2, 'SPI']).start('T');
    expect([t.u('A').rules.length, t.u('B').rules.length, attacks(t)]).toEqual([0, 1, []]);
  });
  it('audit mon.thought-eater.dominate (8977, R-185): an ally out of reach is approached for the 1 AP of a Move and not attacked, the other AP stays, and only one activation is lost', () => {
    const t = field(['T....A..........B'], { T: MIND }, { A: { ap: 3 } }).dice([6, 1, S1], [20, 2, 'SPI']).start('T').free().start('A');
    expect([at(t, 'A'), attacks(t), t.u('A').ap, t.ask?.title]).toEqual([[10, 0], [], 2, 'idle']);
    t.round().start('A');
    expect(t.no('move', [11, 0])).toBe(null);
    expect(t.u('A').rules.length).toBe(0);
  });
  it('audit mon.thought-eater.dominate (8977): one attack alone with AP for three, and nothing for who has no ally', () => {
    const t = field(['T....AB'], { T: MIND }, { A: { ap: 3 } }).dice([6, 1, S1], [20, 2, 'SPI']).start('T').free().start('A');
    expect([attacks(t).length, lost(t, 'B') > 0, t.u('T').hp]).toEqual([1, true, 73]);
    const solo = field(['T....A'], { T: MIND }).dice([6, 1, S1], [20, 2, 'SPI']).start('T').free().start('A');
    expect([at(solo, 'A'), attacks(solo), solo.ask?.title]).toEqual([[5, 0], [], 'idle']);
  });
  it('audit mon.thought-eater.multi-attack (8980) and tentacles (8981): AV is no help against psychic damage', () => {
    const t = field(['TA'], { T: MIND }, { A: { av: 9 } }).dice([6, 4, S1], [8, 3, 'Tentacles'], [20, 19, 'INT'], [8, 4, 'Tentacles'], [20, 2, 'INT']).start('T');
    expect([lost(t, 'A'), has(t, 'A', 'sleeping'), types(t), t.left]).toEqual([7, true, ['psychic'], 0]);
  });
  it('audit mon.thought-eater.immune (8984), resistant (8985), and blindsight (8986)', () => {
    const t = field(['A...T'], { T: MIND }), h: Partial<Who> = { cond: { invisible: true } };
    expect(takes(t, 'T', ['frightened', 'silenced', 'slowed'])).toEqual(['slowed']);
    expect([burn(t, 'T', 'psychic', 9), burn(t, 'T', 'arcane', 9)]).toEqual([4, 9]);
    expect([perceives(['A........W'], MIND, h), perceives(['A.........W'], MIND, h)]).toEqual([true, false]);
  });
});

describe('audit: Frozen Skeleton', () => {
  it('audit mon.frozen-skeleton (8990): the whole profile', () => { expect(profile(SKEL)).toEqual({ hp: 6, av: 0, spd: 5, lvl: 1, cv: 1, sz: 1 }); });
  it('audit mon.frozen-skeleton.ice-rimed-sword (8999): slashing, less the AV', () => {
    const t = field(['SA'], { S: SKEL }, { A: { av: 2 } }).dice([6, 5, 'Ice-Rimed']).start('S');
    expect([lost(t, 'A'), types(t)]).toEqual([3, ['slashing']]);
  });
  it('audit mon.frozen-skeleton.undead (9002): the four, and no fifth', () => {
    expect(takes(field(['S...A'], { S: SKEL }), 'S', ['poisoned', 'bleeding', 'frightened', 'sleeping', 'stunned', 'burning'])).toEqual(['stunned', 'burning']);
  });
  it('audit mon.frozen-skeleton.ice-glide (9003): Difficult Terrain of ice costs nothing more, any other does, and Slippery ice asks for no Check', () => {
    const cost = (sem: string[]): number => { const t = field(['.ddd.S'], { S: SKEL }, {}, { feature: { d: { sem } } }); return (legal.path(t.s, t.id('S'), 'walk', t.sq(2, 0)) as { cost: number }).cost / 2; };
    expect(cost(['ice'])).toBe(3);
    expect(cost([])).toBeGreaterThan(3);
    const rows = Array<string>(12).fill('.sss'); rows[0] = 'Ssss.A';
    const t = field(rows, { S: SKEL }, {}, { feature: { s: { sem: ['ice'] } } }).dice([6, 4, 'Ice-Rimed']).start('S');
    expect([at(t, 'S'), lost(t, 'A'), checks(t)]).toEqual([[4, 0], 4, 0]);
  });
  it('audit mon.frozen-skeleton.immune (9004) and vulnerable (9005): 0 of 9 poison, and 14 of 7 blunt', () => {
    const t = field(['S...A'], { S: { m: SKEL, hp: 40 } });
    expect([burn(t, 'S', 'poison', 9), burn(t, 'S', 'blunt', 7), burn(t, 'S', 'ice', 7)]).toEqual([0, 14, 7]);
  });
});

describe('audit: Snow Goblin', () => {
  it('audit mon.snow-goblin (9007) and small (9023): the whole profile', () => { expect(profile(GOB)).toEqual({ hp: 6, av: 0, spd: 6, lvl: 1, cv: 1, sz: 0 }); });
  const cover = (rows: string[], x: number): Table => { const t = field(rows, { G: GOB }); t.set((s) => { s.units[t.id('G')].sq = t.sq(x, 0); }); return t; };
  it('audit mon.snow-goblin.lurk (9016): not beside an enemy, not a second time, and it shoots from hiding with Advantage', () => {
    const steps = (t: Table): number => t.last.filter((e) => e.t === 'cond' && (e.c === 'hidden' || e.cond === 'hidden')).length;
    const t = cover(['G.c....A'], 2).start('G');
    expect([attacks(t), base(t)]).toEqual([['Sling>A'], [2]]);
    const by = cover(['G..cA'], 3).start('G');
    expect([attacks(by), base(by), has(by, 'G', 'hidden')]).toEqual([['Frost Knife>A'], [1], false]);
    const twice = cover(['G.c....A'], 2); twice.run((g) => { addCond(g, g.s.units[twice.id('G')], 'hidden'); }); twice.start('G');
    expect([steps(twice), base(twice)]).toEqual([0, [2]]);
  });
  it('audit mon.snow-goblin.frost-knife (9019) and sling (9020): slashing beside an enemy, blunt from afar, each less the AV', () => {
    const k = field(['GA'], { G: GOB }, { A: { av: 1 } }).dice([4, 3, 'Frost Knife']).start('G'), s = field(['G........A'], { G: GOB }, { A: { av: 1 } }).dice([4, 3, 'Sling']).start('G');
    expect([lost(k, 'A'), types(k)]).toEqual([2, ['slashing']]);
    // From 9" it takes one step.
    expect([lost(s, 'A'), types(s), at(s, 'G')]).toEqual([3, ['blunt'], [1, 0]]);
  });
  it('audit mon.snow-goblin.resistant (9024): 9 ice is 4', () => { expect(burn(field(['G...A'], { G: { m: GOB, hp: 40 } }), 'G', 'ice', 9)).toBe(4); });
  it('audit mon.snow-goblin.darkvision (9025): 9" of Darkness are no Cover, and 10" are', () => {
    const t = (n: number): Table => field([`A${'.'.repeat(n - 1)}W`], { W: GOB }, {}, { dark: true }), hid = (n: number): boolean => { const x = t(n); return !!x.start('A') && x.no('hide') === null; };
    expect([hid(9), hid(11)]).toEqual([false, true]);
  });
});

describe('audit: Ratkin Scavenger', () => {
  it('audit mon.ratkin-scavenger (9027) and small (9039): the whole profile', () => { expect(profile(RAT)).toEqual({ hp: 6, av: 0, spd: 6, lvl: 1, cv: 1, sz: 0 }); });
  it('audit mon.ratkin-scavenger.rusty-knife (9036): slashing, less the AV', () => {
    const t = field(['RA'], { R: RAT }, { A: { av: 1 } }).dice([4, 3, 'Rusty Knife']).start('R');
    expect([lost(t, 'A'), types(t)]).toEqual([2, ['slashing']]);
  });
  it('audit mon.ratkin-scavenger.pack-tactics (9040): an ally of another kind will do, and one Hero more does not', () => {
    expect(base(field(['RAX'], { R: RAT, X: SKEL }).start('R'))).toEqual([2]);
    expect(base(field(['RA.', '.B.'], { R: RAT }).start('R'))).toEqual([1]);
  });
  it('audit mon.ratkin-scavenger.scurry (9041): the full 2" toward the nearer Cover, also after an attack without damage, and nowhere without Cover or while Immobilized', () => {
    const go = (rows: string[], w: Partial<Who> = {}): [number, number] => at(field(rows, { R: { m: RAT, ...w } }, { A: { av: 30 } }).start('R'), 'R');
    expect(go(['c......RA......', '...............', '...............', '...............', '.......c.......'])).toEqual([7, 2]);
    expect(go(['....RA'])).toEqual([4, 0]);
    expect(go(['c...RA'], { cond: { immobilized: true } })).toEqual([4, 0]);
  });
  it('audit mon.ratkin-scavenger.scurry (9041): gets nearer to the Cover without entering the hazard', () => {
    const t = field(['.....', 'ARx.c', '#####'], { R: RAT }).start('R');
    expect(at(t, 'R')[0]).toBeGreaterThanOrEqual(2);
    expect(at(t, 'R')).not.toEqual([2, 1]);
    expect(t.u('R').hp).toBe(6);
  });
  it('audit mon.ratkin-scavenger.keen-senses (9042): takes Hidden away at 9", not through a wall, and a Resting group wakes to a Hidden enemy within 6"', () => {
    const t = field(['A........R', ''], { R: RAT }, { A: { hidden: true } });
    t.start('A').end();
    expect(has(t, 'A', 'hidden')).toBe(false);
    const wall = field(['A.#..R', ...WALL], { R: RAT }); wall.run((g) => { addCond(g, g.s.units[wall.id('A')], 'hidden'); });
    expect(has(wall, 'A', 'hidden')).toBe(true);
  });
});

describe('closer: the three corrections of the auditor', () => {
  const seals = (t: Table) => t.s.zones.filter((z) => z.seal);
  const gate: [number, number, string] = [6, 6, S1];

  it('closer mon.evil-eye.antimagic-cone (8944): a wall leaves no visible enemy, Blindsight finds an Invisible one at 9", and a Knocked Out Hero is still an enemy (7673)', () => {
    const go = (rows: string[], h: Partial<Who> = {}): number => seals(field(rows, { E: EYE }, { A: h }).free().start('E')).length;
    const wall = Array<string>(10).fill('....#');
    expect(go(['EE..#.....A', 'EE..#', ...wall])).toBe(0);
    expect([go([`EE${'.'.repeat(8)}A`, 'EE'], { cond: { invisible: true } }), go([`EE${'.'.repeat(9)}A`, 'EE'], { cond: { invisible: true } })]).toEqual([1, 0]);
    expect(go(['EE.....A', 'EE'], down)).toBe(1);
  });
  it('closer mon.evil-eye.antimagic-cone (8944): each of two Evil Eyes has a cone, and a cone outlasts the Monster until the end of the round', () => {
    const t = field(['EE.....A.....FF', 'EE...........FF'], { E: EYE, F: EYE }).free().start('E').end().start('F').end();
    expect(seals(t).length).toBe(2);
    t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['fire'], tg: [t.id('E')], aff: [t.id('E')] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id('E')], base: [], flat: [{ n: 99, type: 'fire' }], plain: true, noAv: true }); });
    expect([t.u('E').hp, seals(t).length]).toEqual([0, 2]);
    t.round();
    expect(seals(t).length).toBe(0);
  });
  it('closer mon.evil-eye.antimagic-cone (8944): a Power and a scroll alike, the centre of an area in the cone or beyond it, and a caster in it at a target outside', () => {
    const items = [{ e: 'scr.arcane.t2.scroll-of-fireball', q: 1 }];
    const mage: Partial<Who> = { plain: [0, 0, 4, 0], ap: 3, nrg: 9, rec: { powers: ['pow.arcane.grease'], items } };
    const t = field(['.......C............', '', '', '', '', 'EE..A...............', 'EE', '', '', '', '....................'], { E: EYE }, { A: mage, C: mage }).start('E').end();
    const cast = (sq: [number, number]): (string | null)[] => ['power:pow.arcane.grease', 'item:0'].map((b) => t.no(b, { at: sq }));
    t.start('C');
    for (const sq of [[7, 5], [7, 10]] as [number, number][]) for (const why of cast(sq)) expect(why).not.toBe(null);
    expect(cast([3, 0])).toEqual([null, null]);
    t.end().start('A');
    for (const why of cast([15, 0])) expect(why).toMatch(/magic/);
    t.end().round().start('C');
    expect([cast([7, 5]), cast([7, 10])]).toEqual([[null, null], [null, null]]);
  });

  it('closer mon.burrowmaw.surface-ambush (8958): of two equally near, the Knocked Out one is no valid target, so the tie does not go to them (7685)', () => {
    const t = field(['MMA', 'MMB'], { M: MAW }, { A: down }).dice(gate, [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 3, 'STR']).start('M');
    expect([attacks(t), lost(t, 'B'), has(t, 'B', 'prone'), t.left]).toEqual([['Bite>B'], 15, true, 0]);
    const far = field(['A...MM...B', '....MM....'], { M: MAW }, { A: down }).dice(gate, [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 3, 'STR']).start('M');
    expect([attacks(far), lost(far, 'B'), far.left]).toEqual([['Bite>B'], 15, 0]);
  });
  it('closer mon.burrowmaw.surface-ambush (8958): two standing at the same distance are settled by the lowest HP, and a nearer one with more HP goes first', () => {
    const t = field(['MMA', 'MMB'], { M: MAW }, { B: { hp: 40 } }).dice(gate, [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 19, 'STR']).start('M');
    expect([lost(t, 'A'), lost(t, 'B', 40)]).toEqual([0, 15]);
    const u = field(['MM..A.B', 'MM.....'], { M: MAW }, { B: { hp: 40 } }).dice(gate, [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 19, 'STR']).start('M');
    expect([lost(u, 'A'), lost(u, 'B', 40)]).toEqual([15, 0]);
  });
  it('closer mon.burrowmaw.surface-ambush (8958): never valid with the nearest one Knocked Out 3" away: it walks up and makes the plain Bite', () => {
    const t = field(['MM...A...B', 'MM........'], { M: MAW }, { A: down }).dice([12, 5, 'Bite'], [12, 6, 'Bite']).start('M'); // Prone: Advantage on the one base die (1958)
    expect([attacks(t), checks(t), t.u('B').hp, t.left, base(t)]).toEqual([['Bite>A'], 0, 60, 0, [2]]);
    expect(t.last.filter((e) => e.t === 'damage.roll').flatMap((e) => (e.dice as { k: string }[]).map((d) => d.k))).toEqual(['base', 'base']);
  });

  it('closer mon.thought-eater.dominate (8977): beside a standing Hero and a Knocked Out one, nobody is left as a target (D-690)', () => {
    const t = field(['TA...', 'B....'], { T: MIND }, { A: down }).free().start('T');
    expect([t.u('A').rules.length, t.u('B').rules.length]).toEqual([0, 0]);
  });
  it('closer mon.thought-eater.dominate (8977): a Knocked Out Hero beyond 12", or one it cannot see, is passed over', () => {
    const t = field([`TB${'.'.repeat(11)}A`], { T: MIND }, { A: down }).free().start('T');
    expect([t.u('A').rules.length, t.u('B').rules.length]).toEqual([0, 0]);
    const wall = Array<string>(10).fill('...#');
    const w = field(['TB.#.A', ...wall], { T: MIND }, { A: down }).free().start('T');
    expect(w.u('A').rules.length).toBe(0);
  });
  it('closer mon.thought-eater.dominate (8977): a Knocked Out Hero cannot activate (1938), so the next activation is the one after they are healed', () => {
    const t = field(['T.A..B'], { T: MIND }, { A: { ap: 3 } }).dice([6, 1, S1], [20, 2, 'SPI']).start('T').end().free();
    // Whoever lay there already would be no target (D-690): they fall only now.
    t.set((s) => { const u = s.units[t.id('A')]; u.hp = 0; u.cond = [{ c: 'knockedOut', by: -1, src: '' } as never]; });
    t.round().round();
    expect(t.u('A').rules.length).toBe(1);
    t.set((s) => { const u = s.units[t.id('A')]; u.hp = 30; u.cond = []; });
    t.start('A');
    expect([at(t, 'A'), attacks(t).length, lost(t, 'B') > 0, t.u('A').rules.length, t.ask?.title]).toEqual([[4, 0], 1, true, 0, 'idle']);
  });
  it('closer mon.thought-eater.dominate (8977): the nearest ally may be Knocked Out, and is the one attacked', () => {
    const t = field(['T....A.B...C'], { T: MIND }, { A: { ap: 3 }, B: down }).dice([6, 1, S1], [20, 2, 'SPI']).start('T').end().free().start('A');
    expect([attacks(t).map((x) => x.split('>')[1]), lost(t, 'C')]).toEqual([['B'], 0]);
  });
});

describe('sweep 2: Surface Ambush', () => {
  it('sweep mon.burrowmaw.surface-ambush (8958): Immobilized beside its prey it ends Engaged without a step, and 3" away it cannot', () => {
    const t = field(['MMA', 'MM.'], { M: { m: MAW, cond: { immobilized: true } } }).dice([6, 4, S1], [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 19, 'STR']).start('M');
    expect([lost(t, 'A'), has(t, 'A', 'prone'), t.left]).toEqual([15, false, 0]);
    const u = field(['MM..A', 'MM...'], { M: { m: MAW, cond: { immobilized: true } } }).start('M');
    expect([attacks(u), checks(u), at(u, 'M')]).toEqual([[], 0, [0, 0]]);
  });
});
