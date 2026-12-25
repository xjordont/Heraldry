// Independent audit of the Bestiary from the Lizardfolk Shaman to the Hydra (9905-10087). Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { speedOf } from '../../src/engine/move.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('monsters-13', 'monsters-basic', 'universal-1', 'universal-2'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const die = (t: Table, who: string, c: CondName): number | undefined => t.u(who).cond.find((x) => x.c === c)?.d;
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const base = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const cond = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); return has(t, who, c); };
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const tags = (id: string): string[] => (db.monsters as unknown as { get(k: string): { tags: string[] } }).get(id).tags;

const SHAMAN = 'mon.lizardfolk-shaman', SERPENT = 'mon.miasma-serpent', NAGA = 'mon.swamp-naga', CONST = 'mon.giant-constrictor', MOUND = 'mon.shambling-mound';
const HAG = 'mon.swamp-hag', BAN = 'mon.banshee', TROLL = 'mon.swamp-troll', HYDRA = 'mon.hydra', WAR = 'mon.lizardfolk-warrior', HUNT = 'mon.lizardfolk-hunter';
const SIZE: Record<string, number> = { [NAGA]: 2, [MOUND]: 2, [TROLL]: 2, [HYDRA]: 3 };
/** The Monster `M` in the corner, row 0 going on after it, and the rows below likewise. */
const corner = (m: string, ...rows: string[]): string[] => { const z = SIZE[m] ?? 1, w = Math.max(...rows.map((r) => r.length)); return Array.from({ length: Math.max(z, rows.length) }, (_, i) => (i < z ? 'M' : '.').repeat(z) + (rows[i] ?? '').padEnd(w, '.')); };
const lair = (m: string, rows: string[], h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}, x: Record<string, string | Who> = {}): Table => field(corner(m, ...rows), { M: m, ...x }, h, o);
const profile = (m: string): number[] => { const u = lair(m, ['.....A']).u('M'); return [u.hp, u.av, u.spd / 2, u.lvl, u.mon?.cv ?? -1, u.sz]; };
/** The Speed of a kind, and how far they get toward somebody across Deep Water that is as wide as they are. */
const across = (m: string, gap: number): [number, number] => { const z = SIZE[m] ?? 1; const t = field(Array.from({ length: z }, (_, i) => `${'M'.repeat(z)}${'='.repeat(gap)}${i ? '.' : 'A'}`), { M: m }).free().start('M'); return [speedOf(t.s, t.u('M'), 'swim') / 2, at(t, 'M')[0]]; };
/** In melee, standing in Deep Water: how many base dice each damage roll had. */
const wet = (m: string): number[] => { const z = SIZE[m] ?? 1; const t = field(Array.from({ length: z }, (_, i) => `${'M'.repeat(z)}${'='.repeat(z)}${i ? '.' : 'A'}`), { M: m }); t.set((s) => { s.units[t.id('M')].sq = t.sq(z, 0); }).free().start('M'); return base(t); };
/** Invisible and `n` inches away: does the Monster attack or go for them? */
const feels = (m: string, n: number): boolean => { const t = lair(m, [`${'.'.repeat(n - 1)}A`], { A: { cond: { invisible: true } } }).free().start('M'); return attacks(t).length > 0 || at(t, 'M')[0] !== 0; };
/** The number that a blow of the dagger for 4 takes from a Monster without AV. */
const stab = (m: string, qual: string[] = []): number => { const t = lair(m, ['A'], { A: { ap: 3, rec: { items: [{ e: 'wpn.dagger', q: 1, ...(qual.length ? { qual } : {}) } as never] } } }); const hp = t.u('M').hp; t.set((s) => { s.units[t.id('M')].av = 0; }).start('A').dice([4, 3]).act('attack:0', 'M'); return hp - t.u('M').hp; };
const S1 = 'AI Step 1', S2 = 'AI Step 2';

describe('audit: Lizardfolk Shaman', () => {
  it('audit mon.lizardfolk-shaman (9905): the whole profile', () => { expect(profile(SHAMAN)).toEqual([19, 1, 5, 3, 8, 1]); });
  it('audit mon.lizardfolk-shaman.bog-blessing (9914): the most HP missing, not the lowest HP; up to Max HP and no more; no attack although an enemy is adjacent', () => {
    const go = (x: number, y: number): (number | string[])[] => { const t = field(['AMXY'], { M: SHAMAN, X: WAR, Y: HUNT }); t.set((s) => { s.units[t.id('X')].hp = x; s.units[t.id('Y')].hp = y; }).dice([6, 6, 'Bog Blessing']).start('M'); return [t.u('X').hp, t.u('Y').hp, attacks(t), t.left]; };
    // The Warrior has 16 HP and misses 9, the Hunter has 11 and misses 7. Then the Warrior misses 3.
    expect(go(7, 4)).toEqual([13, 4, [], 0]);
    expect(go(13, 9)).toEqual([16, 9, [], 0]);
  });
  it('audit mon.lizardfolk-shaman.bog-blessing (9914): 6" and not 7", through a wall (healing asks for no LOS)', () => {
    const go = (n: number): boolean => { const t = field([`M#${'.'.repeat(n - 2)}X....A`, '.#...............', '.................'].map((r) => r.padEnd(n + 6, '.')), { M: SHAMAN, X: WAR }); t.set((s) => { s.units[t.id('X')].hp = 3; }).free().start('M'); return t.u('X').hp > 3; };
    expect([go(6), go(7)]).toEqual([true, false]);
  });
  it('audit mon.lizardfolk-shaman.bog-blessing (9914): two missing as much: one of them, at random', () => {
    const go = (r: number): number[] => { const t = field(['XMY...A'], { M: SHAMAN, X: WAR, Y: WAR }); t.set((s) => { s.units[t.id('X')].hp = 4; s.units[t.id('Y')].hp = 4; }).dice([2, r], [6, 3, 'Bog Blessing']).start('M'); return [t.u('X').hp, t.u('Y').hp]; };
    expect([go(1), go(2)]).toEqual([[7, 4], [4, 7]]);
  });
  it('audit mon.lizardfolk-shaman.bog-blessing (9914): the nearest whom they see, not an Invisible one nearer by, and they do not move', () => {
    const t = field(['M.....B..C', '..........', '..A.......'], { M: SHAMAN }, { A: { cond: { invisible: true } } }).dice([8, 3, 'Spirit Bolt']).start('M');
    expect([lost(t, 'A'), lost(t, 'B'), lost(t, 'C'), has(t, 'B', 'weakened'), at(t, 'M')]).toEqual([0, 4, 0, true, [0, 0]]);
  });
  it('audit mon.lizardfolk-shaman.staff (9917): it is melee, and next to an enemy the step still throws the Spirit Bolt', () => {
    const t = lair(SHAMAN, ['A']).free().start('M');
    expect(attacks(t)).toEqual(['Spirit Bolt>A']);
    expect(db.monsters.get(SHAMAN)?.attacks.find((a) => a.id === `${SHAMAN}.staff`)).toMatchObject({ kind: 'melee', reach: 1, dmg: [{ flat: 2, type: 'blunt' }] });
  });
  it('audit mon.lizardfolk-shaman.spirit-bolt (9918): AV does nothing against lightning', () => {
    expect(lost(lair(SHAMAN, ['....A'], { A: { av: 9 } }).dice([8, 4, 'Spirit Bolt']).start('M'), 'A')).toBe(5);
  });
  it('audit mon.lizardfolk-shaman.swim (9921) and mon.lizardfolk-shaman.amphibious (9922): 5" of Deep Water, and no Disadvantage in it', () => {
    // From 12" the nearest firing position is 2" away.
    expect(across(SHAMAN, 11)).toEqual([5, 2]);
    expect(wet(SHAMAN)).toEqual([1]);
  });
});

describe('audit: Miasma Serpent', () => {
  it('audit mon.miasma-serpent (9924): the whole profile', () => { expect(profile(SERPENT)).toEqual([19, 1, 5, 3, 6, 1]); });
  it('audit mon.miasma-serpent.miasma-cloud (9933): 3" and not 4", the start and not the end of an activation, no Monster, and again for whoever starts there again', () => {
    const t = field(['A..M...B', '..W.....'], { M: SERPENT, W: WAR }, { B: { ap: 3 } });
    t.dice([6, 4, S1], [8, 2, 'Venomous'], [20, 20, 'Lethal']);
    // Equal HP: A is the nearer one. They go to A, and the cloud stays round the fourth square.
    t.start('M').end();
    expect([at(t, 'M')[0] < 3, t.left]).toEqual([true, 0]);
    t.dice([20, 1, 'Miasma']).start('A').end();
    expect([die(t, 'A', 'poisoned'), t.left]).toEqual([4, 0]);
    // B starts at 4", walks in, and ends there: nothing. Then they start in it.
    t.start('B').move(5, 0).end();
    expect(has(t, 'B', 'poisoned')).toBe(false);
    t.dice([20, 20, 'Miasma']).start('B').end();
    expect([has(t, 'B', 'poisoned'), t.left]).toEqual([false, 0]);
    t.free().start('W').end();
    expect(has(t, 'W', 'poisoned')).toBe(false);
  });
  it('audit mon.miasma-serpent.miasma-cloud (9933): it lasts over the end of the round, and a new roll of 4+ lays a new one in its place', () => {
    const t = field(['M...A'], { M: SERPENT }).dice([6, 4, S1], [8, 2, 'Venomous'], [20, 20, 'Lethal']).start('M').end().round();
    expect(t.s.zones).toHaveLength(1);
    t.dice([6, 6, S1], [8, 2, 'Venomous'], [20, 20, 'Lethal']).start('M').end();
    expect(t.s.zones).toHaveLength(1);
  });
  it('audit mon.miasma-serpent.venomous-bite (9936): piercing, stopped by AV', () => {
    expect(lost(lair(SERPENT, ['A'], { A: { av: 2 } }).dice([6, 1, S1], [8, 4, 'Venomous'], [20, 20, 'Lethal']).start('M'), 'A')).toBe(3);
  });
  it('audit mon.miasma-serpent.lethal-venom (9942): whoever is Immune to Poisoned is only hurt', () => {
    const t = lair(SERPENT, ['A'], { A: { rules: ['sa.undead'] } }).dice([6, 1, S1], [8, 5, 'Venomous'], [20, 2, 'Lethal']).start('M');
    expect([lost(t, 'A') === 6, has(t, 'A', 'poisoned')]).toEqual([true, false]);
  });
  it('audit mon.miasma-serpent.beast (9939) and mon.giant-constrictor.beast (9980): natural animals, and the others of the batch are not', () => {
    expect([SERPENT, CONST, NAGA, HYDRA, TROLL, MOUND].map((m) => tags(m).includes('beast'))).toEqual([true, true, false, false, false, false]);
  });
  it('audit mon.miasma-serpent.swim (9940) and mon.miasma-serpent.amphibious (9941): 6" of Deep Water, not 5", and no Disadvantage in it', () => {
    expect(across(SERPENT, 11)).toEqual([6, 6]);
    expect(wet(SERPENT)).toEqual([1]);
  });
  it('audit mon.miasma-serpent.tremorsense (9943), mon.swamp-naga.tremorsense (9964), mon.giant-constrictor.tremorsense (9984), mon.shambling-mound.tremorsense (10005): an Invisible enemy at 9" and not at 10"', () => {
    for (const m of [SERPENT, NAGA, CONST, MOUND]) expect([m, feels(m, 9), feels(m, 10)]).toEqual([m, true, false]);
    expect([feels(TROLL, 9), feels(HYDRA, 5)]).toEqual([false, false]);
  });
  it('audit mon.miasma-serpent.resistant (9944): 5 poison damage becomes 2, and the condition is not barred', () => {
    const t = lair(SERPENT, ['....A']);
    expect([harm(t, 'M', 5, 'poison'), cond(t, 'M', 'poisoned')]).toEqual([2, true]);
  });
});

describe('audit: Swamp Naga', () => {
  it('audit mon.swamp-naga (9946): the whole profile', () => { expect(profile(NAGA)).toEqual([25, 1, 6, 4, 12, 2]); });
  it('audit mon.swamp-naga.hexscale (9955): an Invisible enemy within the Tremorsense is a visible one (7771), and the nearest', () => {
    const t = lair(NAGA, ['....A..B'], { A: { cond: { invisible: true } } }).free().start('M');
    expect([attacks(t), has(t, 'A', 'slowed'), lost(t, 'B'), at(t, 'M')]).toEqual([['Venom Spit>A'], true, 0, [0, 0]]);
  });
  it('audit mon.swamp-naga.hexscale (9955): 10" from the edge of a Large body and not 11"', () => {
    const go = (n: number): boolean => { const t = lair(NAGA, [`${'.'.repeat(n - 1)}A`]).free().start('M'); return has(t, 'A', 'slowed'); };
    expect([go(10), go(11)]).toEqual([true, false]);
  });
  it('audit mon.swamp-naga.hexscale (9955): the nearest, though another has less HP', () => {
    expect(attacks(lair(NAGA, ['...A..B'], { B: { hp: 5 } }).dice([6, 2, 'Venom Spit']).start('M'))).toEqual(['Venom Spit>A']);
  });
  it('audit mon.swamp-naga.constricting-coils (9958): without damage no Check', () => {
    const t = lair(NAGA, ['A'], { A: { av: 9 } }).dice([8, 5, 'Constricting']).start('M');
    expect([checks(t), has(t, 'A', 'immobilized')]).toEqual([0, false]);
  });
  it('audit mon.swamp-naga.venom-spit (9959): poison, which AV does not stop', () => {
    const t = lair(NAGA, ['....A'], { A: { av: 9 } }).dice([6, 2, 'Venom Spit']).start('M');
    expect(lost(t, 'A')).toBe(5);
  });
  it('audit mon.swamp-naga.swim (9962) and mon.swamp-naga.amphibious (9963): 6" of Deep Water with a Large body, and no Disadvantage in it', () => {
    // From 12" the nearest firing position is 2" away.
    expect(across(NAGA, 11)).toEqual([6, 2]);
    expect(wet(NAGA)).toEqual([1]);
  });
});

describe('audit: Giant Constrictor', () => {
  it('audit mon.giant-constrictor (9966): the whole profile', () => { expect(profile(CONST)).toEqual([29, 2, 5, 5, 16, 1]); });
  it('audit mon.giant-constrictor.multi-attack (9975): when the Bite fells one, the Constrict goes to the next', () => {
    const t = field(['AMB'], { M: CONST }, { A: { hp: 2 } }).dice([8, 3, 'Bite'], [20, 5, 'Injuries'], [8, 4, 'Constrict'], [20, 2, 'Constrict']).start('M');
    expect([attacks(t), lost(t, 'B'), has(t, 'B', 'immobilized')]).toEqual([['Bite>A', 'Constrict>B'], 4, true]);
  });
  it('audit mon.giant-constrictor.bite (9976): AV stops piercing, and the Bite holds nobody', () => {
    const t = lair(CONST, ['A'], { A: { av: 4 } }).dice([8, 6, 'Bite'], [8, 4, 'Constrict']).start('M');
    expect([lost(t, 'A'), checks(t), has(t, 'A', 'immobilized')]).toEqual([2, 0, false]);
  });
  it('audit mon.giant-constrictor.constrict (9977): held until the round ends, over the end of the activation, and a pass is free', () => {
    const t = lair(CONST, ['A']).dice([8, 3, 'Bite'], [8, 4, 'Constrict'], [20, 2, 'Constrict']).start('M').end();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(has(lair(CONST, ['A']).dice([8, 3, 'Bite'], [8, 4, 'Constrict'], [20, 19, 'Constrict']).start('M'), 'A', 'immobilized')).toBe(false);
  });
  it('audit mon.giant-constrictor.crushing-coils (9983): the better of the two dice counts, whichever comes first, and Slowed is not enough', () => {
    const go = (h: Partial<Who>, ...d: number[]): number => lost(lair(CONST, ['A'], { A: h }).dice([8, 2, 'Bite'], ...d.map((x): [number, number, string] => [8, x, 'Constrict']), [20, 20, 'Constrict']).start('M'), 'A');
    expect([go({ cond: { immobilized: true } }, 6, 2), go({ cond: { immobilized: true } }, 2, 6), go({ cond: { slowed: true } }, 2)]).toEqual([8, 8, 4]);
  });
  it('audit mon.giant-constrictor.swim (9981) and mon.giant-constrictor.amphibious (9982): 7" of Deep Water, not 5", and no Disadvantage in it', () => {
    expect(across(CONST, 11)).toEqual([7, 7]);
    expect(wet(CONST)).toEqual([1, 1]);
  });
});

describe('audit: Shambling Mound', () => {
  it('audit mon.shambling-mound (9986): the whole profile', () => { expect(profile(MOUND)).toEqual([38, 2, 4, 5, 20, 2]); });
  it('audit mon.shambling-mound.multi-attack (9995) and mon.shambling-mound.engulf (10001): a Slam for each of two enemies engulfs nobody', () => {
    const t = lair(MOUND, ['A', 'B'], { A: { hp: 2 } }).dice([8, 3, 'Slam'], [20, 5, 'Injuries'], [8, 4, 'Slam']).start('M');
    expect([attacks(t), checks(t), has(t, 'B', 'immobilized')]).toEqual([['Slam>A', 'Slam>B'], 0, false]);
  });
  it('audit mon.shambling-mound.engulf (10001): a pass holds nobody, and two Slams in two rounds are not "both"', () => {
    expect(has(lair(MOUND, ['A']).dice([8, 3, 'Slam'], [8, 4, 'Slam'], [20, 20, 'Engulf']).start('M'), 'A', 'immobilized')).toBe(false);
    const t = lair(MOUND, ['A'], { A: { av: 3 } }).dice([8, 5, 'Slam'], [8, 1, 'Slam']).start('M').end().round();
    t.dice([8, 1, 'Slam'], [8, 5, 'Slam']).start('M');
    expect([lost(t, 'A'), checks(t), has(t, 'A', 'immobilized')]).toEqual([4, 0, false]);
  });
  it('audit mon.shambling-mound.slam (9996): blunt, stopped by AV, once for each Slam', () => {
    expect(lost(lair(MOUND, ['A'], { A: { av: 2 } }).dice([8, 5, 'Slam'], [8, 4, 'Slam'], [20, 20, 'Engulf']).start('M'), 'A')).toBe(5);
  });
  it('audit mon.shambling-mound.swim (9999): 4" of Deep Water and no farther', () => { expect(across(MOUND, 10)).toEqual([4, 4]); });
  it('audit mon.shambling-mound.plant (10000) and mon.shambling-mound.immune (10003): Frightened is not among their immunities, and they have the tag of a plant', () => {
    const t = lair(MOUND, ['....A']);
    expect([tags(MOUND).includes('plant'), cond(t, 'M', 'poisoned'), cond(t, 'M', 'bleeding'), cond(t, 'M', 'sleeping'), cond(t, 'M', 'frightened')]).toEqual([true, false, false, false, true]);
  });
  it('audit mon.shambling-mound.resistant (10002) and mon.shambling-mound.vulnerable (10004): 5 lightning is 2, 5 fire is 10, 5 cold is 5', () => {
    const go = (d: DmgType): number => harm(lair(MOUND, ['....A']), 'M', 5, d);
    expect([go('lightning'), go('fire'), go('ice'), go('poison')]).toEqual([2, 10, 5, 0]);
  });
});

describe('audit: Swamp Hag', () => {
  it('audit mon.swamp-hag (10007): the whole profile', () => { expect(profile(HAG)).toEqual([35, 2, 6, 6, 29, 1]); });
  it('audit mon.swamp-hag.bog-curse (10016): 12" and not 13", and the nearest whom they see, not an Invisible one', () => {
    const go = (n: number): boolean => has(lair(HAG, [`${'.'.repeat(n - 1)}A`]).dice(...(n < 13 ? [[20, 2, 'Bog Curse'] as [number, number, string]] : [])).start('M'), 'A', 'cursed');
    expect([go(12), go(13)]).toEqual([true, false]);
    const t = lair(HAG, ['..A....B....'], { A: { cond: { invisible: true } } }).dice([20, 2, 'Bog Curse'], [8, 1, 'Claws']).free().start('M');
    expect([has(t, 'A', 'cursed'), has(t, 'B', 'cursed')]).toEqual([false, true]);
  });
  it('audit mon.swamp-hag.ethereal-step (10017): not Engaged, with nobody to curse, the second step is rolled for; Incorporeal until the round ends', () => {
    const rows = ['...............', '...............', '..M............', '...............', '...............', '...............', '..............A'];
    const t = field(rows, { M: HAG }).set((s) => { s.units[0].hp = 60; });
    t.set((s) => { s.units[t.id('M')].hp = 17; }).free().dice([6, 5, S2], [2, 1, 'which way']).start('M');
    expect([Math.min(...at(t, 'M')), attacks(t), t.u('M').rules.some((r) => r.r === 'sa.incorporeal')]).toEqual([0, [], true]);
    t.end().round();
    expect(t.u('M').rules.some((r) => r.r === 'sa.incorporeal')).toBe(false);
  });
  it('audit mon.swamp-hag.ethereal-step (10017): walled in by Heroes and stone, they pass through both to the edge, 3" away', () => {
    const rows = ['.............', '.............', '..#####......', '..#AMB#......', '..#####......', '.............', '.............', '.............'];
    const t = field(rows, { M: HAG }, { A: { hp: 50 } });
    t.set((s) => { s.units[t.id('M')].hp = 10; }).dice([6, 6, S2]).start('M');
    expect([at(t, 'M')[1], attacks(t)]).toEqual([0, []]);
  });
  it('audit mon.swamp-hag.claws (10020): no Check against the curse, and AV against the slashing', () => {
    const t = lair(HAG, ['A'], { A: { av: 2 } }).dice([8, 2, 'Claws']).start('M');
    expect([lost(t, 'A'), checks(t), has(t, 'A', 'cursed')]).toEqual([3, 0, true]);
  });
  it('audit mon.swamp-hag.swim (10023) and mon.swamp-hag.amphibious (10024): 6" of Deep Water, and no Disadvantage in it', () => {
    expect(across(HAG, 11)).toEqual([6, 6]);
    expect(wet(HAG)).toEqual([1]);
  });
});

describe('audit: Banshee', () => {
  it('audit mon.banshee (10026): the whole profile', () => { expect(profile(BAN)).toEqual([40, 2, 4, 7, 40, 1]); });
  it('audit mon.banshee.death-keen (10035): each who fails has a roll of their own (17855: "Roll non-area multi-target or repeated damage separately"), AV is no help, an Undead is hurt and not Frightened, an Invisible one is heard, and a Monster is spared', () => {
    const t = field(['M.A.B.C.D', '.W.......'], { M: BAN, W: WAR }, { A: { av: 9 }, B: { rules: ['sa.undead'] }, C: { cond: { invisible: true } } });
    t.dice([6, 6, S1], [20, 2, 'Death Keen'], [20, 2, 'Death Keen'], [20, 2, 'Death Keen'], [20, 20, 'Death Keen'], [6, 2], [6, 3], [6, 4], [6, 1], [6, 1], [6, 2], [6, 5], [6, 5], [6, 4]).start('M');
    expect(['A', 'B', 'C', 'D'].map((c) => [lost(t, c), has(t, c, 'frightened')])).toEqual([[9, true], [4, false], [14, true], [0, false]]);
    expect([t.u('W').hp, checks(t), t.left]).toEqual([16, 4, 0]);
  });
  it('audit mon.banshee.death-keen (10035): 8" and not 9", also when Engaged', () => {
    const go = (n: number): boolean => { const t = lair(BAN, [`${'.'.repeat(n - 1)}A`]).free().dice([6, 6, S1], [20, 2, 'Death Keen'], [6, 2], [6, 2], [6, 2]); if (n > 8) t.free(); t.start('M'); return attacks(t).length === 0 && has(t, 'A', 'frightened'); };
    expect([go(1), go(8), go(9)]).toEqual([true, true, false]);
  });
  it('audit mon.banshee.wailing-touch (10038): no AV against necrotic, and a pass is not Frightened', () => {
    const t = lair(BAN, ['A'], { A: { av: 9 } }).dice([6, 4, S1], [10, 5, 'Wailing'], [20, 20, 'Wailing']).start('M');
    expect([lost(t, 'A'), has(t, 'A', 'frightened')]).toEqual([9, false]);
  });
  it('audit mon.banshee.fly (10041) and mon.banshee.incorporeal (10043): 8" and not 9", through a wall, and never ending in it', () => {
    // Bottomless squares all the way: 9" of them, and then the enemy.
    const t = field([`M${'~'.repeat(9)}A`], { M: BAN }).dice([6, 1, S1]).start('M');
    expect([speedOf(t.s, t.u('M'), 'fly') / 2, at(t, 'M'), attacks(t)]).toEqual([8, [8, 0], []]);
    // Impassable Terrain from edge to edge, 1" thick, which nobody could walk around.
    const w = field(['M.i.A', '..i..'], { M: BAN }).dice([6, 1, S1], [10, 2, 'Wailing'], [20, 20, 'Wailing']).start('M');
    expect([at(w, 'M')[0], attacks(w)]).toEqual([3, ['Wailing Touch>A']]);
    const box = field(['.....', '.###.', '.#M#A', '.###.', '.....'], { M: BAN }).set((s) => { s.units.forEach((u) => { if (u.mon) u.hp = 40; }); }).dice([6, 1, S1], [10, 1, 'Wailing'], [20, 20, 'Wailing']).start('M');
    // They sense nobody through stone, so they stay.
    expect(at(box, 'M')).toEqual([2, 2]);
  });
  it('audit mon.banshee.incorporeal (10043): silver is not magic', () => { expect([stab(BAN), stab(BAN, ['qual.w.silvered'])]).toEqual([1, 1]); });
  it('audit mon.banshee.undead (10042) and mon.banshee.immune (10044) and mon.banshee.vulnerable (10045): Undead; no other condition is barred; 5 holy is 10, 5 poison is 0, 5 psychic is 5', () => {
    const t = lair(BAN, ['....A']);
    expect([tags(BAN).includes('undead'), cond(t, 'M', 'cursed'), harm(t, 'M', 5, 'holy'), harm(t, 'M', 5, 'poison'), harm(t, 'M', 5, 'psychic')]).toEqual([true, true, 10, 0, 5]);
  });
  it('audit mon.banshee.darkvision (10046): Darkness is no Cover for Hide within 9", and is at 10"', () => {
    const hide = (n: number): string | null => lair(BAN, [`${'.'.repeat(n - 1)}A`], {}, { dark: true }).start('A').no('hide');
    expect([hide(9) === null, hide(10) === null]).toEqual([false, true]);
  });
});

describe('audit: Swamp Troll', () => {
  it('audit mon.swamp-troll (10048): the whole profile', () => { expect(profile(TROLL)).toEqual([62, 4, 6, 8, 54, 2]); });
  it('audit mon.swamp-troll.multi-attack (10057) and mon.swamp-troll.rend (10064): the Claws fell one, the Bite goes to the next, and nobody Bleeds', () => {
    const t = lair(TROLL, ['A', 'B'], { A: { hp: 2 } }).dice([12, 3, 'Rending'], [20, 5, 'Injuries'], [10, 4, 'Bite']).start('M');
    expect([attacks(t), checks(t), has(t, 'B', 'bleeding')]).toEqual([['Rending Claws>A', 'Bite>B'], 0, false]);
  });
  it('audit mon.swamp-troll.rending-claws (10058) and mon.swamp-troll.bite (10059): AV against each, and a pass does not Bleed', () => {
    const t = lair(TROLL, ['A'], { A: { av: 3 } }).dice([12, 8, 'Rending'], [10, 9, 'Bite'], [20, 20]).start('M');
    expect([lost(t, 'A'), checks(t), has(t, 'A', 'bleeding')]).toEqual([11, 1, false]);
  });
  it('audit mon.swamp-troll.regenerate (10065): fire stops the healing only until the end of their next activation; never above Max HP', () => {
    const t = lair(TROLL, ['....A']), phase = (): number => { const was = t.u('M').hp; t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); return t.u('M').hp - was; };
    t.set((s) => { s.units[t.id('M')].hp = 30; });
    harm(t, 'M', 1, 'fire');
    expect(phase()).toBe(0);
    t.free().start('M').end().round();
    expect(phase()).toBe(5);
    // Fire after the activation counts for the next Monster Phase, though a round ends between them.
    t.start('M').end(); harm(t, 'M', 1, 'acid'); t.round();
    expect(phase()).toBe(0);
    t.start('M').end().round().set((s) => { s.units[t.id('M')].hp = 59; });
    expect(phase()).toBe(3);
  });
  it('audit mon.swamp-troll.swim (10062) and mon.swamp-troll.amphibious (10063): 6" of Deep Water, and no Disadvantage in it', () => {
    expect(across(TROLL, 11)).toEqual([6, 6]);
    expect(wet(TROLL)).toEqual([1, 1]);
  });
  it('audit mon.swamp-troll.vulnerable (10066) and mon.swamp-troll.resistant (10067): 5 fire is 10, 5 poison is 2, 5 acid is 5', () => {
    const go = (d: DmgType): number => harm(lair(TROLL, ['....A']), 'M', 5, d);
    expect([go('fire'), go('poison'), go('acid')]).toEqual([10, 2, 5]);
  });
});

describe('audit: Hydra', () => {
  it('audit mon.hydra (10069): the whole profile', () => { expect(profile(HYDRA)).toEqual([60, 4, 6, 8, 61, 3]); });
  it('audit mon.hydra.multi-attack (10078): one Bite for each of three; the third for the nearest of two, though the other has less HP; a Knocked Out one stays legal (7673), and is the tied one with the lowest HP', () => {
    const three = lair(HYDRA, ['A', 'B', 'C']).free().start('M');
    expect(attacks(three).sort()).toEqual(['Bite>A', 'Bite>B', 'Bite>C']);
    // B stands at the corner, which is farther than A at the side.
    const two = field(['MMMA', 'MMM.', 'MMM.', '...B'], { M: HYDRA }, { B: { hp: 40 } }).dice([10, 1], [10, 1], [10, 1]).start('M');
    expect(attacks(two).slice(0, 2)).toEqual(['Bite>A', 'Bite>B']);
    expect(attacks(two)[2]).toBe('Bite>A');
    const fell = lair(HYDRA, ['A', 'B'], { A: { hp: 2 } }).dice([10, 4, 'Bite'], [20, 5, 'Injuries'], [10, 4, 'Bite'], [10, 4, 'Bite'], [10, 2, 'Bite'], [20, 5, 'Injuries']).start('M');
    expect(attacks(fell)).toEqual(['Bite>A', 'Bite>B', 'Bite>A']);
  });
  it('audit mon.hydra.bite (10079): AV against each Bite', () => {
    expect(lost(lair(HYDRA, ['A'], { A: { av: 3 } }).dice([10, 5, 'Bite'], [10, 2, 'Bite'], [10, 9, 'Bite']).start('M'), 'A')).toBe(8);
  });
  it('audit mon.hydra.swim (10082) and mon.hydra.amphibious (10083): 6" of Deep Water for a Huge body, and no Disadvantage in it', () => {
    expect(across(HYDRA, 11)).toEqual([6, 6]);
    expect(wet(HYDRA)).toEqual([1, 1, 1]);
  });
  it('audit mon.hydra.many-headed (10084): Blinded alone; another Disadvantage still counts', () => {
    const go = (h: Partial<Who>): number[] => { const t = field(corner(HYDRA, 'A'), { M: { m: HYDRA, ...h } }).free().start('M'); return base(t); };
    expect([go({ cond: { blinded: true } }), go({ cond: { blinded: true, weakened: true } })[0]]).toEqual([[1, 1, 1], 2]);
  });
  it('audit mon.hydra.many-headed-snap (10085): a Shift counts, passing by does not, and neither does an ally of the Hydra', () => {
    const t = lair(HYDRA, ['.A...', '.....', '.W...', '.....', '.....'], { A: { ap: 4, spd: 24 } }, {}, { W: WAR });
    t.start('A').dice([10, 4, 'Bite']).shift(3, 0);
    expect([lost(t, 'A'), t.left]).toEqual([4, 0]);
    const p = field(['MMM....', 'MMM....', 'MMMA...', '.......', '.......'], { M: HYDRA }, { A: { ap: 4, spd: 24 } });
    // From one adjacent square to a place that is not adjacent, by another adjacent one.
    p.start('A').dice().move(5, 0, [3, 1]);
    expect(lost(p, 'A')).toBe(0);
    const w = field(['MMM....', 'MMM..W.', 'MMM....', '......A'], { M: HYDRA, W: { m: WAR, group: 2 } }).free();
    w.start('W').end();
    expect(w.evs('attack').filter((e) => e.name === 'Bite')).toHaveLength(0);
  });
  it('audit mon.hydra.many-headed-snap (10085): two Hydras snap once each, and one Blinded without Disadvantage', () => {
    const t = field(['MMM.NNN', 'MMM.NNN', 'MMM.NNN', '.......', '.......', '...A...'], { M: { m: HYDRA, cond: { blinded: true } }, N: HYDRA }, { A: { ap: 4 } });
    t.start('A').dice([10, 4, 'Bite'], [10, 3, 'Bite']).move(3, 3);
    expect([lost(t, 'A'), t.left]).toEqual([7, 0]);
    t.move(3, 2);
    expect(lost(t, 'A')).toBe(7);
  });
  it('audit mon.hydra.immune (10086) and mon.hydra.vulnerable (10087): 5 fire is 10, and Blinded is possible', () => {
    const t = lair(HYDRA, ['....A']);
    expect([cond(t, 'M', 'frightened'), cond(t, 'M', 'bleeding'), cond(t, 'M', 'poisoned'), cond(t, 'M', 'blinded'), harm(t, 'M', 5, 'fire')]).toEqual([false, false, true, true, 10]);
  });
});
