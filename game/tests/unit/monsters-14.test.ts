// The Bestiary from the Blackwater Wight to Captain Veyr of the Forsaken (10089 to 10316).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { maxHp } from '../../src/engine/query.ts';
import { ctx } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/content.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { addCond } from '../../src/engine/unit.ts';
import { TAG, type AiNote, type CondName, type DmgType, type Op } from '../../src/engine/types.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-14'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 90, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, seed: SEED, ...o });
};
let SEED = 1;
/** Each who was checked suffers their damage roll, or half of it after a success. */
const halved = (t: Table): void => {
  for (const c of t.last.filter((e) => e.t === 'check') as unknown as { u: number; ok: boolean; why: string }[]) {
    const r = t.last.find((e) => e.t === 'damage.roll' && (e.tg as number[]).includes(c.u)) as unknown as { dice: { d: number; r: number }[] };
    if (!r || r.dice[0].d !== 8) continue;
    const all = r.dice.reduce((a, d) => a + d.r, 0), got = t.last.filter((e) => e.t === 'damage' && e.u === c.u).map((e) => e.n as number)[0];
    expect(got).toBe(c.ok ? Math.floor(all / 2) : all);
  }
};
/** Seeded dice: the first seed on which the named d6 rolls show what is asked, and the named Checks fail (low) or pass (high). */
const run = (make: () => Table, who: string, want: [number, number, string][]): Table => {
  for (SEED = 1; SEED < 4000; SEED++) {
    const t = make().start(who), seen = t.last.filter((e) => e.t === 'roll' || e.t === 'check') as unknown as { t: string; d: number; r?: number; nat?: number; why: string }[];
    const ok = want.every(([d, n, why]) => { const l = seen.filter((e) => e.why.includes(why) && (d === 20 ? e.t === 'check' : e.t === 'roll' && e.d === d)); return l.length > 0 && l.every((e) => (d === 20 ? (n <= 10 ? e.nat! <= 8 : e.nat! >= 14) : e.r === n)); });
    if (ok) { SEED = 1; return t; }
  }
  throw new Error(`no seed gives ${JSON.stringify(want)}`);
};
/** A row of `n` rows that are empty but for what is put on them. */
const open = (n: number, w: number, at: Record<string, [number, number][]>): string[] => {
  const g = Array.from({ length: n }, () => Array<string>(w).fill('.'));
  for (const ch in at) for (const [x, y] of at[ch]) g[y][x] = ch;
  return g.map((r) => r.join(''));
};
/** A Huge Monster: 3x3 from its top left. */
const huge = (x: number, y: number): [number, number][] => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j): [number, number] => [x + i, y + j]));
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const steps = (t: Table): string[] => notes(t).filter((n) => n.by === 'step').map((n) => n.name!);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const units = (t: Table, key: string): number[] => t.s.units.filter((u) => u.key === key).map((u) => u.id);
const baseDice = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const give = (t: Table, who: string, c: CondName): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); };
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { give(t, who, c); expect(has(t, who, c), c).toBe(false); } };
const harm = (t: Table, who: string, type: DmgType, n = 8, by = -1): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: by, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  return was - t.u(who).hp;
};
const rough = (t: Table, x: number, y: number): boolean => ((t.s as unknown as { patches: { cells: number[]; addTags?: number }[] }).patches ?? []).some((p) => p.cells.includes(t.sq(x, y)) && !!((p.addTags ?? 0) & TAG.difficult));
/** The whole board is Deep Water. */
const flood = (t: Table): Table => t.set((s) => { s.map = { ...s.map, tags: s.map.tags.map(() => TAG.deep | TAG.natural) }; });
/** Without its Acid Spit, which would replace the normal attack every time (R-06). */
const dry = (t: Table): Table => t.set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => !r.r.endsWith('.acid-spit')); });
const stepOff = (t: Table, who: string, ...ids: string[]): Table => t.set((s) => { const u = s.units[t.id(who)]; for (const id of ids) u.used[`adventure:${id}#act.step`] = 1; });
const push = (t: Table, who: string, from: string, k: 'push' | 'pull' = 'push'): number => { const was = t.u(who).sq; t.run((g) => { g.push('forced', { u: t.id(who), k, d: 2, from: t.id(from), by: t.id(from), sid: -1 }); }); return Math.abs(t.u(who).sq - was); };
const hp = (t: Table, who: string): number => t.u(who).hp;

let n = 0;
/** Runs ops as `who`, with `tgt` as their target. */
const doOps = (t: Table, who: string, l: Op[], tgt: string | number): void => { const k = `fx.m14.q${n++}`, u = t.id(who); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const WIGHT = 'mon.blackwater-wight', TITAN = 'mon.mire-titan', DRAGON = 'mon.black-dragon', CROWN = 'mon.the-hollow-crown-of-the-ashlands', COLOSSUS = 'mon.the-last-colossus';
const AVATAR = 'mon.avatar-of-the-old-growth', BROOD = 'mon.the-broodmother-prime', VEYR = 'mon.captain-veyr-of-the-forsaken';

describe('Blackwater Wight (10089)', () => {
  const w = (rows = ['A......W']): Table => field(rows, { W: WIGHT });
  it('mon.blackwater-wight (10089): 60 HP, AV 4, LVL 8, Size M, and its activation: a Zombie on 4+, then the blade', () => {
    const t = run(() => field(['AW......', '........'], { W: WIGHT }), 'W', [[6, 4, 'AI Step 1']]);
    expect(t.u('W')).toMatchObject({ hp: 60, sz: 1, lvl: 8 });
    expect(units(t, 'mon.zombie')).toHaveLength(1);
    expect(attacks(t)).toEqual(['Drowned Blade>A']);
  });
  it('mon.blackwater-wight.grave-tide (10098): on a 4+, one Awake Zombie within 4", then they go on; not on a 3, and once per adventure', () => {
    const t = run(() => w().set((s) => { s.phase = 'monster'; }), 'W', [[6, 4, 'AI Step 1']]);
    const z = t.s.units[units(t, 'mon.zombie')[0]];
    expect(Math.max(Math.abs((z.sq % t.s.map.w) - 7), Math.floor(z.sq / t.s.map.w))).toBeLessThanOrEqual(5);
    expect(z).toMatchObject({ group: t.u('W').group, side: t.u('W').side });
    expect(t.s.groups.find((g) => g.awake)).toBeTruthy();
    expect(steps(t)).toEqual(['Grave Tide']);
    expect(at(t, 'W')).not.toEqual([7, 0]);
    t.end().round().start('W');
    expect(units(t, 'mon.zombie')).toHaveLength(1);
    const low = run(() => w(), 'W', [[6, 3, 'AI Step 1']]);
    expect(units(low, 'mon.zombie')).toHaveLength(0);
  });
  it('mon.blackwater-wight.drowned-blade (10101): 1d12 + 6 necrotic, and Max HP falls by the damage dealt, adding up over two hits', () => {
    const t = stepOff(field(['AW'], { W: WIGHT }), 'W', `${WIGHT}.grave-tide`).dice([12, 4, 'Drowned Blade']).start('W');
    expect([hp(t, 'A'), maxHp(t.s, t.u('A'))]).toEqual([80, 80]);
    t.end().round().dice([12, 2, 'Drowned Blade']).start('W');
    expect(maxHp(t.s, t.u('A'))).toBe(72);
    t.end().round();
    expect(maxHp(t.s, t.u('A'))).toBe(72);
  });
  it('mon.blackwater-wight.swim (10104): a Swim of 5"', () => {
    expect(field(['A...W'], { W: WIGHT }).u('W').key).toBe(WIGHT);
    const t = stepOff(flood(field(['A.......W'], { W: WIGHT })), 'W', `${WIGHT}.grave-tide`).start('W');
    expect(notes(t)[0]).toMatchObject({ steps: 5, cost: 5 });
  });
  it('mon.blackwater-wight.amphibious (10106): crosses Deep Water at full Speed, without Disadvantage on the attack', () => {
    const t = stepOff(flood(field(['AW'], { W: WIGHT })), 'W', `${WIGHT}.grave-tide`);
    t.start('W');
    expect(baseDice(t)).toEqual([1]);
  });
  it('mon.blackwater-wight.undead (10105): Immune to Poisoned, Bleeding, Frightened, and Sleeping, not Prone', () => {
    const t = w(); immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    give(t, 'W', 'prone'); expect(has(t, 'W', 'prone')).toBe(true);
  });
  it('mon.blackwater-wight.resistant (10107): halves necrotic and ice', () => { expect([harm(w(), 'W', 'necrotic'), harm(w(), 'W', 'ice'), harm(w(), 'W', 'fire')]).toEqual([4, 4, 8]); });
  it('mon.blackwater-wight.immune (10108): no poison damage', () => { expect(harm(w(), 'W', 'poison')).toBe(0); });
  it('mon.blackwater-wight.vulnerable (10109): doubles holy', () => { expect(harm(w(), 'W', 'holy')).toBe(16); });
});

describe('Mire Titan (10111)', () => {
  // The Titan fills columns 0 to 2. A is beside them, B at 2", C far off.
  const rows = (a: [number, number], b: [number, number]): string[] => open(5, 12, { T: huge(0, 0), A: [a], B: [b] });
  const titan = (r: string[], o: Record<string, Partial<Who>> = {}): Table => field(r, { T: TITAN }, o);
  it('mon.mire-titan (10111): 70 HP, AV 4, LVL 9, Size H; an activation drags an enemy in and swallows them', () => {
    const t = run(() => titan(rows([4, 1], [11, 4])), 'T', [[20, 2, 'Tentacle'], [20, 2, 'Swallow']]);
    expect(t.u('T')).toMatchObject({ hp: 70, sz: 3, lvl: 9 });
    expect(steps(t)).toEqual(['Drag Under']);
    expect(attacks(t)[0]).toBe('Tentacle>A');
    expect(t.u('A').at).toBe('swallowed');
  });
  it('mon.mire-titan.drag-under (10120): three Tentacles at the nearest, first at one who can be pulled into Bite, then the Bite, and it ends', () => {
    const t = titan(open(6, 12, { T: huge(0, 0), A: [[3, 0]], B: [[4, 2]] })).free();
    t.start('T');
    expect(attacks(t).slice(0, 2)).toEqual(['Tentacle>B', expect.stringMatching(/^Tentacle>/)]);
    expect(attacks(t)).toHaveLength(4);
    expect(attacks(t)[3]).toMatch(/^Bite>/);
    expect(at(t, 'T')).toEqual([0, 0]);
    expect(notes(t)).toHaveLength(1);
  });
  it('mon.mire-titan.drag-under (10120): no enemy within reach of a Tentacle: invalid, and they approach', () => {
    const t = titan(open(5, 14, { T: huge(0, 0), A: [[10, 1]] })).free(); t.start('T');
    expect(steps(t)).toEqual([]);
    expect(at(t, 'T')[0]).toBeGreaterThan(0);
  });
  it('mon.mire-titan.multi-attack (10123): three Tentacles and one Bite after the approach', () => {
    const t = titan(open(5, 14, { T: huge(0, 0), A: [[6, 1]] })).free(); t.start('T');
    expect(attacks(t).map((x) => x.split('>')[0])).toEqual(['Tentacle', 'Tentacle', 'Tentacle', 'Bite']);
  });
  it('mon.mire-titan.tentacle (10124): Reach 2", 1d8 blunt; a failed STR Check: Pulled 2" and Immobilized until the round ends', () => {
    const t = run(() => titan(open(5, 12, { T: huge(0, 0), A: [[4, 1]] })), 'T', [[20, 2, 'Tentacle']]);
    expect(at(t, 'A')).toEqual([3, 1]);
    expect(has(t, 'A', 'immobilized') || t.u('A').at === 'swallowed').toBe(true);
    const ok = titan(open(5, 12, { T: huge(0, 0), A: [[4, 1]] })).set((s) => { s.units.forEach((u) => { if (u.kind === 'hero') { u.hp = 90; } }); });
    ok.dice([8, 3, 'Tentacle'], [20, 19, 'Tentacle'], [8, 3, 'Tentacle'], [20, 19, 'Tentacle'], [8, 3, 'Tentacle'], [20, 19, 'Tentacle']).start('T');
    expect(at(ok, 'A')).toEqual([4, 1]);
    expect(has(ok, 'A', 'immobilized')).toBe(false);
    expect(hp(ok, 'A')).toBe(90 - 9);
    const held = titan(open(5, 12, { T: huge(0, 0), A: [[4, 1]] })).dice([8, 3, 'Tentacle'], [20, 2, 'Tentacle'], [8, 2, 'Tentacle'], [20, 19, 'Tentacle'], [8, 2, 'Tentacle'], [20, 19, 'Tentacle'], [10, 2, 'Bite'], [20, 19, 'Swallow']); held.start('T');
    expect(has(held, 'A', 'immobilized')).toBe(true);
    held.end().round();
    expect(has(held, 'A', 'immobilized')).toBe(false);
  });
  it('mon.mire-titan.bite (10125): 1d10 piercing', () => {
    const t = titan(open(5, 12, { T: huge(0, 0), A: [[3, 1]] })).dice([8, 2, 'Tentacle'], [20, 19, 'Tentacle'], [8, 2, 'Tentacle'], [20, 19, 'Tentacle'], [8, 2, 'Tentacle'], [20, 19, 'Tentacle'], [10, 6, 'Bite']); t.start('T');
    expect(hp(t, 'A')).toBe(90 - 12);
    expect(t.left).toBe(0);
  });
  it('mon.mire-titan.swallow-whole (10130): a damaging Bite on an Immobilized target, STR or swallowed, 2d6 acid each round, and only one', () => {
    const u = run(() => { const t = titan(open(5, 12, { T: huge(0, 0), A: [[3, 1]], B: [[3, 2]] })); give(t, 'A', 'immobilized'); give(t, 'B', 'immobilized'); return t; }, 'T', [[20, 19, 'Tentacle'], [20, 2, 'Swallow']]);
    const gone = ['A', 'B'].filter((x) => u.u(x).at === 'swallowed');
    expect(gone).toHaveLength(1);
    const was = hp(u, gone[0]);
    u.end().dice([6, 3], [6, 4]).round();
    expect(was - hp(u, gone[0])).toBe(7);
    u.free().start('T');
    expect(['A', 'B'].filter((x) => u.u(x).at === 'swallowed')).toEqual(gone);
  });
  it('mon.mire-titan.swallow-whole (10130): a Bite on one who is not Immobilized swallows nobody, and calls for no Check', () => {
    const t = titan(open(5, 12, { T: huge(0, 0), A: [[3, 1]] })).dice([8, 2], [20, 19], [8, 2], [20, 19], [8, 2], [20, 19], [10, 6]).start('T');
    expect(t.u('A').at).toBe('in');
    expect(t.left).toBe(0);
  });
  it('mon.mire-titan.swim (10128): Swim 6"', () => {
    const t = flood(titan(open(3, 12, { T: huge(0, 0), A: [[11, 1]] }))).free().start('T');
    expect(notes(t)[0]).toMatchObject({ mode: 'swim', steps: 6 });
  });
  it('mon.mire-titan.amphibious (10129): an attack from Deep Water has no Disadvantage', () => {
    const t = flood(titan(open(5, 12, { T: huge(0, 0), A: [[3, 1]] }))).free().start('T');
    expect(t.last.filter((e) => e.t === 'damage.roll').map((e) => e.dis)).toEqual([[], [], [], []]);
  });
  it('mon.mire-titan.unyielding-form (10131): cannot be pushed, pulled, or knocked Prone', () => {
    const t = titan(open(5, 12, { T: huge(4, 0), A: [[2, 1]] }));
    expect([push(t, 'T', 'A'), push(t, 'T', 'A', 'pull')]).toEqual([0, 0]);
    immune(t, 'T', ['prone']);
  });
});

describe('Black Dragon (10133)', () => {
  const rows = open(5, 20, { D: huge(0, 0), A: [[6, 1]], B: [[9, 1]] });
  const d = (r = rows): Table => field(r, { D: DRAGON });
  it('mon.black-dragon (10133): 78 HP, AV 6, LVL 10, Size H; an activation breathes on two in a line', () => {
    const t = run(() => d(), 'D', [[6, 5, 'AI Step 1']]);
    expect(t.u('D')).toMatchObject({ hp: 78, sz: 3, lvl: 10 });
    expect(steps(t)).toEqual(['Acid Breath']);
    expect(hp(t, 'A')).toBeLessThan(90); expect(hp(t, 'B')).toBeLessThan(90);
  });
  it('mon.black-dragon.acid-breath (10142): on 5+, 4d8 acid to each in the line, and it ends; not on a 4', () => {
    const t = d().dice([6, 5, 'AI Step 1'], [8, 1], [8, 2], [8, 3], [8, 4]); t.start('D');
    expect([hp(t, 'A'), hp(t, 'B')]).toEqual([80, 80]);
    expect(attacks(t)).toEqual([]);
    expect(at(t, 'D')).toEqual([0, 0]);
    const low = run(() => d(), 'D', [[6, 4, 'AI Step 1']]);
    expect(steps(low)).toEqual([]);
  });
  it('mon.black-dragon.multi-attack (10145): one Bite and two Claws, where Acid Spit is no option (R-06)', () => {
    const t = run(() => dry(d(open(4, 8, { D: huge(0, 0), A: [[3, 1]] }))), 'D', [[6, 1, 'AI Step 1']]);
    expect(attacks(t).map((x) => x.split('>')[0])).toEqual(['Bite', 'Claws', 'Claws']);
  });
  it('mon.black-dragon.acid-spit (10155): while its normal attack is legal, it does not spit (RC532 7878)', () => {
    const t = run(() => d(open(4, 8, { D: huge(0, 0), A: [[3, 1]] })), 'D', [[6, 1, 'AI Step 1']]);
    expect(attacks(t)).toEqual(['Bite>A', 'Claws>A', 'Claws>A']);
  });
  it('mon.black-dragon.bite (10146): 1d12 piercing and 1d6 acid; mon.black-dragon.claws (10147): 1d10 slashing', () => {
    const t = dry(d(open(4, 8, { D: huge(0, 0), A: [[3, 1]] }))).dice([6, 1, 'AI Step 1'], [12, 5], [6, 4], [10, 3], [10, 2]).start('D');
    expect(hp(t, 'A')).toBe(90 - 9 - 3 - 2);
  });
  it('mon.black-dragon.fly (10150): flies 12"', () => {
    const near = run(() => d(open(3, 22, { D: huge(0, 0), A: [[14, 1]] })), 'D', [[6, 1, 'AI Step 1']]);
    expect(notes(near)[0].mode).toBe('fly');
    expect(at(near, 'D')[0]).toBe(11);
  });
  it('mon.black-dragon.swim (10151): Swim 7"', () => {
    const t = run(() => flood(d(open(3, 30, { D: huge(0, 0), A: [[12, 1]] }))), 'D', [[6, 1, 'AI Step 1']]);
    expect(at(t, 'D')[0]).toBeGreaterThan(0);
  });
  it('mon.black-dragon.amphibious (10152): no Disadvantage in Deep Water', () => {
    const t = run(() => dry(flood(d(open(3, 8, { D: huge(0, 0), A: [[3, 1]] })))), 'D', [[6, 1, 'AI Step 1']]);
    expect(t.last.filter((e) => e.t === 'damage.roll').map((e) => e.dis)).toEqual([[], [], []]);
  });
  it('mon.black-dragon.immune (10153): no acid, and never Frightened', () => {
    const t = d(); expect([harm(t, 'D', 'acid'), harm(t, 'D', 'fire')]).toEqual([0, 8]);
    immune(t, 'D', ['frightened']);
  });
  it('mon.black-dragon.frightful-presence (10154): an enemy who starts within 6" passes SPI or is Frightened', () => {
    const t = d(open(5, 20, { D: huge(0, 0), A: [[8, 1]], B: [[11, 1]] })).dice([20, 2, 'Frightful']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
    t.end().free().start('B');
    expect(has(t, 'B', 'frightened')).toBe(false);
  });
  it('mon.black-dragon.acid-spit (10155): 2d6 acid at 8" from a Dragon that cannot come near enough to attack, without a Check', () => {
    let spat = 0;
    for (let seed = 0; seed < 12 && !spat; seed++) {
      const t = field(open(5, 20, { D: huge(0, 0), A: [[9, 1]] }), { D: DRAGON }, {}, { seed }).set((s) => { s.units.find((u) => u.kind === 'monster')!.used = {}; });
      t.run((g) => addCond(g, g.s.units[t.id('D')], 'immobilized', { by: -1, ent: '' })); t.free(); t.start('D');
      if (t.last.some((e) => e.t === 'damage' && e.type === 'acid') && !steps(t).length) { spat = 90 - hp(t, 'A'); expect(attacks(t)).toEqual([]); expect(spat).toBeLessThanOrEqual(12); expect(spat).toBeGreaterThanOrEqual(2); }
    }
    expect(spat).toBeGreaterThan(0);
  });
});

const boss = (t: Table, who: string, l: CondName[] = ['stunned', 'sleeping', 'immobilized', 'silenced', 'frightened']): void => immune(t, who, l);

describe('The Hollow Crown (10205)', () => {
  const rows = (ax = 9): string[] => open(8, 24, { C: [[2, 3]], A: [[ax, 3]] });
  const c = (r = rows()): Table => field(r, { C: CROWN });
  it('mon.the-hollow-crown-of-the-ashlands (10205): a Boss of 112 x Boss Scale HP, AV 7; calls Knights and ends', () => {
    const t = run(() => { const t = c(); boss(t, 'C'); return t; }, 'C', [[6, 6, 'AI Step 1']]);
    expect(t.u('C').hp % 112).toBe(0);
    expect(t.u('C').mon!.boss).toBeTruthy();
    expect(units(t, 'mon.forsaken-knight').length === 2 || steps(t).length > 0).toBe(true);
  });
  it('mon.the-hollow-crown-of-the-ashlands.command-the-forsaken (10214): on a 6, two Knights within 6", ends, once per adventure', () => {
    const t = run(() => c(), 'C', [[6, 1, 'Crown'], [6, 6, 'AI Step 1']]);
    const k = units(t, 'mon.forsaken-knight');
    expect(k).toHaveLength(2);
    for (const i of k) expect(Math.abs((t.s.units[i].sq % 24) - 2)).toBeLessThanOrEqual(6);
    expect(at(t, 'C')).toEqual([2, 3]);
    expect(attacks(t)).toEqual([]);
    t.end().round().start('C');
    expect(units(t, 'mon.forsaken-knight')).toHaveLength(2);
  });
  it('mon.the-hollow-crown-of-the-ashlands.command-the-forsaken (10214): not with 3 allied Undead within 8"', () => {
    const t = run(() => field(open(8, 24, { C: [[2, 3]], A: [[20, 3]], S: [[2, 1]], U: [[3, 1]], V: [[4, 1]] }), { C: CROWN, S: 'mon.zombie', U: 'mon.zombie', V: 'mon.zombie' }), 'C', [[6, 1, 'Crown']]);
    expect(units(t, 'mon.forsaken-knight')).toHaveLength(0);
  });
  it('mon.the-hollow-crown-of-the-ashlands.command-the-forsaken (10214): 2 allied Undead are fewer than 3', () => {
    const t = run(() => field(open(8, 24, { C: [[2, 3]], A: [[20, 3]], S: [[2, 1]], U: [[3, 1]] }), { C: CROWN, S: 'mon.zombie', U: 'mon.zombie' }), 'C', [[6, 6, 'AI Step 1']]);
    expect(units(t, 'mon.forsaken-knight')).toHaveLength(2);
  });
  it('mon.the-hollow-crown-of-the-ashlands.imperial-verdict (10215): a carried objective is dropped on a failure, and kept on a success', () => {
    const go = (n: number): Table => {
      const make = (): Table => {
        const t = stepOff(c(), 'C', `${CROWN}.command-the-forsaken`);
        doOps(t, 'C', [{ op: 'object', how: 'place', at: 'tgt', key: 'relic', kind: 'objective', name: 'Relic', carry: true, x: { goal: 1 } } as Op], 'A');
        doOps(t, 'C', [{ op: 'object', how: 'take', of: 'obj:relic', to: 'tgt' } as Op], 'A');
        return t;
      };
      return run(make, 'C', [[6, 5, 'AI Step 2'], [20, n, 'Imperial']]);
    };
    const carried = (t: Table): boolean => (t.s.objs as unknown as { held?: number }[]).some((o) => o.held === t.id('A'));
    expect([carried(go(2)), carried(go(19))]).toEqual([false, true]);
  });
  it('mon.the-hollow-crown-of-the-ashlands.crown-of-dust (10223): only within LOS', () => {
    const rows = open(8, 24, { C: [[0, 0]], A: [[6, 0]] }).map((r) => r.slice(0, 3) + '#' + r.slice(4));
    const t = run(() => stepOff(field(rows, { C: CROWN }), 'C', `${CROWN}.command-the-forsaken`, `${CROWN}.imperial-verdict`), 'C', [[6, 6, 'Crown']]);
    expect(hp(t, 'A')).toBe(90);
  });
  it('mon.the-hollow-crown-of-the-ashlands.imperial-verdict (10215): the nearest within 12": SPI or Weakened and 1 AP less next activation; then they go on', () => {
    const t = run(() => stepOff(c(), 'C', `${CROWN}.command-the-forsaken`), 'C', [[6, 1, 'Crown'], [6, 5, 'AI Step 2'], [20, 2, 'Imperial']]);
    expect(has(t, 'A', 'weakened')).toBe(true);
    expect(at(t, 'C')).not.toEqual([2, 3]);
    t.end().round();
    expect(has(t, 'A', 'weakened')).toBe(false);
    t.free().start('A');
    const ap = t.u('A').ap;
    t.end().round().start('A');
    expect(t.u('A').ap).toBe(ap + 1);
    const far = run(() => stepOff(c(rows(20)), 'C', `${CROWN}.command-the-forsaken`), 'C', [[6, 1, 'Crown']]);
    expect(has(far, 'A', 'weakened')).toBe(false);
  });
  it('mon.the-hollow-crown-of-the-ashlands.withering-sceptre (10218): Reach, 3d6 + 4 necrotic, and Cursed', () => {
    const t = stepOff(c(rows(4)), 'C', `${CROWN}.command-the-forsaken`).dice([6, 1, 'Crown'], [6, 1, 'AI Step 2'], [6, 2], [6, 3], [6, 4]).start('C');
    expect(hp(t, 'A')).toBe(90 - 13);
    expect(has(t, 'A', 'cursed')).toBe(true);
  });
  it('mon.the-hollow-crown-of-the-ashlands.crown-of-dust (10223): on a 6, 2d8 necrotic to each enemy within 10", SPI halves; nothing on a 5 or beyond 10"', () => {
    const board = (): Table => stepOff(field(open(8, 24, { C: [[0, 0]], A: [[9, 0]], B: [[9, 2]], E: [[14, 0]] }), { C: CROWN }), 'C', `${CROWN}.command-the-forsaken`, `${CROWN}.imperial-verdict`);
    // Two Checks, one failed and one passed.
    const go = (n: number): Table => { for (let seed = 1; seed < 4000; seed++) { SEED = seed; const t = board().start('C'); SEED = 1; const r = t.last.find((e) => e.t === 'roll' && e.why === 'Crown of Dust') as unknown as { r: number }, c = t.last.filter((e) => e.t === 'check') as unknown as { ok: boolean }[]; if (r.r === n && (n !== 6 || (c.length === 2 && c[0].ok !== c[1].ok))) return t; } throw new Error('no seed'); };
    const t = go(6);
    halved(t);
    expect(hp(t, 'E')).toBe(90);
    expect(go(5).last.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('mon.the-hollow-crown-of-the-ashlands.crown-of-dust (10223): not at a later Relentless Assault activation of the same round', () => {
    const t = run(() => c(), 'C', [[6, 1, 'Crown'], [6, 6, 'AI Step 1']]); t.end();
    t.start('C');
    expect(t.evs('roll').filter((e) => e.why === 'Crown of Dust')).toHaveLength(1);
    expect(t.last.filter((e) => e.t === 'roll')).toEqual([]);
  });
  it('mon.the-hollow-crown-of-the-ashlands.faceless-dread (10224): an enemy who starts within 6" passes SPI or is Frightened', () => {
    const near = c(rows(8)).dice([20, 2, 'Faceless']).start('A');
    expect(has(near, 'A', 'frightened')).toBe(true);
    const far = c(rows(10)).start('A');
    expect(has(far, 'A', 'frightened')).toBe(false);
  });
  it('mon.the-hollow-crown-of-the-ashlands.fly (10221): flies', () => {
    const wall = open(8, 24, { C: [[2, 3]], A: [[12, 3]] }).map((r) => r.slice(0, 5) + 'i' + r.slice(6));
    const t = run(() => stepOff(field(wall, { C: CROWN }), 'C', `${CROWN}.command-the-forsaken`, `${CROWN}.imperial-verdict`), 'C', [[6, 1, 'Crown']]);
    expect(notes(t)[0].mode).toBe('fly');
  });
  it('mon.the-hollow-crown-of-the-ashlands.undead (10222): Immune to Poisoned and Bleeding', () => { immune(c(), 'C', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.the-hollow-crown-of-the-ashlands.resistant (10225): halves arcane', () => { expect([harm(c(), 'C', 'arcane'), harm(c(), 'C', 'fire')]).toEqual([4, 8]); });
});

describe('The Last Colossus (10227)', () => {
  const big = (at: Record<string, [number, number][]>, m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}): Table => field(open(6, 20, { K: huge(0, 0), ...at }), { K: COLOSSUS, ...m }, h);
  it('mon.the-last-colossus (10227): a Boss of 96 x Boss Scale HP, AV 7, Size H; strides and tramples', () => {
    const t = run(() => { const t = big({ A: [[12, 1]], Z: [[4, 3]] }, { Z: 'mon.forsaken-knight' }); boss(t, 'K'); return t; }, 'K', [[6, 5, 'AI Step 1']]);
    expect([t.u('K').hp % 96, t.u('K').sz]).toEqual([0, 3]);
    expect(steps(t)).toEqual(['Seismic Stride']);
    expect(has(t, 'Z', 'prone')).toBe(true);
  });
  it('mon.the-last-colossus.seismic-stride (10236): full Speed; those they pass adjacent to take 2d6 blunt and fall; it ends', () => {
    const t = run(() => big({ A: [[12, 1]], Z: [[4, 3]], E: [[14, 5]] }, { Z: 'mon.forsaken-knight' }), 'K', [[6, 5, 'AI Step 1']]);
    expect(at(t, 'K')[0]).toBe(6);
    expect([hp(t, 'Z') < 38, has(t, 'Z', 'prone'), has(t, 'E', 'prone'), has(t, 'A', 'prone')]).toEqual([true, true, false, false]);
    expect(attacks(t)).toEqual([]);
    const low = run(() => big({ A: [[12, 1]] }), 'K', [[6, 4, 'AI Step 1']]);
    expect(steps(low)).toEqual([]);
  });
  it('mon.the-last-colossus.multi-attack (10239): two Ruin Hammers at the nearest', () => {
    const t = big({ A: [[3, 1]] }).dice([6, 1, 'Sweeping']); t.free(); t.start('K');
    expect(attacks(t)).toEqual(['Ruin Hammer>A', 'Ruin Hammer>A']);
  });
  it('mon.the-last-colossus.ruin-hammer (10240): 2d8 + 4 blunt', () => {
    const t = big({ A: [[3, 1]] }).dice([6, 1, 'Sweeping'], [8, 2], [8, 3], [8, 4], [8, 5]).start('K');
    expect(hp(t, 'A')).toBe(90 - 9 - 13);
  });
  it('mon.the-last-colossus.sweeping-devastation (10244): on a 6, the first Critical Hit of the hammer splashes 2d6 on the others beside the target, once, and not themselves', () => {
    const t = big({ A: [[3, 1]], B: [[3, 2]] });
    const was = hp(t, 'K');
    // The tie for the target, then two hits of which each is a Critical Hit (an 8 explodes), and one splash.
    t.dice([2, 1], [6, 6, 'Sweeping'], [2, 1], [8, 8], [8, 2], [8, 3], [6, 2], [6, 3], [8, 8], [8, 2], [8, 3]).start('K');
    const splash = t.evs('damage').filter((e) => e.n === 5);
    expect(splash).toHaveLength(1);
    expect(hp(t, 'K')).toBe(was);
    const no = run(() => big({ A: [[3, 1]], B: [[3, 2]] }), 'K', [[6, 5, 'Sweeping']]);
    expect(no.evs('damage')).toHaveLength(2);
  });
  it('mon.the-last-colossus.siege-frame (10245): halves damage from Level 4 or lower, not from Level 5 or from the ground', () => {
    const go = (lvl: number): number => { const t = big({ A: [[8, 1]] }, {}, { A: { lvl } }); return harm(t, 'K', 'fire', 8, t.id('A')); };
    expect([go(4), go(5)]).toEqual([4, 8]);
    expect(harm(big({ A: [[8, 1]] }), 'K', 'fire')).toBe(8);
  });
  it('mon.the-last-colossus.construct (10243): Immune to Weakened and Bleeding', () => { immune(big({ A: [[8, 1]] }), 'K', ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']); });
  it('mon.the-last-colossus.unyielding-form (10246): not pushed, pulled, or Prone', () => {
    const t = big({ A: [[8, 1]] }); expect([push(t, 'K', 'A'), push(t, 'K', 'A', 'pull')]).toEqual([0, 0]); immune(t, 'K', ['prone']);
  });
  it('mon.the-last-colossus.siege-monster (10247): double damage to objects with HP', () => {
    const t = big({ A: [[8, 1]] });
    const ops = (l: Op[], tgt: string | number): void => { const k = `fx.m14.p${n++}`, u = t.id('K'); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
    ops([{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op], 'K');
    const gate = t.s.units.find((u) => u.kind === 'thing')!;
    ops([{ op: 'damage', to: 'tgt', roll: '7', type: 'slashing' }], gate.id);
    expect(t.s.units[gate.id].hp).toBe(26);
  });
});

describe('Avatar of the Old Growth (10249)', () => {
  const av = (at: Record<string, [number, number][]>, h: Record<string, Partial<Who>> = {}): Table => field(open(6, 22, { V: huge(0, 0), ...at }), { V: AVATAR }, h);
  const off = (t: Table, ...x: string[]): Table => stepOff(t, 'V', ...x.map((k) => `${AVATAR}.${k}`));
  it('mon.avatar-of-the-old-growth (10249): a Boss of 102 x Boss Scale HP; tangles the field, then strikes', () => {
    const t = av({ A: [[3, 1]] });
    expect([t.u('V').hp % 102, t.u('V').sz]).toEqual([0, 3]);
    boss(t, 'V');
    const u = run(() => off(av({ A: [[3, 1]] }), 'awaken-the-grove'), 'V', [[6, 1, 'Spores'], [6, 5, 'AI Step 2'], [20, 2, 'Entangling']]);
    expect(steps(u)).toEqual(['Entangling Field']);
    expect(attacks(u).map((x) => x.split('>')[0])).toEqual(['Crushing Limb', 'Crushing Limb', 'Impaling Root']);
  });
  it('mon.avatar-of-the-old-growth.awaken-the-grove (10258): on a 6, two Briarlings within 8", ends, once', () => {
    const t = run(() => av({ A: [[20, 1]] }), 'V', [[6, 1, 'Spores'], [6, 6, 'AI Step 1']]);
    expect(units(t, 'mon.briarling')).toHaveLength(2);
    expect(at(t, 'V')).toEqual([0, 0]);
    t.end().round().start('V');
    expect(units(t, 'mon.briarling')).toHaveLength(2);
  });
  it('mon.avatar-of-the-old-growth.entangling-field (10259): Open ground within 6" is Difficult until the round ends; the nearest free enemy passes STR or is Immobilized', () => {
    const t = run(() => { const t = off(field(open(6, 22, { V: huge(0, 0), A: [[5, 1]], B: [[8, 1]] }).map((r, y) => (y === 5 ? r.slice(0, 4) + 'ic' + r.slice(6) : r)), { V: AVATAR }), 'awaken-the-grove'); give(t, 'A', 'immobilized'); return t; }, 'V', [[6, 1, 'Spores'], [6, 5, 'AI Step 2'], [20, 2, 'Entangling']]);
    expect(has(t, 'B', 'immobilized')).toBe(true);
    expect([rough(t, 4, 5), rough(t, 5, 5), rough(t, 6, 5), rough(t, 16, 5)]).toEqual([false, true, true, false]);
    t.end().round();
    expect(rough(t, 5, 5)).toBe(false);
  });
  it('mon.avatar-of-the-old-growth.multi-attack (10262): prioritizes an enemy not yet Immobilized', () => {
    const t = run(() => { const t = off(av({ A: [[3, 0]], B: [[3, 2]] }), 'awaken-the-grove', 'entangling-field'); give(t, 'A', 'immobilized'); return t; }, 'V', [[6, 1, 'AI Step 2'], [6, 1, 'Spores']]);
    expect(attacks(t).map((x) => x.split('>')[1])).toEqual(['B', 'B', 'B']);
  });
  it('mon.avatar-of-the-old-growth.crushing-limb (10263): 2d6 + 4; mon.avatar-of-the-old-growth.impaling-root (10264): Reach, 1d8 + 3, then STR or Immobilized until the round ends', () => {
    const t = off(av({ A: [[3, 1]] }), 'awaken-the-grove', 'entangling-field').dice([6, 1, 'Spores'], [6, 1, 'AI Step 2'], [6, 2], [6, 3], [6, 2], [6, 3], [8, 5], [20, 2]).start('V');
    expect(hp(t, 'A')).toBe(90 - 9 - 9 - 8);
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.end().round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    const reach = run(() => off(av({ A: [[4, 1]] }), 'awaken-the-grove', 'entangling-field').set((s) => { }), 'V', [[6, 1, 'AI Step 2'], [6, 1, 'Spores']]);
    expect(attacks(reach)).toContain('Impaling Root>A');
  });
  it('mon.avatar-of-the-old-growth.plant (10267): no Poisoned or Bleeding', () => { immune(av({ A: [[9, 1]] }), 'V', ['poisoned', 'bleeding']); });
  it('mon.avatar-of-the-old-growth.strangling-spores (10268): on a 6, 2d8 poison within 6", STR halves', () => {
    const t = run(() => off(av({ A: [[7, 0]], B: [[7, 2]], E: [[12, 1]] }), 'awaken-the-grove', 'entangling-field'), 'V', [[6, 1, 'AI Step 2'], [6, 6, 'Spores']]);
    expect((t.last.filter((e) => e.t === 'check' && e.why === 'Strangling Spores') as unknown as { u: number }[]).map((e) => e.u).sort()).toEqual([t.id('A'), t.id('B')].sort());
    halved(t);
    expect(hp(t, 'E')).toBe(90);
  });
  it('mon.avatar-of-the-old-growth.verdant-regeneration (10269): 6 x Boss Scale at the start of the Monster Phase, unless fire or acid since the last time', () => {
    const t = av({ A: [[12, 1]] });
    const scale = t.u('V').hp / 102;
    const phase = (): number => { const was = hp(t, 'V'); t.run((g) => { g.fire('monsterPhaseStart', { u: t.id('V') }); }); return hp(t, 'V') - was; };
    harm(t, 'V', 'blunt', 40);
    expect(phase()).toBe(6 * scale);
    harm(t, 'V', 'fire', 2);
    expect(phase()).toBe(0);
    harm(t, 'V', 'blunt', 40);
    expect(phase()).toBe(6 * scale);
    harm(t, 'V', 'blunt', 40);
    harm(t, 'V', 'acid', 2);
    expect(phase()).toBe(0);
  });
  it('mon.avatar-of-the-old-growth.vulnerable (10270): doubles fire', () => { expect(harm(av({ A: [[9, 1]] }), 'V', 'fire')).toBe(16); });
});

describe('The Broodmother Prime (10272)', () => {
  const br = (at: Record<string, [number, number][]>, m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}): Table => field(open(8, 24, { M: huge(0, 0), ...at }), { M: BROOD, ...m }, h);
  const off = (t: Table, ...x: string[]): Table => stepOff(t, 'M', ...x.map((k) => `${BROOD}.${k}`));
  it('mon.the-broodmother-prime (10272): a Boss of 114 x Boss Scale HP; skitters to the weakest and bites', () => {
    const t = br({ A: [[6, 1]] });
    expect([t.u('M').hp % 114, t.u('M').sz]).toEqual([0, 3]);
    boss(t, 'M');
    const u = run(() => off(br({ A: [[6, 1]] }), 'spawn-brood'), 'M', [[6, 1, 'Entombing'], [6, 5, 'AI Step 2']]);
    expect(steps(u)).toEqual(['Skitter and Strike']);
    expect(attacks(u).map((x) => x.split('>')[0])).toEqual(['Massive Bite', 'Crushing Legs', 'Crushing Legs']);
  });
  it('mon.the-broodmother-prime.spawn-brood (10281): on a 6, two Widows within 6", ends, once', () => {
    const t = run(() => br({ A: [[20, 1]] }), 'M', [[6, 1, 'Entombing'], [6, 6, 'AI Step 1']]);
    expect(units(t, 'mon.giant-black-widow')).toHaveLength(2);
    expect(attacks(t)).toEqual([]);
    t.end().round().start('M');
    expect(units(t, 'mon.giant-black-widow')).toHaveLength(2);
  });
  it('mon.the-broodmother-prime.skitter-and-strike (10282): up to half Speed to the lowest HP, then on; Advantage against that one only', () => {
    const t = run(() => off(br({ A: [[12, 1]], B: [[9, 5]] }, {}, { A: { hp: 20 } }), 'spawn-brood'), 'M', [[6, 1, 'Entombing'], [6, 5, 'AI Step 2']]);
    expect(at(t, 'M')[0]).toBe(3);
    const adv = (x: Table): string[] => { const n = baseDice(x); return attacks(x).map((a, i) => `${a.split('>')[1]}:${n[i] > (a.startsWith('Massive') ? 2 : 1)}`); };
    const low = run(() => off(br({ A: [[3, 1]], B: [[3, 0]] }, {}, { A: { hp: 20 } }), 'spawn-brood'), 'M', [[6, 1, 'Entombing'], [6, 5, 'AI Step 2']]);
    expect(adv(low)).toEqual(['A:true', 'A:true', 'A:true']);
    const other = run(() => off(br({ A: [[12, 1]], B: [[4, 3]] }, {}, { A: { hp: 20 } }), 'spawn-brood'), 'M', [[6, 1, 'Entombing'], [6, 5, 'AI Step 2']]);
    expect(adv(other)).toEqual(['B:false', 'B:false', 'B:false']);
  });
  it('mon.the-broodmother-prime.multi-attack (10285): one Massive Bite and two Crushing Legs at the nearest', () => {
    const t = run(() => off(br({ A: [[3, 1]] }), 'spawn-brood', 'skitter-and-strike'), 'M', [[6, 1, 'AI Step 2'], [6, 1, 'Entombing']]);
    expect(attacks(t)).toEqual(['Massive Bite>A', 'Crushing Legs>A', 'Crushing Legs>A']);
  });
  it('mon.the-broodmother-prime.massive-bite (10286): 2d8 + 4; mon.the-broodmother-prime.crushing-legs (10287): 1d8 + 3; mon.the-broodmother-prime.lethal-venom (10291): STR or Poisoned [d8], after the Bite only', () => {
    const t = off(br({ A: [[3, 1]] }), 'spawn-brood', 'skitter-and-strike').dice([6, 1, 'Entombing'], [6, 1, 'AI Step 2'], [8, 2], [8, 3], [20, 2, 'Lethal'], [8, 2], [8, 3]).start('M');
    expect(hp(t, 'A')).toBe(90 - 9 - 5 - 6);
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 8 });
    expect(t.left).toBe(0);
  });
  it('mon.the-broodmother-prime.entombing-web (10292): on a 6, a 3" Aura placed within 10" over the most enemies, all of them Immobilized', () => {
    const t = run(() => off(br({ A: [[9, 1]], B: [[11, 3]], E: [[22, 7]] }), 'spawn-brood', 'skitter-and-strike'), 'M', [[6, 1, 'AI Step 2'], [6, 6, 'Entombing']]);
    expect([has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), has(t, 'E', 'immobilized')]).toEqual([true, true, false]);
    const no = run(() => off(br({ A: [[9, 1]] }), 'spawn-brood', 'skitter-and-strike'), 'M', [[6, 1, 'AI Step 2'], [6, 5, 'Entombing']]);
    expect(has(no, 'A', 'immobilized')).toBe(false);
  });
  it('mon.the-broodmother-prime.web-tyrant (10293): a Widow within 8" rolls with Advantage, not one beyond, and not the Broodmother', () => {
    const go = (x: number): number => { const t = run(() => stepOff(br({ W: [[x, 6]], A: [[x + 1, 6]] }, { W: 'mon.giant-black-widow' }), 'W'), 'W', [[6, 1, 'AI Step 1']]); return (t.last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length; };
    expect([go(5), go(16)]).toEqual([2, 1]);
    const own = run(() => off(br({ A: [[3, 1]] }), 'spawn-brood', 'skitter-and-strike'), 'M', [[6, 1, 'AI Step 2'], [6, 1, 'Entombing']]);
    expect(baseDice(own)[2]).toBe(1);
  });
  it('mon.the-broodmother-prime.climb (10290): a Climb of 7"', () => { const t = br({ A: [[9, 1]] }); expect(t.u('M').rules).toContainEqual(expect.objectContaining({ r: 'sa.climb', v: { x: 7 } })); });
  it('mon.the-broodmother-prime.terror-aura (10294): SPI or Frightened within 8"', () => {
    const t = br({ A: [[10, 1]] }).dice([20, 2, 'Terror']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
    expect(has(br({ A: [[12, 1]] }).start('A'), 'A', 'frightened')).toBe(false);
  });
});

describe('Captain Veyr (10296)', () => {
  const v = (at: Record<string, [number, number][]>, m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}): Table => field(open(8, 24, { R: [[2, 3]], ...at }), { R: VEYR, ...m }, h);
  const off = (t: Table, ...x: string[]): Table => stepOff(t, 'R', ...x.map((k) => `${VEYR}.${k}`));
  it('mon.captain-veyr-of-the-forsaken (10296): a Boss of 104 x Boss Scale HP, AV 7; marks, then cuts with both blades', () => {
    const t = v({ A: [[6, 3]] });
    expect(t.u('R').hp % 104).toBe(0);
    boss(t, 'R');
    const u = run(() => off(v({ A: [[6, 3]] }), 'rally-the-damned'), 'R', [[6, 5, 'AI Step 2']]);
    expect(steps(u)).toEqual(['Mark the Living']);
    expect(has(u, 'A', 'cursed')).toBe(true);
    expect(attacks(u)).toEqual(['Doomblade>A', 'Doomblade>A']);
    expect(baseDice(u)).toEqual([4, 4]);
  });
  it('mon.captain-veyr-of-the-forsaken.rally-the-damned (10305): two Knights within 6", each allied Undead within 8" strikes free, ends, once; a Resting one strikes too (R-08)', () => {
    const t = run(() => v({ A: [[9, 3]], Z: [[8, 3]], S: [[9, 4]], Y: [[14, 3]] }, { Y: 'mon.zombie', Z: 'mon.zombie', S: { m: 'mon.zombie', asleep: true, group: 2 } }), 'R', [[6, 6, 'AI Step 1']]);
    expect(units(t, 'mon.forsaken-knight')).toHaveLength(2);
    const by = t.last.filter((e) => e.t === 'attack').map((e) => Number(e.u));
    expect(by).toContain(t.id('Z'));
    expect(by).toContain(t.id('S'));
    // The free attack is no activation, and leaves them Resting.
    expect(t.s.groups[t.u('S').group - 1].awake).toBe(false);
    expect(by).not.toContain(t.id('Y'));
    expect(by).not.toContain(t.id('R'));
    t.end().round().start('R');
    expect(units(t, 'mon.forsaken-knight')).toHaveLength(2);
  });
  it('mon.captain-veyr-of-the-forsaken.mark-the-living (10306): the highest current HP within 10" is Cursed, then they go on', () => {
    const t = run(() => off(v({ A: [[8, 3]], B: [[9, 6]], E: [[20, 3]] }, {}, { A: { hp: 30 }, B: { hp: 50 }, E: { hp: 80 } }), 'rally-the-damned'), 'R', [[6, 5, 'AI Step 2']]);
    expect([has(t, 'A', 'cursed'), has(t, 'B', 'cursed'), has(t, 'E', 'cursed')]).toEqual([false, true, false]);
    expect(at(t, 'R')).not.toEqual([2, 3]);
    const low = run(() => off(v({ A: [[8, 3]] }), 'rally-the-damned'), 'R', [[6, 4, 'AI Step 2']]);
    expect(has(low, 'A', 'cursed')).toBe(false);
  });
  it('mon.captain-veyr-of-the-forsaken.multi-attack (10309): two Doomblades, with Advantage only against a Cursed target', () => {
    const t = run(() => off(v({ A: [[3, 3]] }), 'rally-the-damned', 'mark-the-living'), 'R', [[6, 1, 'AI Step 2']]);
    expect(attacks(t)).toEqual(['Doomblade>A', 'Doomblade>A']);
    expect(baseDice(t)).toEqual([2, 2].map(() => baseDice(t)[0]));
    const n = baseDice(t)[0];
    const c = run(() => { const x = off(v({ A: [[3, 3]] }), 'rally-the-damned', 'mark-the-living'); give(x, 'A', 'cursed'); return x; }, 'R', [[6, 1, 'AI Step 2']]);
    expect(baseDice(c)[0]).toBeGreaterThan(n);
  });
  it('mon.captain-veyr-of-the-forsaken.doomblade (10310): 2d6 + 4 slashing and 1d4 necrotic', () => {
    const t = off(v({ A: [[3, 3]] }), 'rally-the-damned', 'mark-the-living').dice([6, 1, 'AI Step 2'], [6, 2], [6, 3], [4, 3], [6, 2], [6, 3], [4, 3]).start('R');
    expect(hp(t, 'A')).toBe(90 - 2 * 12);
  });
  it('mon.captain-veyr-of-the-forsaken.undead (10313): Immune to Poisoned and Bleeding', () => { immune(v({ A: [[9, 3]] }), 'R', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.captain-veyr-of-the-forsaken.evasive (10314): melee damage against them has Disadvantage', () => {
    const t = v({ A: [[3, 3]] }, { A: { hero: 'hero.basic.ironscar' } }).start('A');
    t.free().act('attack:0', 'R');
    expect((t.last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length).toBeGreaterThanOrEqual(2);
  });
  it('mon.captain-veyr-of-the-forsaken.cursed-command (10315): an enemy who ends an activation within 8" is Cursed', () => {
    const near = v({ A: [[10, 3]] }).free().start('A').end();
    expect(has(near, 'A', 'cursed')).toBe(true);
    const far = v({ A: [[13, 3]] }).free().start('A').end();
    expect(has(far, 'A', 'cursed')).toBe(false);
    const ally = v({ A: [[20, 3]], Z: [[5, 3]] }, { Z: 'mon.zombie' }).free().start('Z').end();
    expect(has(ally, 'Z', 'cursed')).toBe(false);
  });
  it('mon.captain-veyr-of-the-forsaken.terror-aura (10316): SPI or Frightened within 8"', () => {
    const t = v({ A: [[10, 3]] }).dice([20, 2, 'Terror']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
  });
});

describe('the five Bosses (10165 to 10177)', () => {
  const bosses: [string, number, number][] = [[CROWN, 10205, 1], [COLOSSUS, 10227, 3], [AVATAR, 10249, 3], [BROOD, 10272, 3], [VEYR, 10296, 1]];
  for (const [m, line, sz] of bosses) {
    it(`${m} (${line}): Relentless Assault after a hostile Hero's activation, and a Stun becomes the substitute`, () => {
      const rows = open(8, 24, { W: sz === 3 ? huge(0, 0) : [[0, 0]], A: [[20, 6]] });
      const t = field(rows, { W: m });
      t.start('A').end();
      expect(t.evs('act.start').map((e) => Number(e.u))).toContain(t.id('W'));
      doOps(t, 'A', [{ op: 'cond', to: 'tgt', c: 'stunned' } as Op], 'W');
      expect(has(t, 'W', 'stunned')).toBe(false);
      expect(t.u('W').mon!.shaken).toBeTruthy();
    });
  }
});
