// The Bestiary from the Noxcloth to the Deep Elf Priest (8690-8866).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { dist, view } from '../../src/engine/space.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-6'); });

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
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
/** The base dice of each damage roll. */
const dice = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const burn = (t: Table, who: string, type: DmgType, n = 9): void => { t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); };
/** A Hero with a Longsword, which needs STR 3. */
const sword: Partial<Who> = { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } };
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c)).toBe(false); } };
const rules = (t: Table, who: string): string[] => t.u(who).rules.map((r) => r.r);
const stat = (t: Table, who: string): object => { const u = t.u(who); return { hp: u.hp, sz: u.sz, lvl: u.lvl }; };
const start = (t: Table): void => { t.run((g) => { g.fire('battleStart', { u: -1 }); }); };

const NOX = 'mon.noxcloth', TROG = 'mon.troglodyte', WIDOW = 'mon.giant-black-widow', JELLY = 'mon.gloomspore-jelly', SHAMAN = 'mon.troglodyte-shaman';
const OOZE = 'mon.vault-ooze', VRYMK = 'mon.vrymk', WARRIOR = 'mon.deep-elf-warrior', PRIEST = 'mon.deep-elf-priest';

describe('Noxcloth (8690)', () => {
  it('mon.noxcloth (8690): HP 15, M, Level 2', () => { expect(stat(field(['AN'], { N: NOX }), 'N')).toEqual({ hp: 15, sz: 1, lvl: 2 }); });
  it('mon.noxcloth.smother (8699): on 4+, flies to the nearest, Crushes, Blinds until the end of the round, and ends', () => {
    const t = field(['A.....N.......B'], { N: NOX }).dice([6, 4, 'Smother'], [6, 3, 'Crush']).start('N');
    expect(notes(t).map((n) => [n.name, n.mode])).toEqual([['Smother', 'fly']]);
    expect([at(t, 'N'), attacks(t), t.u('A').hp, has(t, 'A', 'blinded')]).toEqual([[1, 0], ['Crush>A'], 56, true]);
    expect(has(t.round(), 'A', 'blinded')).toBe(false);
  });
  it('mon.noxcloth.smother (8699): no damage, no Blinded, and on a 3 it is not used', () => {
    const none = field(['A..N'], { N: NOX }, { A: { av: 20 } }).dice([6, 6, 'Smother'], [6, 2, 'Crush']).start('N');
    expect([has(none, 'A', 'blinded'), notes(none)[0].name]).toEqual([false, 'Smother']);
    const low = field(['A..N'], { N: NOX }).dice([6, 3, 'Smother'], [6, 2, 'Crush']).start('N');
    expect([has(low, 'A', 'blinded'), low.u('A').hp]).toEqual([false, 57]);
  });
  it('mon.noxcloth.smother (8699): a Dodge answers the Crush, and then nobody is Blinded', () => {
    const t = field(['A..N'], { N: NOX }).say('react.dodge', 'yes').dice([6, 6, 'Smother'], [6, 3, 'Crush'], [20, 19, '']).start('N');
    expect([t.u('A').hp, has(t, 'A', 'blinded'), t.left]).toEqual([60, false, 0]);
  });
  it('mon.noxcloth.crush (8702): 1d6 + 1 blunt', () => {
    const t = field(['AN'], { N: NOX }).dice([6, 1, 'Smother'], [6, 5, 'Crush']).start('N');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 6, type: 'blunt' });
  });
  it('mon.noxcloth.fly (8705) and mon.noxcloth.blindsight (8706): attached, and Blinded does not stop them', () => {
    expect(rules(field(['AN'], { N: NOX }), 'N')).toEqual(expect.arrayContaining(['sa.fly', 'sa.blindsight']));
    const t = field(['A......N'], { N: NOX }, {}, {}).dice([6, 6, 'Smother'], [6, 2, 'Crush']);
    t.run((g) => { addCond(g, g.s.units[t.id('N')], 'blinded'); });
    expect(attacks(t.start('N'))).toEqual(['Crush>A']);
  });
});

describe('Troglodyte (8708)', () => {
  it('mon.troglodyte (8708): HP 16, M, Level 2', () => { expect(stat(field(['AT'], { T: TROG }), 'T')).toEqual({ hp: 16, sz: 1, lvl: 2 }); });
  it('mon.troglodyte.lurk (8717): Hidden in Cover, and then the activation goes on to both Claws', () => {
    const t = field(['A..........cT'], { T: TROG }).start('T');
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Lurk' });
    expect(notes(t).length).toBeGreaterThan(1);
  });
  it('mon.troglodyte.lurk (8717): not in the open, and not while already Hidden', () => {
    const open = field(['A.....T'], { T: TROG }).start('T');
    expect(open.last.filter((e) => e.t === 'cond' && e.c === 'hidden')).toEqual([]);
    expect(notes(open).map((n) => n.name)).not.toContain('Lurk');
    const t = field(['A..........cT', '............c'], { T: { m: TROG, hidden: true } }).start('T');
    expect(notes(t).map((n) => n.name)).not.toContain('Lurk');
  });
  it('mon.troglodyte.multi-attack (8720) and mon.troglodyte.claw (8721): two Claws of 1d6 + 1 slashing', () => {
    // In the light each base die is rolled twice and the lower one counts.
    const t = field(['AT'], { T: TROG }).dice([6, 2, 'Claw'], [6, 6, 'Claw'], [6, 4, 'Claw'], [6, 5, 'Claw']).start('T');
    expect(attacks(t)).toEqual(['Claw>A', 'Claw>A']);
    expect(t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type])).toEqual([[3, 'slashing'], [5, 'slashing']]);
  });
  it('mon.troglodyte.stench (8724): an enemy starting within 1" passes STR or is Poisoned [d4]', () => {
    const t = field(['AT'], { T: TROG }).dice([20, 3, 'Stench']).start('A');
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    expect(has(field(['AT'], { T: TROG }).dice([20, 18, 'Stench']).start('A'), 'A', 'poisoned')).toBe(false);
    expect(checks(field(['A.T'], { T: TROG }).start('A'))).toBe(0);
  });
  it('mon.troglodyte.stench (8724): not for their own side, and two Troglodytes make one Check', () => {
    expect(checks(field(['UT'], { T: TROG, U: TROG }).start('U'))).toBe(0);
    const t = field(['TAU'], { T: TROG, U: TROG }).dice([20, 2, 'Stench']).start('A');
    expect([checks(t), t.left]).toEqual([1, 0]);
  });
  it('mon.troglodyte.resistant (8725), mon.troglodyte.light-aversion (8726), and mon.troglodyte.darkvision (8727)', () => {
    const t = field(['A...T'], { T: TROG });
    expect(rules(t, 'T')).toEqual(expect.arrayContaining(['sa.light-aversion', 'sa.darkvision']));
    burn(t, 'T', 'poison');
    expect(t.u('T').hp).toBe(12);
    const lit = field(['AT'], { T: TROG }).start('T');
    expect(dice(lit)).toEqual([2, 2]);
  });
});

describe('Giant Black Widow (8729)', () => {
  it('mon.giant-black-widow (8729): HP 19, S, Level 3', () => { expect(stat(field(['AW'], { W: WIDOW }), 'W')).toEqual({ hp: 19, sz: 0, lvl: 3 }); });
  it('mon.giant-black-widow.web (8738): on 4+, the nearest within 8" is Immobilized, and they go on to bite', () => {
    const t = field(['A.....W.......B'], { W: WIDOW }).dice([6, 4, 'Web'], [8, 3, 'Bite'], [20, 15, 'Lethal']).start('W');
    expect([has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), attacks(t)]).toEqual([true, false, ['Bite>A']]);
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Web' });
    // It lasts to the end of their next activation.
    expect(has(t.start('A').end(), 'A', 'immobilized')).toBe(false);
  });
  it('mon.giant-black-widow.web (8738): not on a 3, and not beyond 8"', () => {
    const low = field(['A..W'], { W: WIDOW }).dice([6, 3, 'Web'], [8, 3, 'Bite'], [20, 15, 'Lethal']).start('W');
    expect(has(low, 'A', 'immobilized')).toBe(false);
    const far = field(['A.........W'], { W: WIDOW }).dice([6, 6, 'Web']).free().start('W');
    expect(notes(far).map((n) => n.name)).not.toContain('Web');
  });
  it('mon.giant-black-widow.bite (8741) and mon.giant-black-widow.lethal-venom (8747): 1d8 + 1 piercing, then STR or Poisoned [d6]', () => {
    const t = field(['AW'], { W: WIDOW }).dice([6, 1, 'Web'], [8, 3, 'Bite'], [20, 2, 'Lethal']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 4, type: 'piercing' });
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 6 });
    const none = field(['AW'], { W: WIDOW }, { A: { av: 20 } }).dice([6, 1, 'Web'], [8, 3, 'Bite']).start('W');
    expect([checks(none), none.left]).toEqual([0, 0]);
  });
  it('mon.giant-black-widow.small (8744), mon.giant-black-widow.beast (8745), mon.giant-black-widow.climb (8746), mon.giant-black-widow.resistant (8748), and mon.giant-black-widow.tremorsense (8749)', () => {
    const t = field(['A...W'], { W: WIDOW });
    expect([t.u('W').sz, t.u('W').tags.includes('beast')]).toEqual([0, true]);
    expect(rules(t, 'W')).toEqual(expect.arrayContaining(['sa.small', 'sa.beast', 'sa.climb', 'sa.tremorsense']));
    burn(t, 'W', 'poison');
    expect(t.u('W').hp).toBe(15);
  });
});

describe('Gloomspore Jelly (8751)', () => {
  it('mon.gloomspore-jelly (8751): HP 26, M, Level 3, and one whole activation', () => {
    expect(stat(field(['AJ'], { J: JELLY }), 'J')).toEqual({ hp: 26, sz: 1, lvl: 3 });
    const t = field(['A...J'], { J: JELLY }).dice([6, 4, 'Pseudopod']).start('J');
    expect([at(t, 'J'), t.u('A').hp]).toEqual([[1, 0], 53]);
  });
  it('mon.gloomspore-jelly.pseudopod (8760): 1d6 + 3 acid', () => {
    const t = field(['AJ'], { J: JELLY }).dice([6, 5, 'Pseudopod']).start('J');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 8, type: 'acid' });
  });
  it('mon.gloomspore-jelly.spore-burst (8765): at 0 HP, everyone within 2", ally and enemy, passes STR or sleeps', () => {
    // Monsters fail without a roll: the only d20 is the Hero's.
    const t = field(['AJW..B'], { J: JELLY, W: TROG }).dice([20, 2, 'Spore']);
    burn(t, 'J', 'arcane', 40);
    expect([has(t, 'A', 'sleeping'), has(t, 'W', 'sleeping'), has(t, 'B', 'sleeping'), t.left]).toEqual([true, true, false, 0]);
    const ok = field(['AJ'], { J: JELLY }).dice([20, 19, 'Spore']);
    burn(ok, 'J', 'arcane', 40);
    expect([has(ok, 'A', 'sleeping'), ok.left]).toEqual([false, 0]);
    const hurt = field(['AJ'], { J: JELLY });
    burn(hurt, 'J', 'arcane', 5);
    expect(checks(hurt)).toBe(0);
  });
  it('mon.gloomspore-jelly.spore-burst (8765): 2" is inside', () => {
    const t = field(['J.A'], { J: JELLY }).dice([20, 2, 'Spore']);
    burn(t, 'J', 'arcane', 40);
    expect(has(t, 'A', 'sleeping')).toBe(true);
  });
  it('mon.gloomspore-jelly.climb (8763), mon.gloomspore-jelly.ooze (8764), and mon.gloomspore-jelly.blindsight (8769)', () => {
    const t = field(['A...J'], { J: JELLY });
    expect(rules(t, 'J')).toEqual(expect.arrayContaining(['sa.climb', 'sa.ooze', 'sa.blindsight']));
    immune(t, 'J', ['poisoned', 'bleeding', 'frightened']);
    const d = field(['AdddJ'], { J: JELLY }).dice([6, 2, 'Pseudopod']).start('J');
    expect(at(d, 'J')).toEqual([1, 0]);
  });
  it('mon.gloomspore-jelly.immune (8766) and mon.gloomspore-jelly.vulnerable (8767)', () => {
    const t = field(['A...J'], { J: JELLY });
    immune(t, 'J', ['sleeping']);
    burn(t, 'J', 'poison'); burn(t, 'J', 'psychic');
    expect(t.u('J').hp).toBe(26);
    burn(t, 'J', 'fire', 5);
    expect(t.u('J').hp).toBe(16);
  });
  it('mon.gloomspore-jelly.acid-blood (8768): 1d4 acid to a melee weapon attacker', () => {
    const t = field(['AJ'], { J: JELLY }, { A: sword }).start('A').dice([10, 5, 'Longsword'], [4, 3, '']).act('attack:0', 'J');
    expect([t.u('A').hp, t.left]).toEqual([57, 0]);
  });
});

describe('Troglodyte Shaman (8771)', () => {
  it('mon.troglodyte-shaman (8771): HP 19, M, Level 3', () => { expect(stat(field(['AS'], { S: SHAMAN }), 'S')).toEqual({ hp: 19, sz: 1, lvl: 3 }); });
  it('mon.troglodyte-shaman.debilitating-hex (8780): a Hex Bolt at the nearest within 8", and the activation ends', () => {
    const t = field(['A.....S.B'], { S: SHAMAN }).dice([8, 4, 'Hex Bolt'], [8, 6, 'Hex Bolt']).start('S');
    expect([attacks(t), at(t, 'S'), t.u('B').hp, t.u('B').rules.length]).toEqual([['Hex Bolt>B'], [6, 0], 55, 1]);
    expect(notes(t).map((n) => n.name)).toEqual(['Debilitating Hex']);
  });
  it('mon.troglodyte-shaman.debilitating-hex (8780): Disadvantage on the next damage roll only, and over at the end of the round', () => {
    const go = (): Table => field(['AS'.replace('AS', 'A.....S')], { S: SHAMAN }, { A: sword }).dice([8, 4, 'Hex Bolt'], [8, 4, 'Hex Bolt']).start('S').end();
    const later = go().round();
    expect(later.u('A').rules).toEqual([]);
    const t = go();
    expect(t.u('A').rules.length).toBe(1);
    t.set((s) => { s.units[t.id('S')].sq = t.sq(1, 0); }).start('A').dice([10, 5, 'Longsword'], [10, 7, 'Longsword']).act('attack:0', 'S');
    expect([dice(t), t.u('A').rules]).toEqual([[2], []]);
  });
  it('mon.troglodyte-shaman.debilitating-hex (8780): not when Engaged, and nothing when the Bolt deals no damage', () => {
    const eng = field(['AS'], { S: SHAMAN }).dice([6, 3, 'Bone Club'], [6, 3, 'Bone Club']).start('S');
    expect(notes(eng).map((n) => n.name)).not.toContain('Debilitating Hex');
    const none = field(['A...S'], { S: SHAMAN }).say('react.dodge', 'yes').dice([8, 4, 'Hex Bolt'], [8, 4, 'Hex Bolt'], [20, 19, '']).start('S');
    expect([none.u('A').hp, none.u('A').rules]).toEqual([60, []]);
  });
  it('mon.troglodyte-shaman.bone-club (8783) and mon.troglodyte-shaman.hex-bolt (8784): 1d6 + 2 blunt, and 1d8 + 1 poison', () => {
    const club = field(['AS'], { S: SHAMAN }).dice([6, 3, 'Bone Club'], [6, 5, 'Bone Club']).start('S');
    expect(club.last.find((e) => e.t === 'damage')).toMatchObject({ n: 5, type: 'blunt' });
    const bolt = field(['A....S'], { S: SHAMAN }).dice([8, 3, 'Hex Bolt'], [8, 7, 'Hex Bolt']).start('S');
    expect(bolt.last.find((e) => e.t === 'damage')).toMatchObject({ n: 4, type: 'poison' });
  });
  it('mon.troglodyte-shaman.darkvision (8787) and mon.troglodyte-shaman.light-aversion (8788)', () => {
    expect(rules(field(['AS'], { S: SHAMAN }), 'S')).toEqual(expect.arrayContaining(['sa.darkvision', 'sa.light-aversion']));
  });
});

describe('Vault Ooze (8790)', () => {
  it('mon.vault-ooze (8790): HP 33, M, Level 4', () => { expect(stat(field(['AV'], { V: OOZE }), 'V')).toEqual({ hp: 33, sz: 1, lvl: 4 }); });
  it('mon.vault-ooze.creep-and-engulf (8799): to the nearest, one Pseudopod, and it ends', () => {
    const t = field(['A...V'], { V: OOZE }).dice([8, 4, 'Pseudopod']).start('V');
    expect([notes(t).map((n) => n.name), attacks(t), at(t, 'V')]).toEqual([['Creep and Engulf'], ['Pseudopod>A'], [1, 0]]);
  });
  it('mon.vault-ooze.pseudopod (8802) and mon.vault-ooze.engulf (8806): 1d8 + 2 acid, swallowed, and 1d6 acid at the end of the round', () => {
    const t = field(['AV..B'], { V: OOZE }).dice([8, 4, 'Pseudopod']).start('V');
    expect([t.u('A').at, t.u('A').hp]).toEqual(['swallowed', 54]);
    t.end().dice([6, 5, '']).round();
    expect(t.u('A').hp).toBe(49);
  });
  it('mon.vault-ooze.engulf (8806) and mon.vault-ooze.creep-and-engulf (8799): one at a time, and the next goes after somebody else', () => {
    const t = field(['AV..B'], { V: OOZE }).dice([8, 4, 'Pseudopod'], [8, 4, 'Pseudopod']).start('V').end().start('V');
    expect([attacks(t), t.u('A').at, t.u('B').at, t.u('B').hp]).toEqual([['Pseudopod>B'], 'swallowed', 'in', 54]);
  });
  it('mon.vault-ooze.engulf (8806): no damage, no swallowing', () => {
    const t = field(['AV'], { V: OOZE }).say('react.dodge', 'yes').dice([8, 4, 'Pseudopod'], [20, 19, '']).start('V');
    expect([t.u('A').at, t.u('A').hp]).toEqual(['in', 60]);
  });
  it('mon.vault-ooze.transparent (8807): Hidden from the start, in the open and beside an enemy', () => {
    const t = field(['AV'], { V: OOZE });
    start(t);
    expect(has(t, 'V', 'hidden')).toBe(true);
    t.start('A').end();
    expect(has(t, 'V', 'hidden')).toBe(true);
    const late = field(['AV'], { V: OOZE });
    late.run((g) => { g.fire('placed', { u: late.id('V'), e: { kind: 'arrive' } }); });
    expect(has(late, 'V', 'hidden')).toBe(true);
  });
  it('mon.vault-ooze.transparent (8807): attacking or suffering damage ends it, and being placed again does not bring it back', () => {
    const t = field(['AV'], { V: OOZE });
    start(t);
    t.start('V');
    expect(has(t, 'V', 'hidden')).toBe(false);
    const u = field(['A....V'], { V: OOZE });
    start(u);
    burn(u, 'V', 'fire', 3);
    expect(has(u, 'V', 'hidden')).toBe(false);
    u.run((g) => { g.fire('placed', { u: u.id('V'), e: {} }); });
    expect(has(u, 'V', 'hidden')).toBe(false);
  });
  it('mon.vault-ooze.transparent (8807): a successful Spot reveals them', () => {
    const t = field(['A...V'], { V: OOZE });
    start(t);
    t.start('A').dice([20, 19, '']).act('spot', 'V');
    expect(has(t, 'V', 'hidden')).toBe(false);
  });
  it('mon.vault-ooze.ooze (8805), mon.vault-ooze.immune (8808), mon.vault-ooze.acid-blood (8809), and mon.vault-ooze.blindsight (8810)', () => {
    const t = field(['AV'], { V: OOZE }, { A: sword });
    expect(rules(t, 'V')).toEqual(expect.arrayContaining(['sa.ooze', 'sa.acid-blood', 'sa.blindsight']));
    immune(t, 'V', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    burn(t, 'V', 'poison'); burn(t, 'V', 'psychic');
    expect(t.u('V').hp).toBe(33);
    t.start('A').dice([10, 5, 'Longsword'], [4, 2, '']).act('attack:0', 'V');
    expect([t.u('A').hp, t.left]).toEqual([58, 0]);
  });
});

describe('Vrymk (8812)', () => {
  it('mon.vrymk (8812): HP 25, M, Level 4', () => { expect(stat(field(['AY'], { Y: VRYMK }), 'Y')).toEqual({ hp: 25, sz: 1, lvl: 4 }); });
  it('mon.vrymk.lurk (8821): Hidden in Cover, and the activation goes on by the standard script, past AI Step 2', () => {
    const t = field(['A...cY', '....c.'], { Y: VRYMK }).start('Y');
    expect(notes(t).map((n) => n.name ?? n.by)).toEqual(['Lurk', 'visible']);
    expect(attacks(t)).toEqual(['Tentacles>A', 'Beak>A']);
    expect(dice(t)).toEqual([2, 2]);
  });
  it('mon.vrymk.ambush-from-stone (8822): Hidden, they close in, make both attacks with Advantage, and end', () => {
    // Advantage and the Disadvantage of Light Aversion cancel: one die for each.
    const t = field(['A....Y'], { Y: { m: VRYMK, hidden: true } }).dice([6, 3, 'Tentacles'], [4, 2, 'Beak']).start('Y');
    expect(notes(t).map((n) => n.name)).toEqual(['Ambush from Stone']);
    expect([attacks(t), dice(t), t.u('A').hp, t.left]).toEqual([['Tentacles>A', 'Beak>A'], [1, 1], 53, 0]);
  });
  it('mon.vrymk.ambush-from-stone (8822): not without Hidden', () => {
    const t = field(['A...Y'], { Y: VRYMK }).start('Y');
    expect(notes(t).map((n) => n.name)).not.toContain('Ambush from Stone');
    expect(dice(t)).toEqual([2, 2]);
  });
  it('mon.vrymk.multi-attack (8825), mon.vrymk.tentacles (8826), and mon.vrymk.beak (8827): 1d6 + 1 blunt, then 1d4 + 1 piercing', () => {
    const t = field(['AY'], { Y: VRYMK }).dice([6, 3, 'Tentacles'], [6, 5, 'Tentacles'], [4, 2, 'Beak'], [4, 4, 'Beak']).start('Y');
    expect(attacks(t)).toEqual(['Tentacles>A', 'Beak>A']);
    expect(t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type])).toEqual([[4, 'blunt'], [3, 'piercing']]);
  });
  it('mon.vrymk.climb (8830), mon.vrymk.tremorsense (8831), and mon.vrymk.light-aversion (8832)', () => {
    expect(rules(field(['AY'], { Y: VRYMK }), 'Y')).toEqual(expect.arrayContaining(['sa.climb', 'sa.tremorsense', 'sa.light-aversion']));
  });
});

describe('Deep Elf Warrior (8834)', () => {
  it('mon.deep-elf-warrior (8834): HP 30, M, Level 5', () => { expect(stat(field(['AE'], { E: WARRIOR }), 'E')).toEqual({ hp: 30, sz: 1, lvl: 5 }); });
  it('mon.deep-elf-warrior.hand-crossbow (8844): a whole activation at range, 1d6 + 3 piercing, then STR or Poisoned [d4]', () => {
    const t = field(['A......E'], { E: WARRIOR }).dice([6, 4, 'Hand Crossbow'], [20, 2, 'Hand Crossbow']).start('E');
    expect(t.u('A').hp).toBe(53);
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    const ok = field(['A......E'], { E: WARRIOR }).dice([6, 4, 'Hand Crossbow'], [20, 19, 'Hand Crossbow']).start('E');
    expect(has(ok, 'A', 'poisoned')).toBe(false);
    const none = field(['A......E'], { E: WARRIOR }, { A: { av: 20 } }).dice([6, 4, 'Hand Crossbow']).start('E');
    expect([checks(none), none.left]).toEqual([0, 0]);
  });
  it('mon.deep-elf-warrior.shortsword (8843): 1d8 + 4 piercing, and no venom on it', () => {
    const t = field(['AE'], { E: WARRIOR }).dice([8, 3, 'Shortsword']).start('E');
    expect([t.u('A').hp, checks(t), t.left]).toEqual([53, 0, 0]);
  });
  it('mon.deep-elf-warrior.superior-darkvision (8847) and mon.deep-elf-warrior.evasive (8848): a melee attack against them has Disadvantage', () => {
    const t = field(['AE'], { E: WARRIOR }, { A: sword });
    expect(rules(t, 'E')).toEqual(expect.arrayContaining(['sa.superior-darkvision', 'sa.evasive']));
    t.start('A').dice([10, 8, 'Longsword'], [10, 3, 'Longsword']).act('attack:0', 'E');
    expect([dice(t), t.left]).toEqual([[2], 0]);
  });
});

describe('Deep Elf Priest (8850)', () => {
  it('mon.deep-elf-priest (8850): HP 35, M, Level 6', () => { expect(stat(field(['AP'], { P: PRIEST }), 'P')).toEqual({ hp: 35, sz: 1, lvl: 6 }); });
  // Printed as an Aura 3" around a point: a burst of 3.
  it('mon.deep-elf-priest.umbral-veil (8859): on 4+, lays Darkness that blocks LOS until the end of the round, and goes on', () => {
    const t = field(['A.........P'], { P: PRIEST }).dice([6, 4, 'Umbral Veil'], [8, 1, 'Umbral Veil']).start('P');
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Umbral Veil' });
    expect(notes(t).length).toBeGreaterThan(1);
    expect(t.s.zones.map((z) => z.name)).toEqual(['Umbral Veil']);
    expect(view(t.s, t.u('P'), t.u('A'), 999, true).ok).toBe(false);
    expect(t.round().s.zones).toEqual([]);
  });
  it('mon.deep-elf-priest.umbral-veil (8859): not on a 3', () => {
    const t = field(['A.........P'], { P: PRIEST }).dice([6, 3, 'Umbral Veil']).start('P');
    expect(t.s.zones).toEqual([]);
  });
  it('mon.deep-elf-priest.compelling-word (8860): the Engaged enemy with the most Max HP fails SPI, Shifts 3" straight away, and cannot come closer', () => {
    const t = field(['....APB....'], { P: PRIEST }, { A: { hp: 30 }, B: { hp: 50 } }).dice([6, 1, 'Umbral Veil'], [20, 3, 'Compelling Word']).start('P');
    expect([at(t, 'B'), at(t, 'A'), attacks(t)]).toEqual([[9, 0], [4, 0], []]);
    expect(notes(t).map((n) => n.name)).toEqual(['Compelling Word']);
    t.start('B');
    expect(t.no('move', [8, 0])).toBeTruthy();
    expect(t.no('move', [10, 0])).toBeNull();
    t.end().round().start('B');
    expect(t.no('move', [8, 0])).toBeNull();
    expect(dist(t.s, t.u('P'), t.u('B'))).toBeGreaterThan(0);
  });
  it('mon.deep-elf-priest.compelling-word (8860): a pass keeps them in place, and unengaged it is not used', () => {
    const t = field(['AP....'], { P: PRIEST }).dice([6, 1, 'Umbral Veil'], [20, 19, 'Compelling Word']).start('P');
    expect([at(t, 'A'), t.u('A').rules, notes(t).length]).toEqual([[0, 0], [], 1]);
    const far = field(['A...P'], { P: PRIEST }).dice([6, 1, 'Umbral Veil'], [6, 2, 'Quarterstaff']).start('P');
    expect(notes(far).map((n) => n.name)).not.toContain('Compelling Word');
  });
  it('mon.deep-elf-priest.quarterstaff (8863) and mon.deep-elf-priest.superior-darkvision (8866): 1d6 + 3 blunt', () => {
    const t = field(['A...P'], { P: PRIEST }).dice([6, 1, 'Umbral Veil'], [6, 4, 'Quarterstaff']).start('P');
    expect(t.u('A').hp).toBe(53);
    expect(rules(t, 'P')).toContain('sa.superior-darkvision');
  });
});
