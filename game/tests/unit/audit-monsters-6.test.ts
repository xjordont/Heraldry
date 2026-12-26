// Independent audit of the Bestiary from the Noxcloth to the Deep Elf Priest (8690-8866). Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { dist, view } from '../../src/engine/space.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-6', 'universal-1', 'universal-2'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const steps = (t: Table): (string | undefined)[] => (t.last.filter((e) => e.t === 'ai') as unknown as AiNote[]).filter((n) => n.by === 'step').map((n) => n.name);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const dice = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const lost = (t: Table, who = 'A'): number => 60 - t.u(who).hp;
const give = (t: Table, who: string, ...l: CondName[]): Table => { for (const c of l) t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); return t; };
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const profile = (m: string): number[] => { const u = field(['AW'], { W: m }).u('W'); return [u.hp, u.av, u.spd / 2, u.lvl, u.mon?.cv ?? -1, u.sz]; };
const battle = (t: Table): Table => { t.run((g) => { g.fire('battleStart', { u: -1 }); }); return t; };
const sword: Partial<Who> = { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } };
const bow: Partial<Who> = { plain: [2, 2, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } };

const NOX = 'mon.noxcloth', TROG = 'mon.troglodyte', WIDOW = 'mon.giant-black-widow', JELLY = 'mon.gloomspore-jelly', SHAMAN = 'mon.troglodyte-shaman';
const OOZE = 'mon.vault-ooze', VRYMK = 'mon.vrymk', WARRIOR = 'mon.deep-elf-warrior', PRIEST = 'mon.deep-elf-priest';

describe('stat lines', () => {
  // HP, AV, SPD, LVL, CV, and Sz (S 0, M 1).
  it('audit mon.noxcloth (8690), mon.troglodyte (8708), and mon.giant-black-widow (8729): the stat lines', () => {
    expect([profile(NOX), profile(TROG), profile(WIDOW)]).toEqual([[15, 1, 3, 2, 4, 1], [16, 1, 6, 2, 3, 1], [19, 1, 7, 3, 8, 0]]);
  });
  it('audit mon.gloomspore-jelly (8751), mon.troglodyte-shaman (8771), and mon.vault-ooze (8790): the stat lines', () => {
    expect([profile(JELLY), profile(SHAMAN), profile(OOZE)]).toEqual([[26, 2, 3, 3, 8, 1], [19, 1, 6, 3, 8, 1], [33, 2, 3, 4, 12, 1]]);
  });
  it('audit mon.vrymk (8812), mon.deep-elf-warrior (8834), and mon.deep-elf-priest (8850): the stat lines', () => {
    expect([profile(VRYMK), profile(WARRIOR), profile(PRIEST)]).toEqual([[25, 1, 6, 4, 11, 1], [30, 2, 6, 5, 16, 1], [35, 2, 6, 6, 29, 1]]);
  });
});

describe('Noxcloth', () => {
  it('audit mon.noxcloth.smother (8699) and mon.noxcloth.fly (8705): 6" by air reaches an enemy 7" away over a pit, and not one 8" away', () => {
    const near = field(['A.ooo..N'], { N: NOX }).dice([6, 5, 'Smother'], [6, 3, 'Crush']).start('N');
    expect([at(near, 'N'), lost(near), has(near, 'A', 'blinded')]).toEqual([[1, 0], 4, true]);
    const far = field(['A.......N'], { N: NOX }).dice([6, 5, 'Smother']).start('N');
    expect([at(far, 'N'), attacks(far)]).toEqual([[2, 0], []]);
  });
  it('audit mon.noxcloth.smother (8699): the nearest, not the weakest, and between two equally near the one with fewer HP', () => {
    const t = field(['A...N..B'], { N: NOX }, { A: { hp: 5 } }).dice([6, 4, 'Smother'], [6, 1, 'Crush']).start('N');
    expect(attacks(t)).toEqual(['Crush>B']);
    const tie = field(['A..N..B'], { N: NOX }, { B: { hp: 59 } }).dice([6, 4, 'Smother'], [6, 1, 'Crush']).start('N');
    expect(attacks(tie)).toEqual(['Crush>B']);
  });
  it('audit mon.noxcloth.smother (8699): the end of the round ends Blinded, though the target has not activated, and their activation does not', () => {
    const t = field(['AN'], { N: NOX }).dice([6, 4, 'Smother'], [6, 3, 'Crush']).start('N').end().start('A').end();
    expect(has(t, 'A', 'blinded')).toBe(true);
    expect(has(t.round(), 'A', 'blinded')).toBe(false);
  });
  it('audit mon.noxcloth.smother (8699): one Dodge question for the whole step', () => {
    const t = field(['A..N'], { N: NOX }).dice([6, 4, 'Smother'], [6, 1, 'Crush']).start('N');
    expect(t.asked.filter((a) => JSON.stringify(a).includes('react.dodge'))).toHaveLength(1);
  });
  it('audit mon.noxcloth.crush (8702): AV 2 stops 2 of the blunt damage', () => {
    expect(lost(field(['AN'], { N: NOX }, { A: { av: 2 } }).dice([6, 1, 'Smother'], [6, 5, 'Crush']).start('N'))).toBe(4);
  });
  it('audit mon.noxcloth.blindsight (8706): a Hidden enemy within 9" is a target, and one farther away is not', () => {
    const t = field(['Ac...N'], { N: NOX }, { A: { hidden: true } }).dice([6, 5, 'Smother'], [6, 2, 'Crush']).start('N');
    expect(attacks(t)).toEqual(['Crush>A']);
    const far = field(['Ac........N'], { N: NOX }, { A: { hidden: true } }).free().start('N');
    expect([steps(far), attacks(far)]).toEqual([[], []]);
  });
});

describe('Troglodyte', () => {
  it('audit mon.troglodyte.lurk (8717): not when Engaged, and not with an enemy in LOS within 2"', () => {
    expect(steps(field(['Tc', 'A.'], { T: TROG }).start('T'))).toEqual([]);
    const near = field(['A.cT'], { T: TROG });
    near.set((s) => { s.units[near.id('T')].sq = near.sq(2, 0); });
    expect(steps(near.start('T'))).toEqual([]);
    expect(steps(field(['A..cT'], { T: TROG }).start('T'))).toEqual(['Lurk']);
  });
  it('audit mon.troglodyte.multi-attack (8720): when the first Claw fells the weaker one, the second takes the other', () => {
    const t = field(['ATB'], { T: TROG }, { A: { hp: 2 } }).dice([6, 3, 'Claw'], [6, 4, 'Claw'], [20, 5, 'Injuries'], [6, 3, 'Claw'], [6, 4, 'Claw']).start('T');
    expect(attacks(t)).toEqual(['Claw>A', 'Claw>B']);
  });
  it('audit mon.troglodyte.claw (8721) and mon.troglodyte.light-aversion (8726): in Darkness each base die is rolled once', () => {
    const t = field(['AT'], { T: TROG }, {}, { dark: true }).dice([6, 3, 'Claw'], [6, 5, 'Claw']).start('T');
    expect([dice(t), lost(t), t.left]).toEqual([[1, 1], 10, 0]);
  });
  it('audit mon.troglodyte.light-aversion (8726): a lit area in a dark cave is Light too', () => {
    const t = field(['AT'], { T: TROG }, {}, { dark: true });
    t.run((g) => { g.s.zones.push({ id: 900, name: 'Lamp', own: -1, cells: [t.sq(1, 0)], light: true, until: { t: 'adventure' } } as never); });
    expect(dice(t.start('T'))).toEqual([2, 2]);
  });
  it('audit mon.troglodyte.darkvision (8727): in the dark they find an enemy 9" away', () => {
    const t = field(['A........T'], { T: TROG }, {}, { dark: true }).start('T');
    expect(at(t, 'T')).toEqual([3, 0]);
  });
  it('audit mon.troglodyte.stench (8724): an Aura 1" does not hold the diagonal square (735), and a Hero who walks in is not asked', () => {
    const diag = field(['A.', '.T'], { T: TROG }).start('A');
    expect(checks(diag)).toBe(0);
    const t = field(['A..T'], { T: TROG }).start('A').move(2, 0);
    expect([checks(t), has(t, 'A', 'poisoned')]).toEqual([0, false]);
  });
  it('audit mon.troglodyte.stench (8724): Poisoned [d4], gained in this activation, bites at the end of the next one (1944)', () => {
    const t = field(['AT'], { T: TROG }).dice([20, 3, 'Stench']).start('A').end();
    expect([lost(t), has(t, 'A', 'poisoned')]).toEqual([0, true]);
    t.round().dice([20, 19, 'Stench']).start('A').dice([4, 3, '']).end();
    expect([lost(t), has(t, 'A', 'poisoned')]).toEqual([3, false]);
  });
  it('audit mon.troglodyte.resistant (8725): half of 9 poison, rounded down, and all of 9 fire', () => {
    const t = field(['A...T'], { T: TROG });
    expect([harm(t, 'T', 9, 'poison'), harm(t, 'T', 9, 'fire')]).toEqual([4, 9]);
  });
});

describe('Giant Black Widow', () => {
  it('audit mon.giant-black-widow.web (8738): exactly 8" is within, 9" is not', () => {
    const t = field(['A.......W'], { W: WIDOW }).dice([6, 4, 'Web'], [8, 3, 'Bite'], [20, 19, 'Lethal']).start('W');
    expect([has(t, 'A', 'immobilized'), at(t, 'W')]).toEqual([true, [1, 0]]);
    const far = field(['A........W'], { W: WIDOW }).free().start('W');
    expect(has(far, 'A', 'immobilized')).toBe(false);
  });
  it('audit mon.giant-black-widow.web (8738): it is no attack: a Dodge answers it, and the Bite comes all the same', () => {
    const t = field(['A...W'], { W: WIDOW }).say('react.dodge', 'yes').dice([6, 4, 'Web'], [20, 19, ''], [8, 3, 'Bite'], [20, 19, 'Lethal']).start('W');
    expect([has(t, 'A', 'immobilized'), lost(t)]).toEqual([false, 4]);
  });
  it('audit mon.giant-black-widow.web (8738): Immobilized is not over at the end of the round when they have not activated', () => {
    const t = field(['A...W'], { W: WIDOW }).dice([6, 4, 'Web'], [8, 3, 'Bite'], [20, 19, 'Lethal']).start('W').end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A');
    expect(t.no('move', [0, 1])).toBeTruthy();
    expect(has(t.end(), 'A', 'immobilized')).toBe(false);
  });
  it('audit mon.giant-black-widow.lethal-venom (8747) and mon.giant-black-widow.bite (8741): a pass prevents it, and [d6] replaces a [d4]', () => {
    const ok = field(['AW'], { W: WIDOW }).dice([6, 1, 'Web'], [8, 7, 'Bite'], [20, 19, 'Lethal']).start('W');
    expect([lost(ok), has(ok, 'A', 'poisoned')]).toEqual([8, false]);
    const t = field(['AW'], { W: WIDOW }, { A: { cond: { poisoned: 4 } } }).dice([6, 1, 'Web'], [8, 3, 'Bite'], [20, 2, 'Lethal']).start('W');
    expect(t.u('A').cond.filter((c) => c.c === 'poisoned').map((c) => c.d)).toEqual([6]);
  });
  it('audit mon.giant-black-widow.small (8744), mon.giant-black-widow.beast (8745), and mon.giant-black-widow.resistant (8748): Small, a beast, and half of 7 poison', () => {
    const t = field(['A...W'], { W: WIDOW });
    expect([t.u('W').sz, t.u('W').tags.includes('beast'), harm(t, 'W', 7, 'poison'), harm(t, 'W', 7, 'piercing')]).toEqual([0, true, 3, 7]);
  });
  it('audit mon.giant-black-widow.climb (8746): up a wall 3" high at full Speed, without a Check', () => {
    const t = field(['A3..W'], { W: WIDOW }).dice([6, 1, 'Web'], [8, 3, 'Bite'], [20, 19, 'Lethal']).start('W');
    expect([attacks(t), t.last.filter((e) => e.t === 'check').length]).toEqual([['Bite>A'], 1]);
  });
  it('audit mon.giant-black-widow.tremorsense (8749): a Hidden enemy on the same ground is bitten at 5", and at 10" they find nobody', () => {
    const t = field(['.c....W', 'A'], { W: WIDOW }, { A: { hidden: true } });
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 0); }).dice([6, 4, 'Web'], [8, 3, 'Bite'], [20, 19, 'Lethal']).start('W');
    expect([has(t, 'A', 'immobilized'), attacks(t)]).toEqual([true, ['Bite>A']]);
    expect(attacks(field(['Ac........W'], { W: WIDOW }, { A: { hidden: true } }).free().start('W'))).toEqual([]);
  });
});

describe('Gloomspore Jelly', () => {
  it('audit mon.gloomspore-jelly.spore-burst (8765): two squares across and one down is 2.5", so outside', () => {
    const t = field(['J...', '.BA.', '....'], { J: JELLY }).dice([20, 2, 'Spore']);
    harm(t, 'J', 40, 'arcane');
    expect([has(t, 'A', 'sleeping'), has(t, 'B', 'sleeping'), t.left]).toEqual([false, true, 0]);
  });
  it('audit mon.gloomspore-jelly.spore-burst (8765) and mon.gloomspore-jelly.immune (8766): another jelly beside them does not sleep, and no Acid Blood follows the blow that defeats it (D-635)', () => {
    const t = field(['AJK'], { J: { m: JELLY, hp: 3 }, K: JELLY }, { A: sword }).start('A').dice([10, 8, 'Longsword'], [20, 3, 'Spore']).act('attack:0', 'J');
    expect([t.u('J').hp <= 0, has(t, 'K', 'sleeping'), t.evs('cond').some((e) => e.c === 'sleeping' && e.u === t.id('A')), has(t, 'A', 'sleeping'), has(t, 'A', 'prone'), t.left]).toEqual([true, false, true, true, true, 0]);
    expect(lost(t)).toBe(0);
  });
  it('audit mon.gloomspore-jelly.acid-blood (8768): nothing for an arrow, and nothing when AV stops the blow', () => {
    const shot = field(['A....J'], { J: JELLY }, { A: bow }).start('A').dice([6, 5, 'Shortbow']).act('attack:0', 'J');
    expect([lost(shot), shot.u('J').hp < 26, shot.left]).toEqual([0, true, 0]);
    const none = field(['AJ'], { J: { m: JELLY, av: 30 } }, { A: sword }).start('A').dice([10, 5, 'Longsword']).act('attack:0', 'J');
    expect([lost(none), none.left]).toEqual([0, 0]);
  });
  it('audit mon.gloomspore-jelly.vulnerable (8767): 4 fire is 8, and 4 acid is 4', () => {
    const t = field(['A...J'], { J: JELLY });
    expect([harm(t, 'J', 4, 'fire'), harm(t, 'J', 4, 'acid')]).toEqual([8, 4]);
  });
  it('audit mon.gloomspore-jelly.pseudopod (8760): acid passes AV', () => {
    expect(lost(field(['AJ'], { J: JELLY }, { A: { av: 5 } }).dice([6, 5, 'Pseudopod']).start('J'))).toBe(8);
  });
  it('audit mon.gloomspore-jelly.climb (8763): 3" of Speed takes them up 2" and on, without a Check', () => {
    const t = field(['A2.J'], { J: JELLY }).start('J');
    expect(checks(t)).toBe(0);
    expect(at(t, 'J')[0]).toBeLessThan(3);
  });
  it('audit mon.gloomspore-jelly.ooze (8764): a poison, a wound, and a fright do nothing, and Slowed works', () => {
    const t = give(field(['A...J'], { J: JELLY }), 'J', 'poisoned', 'bleeding', 'frightened', 'slowed');
    expect(t.u('J').cond.map((c) => c.c)).toEqual(['slowed']);
  });
  it('audit mon.gloomspore-jelly.blindsight (8769): an Invisible enemy 4" away is found', () => {
    const t = field(['A...J'], { J: JELLY }, { A: { cond: { invisible: true } } }).dice([6, 2, 'Pseudopod']).start('J');
    expect([attacks(t), dice(t)]).toEqual([['Pseudopod>A'], [1]]);
  });
});

describe('Troglodyte Shaman', () => {
  it('audit mon.troglodyte-shaman.debilitating-hex (8780): beyond 8" the step is not used: they come closer and fire a plain Hex Bolt', () => {
    const t = field(['A.........S'], { S: SHAMAN }).dice([8, 4, 'Hex Bolt'], [8, 4, 'Hex Bolt']).start('S');
    expect([steps(t), attacks(t), t.u('A').rules, at(t, 'S')]).toEqual([[], ['Hex Bolt>A'], [], [8, 0]]);
  });
  it('audit mon.troglodyte-shaman.debilitating-hex (8780): two Shamans, one Disadvantage, and both are gone after that attack', () => {
    const t = field(['AK.S.R'], { S: SHAMAN, R: SHAMAN, K: { m: JELLY, hp: 26 } }, { A: { ...sword, ap: 3 } }, { dark: false });
    t.free().start('S').end().start('R').end();
    expect(t.u('A').hp).toBeLessThan(60);
    t.start('A').act('attack:0', 'K');
    expect(dice(t)[0]).toBe(2);
    expect(t.u('A').rules.filter((x) => x.r.includes('debilitating'))).toEqual([]);
  });
  it('audit mon.troglodyte-shaman.debilitating-hex (8780): a ranged attack is the next attack as well', () => {
    const t = field(['A.....S'], { S: SHAMAN }, { A: bow }).dice([8, 4, 'Hex Bolt'], [8, 4, 'Hex Bolt']).start('S').end().start('A').free().act('attack:0', 'S');
    expect([dice(t)[0], t.u('A').rules]).toEqual([2, []]);
  });
  it('audit mon.troglodyte-shaman.bone-club (8783): Engaged, they never use the Hex Bolt, and in the dark roll one die', () => {
    const t = field(['AS'], { S: SHAMAN }, {}, { dark: true }).dice([6, 5, 'Bone Club']).start('S');
    expect([attacks(t), lost(t), t.left]).toEqual([['Bone Club>A'], 7, 0]);
  });
  it('audit mon.troglodyte-shaman.hex-bolt (8784) and mon.troglodyte-shaman.light-aversion (8788): the lower of two dice in Light, and poison passes AV', () => {
    const t = field(['A....S'], { S: SHAMAN }, { A: { av: 4 } }).dice([8, 7, 'Hex Bolt'], [8, 3, 'Hex Bolt']).start('S');
    expect([lost(t), dice(t)]).toEqual([4, [2]]);
  });
  it('audit mon.troglodyte-shaman.darkvision (8787): Darkness gives an enemy within 9" no Cover from the Hex Bolt', () => {
    const t = field(['A......S'], { S: SHAMAN }, {}, { dark: true }).dice([8, 7, 'Hex Bolt']).start('S');
    expect([lost(t), dice(t)]).toEqual([8, [1]]);
  });
});

describe('Vault Ooze', () => {
  it('audit mon.vault-ooze.transparent (8807) and mon.vault-ooze.creep-and-engulf (8799): still Hidden after closing in, so the Pseudopod has Advantage, and then they are seen', () => {
    const t = battle(field(['A...V'], { V: OOZE })).dice([8, 3, 'Pseudopod'], [8, 6, 'Pseudopod']).start('V');
    expect([lost(t), dice(t), has(t, 'V', 'hidden'), t.u('A').at]).toEqual([8, [2], false, 'swallowed']);
  });
  it('audit mon.vault-ooze.transparent (8807): a failed Spot does not reveal them, nor does AV or an immunity that stops all damage', () => {
    const t = battle(field(['A...V'], { V: OOZE })).start('A').dice([20, 2, '']).act('spot', 'V').end();
    expect(has(t, 'V', 'hidden')).toBe(true);
    expect([harm(t, 'V', 5, 'poison'), has(t, 'V', 'hidden')]).toEqual([0, true]);
  });
  it('audit mon.vault-ooze.transparent (8807): nobody can aim at them while they are Hidden, even beside them', () => {
    const t = battle(field(['AV'], { V: OOZE }, { A: sword })).start('A');
    expect(t.no('attack:0', 'V')).toBeTruthy();
  });
  it('audit mon.vault-ooze.engulf (8806): the acid comes at the end of each round, past AV', () => {
    const t = field(['AV'], { V: OOZE }, { A: { av: 5 } }).dice([8, 4, 'Pseudopod']).start('V').end().dice([6, 5, '']).round().dice([6, 2, '']).round();
    expect([lost(t), t.u('A').at, t.left]).toEqual([13, 'swallowed', 0]);
  });
  it('audit mon.vault-ooze.engulf (8806): 1 AP and a STR or DEX Check lets them out Prone beside the ooze, and then no more acid', () => {
    const t = field(['AV'], { V: OOZE }, { A: { ap: 3 } }).dice([8, 4, 'Pseudopod']).start('V').end().start('A');
    const out = legal.actions(t.s, t.id('A')).find((x) => x.id.includes('escape'));
    expect(out).toBeTruthy();
    t.dice([20, 19, ''], [3, 1, 'returns']).act(out!.id);
    expect([t.u('A').at, has(t, 'A', 'prone'), t.u('A').ap]).toEqual(['in', true, 2]);
    expect(lost(t.end().round())).toBe(6);
  });
  it('audit mon.vault-ooze.engulf (8806): the death of the ooze lets them out, Prone', () => {
    const t = field(['AV..B'], { V: OOZE }).dice([8, 4, 'Pseudopod']).start('V').end();
    t.dice([3, 1, 'returns']);
    harm(t, 'V', 40, 'arcane');
    expect([t.u('A').at, has(t, 'A', 'prone')]).toEqual(['in', true]);
  });
  it('audit mon.vault-ooze.engulf (8806): each ooze holds one of its own', () => {
    const t = field(['AV....WB'], { V: OOZE, W: OOZE }).dice([8, 4, 'Pseudopod'], [8, 4, 'Pseudopod']).start('V').end().start('W');
    expect([t.u('A').at, t.u('B').at]).toEqual(['swallowed', 'swallowed']);
  });
  it('audit mon.vault-ooze.pseudopod (8802) and mon.vault-ooze.creep-and-engulf (8799): at SPD 3" they reach 4", and from 5" they only come closer', () => {
    const t = field(['A...V'], { V: OOZE }, { A: { av: 9 } }).dice([8, 5, 'Pseudopod']).start('V');
    expect(lost(t)).toBe(7);
    const far = field(['A....V'], { V: OOZE }).dice().start('V');
    expect([attacks(far), at(far, 'V')]).toEqual([[], [2, 0]]);
  });
  it('audit mon.vault-ooze.ooze (8805), mon.vault-ooze.immune (8808), and mon.vault-ooze.blindsight (8810): Difficult Terrain costs nothing more, nothing poisons them, and a Hidden enemy is found', () => {
    const t = give(field(['AcddV'], { V: OOZE }, { A: { hidden: true } }), 'V', 'poisoned', 'bleeding', 'frightened', 'sleeping');
    expect([t.u('V').cond, harm(t, 'V', 9, 'psychic'), harm(t, 'V', 9, 'poison'), harm(t, 'V', 3, 'fire')]).toEqual([[], 0, 0, 3]);
    expect(attacks(t.dice([8, 2, 'Pseudopod']).start('V'))).toEqual(['Pseudopod>A']);
  });
  it('audit mon.vault-ooze.acid-blood (8809): two blows, two dice', () => {
    const t = field(['AV'], { V: OOZE }, { A: { ...sword, ap: 3 } }).start('A').dice([10, 5, 'Longsword'], [4, 2, '']).act('attack:0', 'V').dice([10, 5, 'Longsword'], [10, 6, 'Longsword'], [4, 3, '']);
    t.free().act('attack:0', 'V');
    expect(t.evs('damage').filter((e) => e.type === 'acid')).toHaveLength(2);
  });
});

describe('Vrymk', () => {
  it('audit mon.vrymk.lurk (8821) and mon.vrymk.ambush-from-stone (8822): the round after a Lurk, the Ambush, with two dice for each attack in the dark', () => {
    const t = field(['A....Y'], { Y: { m: VRYMK, hidden: true } }, {}, { dark: true }).dice([6, 3, 'Tentacles'], [6, 5, 'Tentacles'], [4, 1, 'Beak'], [4, 2, 'Beak']).start('Y');
    expect([steps(t), dice(t), lost(t), t.left]).toEqual([['Ambush from Stone'], [2, 2], 9, 0]);
  });
  it('audit mon.vrymk.ambush-from-stone (8822): the nearest, though another is weaker', () => {
    const t = field(['A.....Y...B'], { Y: { m: VRYMK, hidden: true } }, { A: { hp: 4 } }).free().start('Y');
    expect(attacks(t)).toEqual(['Tentacles>B', 'Beak>B']);
  });
  it('audit mon.vrymk.ambush-from-stone (8822): it lasts for that activation only', () => {
    const t = field(['A....Y'], { Y: { m: VRYMK, hidden: true } }, {}, { dark: true }).free().start('Y').end().round().start('Y');
    expect([steps(t), dice(t)]).toEqual([[], [1, 1]]);
  });
  it('audit mon.vrymk.multi-attack (8825), mon.vrymk.tentacles (8826), and mon.vrymk.beak (8827): AV counts against each, and the Beak takes the next when the first falls', () => {
    const t = field(['AY'], { Y: VRYMK }, { A: { av: 2 } }, { dark: true }).dice([6, 4, 'Tentacles'], [4, 3, 'Beak']).start('Y');
    expect(lost(t)).toBe(5);
    expect(attacks(field(['AYB'], { Y: VRYMK }, { A: { hp: 1 } }, { dark: true }).dice([6, 4, 'Tentacles'], [20, 5, 'Injuries'], [4, 3, 'Beak']).start('Y'))).toEqual(['Tentacles>A', 'Beak>B']);
  });
  it('audit mon.vrymk.climb (8830) and mon.vrymk.light-aversion (8832): over a rise without a Check, and two dice in Light', () => {
    const t = field(['A2..Y'], { Y: VRYMK }).start('Y');
    expect([checks(t), attacks(t), dice(t)]).toEqual([0, ['Tentacles>A', 'Beak>A'], [2, 2]]);
  });
  it('audit mon.vrymk.tremorsense (8831): a Hidden enemy 5" away is attacked', () => {
    expect(attacks(field(['Ac...Y'], { Y: VRYMK }, { A: { hidden: true } }).free().start('Y'))).toEqual(['Tentacles>A', 'Beak>A']);
  });
});

describe('Deep Elf Warrior', () => {
  it('audit mon.deep-elf-warrior.hand-crossbow (8844): 8" from the target without a step, and Engaged never', () => {
    const t = field(['A.......E'], { E: WARRIOR }).dice([6, 4, 'Hand Crossbow'], [20, 19, 'Hand Crossbow']).start('E');
    expect([at(t, 'E'), lost(t)]).toEqual([[8, 0], 7]);
    expect(attacks(field(['AE'], { E: WARRIOR }).free().start('E'))).toEqual(['Shortsword>A']);
  });
  it('audit mon.deep-elf-warrior.shortsword (8843): AV 3 leaves 4 of 7', () => {
    expect(lost(field(['AE'], { E: WARRIOR }, { A: { av: 3 } }).dice([8, 3, 'Shortsword']).start('E'))).toBe(4);
  });
  it('audit mon.deep-elf-warrior.evasive (8848): the lower die of a melee attack counts, and an arrow has one die', () => {
    const t = field(['AE'], { E: WARRIOR }, { A: sword }).start('A').dice([10, 8, 'Longsword'], [10, 3, 'Longsword']).act('attack:0', 'E');
    // 3 + STR 3 - AV 2.
    expect(t.u('E').hp).toBe(26);
    const shot = field(['A.....E'], { E: WARRIOR }, { A: bow }).start('A').dice([6, 5, 'Shortbow']).act('attack:0', 'E');
    expect(dice(shot)).toEqual([1]);
  });
  it('audit mon.deep-elf-warrior.superior-darkvision (8847): magical Darkness gives no Cover within 9", and a Shaman with Darkvision meets it', () => {
    const go = (m: string): Table => { const t = field(['A......E'], { E: m }); t.run((g) => { g.s.zones.push({ id: 900, name: 'Gloom', own: -1, cells: [t.sq(0, 0)], dark: 'magical', until: { k: 'adventure' } } as never); }); return t; };
    const cover = (t: Table): boolean => !!view(t.s, t.u('E'), t.u('A'), 999, true).cover;
    expect([cover(go(WARRIOR)), cover(go(SHAMAN))]).toEqual([false, true]);
  });
});

describe('Deep Elf Priest', () => {
  it('audit mon.deep-elf-priest.umbral-veil (8859): of the places in reach, one that takes in both enemies', () => {
    // Only the d6 is scripted, so the seeded tables that roll 4+ are the ones that count.
    let seen = 0;
    for (let seed = 1; seed < 12; seed++) {
      const t = field(['', '', '', '', '.....A...B......P'], { P: PRIEST }, {}, { seed }).free().start('P');
      if (!steps(t).includes('Umbral Veil')) continue;
      const c = new Set(t.s.zones[0].cells); seen++;
      // A radius of 3" round a square holds 29 squares (735).
      expect([c.has(t.sq(5, 4)), c.has(t.sq(9, 4)), c.size, t.s.zones[0].dark]).toEqual([true, true, 29, 'magical']);
      // D-686: their own Superior Darkvision sees through it within 9", and nobody else's eyes do.
      expect(view(t.s, t.u('P'), t.u('A'), 999, true).ok).toBe(dist(t.s, t.u('P'), t.u('A')) <= 18);
      expect(view(t.s, t.u('A'), t.u('P'), 999, true).ok).toBe(false);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('audit mon.deep-elf-priest.umbral-veil (8859): Engaged, they lay it, go on at step 2 of the script (7681), and strike without a Compelling Word', () => {
    let seen = 0;
    for (let seed = 1; seed < 12; seed++) {
      const t = field(['AP'], { P: PRIEST }, {}, { seed }).free().start('P');
      if (!steps(t).includes('Umbral Veil')) { expect(steps(t)).toEqual(['Compelling Word']); continue; }
      seen++;
      // LOS is blocked through the area, not between two who stand side by side in it, so they are still Engaged (935).
      expect([steps(t), attacks(t), view(t.s, t.u('P'), t.u('A'), 999, true).ok]).toEqual([['Umbral Veil'], ['Quarterstaff>A'], true]);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('audit mon.deep-elf-priest.compelling-word (8860): a Knocked Out enemy with more Max HP is not Engaged (1475)', () => {
    const t = field(['....APB....'], { P: PRIEST }, { A: { hp: 30 }, B: { hp: 50 } });
    t.set((s) => { s.units[t.id('B')].hp = 0; });
    give(t, 'B', 'knockedOut');
    t.dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    // Every square of the way is farther from the Priest (1369). Which way is their own choice.
    expect([dist(t.s, t.u('P'), t.u('A')) / 2, at(t, 'B')]).toEqual([expect.any(Number), [6, 0]]);
    expect(dist(t.s, t.u('P'), t.u('A')) / 2).toBeGreaterThanOrEqual(3);
  });
  it('audit mon.deep-elf-priest.compelling-word (8860): Max HP counts, not current HP', () => {
    const t = field(['....APB....'], { P: PRIEST }, { A: { hp: 30 }, B: { hp: 50 } });
    t.set((s) => { s.units[t.id('B')].hp = 5; });
    t.dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect(at(t, 'B')).toEqual([9, 0]);
  });
  it('audit mon.deep-elf-priest.compelling-word (8860): it is a Shift, so Immobilized stops it, no Reflex answers it, and they still cannot come closer', () => {
    const t = field(['....PA...'], { P: PRIEST }, { A: { cond: { immobilized: true } } }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect([at(t, 'A'), t.u('A').rules.length, t.evs('attack').length]).toEqual([[5, 0], 1, 0]);
  });
  it('audit mon.deep-elf-priest.compelling-word (8860): with walls behind them there is no Shift, and the rest of it holds', () => {
    const t = field(['.....##', '....PA#', '.....##'], { P: { m: PRIEST } });
    t.dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P').end().start('A');
    expect(at(t, 'A')).toEqual([5, 1]);
    expect(t.u('A').rules).toHaveLength(1);
  });
  it('audit mon.deep-elf-priest.compelling-word (8860): it binds them to this Priest only', () => {
    const t = field(['....PA....Q'], { P: PRIEST, Q: PRIEST }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P').end().start('A');
    const x = at(t, 'A')[0];
    expect(x).toBeGreaterThan(6);
    expect([t.no('move', [x - 1, at(t, 'A')[1]]) !== null, t.no('move', [x + 1, at(t, 'A')[1]])]).toEqual([true, null]);
  });
  it('audit mon.deep-elf-priest.quarterstaff (8863) and mon.deep-elf-priest.superior-darkvision (8866): blunt against AV, in the dark without a second die', () => {
    const t = field(['A...P'], { P: PRIEST }, { A: { av: 2 } }, { dark: true }).dice([6, 1, 'Umbral Veil'], [6, 4, 'Quarterstaff']).start('P');
    expect([lost(t), dice(t)]).toEqual([5, [1]]);
  });

  /* ------------------------------------------------------------------- The closer */
  // The first seed whose first d6 is 4 or more: the other rolls of the veil only settle ties between places.
  const veiled = 2;
  it('closer mon.deep-elf-priest.umbral-veil (8859): laid over a far enemy, it ends LOS between two on either side of it, for the Heroes too, and only until the end of the round', () => {
    // The Priest is 11" from A, so the area has its origin within 10" and lies round A. B looks from the far side.
    const t = field(['', '', '', '', 'B.....A..........P'], { P: PRIEST }, {}, { seed: veiled }).start('P');
    const z = t.s.zones[0], [x, y] = [z.cells.map((c) => c % t.s.map.w), z.cells.map((c) => Math.floor(c / t.s.map.w))];
    expect(z.cells).toContain(t.sq(6, 4));
    // A radius of 3" is seven squares across, and the origin is its middle.
    expect([Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]).toEqual([6, 6]);
    expect(17 - (Math.max(...x) - 3)).toBeLessThanOrEqual(10);
    expect(view(t.s, t.u('B'), t.u('P'), 999, true).ok).toBe(false);
    t.end().round();
    expect([t.s.zones.length, view(t.s, t.u('B'), t.u('P'), 999, true).ok]).toEqual([0, true]);
  });
  it('closer mon.deep-elf-priest.umbral-veil (8859): it stays when the Priest walks on, and when they fall', () => {
    const t = field(['', '', '', '', 'A.........P'], { P: PRIEST }, {}, { seed: veiled }).start('P');
    const was = [...t.s.zones[0].cells];
    t.end();
    expect(harm(t, 'P', 99, 'holy')).toBe(35);
    expect(t.s.zones.map((z) => [...z.cells])).toEqual([was]);
    expect(t.round().s.zones).toEqual([]);
  });
  it('closer mon.deep-elf-priest.umbral-veil (8859): it takes in as many enemies as it can, and then as few of their own (7691)', () => {
    let seen = 0;
    for (let seed = 1; seed < 16; seed++) {
      // Q stands 3" from A on the far side: there are places that take in A and not Q.
      const t = field(['', '', '', '', '...Q..A.....P'], { P: PRIEST, Q: PRIEST }, {}, { seed }).start('P');
      if (!steps(t).includes('Umbral Veil')) continue;
      const c = new Set(t.s.zones[0].cells); seen++;
      expect([c.has(t.sq(6, 4)), c.has(t.sq(3, 4)), c.has(t.sq(12, 4))]).toEqual([true, false, false]);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): equal in Max HP, it is the one with the lower current HP (7685)', () => {
    const t = field(['....APB....'], { P: PRIEST }, { A: { hp: 50 }, B: { hp: 50 } });
    t.set((s) => { s.units[t.id('A')].hp = 20; });
    t.dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect([at(t, 'A')[0] === 4 && at(t, 'A')[1] === 0, at(t, 'B')]).toEqual([false, [6, 0]]);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): one with more Max HP who is not Engaged with them is left alone', () => {
    const t = field(['###########', '....AP.B...', '###########'], { P: PRIEST }, { A: { hp: 30 }, B: { hp: 90 } }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect([at(t, 'A'), at(t, 'B')]).toEqual([[1, 1], [7, 1]]);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): only a Knocked Out enemy beside them, so they are not Engaged, and the step is not valid', () => {
    const t = field(['PB......A'], { P: PRIEST });
    t.set((s) => { s.units[t.id('B')].hp = 0; });
    give(t, 'B', 'knockedOut');
    // 7673: whoever is not Engaged goes for the nearest visible enemy, and strikes a Primary Target who is Knocked Out.
    t.dice([6, 1, 'Umbral Veil'], [6, 2, 'Quarterstaff']).start('P');
    expect([steps(t), at(t, 'B'), t.u('B').rules, attacks(t), t.left]).toEqual([[], [1, 0], [], ['Quarterstaff>B'], 0]);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): in Difficult Terrain 3" of Shift are one square (1347)', () => {
    const t = field(['PAdddd', '######'], { P: PRIEST }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect(at(t, 'A')).toEqual([2, 0]);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): it is SPI that counts, and no other ability', () => {
    const wise = field(['.PA.....'], { P: PRIEST }, { A: { plain: [0, 0, 0, 4] } }).dice([6, 1, 'Umbral Veil'], [20, 8, 'Compelling Word']).start('P');
    const strong = field(['.PA.....'], { P: PRIEST }, { A: { plain: [4, 4, 4, 0] } }).dice([6, 1, 'Umbral Veil'], [20, 8, 'Compelling Word']).start('P');
    expect([at(wise, 'A'), wise.u('A').rules.length, at(strong, 'A')]).toEqual([[2, 0], 0, [5, 0]]);
  });
  it('closer mon.deep-elf-priest.compelling-word (8860): sideways is not closer, a Shift closer is refused as a Move is, and it ends with the round', () => {
    const t = field(['.........', '.........', '.PA......', '.........', '.........'], { P: PRIEST }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P').end().start('A');
    const [x, y] = at(t, 'A');
    expect(x).toBe(5);
    expect(t.no('shift', [x - 1, y])).toBeTruthy();
    expect(t.no('move', [x - 1, y])).toBeTruthy();
    expect(t.no('move', [x + 1, y])).toBeNull();
    t.end().round().start('A');
    expect(t.no('shift', [x - 1, y])).toBeNull();
  });
});
