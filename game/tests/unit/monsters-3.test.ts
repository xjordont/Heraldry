// The Bestiary from the Werewolf to the Spectre (8163-8334).
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { maxHp, sum } from '../../src/engine/query.ts';
import { lightOf } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-3'); });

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
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
/** Damage of one type from a hazard, without AV. */
const burn = (t: Table, who: string, type: DmgType, n = 4): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  return was - t.u(who).hp;
};
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, c === 'poisoned' ? { d: 4 } : {}); }); expect(has(t, who, c)).toBe(false); } };
const lay = (t: Table, who: string, c: CondName): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); };
const armed = (e: string, qual?: string[]): Who => hero({ plain: [3, 3, 0, 0], ap: 3, rec: { items: [{ e, q: 1, ...(qual ? { qual } : {}) }] } });
const undead = (m: string): void => { immune(field(['A...W'], { W: m }), 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']); };
const stats = (m: string): unknown => { const u = field(m.includes('dragon') ? ['A..WWW', '...WWW', '...WWW'] : ['A...W'], { W: m }).u('W'); return [u.hpMax, u.lvl, u.spd / 2, u.sz]; };

const WOLF = 'mon.werewolf', DRAKE = 'mon.green-dragon', WAR = 'mon.undead-warrior', BOW = 'mon.undead-crossbowman', GHOUL = 'mon.ghoul', CORPSE = 'mon.possessed-corpse', SKULL = 'mon.ember-skull', RAT = 'mon.wererat', SPECTRE = 'mon.spectre', GOB = 'mon.basic.goblin';

describe('Werewolf', () => {
  it('mon.werewolf (8163): a whole activation runs down the Bleeding enemy and claws and bites them', () => {
    expect(stats(WOLF)).toEqual([61, 9, 8, 1]);
    const t = field(['A...W.....B'], { W: WOLF }, { B: { cond: { bleeding: true } } })
      .dice([12, 3, 'Rending'], [12, 7, 'Rending'], [12, 2, 'Savage'], [12, 5, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>B', 'Savage Bite>B']);
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([40, 40 - 7 - 5, 0]);
    expect(notes(t)).toHaveLength(1);
  });
  it('mon.werewolf.run-down (8172): the nearest visible enemy when none are Bleeding', () => {
    const t = field(['A...W.....B'], { W: WOLF }).dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Savage Bite>A']);
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'Run Down' });
  });
  it('mon.werewolf.run-down (8172): a Bleeding enemy who is Hidden is not visible', () => {
    const t = field(['B..........W.A'], { W: WOLF }, { B: { cond: { bleeding: true } } });
    lay(t, 'B', 'hidden');
    t.dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Savage Bite>A']);
  });
  it('mon.werewolf.run-down (8172): they leave an Engaged enemy for a Bleeding one', () => {
    const t = field(['AW....B'], { W: WOLF }, { B: { cond: { bleeding: true } } });
    t.dice([20, 1, 'Reflex'], [12, 3, 'Rending'], [12, 7, 'Rending'], [12, 2, 'Savage'], [12, 5, 'Savage'], [20, 15, 'Savage']);
    t.free().start('W');
    expect(attacks(t)).toEqual(['Rending Claws>B', 'Savage Bite>B']);
  });
  it('mon.werewolf.run-down (8172): full Speed when out of reach, and the activation ends', () => {
    const t = field(['A...........W'], { W: WOLF }).start('W');
    expect(at(t, 'W')).toEqual([4, 0]);
    expect([attacks(t), notes(t).length]).toEqual([[], 1]);
  });
  it('mon.werewolf.multi-attack (8175): one Rending Claws and one Savage Bite when already Engaged', () => {
    const t = field(['AW'], { W: WOLF }).dice([12, 3, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Savage Bite>A']);
  });
  it('mon.werewolf.rending-claws (8176): 1d12 slashing, and no Check', () => {
    const t = field(['AW'], { W: WOLF }).dice([12, 9, 'Rending'], [12, 4, 'Savage'], [20, 15, 'Savage']).start('W');
    expect(t.last.filter((e) => e.t === 'damage').map((e) => [e.n, e.type])).toEqual([[9, 'slashing'], [4, 'piercing']]);
    expect(checks(t)).toBe(1);
  });
  it('mon.werewolf.savage-bite (8177): a damaged target passes a STR Check or bleeds', () => {
    const go = (nat: number, av = 0): Table => { const t = field(['AW'], { W: WOLF }, { A: { av } }); return t.dice([12, 3, 'Rending'], [12, 4, 'Savage'], ...(av ? [] : [[20, nat, 'Savage'] as [number, number, string]])).start('W'); };
    expect(has(go(3), 'A', 'bleeding')).toBe(true);
    expect(has(go(15), 'A', 'bleeding')).toBe(false);
    expect(has(go(3, 30), 'A', 'bleeding')).toBe(false);
  });
  it('mon.werewolf.scent-of-blood (8181): Advantage on base dice against a Bleeding target only', () => {
    const t = field(['AW'], { W: WOLF }, { A: { cond: { bleeding: true } } }).dice([12, 2, 'Rending'], [12, 8, 'Rending'], [12, 9, 'Savage'], [12, 1, 'Savage'], [20, 15, 'Savage']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - 8 - 9, 0]);
  });
  it('mon.werewolf.lycanthrope (8180): half of plain weapon damage, all of silvered, and no resistance to fire that is no weapon', () => {
    const big = (qual?: string[]): number => lost(field(['AW'], { W: WOLF, A: armed('wpn.dagger', qual) }).start('A').dice([4, 3]).act('attack:0', 'W'), 'W');
    expect([big(), big(['qual.w.silvered'])]).toEqual([1, 7]);
    expect(burn(field(['A...W'], { W: WOLF }), 'W', 'slashing', 8)).toBe(8);
  });
  it('mon.werewolf.keen-senses (8182): nobody within 9" becomes Hidden', () => {
    const t = field(['W........A.B'], { W: WOLF });
    lay(t, 'A', 'hidden'); lay(t, 'B', 'hidden');
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
  });
  it('mon.werewolf.immune (8183): Immune to Bleeding', () => { immune(field(['A...W'], { W: WOLF }), 'W', ['bleeding']); });
  it('mon.werewolf.vulnerable (8184): double holy damage', () => { expect(burn(field(['A...W'], { W: WOLF }), 'W', 'holy')).toBe(8); });
});

describe('Green Dragon', () => {
  const D = ['A.B...WWW', '......WWW', '......WWW'];
  it('mon.green-dragon (8186): a whole activation breathes poison over both Heroes', () => {
    expect(stats(DRAKE)).toEqual([78, 10, 6, 3]);
    const t = field(['A.B.WWW', '....WWW', '....WWW'], { W: DRAKE }).dice([6, 5, 'Poison Breath'], [8, 3], [8, 4], [8, 5], [8, 6]).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([22, 22, 0]);
    expect([attacks(t), notes(t).length]).toEqual([[], 1]);
  });
  it('mon.green-dragon.poison-breath (8195): only on a 5 or 6, else the normal attacks', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: DRAKE }).dice([6, 4, 'Poison Breath'], [12, 3, 'Bite'], [10, 2, 'Claws'], [10, 5, 'Claws']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([30, 0]);
    const br = field(['AWWW', '.WWW', '.WWW'], { W: DRAKE }).dice([6, 6, 'Poison Breath'], [8, 1], [8, 1], [8, 1], [8, 2]).start('W');
    expect([br.u('A').hp, attacks(br)]).toEqual([35, []]);
  });
  it('mon.green-dragon.poison-breath (8195): an ally in the Cone is affected too', () => {
    const t = field(['A.XWWW', '..YWWW', '..ZWWW'], { W: DRAKE, X: GOB, Y: GOB, Z: GOB }).dice([6, 6, 'Poison Breath'], [2, 1], [8, 1], [8, 1], [8, 1], [8, 2]).start('W');
    expect(t.u('A').hp).toBe(35);
    // No Cone from the Dragon reaches the Hero through that line without one of the Goblins.
    expect(['X', 'Y', 'Z'].filter((x) => t.u(x).hp < 6).length).toBeGreaterThan(0);
  });
  it('mon.green-dragon.multi-attack (8198): one Bite and two Claws', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: DRAKE }).dice([6, 1, 'Poison Breath'], [12, 3, 'Bite'], [10, 2, 'Claws'], [10, 5, 'Claws']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
  });
  it('mon.green-dragon.bite (8199): 1d12 piercing', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: DRAKE }).dice([6, 1, 'Poison Breath'], [12, 11, 'Bite'], [10, 2, 'Claws'], [10, 5, 'Claws']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 11, type: 'piercing' });
  });
  it('mon.green-dragon.claws (8200): 1d10 slashing', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: DRAKE }).dice([6, 1, 'Poison Breath'], [12, 3, 'Bite'], [10, 9, 'Claws'], [10, 7, 'Claws']).start('W');
    expect(t.last.filter((e) => e.t === 'damage').slice(1).map((e) => [e.n, e.type])).toEqual([[9, 'slashing'], [7, 'slashing']]);
  });
  it('mon.green-dragon.fly (8203): flies at 12"', () => {
    const t = field(['A...........WWW', '............WWW', '............WWW'], { W: DRAKE }).dice([12, 3, 'Bite'], [10, 2, 'Claws'], [10, 5, 'Claws']).start('W');
    expect(notes(t).at(-1)).toMatchObject({ mode: 'fly' });
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('mon.green-dragon.frightful-presence (8204): SPI Check at the start of an activation within 6", not at 7"', () => {
    const go = (row: string, nat?: number): Table => { const t = field([row, row.replace('A', '.'), row.replace('A', '.')], { W: DRAKE }); if (nat) t.dice([20, nat, 'Frightful']); return t.start('A'); };
    expect(has(go('A.....WWW', 3), 'A', 'frightened')).toBe(true);
    expect(has(go('A.....WWW', 15), 'A', 'frightened')).toBe(false);
    expect(checks(go('A......WWW'))).toBe(0);
  });
  it('mon.green-dragon.resistant (8205): half poison damage', () => { expect(burn(field(D, { W: DRAKE }), 'W', 'poison', 9)).toBe(4); });
  it('mon.green-dragon.immune (8206): Immune to Frightened', () => { immune(field(D, { W: DRAKE }), 'W', ['frightened']); });
});

describe('Undead Warrior and Crossbowman', () => {
  const av = (t: Table): number => sum(t.s, 'av', t.id('W'));
  it('mon.undead-warrior (8210): a whole activation closes in and cuts, shoulder to shoulder', () => {
    expect(stats(WAR)).toEqual([6, 1, 5, 1]);
    const t = field(['AW', '.X'], { W: WAR, X: WAR }).dice([6, 4, 'Notched']).start('W');
    expect([t.u('A').hp, av(t), t.left]).toEqual([36, 1, 0]);
  });
  it('mon.undead-warrior.notched-blade (8219): 1d6 slashing', () => {
    const t = field(['AW'], { W: WAR }).dice([6, 5, 'Notched']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 5, type: 'slashing' });
  });
  it('mon.undead-warrior.shield-wall (8223): +1 AV beside another allied Undead, diagonally too, once', () => {
    expect(av(field(['A...W'], { W: WAR }))).toBe(0);
    expect(av(field(['A...W', '.....X'], { W: WAR, X: GHOUL }))).toBe(1);
    expect(av(field(['A..XWY'], { W: WAR, X: WAR, Y: WAR }))).toBe(1);
    expect(av(field(['A...W.X'], { W: WAR, X: WAR }))).toBe(0);
    expect(av(field(['A...WX'], { W: WAR, X: GOB }))).toBe(0);
  });
  it('mon.undead-warrior.undead (8222): four immunities', () => undead(WAR));
  it('mon.undead-warrior.immune (8224): no poison damage', () => { expect(burn(field(['A...W'], { W: WAR }), 'W', 'poison')).toBe(0); });
  it('mon.undead-warrior.darkvision (8225): sees 9" in Darkness', () => { expect(darkOf(field(['A...W'], { W: WAR }))).toBe(9); });

  const shot = (rows: string[], ...d: [number, number, string][]): Table => field(rows, { W: BOW, X: WAR }).dice(...d).start('W');
  it('mon.undead-crossbowman (8227): a whole activation shoots from afar with a volley at an engaged target', () => {
    expect(stats(BOW)).toEqual([7, 1, 5, 1]);
    const t = shot(['A......W', 'X'], [6, 2, 'Crossbow'], [6, 5, 'Crossbow']);
    expect([attacks(t), t.u('A').hp, at(t, 'W'), t.left]).toEqual([['Crossbow>A'], 32, [7, 0], 0]);
  });
  it('mon.undead-crossbowman.crossbow (8236): 1d6 + 3 piercing at 16", and at 17" they must come closer', () => {
    // A test sense lets them perceive past their 12" (7665).
    const go = (row: string): Table => field([row], { W: { m: BOW, rules: [{ r: 'sa.blindsight', v: { x: 20 } }] } }).dice([6, 4, 'Crossbow']).start('W');
    const t = go('A...............W');
    expect([t.last.find((e) => e.t === 'damage')!.n, at(t, 'W')]).toEqual([7, [16, 0]]);
    expect(at(go('A................W'), 'W')).toEqual([16, 0]);
  });
  it('mon.undead-crossbowman.focused-volley (8240): only within 8" of a target whom an allied Undead engages', () => {
    expect(shot(['A.......W', 'X'], [6, 2, 'Crossbow'], [6, 5, 'Crossbow']).u('A').hp).toBe(32);
    expect(shot(['A........W', 'X'], [6, 2, 'Crossbow']).u('A').hp).toBe(35);
    expect(shot(['A.......W', '..X'], [6, 2, 'Crossbow']).u('A').hp).toBe(35);
    const g = field(['A......W', 'X'], { W: BOW, X: GOB }).dice([6, 2, 'Crossbow']).start('W');
    expect(g.u('A').hp).toBe(35);
  });
  it('mon.undead-crossbowman.undead (8239): four immunities', () => undead(BOW));
  it('mon.undead-crossbowman.immune (8241): no poison damage', () => { expect(burn(field(['A...W'], { W: BOW }), 'W', 'poison')).toBe(0); });
  it('mon.undead-crossbowman.darkvision (8242): 9"', () => { expect(darkOf(field(['A...W'], { W: BOW }))).toBe(9); });
});

const darkOf = (t: Table): number => sum(t.s, 'darkvision', t.id('W'));

describe('Ghoul', () => {
  it('mon.ghoul (8244): a whole activation with a pack mate rolls with Advantage', () => {
    expect(stats(GHOUL)).toEqual([10, 2, 6, 1]);
    const t = field(['W..A', '...X'], { W: GHOUL, X: GHOUL }).dice([2, 1], [6, 2, 'Claws'], [6, 5, 'Claws']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([34, 0]);
  });
  it('mon.ghoul.claws (8253): 1d6 + 1 slashing, or else mon.ghoul.bite', () => {
    const t = field(['WA'], { W: GHOUL }).dice([2, 1], [6, 4, 'Claws']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 5, type: 'slashing' });
  });
  it('mon.ghoul.bite (8254): 1d6 piercing, and a STR Check or Slowed', () => {
    const go = (nat: number): Table => field(['WA'], { W: GHOUL }).dice([2, 2], [6, 4, 'Bite'], [20, nat, 'Bite']).start('W');
    const t = go(3);
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 4, type: 'piercing' });
    expect([has(t, 'A', 'slowed'), has(go(18), 'A', 'slowed')]).toEqual([true, false]);
  });
  it('mon.ghoul.pack-tactics (8258): an ally within melee of the target, and not one farther', () => {
    const go = (row: string, ...d: [number, number, string?][]): number => 40 - field([row], { W: GHOUL, X: GHOUL }).dice([2, 1], ...d as [number, number, string][]).start('W').u('A').hp;
    expect(go('WAX', [6, 2, 'Claws'], [6, 5, 'Claws'])).toBe(6);
    expect(go('WA.X', [6, 2, 'Claws'])).toBe(3);
  });
  it('mon.ghoul.undead (8257): four immunities', () => undead(GHOUL));
  it('mon.ghoul.immune (8259): no poison damage', () => { expect(burn(field(['A...W'], { W: GHOUL }), 'W', 'poison')).toBe(0); });
  it('mon.ghoul.keen-senses (8260): nobody within 9" becomes Hidden', () => {
    const t = field(['W........A.B'], { W: GHOUL });
    lay(t, 'A', 'hidden'); lay(t, 'B', 'hidden');
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
  });
});

describe('Possessed Corpse', () => {
  const kill = (rows: string[], ...d: [number, number, string][]): Table => { const t = field(rows, { W: CORPSE, X: GOB }); t.dice(...d); burn(t, 'W', 'slashing', 20); return t; };
  it('mon.possessed-corpse (8262): a whole activation slams', () => {
    expect(stats(CORPSE)).toEqual([9, 2, 5, 1]);
    const t = field(['A...W'], { W: CORPSE }).dice([6, 4, 'Slam']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([35, [1, 0], 0]);
  });
  it('mon.possessed-corpse.slam (8271): 1d6 + 1 blunt', () => {
    const t = field(['AW'], { W: CORPSE }).dice([6, 5, 'Slam']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 6, type: 'blunt' });
  });
  it('mon.possessed-corpse.carrion-burst (8275): the nearest combatant within 2" passes a STR Check or is Poisoned [d4]', () => {
    const t = kill(['A.WB'], [20, 3, 'Carrion']);
    expect([has(t, 'B', 'poisoned'), has(t, 'A', 'poisoned')]).toEqual([true, false]);
    expect(t.u('B').cond.find((c) => c.c === 'poisoned')!.d).toBe(4);
    expect(has(kill(['W.A'], [20, 17, 'Carrion']), 'A', 'poisoned')).toBe(false);
    // 3" is too far.
    const far = kill(['W..A']);
    expect(has(far, 'A', 'poisoned')).toBe(false);
    // Their own allies are combatants: a Goblin fails without a roll, and the Hero behind is not the nearest.
    const g = kill(['XW.A']);
    expect([has(g, 'X', 'poisoned'), has(g, 'A', 'poisoned')]).toEqual([true, false]);
    // Not when they are only hurt.
    const hurt = field(['AW'], { W: CORPSE }).dice(); burn(hurt, 'W', 'slashing', 3);
    expect(has(hurt, 'A', 'poisoned')).toBe(false);
  });
  it('mon.possessed-corpse.undead (8274): four immunities', () => undead(CORPSE));
  it('mon.possessed-corpse.immune (8276): no poison damage', () => { expect(burn(field(['A...W'], { W: CORPSE }), 'W', 'poison')).toBe(0); });
  it('mon.possessed-corpse.vulnerable (8277): double fire damage', () => { expect(burn(field(['A...W'], { W: CORPSE }), 'W', 'fire', 3)).toBe(6); });
});

describe('Ember Skull', () => {
  it('mon.ember-skull (8279): a whole activation spits one Fire Ray at each of the two nearest', () => {
    expect(stats(SKULL)).toEqual([14, 3, 4, 0]);
    const t = field(['A....W..B...C'], { W: SKULL }).dice([6, 4, 'Fire Ray'], [6, 2, 'Fire Ray']).start('W');
    expect([attacks(t), t.u('A').hp, t.u('B').hp, t.u('C').hp]).toEqual([['Fire Ray>B', 'Fire Ray>A'], 36, 34, 40]);
  });
  it('mon.ember-skull.multi-attack (8288): one at the only enemy in range (D-669), and never at one out of range', () => {
    const t = field(['A....W...........B'], { W: SKULL }).dice([6, 4, 'Fire Ray']).start('W');
    expect(attacks(t)).toEqual(['Fire Ray>A']);
    expect(t.u('B').hp).toBe(40);
  });
  it('mon.ember-skull.fire-ray (8289): 1d6 + 2 fire at 10"', () => {
    const t = field(['A.........W'], { W: SKULL }).dice([6, 5, 'Fire Ray'], [6, 5, 'Fire Ray']).start('W');
    expect([t.last.find((e) => e.t === 'damage'), at(t, 'W')]).toMatchObject([{ n: 7, type: 'fire' }, [10, 0]]);
  });
  it('mon.ember-skull.small (8292): Size S', () => { expect(field(['A...W'], { W: SKULL }).u('W').sz).toBe(0); });
  it('mon.ember-skull.fly (8293): flies at 8", over Impassable Terrain', () => {
    const wall = Array(7).fill('...........i.').map((r: string, y) => (y ? r : 'A..........iW'));
    const two: [number, number, string] = [6, 2, 'Fire Ray'];
    const t = field(wall, { W: SKULL }).dice(two, two, two, two);
    expect(sum(t.s, 'fly', t.id('W'))).toBe(8);
    t.start('W');
    expect([notes(t)[0].mode, at(t, 'W')]).toEqual(['fly', [10, 0]]);
  });
  it('mon.ember-skull.undead (8294): four immunities', () => undead(SKULL));
  it('mon.ember-skull.light-source (8295): sheds light with Aura 2"', () => {
    const t = field(['A...W'], { W: SKULL });
    expect(lightOf(t.s, t.u('W'))).toBe(2);
  });
  it('mon.ember-skull.resistant (8296): half fire damage', () => { expect(burn(field(['A...W'], { W: SKULL }), 'W', 'fire', 7)).toBe(3); });
  it('mon.ember-skull.vulnerable (8297): double ice damage', () => { expect(burn(field(['A...W'], { W: SKULL }), 'W', 'ice')).toBe(8); });
});

describe('Wererat', () => {
  it('mon.wererat (8299): a whole activation closes, strikes, and skitters into Cover', () => {
    expect(stats(RAT)).toEqual([19, 3, 7, 0]);
    const t = field(['A...W', '..c'], { W: RAT }).dice([2, 1], [6, 3, 'Rusted']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([33, [2, 1], 0]);
  });
  it('mon.wererat.rusted-blade (8308): 1d6 + 4 slashing', () => {
    const t = field(['AW'], { W: RAT }).dice([2, 1], [6, 5, 'Rusted']).start('W');
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 9, type: 'slashing' });
  });
  it('mon.wererat.bite (8309): 1d4 + 2 piercing, and a STR Check or Poisoned [d4]', () => {
    const go = (nat: number): Table => field(['AW'], { W: RAT }).dice([2, 2], [4, 3, 'Bite'], [20, nat, 'Bite']).start('W');
    const t = go(3);
    expect(t.last.find((e) => e.t === 'damage')).toMatchObject({ n: 5, type: 'piercing' });
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')!.d).toBe(4);
    expect(has(go(18), 'A', 'poisoned')).toBe(false);
  });
  it('mon.wererat.small (8312): Size S', () => { expect(field(['A...W'], { W: RAT }).u('W').sz).toBe(0); });
  it('mon.wererat.lycanthrope (8313): half of plain weapon damage, and all of silvered', () => {
    const big = (qual?: string[]): number => lost(field(['AW'], { W: RAT, A: armed('wpn.dagger', qual) }).start('A').dice([4, 3]).act('attack:0', 'W'), 'W');
    expect([big(), big(['qual.w.silvered'])]).toEqual([2, 8]);
  });
  it('mon.wererat.skitter (8314): Shift 2" toward the nearest Cover, no farther, and never into a hazard', () => {
    const go = (rows: string[]): [number, number] => at(field(rows, { W: RAT }).dice([2, 1], [6, 3, 'Rusted']).start('W'), 'W');
    expect(go(['AW....c'])).toEqual([3, 0]);
    expect(go(['AW'])).toEqual([1, 0]);
    expect(go(['.....', 'AWx.c', '#####'])).not.toEqual([2, 1]);
  });
  it('mon.wererat.keen-senses (8315): nobody within 9" becomes Hidden', () => {
    const t = field(['W........A.B'], { W: RAT });
    lay(t, 'A', 'hidden'); lay(t, 'B', 'hidden');
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
  });
});

describe('Spectre', () => {
  it('mon.spectre (8317): a whole activation flies through a wall and drains Max HP', () => {
    expect(stats(SPECTRE)).toEqual([18, 3, 4, 1]);
    const t = field(['A.i.W', '..i..', '..i..', '..i..', '..i..', '..i..', '..i..'], { W: SPECTRE }).dice([8, 5, 'Draining']).start('W');
    expect([at(t, 'W'), t.u('A').hp, maxHp(t.s, t.u('A')), t.left]).toEqual([[1, 0], 35, t.u('A').hpMax - 5, 0]);
  });
  it('mon.spectre.draining-touch (8326): by the damage dealt, until the end of the adventure, and only the larger of two (R-09)', () => {
    const t = field(['AW'], { W: SPECTRE }), top = t.u('A').hpMax;
    const touch = (n: number): number => { t.dice([8, n, 'Draining']).start('W').end().round(); return top - maxHp(t.s, t.u('A')); };
    expect(touch(5)).toBe(5);
    expect(touch(3)).toBe(5);
    expect(touch(7)).toBe(7);
  });
  it('mon.spectre.draining-touch (8326): only by what was dealt after Resistance, and nothing on a Total Miss', () => {
    // RC532 3467: necrotic damage is no non-magical weapon damage, so Incorporeal does not halve it, and Resistance to necrotic does.
    C.addRule('fx.test.grave', 'fx.test.grave', { name: 'Grave ward', mods: [{ q: 'resist', v: 'necrotic' }] });
    const go = (n: number): number => { const t = field(['AW'], { W: SPECTRE }, { A: { rules: ['fx.test.grave'] } }).dice([8, n, 'Draining']).start('W'); return t.u('A').hpMax - maxHp(t.s, t.u('A')); };
    expect([go(5), go(1)]).toEqual([2, 0]);
  });
  it('mon.spectre.fly (8329): flies at 8"', () => {
    const t = field(['A...........W'], { W: SPECTRE }).start('W');
    expect([notes(t)[0].mode, at(t, 'W')]).toEqual(['fly', [4, 0]]);
  });
  it('mon.spectre.incorporeal (8330): half of non-magical weapon damage, through models, and never ending in one or in terrain', () => {
    const big = lost(field(['AW'], { W: SPECTRE, A: armed('wpn.dagger') }).start('A').dice([4, 3]).act('attack:0', 'W'), 'W');
    expect(big).toBe(3);
    expect(burn(field(['A...W'], { W: SPECTRE }), 'W', 'slashing', 8)).toBe(8);
    const thru = field(['A.X.W'], { W: SPECTRE, X: GOB }).dice([8, 2, 'Draining']).start('W');
    expect([at(thru, 'W'), thru.u('A').hp]).toEqual([[1, 0], 38]);
    // Their 8" would end on the wall at x = 2.
    const wall = field(['A.i.......W'], { W: SPECTRE }).start('W');
    expect(at(wall, 'W')).not.toEqual([2, 0]);
  });
  it('mon.spectre.undead (8331): four immunities', () => undead(SPECTRE));
  it('mon.spectre.immune (8332): no poison damage', () => { expect(burn(field(['A...W'], { W: SPECTRE }), 'W', 'poison')).toBe(0); });
  it('mon.spectre.vulnerable (8333): double holy damage', () => { expect(burn(field(['A...W'], { W: SPECTRE }), 'W', 'holy')).toBe(8); });
  it('mon.spectre.darkvision (8334): 9"', () => { expect(darkOf(field(['A...W'], { W: SPECTRE }))).toBe(9); });
});
