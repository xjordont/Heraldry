// Bestiary, Sun-Drowned: Desert Naga to Demon.
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { sum } from '../../src/engine/query.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-11', 'monsters-basic'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const names = (t: Table): string[] => attacks(t).map((x) => x.split('>')[0]);
/** 8 damage of a type, without AV. */
const burn = (t: Table, who: string, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 8, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c)).toBe(false); } };
const push = (m: string): number => { const t = field(['A..O......'], { O: m }), was = t.u('O').sq; t.run((g) => { g.push('forced', { u: t.id('O'), k: 'push', d: 4, from: t.id('A'), by: t.id('A'), sid: -1 }); }); return Math.abs(t.u('O').sq - was); };
/** Large and Huge combatants as blocks of the same letter. */
const NAGA = 'mon.desert-naga', FIRE = 'mon.fire-elemental', GIANT = 'mon.giant-skeleton', MEDUSA = 'mon.medusa', NECRO = 'mon.tomb-necromancer';
const GUARD = 'mon.tomb-guardian', GOLEM = 'mon.brass-golem', MANT = 'mon.manticore', DEMON = 'mon.demon', SKEL = 'mon.skeleton-warrior';

describe('Desert Naga', () => {
  it('mon.desert-naga (9550): statistics', () => {
    expect(field(['A..NN', '...NN'], { N: NAGA }).u('N')).toMatchObject({ hp: 25, lvl: 4, sz: 2 });
  });
  it('mon.desert-naga.hexscale (9559): spits at the nearest enemy within 10", then a SPI Check against Sleeping, and ends', () => {
    const t = field(['A......NN.....', '.......NN', '...B'], { N: NAGA }).dice([6, 4, 'Venom Spit'], [20, 2]).start('N');
    expect(names(t)).toEqual(['Venom Spit']);
    expect(t.u('B').hp).toBe(60 - 7);
    expect(has(t, 'B', 'sleeping')).toBe(true);
    expect(at(t, 'N')).toEqual([7, 0]);
    const ok = field(['A......NN', '.......NN'], { N: NAGA }).dice([6, 4, 'Venom Spit'], [20, 19]).start('N');
    expect(has(ok, 'A', 'sleeping')).toBe(false);
    // No damage, no Check.
    const miss = field(['A......NN', '.......NN'], { N: NAGA }).say('react.dodge', 'yes').dice([6, 4, 'Venom Spit'], [20, 20, 'Dodge']).start('N');
    expect(miss.evs('check').filter((e) => e.why === 'Hexscale')).toEqual([]);
  });
  it('mon.desert-naga.hexscale (9559): not while Engaged', () => {
    const t = field(['ANN', '.NN'], { N: NAGA }).dice([8, 4, 'Constricting Coils'], [20, 19]).start('N');
    expect(names(t)).toEqual(['Constricting Coils']);
  });
  it('mon.desert-naga.constricting-coils (9562): 1d8 + 2, and Immobilized until the end of the round on a failed STR Check', () => {
    const t = field(['ANN', '.NN'], { N: NAGA }).dice([8, 4, 'Constricting Coils'], [20, 2]).start('N');
    expect(t.u('A').hp).toBe(60 - 6);
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.end().round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.desert-naga.venom-spit (9563): 1d6 + 3 poison at Range 10"', () => {
    const t = field(['A.........NN', '..........NN'], { N: NAGA }).dice([6, 2, 'Venom Spit'], [20, 19]).start('N');
    expect(t.u('A').hp).toBe(55);
    expect(t.evs('damage')[0]).toBeDefined();
  });
  it('mon.desert-naga.tremorsense (9566): treats a grounded enemy within 9" as visible behind Blocking Terrain, and not without it', () => {
    const go = (off: boolean): number[] => {
      const t = field(['A.#.NN', '..#.NN', '..#...', '..#...', '..#...', '..#...'], { N: NAGA });
      if (off) t.set((s) => { const u = s.units[t.id('N')]; u.rules = u.rules.filter((r) => (typeof r === 'string' ? r : r.r) !== 'sa.tremorsense'); });
      t.free().start('N');
      return (t.last.find((e) => e.t === 'ai') as unknown as { cands: { u: number }[] }).cands.map((c) => c.u);
    };
    expect(go(false)).toHaveLength(1);
    expect(go(true)).toHaveLength(0);
  });
});

describe('Fire Elemental', () => {
  const body = (rows: string[]): Table => field(rows, { F: FIRE });
  it('mon.fire-elemental (9568): statistics, and a whole activation of two Touches', () => {
    const t = body(['AFF', '.FF']);
    expect(t.u('F')).toMatchObject({ hp: 21, sz: 2, lvl: 5 });
    t.dice([6, 4, 'Touch'], [6, 3, 'Touch']).start('F');
    expect(names(t)).toEqual(['Touch', 'Touch']);
    expect(t.u('A').hp).toBe(60 - 13);
  });
  it('mon.fire-elemental.multi-attack (9577): two Touch attacks', () => {
    expect(names(body(['AFF', '.FF']).start('F'))).toEqual(['Touch', 'Touch']);
  });
  it('mon.fire-elemental.touch (9578): 1d6 + 3 fire', () => {
    const t = body(['AFF', '.FF']).dice([6, 2, 'Touch'], [6, 2, 'Touch']).start('F');
    expect(t.u('A').hp).toBe(60 - 10);
    expect(t.evs('damage').length).toBe(2);
  });
  it('mon.fire-elemental.fire-form (9581): a melee attack that damages them burns the attacker for 1d6, and a ranged one does not', () => {
    const t = field(['AFF', '.FF'], { F: FIRE }, { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } }).start('A');
    t.dice([10, 5, 'Longsword'], [6, 4, 'Fire Form']).act('attack:0', 'F');
    expect(t.u('A').hp).toBe(60 - 4);
    expect(t.left).toBe(0);
    const bow = field(['A....FF', '.....FF'], { F: FIRE }, { A: { rec: { items: [{ e: 'wpn.sling', q: 1 }] } } }).start('A').free().act('attack:0', 'F');
    expect(bow.u('A').hp).toBe(60);
  });
  it('mon.fire-elemental.immune (9582): fire, poison, Bleeding, and Sleeping', () => {
    const t = body(['A..FF', '...FF']);
    expect(burn(t, 'F', 'fire')).toBe(0);
    expect(burn(t, 'F', 'poison')).toBe(0);
    immune(t, 'F', ['bleeding', 'sleeping']);
  });
  it('mon.fire-elemental.vulnerable (9583): ice', () => {
    expect(burn(body(['A..FF', '...FF']), 'F', 'ice')).toBeGreaterThan(8);
  });
});

describe('Giant Skeleton', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { G: GIANT }, h);
  it('mon.giant-skeleton (9585): statistics, and a whole activation of two Fists', () => {
    const t = body(['AGG', '.GG']);
    expect(t.u('G')).toMatchObject({ hp: 38, sz: 2, lvl: 5 });
    t.dice([8, 4, 'Massive Bone Fist'], [8, 3, 'Massive Bone Fist']).start('G');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.giant-skeleton.multi-attack (9594): two Massive Bone Fist attacks', () => {
    expect(names(body(['AGG', '.GG']).start('G'))).toEqual(['Massive Bone Fist', 'Massive Bone Fist']);
  });
  it('mon.giant-skeleton.massive-bone-fist (9595): 1d8 blunt', () => {
    const t = body(['AGG', '.GG']).dice([8, 2, 'Massive Bone Fist'], [8, 2, 'Massive Bone Fist']).start('G');
    expect(t.u('A').hp).toBe(56);
  });
  it('mon.giant-skeleton.undead (9598): four conditions', () => {
    immune(body(['A..GG', '...GG']), 'G', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
  });
  it('mon.giant-skeleton.bone-avalanche (9599): at 0 HP everyone adjacent suffers 1d8 blunt, friend or foe, and nobody farther', () => {
    const t = field(['AGGS.C', 'BGG...'], { G: GIANT, S: SKEL }, { B: { hp: 20 } });
    t.set((s) => { s.units[t.id('G')].hp = 1; }).free();
    const b = t.u('B').hp;
    burn(t, 'G', 'fire');
    expect(t.u('A').hp).toBeLessThan(60);
    expect(t.u('B').hp).toBeLessThan(b);
    expect(t.u('S').hp).toBeLessThan(6);
    expect(t.u('C').hp).toBe(60);
  });
  it('mon.giant-skeleton.immune (9600): poison', () => { expect(burn(body(['A..GG', '...GG']), 'G', 'poison')).toBe(0); });
  it('mon.giant-skeleton.vulnerable (9601): blunt', () => { expect(burn(body(['A..GG', '...GG']), 'G', 'blunt')).toBeGreaterThan(8); });
});

describe('Medusa', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { M: MEDUSA }, h);
  it('mon.medusa (9603): statistics, and a whole activation: the Gaze, then both attacks', () => {
    const t = body(['AM']);
    expect(t.u('M')).toMatchObject({ hp: 42, lvl: 6, sz: 1 });
    t.dice([20, 2], [6, 3, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 19]).start('M');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(names(t)).toEqual(['Shortsword', 'Snake Hair']);
  });
  it('mon.medusa.petrifying-gaze (9612): a failure Immobilizes until the end of their next activation, within 6" only', () => {
    const t = body(['A.....M']).dice([20, 5], [6, 2, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 19]).start('M');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(has(t, 'A', 'stunned')).toBe(false);
    t.end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.free().start('A').end();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    const far = body(['A...........M']).dice([20, 5]).start('M');
    expect(far.evs('check')).toEqual([]);
  });
  it('mon.medusa.petrifying-gaze (9612): a Critical Failure Stuns instead, with +4 AV and no forced movement', () => {
    const t = body(['A.....M']).dice([20, 1], [6, 2, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 19]).start('M');
    expect(has(t, 'A', 'stunned')).toBe(true);
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(burnAv(t)).toBe(4);
    const was = t.u('A').sq;
    t.run((g) => { g.push('forced', { u: t.id('A'), k: 'push', d: 4, from: t.id('M'), by: t.id('M'), sid: -1 }); });
    expect(t.u('A').sq).toBe(was);
    t.end().round().free().start('A').end();
    expect(has(t, 'A', 'stunned')).toBe(false);
    expect(burnAv(t)).toBe(0);
  });
  it('mon.medusa.multi-attack (9615): one Shortsword and one Snake Hair', () => {
    expect(names(body(['AM']).start('M'))).toEqual(['Shortsword', 'Snake Hair']);
  });
  it('mon.medusa.shortsword (9616): 1d6 piercing', () => {
    const t = body(['AM']).dice([20, 19], [6, 5, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 19]).start('M');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.medusa.snake-hair (9617): 1d4, and Poisoned [d6] on a failed STR Check after damage', () => {
    const t = body(['AM']).dice([20, 19], [6, 2, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 2]).start('M');
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 6 });
    const none = body(['AM'], { A: { av: 30 } }).dice([20, 19], [6, 2, 'Shortsword'], [4, 2, 'Snake Hair']).start('M');
    expect(none.left).toBe(0);
    expect(has(none, 'A', 'poisoned')).toBe(false);
  });
  it('mon.medusa.immune (9620): Frightened and Blinded', () => { immune(body(['A..M']), 'M', ['frightened', 'blinded']); });
  it('mon.medusa.resistant (9621): poison', () => { const n = burn(body(['A..M']), 'M', 'poison'); expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(8); });
});
/** The AV that rules give A now. */
function burnAv(t: Table): number { return sum(t.s, 'av', t.id('A')); }

describe('Tomb Necromancer', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { N: NECRO, S: SKEL }, h);
  const skels = (t: Table): number[] => t.s.units.filter((u) => u.key === SKEL || u.name.startsWith('Skeleton Warrior')).map((u) => u.id);
  it('mon.tomb-necromancer (9623): statistics, and two whole activations: raises a Skeleton, and later Withers', () => {
    const t = body(['A.......N']);
    expect(t.u('N')).toMatchObject({ hp: 35, lvl: 6 });
    // 7653: any other free choice, here the adjacent space, is "Random Determination among the legal options".
    t.dice([6, 4, 'AI Step 1'], [6, 1, 'Raise the Court']).start('N');
    expect(skels(t)).toHaveLength(1);
    t.end().round().set((s) => { s.units[t.id('N')].sq = 8; }).dice([20, 2], [8, 5, 'Wither'], [8, 4, 'Wither']).start('N');
    expect(t.u('A').hp).toBe(60 - 11);
  });
  it('mon.tomb-necromancer.raise-the-court (9632): on a 4+, once per adventure, adjacent and Awake, and goes on', () => {
    const t = body(['A.......N']).dice([6, 4, 'AI Step 1'], [6, 1, 'Raise the Court']).start('N');
    const [s] = skels(t), q = t.s.units[s].sq;
    expect(q).toBe(7);
    expect(t.s.groups.find((g) => g.units.includes(s))?.awake).toBe(true);
    // It goes on: the standard script moves them, and Wither is not evaluated (7681).
    expect(t.u('N').sq).not.toBe(8);
    expect(t.u('A').hp).toBe(60);
    t.end().round().free().start('N');
    expect(skels(t)).toHaveLength(1);
    const low = body(['A.......N']).dice([6, 3, 'AI Step 1'], [20, 19], [8, 2, 'Wither'], [8, 2, 'Wither']).start('N');
    expect(skels(low)).toHaveLength(0);
  });
  it('mon.tomb-necromancer.wither (9633): 2d8 + 2 necrotic within 12", halved by a SPI Check, not while Engaged', () => {
    const t = body(['A...........N']).dice([6, 1, 'AI Step 1'], [20, 19], [8, 5, 'Wither'], [8, 4, 'Wither']).start('N');
    expect(t.u('A').hp).toBe(60 - 5);
    const eng = body(['AN']).free().start('N');
    expect(names(eng)).toContain('Court Staff');
    expect(eng.evs('damage.roll').length).toBeGreaterThan(0);
    expect(body(['A..............N']).free().start('N').u('A').hp).toBe(60);
  });
  it('mon.tomb-necromancer.court-staff (9636): 1d8 blunt and 1d6 necrotic, and Cursed on a 6 only', () => {
    const go = (n: number): Table => body(['AN']).dice([6, 1, 'AI Step 1'], [8, 3, 'Court Staff'], [6, 2, 'Court Staff'], [6, n]).start('N');
    const t = go(6);
    expect(t.u('A').hp).toBe(55);
    expect(has(t, 'A', 'cursed')).toBe(true);
    expect(has(go(5), 'A', 'cursed')).toBe(false);
  });
  it('mon.tomb-necromancer.resistant (9639): arcane', () => { expect(burn(body(['A..N']), 'N', 'arcane')).toBeLessThan(8); });
  it('mon.tomb-necromancer.darkvision (9640): sees 9" in Darkness', () => { const t = body(['A..N']); expect(sum(t.s, 'darkvision', t.id('N'))).toBe(9); });
});

describe('Tomb Guardian', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => field(rows, { G: GUARD, S: SKEL }, h, o);
  const marker = (x: number, y: number) => (s: import('../../src/engine/types.ts').State): void => { s.objs.push({ id: 90, kind: 'objective', key: 'seal', name: 'Seal', sq: y * s.map.w + x, held: -1, x: { pass: true } } as never); };
  it('mon.tomb-guardian (9642): statistics, and a whole activation: to the allied Undead, then the Glaive', () => {
    const t = body(['.....A....', '..........', 'G....S....']);
    expect(t.u('G')).toMatchObject({ hp: 38, lvl: 6 });
    t.free().start('G');
    expect(at(t, 'G')).toEqual([4, 2]);
    expect(t.u('S').hp).toBe(6);
    expect(names(t)).toEqual(['Ceremonial Glaive']);
  });
  it('mon.tomb-guardian.hold-the-seal (9651): moves to an objective marker within 6" and holds it, though the enemy is elsewhere', () => {
    const t = body(['G............', '.............', '............A']).set(marker(0, 2)).free().start('G');
    expect(at(t, 'G')).toEqual([0, 2]);
    expect(names(t)).toEqual([]);
  });
  it('mon.tomb-guardian.hold-the-seal (9651): the nearer of marker and Undead, and the enemy in Reach', () => {
    const t = body(['.....', '..G..', '.....', '.....', '..S.A']).set(marker(2, 0)).free().start('G');
    expect(at(t, 'G')).toEqual([2, 0]);
  });
  it('mon.tomb-guardian.hold-the-seal (9651): with neither, advances on the nearest visible enemy and attacks', () => {
    const t = body(['G.....A..........B']).free().start('G');
    expect(at(t, 'G')).toEqual([4, 0]);
    expect(attacks(t)).toEqual(['Ceremonial Glaive>A']);
    // A marker farther than 6" does not count.
    const far = body(['.......G.....A']).set(marker(0, 0)).free().start('G');
    expect(at(far, 'G')[0]).toBeGreaterThan(7);
  });
  it('mon.tomb-guardian.ceremonial-glaive (9654): Reach, 1d10 + 4 slashing', () => {
    const t = body(['G.A']).dice([10, 3, 'Ceremonial Glaive']).start('G');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.tomb-guardian.construct (9657): five conditions', () => { immune(body(['A..G']), 'G', ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']); });
  it('mon.tomb-guardian.unyielding-form (9658): no push, no Prone', () => { expect(push(GUARD)).toBe(0); immune(body(['A..G']), 'G', ['prone']); });
  it('mon.tomb-guardian.stalwart (9659): a melee Critical Hit with a piercing weapon still meets their AV, and the die explodes', () => {
    const t = field(['AG'], { G: GUARD }, { A: { rec: { items: [{ e: 'wpn.dagger', q: 1 }] } } }).start('A').dice([4, 4, 'Dagger'], [4, 2, 'Dagger']).act('attack:0', 'G');
    expect(t.left).toBe(0);
    expect(t.u('G').hp).toBe(38 - (4 + 2 - 3));
  });
  it('mon.tomb-guardian.tireless (9660): not Slowed, not Stunned', () => { immune(body(['A..G']), 'G', ['slowed', 'stunned']); });
  it('mon.tomb-guardian.immune (9661): poison', () => { expect(burn(body(['A..G']), 'G', 'poison')).toBe(0); });
  it('mon.tomb-guardian.darkvision (9662): 9"', () => { const t = body(['A..G']); expect(sum(t.s, 'darkvision', t.id('G'))).toBe(9); });
});

describe('Brass Golem', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { G: GOLEM }, h);
  it('mon.brass-golem (9664): statistics, and a whole activation: to the enemy with most HP, then two Fists', () => {
    const t = body(['B.G....A'], { B: { hp: 10 }, A: { hp: 50 } });
    expect(t.u('G')).toMatchObject({ hp: 52, lvl: 7 });
    t.free().start('G');
    expect(at(t, 'G')).toEqual([6, 0]);
    expect(attacks(t)).toEqual(['Scorching Fist>A', 'Scorching Fist>A']);
  });
  it('mon.brass-golem.advance (9673): moves their Speed when the enemy is farther, without attacking', () => {
    const t = body(['G...........A']).free().start('G');
    expect(at(t, 'G')).toEqual([5, 0]);
    expect(names(t)).toEqual([]);
  });
  it('mon.brass-golem.advance (9673): an enemy without a legal route is passed over', () => {
    const t = body(['B...G.#A', '......##'], { B: { hp: 10 }, A: { hp: 50 } }).free().start('G');
    expect(attacks(t)).toEqual(['Scorching Fist>B', 'Scorching Fist>B']);
  });
  it('mon.brass-golem.multi-attack (9676): two Scorching Fist attacks', () => { expect(names(body(['AG']).free().start('G'))).toEqual(['Scorching Fist', 'Scorching Fist']); });
  it('mon.brass-golem.scorching-fist (9677): 1d10 blunt and 1d6 fire', () => {
    const t = body(['AG']).dice([10, 4, 'Scorching Fist'], [6, 3, 'Scorching Fist'], [10, 2, 'Scorching Fist'], [6, 1, 'Scorching Fist']).start('G');
    expect(t.u('A').hp).toBe(60 - 10);
  });
  it('mon.brass-golem.construct (9680): five conditions', () => { immune(body(['A..G']), 'G', ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']); });
  it('mon.brass-golem.unyielding-form (9681): no push, no Prone', () => { expect(push(GOLEM)).toBe(0); immune(body(['A..G']), 'G', ['prone']); });
  it('mon.brass-golem.immune (9682): fire, poison, psychic', () => { for (const x of ['fire', 'poison', 'psychic'] as const) expect(burn(body(['A..G']), 'G', x)).toBe(0); });
  it('mon.brass-golem.siege-monster (9683): carries the rule', () => { expect(body(['A..G']).u('G').rules.map((r) => (typeof r === 'string' ? r : r.r))).toContain('sa.siege-monster'); });
});

describe('Manticore', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { M: MANT }, h);
  const eng = ['AMM', '.MM'];
  it('mon.manticore (9685): statistics', () => { expect(body(eng).u('M')).toMatchObject({ hp: 60, sz: 2, lvl: 8 }); });
  it('mon.manticore.sky-hunter (9694): on a 4+, one Tail Spikes at the nearest enemy beyond 6", then half the Fly Speed, and ends', () => {
    const t = body(['A..........MM', '...........MM']).dice([6, 4, 'AI Step 1'], [8, 3, 'Tail Spikes']).start('M');
    expect(attacks(t)).toEqual(['Tail Spikes>A']);
    expect(t.u('A').hp).toBe(57);
    expect(t.last.find((e) => e.t === 'move.start')?.mode).toBe('fly');
    expect(at(t, 'M')[0]).toBe(6);
  });
  it('mon.manticore.sky-hunter (9694): a failed d6, or a near enemy, means no Sky Hunter', () => {
    const low = body(['A..........MM', '...........MM']).dice([6, 3, 'AI Step 1'], [8, 3, 'Tail Spikes']).start('M');
    // The normal script: they close first, so the spot is not where Sky Hunter would leave them.
    expect(low.evs('src.start').filter((e) => e.name === 'Sky Hunter')).toEqual([]);
    const near = body(['A....MM', '.....MM']).dice([8, 3, 'Tail Spikes']).start('M');
    expect(near.evs('src.start').filter((e) => e.name === 'Sky Hunter')).toEqual([]);
    expect(near.left).toBe(0);
  });
  it('mon.manticore.multi-attack (9697): two Claws, or else Tail Spikes at each of the three nearest', () => {
    expect(names(body(eng).free().start('M'))).toEqual(['Claws', 'Claws']);
    // Out of reach of any Claws: Immobilized, so that they cannot close.
    const t = body(['A.......MM....B', '........MM', '..C', '', '', '', '', 'D']).set((s) => { s.units.find((u) => u.kind === 'monster')!.cond.push({ c: 'immobilized', until: 'adventure' } as never); }).free().start('M');
    expect(attacks(t).sort()).toEqual(['Tail Spikes>A', 'Tail Spikes>B', 'Tail Spikes>C']);
  });
  it('mon.manticore.claws (9698): 1d8 + 1 slashing', () => {
    const t = body(eng).dice([8, 3, 'Claws'], [8, 2, 'Claws']).start('M');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.manticore.tail-spikes (9699): 1d8 piercing at Range 12"', () => {
    const t = body(['A...........MM', '............MM']).dice([6, 6, 'AI Step 1'], [8, 5, 'Tail Spikes']).start('M');
    expect(t.u('A').hp).toBe(55);
  });
  it('mon.manticore.impaling-spikes (9702): Tail Spikes damage causes Bleeding, Claws do not', () => {
    const t = body(['A..........MM', '...........MM']).dice([6, 4, 'AI Step 1'], [8, 3, 'Tail Spikes']).start('M');
    expect(has(t, 'A', 'bleeding')).toBe(true);
    expect(has(body(eng).free().start('M'), 'A', 'bleeding')).toBe(false);
    const none = body(['A..........MM', '...........MM'], { A: { av: 30 } }).dice([6, 4, 'AI Step 1'], [8, 3, 'Tail Spikes']).start('M');
    expect(has(none, 'A', 'bleeding')).toBe(false);
  });
  it('mon.manticore.fly (9703): Fly 10"', () => { const t = body(eng); expect(sum(t.s, 'fly', t.id('M'))).toBe(10); });
  it('mon.manticore.immune (9704): Frightened', () => { immune(body(eng), 'M', ['frightened']); });
  it('mon.manticore.pounce (9705): carries the rule', () => { const t = body(eng); expect(t.u('M').rules.map((r) => (typeof r === 'string' ? r : r.r))).toContain('sa.pounce'); });
});

describe('Demon', () => {
  const body = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { D: DEMON }, h);
  const eng = ['ADDD', '.DDD', '.DDD'];
  it('mon.demon (9707): statistics', () => { expect(body(eng).u('D')).toMatchObject({ hp: 68, sz: 3, lvl: 9 }); });
  it('mon.demon.hellfire-surge (9716): on a 5+, a whole activation of fire in an Aura 3" within 10", and ends', () => {
    const t = body(['A.......DDD', 'B.......DDD', '........DDD']).dice([2, 1, 'Primary Target'], [6, 5, 'AI Step 1'], [8, 3], [8, 4], [8, 5]).start('D');
    expect(t.u('A').hp).toBe(60 - 12);
    expect(t.u('B').hp).toBe(60 - 12);
    expect(names(t)).toEqual([]);
    expect(at(t, 'D')).toEqual([8, 0]);
    const low = body(['A.......DDD', 'B.......DDD', '........DDD']).dice([2, 1, 'Primary Target'], [6, 4, 'AI Step 1'], [2, 1, 'whom to attack'], [12, 5, 'Hooked Glaive'], [8, 5, 'Claws']).start('D');
    expect(low.evs('src.start').filter((e) => e.name === 'Hellfire Surge')).toEqual([]);
  });
  it('mon.demon.multi-attack (9719): one Hooked Glaive and one Claws', () => { expect(names(body(eng).dice([6, 1, 'AI Step 1']).free().start('D'))).toEqual(['Hooked Glaive', 'Claws']); });
  it('mon.demon.hooked-glaive (9720): Reach, 1d12 slashing', () => {
    const t = body(eng).dice([6, 1, 'AI Step 1'], [12, 7, 'Hooked Glaive'], [8, 2, 'Claws']).start('D');
    expect(t.u('A').hp).toBe(60 - 9);
  });
  it('mon.demon.claws (9721): 1d8 slashing', () => {
    const t = body(eng).dice([6, 1, 'AI Step 1'], [12, 2, 'Hooked Glaive'], [8, 5, 'Claws']).start('D');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.demon.fiend (9724): Poisoned and Frightened, and Resistant to fire', () => {
    const t = body(eng);
    immune(t, 'D', ['poisoned', 'frightened']);
    expect(burn(t, 'D', 'fire')).toBeLessThan(8);
  });
  it('mon.demon.terror-aura (9725): an enemy starting within 4" must pass a SPI Check or be Frightened', () => {
    const t = body(['A...DDD', '....DDD', '....DDD']).dice([20, 2, 'Terror Aura']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
    expect(body(['A.....DDD', '......DDD', '......DDD']).start('A').evs('check')).toEqual([]);
  });
  it('mon.demon.resistant (9726): necrotic', () => { expect(burn(body(eng), 'D', 'necrotic')).toBeLessThan(8); });
  it('mon.demon.vulnerable (9727): holy', () => { expect(burn(body(eng), 'D', 'holy')).toBeGreaterThan(8); });
  it('mon.demon.darkvision (9728): 9"', () => { const t = body(eng); expect(sum(t.s, 'darkvision', t.id('D'))).toBe(9); });
});
