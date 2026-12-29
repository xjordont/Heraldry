// Independent audit of the Bestiary from the Blackwater Wight to Captain Veyr (10089-10316), without the Ancient Void Dragon (audited with monsters-basic).
// Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { speedOf } from '../../src/engine/move.ts';
import { maxHp } from '../../src/engine/query.ts';
import { TAG, type CondName, type DmgType, type Op } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Roll, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-14', 'monsters-basic', 'universal-1', 'universal-2'); });

const WIGHT = 'mon.blackwater-wight', TITAN = 'mon.mire-titan', DRAGON = 'mon.black-dragon', CROWN = 'mon.the-hollow-crown-of-the-ashlands', COLOSSUS = 'mon.the-last-colossus';
const AVATAR = 'mon.avatar-of-the-old-growth', BROOD = 'mon.the-broodmother-prime', VEYR = 'mon.captain-veyr-of-the-forsaken', ZOMBIE = 'mon.zombie', KNIGHT = 'mon.forsaken-knight';
const S1 = 'AI Step 1', S2 = 'AI Step 2';

type Spot = [number, number] | [number, number][];
/** A bare board of w x h. The Monster `X` stands with its top left at `x`; everybody else is one square, a Hero of 90 HP without gear unless `m` says more. */
const lay = (mon: string, x: [number, number], others: Record<string, Spot>, m: Record<string, Partial<Who>> = {}, o: { seed?: number; w?: number; h?: number; ground?: (r: string[][]) => void } = {}): Table => {
  const g = Array.from({ length: o.h ?? 6 }, () => Array<string>(o.w ?? 24).fill('.'));
  o.ground?.(g);
  const big = [TITAN, DRAGON, COLOSSUS, AVATAR, BROOD].includes(mon) ? 3 : 1;
  for (let i = 0; i < big; i++) for (let j = 0; j < big; j++) g[x[1] + j][x[0] + i] = 'X';
  for (const k in others) for (const [a, b] of (Array.isArray(others[k][0]) ? others[k] : [others[k]]) as [number, number][]) g[b][a] = k;
  const who: Record<string, Who> = { X: { m: mon, ...m.X } };
  for (const k in others) who[k] = m[k]?.m ? m[k] as Who : { plain: [0, 0, 0, 0], hp: 90, ...m[k] };
  return table({ rows: g.map((r) => r.join('')), who, seed: o.seed ?? 1 });
};
const off = (t: Table, ...ids: string[]): Table => t.set((s) => { const u = s.units[t.id('X')]; for (const id of ids) u.used[`adventure:${u.key}.${id}#act.step`] = 1; });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string | number): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
/** The rolls that settle where Created Monsters appear, among equal places (R-13). */
const spots: Roll[] = [[100, 1, 'appears'], [100, 1, 'appears']];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const base = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const steps = (t: Table): string[] => (t.last.filter((e) => e.t === 'ai') as unknown as { by: string; name: string }[]).filter((n) => n.by === 'step').map((n) => n.name);
const lost = (t: Table, who: string, from = 90): number => from - t.u(who).hp;
const give = (t: Table, who: string, c: CondName): Table => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); }); return t; };
const cond = (t: Table, who: string, c: CondName): boolean => has(give(t, who, c), who, c);
const harm = (t: Table, who: string, n: number, type: DmgType, by = -1): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: by, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const speed = (t: Table, k: 'fly' | 'swim' | 'walk'): number => speedOf(t.s, t.u('X'), k) / 2;
/** The kit plays at Boss Scale 4. */
const SCALE = 4;
const units = (t: Table, key: string): number[] => t.s.units.filter((u) => u.key === key).map((u) => u.id);
let n = 0;
const ops = (t: Table, who: string, l: Op[], tgt: string | number): void => { const k = `fx.a14.q${n++}`, u = t.id(who); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const profile = (t: Table): number[] => { const u = t.u('X'); return [u.hp, u.av, u.spd / 2, u.lvl, u.mon?.cv ?? -1, u.sz]; };
const rough = (t: Table, x: number, y: number): boolean => ((t.s as unknown as { patches: { cells: number[]; addTags?: number }[] }).patches ?? []).some((p) => p.cells.includes(t.sq(x, y)) && !!((p.addTags ?? 0) & TAG.difficult));
/** Deep Water everywhere, under their feet too. */
const flood = (t: Table): Table => t.set((s) => { s.map = { ...s.map, tags: s.map.tags.map(() => TAG.deep | TAG.natural) }; });

describe('audit: Blackwater Wight', () => {
  const calm = (t: Table): Table => off(t, 'grave-tide');
  it('audit mon.blackwater-wight (10089): the whole profile', () => { expect(profile(lay(WIGHT, [0, 0], { A: [9, 0] }))).toEqual([60, 4, 5, 8, 61, 1]); });
  it('audit mon.blackwater-wight.grave-tide (10098): once for each Wight, not once for all, and within 4" of them, diagonals measured', () => {
    const t = lay(WIGHT, [0, 0], { W: [20, 5], A: [11, 0] }, { W: { m: WIGHT } }).free();
    for (const w of ['X', 'W']) {
      let k = 0; const was = units(t, ZOMBIE).length;
      while (units(t, ZOMBIE).length === was && k++ < 40) { const [x, y] = at(t, w); t.start(w); if (units(t, ZOMBIE).length > was) { const z = at(t, units(t, ZOMBIE)[was]); expect((z[0] - x) ** 2 + (z[1] - y) ** 2).toBeLessThanOrEqual(16); } t.end().round(); }
    }
    expect(units(t, ZOMBIE)).toHaveLength(2);
  });
  it('audit mon.blackwater-wight.drowned-blade (10101): two Wights both count, healing stops at the new maximum, and AV is no help', () => {
    const t = calm(lay(WIGHT, [0, 0], { A: [1, 0], W: [2, 0] }, { W: { m: WIGHT }, A: { av: 9 } }));
    t.set((s) => { s.units[t.id('W')].used[`adventure:${WIGHT}.grave-tide#act.step`] = 1; });
    t.dice([12, 4, 'Drowned']).start('X').end().dice([12, 2, 'Drowned']).start('W').end();
    expect(maxHp(t.s, t.u('A'))).toBe(90 - 10 - 8);
    ops(t, 'A', [{ op: 'heal', to: 'self', roll: '50' }], 'A');
    expect(t.u('A').hp).toBe(72);
  });
  it('audit mon.blackwater-wight.swim (10104) and mon.blackwater-wight.amphibious (10106): 5" of Deep Water, then a blow from it without Disadvantage', () => {
    const t = flood(calm(lay(WIGHT, [6, 0], { A: [0, 0] })));
    expect(speed(t, 'swim')).toBe(5);
    t.dice([12, 4, 'Drowned']).start('X');
    expect([at(t, 'X')[0], lost(t, 'A'), base(t)]).toEqual([1, 10, [1]]);
  });
  it('audit mon.blackwater-wight.undead (10105), resistant (10107), immune (10108), vulnerable (10109): 5 necrotic or ice is 2, poison 0, and holy 10', () => {
    const t = lay(WIGHT, [0, 0], { A: [9, 0] });
    expect([harm(t, 'X', 5, 'necrotic'), harm(t, 'X', 5, 'ice'), harm(t, 'X', 5, 'poison'), harm(t, 'X', 5, 'holy'), harm(t, 'X', 5, 'slashing')]).toEqual([2, 2, 0, 10, 5]);
    expect((['poisoned', 'bleeding', 'frightened', 'sleeping', 'stunned', 'weakened'] as const).map((c) => cond(t, 'X', c))).toEqual([false, false, false, false, true, true]);
  });
});

describe('audit: Mire Titan', () => {
  const T: Roll = [8, 3, 'Tentacle'], ok: Roll = [20, 19, 'Tentacle'], no: Roll = [20, 2, 'Tentacle'];
  it('audit mon.mire-titan (10111): the whole profile', () => { expect(profile(lay(TITAN, [0, 0], { A: [9, 0] }))).toEqual([70, 4, 4, 9, 74, 3]); });
  it('audit mon.mire-titan.drag-under (10120) and mon.mire-titan.multi-attack (10123): the one at 2" is dragged in first, then each in turn, and the Bite swallows whom the Tentacle holds', () => {
    const t = lay(TITAN, [0, 0], { A: [3, 0], B: [4, 2] }, { B: { hp: 50 } }).dice(T, no, T, ok, T, ok, [10, 5, 'Bite'], [20, 2]).start('X');
    expect(attacks(t)).toEqual(['Tentacle>B', 'Tentacle>A', 'Tentacle>B', 'Bite>B']);
    expect([lost(t, 'A'), lost(t, 'B', 50), t.u('B').at, t.left, at(t, 'X')]).toEqual([3, 11, 'swallowed', 0, [0, 0]]);
  });
  it('audit mon.mire-titan.drag-under (10120): 2" away is within reach, and 3" away makes the step invalid', () => {
    expect(steps(lay(TITAN, [0, 0], { A: [4, 1] }).free().start('X'))).toEqual(['Drag Under']);
    const far = lay(TITAN, [0, 0], { A: [5, 1] }).free().start('X');
    expect([steps(far), at(far, 'X')[0] > 0, attacks(far).length]).toEqual([[], true, 4]);
  });
  it('audit mon.mire-titan.tentacle (10124): one who cannot be Pulled is not preferred, and becomes Immobilized all the same', () => {
    const t = lay(TITAN, [0, 0], { A: [3, 0], B: [4, 2] }, { B: { rules: ['sa.unyielding-form'] } }).dice(T, ok, T, no, T, ok, [10, 5, 'Bite']).start('X');
    expect(attacks(t).slice(0, 2)).toEqual(['Tentacle>A', 'Tentacle>B']);
    expect([at(t, 'B'), has(t, 'B', 'immobilized')]).toEqual([[4, 2], true]);
  });
  it('audit mon.mire-titan.tentacle (10124), bite (10125), and swallow-whole (10130): AV that stops the whole blow stops the Checks too', () => {
    const t = give(lay(TITAN, [0, 0], { A: [3, 1] }, { A: { av: 20 } }), 'A', 'immobilized').dice(T, T, T, [10, 5, 'Bite']).start('X');
    expect([lost(t, 'A'), t.u('A').at, t.left]).toEqual([0, 'in', 0]);
  });
  it('audit mon.mire-titan.swim (10128) and amphibious (10129): 6" in Deep Water and 4" on land, and the Tentacles strike from it without Disadvantage', () => {
    const t = flood(lay(TITAN, [0, 0], { A: [9, 1] }));
    expect([speed(t, 'swim'), speed(t, 'walk')]).toEqual([6, 4]);
    t.dice(T, ok, ok, T, ok, ok, T, ok, ok, [10, 5, 'Bite']).start('X');
    expect([at(t, 'X')[0], lost(t, 'A'), base(t)]).toEqual([6, 14, [1, 1, 1, 1]]);
  });
  it('audit mon.mire-titan.unyielding-form (10131): neither moved nor Prone by an ability of a Hero, though a Slide is not named', () => {
    const t = lay(TITAN, [5, 0], { A: [4, 1] });
    ops(t, 'A', [{ op: 'push', to: 'tgt', d: 3 }, { op: 'cond', to: 'tgt', c: 'prone' }], 'X');
    expect([at(t, 'X'), has(t, 'X', 'prone')]).toEqual([[5, 0], false]);
  });
});

describe('audit: Black Dragon', () => {
  /** Without Acid Spit, which would replace the normal attack every time (R-06). */
  const dry = (t: Table): Table => t.set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => !r.r.endsWith('.acid-spit')); });
  const lineOf = (k: number): Roll[] => [[6, 5, S1], [8, k, 'Acid'], [8, k, 'Acid'], [8, k, 'Acid'], [8, k, 'Acid']];
  it('audit mon.black-dragon (10133): the whole profile', () => { expect(profile(lay(DRAGON, [0, 0], { A: [9, 0] }))).toEqual([78, 6, 7, 10, 106, 3]); });
  it('audit mon.black-dragon.acid-breath (10142): reaches 14" and no farther, and spares no ally in the line', () => {
    const t = lay(DRAGON, [0, 0], { W: [8, 1], A: [16, 1] }, { W: { m: ZOMBIE }, A: { av: 9 } }), was = t.u('W').hp; t.dice(...lineOf(2)).start('X');
    expect([lost(t, 'A'), lost(t, 'W', was), attacks(t)]).toEqual([8, Math.min(8, was), []]);
    const far = lay(DRAGON, [0, 0], { A: [17, 1] }).free().start('X');
    expect(steps(far)).toEqual([]);
  });
  it('audit mon.black-dragon.multi-attack (10145), bite (10146), and claws (10147): AV stops piercing and slashing, never the acid, and the Claws go on to the next', () => {
    const t = dry(lay(DRAGON, [0, 0], { A: [3, 1] }, { A: { av: 3 } })).dice([6, 1, S1], [12, 2, 'Bite'], [6, 4, 'Bite'], [10, 7, 'Claws'], [10, 2, 'Claws']).start('X');
    expect([lost(t, 'A'), attacks(t)]).toEqual([8, ['Bite>A', 'Claws>A', 'Claws>A']]);
    const two = dry(lay(DRAGON, [0, 0], { A: [3, 0], B: [3, 2] }, { A: { hp: 1 } })).dice([6, 1, S1], [12, 5, 'Bite'], [6, 2, 'Bite'], [20, 5, 'Injuries'], [10, 3, 'Claws'], [10, 4, 'Claws']).start('X');
    expect([attacks(two), lost(two, 'B')]).toEqual([['Bite>A', 'Claws>B', 'Claws>B'], 7]);
  });
  it('audit mon.black-dragon.fly (10150), swim (10151), and amphibious (10152): 12", 7", and 7" on foot', () => {
    const t = flood(lay(DRAGON, [0, 0], { A: [9, 1] }));
    expect([speed(t, 'fly'), speed(t, 'swim'), speed(t, 'walk')]).toEqual([12, 7, 7]);
    const w = dry(flood(lay(DRAGON, [0, 0], { A: [3, 1] }))).dice([6, 1, S1], [12, 2], [6, 4], [10, 7], [10, 2]).start('X');
    expect(base(w)).toEqual([2, 1, 1]);
  });
  it('audit mon.black-dragon.immune (10153): acid alone, and Frightened alone', () => {
    const t = lay(DRAGON, [0, 0], { A: [9, 0] });
    expect([harm(t, 'X', 9, 'acid'), harm(t, 'X', 9, 'poison'), cond(t, 'X', 'frightened'), cond(t, 'X', 'stunned')]).toEqual([0, 9, false, true]);
  });
  it('audit mon.black-dragon.frightful-presence (10154): 6" and not 7", a Hidden Hero too, and never a Monster', () => {
    const t = lay(DRAGON, [0, 0], { A: [8, 1], B: [9, 1], W: [3, 1] }, { A: { hidden: true }, W: { m: ZOMBIE } }).dice([20, 3, 'Frightful']).start('A');
    expect(has(t, 'A', 'frightened')).toBe(true);
    t.end().dice().start('B');
    expect([has(t, 'B', 'frightened'), t.last.filter((e) => e.t === 'check')]).toEqual([false, []]);
  });
  it('audit mon.black-dragon.acid-spit (10155): 2d6 acid, whatever the AV, on one enemy only', () => {
    let seen = 0;
    for (let i = 1; i < 60 && !seen; i++) {
      // RC532 7878: only while their "normal attack" is not "also legal this activation": here they cannot move, and nobody is in reach.
      const t = lay(DRAGON, [0, 0], { A: [6, 1], B: [6, 2] }, { A: { av: 20 }, B: { av: 20 } }, { seed: i }).set((x) => { x.units.find((u) => u.mon)!.cond.push({ c: 'immobilized' } as never); }).start('X');
      if (attacks(t).length || steps(t).length) continue;
      seen = lost(t, 'A') + lost(t, 'B'); expect(Math.min(lost(t, 'A'), lost(t, 'B'))).toBe(0); expect(seen).toBeGreaterThanOrEqual(2); expect(seen).toBeLessThanOrEqual(12);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('audit: The Hollow Crown', () => {
  const calm = (t: Table): Table => off(t, 'command-the-forsaken', 'imperial-verdict');
  it('audit mon.the-hollow-crown-of-the-ashlands (10205): the whole profile, at Boss Scale 4', () => { expect(profile(lay(CROWN, [0, 0], { A: [9, 0] }))).toEqual([112 * SCALE, 7, 6, 10, 200, 1]); });
  it('audit mon.the-hollow-crown-of-the-ashlands.command-the-forsaken (10214): a third Undead at 9" does not count, one at 8" does, and the living never', () => {
    const go = (x: number, m = ZOMBIE): number => units(lay(CROWN, [0, 0], { A: [23, 5], S: [1, 2], U: [2, 2], V: [x, 0] }, { S: { m: ZOMBIE }, U: { m: ZOMBIE }, V: { m } }).dice([6, 1, 'Crown'], ...(x === 8 && m === ZOMBIE ? [[6, 1, S2]] as Roll[] : [[6, 6, S1], ...spots] as Roll[])).start('X'), KNIGHT).length;
    expect([go(9), go(8), go(8, 'mon.dire-wolf')]).toEqual([2, 0, 2]);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.imperial-verdict (10215): the nearest, not the weakest; every objective is dropped; 1 AP less in the next activation only', () => {
    const t = off(lay(CROWN, [0, 0], { A: [5, 0], B: [8, 0] }, { B: { hp: 3 } }), 'command-the-forsaken');
    for (const key of ['relic', 'idol']) { ops(t, 'X', [{ op: 'object', how: 'place', at: 'tgt', key, kind: 'objective', name: key, carry: true, x: { goal: 1 } } as Op], 'A'); ops(t, 'X', [{ op: 'object', how: 'take', of: `obj:${key}`, to: 'tgt' } as Op], 'A'); }
    const held = (): number => (t.s.objs as unknown as { held?: number }[]).filter((o) => o.held === t.id('A')).length;
    const had = held(); expect(had).toBeGreaterThan(0);
    t.dice([6, 1, 'Crown'], [6, 5, S2], [20, 2, 'Imperial'], [6, 2], [6, 2], [6, 2]).start('X');
    expect([held(), has(t, 'A', 'weakened'), has(t, 'B', 'weakened'), attacks(t)]).toEqual([0, true, false, ['Withering Sceptre>A']]);
    t.end().round().free().start('A'); const ap = t.u('A').ap; t.end().round().start('A');
    expect(t.u('A').ap - ap).toBe(1);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.imperial-verdict (10215): 12" and not 13"', () => {
    const go = (x: number, more: Roll[]): Table => off(lay(CROWN, [0, 0], { A: [x, 0] }), 'command-the-forsaken').dice([6, 1, 'Crown'], [6, 5, S2], ...more).start('X');
    expect([has(go(12, [[20, 2, 'Imperial']]), 'A', 'weakened'), has(go(13, []), 'A', 'weakened')]).toEqual([true, false]);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.withering-sceptre (10218): 3d6 + 4 at 2", AV is no help, and the approach ends where the Reach begins (RC532 7787)', () => {
    const t = calm(lay(CROWN, [0, 0], { A: [7, 0] }, { A: { av: 9 } })).dice([6, 1, 'Crown'], [6, 1, S2], [6, 2], [6, 2], [6, 2]).start('X');
    expect([lost(t, 'A'), has(t, 'A', 'cursed'), at(t, 'X')[0]]).toEqual([10, true, 5]);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.crown-of-dust (10223): 10" and not 11", and half of 7 is 3', () => {
    const t = calm(lay(CROWN, [0, 0], { A: [10, 0], B: [11, 0] })).dice([6, 6, 'Crown'], [20, 19, 'Crown'], [8, 3, 'Crown'], [8, 4, 'Crown'], [6, 1, S2]).start('X');
    expect([lost(t, 'A'), lost(t, 'B'), t.left]).toEqual([3, 0, 0]);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.faceless-dread (10224): an Aura: 6" and not 7", not through a wall, and only at the start', () => {
    const go = (x: number, wall = false): Table => lay(CROWN, [0, 0], { A: [x, 0] }, {}, { h: 1, ground: (g) => { if (wall) g[0][3] = '#'; } }).free().start('A');
    const dread = (t: Table): number => t.evs('check').filter((e) => String(e.why).includes('Faceless')).length;
    expect([dread(go(6)), dread(go(7)), dread(go(6, true)), dread(go(7).move(6, 0))]).toEqual([1, 0, 0, 0]);
  });
  it('audit mon.the-hollow-crown-of-the-ashlands.fly (10221), undead (10222), and resistant (10225): 6" of flight, 5 arcane is 2, holy is not doubled', () => {
    const t = lay(CROWN, [0, 0], { A: [9, 0] });
    expect([speed(t, 'fly'), harm(t, 'X', 5, 'arcane'), harm(t, 'X', 5, 'necrotic'), harm(t, 'X', 5, 'holy')]).toEqual([6, 2, 5, 5]);
    expect((['poisoned', 'bleeding', 'frightened', 'sleeping', 'weakened'] as const).map((c) => cond(t, 'X', c))).toEqual([false, false, false, false, true]);
  });
});

describe('audit: The Last Colossus', () => {
  const SD = 'Sweeping';
  it('audit mon.the-last-colossus (10227): the whole profile', () => { expect(profile(lay(COLOSSUS, [0, 0], { A: [9, 0] }))).toEqual([96 * SCALE, 7, 6, 10, 200, 3]); });
  it('audit mon.the-last-colossus.seismic-stride (10236): allies and Hidden enemies beside the way suffer, AV counts, those at 2" and the one they stop beside do not', () => {
    const t = lay(COLOSSUS, [0, 0], { A: [9, 1], B: [5, 3], Z: [6, 4], E: [4, 5] }, { B: { hidden: true, av: 2 }, Z: { m: ZOMBIE }, E: { hidden: true } }).free();
    let k = 0; while (steps(t).length === 0 && k++ < 40) { t.set((s) => { s.units[t.id('X')].sq = t.sq(0, 0); s.units[t.id('A')].hp = 90; }); t.end().round().start('X'); }
    expect(steps(t)).toEqual(['Seismic Stride']);
    expect(at(t, 'X')).toEqual([6, 0]);
    expect([has(t, 'B', 'prone'), has(t, 'Z', 'prone'), has(t, 'A', 'prone'), has(t, 'E', 'prone')]).toEqual([true, false, false, false]);
    expect([lost(t, 'B') > 0, lost(t, 'B') <= 10, lost(t, 'E')]).toEqual([true, true, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('audit mon.the-last-colossus.multi-attack (10239) and ruin-hammer (10240): 2d8 + 4 against AV, and a Hero at 0 HP is still the nearest visible enemy, because no "above 0 HP" is printed as in 10194', () => {
    const t = lay(COLOSSUS, [0, 0], { A: [3, 1] }, { A: { av: 5 } }).dice([6, 1, SD], [8, 2, 'Ruin'], [8, 3, 'Ruin'], [8, 2, 'Ruin'], [8, 5, 'Ruin']).start('X');
    expect([lost(t, 'A'), t.left]).toEqual([4 + 6, 0]);
    const u = lay(COLOSSUS, [0, 0], { A: [3, 1], B: [3, 2] }, { A: { hp: 1 } }).free().start('X');
    expect([attacks(u), u.u('A').hp, lost(u, 'B')]).toEqual([['Ruin Hammer>A', 'Ruin Hammer>A'], 0, 0]);
  });
  it('audit mon.the-last-colossus.sweeping-devastation (10244): it does not outlast the activation', () => {
    const t = lay(COLOSSUS, [0, 0], { A: [3, 1], B: [4, 2] }).dice([6, 6, SD], [8, 2], [8, 3], [8, 2], [8, 3]).start('X').end();
    t.dice([8, 8], [8, 1], [8, 3], [8, 2], [8, 3]).start('X');
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
  });
  it('audit mon.the-last-colossus.sweeping-devastation (10244): allies of the Colossus beside the target suffer it too, and nobody at 2"', () => {
    const t = lay(COLOSSUS, [0, 0], { A: [3, 1], K: [4, 1], B: [5, 1] }, { K: { m: KNIGHT, av: 0 } }), was = t.u('K').hp;
    t.dice([6, 6, SD], [8, 8], [8, 1], [8, 3], [6, 2], [6, 3], [8, 2], [8, 3]).start('X');
    expect([lost(t, 'K', was), lost(t, 'B'), t.left]).toEqual([5, 0, 0]);
  });
  it('audit mon.the-last-colossus.siege-frame (10245): LVL 4 or lower or no LVL at all is halved, every type, and LVL 5 is not', () => {
    const t = lay(COLOSSUS, [0, 0], { A: [9, 0], Z: [9, 2], K: [9, 4] }, { A: { lvl: 0 }, Z: { m: ZOMBIE, lvl: 4 }, K: { m: KNIGHT, lvl: 5 } });
    expect([harm(t, 'X', 7, 'slashing', t.id('A')), harm(t, 'X', 7, 'holy', t.id('Z')), harm(t, 'X', 7, 'holy', t.id('K'))]).toEqual([3, 3, 7]);
  });
  it('audit mon.the-last-colossus.construct (10243), unyielding-form (10246), and siege-monster (10247)', () => {
    const t = lay(COLOSSUS, [5, 0], { A: [4, 1] });
    expect((['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'prone', 'cursed'] as const).map((c) => cond(t, 'X', c))).toEqual([false, false, false, false, false, false, true]);
    ops(t, 'A', [{ op: 'pull', to: 'tgt', d: 3 }, { op: 'push', to: 'tgt', d: 3 }], 'X');
    expect([at(t, 'X'), t.u('X').rules.some((r) => (r as unknown as { r: string }).r === 'sa.siege-monster')]).toEqual([[5, 0], true]);
  });
});

describe('audit: Avatar of the Old Growth', () => {
  const calm = (t: Table): Table => off(t, 'awaken-the-grove', 'entangling-field');
  const SP = 'Strangling';
  it('audit mon.avatar-of-the-old-growth (10249): the whole profile', () => { expect(profile(lay(AVATAR, [0, 0], { A: [9, 0] }))).toEqual([102 * SCALE, 7, 7, 10, 200, 3]); });
  it('audit mon.avatar-of-the-old-growth.awaken-the-grove (10258): it ends the activation even with an enemy beside them', () => {
    const t = lay(AVATAR, [0, 0], { A: [3, 1] }).dice([6, 1, SP], [6, 6, S1], ...spots).start('X');
    expect([units(t, 'mon.briarling').length, attacks(t), t.left]).toEqual([2, [], 0]);
    for (const b of units(t, 'mon.briarling')) { const [x, y] = at(t, b), dx = Math.max(0, x - 2), dy = Math.max(0, y - 2); expect(dx * dx + dy * dy).toBeLessThanOrEqual(64); }
  });
  it('audit mon.avatar-of-the-old-growth.entangling-field (10259): "within 6"" is no Aura, so the ground behind a wall changes too; 7" away does not', () => {
    const t = off(lay(AVATAR, [0, 0], { A: [12, 1] }, {}, { ground: (g) => { for (const r of g) r[4] = '#'; } }), 'awaken-the-grove').dice([6, 1, SP], [6, 5, S2]).start('X');
    expect([rough(t, 3, 1), rough(t, 4, 1), rough(t, 6, 1), rough(t, 8, 1), rough(t, 9, 1)]).toEqual([true, false, true, true, false]);
  });
  it('audit mon.avatar-of-the-old-growth.entangling-field (10259): with everybody Immobilized the ground still changes; the condition lasts through the target\'s next activation', () => {
    const t = off(give(lay(AVATAR, [0, 0], { A: [12, 1] }), 'A', 'immobilized'), 'awaken-the-grove').dice([6, 1, SP], [6, 5, S2]).start('X');
    expect([rough(t, 5, 1), t.left]).toEqual([true, 0]);
    const u = off(lay(AVATAR, [0, 0], { A: [20, 1], B: [12, 1] }), 'awaken-the-grove').dice([6, 1, SP], [6, 5, S2], [20, 2, 'Entangling']).start('X').end().free().round();
    expect([has(u, 'A', 'immobilized'), has(u, 'B', 'immobilized')]).toEqual([false, true]);
    u.start('B').end();
    expect(has(u, 'B', 'immobilized')).toBe(false);
  });
  const FIELD = 'closer mon.avatar-of-the-old-growth.entangling-field (10259)', EF = 'Entangling';
  const field = (t: Table, ...r: Roll[]): Table => off(t, 'awaken-the-grove').dice([6, 1, SP], [6, 5, S2], ...r);
  const checked = (t: Table): string[] => (t.last.filter((e) => e.t === 'check' && String(e.why).includes(EF)) as unknown as { u: number }[]).map((e) => t.u(e.u).name);
  it(`${FIELD}: 6" is measured from the nearest square of a Huge body, diagonals too; Cover Terrain stays Cover, and Impassable and Blocking Terrain stay as they are`, () => {
    const t = field(lay(AVATAR, [0, 0], { A: [20, 1] }, {}, { h: 10, ground: (g) => { g[5][3] = 'c'; g[5][4] = 'i'; g[5][5] = '#'; } })).start('X');
    // Nobody is within the perception range of 12", so there is no Check. A diagonal counts 1.5" (604). From (2, 2): 6", 6.5", 6", 6.5", 6", and 7".
    expect([[8, 2], [8, 3], [7, 4], [7, 5], [6, 6], [6, 7]].map(([x, y]) => rough(t, x, y))).toEqual([true, false, true, false, true, false]);
    expect([rough(t, 0, 8), rough(t, 0, 9), rough(t, 1, 1)]).toEqual([true, false, true]);
    expect([rough(t, 3, 5), rough(t, 4, 5), rough(t, 5, 5)]).toEqual([true, false, false]);
    expect([3, 4, 5].map((x) => t.s.map.type[t.sq(x, 5)])).toEqual([1, 2, 3]);
  });
  it(`${FIELD}: the nearest one alone is Checked, passed over if Immobilized or Hidden, at a distance beyond 6" also; a pass brings nothing`, () => {
    const t = field(give(lay(AVATAR, [0, 0], { A: [12, 1], B: [13, 1], D: [14, 1], E: [15, 1] }, { B: { hidden: true } }), 'A', 'immobilized'), [20, 19, EF]).start('X');
    expect([checked(t), ['B', 'D', 'E'].map((k) => has(t, k, 'immobilized')), rough(t, 8, 1), t.left]).toEqual([['D'], [false, false, false], true, 0]);
  });
  it(`${FIELD}: at an equal distance the one with the lower HP (7685), and no ally of the Avatar`, () => {
    const t = field(lay(AVATAR, [0, 0], { A: [12, 0], B: [12, 2], Z: [6, 1] }, { B: { hp: 40 }, Z: { m: 'mon.briarling' } }), [20, 2, EF]).start('X');
    expect([checked(t), has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), has(t, 'Z', 'immobilized')]).toEqual([['B'], false, true, false]);
  });
  it(`${FIELD}: with nobody to be seen the ground changes and no Check is rolled; on a 4 nothing happens`, () => {
    const wall = { ground: (g: string[][]): void => { for (const r of g) r[10] = '#'; } };
    const t = field(lay(AVATAR, [0, 0], { A: [12, 1] }, {}, wall)).start('X');
    expect([checked(t), has(t, 'A', 'immobilized'), rough(t, 4, 1)]).toEqual([[], false, true]);
    const u = off(lay(AVATAR, [0, 0], { A: [20, 1] }), 'awaken-the-grove').dice([6, 1, SP], [6, 4, S2]).start('X');
    expect([checked(u), rough(u, 4, 1), u.left]).toEqual([[], false, 0]);
  });
  it(`${FIELD}: the activation goes on: 7" through their own thicket is 3 squares, and beside an enemy the whole Multi-Attack follows`, () => {
    const t = field(lay(AVATAR, [0, 0], { A: [13, 1] }), [20, 19, EF]).start('X');
    expect(at(t, 'X')).toEqual([3, 0]);
    const u = off(lay(AVATAR, [0, 0], { A: [3, 1] }), 'awaken-the-grove').dice([6, 1, SP], [6, 5, S2], [20, 2, EF], [6, 2], [6, 2], [6, 2], [6, 2], [8, 2], [20, 19]).start('X');
    expect([attacks(u), u.left]).toEqual([['Crushing Limb>A', 'Crushing Limb>A', 'Impaling Root>A'], 0]);
  });
  it(`${FIELD}: a Hero pays double in it until the end of the round, and no longer; ground that was Difficult before stays so`, () => {
    const t = field(lay(AVATAR, [0, 0], { A: [8, 5] }, {}, { h: 12, ground: (g) => { g[11][23] = 'd'; } }), [20, 19, EF]);
    t.set((s) => { s.units[t.id('X')].cond.push({ c: 'immobilized' } as never); });
    t.start('X');
    // 7 and 5 is 6.5" away, so only the squares from 6 on are Difficult.
    expect([at(t, 'X'), rough(t, 7, 5), rough(t, 6, 5), rough(t, 5, 5), rough(t, 4, 5)]).toEqual([[0, 0], false, true, true, true]);
    t.end().free().start('A');
    const spd = speedOf(t.s, t.u('A'), 'walk') / 2;
    expect(spd).toBe(5);
    // 1" to column 7, then 2" for each of columns 6 and 5: all 5" of it, and not the 7" that column 4 would take.
    expect(() => t.move(4, 5)).toThrow();
    t.move(5, 5);
    expect(at(t, 'A')).toEqual([5, 5]);
    t.end().round();
    expect([rough(t, 5, 5), !!(t.s.map.tags[t.sq(23, 11)] & TAG.difficult)]).toEqual([false, true]);
    t.start('A').move(10, 5);
    expect(at(t, 'A')).toEqual([10, 5]);
  });
  it('audit mon.avatar-of-the-old-growth.multi-attack (10262), crushing-limb (10263), and impaling-root (10264): the Limbs fall on the held one beside them, the Root goes to the free one at 2"', () => {
    const t = calm(give(lay(AVATAR, [0, 0], { A: [3, 0], B: [4, 2] }, { A: { av: 1 }, B: { av: 1 } }), 'A', 'immobilized')).dice([6, 1, SP], [6, 1, S2], [6, 2], [6, 2], [6, 2], [6, 2], [8, 2], [20, 19]).start('X');
    expect([attacks(t), lost(t, 'A'), lost(t, 'B'), has(t, 'B', 'immobilized')]).toEqual([['Crushing Limb>A', 'Crushing Limb>A', 'Impaling Root>B'], 14, 4, false]);
  });
  it('audit mon.avatar-of-the-old-growth.strangling-spores (10360): 6" and not 7", and half of 7 is 3', () => {
    const t = calm(lay(AVATAR, [0, 0], { A: [8, 1], B: [9, 1] }).set((x) => { x.units.find((u) => u.mon)!.cond.push({ c: 'immobilized' } as never); })).dice([6, 6, SP], [20, 19, SP], [8, 3, SP], [8, 4, SP], [6, 1, S2]).start('X');
    expect([lost(t, 'A'), lost(t, 'B'), t.left]).toEqual([3, 0, 0]);
  });
  // RC532 772: "Find who is affected as for an Aura of that size", which Blocking Terrain stops (751). RC531 asked for no such thing.
  it('audit mon.avatar-of-the-old-growth.strangling-spores (10360, 772): a full wall between them stops the spores', () => {
    const t = calm(lay(AVATAR, [0, 0], { A: [8, 1], B: [9, 1] }, {}, { ground: (g) => { for (const r of g) r[4] = '#'; } })).dice([6, 6, SP], [6, 1, S2]).start('X');
    expect([lost(t, 'A'), lost(t, 'B'), t.left]).toEqual([0, 0, 0]);
  });
  it('audit mon.avatar-of-the-old-growth.verdant-regeneration (10269): 24 HP at Boss Scale 4, never above the maximum, and poison does not stop it', () => {
    const t = lay(AVATAR, [0, 0], { A: [12, 1], B: [12, 2] });
    const phase = (): number => { const was = t.u('X').hp; t.run((g) => { g.fire('monsterPhaseStart', { u: t.id('X') }); }); return t.u('X').hp - was; };
    harm(t, 'X', 40, 'poison');
    expect([phase(), phase(), phase()]).toEqual([24, 16, 0]);
  });
  it('audit mon.avatar-of-the-old-growth.plant (10267) and vulnerable (10270)', () => {
    const t = lay(AVATAR, [0, 0], { A: [9, 0] });
    expect([harm(t, 'X', 5, 'fire'), harm(t, 'X', 5, 'acid'), cond(t, 'X', 'poisoned'), cond(t, 'X', 'bleeding'), cond(t, 'X', 'weakened')]).toEqual([10, 5, false, false, true]);
  });
});

describe('audit: The Broodmother Prime', () => {
  const calm = (t: Table): Table => off(t, 'spawn-brood', 'skitter-and-strike');
  const W = 'Entombing';
  it('audit mon.the-broodmother-prime (10272): the whole profile, with a Climb of 7" (10290)', () => { const t = lay(BROOD, [0, 0], { A: [9, 0] }); expect(profile(t)).toEqual([114 * SCALE, 6, 7, 10, 200, 3]); expect(t.u('X').rules).toContainEqual(expect.objectContaining({ r: 'sa.climb', v: { x: 7 } })); });
  it('audit mon.the-broodmother-prime.spawn-brood (10281): two Widows within 6" of any of her squares, and it ends beside an enemy too', () => {
    const t = lay(BROOD, [0, 0], { A: [3, 1] }).dice([6, 1, W], [6, 6, S1], ...spots).start('X');
    expect([units(t, 'mon.giant-black-widow').length, attacks(t), t.left]).toEqual([2, [], 0]);
    for (const b of units(t, 'mon.giant-black-widow')) { const [x, y] = at(t, b), dx = Math.max(0, x - 2), dy = Math.max(0, y - 2); expect(dx * dx + dy * dy).toBeLessThanOrEqual(36); }
  });
  it('audit mon.the-broodmother-prime.skitter-and-strike (10282): half of 7" is 3", in place of the normal movement, and the Advantage is gone the next time', () => {
    const t = off(lay(BROOD, [0, 0], { A: [12, 1] }), 'spawn-brood').dice([6, 1, W], [6, 5, S2]).start('X');
    expect([at(t, 'X')[0], attacks(t)]).toEqual([3, []]);
    const u = off(lay(BROOD, [0, 0], { A: [4, 1] }), 'spawn-brood').free();
    let k = 0; while (!steps(u).length && k++ < 60) u.end().round().set((s) => { s.units[u.id('A')].hp = 90; s.units[u.id('X')].sq = u.sq(0, 0); }).start('X');
    expect(base(u).slice(-3)).toEqual([3, 2, 2]);
    u.end().set((s) => { s.units[u.id('A')].hp = 90; }).start('X');
    expect(base(u)).toEqual([2, 1, 1]);
  });
  it('audit mon.the-broodmother-prime.multi-attack (10285), massive-bite (10286), crushing-legs (10287), and lethal-venom (10291): a Bite that AV stops calls for no Check', () => {
    const t = calm(lay(BROOD, [0, 0], { A: [3, 1] }, { A: { av: 7 } })).dice([6, 1, W], [6, 1, S2], [8, 2, 'Bite'], [8, 1, 'Bite'], [8, 5, 'Legs'], [8, 7, 'Legs']).start('X');
    expect([lost(t, 'A'), has(t, 'A', 'poisoned'), t.left]).toEqual([1 + 3, false, 0]);
  });
  it('audit mon.the-broodmother-prime.entombing-web (10292): it catches an ally too, never shakes her when it lies on her, and nothing happens with nobody in range', () => {
    const t = calm(lay(BROOD, [0, 0], { A: [4, 1], Z: [4, 2] }, { Z: { m: ZOMBIE } })).free();
    let k = 0; while (!has(t, 'A', 'immobilized') && k++ < 60) t.end().round().set((s) => { s.units[t.id('A')].hp = 90; s.units[t.id('X')].sq = t.sq(0, 0); }).start('X');
    expect([has(t, 'A', 'immobilized'), has(t, 'X', 'immobilized'), !!t.u('X').mon!.shaken, attacks(t).length]).toEqual([true, false, false, 3]);
    const far = calm(lay(BROOD, [0, 0], { A: [22, 5] })).dice([6, 6, W], [6, 1, S2]).start('X');
    expect(has(far, 'A', 'immobilized')).toBe(false);
  });
  it('audit mon.the-broodmother-prime.web-tyrant (10293): a Widow at 8", not at 9", no Tarantula, no other ally, and no spider of the other side', () => {
    const adv = (x: number, m: string): boolean => { const t = lay(BROOD, [0, 0], { W: [x, 1], A: [x + 1, 1] }, { W: { m } }).free().start('W'); return (t.last.find((e) => e.t === 'damage.roll')?.adv as unknown[]).length > 0; };
    // RC531 (10386): "Allied **Giant Black Widows** within **8"** roll their base damage dice with **Advantage**": a Tarantula no longer does.
    expect([adv(10, 'mon.giant-black-widow'), adv(11, 'mon.giant-black-widow'), adv(10, 'mon.giant-tarantula'), adv(10, 'mon.dire-wolf')]).toEqual([true, false, false, false]);
  });
  it('audit mon.the-broodmother-prime.terror-aura (10294): 8" and not 9", and no Monster', () => {
    const go = (x: number): number => lay(BROOD, [0, 0], { A: [x, 1] }).free().start('A').evs('check').length;
    expect([go(10), go(11)]).toEqual([1, 0]);
  });
});

describe('audit: Captain Veyr', () => {
  const calm = (t: Table): Table => off(t, 'rally-the-damned', 'mark-the-living');
  it('audit mon.captain-veyr-of-the-forsaken (10296): the whole profile', () => { expect(profile(lay(VEYR, [0, 0], { A: [9, 0] }))).toEqual([104 * SCALE, 7, 7, 10, 200, 1]); });
  it('audit mon.captain-veyr-of-the-forsaken.rally-the-damned (10305): the Knights just placed strike too, each once, at the nearest, and nobody who is not Undead', () => {
    let t!: Table;
    for (let seed = 1; seed < 400; seed++) {
      t = lay(VEYR, [0, 0], { A: [1, 0], Z: [2, 0], D: [2, 1] }, { Z: { m: ZOMBIE }, D: { m: 'mon.dire-wolf' } }, { h: 3, w: 8, seed }).start('X');
      if (units(t, KNIGHT).some((i) => Math.max(...at(t, i).map((v, k) => Math.abs(v - at(t, 'A')[k]))) === 1)) break;
    }
    const by = t.last.filter((e) => e.t === 'attack').map((e) => Number(e.u)), a = at(t, 'A');
    const near = [t.id('Z'), ...units(t, KNIGHT)].filter((i) => { const [x, y] = at(t, i); return Math.max(Math.abs(x - a[0]), Math.abs(y - a[1])) === 1; });
    expect(near.length).toBeGreaterThan(1);
    expect([...by].sort()).toEqual([...near].sort());
  });
  it('audit mon.captain-veyr-of-the-forsaken.mark-the-living (10306): 10" and not 11", and it goes by current HP, whoever is nearest', () => {
    const t = off(lay(VEYR, [0, 0], { A: [1, 0], B: [10, 0], E: [11, 0] }, { A: { hp: 20 }, B: { hp: 40 }, E: { hp: 80 } }), 'rally-the-damned').dice([6, 5, S2], [6, 2], [6, 2], [4, 1], [6, 2], [6, 2], [4, 1]).start('X');
    expect([has(t, 'A', 'cursed'), has(t, 'B', 'cursed'), has(t, 'E', 'cursed'), attacks(t)]).toEqual([false, true, false, ['Doomblade>A', 'Doomblade>A']]);
  });
  it('audit mon.captain-veyr-of-the-forsaken.multi-attack (10309): Cursed, base dice with Advantage in each activation of Relentless Assault', () => {
    const t = give(calm(lay(VEYR, [0, 0], { A: [1, 0] })), 'A', 'cursed').free().start('X').end().start('X');
    expect(t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.adv as unknown[]).length)).toEqual([1, 1]);
  });
  it('audit mon.captain-veyr-of-the-forsaken.doomblade (10310): AV stops the slashing alone', () => {
    const t = calm(lay(VEYR, [0, 0], { A: [1, 0] }, { A: { av: 20 } })).dice([6, 1, S2], [6, 2], [6, 3], [4, 3], [6, 2], [6, 3], [4, 2]).start('X');
    expect(lost(t, 'A')).toBe(5);
  });
  it('audit mon.captain-veyr-of-the-forsaken.evasive (10314): melee has Disadvantage, and a ranged attack has none', () => {
    const dis = (x: number, w: string): string => { const t = lay(VEYR, [0, 0], { A: [x, 0] }, { A: { plain: [3, 3, 0, 0], rec: { items: [{ e: w, q: 1 }] } } }).free().start('A').act('attack:0', 'X'); return (t.last.find((e) => e.t === 'damage.roll')?.dis as string[]).filter((d) => d === 'Evasive').join(); };
    expect([dis(1, 'wpn.longsword'), dis(6, 'wpn.shortbow')]).toEqual(['Evasive', '']);
  });
  it('audit mon.captain-veyr-of-the-forsaken.cursed-command (10315) and terror-aura (10316): 8" and not 9", where the activation ends', () => {
    const t = lay(VEYR, [0, 0], { A: [9, 0], B: [8, 0] }).free().start('A');
    expect(t.evs('check')).toHaveLength(0);
    t.move(8, 1).end(); expect(has(t, 'A', 'cursed')).toBe(false);
    const u = lay(VEYR, [0, 0], { A: [8, 0] }).free().start('A');
    expect([u.evs('check').length, has(u.end(), 'A', 'cursed')]).toEqual([1, true]);
  });
  it('audit mon.captain-veyr-of-the-forsaken.undead (10313)', () => {
    const t = lay(VEYR, [0, 0], { A: [9, 0] });
    expect((['poisoned', 'bleeding', 'frightened', 'sleeping', 'weakened', 'prone'] as const).map((c) => cond(t, 'X', c))).toEqual([false, false, false, false, true, true]);
  });
});
