// The bestiary from the Ice Elemental to the Fire Beetle (9206-9387).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc, ctx } from '../../src/engine/flow.ts';
import { best } from '../../src/engine/query.ts';
import { grid } from '../../src/engine/geom.ts';
import type { AiNote, CondName, DmgType, Op } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-9'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const steps = (t: Table): string => JSON.stringify(t.last.filter((e) => e.t === 'ai') as unknown as AiNote[]);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const advs = (t: Table): string[] => (t.last.filter((e) => e.t === 'damage.roll')[0] as never as { adv?: string[] }).adv ?? [];
/** So much damage of a type, from no attack, without AV. Returns the HP lost. */
const hurt = (t: Table, who: string, type: DmgType, n = 9): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  const lost = was - t.u(who).hp;
  t.set((s) => { s.units[t.id(who)].hp = was; });
  return lost;
};
/** The conditions of the list that they take. */
const takes = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); });
const FOUR: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping'];
const one = (m: string): Table => field(['AW'], { W: m });
const stat = (m: string, q: 'fly' | 'burrow' | 'light' | 'darkvision'): number | null => { const t = one(m); return best(t.s, q, t.id('W'), 'max'); };
/** What a walk of 3 columns west costs, in inches, over Difficult Terrain of ice or of anything else, for a Monster `n` squares wide. */
const walk = (m: string, n: number, sem: string[]): number => {
  const rows = Array.from({ length: n }, () => `.ddd.${'W'.repeat(n)}`);
  const u = field(rows, { W: m }, {}, { feature: { d: { sem } } });
  return (legal.path(u.s, u.id('W'), 'walk', u.sq(2, 0)) as { cost: number }).cost / 2;
};
const glides = (m: string, n: number): void => { expect(walk(m, n, ['ice'])).toBe(3); expect(walk(m, n, [])).toBeGreaterThan(3); };
let k = 0;
const ops = (t: Table, by: string, l: Op[], tgt = by): Table => { const key = `fx.m9.p${k++}`, u = t.id(by); C.addProg(`${key}#do`, key, l); return t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: key, rec: 1 }), ps: [{ p: `${key}#do`, i: 0 }] }); }); };
const weapon = (qual?: string[]): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.shortsword', q: 1, ...(qual ? { qual } : {}) }] } });

const ELEM = 'mon.ice-elemental', PAL = 'mon.fallen-paladin', BEAR = 'mon.werebear', EXE = 'mon.white-court-executioner', WYV = 'mon.frost-wyvern';
const GEL = 'mon.gelid-fiend', GIANT = 'mon.frost-giant', DRAG = 'mon.white-dragon', BEETLE = 'mon.fire-beetle';

describe('Ice Elemental (9206)', () => {
  it('mon.ice-elemental (9206): profile, and a whole activation over slippery ice with two Ice Slams', () => {
    const t = field(['A.sss.WW', '..sss.WW'], { W: ELEM }, {}, { feature: { s: { sem: ['ice'] } } });
    expect(t.u('W')).toMatchObject({ hp: 29, lvl: 5, sz: 2 });
    // No DEX Check is in the script, so none may be rolled.
    t.dice([8, 4], [20, 20], [8, 3], [20, 1]).start('W');
    expect([at(t, 'W'), t.u('A').hp, has(t, 'A', 'slowed'), t.left]).toEqual([[1, 0], 33, true, 0]);
  });
  it('mon.ice-elemental.multi-attack (9215): two Ice Slams in the attack step', () => {
    expect(attacks(one(ELEM).start('W'))).toEqual(['Ice Slam>A', 'Ice Slam>A']);
  });
  it('mon.ice-elemental.ice-slam (9216): 1d8 ice damage', () => {
    const t = one(ELEM).dice([8, 6], [20, 20], [8, 2], [20, 20]).start('W');
    expect(t.u('A').hp).toBe(32);
    expect(t.evs('damage')[0]).toMatchObject({ n: 6 });
  });
  it('mon.ice-elemental.freezing-touch (9219): a damaged target passes STR or is Slowed, and no damage brings no Check', () => {
    expect(has(one(ELEM).dice([8, 6], [20, 20], [8, 2], [20, 20]).start('W'), 'A', 'slowed')).toBe(false);
    expect(has(one(ELEM).dice([8, 6], [20, 1], [8, 2], [20, 20]).start('W'), 'A', 'slowed')).toBe(true);
    // Two Dodged Slams deal nothing: no STR Check is in the script.
    const none = field(['AW'], { W: ELEM }, { A: { ap: 3 } }).say('react.dodge', 'react.dodge').dice([8, 4], [20, 20], [8, 4], [20, 20]).start('W');
    expect([none.u('A').hp, has(none, 'A', 'slowed'), none.left]).toEqual([40, false, 0]);
  });
  it('mon.ice-elemental.ice-glide (9220): ice costs nothing more', () => { glides(ELEM, 2); });
  it('mon.ice-elemental.immune (9221): ice and poison damage, Bleeding, and Sleeping, and nothing more', () => {
    const t = one(ELEM);
    expect([hurt(t, 'W', 'ice'), hurt(t, 'W', 'poison'), hurt(t, 'W', 'blunt')]).toEqual([0, 0, 9]);
    expect(takes(t, 'W', ['bleeding', 'sleeping', 'frightened'])).toEqual(['frightened']);
  });
  it('mon.ice-elemental.vulnerable (9222): double fire damage', () => { expect(hurt(one(ELEM), 'W', 'fire')).toBe(18); });
});

describe('Fallen Paladin (9224)', () => {
  const charge = (...d: [number, number][]): Table => field(['W....B......', '............', '............', '....C.......', '............', '............', '............', '............', '.....D......'], { W: PAL }).dice(...d).start('W');
  it('mon.fallen-paladin (9224): profile, and a whole activation: the charge, the Aura on those passed, and the Flamberge', () => {
    const t = charge([20, 1], [20, 1], [12, 4], [6, 3]);
    expect(t.u('W')).toMatchObject({ hp: 45, lvl: 6, sz: 1 });
    expect([at(t, 'W')[0], t.u('B').hp, t.left]).toEqual([4, 28, 0]);
    expect(steps(t)).toContain("Oathbreaker");
  });
  it('mon.fallen-paladin.oathbreakers-charge (9233): every enemy passed within 4", and nobody farther, then the activation ends', () => {
    const t = charge([20, 1], [20, 1], [12, 4], [6, 3]);
    expect([has(t, 'B', 'weakened'), has(t, 'C', 'weakened'), has(t, 'D', 'weakened')]).toEqual([true, true, false]);
    expect(attacks(t)).toEqual(['Defiled Flamberge>B']);
    // A passed Check leaves them alone, and Weakened ends with the round.
    const u = charge([20, 20], [20, 20], [12, 4], [6, 3]);
    expect([has(u, 'B', 'weakened'), has(u, 'C', 'weakened')]).toEqual([false, false]);
    expect(has(t.end().round(), 'C', 'weakened')).toBe(false);
    // Out of reach, they still move their full Speed and end.
    const far = field(['W........B'], { W: PAL }).start('W');
    expect([at(far, 'W')[0], attacks(far)]).toEqual([5, []]);
  });
  it('mon.fallen-paladin.defiled-flamberge (9236): 1d12 + 5 slashing and 1d6 necrotic', () => {
    expect(one(PAL).dice([12, 4], [6, 3]).start('W').u('A').hp).toBe(40 - 12);
  });
  it('mon.fallen-paladin.undead (9239): immune to the four conditions', () => { expect(takes(one(PAL), 'W', FOUR)).toEqual([]); });
  it('mon.fallen-paladin.stalwart (9240): a melee Critical Hit brings no rider', () => {
    const t = field(['AW'], { W: PAL }, { A: weapon() }).dice([20, 20], [6, 6], [6, 2]).start('A').act('attack:0', 'W');
    expect(has(t, 'W', 'bleeding')).toBe(false);
    expect(t.u('W').rules.map((r) => r.r)).toContain('sa.stalwart');
  });
  it('mon.fallen-paladin.aura-of-despair (9241): an enemy who starts within 4" passes SPI or is Weakened until the end of the round', () => {
    const t = field(['A...W'], { W: PAL }).dice([20, 1]).start('A');
    expect(has(t, 'A', 'weakened')).toBe(true);
    expect(has(t.end().round(), 'A', 'weakened')).toBe(false);
    expect(has(field(['A...W'], { W: PAL }).dice([20, 20]).start('A'), 'A', 'weakened')).toBe(false);
    expect(field(['A....W'], { W: PAL }).dice([20, 1]).start('A').left).toBe(1);
  });
  it('mon.fallen-paladin.resistant (9242): half necrotic and ice', () => { const t = one(PAL); expect([hurt(t, 'W', 'necrotic'), hurt(t, 'W', 'ice'), hurt(t, 'W', 'fire')]).toEqual([4, 4, 9]); });
  it('mon.fallen-paladin.vulnerable (9243): double holy', () => { expect(hurt(one(PAL), 'W', 'holy')).toBe(18); });
  it('mon.fallen-paladin.darkvision (9244): 9"', () => { expect(stat(PAL, 'darkvision')).toBe(9); });
});

describe('Werebear (9246)', () => {
  const maul = (): Table => field(['...AWW', '....WW'], { W: BEAR }).dice([10, 4], [10, 5], [12, 6]).start('W');
  it('mon.werebear (9246): profile, and a whole activation: two Claws, then a Bite that Pushes', () => {
    const t = maul();
    expect(t.u('W')).toMatchObject({ hp: 40, lvl: 6, sz: 2 });
    expect([t.u('A').hp, t.left]).toEqual([25, 0]);
    expect(at(t, 'A')).toEqual([1, 0]);
  });
  it('mon.werebear.multi-attack (9255): Claws, Claws, Bite', () => { expect(attacks(maul())).toEqual(['Claws>A', 'Claws>A', 'Bite>A']); });
  it('mon.werebear.claws (9256): 1d10 slashing, and no Push', () => {
    const t = field(['...AWW', '....WW'], { W: BEAR }).dice([10, 7], [10, 2], [12, 1]).start('W');
    expect(t.evs('damage')[0]).toMatchObject({ n: 7 });
    expect(t.evs('forced')).toHaveLength(0);
  });
  it('mon.werebear.bite (9257): 1d12 piercing, and a damaged target is Pushed 2" directly away, an undamaged one not', () => {
    const t = field(['...AWW', '....WW'], { W: BEAR }).dice([10, 2], [10, 2], [12, 6]).start('W');
    expect([at(t, 'A'), t.u('A').hp]).toEqual([[1, 0], 30]);
    const u = field(['...AWW', '....WW'], { W: BEAR }, { A: { av: 30 } }).dice([10, 2], [10, 2], [12, 6]).start('W');
    expect(at(u, 'A')).toEqual([3, 0]);
  });
  it('mon.werebear.lycanthrope (9260): half from a mundane weapon, full from a silvered one, and other harm is not weapon damage', () => {
    const shot = (q?: string[]): number => { const t = field(['AWW', '.WW'], { W: BEAR }, { A: weapon(q) }).dice([6, 5], [6, 2]).start('A').act('attack:0', 'W'); return 40 - t.u('W').hp; };
    // 1d6 rolls 5, and 3 DEX: 8. AV 3 leaves 5, halved to 2. Silvered ignores 2 AV and adds 2: 10 less 1.
    expect([shot(), shot(['qual.w.silvered'])]).toEqual([2, 9]);
    const t = field(['AWW', '.WW'], { W: BEAR });
    expect([hurt(t, 'W', 'holy'), hurt(t, 'W', 'fire')]).toEqual([9, 9]);
  });
  it('mon.werebear.keen-senses (9261): a Hidden enemy within 9" is found, not at 10"', () => {
    const found = (row: string): boolean => { const t = field([row, row.replace('A', '.')], { W: BEAR }); t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); }); return !has(t, 'A', 'hidden'); };
    expect([found('A........WW'), found('A.........WW')]).toEqual([true, false]);
  });
});

describe('White Court Executioner (9263)', () => {
  const pick = (): Table => field(['.....W..A', '', '', 'B'], { W: EXE }, { B: { hp: 15 } }).start('W');
  it('mon.white-court-executioner (9263): profile, and a whole activation that goes past the hale to the wounded', () => {
    const t = pick();
    expect(t.u('W')).toMatchObject({ hp: 51, lvl: 7, sz: 1 });
    expect([attacks(t), t.u('A').hp]).toEqual([["Headsman's Axe>B"], 40]);
  });
  it('mon.white-court-executioner.sentence-carried (9272): the lowest current HP among those with a route', () => {
    expect(attacks(pick())).toEqual(["Headsman's Axe>B"]);
    // The lowest is walled in: no legal route, so the next lowest.
    const t = field(['B#...W..A', '##'], { W: EXE }, { B: { hp: 5 } }).start('W');
    expect(attacks(t)).toEqual(["Headsman's Axe>A"]);
    // Too far to attack: they move toward them and end.
    const far = field(['A..W...........B'], { W: EXE }, { B: { hp: 15 } }).start('W');
    expect([attacks(far), at(far, 'W')[0]]).toEqual([[], 8]);
  });
  it('mon.white-court-executioner.headsmans-axe (9275): 1d12 + 6 slashing and 1d6 ice', () => {
    expect(one(EXE).dice([12, 4], [6, 3]).start('W').u('A').hp).toBe(40 - 13);
  });
  it('mon.white-court-executioner.undead (9278): immune to the four conditions', () => { expect(takes(one(EXE), 'W', FOUR)).toEqual([]); });
  it('mon.white-court-executioner.ice-glide (9279): ice costs nothing more', () => { glides(EXE, 1); });
  it('mon.white-court-executioner.execution (9280): Advantage at or below half Max HP, and not above it', () => {
    const go = (hp: number): number => advs(field(['AW'], { W: EXE }, { A: { hp } }).start('W')).length;
    expect([go(10) > 0, go(11) > 0]).toEqual([true, false]);
  });
  it('mon.white-court-executioner.resistant (9281): half ice', () => { expect(hurt(one(EXE), 'W', 'ice')).toBe(4); });
  it('mon.white-court-executioner.vulnerable (9282): double fire', () => { expect(hurt(one(EXE), 'W', 'fire')).toBe(18); });
});

describe('Frost Wyvern (9284)', () => {
  // A is Engaged with the Zombie; B is not.
  const stoop = (): Table => field(['WW....AZ', 'WW', '', '', '', '', '', '.......B'], { W: WYV, Z: 'mon.zombie' }).dice([10, 4], [20, 20], [8, 3], [6, 2], [20, 1]).start('W');
  it('mon.frost-wyvern (9284): profile, and a whole activation: the Stoop, Bite, Tail Stinger, and Venom', () => {
    const t = stoop();
    expect(t.u('W')).toMatchObject({ hp: 60, lvl: 8, sz: 2 });
    expect([t.u('B').hp, has(t, 'B', 'poisoned'), t.left]).toEqual([29, true, 0]);
  });
  it('mon.frost-wyvern.stoop (9293): by Fly to the nearest enemy who is not Engaged with an ally', () => {
    const t = stoop();
    expect([attacks(t), t.u('A').hp]).toEqual([['Bite>B', 'Tail Stinger>B'], 40]);
    expect(steps(t)).toContain('"fly"');
  });
  it('mon.frost-wyvern.multi-attack (9296): one Bite and one Tail Stinger', () => { expect(attacks(one(WYV).start('W'))).toEqual(['Bite>A', 'Tail Stinger>A']); });
  it('mon.frost-wyvern.bite (9297): 1d10 + 1 piercing', () => { expect(stoop().evs('damage')[0]).toMatchObject({ n: 5 }); });
  it('mon.frost-wyvern.tail-stinger (9298): 1d8 + 1 piercing and 1d6 ice', () => {
    const l = stoop().evs('damage') as unknown as { n: number }[];
    expect(l.slice(1).reduce((a, e) => a + e.n, 0)).toBe(6);
  });
  it('mon.frost-wyvern.fly (9301): 12"', () => { expect(stat(WYV, 'fly')).toBe(12); });
  it('mon.frost-wyvern.venom (9302): a STR Check or Poisoned [d4], and no damage no Check', () => {
    const t = stoop();
    expect(t.u('B').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    // The Bite gets nothing past this AV, so the one Check is that of the Stinger, whose ice does.
    const u = field(['AW'], { W: WYV }, { A: { av: 30 } }).dice([10, 4], [8, 3], [6, 2], [20, 20]).start('W');
    expect([u.u('A').hp, u.left, u.evs('check').length]).toEqual([38, 0, 1]);
  });
  it('mon.frost-wyvern.resistant (9303): half ice', () => { expect(hurt(one(WYV), 'W', 'ice')).toBe(4); });
  it('mon.frost-wyvern.immune (9304): never Frightened', () => { expect(takes(one(WYV), 'W', ['frightened', 'bleeding'])).toEqual(['bleeding']); });
  it('mon.frost-wyvern.vulnerable (9305): double fire', () => { expect(hurt(one(WYV), 'W', 'fire')).toBe(18); });
});

describe('Gelid Fiend (9307)', () => {
  const rows = ['', '', '.WW..........A', '.WW', '', '.............B'];
  const walls = (t: Table) => t.s.zones.filter((z) => z.name === 'Wall of Ice');
  const seeded = (seed: number): Table => field(rows, { W: GEL }, {}, { seed }).start('W');
  const walled = (): Table => { for (let i = 1; i < 60; i++) { const t = seeded(i); if (walls(t).length) return t; } throw new Error('no wall'); };
  const engaged = (...d: [number, number][]): Table => field(['AWW', '.WW'], { W: GEL }).dice(...d).start('W');
  it('mon.gelid-fiend (9307): profile, and a whole activation: the Wall, and then the activation goes on', () => {
    const t = walled();
    expect(t.u('W')).toMatchObject({ hp: 39, lvl: 8, sz: 2 });
    // The step, and then the rest of the script.
    expect(t.last.filter((e) => e.t === 'ai').length).toBeGreaterThan(1);
  });
  it('mon.gelid-fiend.wall-of-ice (9316): 6 squares of Blocking Terrain beside them, between them and both enemies, until the end of the round', () => {
    const t = walled(), z = walls(t)[0], w = t.s.map.w;
    expect(z.cells).toHaveLength(6);
    expect(z.cells.every((q) => grid(t.s).type[q] === 3)).toBe(true);
    expect(z.cells.some((q) => Math.max(Math.max(1 - (q % w), (q % w) - 2), Math.max(2 - Math.floor(q / w), Math.floor(q / w) - 3)) === 1)).toBe(true);
    // Both enemies stand east of them: the wall lies between the columns of the two.
    expect(z.cells.every((q) => q % w >= 3 && q % w <= 12)).toBe(true);
    expect(walls(t.end().round())).toHaveLength(0);
    // Below 5 on the d6 there is none, Engaged there is none, and with no room there is none.
    expect(walls(field(rows, { W: GEL }).dice([6, 4]).start('W'))).toHaveLength(0);
    expect(walls(engaged([8, 2], [8, 2], [6, 1], [10, 2], [20, 20]))).toHaveLength(0);
    const boxed = field(['####', '#WW#', '#WW#', '####', '..........A'], { W: GEL }).dice([6, 6]).start('W');
    expect(walls(boxed)).toHaveLength(0);
  });
  it('mon.gelid-fiend.multi-attack (9319): one Ice Glaive and one Tail', () => {
    const t = field(['AWW', '.WW'], { W: GEL }).start('W');
    expect(attacks(t)).toEqual(['Ice Glaive>A', 'Tail>A']);
  });
  const reach = (str: number): Table => field(['A.WW', '..WW'], { W: GEL }).dice([6, 1], [8, 3], [8, 4], [6, 2], [10, 5], [20, str]).start('W');
  it('mon.gelid-fiend.ice-glaive (9320): Reach 2", 2d8 piercing and 1d6 ice', () => {
    const l = reach(20).evs('damage') as unknown as { n: number }[];
    expect(l.reduce((a, e) => a + e.n, 0)).toBe(9 + 5);
  });
  it('mon.gelid-fiend.tail (9321): Reach 2", 1d10 blunt, and a STR Check or Prone', () => {
    expect([reach(1).u('A').hp, has(reach(1), 'A', 'prone'), has(reach(20), 'A', 'prone')]).toEqual([26, true, false]);
  });
  it('mon.gelid-fiend.fiend (9324): never Poisoned or Frightened', () => { expect(takes(one(GEL), 'W', FOUR)).toEqual(['bleeding', 'sleeping']); });
  it('mon.gelid-fiend.immune (9325): no ice, fire, or poison damage', () => { const t = one(GEL); expect([hurt(t, 'W', 'ice'), hurt(t, 'W', 'fire'), hurt(t, 'W', 'poison'), hurt(t, 'W', 'blunt')]).toEqual([0, 0, 0, 9]); });
});

describe('Frost Giant (9327)', () => {
  // 11" apart: too far for the Greataxe, and within the boulder's 12".
  const far = `...A${'.'.repeat(10)}WWW`, under = `${'.'.repeat(14)}WWW`;
  const thrown = (str: number): Table => field([far, under, under], { W: GIANT }).dice([6, 3], [6, 4], [20, str]).start('W');
  it('mon.frost-giant (9327): profile, and a whole activation: they close and hurl a boulder that knocks down', () => {
    const t = thrown(1);
    expect(t.u('W')).toMatchObject({ hp: 69, lvl: 9, sz: 3 });
    expect([attacks(t), t.u('A').hp, t.left]).toEqual([['Thrown Boulder>A'], 31, 0]);
  });
  it('mon.frost-giant.greataxe (9336): 2d8 slashing and 1d6 ice in melee', () => {
    const t = field(['AWWW', '.WWW', '.WWW'], { W: GIANT }).dice([8, 3], [8, 4], [6, 2]).start('W');
    expect([attacks(t), t.u('A').hp]).toEqual([['Greataxe>A'], 31]);
  });
  it('mon.frost-giant.thrown-boulder (9337): ranged 12", 2d6 + 2 blunt', () => { expect(thrown(20).u('A').hp).toBe(31); });
  it('mon.frost-giant.avalanche-throw (9342): a failed STR Check Pushes 2" and knocks Prone, a passed one neither', () => {
    const no = thrown(20), yes = thrown(1);
    expect([has(no, 'A', 'prone'), has(yes, 'A', 'prone'), at(no, 'A')[0] - at(yes, 'A')[0]]).toEqual([false, true, 2]);
    // The Greataxe does not throw anybody.
    const axe = field(['AWWW', '.WWW', '.WWW'], { W: GIANT }).dice([8, 3], [8, 4], [6, 2]).start('W');
    expect([has(axe, 'A', 'prone'), axe.left]).toEqual([false, 0]);
  });
  it('mon.frost-giant.immune (9340): no ice damage, never Frightened', () => { const t = one(GIANT); expect([hurt(t, 'W', 'ice'), takes(t, 'W', ['frightened'])]).toEqual([0, []]); });
  it('mon.frost-giant.ice-glide (9341): ice costs nothing more', () => { glides(GIANT, 3); });
  it('mon.frost-giant.vulnerable (9343): double fire', () => { expect(hurt(one(GIANT), 'W', 'fire')).toBe(18); });
  it('mon.frost-giant.siege-monster (9344): double damage to an object with HP', () => {
    const go = (m: string): number => { const t = field(['WWW..A', 'WWW', 'WWW'], { W: m }); ops(t, 'W', [{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op]); const o = t.s.units.find((u) => u.kind === 'thing')!; ops(t, 'W', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], o.name); return 40 - t.s.units[o.id].hp; };
    expect(go(GIANT)).toBe(14);
  });
});

describe('White Dragon (9346)', () => {
  const lair = (...d: [number, number][]): Table => field(['WWW..A', 'WWW...B', 'WWW'], { W: DRAG }).dice(...d).start('W');
  it('mon.white-dragon (9346): profile, and a whole activation with Frost Breath', () => {
    const t = lair([6, 5], [8, 1], [8, 2], [8, 3], [8, 4]);
    expect(t.u('W')).toMatchObject({ hp: 78, lvl: 10, sz: 3 });
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([30, 30, 0]);
  });
  it('mon.white-dragon.frost-breath (9355): on 5+, 4d8 ice and Slowed for everyone in the Cone, and it ends', () => {
    const t = lair([6, 5], [8, 1], [8, 2], [8, 3], [8, 4]);
    expect([has(t, 'A', 'slowed'), has(t, 'B', 'slowed'), attacks(t)]).toEqual([true, true, []]);
    const no = field(['AWWW', '.WWW', '.WWW'], { W: DRAG }).dice([6, 4], [12, 1], [6, 1], [10, 1], [10, 1]).start('W');
    expect([has(no, 'A', 'slowed'), attacks(no).length]).toEqual([false, 3]);
  });
  const bite = (): Table => field(['AWWW', '.WWW', '.WWW'], { W: DRAG }).dice([6, 1], [12, 7], [6, 3], [10, 4], [10, 5]).start('W');
  it('mon.white-dragon.multi-attack (9358): one Bite and two Claws', () => { expect(attacks(bite())).toEqual(['Bite>A', 'Claws>A', 'Claws>A']); });
  it('mon.white-dragon.bite (9359): 1d12 piercing and 1d6 ice', () => { const l = bite().evs('damage') as unknown as { n: number }[]; expect(l.slice(0, -2).reduce((a, e) => a + e.n, 0)).toBe(10); });
  it('mon.white-dragon.claws (9360): 1d10 slashing', () => { expect(bite().u('A').hp).toBe(40 - 10 - 4 - 5); });
  it('mon.white-dragon.fly (9363): 12"', () => { expect(stat(DRAG, 'fly')).toBe(12); });
  it('mon.white-dragon.immune (9364): no ice damage, never Frightened', () => { const t = one(DRAG); expect([hurt(t, 'W', 'ice'), takes(t, 'W', ['frightened'])]).toEqual([0, []]); });
  it('mon.white-dragon.frightful-presence (9365): a non-Monster enemy who starts within 6" passes SPI or is Frightened', () => {
    const go = (row: string, d: number): Table => field([row, '', ''], { W: { m: DRAG } }).dice([20, d]).start('A');
    expect(has(go('A.....WWW', 1), 'A', 'frightened')).toBe(true);
    expect(has(go('A.....WWW', 20), 'A', 'frightened')).toBe(false);
    expect(go('A......WWW', 1).left).toBe(1);
    expect(field(['Z..WWW', '', ''], { W: DRAG, Z: 'mon.zombie' }).dice([20, 1]).start('Z').evs('check')).toHaveLength(0);
  });
  it('mon.white-dragon.vulnerable (9366): double fire', () => { expect(hurt(one(DRAG), 'W', 'fire')).toBe(18); });
});

describe('Fire Beetle (9370)', () => {
  const crush = (row: string, d: [number, number][] = [[4, 3]]): Table => { const t = field([row], { W: BEETLE, X: BEETLE }).dice(...d); return ops(t, 'W', [{ op: 'damage', to: 'tgt', roll: '6', type: 'blunt', ignoreAv: true }]); };
  it('mon.fire-beetle (9370): profile, and a whole activation: to the enemy, and the Mandibles', () => {
    const t = field(['A...W'], { W: BEETLE }).dice([4, 3]).start('W');
    expect(t.u('W')).toMatchObject({ hp: 6, lvl: 1, sz: 0 });
    expect([at(t, 'W'), t.u('A').hp]).toEqual([[1, 0], 37]);
  });
  it('mon.fire-beetle.mandibles (9379): 1d4 piercing', () => { expect(one(BEETLE).dice([4, 2]).start('W').u('A').hp).toBe(38); });
  it('mon.fire-beetle.small (9382): Size Small', () => { expect(one(BEETLE).u('W').sz).toBe(0); });
  it('mon.fire-beetle.beast (9383): the Beast tag', () => { expect(one(BEETLE).u('W').tags).toContain('beast'); });
  it('mon.fire-beetle.burrow (9384): 3"', () => { expect(stat(BEETLE, 'burrow')).toBe(3); });
  it('mon.fire-beetle.light-source (9385): a Light Source of 1", not 3"', () => { expect(stat(BEETLE, 'light')).toBe(1); });
  it('mon.fire-beetle.death-flare (9386): at 0 HP the nearest adjacent combatant takes 1d4 fire, friend or foe, and nobody else', () => {
    expect(crush('AW').u('A').hp).toBe(37);
    // An ally is a combatant too, and resists fire: 3 halved to 1.
    expect(crush('WX').u('X').hp).toBe(5);
    expect(crush('W.A').left).toBe(1);
    const two = crush('AWB', [[2, 1], [4, 3]]);
    expect(80 - two.u('A').hp - two.u('B').hp).toBe(3);
  });
  it('mon.fire-beetle.resistant (9387): half fire', () => { expect(hurt(field(['AW'], { W: { m: BEETLE, hp: 6 } }), 'W', 'fire', 8)).toBe(4); });
});
