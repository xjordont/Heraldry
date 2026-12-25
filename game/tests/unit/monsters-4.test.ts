// The Bestiary from the Undead Sentinel to the Forsaken Duelist (8336-8515), without the Gargoyle, which monsters-basic has.
import { beforeAll, describe, expect, it } from 'vitest';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/content.ts';
import { TAG, type CondName, type DmgType, type Op } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { amount, mods } from '../../src/engine/query.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { view } from '../../src/engine/space.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-4', 'monsters-basic'); });

const SENT = 'mon.undead-sentinel', CHAMP = 'mon.undead-champion', STONE = 'mon.stone-sentinel', BULL = 'mon.minotaur', HAG = 'mon.night-hag';
const ARCH = 'mon.forsaken-archer', KNIGHT = 'mon.forsaken-knight', DUEL = 'mon.forsaken-duelist', SKEL = 'mon.basic.skeleton-warrior', WOLF = 'mon.learn.dire-wolf';

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c), c).toBe(false); } };
const takes = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); };
/** What 9 damage of a type does, without AV. */
const burn = (t: Table, who: string, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 9, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const push = (t: Table, who: string, from: string, k: 'push' | 'pull' = 'push'): number => { const was = t.u(who).sq; t.run((g) => { g.push('forced', { u: t.id(who), k, d: 4, from: t.id(from), by: t.id(from), sid: -1 }); }); return Math.abs(t.u(who).sq - was); };
const sees = (t: Table, a: string, b: string) => view(t.s, t.u(a), t.u(b));
/** A Hero with a weapon swings at the Monster M, and the dice come up as given. */
const swing = (m: string, wpn: string, dice: Roll[], w: Partial<Who> = {}): Table => {
  const t = field(['AM'], { A: hero({ plain: [3, 0, 0, 0], rec: { items: [{ e: wpn, q: 1 }] }, ...w }), M: m });
  return t.start('A').dice(...dice).act('attack:0', 'M');
};

let n = 0;
describe('Undead Sentinel', () => {
  it('mon.undead-sentinel (8336): the profile, and an activation in which they hold beside their dead and strike two squares away', () => {
    const t = field(['A.S', '..K'], { S: SENT, K: SKEL });
    expect(t.u('S')).toMatchObject({ hp: 27, sz: 1, lvl: 4 });
    t.dice([10, 5, 'Tower Halberd']).start('S');
    expect([t.u('A').hp, at(t, 'S'), t.left]).toEqual([60 - 7, [2, 0], 0]);
  });
  it('mon.undead-sentinel.hold-the-wall (8345): beside an allied Undead they do not move, and attack the nearest enemy in Reach', () => {
    const t = field(['B.S.A', '..K..'], { S: SENT, K: SKEL }, { A: { hp: 50 } }).dice([10, 5, 'Tower Halberd']).start('S');
    expect(at(t, 'S')).toEqual([2, 0]);
    expect(attacks(t)).toHaveLength(1);
    expect(t.last.filter((e) => (e.t as string) === 'move')).toEqual([]);
  });
  it('mon.undead-sentinel.hold-the-wall (8345): otherwise they advance and attack, and a living ally does not hold them', () => {
    for (const pal of [WOLF, null]) {
      const t = field(['A.....S', pal ? '......W' : ''], { S: SENT, W: pal ?? WOLF }).dice([10, 5, 'Tower Halberd']).start('S');
      expect(at(t, 'S')).toEqual([2, 0]);
      expect(t.u('A').hp).toBe(53);
    }
  });
  it('mon.undead-sentinel.tower-halberd (8348): Reach, and 1d10 + 2 slashing against AV', () => {
    const t = field(['A.S'], { S: SENT }, { A: { av: 3 } }).dice([10, 8, 'Tower Halberd']).start('S');
    expect(t.u('A').hp).toBe(60 - 7);
    expect(t.evs('damage')[0]).toMatchObject({ u: t.id('A') });
  });
  it('mon.undead-sentinel.undead (8351): Immune to four conditions, and to no other', () => {
    const t = field(['A...S'], { S: SENT });
    immune(t, 'S', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect(takes(t, 'S', 'prone')).toBe(true);
  });
  it('mon.undead-sentinel.stalwart (8352): a blunt Critical Hit neither halves their AV nor knocks them Prone, and still explodes', () => {
    const t = swing(SENT, 'wpn.club', [[4, 4], [4, 2]]);
    // 4 + 2 + 3, less AV 2.
    expect([t.u('M').hp, has(t, 'M', 'prone')]).toEqual([27 - 7, false]);
  });
  it('mon.undead-sentinel.guardian-stance (8353): allied Undead within 3" have +1 AV while they have not moved', () => {
    const av = (rows: string[], who = 'K'): number => { const t = field(rows, { S: SENT, K: KNIGHT, W: WOLF, A: hero({ plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.club', q: 1 }] } }) }); const was = t.u(who).hp; t.start('A').dice([4, 3]).act('attack:0', who); return 3 + 3 - (was - t.u(who).hp); };
    const base = av(['AK.....S']);
    expect(av(['AK..S'])).toBe(base + 1);
    expect(av(['AK...S'])).toBe(base);
    expect(av(['AW..S'], 'W')).toBe(av(['AW.....S'], 'W'));
    // Not to themself.
    expect(av(['AS'], 'S')).toBe(2);
  });
  it('mon.undead-sentinel.guardian-stance (8353): an activation in which they move ends it until their next one begins', () => {
    const who = { S: SENT, K: KNIGHT, A: hero({ plain: [6, 0, 0, 0], rec: { items: [{ e: 'wpn.club', q: 1 }] } }) };
    const hit = (t: Table): number => { const was = t.u('K').hp; t.free().start('A').dice([4, 4], [4, 1]).act('attack:0', 'K'); return was - t.u('K').hp; };
    const still = hit(field(['AK..S'], who));
    // They walk up to their ally, and then stand a square from where A strikes.
    const t = field(['A.....S', '.K.....'], who).set((s) => { s.units[0].av = 30; });
    t.end().dice([10, 1, 'Tower Halberd']).start('S');
    expect(at(t, 'S')).not.toEqual([6, 0]);
    const put = (x: Table): Table => x.set((s) => { s.units[x.id('A')].sq = s.units[x.id('K')].sq - 1; });
    expect(hit(put(t))).toBe(still + 1);
    // Their next activation begins, and they have not moved in it.
    t.end().round().free().start('S');
    expect(hit(put(t))).toBe(still);
  });
  it('mon.undead-sentinel.immune (8354): no poison damage, and fire in full', () => {
    const t = field(['A...S'], { S: SENT });
    expect([burn(t, 'S', 'poison'), burn(t, 'S', 'fire')]).toEqual([0, 9]);
  });
  it('mon.undead-sentinel.darkvision (8355): they see 9" into Darkness, and no farther', () => {
    expect(sees(field(['S........A'], { S: SENT }, {}, { dark: true }), 'S', 'A').cover).toBe(false);
    expect(sees(field(['S.........A'], { S: SENT }, {}, { dark: true }), 'S', 'A').cover).toBe(true);
  });
});

describe('Undead Champion', () => {
  it('mon.undead-champion (8357): the profile, and an activation with a Critical Hit whose Sweeping Blow strikes a second Hero', () => {
    const t = field(['A.....', 'CB....'], { C: CHAMP }, { A: { hp: 50 } });
    expect(t.u('C')).toMatchObject({ hp: 27, sz: 1, lvl: 4 });
    t.dice([12, 12, 'War Maul'], [12, 2, 'War Maul'], [6, 4, 'Sweeping Blow']).start('C');
    expect([t.u('A').hp + t.u('B').hp, t.left]).toEqual([110 - 14 - 4, 0]);
  });
  it('mon.undead-champion.war-maul (8366): 1d12 blunt, within 1" alone', () => {
    const t = field(['AC'], { C: CHAMP }).dice([12, 7, 'War Maul']).start('C');
    expect(t.u('A').hp).toBe(53);
    expect(field(['A.C'], { C: CHAMP }).dice([12, 7, 'War Maul']).start('C').u('C').sq).toBe(1);
  });
  it('mon.undead-champion.undead (8369): Immune to four conditions', () => { immune(field(['A...C'], { C: CHAMP }), 'C', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.undead-champion.sweeping-blow (8370): the nearest other combatant adjacent to them, a diagonal one only when nobody is beside them', () => {
    const go = (rows: string[], m: Record<string, string> = {}): Table => field(rows, { C: CHAMP, ...m }, { A: { hp: 30 } }).dice([12, 12, 'War Maul'], [12, 2, 'War Maul'], [6, 4, 'Sweeping Blow']).start('C');
    // B stands on a diagonal and D beside them.
    const two = go(['A.B', '.C.', '.D.'].map((r, i) => (i === 0 ? '..B' : i === 1 ? 'AC.' : r)));
    expect([two.u('B').hp, two.u('D').hp]).toEqual([60, 56]);
    expect(go(['..B', 'AC.']).u('B').hp).toBe(56);
    // An ally is a combatant, and the target is not another one.
    expect(go(['AC', '.K'], { K: SKEL }).u('K').hp).toBeLessThan(12);
    const alone = field(['AC.B'], { C: CHAMP }).dice([12, 12, 'War Maul'], [12, 2, 'War Maul']).start('C');
    expect([alone.u('B').hp, alone.left, alone.u('A').hp]).toEqual([60, 0, 46]);
    // No Critical Hit, no blow.
    const miss = field(['AC', '.B'], { C: CHAMP }, { A: { hp: 50 } }).dice([12, 7, 'War Maul']).start('C');
    expect([miss.u('A').hp, miss.u('B').hp, miss.left]).toEqual([43, 60, 0]);
  });
  it('mon.undead-champion.heavy (8371): no push or pull moves them', () => {
    const t = field(['A..C....'], { C: CHAMP });
    expect([push(t, 'C', 'A'), push(t, 'C', 'A', 'pull')]).toEqual([0, 0]);
  });
  it('mon.undead-champion.immune (8372): no poison damage', () => { expect(burn(field(['A...C'], { C: CHAMP }), 'C', 'poison')).toBe(0); });
  it('mon.undead-champion.darkvision (8373): 9" into Darkness', () => {
    expect(sees(field(['C........A'], { C: CHAMP }, {}, { dark: true }), 'C', 'A').cover).toBe(false);
    expect(sees(field(['C.........A'], { C: CHAMP }, {}, { dark: true }), 'C', 'A').cover).toBe(true);
  });
});

describe('Stone Sentinel', () => {
  it('mon.stone-sentinel (8396): the profile, and an activation beside their ally with two Stone Greatsword attacks', () => {
    const t = field(['AS.K'], { S: STONE, K: SKEL });
    expect(t.u('S')).toMatchObject({ hp: 34, sz: 1, lvl: 5 });
    t.dice([12, 5, 'Stone Greatsword'], [12, 6, 'Stone Greatsword']).start('S');
    expect([t.u('A').hp, at(t, 'S'), t.left]).toEqual([60 - 11, [1, 0], 0]);
  });
  it('mon.stone-sentinel.guard-post (8405): beside their enemy but too far from their ally, they go around to where both hold', () => {
    const t = field(['.SA..K'], { S: STONE, K: SKEL }).start('S');
    const [x, y] = at(t, 'S');
    // Within 1" of A, and within 3" of K.
    expect([Math.max(Math.abs(x - 2), y), Math.max(Math.abs(x - 5), y) <= 3, t.u('A').hp < 60]).toEqual([1, true, true]);
  });
  it('mon.stone-sentinel.guard-post (8405): with no enemy whom they could attack from their post, the step is not valid (R-07)', () => {
    const t = field(['A....S..K'], { S: STONE, K: SKEL }).dice([12, 5, 'Stone Greatsword'], [12, 6, 'Stone Greatsword']).start('S');
    expect([t.u('A').hp, at(t, 'S')]).toEqual([49, [1, 0]]);
  });
  it('mon.stone-sentinel.guard-post (8405): of two enemies they take the one whom they can reach from their post', () => {
    const t = field(['A...S..K', '........', '....B...'], { S: STONE, K: SKEL }).dice([12, 5, 'Stone Greatsword'], [12, 6, 'Stone Greatsword']).start('S');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([60, 49]);
    expect(Math.abs(at(t, 'S')[0] - 7)).toBeLessThanOrEqual(3);
  });
  it('mon.stone-sentinel.guard-post (8405): with no ally they advance on the nearest enemy, and attack only if able', () => {
    const near = field(['A...S'], { S: STONE }).dice([12, 5, 'Stone Greatsword'], [12, 6, 'Stone Greatsword']).start('S');
    expect([near.u('A').hp, at(near, 'S')]).toEqual([49, [1, 0]]);
    const far = field(['A.........S'], { S: STONE }).dice().start('S');
    expect([far.u('A').hp, at(far, 'S'), far.left]).toEqual([60, [6, 0], 0]);
  });
  it('mon.stone-sentinel.multi-attack (8408) and mon.stone-sentinel.stone-greatsword (8409): two attacks of 1d12 slashing, each against AV', () => {
    const t = field(['AS'], { S: STONE }, { A: { av: 2 } }).dice([12, 5, 'Stone Greatsword'], [12, 9, 'Stone Greatsword']).start('S');
    expect(attacks(t)).toHaveLength(2);
    expect(t.u('A').hp).toBe(60 - 3 - 7);
  });
  it('mon.stone-sentinel.construct (8412): Immune to five conditions', () => {
    const t = field(['A...S'], { S: STONE });
    immune(t, 'S', ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']);
  });
  it('mon.stone-sentinel.unyielding-form (8413): no push, pull, or Prone', () => {
    const t = field(['A..S....'], { S: STONE });
    expect([push(t, 'S', 'A'), push(t, 'S', 'A', 'pull'), takes(t, 'S', 'prone')]).toEqual([0, 0, false]);
  });
  it('mon.stone-sentinel.tireless (8414): never Slowed or Stunned', () => {
    const t = field(['A...S'], { S: STONE });
    immune(t, 'S', ['slowed', 'stunned']);
    expect(takes(t, 'S', 'blinded')).toBe(true);
  });
  it('mon.stone-sentinel.immune (8415): no poison or psychic damage', () => {
    const t = field(['A...S'], { S: STONE });
    expect([burn(t, 'S', 'poison'), burn(t, 'S', 'psychic'), burn(t, 'S', 'fire')]).toEqual([0, 0, 9]);
  });
  it('mon.stone-sentinel.earth-glide (8416): they pass through solid rock as if they burrowed', () => {
    // A wall of natural stone across the only way. They see over it, and come through it at their own Speed.
    const t = field(['##i###', 'S.i..A', '##i###'], { S: STONE });
    t.set((s) => { s.patches.push({ id: s.nextId++, cells: [s.map.w + 2], addTags: TAG.natural } as never); s.terrKey = terrKeyOf(s); }).dice([12, 5, 'Stone Greatsword'], [12, 6, 'Stone Greatsword']).start('S');
    expect([t.u('A').hp, at(t, 'S')]).toEqual([49, [4, 1]]);
  });
  it('mon.stone-sentinel.siege-monster (8417): their damage to an object is doubled', () => {
    const t = field(['S..A'], { S: STONE });
    const ops = (l: Op[], tgt: string | number): void => { const k = `fx.m4.p${n++}`, u = t.id('S'); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
    ops([{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op], 'S');
    const gate = t.s.units.find((u) => u.kind === 'thing')!;
    ops([{ op: 'damage', to: 'tgt', roll: '7', type: 'slashing' }], gate.id);
    expect(t.s.units[gate.id].hp).toBe(26);
  });
});

describe('Minotaur', () => {
  const big = (rows: string[], h: Record<string, Partial<Who>> = {}, m: Record<string, string> = {}): Table => field(rows, { M: BULL, ...m }, h);
  it('mon.minotaur (8419): the profile, and an activation with Gore Rush and then the Greataxe', () => {
    const t = big(['A.....MM', '......MM']);
    expect(t.u('M')).toMatchObject({ hp: 43, sz: 2, lvl: 6 });
    t.dice([6, 4, 'AI Step 1'], [8, 3, 'Goring Horns'], [6, 2, 'Goring Horns'], [20, 1, 'Gore'], [2, 1, 'which attack'], [12, 4, 'Greataxe'], [12, 3, 'Greataxe']).start('M');
    expect(has(t, 'A', 'prone')).toBe(true);
    expect(t.left).toBe(0);
  });
  it('mon.minotaur.gore-rush (8428): a failed STR Check pushes 2" and knocks Prone, a passed one does neither', () => {
    const go = (chk: number): Table => big(['.......A.....MM', '.............MM'].map((r) => r)).dice([6, 4, 'AI Step 1'], [8, 3, 'Goring Horns'], [6, 2, 'Goring Horns'], [20, chk, 'Gore'], [2, 1, 'which attack'], [12, 4, 'Greataxe'], ...(chk === 1 ? [[12, 3, 'Greataxe'] as Roll] : [])).start('M');
    const bad = go(1), ok = go(20);
    expect([has(bad, 'A', 'prone'), at(bad, 'A')[0]]).toEqual([true, 5]);
    expect([has(ok, 'A', 'prone'), at(ok, 'A')[0]]).toEqual([false, 7]);
    // On 3 or less the step is skipped.
    const no = big(['A.....MM', '......MM']).dice([6, 3, 'AI Step 1'], [2, 1, 'which attack'], [12, 4, 'Greataxe'], [6, 1, 'Greataxe']).start('M');
    expect(attacks(no)).toEqual([expect.stringContaining('Greataxe')]);
  });
  it('mon.minotaur.greataxe (8431): 1d12 + 2 slashing', () => {
    expect(big(['AMM', '.MM']).dice([2, 1, 'which attack'], [12, 4, 'Greataxe']).start('M').u('A').hp).toBe(54);
  });
  it('mon.minotaur.goring-horns (8432): 1d8 + 5 piercing, and no Check without damage', () => {
    const t = big(['A.....MM', '......MM'], { A: { av: 30 } }).dice([6, 4, 'AI Step 1'], [8, 3, 'Goring Horns'], [6, 2, 'Goring Horns'], [2, 1, 'which attack'], [12, 4, 'Greataxe']).start('M');
    expect([has(t, 'A', 'prone'), t.left, t.u('A').hp]).toEqual([false, 0, 60]);
    const hit = big(['A.....MM', '......MM']).dice([6, 4, 'AI Step 1'], [8, 3, 'Goring Horns'], [6, 2, 'Goring Horns'], [20, 20, 'Gore'], [2, 1, 'which attack'], [12, 4, 'Greataxe']).start('M');
    // 3 + 5 + the 2 of Charge, and then 4 + 2.
    expect(hit.u('A').hp).toBe(60 - 10 - 6);
  });
  it('mon.minotaur.charge (8435): 1d6 more after 4" in a straight line', () => {
    const t = big(['A....MM', '.....MM']).dice([6, 1, 'AI Step 1'], [2, 1, 'which attack'], [12, 4, 'Greataxe'], [6, 5, 'Greataxe']).start('M');
    expect([t.u('A').hp, t.left]).toEqual([60 - 11, 0]);
    const short = big(['A...MM', '....MM']).dice([6, 1, 'AI Step 1'], [2, 1, 'which attack'], [12, 4, 'Greataxe']).start('M');
    expect(short.u('A').hp).toBe(54);
  });
  it('mon.minotaur.labyrinthine-sense (8436): a Hidden attacker gains no Hidden benefit', () => {
    const dealt = (hidden: boolean, m: string): number => { const t = field(['AM'], { A: hero({ plain: [3, 0, 0, 0], hidden, rec: { items: [{ e: 'wpn.club', q: 1 }] } }), M: m }); const was = t.u('M').hp; t.start('A').dice([4, 3], [4, 3]).act('attack:0', 'M'); return was - t.u('M').hp + t.left * 100; };
    expect(dealt(true, CHAMP)).not.toBe(dealt(false, CHAMP));
    expect(dealt(true, BULL)).toBe(dealt(false, BULL));
  });
  it('mon.minotaur.immune (8437): never Frightened', () => { immune(big(['A..MM', '...MM']), 'M', ['frightened']); });
  it('mon.minotaur.darkvision (8438): 9" into Darkness', () => {
    const d = (rows: string[]): boolean => sees(field(rows, { M: BULL }, {}, { dark: true }), 'M', 'A').cover;
    expect([d(['MM........A', 'MM.........']), d(['MM..........A', 'MM...........'])]).toEqual([false, true]);
  });
});

describe('Night Hag', () => {
  it('mon.night-hag (8440): the profile, and an activation with the curse and then the claws', () => {
    const t = field(['A...H'], { H: HAG });
    expect(t.u('H')).toMatchObject({ hp: 35, sz: 1, lvl: 6 });
    t.dice([20, 2, 'Nightmare'], [10, 5, 'Cursed Claws']).start('H');
    expect([has(t, 'A', 'cursed'), t.u('A').hp, t.left]).toEqual([true, 53, 0]);
  });
  it('mon.night-hag.nightmare-curse (8449): a SPI Check of the nearest visible enemy within 12", and Disadvantage for a sleeper', () => {
    const pass = field(['A..........HB'.replace('B', '.')], { H: HAG }).dice([20, 20, 'Nightmare']).start('H');
    expect([has(pass, 'A', 'cursed'), pass.left]).toEqual([false, 0]);
    const far = field(['A.............H'], { H: HAG }).dice().start('H');
    expect(has(far, 'A', 'cursed')).toBe(false);
    const sleep = field(['A...........H'], { H: HAG }, { A: { cond: { sleeping: true } } }).dice([20, 20, 'Nightmare'], [20, 1, 'Nightmare']).start('H');
    expect(has(sleep, 'A', 'cursed')).toBe(true);
    // Engaged, there is no curse from the step: the claws alone.
    const near = field(['AH'], { H: HAG }, { A: { av: 30 } }).dice([10, 5, 'Cursed Claws']).start('H');
    expect([has(near, 'A', 'cursed'), near.left]).toEqual([false, 0]);
  });
  it('mon.night-hag.ethereal-step (8450): at half HP and on 5+, Incorporeal until the end of the round, away to the edge, and no claws', () => {
    const rows = ['..........', '....AH....', '..........', '..........', '..........', '..........', '..........', '..........', '..........'];
    const t = field(rows, { H: { m: HAG, hp: 17 } }).dice([6, 5, 'AI Step 2']).start('H');
    expect(at(t, 'H')[1]).toBe(0);
    expect([t.u('A').hp, t.left, burn(t, 'H', 'fire')]).toEqual([60, 0, 9]);
    expect(attacks(t)).toEqual([]);
    const swung = (x: Table): number => { const was = x.u('H').hp; x.set((s) => { s.units[x.id('A')].sq = s.units[x.id('H')].sq + 1; }); x.free().start('A').dice([4, 3]).act('attack:0', 'H'); return was - x.u('H').hp; };
    const armed = (): Table => field(rows, { H: { m: HAG, hp: 17 }, A: hero({ plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.club', q: 1 }] } }) }).dice([6, 5, 'AI Step 2']).start('H');
    const now = swung(armed()), later = swung(armed().round());
    expect(now).toBeLessThan(later);
  });
  it('mon.night-hag.ethereal-step (8450): not above half HP, and not on a 4', () => {
    const full = field(['AH'], { H: { m: HAG, hp: 18 } }).dice([10, 5, 'Cursed Claws']).start('H');
    expect([at(full, 'H'), full.left]).toEqual([[1, 0], 0]);
    const low = field(['AH'], { H: { m: HAG, hp: 17 } }).dice([6, 4, 'AI Step 2'], [10, 5, 'Cursed Claws']).start('H');
    expect([low.u('A').hp, low.left]).toEqual([53, 0]);
  });
  it('mon.night-hag.cursed-claws (8453): 1d10 + 2 slashing, and damage curses', () => {
    const t = field(['AH'], { H: HAG }).dice([10, 5, 'Cursed Claws']).start('H');
    expect([t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([53, true]);
  });
  it('mon.night-hag.resistant (8456): half of arcane damage', () => {
    const t = field(['A...H'], { H: HAG });
    expect([burn(t, 'H', 'arcane'), burn(t, 'H', 'fire')]).toEqual([4, 9]);
  });
});

describe('Forsaken Archer', () => {
  it('mon.forsaken-archer (8458): the profile, and an activation that shoots the Cursed one and not the nearer one', () => {
    const t = field(['R.....B.....A'], { R: ARCH }, { A: { cond: { cursed: true } } });
    expect(t.u('R')).toMatchObject({ hp: 26, sz: 1, lvl: 6 });
    t.dice([10, 3, 'Cursed Longbow'], [10, 4, 'Cursed Longbow'], [10, 5, 'Cursed Longbow'], [10, 1], [10, 1], [10, 1]).start('R');
    expect([t.u('B').hp, t.u('A').hp < 60, at(t, 'R')]).toEqual([60, true, [0, 0]]);
  });
  it('mon.forsaken-archer.mark-the-cursed (8467): the nearest visible enemy when nobody is Cursed, and a Cursed one out of range does not count', () => {
    const t = field(['R.....B.....A'], { R: ARCH }).dice([10, 3], [10, 4], [10, 5]).start('R');
    expect([t.u('B').hp, t.u('A').hp]).toEqual([48, 60]);
    const far = field(['R.....B..............A'], { R: ARCH }, { A: { cond: { cursed: true } } }).dice([10, 3], [10, 4], [10, 5]).start('R');
    expect([far.u('B').hp, far.u('A').hp]).toEqual([48, 60]);
  });
  it('mon.forsaken-archer.cursed-longbow (8470): 3d10 piercing at 20", and damage curses', () => {
    const t = field(['R...................A'], { R: ARCH }).dice([10, 3], [10, 4], [10, 5]).start('R');
    expect([t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([48, true]);
    const none = field(['R.....A'], { R: ARCH }, { A: { av: 30 } }).dice([10, 3], [10, 4], [10, 5]).start('R');
    expect(has(none, 'A', 'cursed')).toBe(false);
  });
  it('mon.forsaken-archer.undead (8473): Immune to four conditions', () => { immune(field(['A...R'], { R: ARCH }), 'R', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.forsaken-archer.deadeye (8474): no Cover from terrain or Darkness, but Cover from a combatant stands', () => {
    const cov = (rows: string[], m: string, o: Partial<TableOpts> = {}, inCover = false): boolean => {
      const t = field(rows, { R: m, K: SKEL }, {}, o);
      if (inCover) t.set((s) => { const type = s.map.type.slice(); type[t.u('A').sq] = 1; s.map = { ...s.map, type }; });
      return sees(t, 'R', 'A').cover;
    };
    expect([cov(['R....A'], HAG, {}, true), cov(['R....A'], ARCH, {}, true)]).toEqual([true, false]);
    expect([cov(['R.........A'], HAG, { dark: true }), cov(['R.........A'], ARCH, { dark: true })]).toEqual([true, false]);
    expect(cov(['R..K.A'], ARCH)).toBe(true);
  });
  it('mon.forsaken-archer.hateful-volley (8475): Advantage on the damage of the longbow against a Cursed target alone', () => {
    const t = field(['R.....A'], { R: ARCH }, { A: { cond: { cursed: true } } }).dice([10, 1], [10, 2], [10, 3], [10, 4]).start('R');
    expect([t.u('A').hp, t.left]).toEqual([60 - 9, 0]);
    const plain = field(['R.....A'], { R: ARCH }).dice([10, 1], [10, 2], [10, 3]).start('R');
    expect([plain.u('A').hp, plain.left]).toEqual([54, 0]);
  });
  it('mon.forsaken-archer.darkvision (8476): Darkvision 9"', () => {
    const t = field(['R...A'], { R: ARCH }, {}, { dark: true });
    expect(mods(t.s, 'darkvision', t.id('R'), {}).map(amount)).toEqual([9]);
  });
});

describe('Forsaken Knight', () => {
  it('mon.forsaken-knight (8478): the profile, and an activation that crosses Difficult Terrain at full Speed and strikes', () => {
    const t = field(['AddddK'], { K: KNIGHT });
    expect(t.u('K')).toMatchObject({ hp: 38, sz: 1, lvl: 6 });
    t.dice([12, 5, 'Flamberge']).start('K');
    expect([t.u('A').hp, at(t, 'K'), t.left]).toEqual([52, [1, 0], 0]);
  });
  it('mon.forsaken-knight.flamberge (8487): 1d12 + 3 slashing', () => { expect(field(['AK'], { K: KNIGHT }).dice([12, 4, 'Flamberge']).start('K').u('A').hp).toBe(53); });
  it('mon.forsaken-knight.undead (8490): Immune to four conditions', () => { immune(field(['A...K'], { K: KNIGHT }), 'K', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.forsaken-knight.stalwart (8491): a blunt Critical Hit neither halves their AV nor knocks them Prone', () => {
    const t = swing(KNIGHT, 'wpn.club', [[4, 4], [4, 2]]);
    expect([t.u('M').hp, has(t, 'M', 'prone')]).toEqual([38 - 6, false]);
  });
  it('mon.forsaken-knight.doomed-advance (8492): Difficult Terrain costs them nothing extra, and they are never Slowed', () => {
    const t = field(['AddddK'], { K: KNIGHT }).dice([12, 5, 'Flamberge']).start('K');
    expect(t.u('A').hp).toBe(52);
    immune(t, 'K', ['slowed']);
    const champ = field(['AdddddC'], { C: CHAMP }).dice().start('C');
    // Somebody else with Speed 4 does not get there.
    expect(at(champ, 'C')[0]).toBeGreaterThan(1);
  });
  it('mon.forsaken-knight.darkvision (8493): 9" into Darkness', () => {
    expect(sees(field(['K........A'], { K: KNIGHT }, {}, { dark: true }), 'K', 'A').cover).toBe(false);
    expect(sees(field(['K.........A'], { K: KNIGHT }, {}, { dark: true }), 'K', 'A').cover).toBe(true);
  });
});

describe('Forsaken Duelist', () => {
  const armed = (x: Partial<Who> = {}): Who => hero({ plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
  it('mon.forsaken-duelist (8495): the profile, and an activation that starts Engaged and strikes twice', () => {
    const t = field(['AD'], { D: DUEL });
    expect(t.u('D')).toMatchObject({ hp: 40, sz: 1, lvl: 7 });
    t.dice([8, 3, 'Rapier'], [8, 4, 'Rapier']).start('D');
    expect([t.u('A').hp, t.left]).toEqual([60 - 15, 0]);
  });
  it('mon.forsaken-duelist.duelists-thrust (8504): Engaged, they stay and take the Engaged enemy with the lowest HP', () => {
    const t = field(['ADB'], { D: DUEL }, { A: { hp: 50 }, B: { hp: 40 } }).dice([8, 3, 'Rapier'], [8, 4, 'Rapier']).start('D');
    expect([t.u('A').hp, t.u('B').hp, at(t, 'D')]).toEqual([50, 25, [1, 0]]);
    // Not Engaged at the start, they move as anybody does.
    const far = field(['A....D'], { D: DUEL }).dice([8, 3, 'Rapier'], [8, 4, 'Rapier']).start('D');
    expect(at(far, 'D')).toEqual([1, 0]);
  });
  it('mon.forsaken-duelist.multi-attack (8507) and mon.forsaken-duelist.rapier (8508): two attacks of 1d8 + 4 piercing, each against AV', () => {
    const t = field(['AD'], { D: DUEL }, { A: { av: 2 } }).dice([8, 3, 'Rapier'], [8, 4, 'Rapier']).start('D');
    expect(attacks(t)).toHaveLength(2);
    expect(t.u('A').hp).toBe(60 - 5 - 6);
  });
  it('mon.forsaken-duelist.undead (8511): Immune to four conditions', () => { immune(field(['A...D'], { D: DUEL }), 'D', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.forsaken-duelist.evasive (8512): a melee attack rolls its base dice with Disadvantage', () => {
    const t = field(['AD'], { A: armed(), D: DUEL }).start('A').dice([10, 6], [10, 2]).act('attack:0', 'D');
    // The lower one: 2 + 3, less AV 2.
    expect([t.u('D').hp, t.left]).toEqual([37, 0]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): a Total Miss in melee is answered at once with a Rapier attack', () => {
    const t = field(['AD'], { A: armed(), D: DUEL }).start('A').dice([10, 1], [10, 1], [8, 3, 'Rapier']).act('attack:0', 'D');
    expect([t.u('A').hp, t.u('D').hp, t.left]).toEqual([53, 40, 0]);
    // A weak hit is no Total Miss.
    const hit = field(['AD'], { A: armed(), D: DUEL }).start('A').dice([10, 2], [10, 2]).act('attack:0', 'D');
    expect([hit.u('A').hp, hit.left]).toEqual([60, 0]);
    // A Total Miss from range is no melee attack.
    const bow = field(['A....D'], { A: armed({ plain: [3, 3, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } }), D: DUEL }).start('A').dice([6, 1]).act('attack:0', 'D');
    expect([bow.u('A').hp, bow.left]).toEqual([60, 0]);
  });
  it('mon.forsaken-duelist.darkvision (8514): 9" into Darkness', () => {
    expect(sees(field(['D........A'], { D: DUEL }, {}, { dark: true }), 'D', 'A').cover).toBe(false);
    expect(sees(field(['D.........A'], { D: DUEL }, {}, { dark: true }), 'D', 'A').cover).toBe(true);
  });
});
