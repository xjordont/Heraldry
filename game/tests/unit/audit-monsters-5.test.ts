// Independent audit of the Bestiary from the Basilisk to the Giant Centipede (8516 to 8690).
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType, Op } from '../../src/engine/types.ts';
import { view } from '../../src/engine/space.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-5'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.ev.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.ev.filter((e) => e.t === 'check').length;
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c), c).toBe(false); } };
const gets = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); };
/** `n` damage of a type, without AV: how much HP it takes. */
const burn = (t: Table, who: string, type: DmgType, n = 10): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const push = (t: Table, who: string, k: 'push' | 'pull', from: string): number => { const was = t.u(who).sq; t.run((g) => { g.push('forced', { u: t.id(who), k, d: 2, from: t.id(from), by: t.id(from), sid: -1 }); }); return Math.abs(t.u(who).sq - was); };
const armed = (e: string, x: Partial<Who> = {}): Partial<Who> => ({ plain: [0, 0, 0, 0], rec: { items: [{ e, q: 1, slot: e.includes('bow') ? 'both' : 'main' }] }, ...x });
let n = 0;
/** Runs a program as `by`, on `tgt`. */
const ops = (t: Table, by: string, l: Op[], tgt: string): void => { const k = `fx.m5.p${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const stat = (m: string): object => { const t = field(['A.......W', '.........', '.........'], { W: m }); const u = t.u('W'); return { hp: u.hp, lvl: u.lvl, sz: u.sz }; };

const BAS = 'mon.basilisk', REV = 'mon.ashen-revenant', GOL = 'mon.iron-golem', LICH = 'mon.lich', KOB = 'mon.kobold', GOB = 'mon.cave-goblin', BAT = 'mon.giant-bat', VF = 'mon.vaultfang', CEN = 'mon.giant-centipede';
/** Damage by somebody, through AV if asked. */
const harm = (t: Table, by: string, who: string, type: DmgType, k: number, noAv = true): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id(by), ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: t.id(by), sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: k, type }], plain: true, noAv }); }); return was - t.u(who).hp; };
const d8 = (why: string, ...v: number[]): [number, number, string][] => v.map((x) => [8, x, why]);
/** Has an enemy 9" and 10" away in Darkness Cover from this Monster? */
const dark = (m: string): boolean[] => [9, 10].map((k) => { const t = field([`W${'.'.repeat(k - 1)}A`], { W: m }, {}, { dark: true }); return view(t.s, t.u('W'), t.u('A')).cover; });
const sword = armed('wpn.longsword');

describe('audit: the stat lines', () => {
  // HP, AV, SPD, and Sz are in the author's tests in part; here every AV and Speed as printed.
  const lines: [string, string, number, number][] = [[BAS, '8516', 2, 4], [REV, '8536', 4, 6], [GOL, '8558', 4, 4], [LICH, '8578', 4, 5], [KOB, '8602', 0, 6], [GOB, '8620', 0, 6], [BAT, '8637', 0, 4], [VF, '8653', 0, 1], [CEN, '8672', 1, 7]];
  for (const [m, l, av, spd] of lines) it(`${m} (${l}): AV ${av} and Speed ${spd}"`, () => {
    const t = field(['A....W..', '........'], { W: m });
    expect(harm(t, 'A', 'W', 'blunt', 6, false)).toBe(6 - av);
    expect(speed(t.s, t.u('W'), 'walk')).toBe(spd * 2);
  });
});

describe('audit: Basilisk', () => {
  it('mon.basilisk.petrifying-gaze (8525): 6" is within, 7" is not', () => {
    const gaze = (rows: string[]): number => checks(field(rows, { W: BAS }).free().start('W'));
    expect([gaze(['A.....WW', '......WW']), gaze(['A......WW', '.......WW'])]).toEqual([1, 0]);
  });
  it('mon.basilisk.petrifying-gaze (8525): of two equally near, the one with the lower current HP', () => {
    const t = field(['A...WW...B', '....WW....'], { W: BAS }, { B: { hp: 12 } }).free().start('W');
    const e = t.ev.find((x) => x.t === 'check')!;
    expect(e.u).toBe(t.id('B'));
  });
  it('mon.basilisk.petrifying-gaze (8525): a hostile Monster fails without a roll, and that is no Critical Failure (527)', () => {
    const t = field(['K...WW', '....WW'], { W: BAS, K: { m: LICH, group: 2 } });
    t.set((s) => { s.groups.forEach((g) => { g.hostileToAll = true; }); });
    t.free().start('W');
    expect([has(t, 'K', 'immobilized'), has(t, 'K', 'stunned')]).toEqual([true, false]);
  });
  it('mon.basilisk.bite (8528): AV counts against piercing', () => {
    const t = field(['AWW', '.WW'], { W: BAS }, { A: { av: 3 } }).dice([20, 15, 'Petrifying'], [12, 7, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(40 - 8);
  });
  it('mon.basilisk.petrifying-blood (8531): Reach is still melee, the blow that defeats them does not count (D-635), and so does each new attack', () => {
    const reach = field(['A.WW', '..WW'], { W: { m: BAS, hp: 1 } }, { A: armed('wpn.spear') }).free().start('A').act('attack:0', 'W');
    expect([reach.u('W').hp <= 0, checks(reach)]).toEqual([true, 0]);
    const far = field(['A.WW', '..WW'], { W: BAS }, { A: armed('wpn.spear') }).free().start('A').act('attack:0', 'W');
    expect(checks(far)).toBe(1);
    const two = field(['AWW', '.WW'], { W: BAS }, { A: { ...sword, ap: 6 } }).start('A').dice([8, 5, 'Longsword'], [20, 15, 'Petrifying'], [8, 5, 'Longsword'], [8, 5, 'Longsword'], [20, 2, 'Petrifying']);
    two.act('attack:0', 'W');
    expect(has(two, 'A', 'slowed')).toBe(false);
    two.act('attack:0', 'W');
    expect([checks(two), has(two, 'A', 'slowed')]).toEqual([2, true]);
  });
  it('mon.basilisk.petrifying-blood (8531): a coated weapon is still one attack, and asks for one Check', () => {
    const t = field(['AWW', '.WW'], { W: BAS }, { A: sword }).start('A');
    ops(t, 'A', [{ op: 'grant', to: 'self', rule: { name: 'Coating', on: [{ at: 'attackDamaged', do: [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }] }] } }], 'A');
    t.dice([8, 7, 'Longsword'], [20, 15, 'Petrifying']).act('attack:0', 'W');
    expect(t.u('W').hp).toBeLessThanOrEqual(48 - 5 - 5);
    expect(checks(t)).toBe(1);
  });
  it('mon.basilisk.resistant (8532): an odd amount rounds down', () => { expect(burn(field(['A..WW', '...WW'], { W: BAS }), 'W', 'poison', 7)).toBe(3); });
  it('mon.basilisk.immune (8533): the Immunity is to Frightened alone', () => { const t = field(['A..WW', '...WW'], { W: BAS }); expect([gets(t, 'W', 'poisoned'), gets(t, 'W', 'stunned'), gets(t, 'W', 'frightened')]).toEqual([true, true, false]); });
  it('mon.basilisk.tremorsense (8534): the gaze finds an Invisible enemy on the ground', () => {
    const t = field(['A...WW', '....WW'], { W: BAS }, { A: { cond: { invisible: true } } }).free().start('W');
    expect(checks(t)).toBeGreaterThan(0);
  });
});

describe('audit: Ashen Revenant', () => {
  it('mon.ashen-revenant.relentless-hunter (8545): two Revenants keep two grudges', () => {
    const t = field(['A.V.B', '.....', '.....', 'C.W.D'], { V: REV, W: REV });
    harm(t, 'B', 'V', 'blunt', 1); harm(t, 'C', 'W', 'blunt', 1); harm(t, 'A', 'W', 'blunt', 1); harm(t, 'D', 'W', 'blunt', 1);
    t.dice([12, 1, 'Grave Cleaver']).start('V').end(); t.dice([12, 1, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>B', 'Grave Cleaver>D']);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): leaves an adjacent enemy to go after one out of reach, and then the activation is over', () => {
    const t = field(['BW...........A'], { W: REV });
    harm(t, 'A', 'W', 'blunt', 1);
    t.dice().start('W');
    expect([at(t, 'W'), attacks(t)]).toEqual([[7, 0], []]);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): Immobilized beside whoever damaged them, they strike that one and not a weaker enemy', () => {
    const t = field(['BWA'], { W: REV }, { B: { hp: 9 } });
    harm(t, 'A', 'W', 'blunt', 1);
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'immobilized'); });
    t.dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>A']);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): whoever damaged them and is Invisible is no legal target', () => {
    const t = field(['A.........W..B'], { W: REV });
    harm(t, 'A', 'W', 'blunt', 1);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'invisible'); });
    t.dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>B']);
  });
  it('mon.ashen-revenant.grave-cleaver (8548): AV counts against slashing', () => {
    const t = field(['AW'], { W: REV }, { A: { av: 3 } }).dice([12, 5, 'Grave Cleaver']).start('W');
    expect(t.u('A').hp).toBe(40 - 8);
  });
  it('mon.ashen-revenant.undead (8551): no other condition is kept out', () => { const t = field(['A..W'], { W: REV }); expect([gets(t, 'W', 'stunned'), gets(t, 'W', 'burning'), gets(t, 'W', 'weakened')]).toEqual([true, true, true]); });
  it('mon.ashen-revenant.vengeful-rise (8552): felled from afar they stay at 1 HP, with nobody to strike', () => {
    const t = field(['A...W'], { W: REV }).dice();
    harm(t, 'A', 'W', 'holy', 100);
    expect([t.u('W').hp, t.u('W').at, attacks(t)]).toEqual([1, 'in', []]);
    harm(t, 'A', 'W', 'holy', 1);
    expect(t.u('W').at).not.toBe('in');
  });
  it('mon.ashen-revenant.vengeful-rise (8552): HP loss brings it on too, and each Revenant has their own', () => {
    const t = field(['AW.', '.V.'], { W: REV, V: REV }).free();
    ops(t, 'A', [{ op: 'lose', to: 'tgt', roll: '99' }], 'W'); ops(t, 'A', [{ op: 'lose', to: 'tgt', roll: '99' }], 'V');
    expect([t.u('W').hp, t.u('V').hp, attacks(t).length]).toEqual([1, 1, 2]);
  });
  it('mon.ashen-revenant.immune (8553): the poison Immunity is not shared by acid, nor Silenced by Cursed', () => { const t = field(['A..W'], { W: REV }); expect([burn(t, 'W', 'acid'), burn(t, 'W', 'poison'), gets(t, 'W', 'cursed'), gets(t, 'W', 'silenced')]).toEqual([10, 0, true, false]); });
  it('mon.ashen-revenant.vulnerable (8554): doubled after AV, which holy damage does not meet', () => { expect(harm(field(['A..W'], { W: REV }), 'A', 'W', 'holy', 7, false)).toBe(14); });
  it('mon.ashen-revenant.resistant (8555): fire halves, rounded down, and lightning does not', () => { const t = field(['A..W'], { W: REV }); expect([burn(t, 'W', 'fire', 9), burn(t, 'W', 'lightning', 9)]).toEqual([4, 9]); });
  it('mon.ashen-revenant.darkvision (8556): no Cover from Darkness at 9", and Cover at 10" (7732)', () => { expect(dark(REV)).toEqual([false, true]); });
});

describe('audit: Iron Golem', () => {
  const rows = ['AGG', 'BGG'];
  it('mon.iron-golem.multi-attack (8567): one after the other, and each a separate source for a Dodge', () => {
    const t = field(['AGG', '.GG'], { G: GOL }).say('react.dodge', 'yes').dice([10, 4, 'Iron Slam'], [20, 19, 'Dodge'], [10, 6, 'Iron Slam']).start('G');
    expect([t.u('A').hp, attacks(t).length]).toEqual([34, 2]);
  });
  it('mon.iron-golem.iron-slam (8568): the Engaged enemy with the lowest current HP', () => {
    const t = field(rows, { G: GOL }, { B: { hp: 30 } }).dice([10, 3, 'Iron Slam'], [10, 3, 'Iron Slam']).start('G');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([40, 24]);
  });
  it('mon.iron-golem.construct (8571): Burning is not among the five', () => { const t = field(rows, { G: GOL }); expect([gets(t, 'G', 'burning'), gets(t, 'G', 'weakened')]).toEqual([true, false]); });
  it('mon.iron-golem.unyielding-form (8572): a Slide is not named, so it moves them (R-167)', () => {
    const t = field(['A.GG....', '..GG....'], { G: GOL }), was = t.u('G').sq;
    ops(t, 'A', [{ op: 'slide', to: 'tgt', d: 2, from: 'self' }], 'G');
    expect(t.u('G').sq).not.toBe(was);
  });
  it('mon.iron-golem.immutable (8573): a sword is halved after AV, and fire and arcane are not', () => {
    const t = field(rows, { G: GOL });
    expect([harm(t, 'A', 'G', 'slashing', 14, false), burn(t, 'G', 'arcane'), burn(t, 'G', 'fire')]).toEqual([5, 10, 10]);
  });
  it('mon.iron-golem.tireless (8574): Stunned and Slowed by a Power leave no shaken Monster either', () => {
    const t = field(rows, { G: GOL });
    ops(t, 'A', [{ op: 'cond', to: 'tgt', c: 'slowed' }, { op: 'cond', to: 'tgt', c: 'stunned' }], 'G');
    expect(t.u('G').cond).toEqual([]);
    expect(speed(t.s, t.u('G'), 'walk')).toBe(8);
  });
  it('mon.iron-golem.immune (8575): holy and acid still hurt', () => { const t = field(rows, { G: GOL }); expect([burn(t, 'G', 'holy'), burn(t, 'G', 'acid'), burn(t, 'G', 'psychic')]).toEqual([10, 10, 0]); });
  it('mon.iron-golem.siege-monster (8576): a combatant is no object', () => {
    const t = field(rows, { G: GOL });
    ops(t, 'G', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt', noDodge: true }], 'A');
    expect(t.u('A').hp).toBe(33);
  });
});

describe('audit: Lich', () => {
  it('mon.lich.soul-blast (8587): 18" and 4" more reach an enemy 22" away, and none at 23"', () => {
    const go = (k: number): number => { const t = field([`W${'.'.repeat(k - 1)}A...`, '.'.repeat(k + 4)], { W: LICH }).dice([6, 6, 'AI Step 1'], ...(k > 22 ? [] : [[20, 3, 'Soul Blast'] as [number, number, string], ...d8('Soul Blast', 2, 2, 2, 2, 2)])).start('W'); if (k === 22) expect(t.left).toBe(0); return 40 - t.u('A').hp; };
    expect([go(22), go(23)]).toEqual([10, 0]);
  });
  it('mon.lich.soul-blast (8587): an ally who stands between two enemies is affected as well', () => {
    const t = field(['W............', '.............', '.........AKB.'], { W: LICH, K: { m: CEN } }, {});
    t.dice([6, 5, 'AI Step 1'], [20, 15, 'Soul Blast'], [20, 15, 'Soul Blast'], ...d8('Soul Blast', 2, 2, 2, 2, 2));
    // Every area that covers both covers the ally between them, who fails without a roll (527) and suffers all 10.
    t.start('W');
    expect([t.u('A').hp, t.u('B').hp, t.u('K').hp]).toEqual([35, 35, 5]);
  });
  it('mon.lich.grave-bolt (8588): the printed 18" extends perception for this step (7665), and 19" is too far', () => {
    const t = field([`W${'.'.repeat(17)}A`], { W: LICH }).dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 2, 3, 4)).start('W');
    expect(t.u('A').hp).toBe(27);
    const far = field([`W${'.'.repeat(18)}A`], { W: LICH }).dice([6, 1, 'AI Step 1']).start('W');
    expect(far.u('A').hp).toBe(40);
  });
  it('mon.lich.withering-touch (8591): nothing for an enemy 3" away, and the 1d6 is not rolled for other damage of theirs', () => {
    const t = field(['W..A'], { W: LICH }).dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 1, 1, 1)).start('W');
    expect([t.u('A').hp, t.left, has(t, 'A', 'cursed')]).toEqual([33, 0, false]);
    const r = field(['W..A'], { W: LICH }).dice();
    ops(r, 'W', [{ op: 'attack', who: 'self', at: 'tgt' }], 'A');
    expect(attacks(r)).toEqual([]);
  });
  it('mon.lich.fly (8594): in the air when they must close in', () => {
    const t = field([`W${'.'.repeat(11)}A`, '.'.repeat(13)], { W: LICH }).dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 1, 1, 1)).start('W');
    expect(at(t, 'W')).toEqual([0, 0]);
    expect(speed(t.s, t.u('W'), 'fly')).toBe(12);
  });
  it('mon.lich.undead (8595): not Immune to Silenced, as the Revenant is', () => { const t = field(['A..W'], { W: LICH }); expect([gets(t, 'W', 'silenced'), gets(t, 'W', 'sleeping')]).toEqual([true, false]); });
  it('mon.lich.resistant (8596): not fire, nor lightning', () => { const t = field(['A..W'], { W: LICH }); expect([burn(t, 'W', 'fire'), burn(t, 'W', 'lightning'), burn(t, 'W', 'necrotic', 5)]).toEqual([10, 10, 2]); });
  it('mon.lich.vulnerable (8597): 7 holy are 14', () => { expect(harm(field(['A..W'], { W: LICH }), 'A', 'W', 'holy', 7, false)).toBe(14); });
  it('mon.lich.darkvision (8598): no Cover from Darkness at 9", and Cover at 10" (7732)', () => { expect(dark(LICH)).toEqual([false, true]); });
});

describe('audit: Kobold, Cave Goblin, and Giant Bat', () => {
  it('mon.kobold.mining-pick (8611): AV counts, and Engaged they do not sling', () => {
    const t = field(['AK'], { K: KOB }, { A: { av: 1 } }).dice([4, 3, 'Mining Pick']).start('K');
    expect([t.u('A').hp, attacks(t)]).toEqual([38, ['Mining Pick>A']]);
  });
  it('mon.kobold.sling (8612): 7" away they step up first', () => {
    const t = field(['A......K'], { K: KOB }).dice([4, 2, 'Sling']).start('K');
    expect([t.u('A').hp, at(t, 'K')]).toEqual([37, [6, 0]]);
  });
  it('mon.kobold.small (8615) and mon.cave-goblin.small (8632): one square each', () => { for (const m of [KOB, GOB]) expect(field(['AK'], { K: m }).u('K').sz, m).toBe(0); });
  it('mon.kobold.pack-tactics (8616): another enemy of the Kobold beside the target is no ally', () => {
    const t = field(['KAB'], { K: KOB }).dice([4, 2, 'Mining Pick']).start('K');
    expect([t.u('A').hp, t.left]).toEqual([38, 0]);
  });
  it('mon.kobold.darkvision (8617) and mon.cave-goblin.darkvision (8633): no Cover from Darkness at 9", and Cover at 10" (7732)', () => { expect([dark(KOB), dark(GOB)]).toEqual([[false, true], [false, true]]); });
  it('mon.kobold.nimble (8618) and mon.cave-goblin.nimble (8634): no Shift without an attack, and none without Cover', () => {
    for (const m of [KOB, GOB]) { const t = field(['AK....'], { K: m }).free().start('K'); expect(at(t, 'K'), m).toEqual([1, 0]); expect(attacks(t), m).toHaveLength(1); }
  });
  it('mon.cave-goblin.jagged-spear (8629): no Reach', () => {
    const t = field(['A.G'], { G: GOB }, {}, { dark: true }).dice([6, 3, 'Jagged Spear']).start('G');
    expect([t.u('A').hp, at(t, 'G')]).toEqual([37, [1, 0]]);
  });
  it('mon.cave-goblin.light-aversion (8635): in Darkness one die, and in Light the lower of two', () => {
    const t = field(['AG'], { G: GOB }, {}, { dark: true }).dice([6, 5, 'Jagged Spear']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([35, 0]);
  });
  it('mon.giant-bat.bite (8646): AV counts', () => { expect(field(['ABB', '.BB'], { B: BAT }, { A: { av: 2 } }).dice([6, 5, 'Bite']).start('B').u('A').hp).toBe(37); });
  it('mon.giant-bat.beast (8649) and mon.giant-centipede.beast (8685): Beasts that live', () => { for (const m of [BAT, CEN]) expect(field(['A..BB', '...BB'], { B: m }).u('B').tags, m).toEqual(expect.arrayContaining(['beast', 'living'])); });
  it('mon.giant-bat.fly (8650): over a chasm of enemies and Difficult Terrain at full Speed', () => {
    const t = field(['Addddddd.BB', '.ddddddd.BB'], { B: BAT }).free().start('B');
    expect(attacks(t)).toEqual(['Bite>A']);
  });
  it('mon.giant-bat.echolocation (8651): 9" and no farther in the dark', () => {
    const go = (rows: string[]): number => notes(field(rows, { B: BAT }, { A: { cond: { invisible: true } } }, { dark: true }).free().start('B')).filter((x) => ((x as { tgt?: number }).tgt ?? -1) >= 0).length;
    expect(go(['A........BB', '.........BB'])).toBeGreaterThan(0);
    expect(go(['A.........BB', '..........BB'])).toBe(0);
  });
});

describe('audit: Vaultfang', () => {
  const put = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, on = 'A'): Table => { const t = field(rows, m, h); t.set((s) => { s.units[t.id('V')].sq = s.units[t.id(on)].sq; }); return t; };
  it('mon.vaultfang.plummet (8662): a Dodge does not keep them on the ceiling', () => {
    const t = put(['AV...'], { V: VF }).say('react.dodge', 'yes').dice([6, 4, 'Drop'], [6, 5, 'Drop'], [20, 19, 'Dodge']).start('V');
    expect([t.u('A').hp, t.u('V').at !== 'in']).toEqual([40, true]);
  });
  it('mon.vaultfang.plummet (8662): a Knocked Out Hero directly below is still an enemy (461, 7673)', () => {
    const t = put(['AV...'], { V: VF }, { A: { hp: 0 } }).free().start('V');
    expect([attacks(t), t.u('V').at !== 'in']).toEqual([['Drop>A'], true]);
  });
  it('mon.vaultfang.plummet (8662): an ally below is no enemy, and an enemy beside them is not below', () => {
    const t = put(['KVA..'], { V: VF, K: KOB }, {}, 'K').dice().start('V');
    expect([attacks(t), t.u('V').at, t.u('K').hp]).toEqual([[], 'in', 6]);
  });
  it('mon.vaultfang.ceiling-ambush (8669): one shared square of a Large combatant is enough', () => {
    const t = field(['.LL...V', '.LL....'], { V: VF, L: { m: BAT, group: 2 } }, {});
    t.set((s) => { s.groups.forEach((g) => { g.hostileToAll = true; }); s.units[t.id('V')].sq = t.sq(2, 1); });
    t.free().start('V');
    expect([attacks(t).length, t.u('V').at !== 'in']).toEqual([1, true]);
  });
  it('mon.vaultfang.ceiling-ambush (8669): an Area of Effect at their ground position reaches them', () => {
    const t = field(['A.V.K.'], { V: VF, K: CEN });
    ops(t, 'A', [{ op: 'area', at: 'sq:tgt', shape: { aura: 1 }, hits: 'any' }, { op: 'damage', to: 'area', roll: '3', type: 'fire', noDodge: true }], 'V');
    expect([t.u('V').hp, t.u('K').hp]).toEqual([4, 15]);
  });
  it('mon.vaultfang.drop (8665): AV counts against piercing', () => { expect(put(['AV...'], { V: VF }, { A: { av: 4 } }).dice([6, 2, 'Drop'], [6, 3, 'Drop']).start('V').u('A').hp).toBe(36); });
  it('mon.vaultfang.climb (8668): no movement of their own even with an enemy in sight', () => { const t = field(['A.....V'], { V: VF }).dice().start('V'); expect([at(t, 'V'), speed(t.s, t.u('V'), 'climb')]).toEqual([[6, 0], 2]); });
  it('mon.vaultfang.still-form (8670): walking past within 3" does not wake them, and 4" at the end does not either', () => {
    const t = field(['A..V.......'], { V: { m: VF, asleep: true } })  .start('A').end();
    expect(t.s.groups[0].awake).toBe(true);
    const pass = field(['...........', 'A..........', '...........', '..V........'], { V: { m: VF, asleep: true } }).start('A').move(5, 1).end();
    expect(pass.s.groups[0].awake).toBe(false);
    const four = field(['A...V'], { V: { m: VF, asleep: true } }).start('A').end();
    expect(four.s.groups[0].awake).toBe(false);
  });
});

describe('audit: Giant Centipede', () => {
  it('mon.giant-centipede.venomous-bite (8681): AV counts, and a bite that AV leaves something of still poisons', () => {
    const t = field(['AC'], { C: CEN }, { A: { av: 4 } }).dice([6, 2, 'Venomous Bite'], [20, 2, 'Venom']).start('C');
    expect([t.u('A').hp, has(t, 'A', 'poisoned')]).toEqual([39, true]);
  });
  it('mon.giant-centipede.small (8684): Small, and a Large one would be 2', () => { expect(field(['A.C'], { C: CEN }).u('C').sz).toBe(0); });
  it('mon.giant-centipede.climb (8686): 7", as on foot', () => { const t = field(['A.C'], { C: CEN }); expect(speed(t.s, t.u('C'), 'climb')).toBe(speed(t.s, t.u('C'), 'walk')); });
  it('mon.giant-centipede.venom (8687): a hostile undead is bitten and not Poisoned', () => {
    const t = field(['CR'], { C: CEN, R: { m: REV, group: 2 } });
    t.set((s) => { s.groups.forEach((g) => { g.hostileToAll = true; }); });
    t.free().start('C');
    expect([attacks(t).length > 0, has(t, 'R', 'poisoned')]).toEqual([true, false]);
  });
  it('mon.giant-centipede.tremorsense (8688): 10" away is not felt', () => {
    const go = (k: number): number => notes(field([`A${'.'.repeat(k - 1)}C`], { C: CEN }, { A: { cond: { invisible: true } } }).free().start('C')).filter((x) => ((x as { tgt?: number }).tgt ?? -1) >= 0).length;
    expect(go(9)).toBeGreaterThan(0);
    expect(go(10)).toBe(0);
  });
});

describe('the closer: what was corrected', () => {
  const oil: Op = { op: 'grant', to: 'self', rule: { name: 'Coating', on: [{ at: 'attackDamaged', do: [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }] }] } };
  it('mon.basilisk.petrifying-blood (8531): with a coating, a second attack asks again, once, and so does another attacker', () => {
    const t = field(['AWWB', '.WW.'], { W: BAS }, { A: { ...sword, ap: 6 }, B: sword }).start('A');
    ops(t, 'A', [oil], 'A');
    t.dice([8, 5, 'Longsword'], [20, 15, 'Petrifying'], [8, 5, 'Longsword'], [8, 5, 'Longsword'], [20, 15, 'Petrifying'], [8, 5, 'Longsword'], [20, 2, 'Petrifying']);
    t.act('attack:0', 'W').act('attack:0', 'W').end().start('B').act('attack:0', 'W');
    expect([checks(t), t.left, has(t, 'A', 'slowed'), has(t, 'B', 'slowed')]).toEqual([3, 0, false, true]);
    // 3 swords of 5 less AV 2, and 2 coatings of 5.
    expect(t.u('W').hp).toBe(48 - 9 - 10);
  });
  it('mon.basilisk.petrifying-blood (8531): damage from beside them that is not melee asks for nothing, and a thrown weapon neither', () => {
    const t = field(['AWW', '.WW'], { W: BAS }).dice();
    expect(harm(t, 'A', 'W', 'fire', 5)).toBe(5);
    const d = field(['A..WW', '...WW'], { W: BAS }, { A: armed('wpn.javelin') }).free().start('A').act('attack:0:thrown', 'W');
    expect([checks(t), checks(d), attacks(d).length]).toEqual([0, 0, 1]);
    expect(d.u('W').hp).toBeLessThan(48);
  });
  it('mon.basilisk.petrifying-blood (8531): "a combatant" is a hostile Monster too, which fails without a roll (527)', () => {
    const t = field(['KWW', '.WW'], { W: BAS, K: { m: REV, group: 2 } });
    t.set((s) => { s.groups.forEach((g) => { g.hostileToAll = true; }); });
    t.dice([12, 5, 'Grave Cleaver']).start('K');
    expect([t.u('W').hp, has(t, 'K', 'slowed')]).toEqual([48 - 9, true]);
    t.end().round();
    expect(has(t, 'K', 'slowed')).toBe(false);
  });
  it('mon.basilisk.petrifying-blood (8531): one Sweep through two Basilisks deals damage to each, and each asks', () => {
    const t = field(['WWA', 'WW.', '.VV', '.VV'].map((r) => r.padEnd(4, '.')), { W: BAS, V: BAS }, { A: {} });
    t.set((s) => { s.units[t.id('A')].sq = t.sq(2, 1); });
    t.run((g) => { const src = openSrc(g, { k: 'attack', by: t.id('A'), ent: 'test', name: 'Test', melee: true, types: ['blunt'], tg: [t.id('W'), t.id('V')], aff: [t.id('W'), t.id('V')] }); g.push('harm', { u: t.id('A'), sid: src.id, tg: [t.id('W'), t.id('V')], base: [], flat: [{ n: 6, type: 'blunt' }], plain: true }); });
    expect([t.u('W').hp, t.u('V').hp, checks(t)]).toEqual([44, 44, 2]);
  });

  const over = (rows: string[], x: number, y: number, m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}): Table => { const t = field(rows, { V: VF, ...m }, h); return t.set((s) => { s.units[t.id('V')].sq = t.sq(x, y); }); };
  it('mon.vaultfang.ceiling-ambush (8669): a thrown bomb of 2" reaches them and whoever stands below, each once, and stops at its edge', () => {
    const bomb = (to: number): Table => { const t = over(['H......A..V', '...........'], 7, 0, { H: { hire: 'hire.alchemist' } }); t.start('H').dice([6, 4]).act('ability:hire.alchemist#act.bomb', { at: [to, 0] }); return t; };
    const both = bomb(6);
    expect([both.u('A').hp, both.u('V').hp, both.evs('damage').length]).toEqual([36, 3, 2]);
    expect([bomb(5).u('V').hp, bomb(4).u('V').hp]).toEqual([3, 7]);
  });
  it('mon.vaultfang.ceiling-ambush (8669): an area that spares its own side goes by whose they are', () => {
    const go = (hits: 'enemy' | 'ally', by: string): number => { const t = field(['A.V.K'], { V: VF, K: KOB }); ops(t, by, [{ op: 'area', at: 'sq:tgt', shape: { aura: 1 }, hits }, { op: 'damage', to: 'area', roll: '3', type: 'fire', noDodge: true }], 'V'); return t.u('V').hp; };
    expect([go('enemy', 'A'), go('ally', 'A'), go('enemy', 'K'), go('ally', 'K')]).toEqual([4, 7, 7, 4]);
  });
  it('mon.vaultfang.ceiling-ambush (8669): distance and LOS for an attack go by the ground position', () => {
    const t = field(['A.V', '...'], { V: VF }, { A: sword }).start('A');
    expect(t.no('attack:0', 'V')).not.toBeNull();
    t.move(1, 0);
    expect(t.no('attack:0', 'V')).toBeNull();
    const bow = (rows: string[]): string | null => field(rows, { V: VF }, { A: armed('wpn.shortbow') }).start('A').no('attack:0', 'V');
    expect(bow(['...', 'A.V', '...'])).toBeNull();
    expect(bow(['.#...', 'A#..V', '.#...'])).not.toBeNull();
  });
  it('mon.vaultfang.ceiling-ambush (8669): the marker gives nobody Cover, stops no Push, and a Large enemy may stand under it', () => {
    const cover = (m: string): boolean => { const t = field(['A..V..B'], { V: m }); return view(t.s, t.u('A'), t.u('B')).cover; };
    expect(cover(VF)).toBe(false);
    const t = field(['BA.V...'], { V: VF });
    const was = t.u('A').sq;
    t.run((g) => { g.push('forced', { u: t.id('A'), k: 'push', d: 3, from: t.id('B'), by: t.id('B'), sid: -1 }); });
    expect([t.u('A').sq - was, t.evs('damage').length]).toEqual([3, 0]);
    const l = field(['A.V.BB', '....BB'], { V: VF, B: BAT }).free().start('B');
    expect([at(l, 'V'), l.u('V').at, attacks(l)]).toEqual([[2, 0], 'in', ['Bite>A']]);
  });
  it('mon.vaultfang.ceiling-ambush (8669): beside, straight or diagonal, is not below', () => {
    for (const [x, y] of [[1, 0], [2, 1], [0, 2]] as const) { const t = over(['...V', '.A..', '....'], x, y).dice().start('V'); expect([attacks(t), t.u('V').at]).toEqual([[], 'in']); }
  });
});
