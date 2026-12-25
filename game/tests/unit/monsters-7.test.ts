// Batch monsters-7: the Gloom Hulk to the Ratkin Scavenger, each with a whole activation by the printed AI.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { flag } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-7'); });

const HULK = 'mon.gloom-hulk', CRYPT = 'mon.cryptstrangler', VRYMK = 'mon.elder-vrymk', EYE = 'mon.evil-eye', MAW = 'mon.burrowmaw';
const MIND = 'mon.thought-eater', SKEL = 'mon.frozen-skeleton', GOB = 'mon.snow-goblin', RAT = 'mon.ratkin-scavenger';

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
type Die = { k: string; d: number; drop?: boolean };
/** Of each damage roll, how many base dice were rolled. */
const base = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as Die[]).filter((d) => d.k === 'base').length);
const takes = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); });
const burn = (t: Table, who: string, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 8, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };

describe('Gloom Hulk', () => {
  const rows = ['HH.A.....B', 'HH........'];
  it('mon.gloom-hulk (8868): gazes, then walks up and makes a Mandibles and two Claws', () => {
    const t = field(['HH...A', 'HH....'], { H: HULK }).dice([20, 2, 'INT'], [10, 4, 'Mandibles'], [8, 3, 'Claws'], [8, 3, 'Claws']);
    // A Hero who fails the gaze is Stunned before the attacks.
    t.start('H');
    expect(has(t, 'A', 'stunned')).toBe(true);
    expect(attacks(t)).toEqual(['Mandibles>A', 'Claws>A', 'Claws>A']);
    expect(t.u('H')).toMatchObject({ hp: 52, sz: 2 });
  });
  it('mon.gloom-hulk.disorienting-gaze (8877): INT Check for each enemy within 6" and LOS, not for one farther or out of sight', () => {
    const t = field(rows, { H: HULK }).dice([20, 20, 'INT'], [10, 2, 'Mandibles'], [8, 2, 'Claws'], [8, 2, 'Claws']).start('H');
    expect(t.last.filter((e) => e.t === 'check')).toHaveLength(1);
    expect(has(t, 'A', 'stunned') || has(t, 'B', 'stunned')).toBe(false);
    const wall = field(['HH#A', 'HH#.', '..#.', '..#.', '..#.', '..#.', '..#.', '..#.', '..#.', '..#.', '..#.', '..#.'], { H: HULK }).start('H');
    expect(wall.last.filter((e) => e.t === 'check')).toEqual([]);
    // Each enemy makes their own.
    const two = field(['HH.A', 'HH.B'], { H: HULK }).free().start('H');
    expect(two.last.filter((e) => e.t === 'check')).toHaveLength(2);
  });
  it('mon.gloom-hulk.multi-attack (8880): one Mandibles and two Claws', () => {
    expect(attacks(field(['HHA', 'HH.'], { H: HULK }).start('H'))).toEqual(['Mandibles>A', 'Claws>A', 'Claws>A']);
  });
  it('mon.gloom-hulk.mandibles (8881): 1d10 piercing', () => {
    const t = field(['HHA', 'HH.'], { H: HULK }).dice([20, 20, 'INT'], [10, 9, 'Mandibles'], [8, 2, 'Claws'], [8, 3, 'Claws']).start('H');
    expect(t.u('A').hp).toBe(60 - 14);
    expect(t.evs('damage').map((e) => e.n)).toEqual([9, 2, 3]);
  });
  it('mon.gloom-hulk.claws (8882): 1d8 slashing, twice', () => {
    const t = field(['HHA', 'HH.'], { H: HULK }).dice([20, 20, 'INT'], [10, 2, 'Mandibles'], [8, 7, 'Claws'], [8, 6, 'Claws']).start('H');
    expect(t.u('A').hp).toBe(60 - 15);
  });
  it('mon.gloom-hulk.burrow (8885): a Burrow Speed of 3"', () => {
    const t = field(['A...HH', '....HH'], { H: HULK });
    expect(t.u('H').rules.find((r) => r.r === 'sa.burrow')?.v?.x).toBe(3);
  });
});

describe('Cryptstrangler', () => {
  it('mon.cryptstrangler (8887): two tendrils reel a Hero in from range, and the Bite follows with Advantage', () => {
    const t = field(['CC.....A', 'CC......'], { C: CRYPT }).dice([6, 3, 'Tendril'], [6, 2, 'Tendril'], [10, 2, 'Bite'], [10, 8, 'Bite']).start('C');
    expect(attacks(t)).toEqual(['Reeling Tendril>A', 'Reeling Tendril>A', 'Bite>A']);
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(at(t, 'A')).toEqual([2, 0]);
    expect(t.u('A').hp).toBe(60 - 3 - 2 - 8);
  });
  it('mon.cryptstrangler.multi-attack (8896): two Reeling Tendril and one Bite', () => {
    expect(attacks(field(['CCA', 'CC.'], { C: CRYPT }).start('C'))).toEqual(['Reeling Tendril>A', 'Reeling Tendril>A', 'Bite>A']);
  });
  it('mon.cryptstrangler.reeling-tendril (8897): Ranged 8", pulls 4" and Immobilizes only when it damages', () => {
    const t = field(['CC.......A', 'CC........'], { C: CRYPT }).dice([6, 6, 'Tendril'], [6, 6, 'Tendril']).free().start('C');
    expect(at(t, 'A')[0]).toBeLessThan(9);
    const no = field(['CC.....A', 'CC......'], { C: CRYPT }, { A: { av: 30 } }).start('C');
    expect([at(no, 'A'), has(no, 'A', 'immobilized')]).toEqual([[7, 0], false]);
    // Out of range and of reach of 2" of movement: nothing.
    expect(attacks(field(['CC............A', 'CC.............'], { C: CRYPT }).start('C'))).toEqual([]);
  });
  it('mon.cryptstrangler.bite (8898): 1d10 piercing', () => {
    const t = field(['CCA', 'CC.'], { C: CRYPT }, { A: { av: 0 } }).dice([6, 1, 'Tendril'], [6, 1, 'Tendril'], [10, 7, 'Bite']).start('C');
    expect([t.u('A').hp, t.left]).toEqual([60 - 7, 0]);
  });
  it('mon.cryptstrangler.reel-and-devour (8903): Advantage on the Bite against an Immobilized target alone', () => {
    const bite = (av: number): number => { const t = field(['CCA', 'CC.'], { C: CRYPT }, { A: { av } }).start('C'); return t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as Die[]).length).at(-1)!; };
    // With AV 30 no tendril damages, so the target is not Immobilized.
    expect([bite(0), bite(30)]).toEqual([2, 1]);
    const held = field(['CCA', 'CC.'], { C: CRYPT }, { A: { av: 30, cond: { immobilized: true } } }).start('C');
    expect(base(held)).toEqual([1, 1, 2]);
  });
  it('mon.cryptstrangler.climb (8901): a Climb Speed of 2"', () => {
    expect(field(['A..CC', '...CC'], { C: CRYPT }).u('C').rules.find((r) => r.r === 'sa.climb')?.v?.x).toBe(2);
  });
  it('mon.cryptstrangler.still-form (8902): scenery while Resting until damaged, or an enemy ends an activation within 3" with LOS', () => {
    const rest = (rows: string[]): Table => field(rows, { C: { m: CRYPT, asleep: true } });
    const awake = (rows: string[]): boolean => { const t = rest(rows); t.start('A').end(); return t.s.groups[0].awake; };
    expect([awake(['A....CC', '.....CC']), awake(['A..CC', '...CC'])]).toEqual([false, true]);
    const hurt = rest(['A.......CC', '........CC']);
    burn(hurt, 'C', 'fire');
    expect(hurt.s.groups[0].awake).toBe(true);
  });
});

describe('Elder Vrymk', () => {
  it('mon.elder-vrymk (8905): goes to its brood, strikes the nearest enemy in reach, and ends', () => {
    const k = field(['VV.........K', 'VVA.........'], { V: VRYMK, K: 'mon.vrymk' }).start('V');
    expect(attacks(k)).toEqual(['Crushing Tentacles>A', 'Crushing Tentacles>A', 'Rending Beak>A']);
  });
  it('mon.elder-vrymk.direct-the-brood (8914): moves within 6" of the most Vrymk and Vaultfang, and is not valid without one', () => {
    // Two allies far to the east, one to the south: it goes to the two.
    const t = field(['VV.........K', 'VV.........F', '', '', '', '', '', '', '', '', '', '.K', 'A'], { V: VRYMK, K: 'mon.vrymk', F: 'mon.vaultfang' }).start('V');
    const x = at(t, 'V');
    expect(x[0]).toBeGreaterThan(0);
    expect(11 - (x[0] + 1)).toBeLessThanOrEqual(6);
    // An ally of another family is no brood: the ordinary script runs toward the enemy.
    const w = field(['VV.......W', 'VV........', '', '', '', '', '', '', 'A'], { V: VRYMK, W: 'mon.dire-wolf' }).start('V');
    expect(at(w, 'V')[1]).toBeGreaterThan(0);
  });
  it('mon.elder-vrymk.direct-the-brood (8914): within 6" already, it attacks only who is in reach and does not chase', () => {
    const t = field(['VV.K....', 'VV......', '', '', '', '', 'A'], { V: VRYMK, K: 'mon.vrymk' }).start('V');
    expect([at(t, 'V'), attacks(t)]).toEqual([[0, 0], []]);
  });
  it('mon.elder-vrymk.multi-attack (8917): two Crushing Tentacles and one Rending Beak', () => {
    expect(attacks(field(['VVA', 'VV.'], { V: VRYMK }).start('V'))).toEqual(['Crushing Tentacles>A', 'Crushing Tentacles>A', 'Rending Beak>A']);
  });
  it('mon.elder-vrymk.crushing-tentacles (8918): 1d8 blunt, then a STR Check or a Pull of 2", only after damage', () => {
    const t = field(['VVA', 'VV.'], { V: VRYMK }, {}, { dark: true }).dice([8, 3, 'Tentacles'], [20, 2, 'STR'], [8, 3, 'Tentacles'], [20, 18, 'STR'], [10, 1, 'Beak']).start('V');
    expect([t.u('A').hp, t.last.filter((e) => e.t === 'check').length]).toEqual([54, 2]);
    expect(field(['VVA', 'VV.'], { V: VRYMK }, { A: { av: 30 } }).start('V').last.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('mon.elder-vrymk.rending-beak (8919): 1d10 piercing', () => {
    const t = field(['VVA', 'VV.'], { V: VRYMK }, { A: { av: 0 } }, { dark: true }).dice([8, 2, 'Tentacles'], [20, 18, 'STR'], [8, 2, 'Tentacles'], [20, 18, 'STR'], [10, 9, 'Beak']).start('V');
    expect(t.u('A').hp).toBe(60 - 13);
  });
  it('mon.elder-vrymk.climb (8922): a Climb Speed of 6"', () => {
    expect(field(['A..VV', '...VV'], { V: VRYMK }).u('V').rules.find((r) => r.r === 'sa.climb')?.v?.x).toBe(6);
  });
  it('mon.elder-vrymk.cave-tyrant (8923): allied Vrymk and Vaultfang within 6" roll base dice with Advantage', () => {
    const go = (rows: string[], m: string): number => { const t = field(rows, { V: VRYMK, K: m }, {}, { dark: true }).start('K'); return base(t)[0]; };
    expect(go(['VV.....KA', 'VV.......'], 'mon.vrymk')).toBe(2);
    expect(go(['VV......KA', 'VV........'], 'mon.vrymk')).toBe(1);
    expect(go(['VV..KA', 'VV....'], 'mon.dire-wolf')).toBe(1);
    // Not itself.
    expect(base(field(['VVA', 'VV.'], { V: VRYMK }, {}, { dark: true }).start('V'))).toEqual([1, 1, 1]);
  });
  it('mon.elder-vrymk.tremorsense (8924): perceives who stands on the ground within 9"', () => {
    // Too far to reach: the script shows whom they perceive by what they do about an Invisible enemy.
    const go = (rows: string[]): number => at(field(rows, { V: VRYMK }, { A: { cond: { invisible: true } } }).start('V'), 'V')[0];
    expect(go(['VV......A', 'VV.......'])).toBeGreaterThan(0);
    expect(go(['VV............A', 'VV.............'])).toBe(0);
  });
  it('mon.elder-vrymk.immune (8925): Immune to Frightened alone', () => {
    expect(takes(field(['A..VV', '...VV'], { V: VRYMK }), 'V', ['frightened', 'prone'])).toEqual(['prone']);
  });
  it('mon.elder-vrymk.light-aversion (8926): Disadvantage on damage in Light, none in Darkness', () => {
    const go = (dark: boolean): number => base(field(['VVA', 'VV.'], { V: VRYMK }, {}, { dark }).start('V'))[0];
    expect([go(false), go(true)]).toEqual([2, 1]);
  });
});

describe('Evil Eye', () => {
  const rows = ['EE.....A', 'EE......'];
  const ray = (...r: [number, number, string][]): Table => field(rows, { E: EYE }).dice(...r, [10, 2, 'Bite']).start('E');
  it('mon.evil-eye (8928): projects its cone, casts a ray, and then bites', () => {
    const t = field(['EE...A', 'EE....'], { E: EYE }).dice([4, 3, 'Eye Rays'], [8, 1, 'Eye Rays'], [8, 1, 'Eye Rays'], [8, 1, 'Eye Rays'], [10, 5, 'Bite']).start('E');
    expect(t.s.zones.some((z) => z.seal)).toBe(true);
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(t.u('A').hp).toBe(60 - 3 - 7);
  });
  it('mon.evil-eye.eye-rays (8937): 1 is a SPI Check or Immobilized, and 2 or Frightened', () => {
    expect(has(ray([4, 1, 'Eye Rays'], [20, 2, 'SPI']), 'A', 'immobilized')).toBe(true);
    expect(has(ray([4, 1, 'Eye Rays'], [20, 19, 'SPI']), 'A', 'immobilized')).toBe(false);
    expect(has(ray([4, 2, 'Eye Rays'], [20, 2, 'SPI']), 'A', 'frightened')).toBe(true);
  });
  it('mon.evil-eye.eye-rays (8937): 3 is 3d8 arcane, and 4 a STR Check or Pushed 4" directly away and Prone', () => {
    expect(ray([4, 3, 'Eye Rays'], [8, 8, 'Eye Rays'], [8, 7, 'Eye Rays'], [8, 6, 'Eye Rays']).u('A').hp).toBeLessThanOrEqual(60 - 21);
    const t = ray([4, 4, 'Eye Rays'], [20, 2, 'STR']);
    expect(has(t, 'A', 'prone')).toBe(true);
    expect(at(t, 'A')).toEqual([11, 0]);
  });
  it('mon.evil-eye.eye-rays (8937): the nearest visible enemy within 10", and nobody beyond', () => {
    const near = field(['EE...B..A', 'EE.......'], { E: EYE }).dice([4, 2, 'Eye Rays'], [20, 2, 'SPI'], [10, 2, 'Bite']).start('E');
    expect([has(near, 'B', 'frightened'), has(near, 'A', 'frightened')]).toEqual([true, false]);
    const far = field(['EE..................A', 'EE...................'], { E: EYE }).start('E');
    expect(far.last.filter((e) => e.t === 'check')).toEqual([]);
    const unseen = field(['EE...........A', 'EE............'], { E: EYE }, { A: { cond: { invisible: true } } }).start('E');
    expect([unseen.last.filter((e) => e.t === 'check'), unseen.s.zones.length]).toEqual([[], unseen.s.zones.length]);
  });
  it('mon.evil-eye.bite (8940): 1d10 + 2 piercing', () => {
    const t = field(['EEA', 'EE.'], { E: EYE }).dice([4, 1, 'Eye Rays'], [20, 19, 'SPI'], [10, 5, 'Bite']).start('E');
    expect(t.u('A').hp).toBe(53);
  });
  it('mon.evil-eye.antimagic-cone (8944): a 10" cone toward the nearest visible enemy that stays until the end of the round', () => {
    const t = field(['EE.....A', 'EE......', '', '', '', '', '', '', '', '', 'B'], { E: EYE }).start('E');
    const z = t.s.zones.find((x) => x.seal)!;
    expect([z.cells.includes(t.sq(7, 0)) || z.cells.includes(t.sq(7, 1)), z.cells.includes(t.sq(0, 10)), z.cells.includes(t.sq(14, 0))]).toEqual([true, false, false]);
    const cells = [...z.cells];
    t.set((s) => { s.units[t.id('E')].sq = t.sq(18, 8); });
    expect(t.s.zones.find((x) => x.seal)!.cells).toEqual(cells);
    t.end().round();
    expect(t.s.zones.some((x) => x.seal)).toBe(false);
  });
  it('mon.evil-eye.antimagic-cone (8944): no Power by a caster in the cone, or at anything in it', () => {
    const mage: Partial<Who> = { plain: [0, 0, 2, 0], ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'] } };
    const t = field(['EE.....A', 'EE......', '', '', '', '', '', '.....C.B'], { E: EYE }, { A: mage, B: mage }).start('E').end();
    const why = (a: string, b: string): string | null => { t.set((s) => { s.units[t.id(a)].ap = 3; }).start(a); const x = t.no('power:pow.arcane.arcane-dart', b); t.end(); return x; };
    expect([why('A', 'C'), why('B', 'A'), why('B', 'C')]).toEqual(['No magic works here.', 'No magic works there.', null]);
  });
  it('mon.evil-eye.antimagic-cone (8944): no cone without a visible enemy', () => {
    const t = field(['EE...........A', 'EE............'], { E: EYE }, { A: { cond: { invisible: true } } }).start('E');
    expect(t.s.zones.some((z) => z.seal)).toBe(false);
  });
  it('mon.evil-eye.fly (8943): a Fly Speed of 4"', () => {
    expect(field(['A..EE', '...EE'], { E: EYE }).u('E').rules.find((r) => r.r === 'sa.fly')?.v?.x).toBe(4);
  });
  it('mon.evil-eye.immune (8945): Immune to Frightened and Silenced', () => {
    expect(takes(field(['A..EE', '...EE'], { E: EYE }), 'E', ['frightened', 'silenced', 'prone'])).toEqual(['prone']);
  });
  it('mon.evil-eye.resistant (8946): half of arcane damage', () => {
    const t = field(['A..EE', '...EE'], { E: EYE });
    expect([burn(t, 'E', 'arcane'), burn(t, 'E', 'fire')]).toEqual([4, 8 - 0]);
  });
  it('mon.evil-eye.blindsight (8947): sees an Invisible enemy within 9"', () => {
    const t = field(['EEA', 'EE.'], { E: EYE }, { A: { cond: { invisible: true } } }).start('E');
    expect(attacks(t)).toEqual(['Bite>A']);
  });
});

describe('Burrowmaw', () => {
  it('mon.burrowmaw (8949): on a 4+ burrows to the nearest enemy, Bites with 1d12 more, and ends', () => {
    const t = field(['MM....A', 'MM.....'], { M: MAW }).dice([6, 4, 'AI Step 1'], [12, 5, 'Bite'], [12, 6, 'Bite'], [20, 2, 'STR']).start('M');
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(has(t, 'A', 'prone')).toBe(true);
  });
  it('mon.burrowmaw.surface-ambush (8958): on d6 4+, 1d12 + 4 and 1d12 piercing, then a STR Check or Prone', () => {
    const go = (d6: number, str: number): Table => field(['MM.....A', 'MM......'], { M: MAW }).dice([6, d6, 'AI Step 1'], [12, 5, 'Bite'], ...(d6 >= 4 ? [[12, 6, 'Bite'], [20, str, 'STR']] as [number, number, string][] : [])).start('M');
    const t = go(4, 2);
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([60 - 15, true, 0]);
    expect(notes(t).some((n) => n.mode === 'burrow')).toBe(true);
    expect(has(go(4, 19), 'A', 'prone')).toBe(false);
    const no = go(3, 0);
    expect([no.u('A').hp, no.last.filter((e) => e.t === 'check').length]).toEqual([60 - 9, 0]);
  });
  it('mon.burrowmaw.surface-ambush (8958): only the nearest visible enemy, and not valid when they cannot be reached', () => {
    const t = field(['MM....B..A', 'MM........'], { M: MAW }).dice([6, 6, 'AI Step 1']).free().start('M');
    expect(attacks(t)).toEqual(['Bite>B']);
    const far = field(['MM..................A', 'MM...................'], { M: MAW }).free().start('M');
    expect([attacks(far), far.last.filter((e) => e.t === 'check').length]).toEqual([[], 0]);
  });
  it('mon.burrowmaw.bite (8961): 1d12 + 4 piercing', () => {
    const t = field(['MMA', 'MM.'], { M: MAW }).dice([6, 1, 'AI Step 1'], [12, 7, 'Bite']).start('M');
    expect(t.u('A').hp).toBe(49);
  });
  it('mon.burrowmaw.burrow (8964): a Burrow Speed of 7"', () => {
    expect(field(['A..MM', '...MM'], { M: MAW }).u('M').rules.find((r) => r.r === 'sa.burrow')?.v?.x).toBe(7);
  });
  it('mon.burrowmaw.tremorsense (8965): finds an Invisible enemy on the ground', () => {
    const t = field(['MMA', 'MM.'], { M: MAW }, { A: { cond: { invisible: true } } }).free().start('M');
    expect(attacks(t)).toEqual(['Bite>A']);
  });
});

describe('Thought-Eater', () => {
  it('mon.thought-eater (8967): Mind Blast on a 5+ stuns those in the cone, and the activation ends', () => {
    const t = field(['T...A', '....B'], { T: MIND }).dice([6, 5, 'AI Step 1'], [20, 2, 'INT'], [20, 19, 'INT'], [6, 4, 'Mind Blast'], [6, 4, 'Mind Blast'], [6, 4, 'Mind Blast']).start('T');
    expect([t.u('A').hp + t.u('B').hp, Number(has(t, 'A', 'stunned')) + Number(has(t, 'B', 'stunned'))]).toEqual([108, 1]);
    expect([attacks(t), t.left]).toEqual([[], 0]);
  });
  it('mon.thought-eater.mind-blast (8976): INT Check for each affected enemy, 3d6 psychic and Stunned on a failure, and only on 5+', () => {
    const pass = field(['T...A'], { T: MIND }).dice([6, 6, 'AI Step 1'], [20, 19, 'INT']).start('T');
    expect([pass.u('A').hp, has(pass, 'A', 'stunned'), pass.left]).toEqual([60, false, 0]);
    // On a 4 it is Dominate.
    const no = field(['T...A'], { T: MIND }).dice([6, 4, 'AI Step 1'], [20, 19, 'SPI']).start('T');
    expect([no.u('A').hp, no.left]).toEqual([60, 0]);
  });
  it('mon.thought-eater.dominate (8977): the nearest visible enemy within 12" that is not adjacent: SPI Check, then a walk to their ally and a melee attack', () => {
    const t = field(['T....A...B', '..........'], { T: MIND }, { A: { rec: { items: [{ e: 'wpn.mace', q: 1 }] }, ap: 3 } }).dice([6, 1, 'AI Step 1'], [20, 2, 'SPI']).start('T');
    expect([t.u('A').rules.length, attacks(t)]).toEqual([1, []]);
    t.free().start('A');
    expect(at(t, 'A')).toEqual([8, 0]);
    expect(attacks(t).map((x) => x.split('>')[1])).toEqual(['B']);
    expect([t.u('A').rules.length, t.ask?.title]).toEqual([0, 'idle']);
  });
  it('mon.thought-eater.dominate (8977): an adjacent enemy is passed over, one beyond 12" is no target, and a success changes nothing', () => {
    const t = field(['TB....A'], { T: MIND }).dice([6, 1, 'AI Step 1'], [20, 2, 'SPI']).start('T');
    expect([t.u('A').rules.length, t.u('B').rules.length]).toEqual([1, 0]);
    const ok = field(['T....A'], { T: MIND }).dice([6, 1, 'AI Step 1'], [20, 19, 'SPI']).start('T');
    expect([ok.u('A').rules.length, attacks(ok)]).toEqual([0, []]);
    const far = field(['T.............A'], { T: MIND }).free().start('T');
    expect(far.last.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('mon.thought-eater.multi-attack (8980): two Tentacles against the nearest visible enemy, not the weaker adjacent one', () => {
    const t = field(['TA.', '.B.'], { T: MIND }, { B: { hp: 5 } }).dice([6, 1, 'AI Step 1'], [8, 2, 'Tentacles'], [20, 19, 'INT'], [8, 2, 'Tentacles'], [20, 19, 'INT']).start('T');
    expect(attacks(t)).toEqual(['Tentacles>A', 'Tentacles>A']);
  });
  it('mon.thought-eater.tentacles (8981): 1d8 psychic, then an INT Check or Sleeping, only after damage', () => {
    const t = field(['TA'], { T: MIND }).dice([6, 1, 'AI Step 1'], [8, 5, 'Tentacles'], [20, 2, 'INT'], [8, 2, 'Tentacles'], [8, 2, 'Tentacles'], [8, 2, 'Tentacles'], [20, 19, 'INT']).start('T');
    expect(t.evs('damage')[0].n).toBe(5);
    expect(t.evs('cond').length + Number(has(t, 'A', 'sleeping'))).toBeGreaterThan(0);
    const no = field(['TA'], { T: MIND }).dice([6, 1, 'AI Step 1'], [8, 1, 'Tentacles'], [8, 1, 'Tentacles']).start('T');
    expect([no.last.filter((e) => e.t === 'check'), no.left]).toEqual([[], 0]);
  });
  it('mon.thought-eater.immune (8984): Immune to Frightened and Silenced', () => {
    expect(takes(field(['A...T'], { T: MIND }), 'T', ['frightened', 'silenced', 'prone'])).toEqual(['prone']);
  });
  it('mon.thought-eater.resistant (8985): half of psychic damage', () => {
    const t = field(['A...T'], { T: MIND });
    expect([burn(t, 'T', 'psychic'), burn(t, 'T', 'fire')]).toEqual([4, 8]);
  });
  it('mon.thought-eater.blindsight (8986): attacks an Invisible enemy beside it', () => {
    const t = field(['TA'], { T: MIND }, { A: { cond: { invisible: true } } }).dice([6, 1, 'AI Step 1']).free().start('T');
    expect(attacks(t)).toEqual(['Tentacles>A', 'Tentacles>A']);
  });
});

describe('Frozen Skeleton', () => {
  it('mon.frozen-skeleton (8990): walks up and cuts with its sword', () => {
    const t = field(['S...A'], { S: SKEL }).dice([6, 4, 'Ice-Rimed']).start('S');
    expect([attacks(t), t.u('A').hp, at(t, 'S'), t.u('S').hp]).toEqual([['Ice-Rimed Sword>A'], 56, [3, 0], 6]);
  });
  it('mon.frozen-skeleton.ice-rimed-sword (8999): 1d6 slashing', () => {
    expect(field(['SA'], { S: SKEL }).dice([6, 5, 'Ice-Rimed']).start('S').u('A').hp).toBe(55);
  });
  it('mon.frozen-skeleton.undead (9002): Immune to Poisoned, Bleeding, Frightened, and Sleeping', () => {
    expect(takes(field(['S...A'], { S: SKEL }), 'S', ['poisoned', 'bleeding', 'frightened', 'sleeping', 'prone'])).toEqual(['prone']);
  });
  it('mon.frozen-skeleton.ice-glide (9003): ignores ice', () => {
    const t = field(['S...A'], { S: SKEL });
    expect(t.u('S').rules.map((r) => r.r)).toContain('sa.ice-glide');
    expect(flag(t.s, 'ignoreTerrain', t.id('S'))).toBe(true);
    expect(flag(field(['SA'], { S: GOB }).s, 'ignoreTerrain', 0)).toBe(false);
  });
  it('mon.frozen-skeleton.immune (9004): no poison damage', () => {
    const t = field(['S...A'], { S: SKEL });
    expect(burn(t, 'S', 'poison')).toBe(0);
  });
  it('mon.frozen-skeleton.vulnerable (9005): more from blunt damage', () => {
    const t = field(['S...A'], { S: { m: SKEL, hp: 40 } });
    expect(burn(t, 'S', 'blunt')).toBeGreaterThan(burn(t, 'S', 'fire'));
  });
});

describe('Snow Goblin', () => {
  it('mon.snow-goblin (9007): hides behind Cover, then slings', () => {
    const t = field(['G.c....A'], { G: GOB }).dice([4, 2, 'Sling'], [4, 1, 'Sling']);
    t.set((s) => { s.units[t.id('G')].sq = t.sq(2, 0); }).start('G');
    expect(attacks(t)).toEqual(['Sling>A']);
    expect(t.u('A').hp).toBe(57);
  });
  it('mon.snow-goblin.lurk (9016): Hides when they meet the conditions, and continues; not in the open', () => {
    const t = field(['G.c....A'], { G: GOB });
    t.set((s) => { s.units[t.id('G')].sq = t.sq(2, 0); }).start('G');
    expect(t.evs('cond').some((e) => e.c === 'hidden') || has(t, 'G', 'hidden') || t.evs('hide').length > 0).toBe(true);
    expect(attacks(t)).toEqual(['Sling>A']);
    const open = field(['G......A'], { G: GOB }).free().start('G');
    expect([has(open, 'G', 'hidden'), attacks(open)]).toEqual([false, ['Sling>A']]);
  });
  it('mon.snow-goblin.frost-knife (9019): 1d4 slashing in melee', () => {
    const t = field(['GA'], { G: GOB }).dice([4, 3, 'Frost Knife']).start('G');
    expect([attacks(t), t.u('A').hp]).toEqual([['Frost Knife>A'], 57]);
  });
  it('mon.snow-goblin.sling (9020): Ranged 8", 1d4 + 1 blunt', () => {
    const t = field(['G.......A'], { G: GOB }).dice([4, 3, 'Sling']).start('G');
    expect([attacks(t), t.u('A').hp, at(t, 'G')]).toEqual([['Sling>A'], 56, [0, 0]]);
  });
  it('mon.snow-goblin.small (9023): Size S', () => { expect(field(['GA'], { G: GOB }).u('G').sz).toBe(0); });
  it('mon.snow-goblin.resistant (9024): half of ice damage', () => {
    const t = field(['G...A'], { G: { m: GOB, hp: 40 } });
    expect([burn(t, 'G', 'ice'), burn(t, 'G', 'fire')]).toEqual([4, 8]);
  });
  it('mon.snow-goblin.darkvision (9025): no Cover from Darkness within 9"', () => {
    const t = field(['G.......A'], { G: GOB }, {}, { dark: true });
    expect(t.u('G').rules.find((r) => r.r === 'sa.darkvision')?.v?.x).toBe(9);
    expect(attacks(t.free().start('G'))).toEqual(['Sling>A']);
  });
});

describe('Ratkin Scavenger', () => {
  it('mon.ratkin-scavenger (9027): the pack closes, knifes with Advantage, and scurries toward Cover', () => {
    const t = field(['R..A.', '..X..', '.....', 'c....'], { R: RAT, X: RAT }).free().start('R');
    expect(attacks(t)).toEqual(['Rusty Knife>A']);
    expect(base(t)).toEqual([2]);
  });
  it('mon.ratkin-scavenger.rusty-knife (9036): 1d4 slashing', () => {
    expect(field(['RA'], { R: RAT }).dice([4, 3, 'Rusty Knife']).start('R').u('A').hp).toBe(57);
  });
  it('mon.ratkin-scavenger.small (9039): Size S', () => { expect(field(['RA'], { R: RAT }).u('R').sz).toBe(0); });
  it('mon.ratkin-scavenger.pack-tactics (9040): Advantage only with another ally in melee distance of the target', () => {
    expect(base(field(['RAX'], { R: RAT, X: RAT }).start('R'))).toEqual([2]);
    expect(base(field(['RA.X'], { R: RAT, X: RAT }).start('R'))).toEqual([1]);
  });
  it('mon.ratkin-scavenger.scurry (9041): after an attack a Shift of 2" toward the nearest Cover, even after moving, and no Reflex Attack', () => {
    const near = field(['.RA....', '.......', '.c.....'], { R: RAT }).start('R');
    expect(at(near, 'R')[1]).toBeGreaterThan(0);
    expect(near.last.filter((e) => e.t === 'attack' && e.reflex)).toEqual([]);
    const moved = field(['R...A', '.....', '.....', 'c....'], { R: RAT }).start('R');
    expect(attacks(moved)).toEqual(['Rusty Knife>A']);
    expect(at(moved, 'R')[1]).toBeGreaterThan(0);
  });
  it('mon.ratkin-scavenger.scurry (9041): goes round a hazard', () => {
    const t = field(['.....', 'ARx.c', '#####'], { R: RAT }).start('R');
    expect(at(t, 'R')).not.toEqual([2, 1]);
  });
  it('mon.ratkin-scavenger.keen-senses (9042): nobody within 9" and LOS stays Hidden', () => {
    const t = field(['R.......A'], { R: RAT });
    expect(takes(t, 'A', ['hidden'])).toEqual([]);
    expect(takes(field(['R.........A'], { R: RAT }), 'A', ['hidden'])).toEqual(['hidden']);
  });
});
