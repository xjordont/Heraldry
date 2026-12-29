// Audit of the Bestiary from the Werewolf to the Spectre (8163-8334). Every result is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { maxHp, sum } from '../../src/engine/query.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond, heal } from '../../src/engine/unit.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-3'); });

const WOLF = 'mon.werewolf', DRAKE = 'mon.green-dragon', WAR = 'mon.undead-warrior', BOW = 'mon.undead-crossbowman', GHOUL = 'mon.ghoul', CORPSE = 'mon.possessed-corpse', SKULL = 'mon.ember-skull', RAT = 'mon.wererat', SPECTRE = 'mon.spectre', GOB = 'mon.basic.goblin';
type D = [number, number, string?];
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? { plain: [0, 0, 0, 0], hp: 40, ...h[ch] } : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who });
};
const big = (row: string): string[] => [row, row.replace(/[A-V]/g, '.'), row.replace(/[A-V]/g, '.')];
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const lay = (t: Table, who: string, c: CondName, x: Record<string, unknown> = {}): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, x); }); };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const hurt = (t: Table): unknown[] => t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type]);
const hpOf = (t: Table, ...l: string[]): number[] => l.map((x) => t.u(x).hp);
const burn = (t: Table, who: string, type: DmgType, n: number): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  return was - t.u(who).hp;
};
const conds: CondName[] = ['bleeding', 'frightened', 'sleeping', 'poisoned'];
const takes = (m: string): CondName[] => conds.filter((c) => { const t = m === DRAKE ? field(big('A.....WWW'), { W: m }) : field(['A...W'], { W: m }); lay(t, 'W', c, c === 'poisoned' ? { d: 4 } : {}); return has(t, 'W', c); });
const suffers = (m: string, type: DmgType): number => burn(m === DRAKE ? field(big('A.....WWW'), { W: m }) : field(['A...W'], { W: m }), 'W', type, 5);
/** STR 3 and a dagger: 1d4 + 3, on a 3 of the die. */
const stab = (m: string, e = 'wpn.dagger', qual?: string[], d: D[] = [[4, 3]], str = 3): number => {
  const t = field(['AW'], { W: m, A: { plain: [str, str, 0, 0], ap: 3, rec: { items: [{ e, q: 1, ...(qual ? { qual } : {}) }] } } }).start('A').dice(...d as [number, number][]).act('attack:0', 'W');
  return t.u('W').hpMax - t.u('W').hp;
};
const unseen = (m: string, row: string, who = 'A'): boolean => { const t = field([row], { W: m }); lay(t, who, 'hidden'); return has(t, who, 'hidden'); };

describe('audit: Werewolf', () => {
  it('audit mon.werewolf (8163): Bleeding from the first round gives Advantage in the second', () => {
    const t = field(['AW'], { W: WOLF }).dice([12, 5, 'Rending'], [12, 6, 'Savage'], [20, 2, 'Savage']).start('W');
    expect(has(t, 'A', 'bleeding')).toBe(true);
    t.end().round();
    const was = t.u('A').hp;
    t.dice([12, 5, 'Rending'], [12, 9, 'Rending'], [12, 7, 'Savage'], [12, 2, 'Savage'], [20, 15, 'Savage']).start('W');
    expect([was - t.u('A').hp, t.left]).toEqual([16, 0]);
  });
  it('audit mon.werewolf.run-down (8172): attacks whoever they end beside when the Bleeding enemy is out of reach', () => {
    const t = field(['W..........B', '.........A..'], { W: WOLF }, { B: { cond: { bleeding: true } } }).dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect([at(t, 'W'), attacks(t), t.left]).toEqual([[8, 0], ['Rending Claws>A', 'Savage Bite>A'], 0]);
  });
  it('audit mon.werewolf.run-down (8172): of two equally near Bleeding enemies, the one with the lowest HP (7685)', () => {
    const t = field(['A....W....B'], { W: WOLF }, { A: { cond: { bleeding: true } }, B: { hp: 30, cond: { bleeding: true } } }).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>B', 'Savage Bite>B']);
  });
  it('audit mon.werewolf.run-down (8172): Immobilized beside one enemy, they still attack that one', () => {
    const t = field(['AW....B'], { W: { m: WOLF, cond: { immobilized: true } } }, { B: { cond: { bleeding: true } } }).dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect([at(t, 'W'), attacks(t)]).toEqual([[1, 0], ['Rending Claws>A', 'Savage Bite>A']]);
  });
  it('audit mon.werewolf.run-down (8172, R-319): stays with an Engaged enemy when no attack against the Bleeding one can be made yet', () => {
    const t = field(['AW..........B'], { W: WOLF }, { A: { ap: 0 }, B: { cond: { bleeding: true } } }).start('W');
    expect([at(t, 'W'), attacks(t)]).toEqual([[1, 0], ['Rending Claws>A', 'Savage Bite>A']]);
  });
  it('audit mon.werewolf.multi-attack (8175): the Bite goes to the other enemy when the Claws have felled the first', () => {
    const t = field(['AWB'], { W: WOLF, A: { m: GOB, side: 0, hp: 1 } }).start('W');
    expect(t.u('A').hp).toBe(0);
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Savage Bite>B']);
  });
  it('audit mon.werewolf.rending-claws (8176): mundane damage that AV reduces', () => {
    const t = field(['AW'], { W: WOLF }, { A: { av: 3 } }).dice([12, 9, 'Rending'], [12, 5, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(hurt(t)).toEqual([[6, 'slashing'], [2, 'piercing']]);
  });
  it('audit mon.werewolf.savage-bite (8177): nothing on a Total Miss, and no Bleeding for the Immune', () => {
    const t = field(['AW'], { W: WOLF }).dice([12, 3, 'Rending'], [12, 1, 'Savage']).start('W');
    expect([has(t, 'A', 'bleeding'), t.left]).toEqual([false, 0]);
    const im = field(['AW'], { W: WOLF }, { A: { rules: ['sa.undead'] } }).start('W');
    expect(has(im, 'A', 'bleeding')).toBe(false);
  });
  it('audit mon.werewolf.lycanthrope (8180): holy weapon damage is never resisted, but doubled (8184)', () => {
    // Sunblade in both hands: 4 on 1d12, and 9 for STR, are 13 holy, which AV does not reduce, doubled.
    expect(stab(WOLF, 'itm.sunblade', undefined, [[12, 4]], 9)).toBe(26);
  });
  it('audit mon.werewolf.scent-of-blood (8181): one Bleeding enemy gives no Advantage against another', () => {
    const t = field(['AW....B'], { W: { m: WOLF, cond: { immobilized: true } } }, { B: { cond: { bleeding: true } } }).dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(t.left).toBe(0);
  });
  it('audit mon.werewolf.keen-senses (8182): needs LOS, and takes Hidden away from whoever has it', () => {
    expect(unseen(WOLF, 'W..#.A')).toBe(true);
    const t = field(['W...........c.A', '...............'], { W: WOLF });
    lay(t, 'A', 'hidden'); expect(has(t, 'A', 'hidden')).toBe(true);
    t.set((s) => { s.units[t.id('A')].sq = 9; });
    t.start('W');
    expect(has(t, 'A', 'hidden')).toBe(false);
  });
  it('audit mon.werewolf.immune (8183): Immune to Bleeding alone', () => { expect(takes(WOLF)).toEqual(['frightened', 'sleeping', 'poisoned']); });
  it('audit mon.werewolf.vulnerable (8184): holy alone', () => { expect([suffers(WOLF, 'holy'), suffers(WOLF, 'fire')]).toEqual([10, 5]); });
});

describe('audit: Green Dragon', () => {
  const bites: [number, number, string][] = [[12, 11, 'Bite'], [10, 9, 'Claws'], [10, 7, 'Claws']];
  it('audit mon.green-dragon (8186): AV 6 against a physical attack', () => {
    const t = field(big('AWWW'), { W: DRAKE, A: { plain: [9, 9, 0, 0], ap: 3, rules: ['sa.fearless'], rec: { items: [{ e: 'wpn.dagger', q: 1 }] } } }).start('A').dice([4, 3]).act('attack:0', 'W');
    expect(hpOf(t, 'W')).toEqual([78 - (3 + 9 - 6)]);
  });
  it('audit mon.green-dragon.poison-breath (8195): not when nobody stands within the 5" of the Cone', () => {
    const t = field(big('A.......WWW'), { W: DRAKE }).dice([6, 6, 'Poison Breath'], ...bites);
    t.free().start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
  });
  it('audit mon.green-dragon.poison-breath (8195): one roll for all, nothing to the Immune ally or the Dragon', () => {
    const t = field(['A.XWWW', 'B.YWWW', '..ZWWW'], { W: DRAKE, X: GHOUL, Y: GHOUL, Z: GHOUL }).dice([2, 1, 'Primary'], [6, 5, 'Poison Breath'], [2, 1, 'Poison Breath'], [8, 2], [8, 3], [8, 4], [8, 5]).start('W');
    expect(hpOf(t, 'A', 'B', 'X', 'Y', 'Z', 'W')).toEqual([26, 26, 10, 10, 10, 78]);
  });
  it('audit mon.green-dragon.poison-breath (8195): two enemies with an ally between them before one alone', () => {
    const t = field(['A.XWWW...C', 'B..WWW....', '...WWW....'], { W: DRAKE, X: GHOUL }).start('W');
    for (let i = 0; i < 30 && attacks(t).length; i++) t.end().set((st) => { for (const u of st.units) u.hp = u.id === t.id('W') ? 78 : 40; }).start('W');
    expect(attacks(t)).toEqual([]);
    const [a, b, c] = hpOf(t, 'A', 'B', 'C');
    expect([a < 40, a === b, c]).toEqual([true, true, 40]);
  });
  it('audit mon.green-dragon.multi-attack (8198): all three at the Engaged enemy with the lowest HP', () => {
    const t = field(['AWWW', '.WWW', 'BWWW'], { W: DRAKE }, { B: { hp: 30 } }).dice([6, 2, 'Poison Breath'], ...bites).start('W');
    expect(attacks(t)).toEqual(['Bite>B', 'Claws>B', 'Claws>B']);
  });
  it('audit mon.green-dragon.bite, mon.green-dragon.claws (8199, 8200): AV reduces each one', () => {
    const t = field(big('AWWW'), { W: DRAKE }, { A: { av: 4 } }).dice([6, 2, 'Poison Breath'], ...bites).start('W');
    expect(hurt(t)).toEqual([[7, 'piercing'], [5, 'slashing'], [3, 'slashing']]);
  });
  it('audit mon.green-dragon.fly (8203): over a chasm that nobody can walk', () => {
    const t = field(['A...iiWWW', '....iiWWW', '....iiWWW'], { W: DRAKE }).dice(...bites).start('W');
    expect([at(t, 'W'), t.left]).toEqual([[1, 0], 0]);
  });
  it('audit mon.green-dragon.frightful-presence (8204): a wall stops it, no Monster checks, and one Immune stays calm', () => {
    const wall = field(['A..#..WWW', '...#..WWW', '...#..WWW'], { W: DRAKE }).start('A');
    // RC532 9.6 (Terror Aura): "Blocking Terrain stops both, as it stops an Aura (2.7.3)." No die is rolled.
    expect([has(wall, 'A', 'frightened'), wall.evs('check').length]).toEqual([false, 0]);
    const clear = field(['A.....WWW', '......WWW', '......WWW'], { W: DRAKE }).dice([20, 2, 'Frightful']).start('A');
    expect(has(clear, 'A', 'frightened')).toBe(true);
    const m = field(big('A...WWW'), { W: DRAKE, A: { m: GOB, side: 0 } }).start('A');
    expect(has(m, 'A', 'frightened')).toBe(false);
    const im = field(big('A...WWW'), { W: DRAKE }, { A: { rules: ['sa.undead'] } }).start('A');
    expect(has(im, 'A', 'frightened')).toBe(false);
    const own = field(['A..WWW', '...WWW', '...WWW'], { W: DRAKE }).start('W');
    expect(has(own, 'A', 'frightened')).toBe(false);
  });
  it('audit mon.green-dragon.resistant (8205): poison alone', () => { expect([suffers(DRAKE, 'poison'), suffers(DRAKE, 'acid')]).toEqual([2, 5]); });
  it('audit mon.green-dragon.immune (8206): Frightened alone', () => { expect(takes(DRAKE)).toEqual(['bleeding', 'sleeping', 'poisoned']); });
});

describe('audit: Undead Warrior and Undead Crossbowman', () => {
  const av = (t: Table): number => sum(t.s, 'av', t.id('W'));
  it('audit mon.undead-warrior (8210): walks 5" and no farther', () => { expect(at(field(['A.........W'], { W: WAR }).start('W'), 'W')).toEqual([5, 0]); });
  it('audit mon.undead-warrior.notched-blade (8219): no legal attack at 2"', () => {
    const t = field(['A.W'], { W: { m: WAR, cond: { immobilized: true } } }).dice().start('W');
    expect(attacks(t)).toEqual([]);
  });
  it('audit mon.undead-warrior.shield-wall (8223): takes 1 off a real blow, for both, and ends with the partner', () => {
    const t = field(['AWX'], { W: WAR, X: WAR, A: { plain: [3, 3, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.dagger', q: 1 }] } } }).start('A').dice([4, 2]).act('attack:0', 'W');
    expect(hpOf(t, 'W')).toEqual([6 - (2 + 3 - 1)]);
    expect(sum(t.s, 'av', t.id('X'))).toBe(1);
    t.free(); burn(t, 'X', 'fire', 20);
    expect(av(t)).toBe(0);
  });
  it('audit mon.undead-warrior.shield-wall (8223): an Undead of the enemy is no ally, and a Resting one is', () => {
    expect(av(field(['A..WX'], { W: WAR, X: { m: GHOUL, side: 0 } }))).toBe(0);
    expect(av(field(['A..WX'], { W: { m: WAR, group: 1 }, X: { m: WAR, group: 2, asleep: true } }))).toBe(1);
  });
  for (const [m, l] of [[WAR, '8222, 8224'], [BOW, '8239, 8241'], [GHOUL, '8257, 8259'], [CORPSE, '8274, 8276'], [SPECTRE, '8331, 8332']] as const) {
    it(`audit ${m}.undead, ${m}.immune (${l}): each condition, poison damage alone, and Stunned still works`, () => {
      expect([takes(m), suffers(m, 'poison'), suffers(m, 'acid')]).toEqual([[], 0, 5]);
      const t = field(['A...W'], { W: m }); lay(t, 'W', 'stunned'); expect(has(t, 'W', 'stunned')).toBe(true);
    });
  }
  it('audit mon.ember-skull.undead (8294): each condition, but poison damage hurts, for no line says otherwise', () => { expect([takes(SKULL), suffers(SKULL, 'poison')]).toEqual([[], 5]); });
  it('audit mon.undead-warrior.darkvision, mon.undead-crossbowman.darkvision, mon.spectre.darkvision (8225, 8242, 8334): 9", and none for the others', () => {
    expect([WAR, BOW, SPECTRE, GHOUL, CORPSE, SKULL, RAT, WOLF].map((m) => { const t = field(['A...W'], { W: m }); return sum(t.s, 'darkvision', t.id('W')); })).toEqual([9, 9, 9, 0, 0, 0, 0, 0]);
  });
  const shot = (rows: string[], m: Record<string, string | Who>, ...d: [number, number, string][]): Table => field(rows, { W: BOW, ...m }).dice(...d).start('W');
  it('audit mon.undead-crossbowman (8227): stands still to shoot at an enemy in range', () => { expect(at(shot(['A...W'], {}, [6, 3, 'Crossbow']), 'W')).toEqual([4, 0]); });
  it('audit mon.undead-crossbowman.crossbow (8236): shoots an Engaged enemy at 1", where they are no volley of their own', () => {
    const t = shot(['AW'], {}, [6, 3, 'Crossbow']);
    expect([hpOf(t, 'A'), t.left]).toEqual([[34], 0]);
  });
  it('audit mon.undead-crossbowman.focused-volley (8240): 8" counts diagonals, and two Undead give one Advantage', () => {
    // Six across and one diagonal: 6 + 1.5 = 7.5". Seven across and one diagonal: 8.5".
    expect(shot(['XA......', 'Y.......W'.slice(0, 8), '.......W'], { X: WAR, Y: WAR }, [6, 1, 'Crossbow'], [6, 5, 'Crossbow']).left).toBe(0);
    const far = shot(['XA........', '.........W'], { X: WAR }, [6, 3, 'Crossbow']);
    expect([hpOf(far, 'A'), far.left]).toEqual([[34], 0]);
  });
  it('audit mon.undead-crossbowman.focused-volley (8240): a Knocked Out target is never Engaged (1475)', () => {
    const t = field(['A....W', 'X.....'], { W: BOW, X: WAR }, { A: { hp: 0, cond: { knockedOut: true } } }).start('W');
    expect(attacks(t)).toEqual(['Crossbow>A']);
    expect(t.last.find((e) => e.t === 'damage.roll')!.adv).toEqual([]);
  });
  it('audit mon.undead-crossbowman.focused-volley (8240): a Large enemy, engaged at a far corner by a diagonal ally', () => {
    const t = shot(['X..........', '.AA......W.', '.AA........'], { X: GHOUL, A: { m: 'mon.basic.ogre', side: 0 } }, [6, 2, 'Crossbow'], [6, 5, 'Crossbow']);
    expect(t.left).toBe(0);
  });
});

describe('audit: Ghoul and Possessed Corpse', () => {
  it('audit mon.ghoul (8244): 6" of movement', () => { expect(at(field(['A.........W'], { W: GHOUL }).start('W'), 'W')).toEqual([4, 0]); });
  it('audit mon.ghoul.claws (8253): never Slows', () => {
    const t = field(['WA'], { W: GHOUL }).dice([2, 1], [6, 4, 'Claws']).start('W');
    expect([has(t, 'A', 'slowed'), t.last.filter((e) => e.t === 'check').length]).toEqual([false, 0]);
  });
  it('audit mon.ghoul.bite (8254): AV that stops it all stops the rot, and Slowed goes after their next activation', () => {
    expect(has(field(['WA'], { W: GHOUL }, { A: { av: 9 } }).dice([2, 2], [6, 4, 'Bite']).start('W'), 'A', 'slowed')).toBe(false);
    const t = field(['WA'], { W: GHOUL }).dice([2, 2], [6, 4, 'Bite'], [20, 2, 'Bite']).start('W').end().round();
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.start('A').end();
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('audit mon.ghoul.pack-tactics (8258): an ally who is no Undead counts, diagonally too, and an enemy does not', () => {
    const go = (x: string | Who, ...d: [number, number, string?][]): number => field(['WA.', '..X'], { W: GHOUL, X: x }).dice([2, 1], ...d as [number, number][]).start('W').left;
    expect(go(GOB, [6, 2], [6, 5])).toBe(0);
    const t = field(['WA.', '..B'], { W: GHOUL }).dice([2, 1], [6, 2]).start('W');
    expect([hpOf(t, 'A'), t.left]).toEqual([[37], 0]);
  });
  it('audit mon.ghoul.keen-senses (8260): not through a wall', () => { expect([unseen(GHOUL, 'W..#.A'), unseen(GHOUL, 'W.....A')]).toEqual([true, false]); });
  const fell = (rows: string[], h: Record<string, Partial<Who>>, m: Record<string, string | Who>, ...d: [number, number, string][]): Table => { const t = field(rows, { W: CORPSE, ...m }, h).dice(...d); burn(t, 'W', 'slashing', 20); return t; };
  it('audit mon.possessed-corpse (8262): AV 1', () => { expect(stab(CORPSE)).toBe(5); });
  it('audit mon.possessed-corpse.slam (8271): AV reduces blunt damage', () => {
    expect(hurt(field(['AW'], { W: CORPSE }, { A: { av: 2 } }).dice([6, 5, 'Slam']).start('W'))).toEqual([[4, 'blunt']]);
  });
  it('audit mon.possessed-corpse.carrion-burst (8275): among equals one alone, by a roll (R-174)', () => {
    // R-174 as amended, 7685 to 7690: the lowest current HP first, and only then a die.
    const t = fell(['AWB'], { B: { hp: 12 } }, {}, [20, 2, 'Carrion']);
    expect([has(t, 'A', 'poisoned'), has(t, 'B', 'poisoned'), t.left]).toEqual([false, true, 0]);
    const e = fell(['AWB'], {}, {}, [2, 2, 'nearest'], [20, 2, 'Carrion']);
    expect([has(e, 'A', 'poisoned'), has(e, 'B', 'poisoned'), e.left]).toEqual([false, true, 0]);
  });
  it('audit mon.possessed-corpse.carrion-burst (8275): a straight step and a diagonal are 2.5", too far', () => {
    expect(has(fell(['W..', '..A'], {}, {}), 'A', 'poisoned')).toBe(false);
  });
  it('audit mon.possessed-corpse.carrion-burst (8275): an Immune ally who stands nearest takes it for the rest', () => {
    const t = fell(['XW.A'], {}, { X: WAR });
    expect([has(t, 'X', 'poisoned'), has(t, 'A', 'poisoned')]).toEqual([false, false]);
  });
  it('audit mon.possessed-corpse.carrion-burst (8275): the one who fells them with a blade, once', () => {
    const t = field(['AW'], { W: { m: CORPSE, hp: 2 }, A: { plain: [3, 3, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.dagger', q: 1 }] } } }).start('A').dice([4, 3], [20, 2, 'Carrion']).act('attack:0', 'W');
    expect([has(t, 'A', 'poisoned'), t.left]).toEqual([true, 0]);
  });
  it('audit mon.possessed-corpse.vulnerable (8277): fire alone', () => { expect([burn(field(['A...W'], { W: CORPSE }), 'W', 'fire', 4), suffers(CORPSE, 'ice')]).toEqual([8, 5]); });
});

describe('audit: Ember Skull', () => {
  const ray = (n: number): [number, number, string] => [6, n, 'Fire Ray'];
  it('audit mon.ember-skull (8279): AV 0', () => { expect(stab(SKULL)).toBe(6); });
  it('audit mon.ember-skull.multi-attack (8288): also while Engaged, and past an Invisible enemy', () => {
    const t = field(['AW....B'], { W: SKULL }).dice(ray(3), ray(4)).start('W');
    expect([...attacks(t)].sort()).toEqual(['Fire Ray>A', 'Fire Ray>B']);
    const h = field(['B...W......C', '.......A'], { W: SKULL }); lay(h, 'A', 'invisible');
    h.dice(ray(3), ray(4)).start('W');
    expect([...attacks(h)].sort()).toEqual(['Fire Ray>B', 'Fire Ray>C']);
  });
  it('audit mon.ember-skull.multi-attack (8288): the second nearest gets the second Ray when the first has fallen', () => {
    const t = field(['A..W....B....C'], { W: SKULL, A: { m: GOB, side: 0, hp: 1 } }).start('W');
    expect(attacks(t)).toEqual(['Fire Ray>A', 'Fire Ray>B']);
  });
  it('audit mon.ember-skull.fire-ray (8289): AV does not reduce fire, and at 11" they come closer', () => {
    // One Ray against each of the two nearest: a lone enemy gets one (D-669).
    const t = field(['A..........W'], { W: SKULL }, { A: { av: 5 } }).dice(ray(3)).start('W');
    expect([at(t, 'W'), hurt(t)]).toEqual([[10, 0], [[5, 'fire']]]);
  });
  it('audit mon.ember-skull.small, mon.wererat.small (8292, 8312): Size S, and the Spectre is not', () => { expect([SKULL, RAT, SPECTRE].map((m) => field(['A...W'], { W: m }).u('W').sz)).toEqual([0, 0, 1]); });
  it('audit mon.ember-skull.fly (8293): 8" in the air, and 4" on foot', () => {
    const t = field(['A...W'], { W: SKULL });
    expect([sum(t.s, 'fly', t.id('W')), t.u('W').spd]).toEqual([8, 8]);
  });
  it('audit mon.ember-skull.light-source (8295): they cannot be Hidden (785), and in the dark they light 2" and not 3"', () => {
    const t = field(['A...W'], { W: SKULL }); lay(t, 'W', 'hidden'); t.start('A').end();
    expect(has(t, 'W', 'hidden')).toBe(false);
    const go = (row: string): boolean => { const d = table({ rows: [row], dark: true, who: { A: { plain: [0, 0, 0, 0] }, B: { m: GOB }, W: { m: SKULL, side: 0 } } } as never); lay(d, 'A', 'hidden'); d.start('A').end(); return has(d, 'A', 'hidden'); };
    expect([go('B......A.W'), go('B.....A..W')]).toEqual([false, true]);
  });
  it('audit mon.ember-skull.resistant, mon.ember-skull.vulnerable (8296, 8297): fire, and ice', () => { expect([suffers(SKULL, 'fire'), suffers(SKULL, 'ice'), suffers(SKULL, 'holy')]).toEqual([2, 10, 5]); });
});

describe('audit: Wererat', () => {
  it('audit mon.wererat (8299): 7" of movement', () => { expect(at(field(['A.........W'], { W: RAT }).start('W'), 'W')).toEqual([3, 0]); });
  it('audit mon.wererat.rusted-blade (8308): no Check', () => {
    const t = field(['AW'], { W: RAT }, { A: { av: 2 } }).dice([2, 1], [6, 5, 'Rusted']).start('W');
    expect([hurt(t), t.left]).toEqual([[[7, 'slashing']], 0]);
  });
  it('audit mon.wererat.bite (8309): an Immune target is not Poisoned, and nor is one whose AV stopped it', () => {
    expect(has(field(['AW'], { W: RAT }, { A: { rules: ['sa.undead'] } }).start('W'), 'A', 'poisoned')).toBe(false);
    expect(has(field(['AW'], { W: RAT }, { A: { av: 9 } }).dice([2, 2], [4, 3, 'Bite']).start('W'), 'A', 'poisoned')).toBe(false);
  });
  it('audit mon.wererat.lycanthrope (8313): holy weapon damage in full', () => { expect(stab(RAT, 'itm.sunblade', undefined, [[12, 4]], 9)).toBe(13); });
  it('audit mon.wererat.skitter (8314): after a Total Miss too, and no Reflex Attack follows a Shift', () => {
    const t = field(['AW....c'], { W: RAT }).dice([2, 1], [6, 1, 'Rusted']).start('W');
    expect([at(t, 'W'), hpOf(t, 'A'), t.asked.some((a) => /reflex/i.test(a.title))]).toEqual([[3, 0], [40], false]);
  });
  it('audit mon.wererat.skitter (8314): stays in Cover that they have, goes to the nearest, and not at all when Immobilized', () => {
    const go = (rows: string[], x: Partial<Who> = {}): [number, number] => at(field(rows, { W: { m: RAT, ...x } }).dice([2, 1], [6, 3, 'Rusted']).start('W'), 'W');
    const t = field(['.AW..c'], { W: RAT });
    t.set((s) => { const type = s.map.type.slice(); type[2] = 1; s.map = { ...s.map, type }; });
    expect(at(t.dice([2, 1], [6, 3, 'Rusted']).start('W'), 'W')).toEqual([2, 0]);
    expect(go(['c...AW..c'])).toEqual([7, 0]);
    expect(go(['AW....c'], { cond: { immobilized: true } })).toEqual([1, 0]);
  });
  it('audit mon.wererat.skitter (8314): round a hazard that lies in the way', () => {
    const t = field(['.....', 'AWx.c', '#####'], { W: RAT }).dice([2, 1], [6, 3, 'Rusted']).start('W');
    // 1343: a diagonal square costs 1" of Shift distance, so two diagonals lead round the hazard at (2, 1).
    expect(at(t, 'W')).toEqual([3, 1]);
    expect(t.evs('step').map((e) => e.sq)).toEqual([t.sq(2, 0), t.sq(3, 1)]);
  });
  it('audit mon.wererat.keen-senses (8315): not through a wall', () => { expect([unseen(RAT, 'W..#.A'), unseen(RAT, 'W.....A')]).toEqual([true, false]); });
});

describe('audit: Spectre', () => {
  const touch = (n: number): [number, number, string] => [8, n, 'Draining'];
  it('audit mon.spectre (8317): AV 0, and half of a blade', () => { expect(stab(SPECTRE)).toBe(3); });
  it('audit mon.spectre.draining-touch (8326): two Spectres do not add up, and healing stops at the lower maximum', () => {
    const t = field(['WAX'], { W: SPECTRE, X: SPECTRE }), top = t.u('A').hpMax;
    t.set((s) => { s.units[t.id('A')].hp = top; });
    t.dice(touch(4), touch(6)).start('W').end().start('X').end();
    expect([maxHp(t.s, t.u('A')), t.u('A').hp]).toEqual([top - 6, top - 10]);
    t.round().run((g) => { heal(g, g.s.units[t.id('A')], 99); });
    expect(t.u('A').hp).toBe(top - 6);
  });
  it('audit mon.spectre.draining-touch (8326): AV does not reduce necrotic damage', () => {
    const t = field(['WA'], { W: SPECTRE }, { A: { av: 5 } }).dice(touch(4)).start('W');
    expect(t.u('A').hpMax - maxHp(t.s, t.u('A'))).toBe(4);
  });
  it('audit mon.spectre.draining-touch (8326): outlasts the Spectre and its rounds', () => {
    const t = field(['WA'], { W: SPECTRE }).dice(touch(4)).start('W').end(), top = t.u('A').hpMax;
    t.free(); burn(t, 'W', 'fire', 30); t.round().round();
    expect([t.u('W').hp, maxHp(t.s, t.u('A'))]).toEqual([0, top - 4]);
  });
  it('audit mon.spectre.fly (8329): flies 8"', () => { const t = field(['A...W'], { W: SPECTRE }); expect([sum(t.s, 'fly', t.id('W')), t.u('W').spd]).toEqual([8, 8]); });
  it('audit mon.spectre.incorporeal (8330): silver is not magic', () => {
    expect(stab(SPECTRE, 'wpn.dagger', ['qual.w.silvered'])).toBe(3);
  });
  it('audit mon.spectre.vulnerable (8333): holy alone', () => { expect([suffers(SPECTRE, 'holy'), suffers(SPECTRE, 'fire')]).toEqual([10, 5]); });
});

describe('sweep 2: Carrion Burst', () => {
  it('sweep mon.possessed-corpse.carrion-burst (8275): a Monster whose own fall has felled them does not take it for the Hero 2" away', () => {
    // The Fire Beetle falls, and its Death Flare (9386) burns the corpse, which is Vulnerable to fire: 2 is 4.
    const t = field(['XW.A'], { W: { m: CORPSE, hp: 3 }, X: { m: 'mon.fire-beetle', hp: 3 } }).dice([4, 2], [20, 2, 'Carrion']); burn(t, 'X', 'slashing', 20);
    expect([t.u('X').hp, t.u('W').hp, has(t, 'A', 'poisoned'), t.left]).toEqual([0, 0, true, 0]);
  });
  it('sweep mon.possessed-corpse.carrion-burst (8275): a Knocked Out Hero is a combatant, and still the nearest', () => {
    const t = field(['BW.A'], { W: { m: CORPSE, hp: 3 } }, { B: { hp: 0 } }).dice([20, 2, 'Carrion']); burn(t, 'W', 'slashing', 9);
    expect([has(t, 'B', 'poisoned'), has(t, 'A', 'poisoned'), t.left]).toEqual([true, false, 0]);
  });
});

describe('sweep 3: Carrion Burst', () => {
  const burst = (die: number): Table => { const t = field(['.B', 'WA'], { W: { m: CORPSE, hp: 3 } }).dice([20, die, 'Carrion']); burn(t, 'W', 'slashing', 9); return t; };
  it('sweep 3 mon.possessed-corpse.carrion-burst (8275): one straight beside them is nearer than one at the diagonal, and a 12 passes', () => {
    const t = burst(11), p = burst(12);
    expect([has(t, 'A', 'poisoned'), has(t, 'B', 'poisoned'), t.left]).toEqual([true, false, 0]);
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    expect([has(p, 'A', 'poisoned'), has(p, 'B', 'poisoned'), p.left]).toEqual([false, false, 0]);
  });
});
