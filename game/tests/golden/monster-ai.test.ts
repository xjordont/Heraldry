// The printed Monster AI (9.5 and 9.6, lines 7556 to 7800, with 3.4, 1960, and 10157 to 10200), as situations on small boards. Every expectation
// was worked out from the manuscript before src/monsters/ was read: the Primary Target, the end of the route, the attack, and the dice.
//
// Distances are those of 2.6: 1" for a straight square and 1.5" for a diagonal one, without the source square. Melee and Engagement count square
// bands, diagonals included (1477, 1481). The Monsters are made for these tests, so that no batch of effects can change them. All have 40 HP and
// AV 0. Plain Heroes have 20 HP, no armour, and scores of 0. No scripted die shows its maximum unless a test says so, so that nothing explodes.
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG } from '../../src/engine/types.ts';
import type { AiNote, NatAttack, RuleSpec } from '../../src/engine/types.ts';
import { addCond, gainAp, loseAp } from '../../src/engine/unit.ts';
import { explain, threat } from '../../src/monsters/index.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

/* ---------------------------------------------------------------- fixtures */

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const nat = (name: string, die: number, x: Partial<NatAttack> = {}): string => { const id = `gold.${name.toLowerCase()}`; NAT[id] = { id, name, kind: x.range ? 'ranged' : 'melee', reach: x.range ? 0 : 1, dmg: [{ roll: `1d${die}`, type: 'slashing' }], ...x } as NatAttack; return id; };
const mon = (id: string, spd: number, at: string[], x: Partial<ActorProfile> = {}): void => { MON[`gold.${id}`] = { id: `gold.${id}`, name: id, kind: 'monster', hp: 40, av: 0, spd, lvl: 3, cv: 1, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: at, ...x } as ActorProfile; };
const rule = (id: string, r: RuleSpec): string => { C.rules.delete(`gold.${id}`); C.addRule(`gold.${id}`, `gold.${id}`, r); return `gold.${id}`; };
type Act = NonNullable<RuleSpec['acts']>[number];
type Step = [name: string, act: Omit<Act, 'id' | 'cost'>, x?: { gate?: number; recharge?: [number, number]; ends?: boolean }];
/** AI Steps in printed order. */
const ai = (...l: Step[]): Partial<ActorProfile> => ({ ai: l.map(([name, act, x], i) => ({ id: rule(name, { name, acts: [{ id: 'step', cost: {}, ...act } as Act] }), n: i + 1, name, ends: true, ...x })) });
const near = (range: number) => [{ t: 'unit' as const, who: 'enemy' as const, range }];
const burn = (n: number, to = 'tgt') => [{ op: 'damage' as const, to, roll: String(n), type: 'psychic' as const }];

beforeAll(async () => {
  await ready();
  const was = D;
  const maul = nat('Maul', 8), knife = nat('Knife', 6), pike = nat('Pike', 8, { reach: 2 }), bow = nat('Bow', 10, { range: 8 }), stone = nat('Stone', 6, { range: 8 }), dart = nat('Dart', 4, { range: 4 }), spike = nat('Spike', 4, { range: 2 });
  mon('brute', 4, [maul]); mon('hound', 8, [maul]); mon('strider', 6, [maul]); mon('swift', 10, [maul]);
  mon('twin', 4, [maul, knife]);
  mon('pikeman', 4, [pike]);
  mon('archer', 4, [knife, bow]); mon('bowman', 4, [bow]); mon('slinger', 4, [bow, stone]);
  mon('darter', 4, [knife, dart]); mon('runner', 8, [dart]);
  mon('stub', 4, [knife, spike]); mon('stubonly', 4, [spike]);
  mon('ox', 8, [maul], { sz: 2 }); mon('titan', 4, [maul], { sz: 3 });
  mon('multi', 4, [maul, knife], { multi: { id: 'gold.multi.multi-attack', text: '', seq: [{ nat: maul, n: 1 }, { nat: knife, n: 2 }] } });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

const plain = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
/** Capitals A to H are Heroes, and all others are Monsters, whose kind stands in `m`. */
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? plain(h[ch]) : typeof k === 'string' ? { m: `gold.${k}` } : { ...k, m: `gold.${k.m}` }; }
  return table({ rows, who, ...o });
};
const note = (t: Table): AiNote => t.last.find((e) => e.t === 'ai') as unknown as AiNote;
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
/** The Primary Target by its letter, or null. */
const prim = (t: Table): string | null => { const n = note(t); return n.prim < 0 ? null : t.u(n.prim).name; };
/** The attacks of the last activation: 'Maul>A'. */
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
/** The squares that somebody entered in the last activation. */
const route = (t: Table, who: string): [number, number][] => t.last.filter((e) => e.t === 'step' && e.u === t.id(who)).map((e): [number, number] => [e.sq % t.s.map.w, Math.floor(e.sq / t.s.map.w)]);
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const hp = (t: Table, ...who: string[]): number[] => who.map((x) => t.u(x).hp);
/** Runs the activation of W with exactly these dice: a roll too few, too many, or of another size fails. */
const go = (t: Table, ...dice: Roll[]): Table => { t.dice(...dice).start('W'); expect(t.left).toBe(0); return t; };
const patch = (t: Table, p: { type?: 0 | 1 | 2 | 3; elev?: number; addTags?: number }, ...at: [number, number][]): Table => t.set((s) => { s.patches.push({ id: s.nextId++, cells: at.map(([x, y]) => t.sq(x, y)), ...p }); s.terrKey = terrKeyOf(s); });
/** Stands somebody on a square: letters always stand on open ground. */
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
/** Puts them in Cover Terrain, where they become Hidden (1251). */
const hide = (t: Table, ...who: string[]): Table => { for (const w of who) { patch(t, { type: 1 }, xy(t, w)); t.run((g) => { addCond(g, g.s.units[t.id(w)], 'hidden'); }); expect(has(t, w, 'hidden')).toBe(true); } return t; };
const guard = (t: Table, n: number, x: number, y: number): Table => t.set((s) => { s.groups[n - 1].guard = t.sq(x, y); });
const KO: Partial<Who> = { hp: 0, cond: { prone: true } };
const FIRE = { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } } } as Partial<TableOpts>;
/** Twelve rows with this one on top and that one in all the others. */
const below = (first: string, rest: string): string[] => [first, ...Array<string>(11).fill(rest)];

/* ------------------------------------------------- E. target and tie-breakers */

describe('9.5 E: the Primary Target and its tie-breakers (7683 to 7689)', () => {
  it('7685: the nearest visible enemy, by the distance of 2.6 and not by square bands', () => {
    // W (4,0). A (0,0) is 4 straight squares away: 4". B (7,3) is 3 diagonal squares away: 4.5", although only 3 bands. A is nearer.
    // The nearest square beside A is (1,0), for 3" of the 4" of Speed.
    const t = go(field(['A...W...', '', '', '.......B'], { W: 'brute' }), [8, 5, 'Maul']);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([1, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(hp(t, 'A', 'B')).toEqual([15, 20]);
  });
  it('7685: a wounded enemy farther away is no better target: HP only breaks ties', () => {
    // A at 3" with 20 HP, B at 4" with 1 HP.
    const t = go(field(['A..W...B'], { W: 'brute' }, { B: { hp: 1 } }), [8, 4]);
    expect(prim(t)).toBe('A');
    expect(hp(t, 'A', 'B')).toEqual([16, 1]);
  });
  it('7687: at the same distance, the lowest current HP, and no die is rolled', () => {
    const t = go(field(['A...W...B'], { W: 'brute' }, { A: { hp: 12 }, B: { hp: 11 } }), [8, 5]);
    expect(prim(t)).toBe('B');
    expect(xy(t, 'W')).toEqual([7, 0]);
    expect(hp(t, 'A', 'B')).toEqual([12, 6]);
  });
  it('7688: then whoever most recently caused them HP damage, in both orders', () => {
    // A and B are 4" away with 20 HP each. Each hits W with a sling, one after the other.
    const sling = { rec: { items: [{ e: 'wpn.sling', q: 1 }] } };
    for (const [first, last] of [['A', 'B'], ['B', 'A']]) {
      const t = field(['A...W...B'], { W: 'brute' }, { A: sling, B: sling });
      t.start(first).dice([4, 3]).act('attack:0', 'W').end();
      t.start(last).dice([4, 1], [4, 2]).free();
      t.dice([4, 2]).act('attack:0', 'W').end();
      expect(t.u('W').hp).toBe(35);
      go(t, [8, 5]);
      expect(prim(t)).toBe(last);
      expect(attacks(t)).toEqual([`Maul>${last}`]);
    }
  });
  it('7688: an attack that caused no damage does not make its attacker the most recent', () => {
    // A damages W. Then AV 10 stops all of B's stone, so A is still the last who caused HP damage.
    const sling = { rec: { items: [{ e: 'wpn.sling', q: 1 }] } };
    const t = field(['A...W...B'], { W: 'brute' }, { A: sling, B: sling });
    t.start('A').dice([4, 3]).act('attack:0', 'W').end();
    t.set((s) => { s.units[t.id('W')].av = 10; });
    t.start('B').dice([4, 2]).act('attack:0', 'W').end();
    expect(t.u('W').hp).toBe(37);
    go(t, [8, 5]);
    expect(prim(t)).toBe('A');
  });
  it('7689, 664: still tied, Random Determination with the smallest die that fits: a d3 for three', () => {
    // A, B, and C are all 3" from W (3,3), with 20 HP, and nobody has hurt W. Each face of the d3 names another one.
    const got = [1, 2, 3].map((r) => { const t = go(field(['...C', '', '', 'A..W..B'], { W: 'brute' }), [3, r], [8, 5]); return prim(t); });
    expect([...got].sort()).toEqual(['A', 'B', 'C']);
  });
  it('7661: perception ends at 12", counted with diagonals', () => {
    // (12,0) is 12" away. (12,1) is 11 straight squares and a diagonal one: 12.5".
    const t = go(field(['W...........A'], { W: 'brute' }));
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([4, 0]);
    const f = go(field(['W', '............A'], { W: 'brute' }));
    expect(prim(f)).toBeNull();
    expect(xy(f, 'W')).toEqual([0, 0]);
  });
});

/* -------------------------------------------------------- C. the script, 2: Engaged */

describe('9.5 C 2: Engaged (7672)', () => {
  it('attacks the Engaged enemy and does not move, whoever else is near', () => {
    // A stands diagonally adjacent, which is Engaged in Grid Mode (1477). B has 1 HP and is 3" away.
    const t = go(field(['W..B', '.A'], { W: 'brute' }, { B: { hp: 1 } }), [8, 5]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(route(t, 'W')).toEqual([]);
    expect(hp(t, 'A', 'B')).toEqual([15, 1]);
  });
  it('with several, the lowest current HP, not the nearest', () => {
    // W (1,1). B (1,0) is 1" away with 10 HP, and A (0,0) 1.5" away with 9 HP.
    const t = go(field(['AB', '.W'], { W: 'brute' }, { A: { hp: 9 }, B: { hp: 10 } }), [8, 5]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(hp(t, 'A', 'B')).toEqual([4, 10]);
  });
  it('tied on HP, the tie-breakers go on from Most Recent Attacker, not from the distance', () => {
    // Both have 20 HP. A is orthogonally adjacent, and B, who struck last, diagonally.
    const club = { rec: { items: [{ e: 'wpn.club', q: 1 }] } };
    const t = field(['B..', '.WA'], { W: 'brute' }, { A: club, B: club });
    t.start('A').dice([4, 3]).act('attack:0', 'W').end();
    t.start('B').dice([4, 2]).act('attack:0', 'W').end();
    go(t, [8, 5]);
    expect(attacks(t)).toEqual(['Maul>B']);
  });
  it('and then Random Determination', () => {
    const got = [1, 2].map((r) => attacks(go(field(['AWB'], { W: 'brute' }), [2, r], [8, 5]))[0]);
    expect(got.sort()).toEqual(['Maul>A', 'Maul>B']);
  });
  it('1475, 1938: a Knocked Out Hero is not Engaged, so 0 HP is not the lowest HP here', () => {
    // A lies at 0 HP beside W. Only B is Engaged with W.
    const t = go(field(['AWB'], { W: 'brute' }, { A: KO }), [8, 5]);
    expect(attacks(t)).toEqual(['Maul>B']);
    expect(t.u('A').wounds).toBe(0);
  });
  it('several legal melee attacks: one of them by Random Determination', () => {
    const got = [1, 2].map((r) => { const t = field(['AW'], { W: 'twin' }); t.dice([2, r]); try { t.start('W'); } catch { /* the damage die is not scripted */ } const u = field(['AW'], { W: 'twin' }); return attacks(go(u, [2, r], ...(r === 1 ? [[8, 5]] : [[6, 5]]) as Roll[]))[0]; });
    expect(got.sort()).toEqual(['Knife>A', 'Maul>A']);
  });
  it('7749: Multi-Attack if it is listed, in the order written, each attack with its own roll', () => {
    // Maul 3, Knife 2, and Knife 4: 9 in all, by three separate attacks.
    const t = go(field(['AW'], { W: 'multi' }), [8, 3, 'Maul'], [6, 2, 'Knife'], [6, 4, 'Knife']);
    expect(attacks(t)).toEqual(['Maul>A', 'Knife>A', 'Knife>A']);
    expect(hp(t, 'A')).toEqual([11]);
  });
  it('a Monster with a bow that is Engaged uses the melee attack', () => {
    const t = go(field(['AW'], { W: 'archer' }), [6, 5, 'Knife']);
    expect(attacks(t)).toEqual(['Knife>A']);
    expect(route(t, 'W')).toEqual([]);
  });
  it('and without a legal melee attack the ranged one, on the spot', () => {
    const t = go(field(['AW'], { W: 'bowman' }), [10, 6, 'Bow']);
    expect(attacks(t)).toEqual(['Bow>A']);
    expect(route(t, 'W')).toEqual([]);
    expect(hp(t, 'A')).toEqual([14]);
  });
  it('1930: an adjacent Invisible enemy is Engaged and may be attacked, with Disadvantage', () => {
    // Two d8, and the higher is dropped: 3.
    const t = go(field(['AW...B'], { W: 'brute' }, { A: { cond: { invisible: true } } }), [8, 6], [8, 3]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(hp(t, 'A', 'B')).toEqual([17, 20]);
  });
  it('937: two walls that meet at the corner between them: not adjacent, not Engaged, and not seen', () => {
    // LOS is blocked at a corner shared by 2 Blocking Terrain squares (694). W is shut in, and stays.
    const t = go(field(['W#', '#A'], { W: 'brute' }));
    expect(prim(t)).toBeNull();
    expect(attacks(t)).toEqual([]);
    expect(xy(t, 'W')).toEqual([0, 0]);
  });
});

/* ------------------------------------------------- C 3: a visible target, in melee */

describe('9.5 C 3: a visible target (7673), and F: movement (7693 to 7701)', () => {
  it('7699: ends in the nearest legal position from which they can attack', () => {
    // A (3,1). Beside A, (2,0) costs 2", (2,1) 2.5", and everything else more.
    const t = go(field(['W...', '...A'], { W: 'brute' }), [8, 5]);
    expect(xy(t, 'W')).toEqual([2, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  it('with Reach they stop where the attack reaches, and attack from there', () => {
    // RC532 7787: "ends in the nearest legal position from which every melee attack they are about to make can reach the target": 2" from A (5,0).
    // "They then attack, even if they are not Engaged."
    const t = go(field(['W....A'], { W: 'pikeman' }), [8, 5, 'Pike']);
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(attacks(t)).toEqual(['Pike>A']);
    // 2 squares diagonally are within Reach (3659), so they stay.
    const d = go(field(['W', '', '..A'], { W: 'pikeman' }), [8, 5]);
    expect(xy(d, 'W')).toEqual([0, 0]);
    expect(attacks(d)).toEqual(['Pike>A']);
  });
  it('7707: nobody can be reached: as far as Speed allows by the shortest route, and no attack', () => {
    const t = go(field(['W.........A'], { W: 'brute' }));
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('7673: Engaged with another enemy as well at the end of the route: then step 2, the lowest HP', () => {
    // A (4,0) at 4" is the Primary Target. B (4,1) is at 4.5". (3,0) is adjacent to both, and B has 7 HP.
    const t = go(field(['W...A', '....B'], { W: 'brute' }, { B: { hp: 7 } }), [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(attacks(t)).toEqual(['Maul>B']);
    expect(hp(t, 'A', 'B')).toEqual([20, 2]);
  });
  it('7673: they become Engaged on the way with an enemy who stands beside the route, and attack them there', () => {
    // A (5,1) at 5" behind a bank of Impassable Terrain. The way round it, 8.5", is shorter than the Jump over it (1.5 + 8 = 9.5"). It passes B (3,5),
    // who is 5.5" from W. "If they become Engaged during that movement, they attack as described in step 2": in (2,4), after 4".
    const t = go(field(['..iii', 'W.iiiA', '..iii', '..iii', '', '...B'], { W: 'swift' }), [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([2, 4]);
    expect(attacks(t)).toEqual(['Maul>B']);
  });
  it('1909: a Hidden enemy beside the end of the route becomes Engaged and loses Hidden, and is then the lowest HP', () => {
    // B hides in Cover Terrain at (4,1) with 7 HP. W ends its movement in (3,0), adjacent to A and B.
    const t = hide(field(['W...A', '....B'], { W: 'brute' }, { B: { hp: 7 } }), 'B');
    go(t, [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(has(t, 'B', 'hidden')).toBe(false);
    expect(attacks(t)).toEqual(['Maul>B']);
  });
  it('1960: a Prone Monster gets up for nothing first, and has their whole movement', () => {
    // 4" of Speed reach (4,0) beside A (5,0). Nothing is subtracted, and no die has Disadvantage.
    const t = go(field(['W....A'], { W: { m: 'brute', cond: { prone: true } } }), [8, 5]);
    expect(has(t, 'W', 'prone')).toBe(false);
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  it('7786: Prone is removed before Special Abilities at the start of the activation, and these come before the AI Steps', () => {
    const t = field(['W....A'], { W: { m: 'brute', cond: { prone: true }, rules: [rule('sulk', { on: [{ at: 'actStart', if: 'self.prone', do: burn(5, 'self') }, { at: 'actStart', if: '!self.prone', do: burn(1, 'self.primary') }] })] } });
    go(t, [8, 5]);
    expect(hp(t, 'W', 'A')).toEqual([40, 14]);
  });
  it('1319: allies are passed through, and nobody ends upon them', () => {
    // M (3,0) stands in the nearest place beside A (4,0). The next nearest is (3,1), for 3.5".
    const t = go(field(['W..MA'], { W: 'brute', M: 'brute' }), [8, 5]);
    expect(xy(t, 'W')).toEqual([3, 1]);
    // In a corridor there is no other place: W cannot attack, and cannot end in M's space or in A's.
    const c = go(field(['WMA', '####'], { W: 'brute', M: 'brute' }));
    expect(xy(c, 'W')).toEqual([0, 0]);
    expect(attacks(c)).toEqual([]);
  });
  it('951: an enemy 2" higher on a surface that nobody can climb is not Engaged, and cannot be reached', () => {
    // A stands on a block 2" high without handholds (1399), so no route leads to them: No Visible Target, and the Guard Point is here (7709).
    const t = put(field(['W..', '...', '.....A'], { W: 'brute' }), 'A', 1, 0);
    patch(t, { elev: 2 }, [1, 0]); put(t, 'A', 1, 0);
    go(t);
    expect(attacks(t)).toEqual([]);
    expect(xy(t, 'W')).toEqual([0, 0]);
  });
  it('1922, 1980: conditions count: Slowed halves the way, and Immobilized allows an attack but no step', () => {
    const s = go(field(['W.....A'], { W: { m: 'brute', cond: { slowed: true } } }));
    expect(xy(s, 'W')).toEqual([2, 0]);
    const i = go(field(['W..A'], { W: { m: 'brute', cond: { immobilized: true } } }));
    expect(xy(i, 'W')).toEqual([0, 0]);
    expect(attacks(i)).toEqual([]);
    expect(has(i, 'W', 'immobilized')).toBe(false);
    const a = go(field(['WA'], { W: { m: 'brute', cond: { immobilized: true } } }), [8, 5]);
    expect(attacks(a)).toEqual(['Maul>A']);
  });
  it('1986: a Stunned Monster does nothing, and the condition ends with the activation', () => {
    const t = go(field(['WA'], { W: { m: 'brute', cond: { stunned: true } } }));
    expect(attacks(t)).toEqual([]);
    expect(has(t, 'W', 'stunned')).toBe(false);
  });
});

describe('7673: a Knocked Out Primary Target', () => {
  it('is legal: adjacent, not Engaged, and attacked although somebody else is up', () => {
    // A lies beside W (1"), B stands 5" away. Melee against a Prone target has Advantage (1958): of 3 and 5 the 5 counts. A marks a Wound (1791),
    // and makes no Injuries Roll for it.
    const t = go(field(['AW....B'], { W: 'brute' }, { A: KO }), [8, 3], [8, 5]);
    expect(prim(t)).toBe('A');
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(route(t, 'W')).toEqual([]);
    expect(t.u('A').wounds).toBe(1);
  });
  it('they stop once the target is within the melee distance, and attack without being Engaged', () => {
    const t = go(field(['W....A...B'], { W: 'brute' }, { A: KO }), [8, 3], [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(t.u('A').wounds).toBe(1);
  });
  it('but whoever becomes Engaged on that way is attacked instead, by step 2', () => {
    // At (3,0) W is within reach of A, who lies there, and Engaged with B (4,1).
    const t = go(field(['W...A', '....B'], { W: 'brute' }, { A: KO }), [8, 5]);
    expect(prim(t)).toBe('A');
    expect(attacks(t)).toEqual(['Maul>B']);
    expect(t.u('A').wounds).toBe(0);
  });
  it('a ranged Monster shoots them from where it can, with Disadvantage beyond 2" (1958)', () => {
    const t = go(field(['W.....A'], { W: 'archer' }, { A: KO }), [10, 7], [10, 2]);
    expect(attacks(t)).toEqual(['Bow>A']);
    expect(route(t, 'W')).toEqual([]);
    expect(t.u('A').wounds).toBe(1);
  });
});

/* ------------------------------------------------------------------ ranged */

describe('9.5 C 3: ranged Monsters (7673, 7707, 7711)', () => {
  it('in range and in LOS, they fire from where they stand, whatever else would be better', () => {
    const t = go(field(['W.....A'], { W: 'archer' }), [10, 4, 'Bow']);
    expect(route(t, 'W')).toEqual([]);
    expect(attacks(t)).toEqual(['Bow>A']);
    expect(hp(t, 'A')).toEqual([16]);
  });
  it('out of range, they go to the nearest legal firing position, and no farther', () => {
    // A (10,0), Range 8": (2,0).
    const t = go(field(['W.........A'], { W: 'archer' }), [10, 4]);
    expect(xy(t, 'W')).toEqual([2, 0]);
    expect(attacks(t)).toEqual(['Bow>A']);
  });
  it('a square that is in range but has no LOS is no firing position', () => {
    // A (6,3), Range 4". The nearest square in range is (3,1), for 3.5", but its line to A crosses the wall in (4,1). The next are (4,0), whose line
    // crosses it too, (2,3), which is Impassable, and (3,2), all for 4". W sees A from the start: that line passes above and beside the wall's square.
    const t = go(field(['W', '....#', '', '..i...A'], { W: 'runner' }), [4, 2, 'Dart']);
    expect(xy(t, 'W')).toEqual([3, 2]);
    expect(attacks(t)).toEqual(['Dart>A']);
  });
  it('7707: no firing position this activation: as far as Speed allows toward the nearest, and no attack', () => {
    // Range 4", so the nearest is (6,0), 6" away. A Knife in the belt changes nothing.
    const t = go(field(['W.........A'], { W: 'darter' }));
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('they cannot fire without becoming Engaged: then they close in and attack as in step 2', () => {
    // A corridor. Range 2" from A (5,0): (3,0), where an ally stands, and (4,0), which is adjacent to A. So W goes to (4,0) and uses the Knife.
    const t = go(field(['W..M.A', '########'], { W: 'stub', M: 'brute' }), [6, 5, 'Knife']);
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual(['Knife>A']);
    // Without a melee attack step 2 lets them use the ranged one.
    const u = go(field(['W..M.A', '########'], { W: 'stubonly', M: 'brute' }), [4, 2, 'Spike']);
    expect(xy(u, 'W')).toEqual([4, 0]);
    expect(attacks(u)).toEqual(['Spike>A']);
  });
  it('several legal ranged attacks: one of them by Random Determination', () => {
    const got = ([[1, 10], [2, 6]] as const).map(([r, d]) => attacks(go(field(['W.....A'], { W: 'slinger' }), [2, r], [d, 4]))[0]);
    expect(got).toEqual(['Bow>A', 'Stone>A']);
  });
  it('1707: they do not mind a Reflex Attack: B, with Reach, strikes after the shot, with Disadvantage', () => {
    // B (2,0) holds a halberd: melee distance 2. W is not Engaged with B, so it may fire from here. Bow 4, then the lower of 7 and 2, and STR 4: 6.
    const t = field(['W.B'], { W: 'bowman' }, { B: { plain: [4, 1, 0, 0], ap: 1, rec: { items: [{ e: 'wpn.halberd', q: 1 }] } } });
    t.say('react.reflex');
    go(t, [10, 4, 'Bow'], [10, 7, 'Halberd'], [10, 2, 'Halberd']);
    expect(route(t, 'W')).toEqual([]);
    expect(hp(t, 'B', 'W')).toEqual([16, 34]);
  });
});

/* ------------------------------------------------ Blocked Route and no route */

describe('9.5 F: Blocked Route (7705 to 7709)', () => {
  const isle = ['..iii', 'W.iAi', '..iii'];
  it('the Primary Target cannot be reached, but another visible enemy can: the nearest such enemy', () => {
    // A stands on an islet: every square beside them is Impassable. C (5,6), 7.5" away, stands on another. B (0,9), 8" away, can be attacked from (0,8), for 7".
    const t = go(field([...isle, '', '', '....iii', '....iCi', '....iii', '', 'B'], { W: 'hound' }), [8, 5]);
    expect(prim(t)).toBe('B');
    expect(note(t).blocked).toBe(t.id('A'));
    expect(xy(t, 'W')).toEqual([0, 8]);
    expect(attacks(t)).toEqual(['Maul>B']);
  });
  it('7705: only "this activation" counts: a nearer enemy who is too far by the only way is given up too', () => {
    // A (3,1) is 3" away, behind a bank that leaves only a long way round or a Jump of 5 squares (10"). Speed 8 does neither. B (0,8) is 7" away.
    const t = go(field([...Array<string>(7).fill('.iiii.').map((r, y) => (y === 1 ? 'Wiiii A'.replace(' ', '') : r)), '.iiii', 'B'], { W: 'hound' }), [8, 5]);
    expect(prim(t)).toBe('B');
    expect(xy(t, 'W')).toEqual([0, 7]);
  });
  it('7709: nobody can be reached at all: the No Visible Target instruction, toward the Guard Point', () => {
    const t = guard(field(isle, { W: 'brute' }), 1, 0, 9);
    go(t);
    expect(xy(t, 'W')).toEqual([0, 5]);
    expect(attacks(t)).toEqual([]);
    expect(notes(t).at(-1)!.by).toBe('guard');
  });
  it('1884: a Frightened Monster does not go nearer to what it fears, so the route to them is blocked', () => {
    // A (0,0), 4" away, is the source. B (9,0) is 5" away: every step there leads away from A.
    const t = field(['A...W....B'], { W: 'brute' });
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'frightened', { by: t.id('A'), of: t.id('A') }); });
    go(t, [8, 5]);
    expect(prim(t)).toBe('B');
    expect(xy(t, 'W')).toEqual([8, 0]);
    expect(attacks(t)).toEqual(['Maul>B']);
  });
});

/* ------------------------------------------------- hazards, modes, footprints */

describe('9.5 F: routes (7697 to 7703)', () => {
  it('7697: the shortest route comes first, even through fire', () => {
    // To (3,0) beside A (4,0) the straight way costs 3" and crosses the fire in (2,0). Any way round it costs 4" with Speed 4.
    const t = go(field(['W.x.A'], { W: 'brute' }, {}, FIRE), [6, 4], [8, 5]);
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(hp(t, 'W', 'A')).toEqual([36, 15]);
  });
  it('7698: among equally short routes, the one without the hazard', () => {
    // A (4,2). The nearest place beside them is (3,1), for 1 diagonal and 2 straight squares: 3.5". The diagonal can come first, second, or last.
    const a = go(field(['Wx', '', '....A'], { W: 'brute' }, {}, FIRE), [8, 5]);
    expect(route(a, 'W')).toEqual([[1, 1], [2, 1], [3, 1]]);
    const b = go(field(['W', '.xx', '....A'], { W: 'brute' }, {}, FIRE), [8, 5]);
    expect(route(b, 'W')).toEqual([[1, 0], [2, 0], [3, 1]]);
    expect(hp(a, 'W')).toEqual([40]);
    expect(hp(b, 'W')).toEqual([40]);
  });
  it('7703, 529: a target that only a Climb reaches: the Terrain Check succeeds without a roll', () => {
    // A (5,1) stands on a block 2" high with handholds, x 4 to 6 and y 0 to 2. Beside A, at the same height, is only the block itself.
    // From (3,1), 3" away, up to (4,1): 2" of height for 4" (1393), within Speed 10.
    const make = (kind: string): Table => { const t = field(['', 'W.......A'], { W: kind }); patch(t, { elev: 2, addTags: TAG.climbable }, [4, 0], [5, 0], [6, 0], [4, 1], [5, 1], [6, 1], [4, 2], [5, 2], [6, 2]); return put(t, 'A', 5, 1); };
    const t = go(make('swift'), [8, 5]);
    expect(xy(t, 'W')).toEqual([4, 1]);
    expect(attacks(t)).toEqual(['Maul>A']);
    // With Speed 6 the 3" that are left at the foot of the block do not pay for 2" of height, but the next activation can: it stops there.
    const s = go(make('strider'));
    expect(xy(s, 'W')).toEqual([3, 1]);
    expect(attacks(s)).toEqual([]);
  });
  it('7703, 529: a target that only a Jump reaches', () => {
    // A pit crosses the whole board in column 2. From (1,0) to (3,0) are 2 squares of Jump: 4" (1411), and 1" before it. A is at (4,0).
    const t = go(field(below('W.o.A', '..o'), { W: 'hound' }), [8, 5]);
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
    // With Speed 4 the Jump cannot be paid after the first step, and the edge is as far as it gets.
    const s = go(field(below('W.o.A', '..o'), { W: 'brute' }));
    expect(xy(s, 'W')).toEqual([1, 0]);
    expect(attacks(s)).toEqual([]);
  });
  it('7701: with two movement modes, the one that brings them closest', () => {
    // A is 8" away. On foot (4") W ends 4" short. In flight (8") it reaches (7,0).
    const wings = (): string => rule('wings', { mods: [{ q: 'fly', v: 8 }] });
    const t = go(field(['W.......A'], { W: { m: 'brute', rules: [wings()] } }), [8, 5]);
    expect(xy(t, 'W')).toEqual([7, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  it('7701: both reach the same place: then the shortest route', () => {
    // Over the Impassable column 2 in flight: 3" to (3,1). On foot 1", and a Jump of 2 squares for 4": 5".
    const t = go(field(['..i', 'W.i.A', '..i', '..i'], { W: { m: 'hound', rules: [rule('wings', { mods: [{ q: 'fly', v: 8 }] })] } }), [8, 5]);
    expect(route(t, 'W')).toEqual([[1, 1], [2, 1], [3, 1]]);
    expect(xy(t, 'W')).toEqual([3, 1]);
  });
  it('2.6: a Large Monster measures from its nearest square, and ends with its whole footprint beside the target', () => {
    // W covers (0,0) to (1,1). A (6,0) is 5" from (1,0). It ends on (4,0) to (5,1), for 4".
    const t = go(field(['W.....A'], { W: 'ox' }), [8, 5]);
    expect(note(t).cands.map((c) => c.d)).toEqual([5]);
    expect(xy(t, 'W')).toEqual([4, 0]);
  });
  it('1331: a Large Monster does not fit through a gap 1 square wide, and a Medium one does', () => {
    // The wall in column 3 has one gap, at (3,0). A (6,0) is seen through it. For the ox there is no legal route: Guard Point, where it stands (7709).
    const rows = below('W.....A', '...#');
    const o = go(field(rows, { W: 'ox' }));
    expect(xy(o, 'W')).toEqual([0, 0]);
    expect(attacks(o)).toEqual([]);
    const m = go(field(rows, { W: 'hound' }), [8, 5]);
    expect(xy(m, 'W')).toEqual([5, 0]);
    // Two rows of gap are enough for it.
    const two = field(['W.....A', '', ...Array<string>(10).fill('...#')], { W: 'ox' });
    go(two, [8, 5]);
    expect(xy(two, 'W')).toEqual([4, 0]);
  });
});

/* --------------------------------------------- 4 and 5: Search and Guard Point */

describe('9.5 C 4: Search (7674)', () => {
  it('only Hidden enemies: the nearest makes a DEX Check, a failure ends Hidden, and the activation is over', () => {
    // W (0,0). A (5,0) is 5" away, and B (6,3) 7.5". Both stand in Cover Terrain. d20 = 11 against 12.
    const make = (): Table => hide(field(['W....A', '', '', '......B'], { W: 'hound' }), 'A', 'B');
    const t = go(make(), [20, 11]);
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([false, true]);
    expect(xy(t, 'W')).toEqual([0, 0]);
    expect(attacks(t)).toEqual([]);
    expect(note(t).by).toBe('search');
    const p = go(make(), [20, 12]);
    expect(has(p, 'A', 'hidden')).toBe(true);
    expect(xy(p, 'W')).toEqual([0, 0]);
  });
  it('at the same distance, the tie-breakers: the lowest HP', () => {
    // A (0,5) and B (5,0), both 5" away. B has 19 HP, and DEX +2 makes 9 an 11.
    const t = go(hide(field(['W....B', '', '', '', '', 'A'], { W: 'hound' }, { B: { plain: [0, 2, 0, 0], hp: 19 } }), 'A', 'B'), [20, 9]);
    expect([has(t, 'A', 'hidden'), has(t, 'B', 'hidden')]).toEqual([true, false]);
  });
  it('not beyond 12", and not without LOS: then the Guard Point', () => {
    const far = guard(hide(field(['W............A'], { W: 'brute' }), 'A'), 1, 0, 3);
    go(far);
    expect(xy(far, 'W')).toEqual([0, 3]);
    const wall = guard(hide(field(below('W.#..A', '..#'), { W: 'brute' }), 'A'), 1, 0, 3);
    go(wall);
    expect(xy(wall, 'W')).toEqual([0, 3]);
  });
  it('a visible enemy comes before any Search, however near the Hidden one is', () => {
    // A hides 4" away in (0,4). B stands 8" away. W goes 4" toward B, and nobody makes a Check.
    const t = go(hide(field(['W.......B', '', '', '', 'A'], { W: 'brute' }), 'A'));
    expect(prim(t)).toBe('B');
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(has(t, 'A', 'hidden')).toBe(true);
  });
  it('7665: an Invisible enemy is neither a Primary Target nor somebody to search for', () => {
    const t = guard(field(['W...A'], { W: 'brute' }, { A: { cond: { invisible: true } } }), 1, 0, 3);
    go(t);
    expect(prim(t)).toBeNull();
    expect(xy(t, 'W')).toEqual([0, 3]);
    // B, 8" away, is the target although A, whom nobody sees, is only 4" away.
    const b = go(field(['W.......B', '', '', '', 'A'], { W: 'brute' }, { A: { cond: { invisible: true } } }));
    expect(prim(b)).toBe('B');
    expect(xy(b, 'W')).toEqual([4, 0]);
  });
  it('1930: but whom they bump into on the way to somebody else they are Engaged with, and attack with Disadvantage', () => {
    // The straight way to B passes A (4,0). In (3,0) W is adjacent to A, and Engagement asks for no sight (1475). The lower of 6 and 3.
    const t = go(field(['W...A...B', '#########'], { W: 'brute' }, { A: { cond: { invisible: true } } }), [8, 6], [8, 3]);
    expect(prim(t)).toBe('B');
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(hp(t, 'A')).toEqual([17]);
  });
});

describe('9.5 C 5: No Visible Target (7675)', () => {
  it('moves toward the Guard Point, up to it, and then stays', () => {
    // The Guard Point is (9,0). Speed 4: 4, 8, 9, 9.
    const t = guard(field(['W......................A'], { W: 'brute' }), 1, 9, 0);
    const seen = [1, 2, 3].map(() => xy(go(t), 'W')[0]);
    // At (4,0) A (23,0) is 19" away, and at (8,0) 15". At (9,0) it is 14".
    expect(seen).toEqual([4, 8, 9]);
    go(t);
    expect(xy(t, 'W')).toEqual([9, 0]);
  });
});

/* ----------------------------------------------------------------- senses */

describe('9.5 B and 9.6: special senses (7665, 7726, 7770)', () => {
  const blind = (): string => rule('blindsight', { mods: [{ q: 'blindsight', v: 9 }] });
  const feel = (): string => rule('tremorsense', { mods: [{ q: 'perception', type: 'sense', v: 9, if: 'grounded(self, tgt)' }] });
  it('7726: Blindsight 9": a Hidden and an Invisible enemy within it are visible, and beyond it they are not', () => {
    // A hides 6" away, and B stands 8" away.
    const t = hide(field(['W', '', '', 'A.......B'.replace('A', '.'), '', '', 'A'], { W: { m: 'hound', rules: [blind()] } }), 'A');
    go(t, [8, 5]);
    expect(prim(t)).toBe('A');
    // Invisible, 9" away: visible for it. The attack has no Disadvantage, because it ignores the condition (1930).
    const i = go(field(['W........A'], { W: { m: 'hound', rules: [blind()] } }, { A: { cond: { invisible: true } } }), [8, 5]);
    expect(prim(i)).toBe('A');
    expect(attacks(i)).toEqual(['Maul>A']);
    // 10" away: not.
    const f = go(field(['W.........A'], { W: { m: 'hound', rules: [blind()] } }, { A: { cond: { invisible: true } } }));
    expect(prim(f)).toBeNull();
  });
  it('7726: beyond the 9", ordinary sight still reaches 12"', () => {
    const t = go(field(['W...........A'], { W: { m: 'hound', rules: [blind()] } }));
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([8, 0]);
  });
  it('7770: Tremorsense sees through a wall, and the way goes round it', () => {
    // A (4,1) behind a wall in column 2, rows 0 to 2. Round it: (1,2), (2,3), and (3,2), three diagonal steps for 4.5". (3,2) is beside A.
    const rows = ['..#', 'W.#.A', '..#'];
    const t = go(field(rows, { W: { m: 'hound', rules: [feel()] } }), [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([3, 2]);
    expect(attacks(t)).toEqual(['Maul>A']);
    // Without the sense the wall hides A, and W stays at its Guard Point.
    const n = go(field(rows, { W: 'hound' }));
    expect(prim(n)).toBeNull();
    expect(xy(n, 'W')).toEqual([0, 1]);
  });
});

/* ------------------------------------------------------------- allegiance */

describe('9.3 and 9.5 A: allies and those hostile to all (7612, 7651)', () => {
  it('another neutral Group, Resting, is an ally: passed through, not woken, and not attacked', () => {
    const t = go(field(['WM...A'], { W: 'brute', M: { m: 'brute', group: 2, asleep: true } }), [8, 5]);
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(t.u('M').hp).toBe(40);
    expect(t.s.groups[1].awake).toBe(false);
  });
  it('hostile to all: the nearest combatant of any other Group is the Primary Target, and their own Group is not', () => {
    // N (0,1), of W's own Group, is adjacent. M (3,0), of another, is 3" away, and A (6,0) 6".
    const t = field(['W..M..A', 'N'], { W: 'brute', N: 'brute', M: { m: 'brute', group: 2 } });
    t.set((s) => { s.groups[0].hostileToAll = true; });
    go(t, [8, 5]);
    expect(prim(t)).toBe('M');
    expect(attacks(t)).toEqual(['Maul>M']);
    expect(hp(t, 'M', 'N', 'A')).toEqual([35, 40, 20]);
  });
});

/* ---------------------------------------------------------- D. the AI Steps */

describe('9.5 D: AI Steps (7681)', () => {
  it('in ascending order, the first valid one resolves, ends the activation, and the others are not evaluated', () => {
    mon('two-steps', 4, ['gold.maul'], ai(['far-cry', { target: near(3), do: burn(2) }], ['cry', { target: near(12), do: burn(3) }], ['late-cry', { target: near(12), do: burn(9) }]));
    // A is 6" away: beyond the 3" of the first, and within the 12" of the second. No movement and no attack follow.
    const t = go(field(['W.....A'], { W: 'two-steps' }));
    expect(hp(t, 'A')).toEqual([17]);
    expect(xy(t, 'W')).toEqual([0, 0]);
    expect(attacks(t)).toEqual([]);
    // 2" away the first is valid.
    expect(hp(go(field(['W.A'], { W: 'two-steps' })), 'A')).toEqual([18]);
  });
  it('"on d6 5+": a 4 passes on to the next step, and a 5 is enough', () => {
    mon('gated', 4, ['gold.maul'], ai(['gate', { target: near(12), do: burn(7) }, { gate: 5 }], ['plain', { target: near(12), do: burn(2) }]));
    expect(hp(go(field(['W.....A'], { W: 'gated' }), [6, 4]), 'A')).toEqual([18]);
    expect(hp(go(field(['W.....A'], { W: 'gated' }), [6, 5]), 'A')).toEqual([13]);
  });
  it('none is valid: the script goes on with step 2', () => {
    mon('short-cry', 4, ['gold.maul'], ai(['short', { target: near(3), do: burn(2) }]));
    const t = go(field(['W....A'], { W: 'short-cry' }), [8, 5]);
    expect(attacks(t)).toEqual(['Maul>A']);
    expect(hp(t, 'A')).toEqual([15]);
  });
  it('a step that continues goes on to step 2 of the script, and no other AI Step follows', () => {
    mon('howler', 4, ['gold.maul'], ai(['howl', { target: near(12), do: burn(2) }, { ends: false }], ['second', { target: near(12), do: burn(9) }]));
    const t = go(field(['W....A'], { W: 'howler' }), [8, 5]);
    expect(xy(t, 'W')).toEqual([4, 0]);
    expect(hp(t, 'A')).toEqual([13]);
  });
  it('7790: movement of a step replaces the normal movement, also when the activation continues', () => {
    mon('creeper', 4, ['gold.maul'], ai(['creep', { target: near(12), do: [{ op: 'approach', to: 'tgt', d: 2 }] }, { ends: false }]));
    const t = go(field(['W.....A'], { W: 'creeper' }));
    expect(xy(t, 'W')).toEqual([2, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('7671: the Primary Target is chosen again if a step has removed them', () => {
    // The step deals 6 to A, a Torchbearer with 5 HP, who is removed at 0 HP (1787). W then goes to B, 5" away.
    mon('killer', 4, ['gold.maul'], ai(['blast', { target: near(3), do: burn(6) }, { ends: false }]));
    const t = field(['...W....B', '..', '...A'], { W: 'killer' }, { A: { plain: undefined, hire: 'hire.torchbearer', hp: 5 } });
    go(t, [8, 5]);
    expect(t.u('A').at).not.toBe('in');
    expect(attacks(t)).toEqual(['Maul>B']);
    expect(xy(t, 'W')).toEqual([7, 0]);
  });
});

describe('9.5: Recharge (7644), and AP that a Monster does not have (7582)', () => {
  it('available at first, spent by use, and back on X-Y at the start of an activation', () => {
    mon('geyser', 4, ['gold.maul'], ai(['jet', { target: near(12), do: burn(3) }, { recharge: [5, 6] }]));
    const t = field(['WA'], { W: 'geyser' });
    // Round 1: no roll, and the jet. Round 2: a 4 leaves it spent, so the Maul. Round 3: a 5 brings it back.
    go(t); expect(hp(t, 'A')).toEqual([17]);
    t.round(); go(t, [6, 4, 'Recharge'], [8, 5]); expect(hp(t, 'A')).toEqual([12]);
    t.round(); go(t, [6, 5, 'Recharge']); expect(hp(t, 'A')).toEqual([9]);
  });
  it('never twice in one round, whatever the die says', () => {
    const t = field(['WA'], { W: 'geyser' });
    go(t); t.free().start('W');
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  for (const [what, f] of [['lost', loseAp], ['gained', gainAp]] as const) it(`7582: AP that would be ${what}: no AI Step in the next activation, and Disadvantage on the first attack damage roll alone`, () => {
    mon('shaken', 4, ['gold.maul', 'gold.knife'], { multi: { id: 'gold.multi.multi-attack', text: '', seq: [{ nat: 'gold.maul', n: 1 }, { nat: 'gold.knife', n: 2 }] }, ...ai(['spit', { target: near(12), do: burn(1) }]) });
    const t = field(['WA'], { W: 'shaken' });
    t.run((g) => { f(g, g.s.units[t.id('W')], 1, 'a test'); });
    // Maul with Disadvantage: the lower of 7 and 3. Then each Knife with one die: 2 and 4. In all 9.
    go(t, [8, 7], [8, 3], [6, 2], [6, 4]);
    expect(hp(t, 'A')).toEqual([11]);
    // It is over after that activation.
    go(t);
    expect(hp(t, 'A')).toEqual([10]);
  });
});

describe('7582: the first attack damage roll', () => {
  it('is not one of a Special Ability: damage without a listed attack is not an attack (7572)', () => {
    // At the start of the activation 1 damage to A. Then the Maul with Disadvantage: the lower of 7 and 3.
    const t = field(['WA'], { W: { m: 'brute', rules: [rule('sting', { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'enemies(self, 2)', roll: '1d4', type: 'psychic' }] }] })] } });
    t.run((g) => { loseAp(g, g.s.units[t.id('W')], 1, 'a test'); });
    go(t, [4, 1], [8, 7, 'Maul'], [8, 3, 'Maul']);
    expect(hp(t, 'A')).toEqual([16]);
  });
});

/* -------------------------------------------------------------- areas (7691) */

describe('9.5 E: where a Monster lays an area (7691)', () => {
  // A burst of 1" covers the squares whose centres are within 1" of the centre of its origin: a plus of 5 squares (735). Range 8", 4 damage.
  const bomber = (): Record<string, string> => { mon('bomber', 4, ['gold.maul'], ai(['bomb', { target: [{ t: 'area', shape: { burst: 1 }, range: 8, hits: 'enemy' }], do: burn(4, 'area') }])); return { W: 'bomber' }; };
  it('over the greatest number of enemies, even without the Primary Target', () => {
    // C (3,4) at 4" is the nearest. Only (7,2), 7" away, is within 1" of both A (6,2) and B (8,2).
    const t = go(field(['', '', 'W.....A.B', '', '...C'], bomber()));
    expect(prim(t)).toBe('C');
    expect(hp(t, 'A', 'B', 'C')).toEqual([16, 16, 20]);
  });
  it('then over the fewest allies, Resting ones too', () => {
    // A (5,2) and B (7,2) with M (6,2), an ally of another Group that is Resting, between them, and C (5,6) and E (7,6) with nobody. Both centres are 7" away.
    // A, with 19 HP, is the Primary Target, but that only counts after the allies.
    const t = go(field(['', '', '.....AMB', '', 'W', '', '.....C.E'], { ...bomber(), M: { m: 'brute', group: 2, asleep: true } }, { A: { hp: 19 } }));
    expect(prim(t)).toBe('A');
    expect(hp(t, 'A', 'B', 'C', 'E')).toEqual([19, 20, 16, 16]);
  });
  it('then over the Primary Target', () => {
    const t = go(field(['', '', '.....A.B', '', 'W', '', '.....C.E'], bomber(), { A: { hp: 19 } }));
    expect(hp(t, 'A', 'B', 'C', 'E')).toEqual([15, 16, 20, 20]);
  });
  it('then by Random Determination', () => {
    // F (3,4), 3" away, is the Primary Target, and is in neither pair.
    const got = [1, 2].map((r) => hp(go(field(['', '', '.....A.B', '', 'W..F', '', '.....C.E'], bomber()), [2, r]), 'A', 'C', 'F'));
    expect(got).toEqual(expect.arrayContaining([[16, 20, 20], [20, 16, 20]]));
  });
  it('and its origin must be in LOS', () => {
    // A (6,2) and B (8,2) behind a wall in column 4, rows 0 to 3, that hides (7,2) from W (0,2). C (2,6) is alone, and in the open.
    const t = field(['....#', '....#', 'W...#.A.B', '....#', '', '', '..C'], bomber());
    t.start('W');
    expect(hp(t, 'A', 'B', 'C')).toEqual([20, 20, 16]);
  });
});

/* ------------------------------------------------------------------ Bosses */

describe('Bosses: Relentless Assault (10165 to 10175)', () => {
  /** A Boss whose AI Step deals 2 and continues, with 1 damage to all enemies at the start of its activation. Speed 0: only the counts matter. */
  const boss = (): Record<string, string> => { mon('tyrant', 0, ['gold.maul'], { boss: true, lvl: 10, rules: [rule('dread', { on: [{ at: 'actStart', do: burn(1, 'enemies(self, 12)') }] })], ...ai(['decree', { do: burn(2, 'enemies(self, 12)') }, { ends: false }]) }); return { W: 'tyrant' }; };
  it('10169, 10175: one activation after each hostile Hero, with start abilities and AI Steps only in the first of the round', () => {
    const t = field(['W......A', '', '.......B'], boss()).dice();
    t.start('A').end();
    // 1 at the start, and 2 from the step.
    expect(hp(t, 'A', 'B')).toEqual([17, 17]);
    expect(t.evs('act.start').filter((e) => e.u === t.id('W'))).toHaveLength(1);
    t.start('B').end();
    // The second activation has neither.
    expect(hp(t, 'A', 'B')).toEqual([17, 17]);
    expect(t.evs('act.start').filter((e) => e.u === t.id('W'))).toHaveLength(2);
  });
  it('10173: a Hireling does not trigger it', () => {
    const t = field(['W......A', '', '.......B'], boss(), { B: { plain: undefined, hire: 'hire.torchbearer', hp: 20 } }).dice();
    t.start('B').end();
    expect(t.evs('act.start').filter((e) => e.u === t.id('W'))).toHaveLength(0);
  });
  it('10171: a Hero whose Reaction leaves them with 0 AP before they have activated triggers it too, once the current activation is over', () => {
    // A has activated. The Boss, who has nothing but a Maul, attacks B, who has 1 AP and Dodges: d20 = 12 avoids all damage. B is now at 0 AP, so the
    // Boss acts once more, and B cannot Dodge again.
    mon('warlord', 0, ['gold.maul'], { boss: true, lvl: 10 });
    const t = field(['BW......A'], { W: 'warlord' }, { B: { ap: 1 } });
    t.say('react.dodge').dice([8, 5], [20, 12], [8, 3]);
    t.start('A').end();
    expect(t.evs('act.start').filter((e) => e.u === t.id('W'))).toHaveLength(2);
    expect(hp(t, 'B')).toEqual([17]);
  });
  it('7582 with 10165: a Stunned Boss acts, without its AI Steps, and with Disadvantage on the first attack damage roll', () => {
    const t = field(['AW'], boss());
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'stunned', { by: t.id('A') }); });
    expect(has(t, 'W', 'stunned')).toBe(false);
    // The start ability still deals 1. The lower of 7 and 3.
    t.dice([8, 7], [8, 3]).start('A').end();
    expect(hp(t, 'A')).toEqual([16]);
  });
});

/* ------------------------------------------------------- 3.4 the Monster Phase */

describe('3.4: the Monster Phase (1100 to 1128)', () => {
  const phase = (t: Table): string[] => { t.run((g) => { g.push('phase.monster', {}); }); return t.last.filter((e) => e.t === 'act.start').map((e) => t.u(e.u!).name); };
  /** M, N, and O of Groups 1, 2, and 3, in the west, and A in the far corner, whom nobody sees. */
  const three = (m: string, n: string, o: string, asleep: string): Table => field(['M', '', 'N', '', 'O', '', '', '', '', '', '', '.......................A'], Object.fromEntries((['M', 'N', 'O'] as const).map((k, i) => [k, { m: [m, n, o][i], group: i + 1, asleep: asleep.includes(k) }])) as Record<string, Who>);
  const quake = (): string => { mon('quaker', 4, ['gold.maul'], ai(['quake', { do: burn(1, 'any(self, 12)') }])); return 'quaker'; };
  it('1114: Awake Groups in ascending order. A Resting Group does not act', () => {
    expect(phase(three('brute', 'brute', 'brute', ''))).toEqual(['M', 'N', 'O']);
    expect(phase(three('brute', 'brute', 'brute', 'N'))).toEqual(['M', 'O']);
  });
  it('1118: a Group that wakes after its place has passed acts next, before the later Groups', () => {
    // Group 1 rests until the quake of Group 2 damages it (7625). Then: 2, 1, 3.
    expect(phase(three('brute', quake(), 'brute', 'M'))).toEqual(['N', 'M', 'O']);
  });
  it('1118: a Group that wakes before its place acts in its place', () => {
    expect(phase(three(quake(), 'brute', 'brute', 'O'))).toEqual(['M', 'N', 'O']);
  });
  it('1120: in a Group, Random Determination among those who are left: a d3, a d2, and no die for the last', () => {
    const t = field(['M', '', 'N', '', 'O', '', '', '', '', '', '', '.......................A'], { M: 'brute', N: 'brute', O: 'brute' });
    t.dice([3, 2], [2, 1]);
    const l = phase(t);
    expect(t.left).toBe(0);
    expect(l).toHaveLength(3);
    expect(new Set(l).size).toBe(3);
    expect(l[0]).toBe('N');
  });
});

/* ------------------------------------------------- Reflex Attacks on the way */

describe('R-01 (1301, 1707, 646): Reflex Attacks against a moving Monster', () => {
  // B (0,0) holds a halberd: melee distance 2 squares, and W (2,2) stands at its edge. A (4,3), 2.5" away, is nearer than B, 3" away. The nearest
  // place beside A is (3,2), for 1", 3 bands from B: W leaves B's melee distance with that step, and is struck while still in (2,2) (639).
  const make = (more: Partial<Who> = {}, w: Partial<Who> = {}): Table => field(['B', '', '..W', '....A'], { W: { m: 'brute', ...w } }, { B: { plain: [4, 1, 0, 0], ap: 1, rec: { items: [{ e: 'wpn.halberd', q: 1 }] }, ...more } });
  it('a Reflex Attack that kills them ends everything before they have moved', () => {
    // The lower of 9 and 2, and STR 4: 6 damage against 6 HP.
    const t = make({}, { hp: 6 }).say('react.reflex');
    go(t, [10, 9], [10, 2]);
    expect(t.u('W').hp).toBe(0);
    expect(t.u('W').at).not.toBe('in');
    expect(route(t, 'W')).toEqual([]);
    expect(attacks(t)).toEqual([]);
    expect(hp(t, 'A')).toEqual([20]);
  });
  it('one that does not kill or stop them: the movement goes on, and the attack follows', () => {
    const t = make().say('react.reflex');
    go(t, [10, 9], [10, 2], [8, 5]);
    expect(hp(t, 'W', 'A')).toEqual([34, 15]);
    expect(xy(t, 'W')).toEqual([3, 2]);
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  it('643: a Reaction that leaves them Immobilized ends the movement where they stand, without an attack', () => {
    const net = rule('net', { name: 'Net', reacts: [{ id: 'r', on: 'leave', cost: { ap: 1 }, protects: 'none', do: [{ op: 'cond', to: 'by', c: 'immobilized' }] }] } as RuleSpec);
    const t = make({ rules: [net] }).say('gold.net');
    go(t);
    expect(xy(t, 'W')).toEqual([2, 2]);
    expect(attacks(t)).toEqual([]);
  });
});

/* ------------------------------------------- what the first look had missed */

describe('9.5, second look', () => {
  it('7673, 7749: a Hero who falls in the middle of a Multi-Attack stays a legal target when nobody else is Engaged', () => {
    // A has 3 HP. The Maul takes them to 0 HP: Wound 1, and an Injuries Roll of 7, which leaves them Knocked Out. The Knives go on against the nearest enemy, who is Prone now
    // (Advantage, 1958). Each marks a Wound and rolls no Injury (1791), and the third Wound kills.
    const t = go(field(['AW....B'], { W: 'multi' }, { A: { hp: 3 } }), [8, 5, 'Maul'], [20, 7], [6, 3, 'Knife'], [6, 2, 'Knife'], [6, 3, 'Knife'], [6, 2, 'Knife']);
    expect(attacks(t)).toEqual(['Maul>A', 'Knife>A', 'Knife>A']);
    expect(t.u('A').wounds).toBe(3);
    expect(t.u('A').at).not.toBe('in');
    expect(hp(t, 'B')).toEqual([20]);
  });
  it('7672: and with somebody else Engaged, the rest goes to them', () => {
    // The same, but B is up and Engaged, and step 2 names Engaged enemies only. One die for each Knife: B is not Prone.
    const t = go(field(['AWB'], { W: 'multi' }, { A: { hp: 3 } }), [8, 5, 'Maul'], [20, 7], [6, 3, 'Knife'], [6, 2, 'Knife']);
    expect(attacks(t)).toEqual(['Maul>A', 'Knife>B', 'Knife>B']);
    expect(t.u('A').wounds).toBe(1);
    expect(hp(t, 'B')).toEqual([15]);
  });
  it('1325: a flight over a low wall costs no more than its squares', () => {
    // The wall in column 2 is Impassable, 1" high, and has handholds. "A flying Move ignores ground-based terrain and Impassable Terrain." W stays at
    // ground level and does not climb, so (3,0), beside A (4,0), costs exactly the 3" that W can fly. On foot nobody gets anywhere (Speed 0).
    mon('kite', 0, ['gold.maul'], { rules: [rule('kite', { mods: [{ q: 'fly', v: 3 }] })] });
    const t = go(field(below('W.w.A', '..w'), { W: 'kite' }), [8, 5]);
    expect(route(t, 'W')).toEqual([[1, 0], [2, 0], [3, 0]]);
    expect(xy(t, 'W')).toEqual([3, 0]);
    expect(attacks(t)).toEqual(['Maul>A']);
  });
  it('7689 with 7707: when only others can be approached, a tie among them is settled at random, not by their order', () => {
    // A (13,5), 3" away, stands on an islet, and no route leads to them. B (0,5) and C (10,15) are both 10" away, with 20 HP: too far for this activation.
    const rows = ['', '', '', '', '............iii', 'B.........W.iAi', '............iii', '', '', '', '', '', '', '', '', '..........C'];
    const got = [1, 2].map((r) => xy(go(field(rows, { W: 'brute' }), [2, r]), 'W'));
    expect(got).toEqual(expect.arrayContaining([[6, 5], [10, 9]]));
  });
  it('7707: a large ally in the way does not hold them up: the route goes around a space in which they cannot stop', () => {
    // M covers (1,0) to (2,1). Straight through M's space W (0,1) would need 3" to come out at (3,1), and it has 2". "The Monster moves as far as their
    // Speed allows ... routing around ... any other space they cannot legally enter or occupy": below M, first to (1,2) for 1.5". Another 1" is too much.
    mon('shambler', 2, ['gold.maul']);
    const t = go(field(['.M', 'W........A'], { W: 'shambler', M: 'ox' }));
    expect(prim(t)).toBe('A');
    expect(xy(t, 'W')).toEqual([1, 2]);
  });
  it('7691 with 7669: the Primary Target is known before an area is laid, also when the Monster is Engaged', () => {
    // A (4,4) and B (6,6) are both diagonally adjacent to W (5,5), 1.5" away, with 20 HP: Random Determination names one of them the Primary Target.
    // C (5,9) is 4" away. No burst of 1" covers two of the three, so the one over the Primary Target is chosen: never the one over C.
    // RC532 7878: an activation option is used only when no normal attack is legal, so this one has none.
    mon('spitter', 0, [], { rules: [rule('spit', { name: 'Spit', acts: [{ id: 'use', cost: {}, target: [{ t: 'area', shape: { burst: 1 }, range: 8, hits: 'enemy' }], do: burn(4, 'area') }] } as RuleSpec)] });
    let used = 0, onC = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const t = field(['', '', '', '', '....A', '.....W', '......B', '', '', '.....C'], { W: 'spitter' }, {}, { seed }).start('W');
      if (note(t).by !== 'use' && !notes(t).some((n) => n.by === 'use')) continue;
      used++;
      if (t.u('C').hp < 20) onC++;
    }
    expect(used).toBeGreaterThan(10);
    expect(onC).toBe(0);
  });
});

describe('what the player is told', () => {
  it('7641, 7709: with a visible enemy and no way to them, the trace does not say that nobody is visible', () => {
    // A is 3" away, in the open, and in LOS. They stand on an islet, so W follows the No Visible Target instruction, but not because it sees nobody.
    const t = guard(field(['..iii', 'W.iAi', '..iii'], { W: 'brute' }), 1, 0, 9);
    go(t);
    expect(note(t).cands.map((c) => c.u)).toEqual([t.id('A')]);
    expect(explain(t.s, notes(t).at(-1)!).join(' ')).not.toMatch(/No enemy is visible/);
  });
  it('7673 with 1909: the threat view names a Hidden enemy whom the Monster will bump into and attack', () => {
    // As in the test above: A (4,0), 4" away, is the Primary Target, and W ends in (3,0). B, Hidden in (4,1) with 7 HP, is Engaged by then, loses Hidden,
    // and is attacked as the one with the lowest HP.
    const t = hide(field(['W...A', '....B'], { W: 'brute' }, { B: { hp: 7 } }), 'B');
    const i = threat(t.s).list.find((x) => x.u === t.id('W'))!;
    go(t, [8, 5]);
    expect(attacks(t)).toEqual(['Maul>B']);
    expect(i.t).toBe(t.id('B'));
    expect(i.all).toEqual([t.id('B')]);
  });
  it('and it agrees with the activation about whom an Engaged Monster attacks, where one goes, and with what', () => {
    const t = field(['W...A', '....B'], { W: 'brute' }, { B: { hp: 7 } });
    const i = threat(t.s).list.find((x) => x.u === t.id('W'))!;
    go(t, [8, 5]);
    expect([i.by, i.primary, i.t, i.end, i.atk, i.sure]).toEqual(['visible', t.id('A'), t.id('B'), t.sq(3, 0), ['Maul'], true]);
  });
});
