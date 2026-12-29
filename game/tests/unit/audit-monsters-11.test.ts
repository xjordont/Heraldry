// The audit of the batch monsters-11 (9550-9728): each result worked out by hand from the manuscript. A square is 1", and a diagonal step counts 1.5".
import { beforeAll, describe, expect, it } from 'vitest';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType, Op, State } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-11'); });

const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? { plain: [0, 0, 0, 0], hp: 60, ...h[ch] } : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const note = (t: Table): AiNote & { step?: string } => t.last.filter((e) => e.t === 'ai')[0] as never;
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
/** So much damage from a hazard. Returns the HP lost. */
const hurt = (t: Table, who: string, type: DmgType, n: number, noAv = true): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, ...(noAv ? { noAv: true } : {}) }); });
  return was - t.u(who).hp;
};
const gains = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); const y = has(t, who, c); t.set((s) => { s.units[t.id(who)].cond = []; }); return y; });
let n = 0;
/** Runs a program of the Monster at somebody. */
const ops = (t: Table, l: Op[], tgt: number): void => { const k = `fx.a11.p${n++}`, u = t.id('M'); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt, by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const armed = (e: string, x: Partial<Who> = {}): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e, q: 1 }] }, ...x });
const marker = (x: number, y: number, more: object = {}) => (s: State): void => { s.objs.push({ id: 90 + s.objs.length, kind: 'objective', key: `seal${s.objs.length}`, name: 'Seal', sq: y * s.map.w + x, held: -1, x: { pass: true }, ...more } as never); };

const NAGA = 'mon.desert-naga', FIRE = 'mon.fire-elemental', GIANT = 'mon.giant-skeleton', MEDUSA = 'mon.medusa', NECRO = 'mon.tomb-necromancer';
const GUARD = 'mon.tomb-guardian', GOLEM = 'mon.brass-golem', MANT = 'mon.manticore', DEMON = 'mon.demon', SKEL = 'mon.skeleton-warrior';
const ALL: [string, number][] = [[NAGA, 2], [FIRE, 2], [GIANT, 2], [MEDUSA, 1], [NECRO, 1], [GUARD, 1], [GOLEM, 1], [MANT, 2], [DEMON, 3]];
/** The Monster alone with A, who is `gap` inches to the west. */
const duel = (m: string, gap: number, a: Partial<Who> = {}, o: Partial<TableOpts> = {}): Table => { const n = ALL.find((x) => x[0] === m)![1]; return field(Array.from({ length: n }, (_, i) => `${i ? '.' : 'A'}${'.'.repeat(gap - 1)}${'M'.repeat(n)}`), { M: m }, { A: a }, o); };

describe('all nine', () => {
  it('audit stat lines (9550 to 9713): HP, AV, Speed, Level, CV, and Size as printed', () => {
    expect(ALL.map(([m]) => { const u = duel(m, 5).u('M'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; })).toEqual([
      [25, 1, 6, 4, 12, 2], [21, 1, 8, 5, 18, 2], [38, 2, 7, 5, 20, 2], [42, 2, 6, 6, 36, 1], [35, 2, 5, 6, 29, 1], [38, 3, 4, 6, 26, 1], [52, 4, 5, 7, 42, 1], [60, 3, 7, 8, 59, 2], [68, 5, 7, 9, 86, 3]]);
  });
  it('audit immune (9582, 9598, 9600, 9620, 9657, 9660, 9661, 9680, 9682, 9704, 9724): these conditions and no others', () => {
    const l: CondName[] = ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'slowed', 'stunned', 'blinded', 'cursed'];
    const free = (m: string): CondName[] => { const got = gains(duel(m, 5), 'M', l); return l.filter((c) => !got.includes(c)); };
    expect(free(NAGA)).toEqual([]);
    // Whoever is Immune to poison suffers no effect of it either (7744).
    expect(free(FIRE)).toEqual(['poisoned', 'bleeding', 'sleeping']);
    expect(free(GIANT)).toEqual(['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect(free(MEDUSA)).toEqual(['frightened', 'blinded']);
    expect(free(NECRO)).toEqual([]);
    expect(free(GUARD)).toEqual(['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'slowed', 'stunned']);
    expect(free(GOLEM)).toEqual(['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']);
    expect(free(MANT)).toEqual(['frightened']);
    expect(free(DEMON)).toEqual(['poisoned', 'frightened']);
  });
  it('audit damage types (9582, 9583, 9600, 9601, 9621, 9639, 9661, 9682, 9724, 9726, 9727): what 7 damage of each type does', () => {
    const l: DmgType[] = ['fire', 'poison', 'ice', 'blunt', 'arcane', 'psychic', 'necrotic', 'holy', 'acid'];
    const go = (m: string): number[] => l.map((x) => hurt(duel(m, 5), 'M', x, 7));
    expect(go(NAGA)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 7]);
    expect(go(FIRE)).toEqual([0, 0, 14, 7, 7, 7, 7, 7, 7]);
    expect(go(GIANT)).toEqual([7, 0, 7, 14, 7, 7, 7, 7, 7]);
    expect(go(MEDUSA)).toEqual([7, 3, 7, 7, 7, 7, 7, 7, 7]);
    expect(go(NECRO)).toEqual([7, 7, 7, 7, 3, 7, 7, 7, 7]);
    expect(go(GUARD)).toEqual([7, 0, 7, 7, 7, 7, 7, 7, 7]);
    expect(go(GOLEM)).toEqual([0, 0, 7, 7, 7, 0, 7, 7, 7]);
    expect(go(MANT)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 7]);
    expect(go(DEMON)).toEqual([3, 7, 7, 7, 7, 7, 3, 14, 7]);
  });
  it('audit darkvision (9640, 9662, 9728, 7732): in the Dark an enemy at 9" has no Cover from them, at 10" they do, and the Medusa sees none without it', () => {
    const cover = (m: string, gap: number): boolean => { const t = duel(m, gap, {}, { dark: true }); ops(t, [{ op: 'thp', to: 'self', n: 3, if: 'cover(tgt, self)' }], t.id('A')); return t.u('M').thp === 3; };
    expect([NECRO, GUARD, DEMON, MEDUSA].map((m) => [cover(m, 9), cover(m, 10)])).toEqual([[false, true], [false, true], [false, true], [true, true]]);
  });
});

describe('Desert Naga and Fire Elemental', () => {
  it('audit mon.desert-naga.hexscale (9559, 2665): whoever takes the attack in place of the target makes the SPI Check, and not the target', () => {
    const t = field(['..A......NN', '.B.......NN'], { N: NAGA }, { B: { rules: ['gen.intercessor'], ap: 3 } }).say('Intercessor').dice([6, 5, 'Venom Spit'], [20, 2]).start('N');
    expect([t.u('A').hp, t.u('B').hp < 60, has(t, 'A', 'sleeping'), has(t, 'B', 'sleeping')]).toEqual([60, true, false, true]);
  });
  it('audit mon.desert-naga.hexscale and mon.desert-naga.venom-spit (9559, 9563): the nearest and not the weakest, 10" and not 11"', () => {
    const t = field(['B..A.....NN', '.........NN'], { N: NAGA }, { B: { hp: 1 } }).dice([6, 2, 'Venom Spit'], [20, 19]).start('N');
    expect([attacks(t), t.u('A').hp, at(t, 'N')]).toEqual([['Venom Spit>A'], 55, [9, 0]]);
    const step = (gap: number): boolean => note(duel(NAGA, gap).free().start('M')).step === 'mon.desert-naga.hexscale';
    expect([step(10), step(11)]).toEqual([true, false]);
  });
  it('audit mon.desert-naga.constricting-coils (9562): no damage, no Check, and a natural pass leaves them free', () => {
    const t = duel(NAGA, 1, { av: 20 }).dice([8, 5, 'Constricting Coils']).start('M');
    expect([checks(t), has(t, 'A', 'immobilized')]).toEqual([0, false]);
    const p = duel(NAGA, 1).dice([8, 5, 'Constricting Coils'], [20, 20]).start('M');
    expect([p.u('A').hp, has(p, 'A', 'immobilized')]).toEqual([53, false]);
  });
  it('audit mon.desert-naga.tremorsense (9566, 7771): 9" and not 10", through a wall', () => {
    const n = (gap: number): number => { const t = field(Array.from({ length: 12 }, (_, i) => `${i ? '.' : 'A'}.#${'.'.repeat(gap - 3)}${i < 2 ? 'NN' : '..'}`), { N: NAGA }).free().start('N'); return note(t).cands.length; };
    expect([n(9), n(10)]).toEqual([1, 0]);
  });
  it('audit mon.fire-elemental.multi-attack and mon.fire-elemental.touch (9577, 9578): two rolls of 1d6 + 3, and AV does not stop fire', () => {
    const t = duel(FIRE, 1, { av: 5 }).dice([6, 2, 'Touch'], [6, 5, 'Touch']).start('M');
    expect([attacks(t), t.u('A').hp]).toEqual([['Touch>A', 'Touch>A'], 60 - 5 - 8]);
  });
  it('audit mon.fire-elemental.fire-form (9581): the blow that defeats them burns nobody (D-635), each attack once, and one without damage not at all', () => {
    // A longsword: 1d10 + 3 less AV 1.
    const sword = (hp: number, avm = 1): Table => field(['AMM', '.MM'], { M: { m: FIRE, hp, av: avm } }, { A: armed('wpn.longsword') }).start('A');
    const dead = sword(3).dice([10, 5, 'Longsword']).act('attack:0', 'M');
    expect([dead.u('M').hp <= 0, dead.u('A').hp]).toEqual([true, 60]);
    const two = sword(21).dice([10, 3, 'Longsword'], [6, 4, 'Fire Form'], [10, 2, 'Longsword'], [10, 4, 'Longsword'], [6, 2, 'Fire Form']);
    // The second attack of an activation rolls its base die twice.
    two.act('attack:0', 'M').act('attack:0', 'M');
    expect([two.u('A').hp, two.left]).toEqual([54, 0]);
    const none = sword(21, 30).dice([10, 5, 'Longsword']).act('attack:0', 'M');
    expect([none.u('M').hp, none.u('A').hp]).toEqual([21, 60]);
  });
});

describe('Giant Skeleton and Medusa', () => {
  it('audit mon.giant-skeleton.multi-attack and mon.giant-skeleton.massive-bone-fist (9594, 9595): each against AV by itself', () => {
    const t = duel(GIANT, 1, { av: 2 }).dice([8, 7, 'Massive Bone Fist'], [8, 1, 'Massive Bone Fist']).start('M');
    expect([attacks(t).length, t.u('A').hp]).toEqual([2, 55]);
  });
  it('audit mon.giant-skeleton.bone-avalanche (9599): one roll for all (R-267, 750), a diagonal neighbour, a Knocked Out Hero, a Vulnerable neighbour less AV and doubled, and nobody at 2"', () => {
    const t = field(['.GGHH', 'KGGHH', 'A..B.'], { G: GIANT, H: GIANT }, { K: { hp: 1 }, B: { av: 2 } });
    hurt(t, 'K', 'fire', 5);
    const w = t.u('K').wounds;
    t.dice([8, 6, 'Bone Avalanche']); hurt(t, 'G', 'fire', 38);
    // The other Giant: 6 less AV 2, doubled.
    expect([t.u('A').hp, t.u('B').hp, 38 - t.u('H').hp, t.u('K').wounds > w, t.left]).toEqual([54, 56, 8, true, 0]);
    const far = field(['A.GG', '..GG'], { G: GIANT }).dice(); hurt(far, 'G', 'fire', 38);
    expect(far.u('A').hp).toBe(60);
  });
  it('audit mon.medusa.petrifying-gaze (9612): 6" and not 7", the nearest, and a pass does nothing', () => {
    const t = field(['B..A..M'], { M: MEDUSA }, { B: { hp: 1 } }).dice([20, 20], [6, 2, 'Shortsword'], [4, 2, 'Snake Hair'], [20, 19]).start('M');
    expect([checks(t), has(t, 'A', 'immobilized'), has(t, 'A', 'stunned'), attacks(t)[0]]).toEqual([2, false, false, 'Shortsword>A']);
    const step = (gap: number): boolean => t.last !== undefined && duel(MEDUSA, gap, { av: 30 }).free().start('M').last.some((e) => e.t === 'check');
    expect([step(6), step(7)]).toEqual([true, false]);
  });
  it('audit mon.medusa.petrifying-gaze (9612): +4 AV stops the blow that follows, a second look does not add up, and a Stunned Hero still ends it', () => {
    const t = duel(MEDUSA, 1).dice([20, 1], [6, 4, 'Shortsword'], [4, 3, 'Snake Hair']).start('M');
    expect([t.u('A').hp, checks(t)]).toEqual([60, 1]);
    t.end().dice([20, 1], [6, 5, 'Shortsword'], [4, 3, 'Snake Hair']).start('M');
    expect(t.u('A').hp).toBe(59);
    t.end().round().free().start('A').end();
    expect([has(t, 'A', 'stunned'), hurt(t, 'A', 'blunt', 9, false)]).toEqual([false, 9]);
  });
  it('audit mon.medusa.petrifying-gaze (9612, 527): a hostile Monster fails without a die, and never critically', () => {
    const t = field(['O.....M'], { M: { m: MEDUSA, side: 0 }, O: GUARD }).free().start('M');
    expect([has(t, 'O', 'immobilized'), has(t, 'O', 'stunned')]).toEqual([true, false]);
  });
  it('audit mon.medusa.multi-attack, mon.medusa.shortsword, and mon.medusa.snake-hair (9615 to 9617): in that order, and the sword never asks for a Check', () => {
    const t = duel(MEDUSA, 1, { av: 4 }).dice([20, 19], [6, 5, 'Shortsword'], [4, 3, 'Snake Hair']).start('M');
    expect([attacks(t), t.u('A').hp, checks(t), has(t, 'A', 'poisoned')]).toEqual([['Shortsword>A', 'Snake Hair>A'], 59, 1, false]);
  });
});

describe('Tomb Necromancer and Tomb Guardian', () => {
  const skel = (t: Table) => t.s.units.find((u) => u.key === SKEL)!;
  it('audit mon.tomb-necromancer.raise-the-court (9632, 7654): the Skeleton is of the same Group, Awake, and worth 0 CV', () => {
    const t = field(['A.......N'], { N: { m: NECRO, group: 3 } }).free().set((s) => { s.phase = 'monster'; });
    for (let i = 0; i < 12 && !skel(t); i++) t.start('N').end().round();
    const x = skel(t);
    expect([x.group, x.mon!.noCv ? 0 : x.mon!.cv, t.s.groups.filter((g) => g.units.includes(x.id)).map((g) => g.awake)]).toEqual([3, 0, [true]]);
  });
  it('audit mon.tomb-necromancer.raise-the-court (9632, 7681): a diagonal neighbour is adjacent, and without a space nobody comes', () => {
    const t = field(['A......###', '.......#N#', '.......#S.'], { N: NECRO, S: SKEL });
    // Only (9, 2) is free, on the diagonal.
    t.dice([6, 6, 'AI Step 1']).start('N');
    const l = t.s.units.filter((u) => u.key === SKEL);
    expect([l.length, l[1]?.sq]).toEqual([2, t.sq(9, 2)]);
    // A Skeleton stands on the only space.
    const no = field(['A......S##', '.......#N#', '.......###'], { N: NECRO, S: SKEL });
    for (let i = 0; i < 8; i++) { no.free().start('N').end().round(); no.set((s) => { s.units[no.id('N')].sq = no.sq(8, 1); s.units[no.id('S')].sq = no.sq(7, 0); }); }
    expect(no.s.units.filter((u) => u.key === SKEL)).toHaveLength(1);
  });
  it('audit mon.tomb-necromancer.wither (9633): the failed Check suffers all, a pass half rounded down, 12" and not 13", and AV does not stop it', () => {
    const go = (n: number): number => 60 - duel(NECRO, 12, { av: 9 }).dice([6, 1, 'AI Step 1'], [20, n], [8, 5, 'Wither'], [8, 6, 'Wither']).start('M').u('A').hp;
    expect([go(2), go(19)]).toEqual([13, 6]);
    expect(duel(NECRO, 13).free().start('M').u('A').hp).toBe(60);
  });
  it('audit mon.tomb-necromancer.court-staff (9636): the necrotic part passes AV and is damage enough for the d6', () => {
    const t = duel(NECRO, 1, { av: 8 }).dice([6, 1, 'AI Step 1'], [8, 3, 'Court Staff'], [6, 2, 'Court Staff'], [6, 6]).start('M');
    expect([t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([58, true]);
  });
  const G = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { G: GUARD, S: SKEL }, h);
  it('audit mon.tomb-guardian.hold-the-seal (9651): a marker that cannot be reached is none, and the next one, the Undead, or the enemy takes its place', () => {
    const wall = ['.#......', '##......', '...G....', '........', '........'];
    const t = G([...wall.slice(0, 4), '.......A']).set(marker(0, 0)).free().start('G');
    expect([note(t).step, attacks(t)]).toEqual(['mon.tomb-guardian.hold-the-seal', ['Ceremonial Glaive>A']]);
    const two = G(wall.map((r, y) => (y === 4 ? '.......A' : r))).set(marker(0, 0)).set(marker(3, 7)).free().start('G');
    expect(at(two, 'G')).toEqual([3, 6]);
    const u = G(['.#......', '##......', '...G...S', '........', '.A......']).set(marker(0, 0)).free().start('G');
    expect(at(u, 'G')).toEqual([6, 2]);
  });
  it('audit mon.tomb-guardian.hold-the-seal (9651): one they can reach in this activation, 4" and not 6" (D-706), a marker that somebody carries is none, and one that fills its square is held from beside it', () => {
    const go = (f: (s: State) => void): [number, number] => at(G(['A.....G']).set(f).free().start('G'), 'G');
    // Toward the marker in the south, or 4" toward A.
    expect([go(marker(6, 4)), go(marker(6, 6))]).toEqual([[6, 4], [2, 0]]);
    expect(go(marker(6, 6, { held: 0 }))).toEqual([2, 0]);
    expect(go(marker(6, 4, { x: {} }))).toEqual([6, 3]);
  });
  it('audit mon.tomb-guardian.hold-the-seal (9651): the nearer Undead goes before the marker, a living ally does not count, and no enemy in Reach means no attack', () => {
    const t = G(['...S..G']).set(marker(6, 5)).free().start('G');
    expect([at(t, 'G'), attacks(t)]).toEqual([[4, 0], []]);
    const live = field(['...N..G', '', '', '', '', '', '', 'A'], { G: GUARD, N: NECRO }).set(marker(6, 3)).free().start('G');
    expect(at(live, 'G')).toEqual([6, 3]);
  });
  it('audit mon.tomb-guardian.hold-the-seal (9651): they leave the enemy whom they are Engaged with, and then attack the nearest in Reach, not the weakest', () => {
    const t = G(['A.BG', '....', '....'], { A: { hp: 5 } }).set(marker(3, 1)).free().start('G');
    expect([at(t, 'G'), attacks(t)]).toEqual([[3, 1], ['Ceremonial Glaive>B']]);
    // With nothing to do at all, the step is invalid.
    expect(note(G(['G']).free().start('G')).step).toBeUndefined();
  });
  it('audit mon.tomb-guardian.ceremonial-glaive (9654): from a diagonal of two squares they strike where they stand (RC532 7787), with AV', () => {
    const t = G(['A..', '...', '..G'], { A: { av: 3 } }).dice([10, 5, 'Ceremonial Glaive']).start('G');
    expect([at(t, 'G'), t.u('A').hp]).toEqual([[2, 2], 54]);
  });
  it('audit mon.tomb-guardian.stalwart (9659): a blunt Critical Hit neither halves the AV nor makes them Prone, and still explodes', () => {
    // A club, 1d4: 4 + 2 + 3 = 9, less AV 3.
    const t = duel(GUARD, 1, armed('wpn.club')).start('A').dice([4, 4], [4, 2]).act('attack:0', 'M');
    expect([38 - t.u('M').hp, has(t, 'M', 'prone')]).toEqual([6, false]);
  });
  it('audit mon.tomb-guardian.unyielding-form and mon.brass-golem.unyielding-form (9658, 9681): neither pushed, nor pulled, nor Prone, and the Medusa all three', () => {
    const go = (m: string): unknown[] => [...(['push', 'pull'] as const).map((k) => { const t = duel(m, 5), was = t.u('M').sq; t.run((g) => { g.push('forced', { u: t.id('M'), k, d: 4, from: t.id('A'), by: t.id('A'), sid: -1 }); }); return t.u('M').sq !== was; }), gains(duel(m, 5), 'M', ['prone']).length];
    expect([go(GUARD), go(GOLEM), go(MEDUSA)]).toEqual([[false, false, 0], [false, false, 0], [true, true, 1]]);
  });
});

describe('Brass Golem and Manticore', () => {
  it('audit mon.brass-golem.advance (9673): Engaged, they still walk to the enemy with the highest HP, and attack whom they can when that one is too far', () => {
    const t = field(['BG...A'], { G: GOLEM }, { B: { hp: 10 } }).free().start('G');
    expect([at(t, 'G'), attacks(t)]).toEqual([[4, 0], ['Scorching Fist>A', 'Scorching Fist>A']]);
    // 5" of the way, and B stands beside the end of it.
    const far = field(['......B....', 'G..........A'], { G: GOLEM }, { B: { hp: 10 } }).free().start('G');
    expect([at(far, 'G'), attacks(far)]).toEqual([[5, 1], ['Scorching Fist>B', 'Scorching Fist>B']]);
  });
  it('audit mon.brass-golem.advance (9673): nobody with a legal route means no step', () => {
    const t = field(['G.....#A#', '......###'], { G: GOLEM });
    t.set((s) => { for (const [x, y] of [[6, 0], [8, 0], [6, 1], [7, 1], [8, 1]]) s.map.type[t.sq(x, y)] = 2; });
    t.free().start('G');
    expect([note(t).step, attacks(t)]).toEqual([undefined, []]);
  });
  it('audit mon.brass-golem.multi-attack and mon.brass-golem.scorching-fist (9676, 9677): AV stops the blunt part alone, for each Fist', () => {
    const t = duel(GOLEM, 1, { av: 5 }).dice([10, 4, 'Scorching Fist'], [6, 3, 'Scorching Fist'], [10, 9, 'Scorching Fist'], [6, 1, 'Scorching Fist']).start('M');
    expect(t.u('A').hp).toBe(60 - 3 - 5);
  });
  it('audit mon.brass-golem.siege-monster (9683, 7760): 7 blunt damage of theirs is 14 to an object with HP, and 7 to a Hero', () => {
    const go = (m: string): number[] => {
      const t = duel(m, 3);
      ops(t, [{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 }], t.id('M'));
      const o = t.s.units.find((u) => u.kind === 'thing')!;
      for (const x of [o.id, t.id('A')]) ops(t, [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], x);
      return [40 - t.s.units[o.id].hp, 60 - t.u('A').hp];
    };
    expect([go(GOLEM), go(GUARD)]).toEqual([[14, 7], [7, 7]]);
  });
  it('audit mon.manticore.sky-hunter (9694): more than 6", so not at 6", 5" of flight, and a nearer enemy whom they cannot see does not count', () => {
    const step = (t: Table): boolean => note(t.free().start('M')).step === 'mon.manticore.sky-hunter';
    // Many seeds, so that the d6 comes up 4 or more at least once.
    const ever = (gap: number, a: Partial<Who> = {}): boolean => Array.from({ length: 12 }, (_, seed) => step(duel(MANT, gap, a, { seed: seed + 1 }))).some(Boolean);
    expect([ever(6), ever(7)]).toEqual([false, true]);
    const t = field(['A......B..MM', '..........MM'], { M: MANT }, { B: { cond: { invisible: true } } }).dice([6, 4, 'AI Step 1'], [8, 2, 'Tail Spikes']).start('M');
    expect([attacks(t), t.u('A').hp]).toEqual([['Tail Spikes>A'], 58]);
  });
  it('audit mon.manticore.sky-hunter (9694): Immobilized, they still shoot, and stay', () => {
    const t = duel(MANT, 10).set((s) => { s.units.find((u) => u.kind === 'monster')!.cond.push({ c: 'immobilized', until: 'adventure' } as never); }).dice([6, 4, 'AI Step 1'], [8, 5, 'Tail Spikes']).start('M');
    expect([t.u('A').hp, at(t, 'M')]).toEqual([55, [10, 0]]);
  });
  it('audit mon.manticore.multi-attack, mon.manticore.tail-spikes, and mon.manticore.impaling-spikes (9697, 9699, 9702): one enemy is shot once, four are three, each Bleeds, and Claws make nobody Bleed', () => {
    const one = duel(MANT, 5).dice([8, 5, 'Tail Spikes']).start('M');
    expect([attacks(one), has(one, 'A', 'bleeding'), one.left]).toEqual([['Tail Spikes>A'], true, 0]);
    const four = field(['..........D', '', '', '', 'A...MM...B', '....MM', '', '', '', '....C'], { M: MANT }, { A: { hp: 30 }, B: { hp: 40 }, D: { hp: 1 } }).dice([8, 2], [8, 3], [8, 4]).start('M');
    expect([attacks(four).map((x) => x.split('>')[1]).sort(), four.u('D').hp]).toEqual([['A', 'B', 'C'], 1]);
  });
  it('audit mon.manticore.claws (9698): Engaged, two Claws at the one enemy with AV each time, and no Tail Spikes at another', () => {
    const t = field(['AMM....B', '.MM'], { M: MANT }, { A: { av: 2 } }).dice([8, 4, 'Claws'], [8, 7, 'Claws']).start('M');
    expect([t.u('A').hp, t.u('B').hp, has(t, 'A', 'bleeding')]).toEqual([60 - 3 - 6, 60, false]);
  });
  it('audit mon.manticore.pounce (9705, 7755): 4" straight, and then Advantage on the first Claws and one STR Check against Prone; not after 3"', () => {
    // They would rather shoot, so a rule of the test makes them close and use both Claws.
    C.addRule('test.a11.close', 'mon.manticore', { name: 'Close', on: [{ at: 'actStart', do: [{ op: 'approach', to: 'self.primary', nat: 'mon.manticore.claws' }, { op: 'strike', at: 'self.primary', nat: 'mon.manticore.claws', n: 2 }, { op: 'endAct', who: 'self' }] }] });
    const go = (gap: number): Table => field([`A${'.'.repeat(gap - 1)}MM`, `${'.'.repeat(gap)}MM`], { M: { m: MANT, rules: ['test.a11.close'] } }).dice(...(gap > 4 ? [[8, 3], [8, 5], [20, 2], [8, 1], [8, 2]] : [[8, 5], [8, 2]]) as [number, number][]).start('M');
    const t = go(5), near = go(4);
    // 5 + 1 and 2 + 1. Pounce keeps the higher die of the first Claws, and Prone that of the second.
    expect([attacks(t).length, t.left, t.u('A').hp, has(t, 'A', 'prone'), near.u('A').hp, has(near, 'A', 'prone')]).toEqual([2, 0, 60 - 6 - 3, true, 60 - 6 - 3, false]);
  });
  it('audit mon.manticore.fly (9703): Sky Hunter carries them over deep pits and Difficult Terrain at 10" / 2', () => {
    const t = field(['A.......od.MM', '........od.MM', ...Array(10).fill('........od')], { M: MANT }).dice([6, 5, 'AI Step 1'], [8, 2, 'Tail Spikes']).start('M');
    expect(at(t, 'M')).toEqual([6, 0]);
  });
});

describe('Demon', () => {
  it('audit mon.demon.hellfire-surge (9716): one roll that AV does not stop, allies in it suffer too, and the most enemies decide', () => {
    // A, B, and C stand together, and a Skeleton among them cannot be left out.
    const t = field(['BSC.......DDD', '.A........DDD', '..........DDD'], { D: DEMON, S: SKEL }, { A: { av: 9 } }).say().free();
    let ok = false;
    for (let i = 0; i < 20 && !ok; i++) { t.start('D'); ok = note(t).step === 'mon.demon.hellfire-surge'; if (!ok) { t.end().round(); t.set((s) => { s.units[t.id('D')].sq = t.sq(10, 0); for (const x of ['A', 'B', 'C']) s.units[t.id(x)].hp = 60; }); } }
    const lost = ['A', 'B', 'C'].map((x) => 60 - t.u(x).hp);
    expect([ok, lost[0] >= 3, lost[1], lost[2], t.u('S').at !== 'in' || t.u('S').hp < t.u('S').hpMax]).toEqual([true, true, lost[0], lost[0], true]);
  });
  it('audit mon.demon.hellfire-surge (9716): the origin may be 10" away and the area 3" more', () => {
    const at13 = (gap: number): boolean => Array.from({ length: 24 }, (_, i) => note(duel(DEMON, gap, {}, { seed: i + 1 }).free().start('M')).step).some((x) => x === 'mon.demon.hellfire-surge');
    expect([at13(12), at13(15)]).toEqual([true, false]);
  });
  it('audit mon.demon.multi-attack, mon.demon.hooked-glaive, and mon.demon.claws (9719 to 9721): at 2" the Glaive reaches, and AV counts for each', () => {
    const t = duel(DEMON, 1, { av: 3 }).dice([6, 1, 'AI Step 1'], [12, 7, 'Hooked Glaive'], [8, 5, 'Claws']).start('M');
    expect([attacks(t), t.u('A').hp]).toEqual([['Hooked Glaive>A', 'Claws>A'], 60 - 4 - 2]);
    // A Knocked Out target at 2" does not Engage them: the Claws have no legal target and are skipped (7749).
    const ko = field(['A.DDD', '..DDD', '..DDD'], { D: DEMON }, { A: { hp: 1 } });
    ko.set((s) => { s.units[ko.id('A')].hp = 0; (s.units[ko.id('A')].cond as unknown[]).push({ c: 'knockedOut' }); s.units[ko.id('D')].cond.push({ c: 'immobilized', until: 'adventure' } as never); });
    ko.dice([6, 1, 'AI Step 1'], [12, 5, 'Hooked Glaive']).start('D');
    expect(attacks(ko)).toEqual(['Hooked Glaive>A']);
  });
  it('audit mon.demon.terror-aura (9725, 7768): 4" and not 5", on a pass nothing, and no Monster', () => {
    const go = (gap: number): number => checks(duel(DEMON, gap).free().start('A'));
    expect([go(4), go(5)]).toEqual([1, 0]);
    const p = duel(DEMON, 4).dice([20, 20, 'Terror Aura']).start('A');
    expect(has(p, 'A', 'frightened')).toBe(false);
    const m = field(['O...DDD', '....DDD', '....DDD'], { D: { m: DEMON, side: 0 }, O: NECRO }).free().start('O');
    expect(has(m, 'O', 'frightened')).toBe(false);
  });
});

describe('the closer', () => {
  const skels = (t: Table) => t.s.units.filter((u) => u.key === SKEL && u.at === 'in');
  it('closer mon.desert-naga.hexscale (9559): a nearer Invisible enemy beyond the Tremorsense is not visible, and Venom Spit without damage asks for no Check', () => {
    const t = field(['A.........NN', '..........NN', '.B..........'], { N: NAGA }, { B: { cond: { invisible: true } } }).dice([6, 2, 'Venom Spit'], [20, 1]).start('N');
    expect([attacks(t), t.u('A').hp, has(t, 'A', 'sleeping'), has(t, 'B', 'sleeping')]).toEqual([['Venom Spit>A'], 55, true, false]);
    const im = duel(NAGA, 5);
    ops(im, [{ op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Proof', mods: [{ q: 'immune', v: 'poison' }] } }], im.id('A'));
    im.free().start('M');
    expect([attacks(im), im.u('A').hp, checks(im), has(im, 'A', 'sleeping')]).toEqual([['Venom Spit>A'], 60, 0, false]);
  });
  it('closer mon.desert-naga.hexscale (9559): the activation ends, so they neither move nor attack again, and an Engaged Naga uses the Coils on the neighbour', () => {
    const t = field(['A......NN', '.......NN'], { N: NAGA }).dice([6, 2, 'Venom Spit'], [20, 20]).start('N');
    expect([t.left, attacks(t).length, at(t, 'N'), has(t, 'A', 'sleeping')]).toEqual([0, 1, [7, 0], false]);
    const e = field(['B.....ANN', '.......NN'], { N: NAGA }).free().start('N');
    expect([note(e).step, attacks(e)]).toEqual([undefined, ['Constricting Coils>A']]);
  });
  it('closer mon.tomb-necromancer.raise-the-court (9632, 7654): the Skeleton may not activate in this Monster Phase, and is of the allegiance of its maker', () => {
    const t = field(['A.......N'], { N: NECRO }).dice([6, 4, 'AI Step 1'], [6, 1, 'Raise the Court']).set((s) => { s.phase = 'monster'; });
    // The kit's `start` pretends a Party Phase, so the activation is begun by hand.
    t.run((g) => { g.push('activation', { u: t.id('N') }); });
    const [x] = skels(t);
    expect([t.s.phase, x.acted, x.side, x.kind]).toEqual(['monster', true, t.u('N').side, 'monster']);
  });
  it('closer mon.tomb-necromancer.raise-the-court (9632, 7681): a step without room is not used up, and each Necromancer has their own', () => {
    const t = field(['A......SN', '.......##'], { N: NECRO, S: SKEL }).free().start('N').end().round();
    expect(skels(t)).toHaveLength(1);
    // The Skeleton makes room, and now it works.
    t.set((s) => { s.units[t.id('N')].sq = t.sq(8, 0); s.units[t.id('S')].sq = t.sq(1, 1); });
    t.dice([6, 4, 'AI Step 1'], [3, 1, 'Raise the Court']).start('N');
    expect(skels(t).map((u) => u.sq)).toContain(t.sq(7, 0));
    const two = field(['A...........N', '.............', 'M............'], { N: NECRO, M: NECRO }, { A: { hp: 500 } }).free();
    for (let i = 0; i < 14; i++) two.start('N').end().start('M').end().round();
    expect(skels(two)).toHaveLength(2);
  });
  it('closer mon.tomb-necromancer.raise-the-court (9632): Engaged, they place it and still attack, and a 3 places nobody', () => {
    const go = (n: number): Table => field(['.....', '.AN..', '.....'], { N: NECRO }).dice([6, n, 'AI Step 1'], ...(n > 3 ? [[8, 1, 'Raise the Court']] as [number, number, string][] : []), [8, 3, 'Court Staff'], [6, 2, 'Court Staff'], [6, 1]).start('N');
    expect([skels(go(4)).length, attacks(go(4)), skels(go(3)).length, attacks(go(3))]).toEqual([1, ['Court Staff>A'], 0, ['Court Staff>A']]);
  });
  const G = (rows: string[], h: Record<string, Partial<Who>> = {}): Table => field(rows, { G: GUARD, S: SKEL }, h);
  it('closer mon.tomb-guardian.hold-the-seal (9651, 7653): a marker and an Undead equally near are settled by Random Determination', () => {
    const ends = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) ends.add(at(field(['S...G....'], { G: GUARD, S: SKEL }, {}, { seed }).set(marker(8, 0)).free().start('G'), 'G')[0]);
    // On the marker, or beside the Skeleton.
    expect([...ends].sort()).toEqual([1, 8]);
  });
  it('closer mon.tomb-guardian.hold-the-seal (9651): beside an Undead already, on the diagonal too, they stay, and attack in Reach', () => {
    const t = G(['A...', '....', '..G.', '...S']).free().start('G');
    expect([at(t, 'G'), attacks(t)]).toEqual([[2, 2], ['Ceremonial Glaive>A']]);
  });
  it('closer mon.tomb-guardian.hold-the-seal (9651): the marker of a Primary or Secondary Objective counts under any kind, and a Treasure Chest does not', () => {
    const go = (more: object): [number, number] => at(G(['A.....G....']).set(marker(10, 0, more)).free().start('G'), 'G');
    expect(go({ kind: 'altar', x: { pass: true, primary: 1 } })).toEqual([10, 0]);
    expect(go({ kind: 'chime', x: { pass: true, sec: 'sec.any' } })).toEqual([10, 0]);
    // Toward A until Reach.
    expect(go({ kind: 'chest' })).toEqual([2, 0]);
  });
  it('closer mon.tomb-guardian.hold-the-seal (9651): an Undead out of reach in this activation does not count (D-706), and an Invisible enemy in Reach is not attacked', () => {
    const t = G(['.G#S', '..##', '....', 'A...']).free().start('G');
    expect([note(t).step, attacks(t)]).toEqual(['mon.tomb-guardian.hold-the-seal', ['Ceremonial Glaive>A']]);
    const h = G(['G.A....'], { A: { cond: { invisible: true } } }).set(marker(0, 2)).free().start('G');
    expect(attacks(h)).toEqual([]);
  });
});

describe('sweep 2: Hold the Seal', () => {
  it('sweep mon.tomb-guardian.hold-the-seal (9651): Immobilized they can reach no marker, so they attack the nearest enemy', () => {
    const t = field(['AG'], { G: { m: GUARD, cond: { immobilized: true } } }).set(marker(5, 0)).free().start('G');
    expect([at(t, 'G'), attacks(t), note(t).step]).toEqual([[1, 0], ['Ceremonial Glaive>A'], 'mon.tomb-guardian.hold-the-seal']);
  });
});
