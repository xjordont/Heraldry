// The auditor's tests of The Quake (13062) and The Undermarches Outpost Raid (13127). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { C, table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { addCond } from '../../src/engine/unit.ts';
import { G2, hasLos, losToSq, view } from '../../src/engine/space.ts';

const Q = 'scn.undermarches-3', R = 'scn.undermarches-4';
const ELF = 'mon.outpost-commander-deep-elf', DWARF = 'mon.outpost-commander-dwarf-commander', ROCK = 'mon.rock-elemental-guardian';
beforeAll(async () => { await load('scn-undermarches-2'); });

const through = (t: Scene, n: number): Scene => { while (!t.end_ && t.s.round <= n) t.round(); return t; };
const beamIds = (t: Scene): string[] => t.s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id);
const standing = (t: Scene, n: number): Scene => t.set((s) => { s.scen.fallen = beamIds(t).slice(n); });
const has = (t: { u(w: string): { cond: { c: string }[] } }, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const mine = (t: Scene, who: string, key: string): Scene => { t.dice([20, 19]); t.use(who, key, 'mine'); t.free(); return t; };
const hero = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 90 };
function raid(want: 'elf' | 'dwarf', o: Parameters<typeof scene>[1] = {}): Scene {
  for (let seed = 1; seed < 40; seed++) { const t = scene(R, { ...o, seed }); if ((t.s.scen.faction === 1) === (want === 'elf')) return t; }
  throw new Error('no seed');
}

describe('The Quake', () => {
  it('scn.undermarches-3 (13084): over many layouts, Veins in Pockets or dead ends, each in its own, and the Chest near Loose Rubble', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(Q, { mode: 'pvpve', size: 2, seed });
      const homes = ['v1', 'v2', 'v3'].map((v) => t.s.map.features.find((f) => (f.name === 'Cavern Pocket' || f.name === 'Dead end') && f.cells.includes(t.obj(v).sq))?.id);
      expect(homes.every(Boolean), `seed ${seed}`).toBe(true);
      expect(new Set(homes).size).toBe(3);
      // R-23: "near" is within 3".
      expect(t.gap('c1', 'rubble')).toBeLessThanOrEqual(3);
      const rubble = t.s.map.features.filter((f) => f.sem?.includes('rubble')).length;
      expect(rubble).toBeGreaterThanOrEqual(4); expect(rubble).toBeLessThanOrEqual(6);
    }
  });
  it('scn.undermarches-3.aftershocks (13113): rounds 1, 3, and 5 have none, and a Monster fails its DEX Check without a die (R-228)', () => {
    const t = scene(Q, { mode: 'pvpve', size: 1 }).clear(true);
    for (const n of [1, 3, 5]) {
      t.set((s) => { s.round = n; for (const u of s.units) u.cond = []; }); standing(t, 2);
      t.dice().fire('roundEnd');
      expect([has(t, 'A1', 'prone'), t.left]).toEqual([false, 0]);
    }
    const m = scene(Q, { mode: 'pvpve', size: 1 });
    m.set((s) => { s.round = 4; }); standing(m, 0);
    m.dice([20, 20, 'DEX'], [20, 20, 'DEX']).fire('roundEnd');
    expect(m.s.units.filter((u) => u.at === 'in' && u.kind === 'monster').every((u) => u.cond.some((c) => c.c === 'prone'))).toBe(true);
    expect([has(m, 'A1', 'prone'), has(m, 'B1', 'prone'), m.left]).toEqual([false, false, 0]);
  });
  it('scn.undermarches-3.blocked-exit (13117): a Large combatant with one square on the Main Exit is moved off it too, and so is a Cluster that lies there', () => {
    let far = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const t = scene(Q, { size: 2, seed }).clear(true), w = t.s.map.w, mx = t.s.map.zones.mx;
      mine(t, 'A2', 'v1'); t.end();
      const gem = t.s.objs.find((o) => o.kind === 'gem')!, mid = mx[mx.length >> 1], to = String(t.s.scen.exit), corner = to === 'S' ? mid - w : to === 'E' ? mid - 1 : mid;
      if (corner !== mid) far++;
      t.set((s) => { s.round = 5; const u = s.units[t.id('A1')]; u.sz = 2; u.sq = corner; s.units[t.id('A2')].carry = []; const o = s.objs[gem.id]; o.held = -1; o.sq = mid; });
      standing(t, 1).fire('roundEnd');
      expect(t.s.scen.mainShut).toBe(1);
      expect(t.cells('A1').every((q) => G2(t.s).type[q] < 2), `seed ${seed}`).toBe(true);
      expect(G2(t.s).type[t.s.objs[gem.id].sq]).not.toBe(3);
      expect(t.gap(t.s.objs[gem.id].sq, mid)).toBeLessThanOrEqual(3);
    }
    expect(far).toBeGreaterThan(0);
  });
  it('scn.undermarches-3.emergency-clearance (13117, 13119): an edge that an aftershock opened is a legal Exit, so no other opens', () => {
    const t = scene(Q, { mode: 'pvpve', size: 1 }).clear(true);
    t.set((s) => { s.round = 4; });
    standing(t, 2).dice([20, 20], [20, 20], [6, 1, 'Beam'], [6, 3, 'Beam'], [6, 4, 'edge'], [2, 2, 'which']);
    t.fire('roundEnd').free();
    expect(t.s.scen.opened).toHaveLength(1);
    t.set((s) => { s.round = 5; }).fire('roundEnd').fire('partyPhaseStart');
    expect([t.s.scen.mainShut, (t.s.scen.opened as string[]).length]).toEqual([1, 1]);
    const open = t.s.map.features.find((f) => f.id === (t.s.scen.opened as string[])[0])!.cells;
    expect(t.j.def.exits!(t.s, t.u('A1'))).toEqual(open);
  });
  it('scn.undermarches-3.mining-gemstones (13115): a Cluster falls with its bearer, and pays whoever carries it out', () => {
    const t = scene(Q, { mode: 'pvpve', size: 2, lvl: 2 }).clear(true);
    mine(t, 'A1', 'v1'); t.end().fell('A1', 'B1');
    const gem = t.s.objs.find((o) => o.kind === 'gem')!;
    expect(gem.held).toBe(-1);
    t.put('B1', gem.sq).start('B1');
    const ap = t.u('B1').ap;
    t.act(`interact:${gem.id}:core.carry#act.take`);
    expect(ap - t.u('B1').ap).toBe(1);
    t.end().leave('B1');
    // 5 x (2 + 4 x 2).
    expect([t.coins(0), t.coins(1)]).toEqual([0, 50]);
  });
  it('mon.rock-elemental-guardian (13102, 11035): they keep their printed CV, 3 x (2 + 4 x APL), for whoever defeats them', () => {
    const t = scene(Q, { mode: 'pvpve', size: 2, lvl: 1 }).clear(true);
    t.say('sq:'); through(t, 2);
    const g = t.s.units.find((u) => u.key === ROCK)!;
    t.fell(g.id as never, 'B2');
    expect([t.coins(0), t.coins(1)]).toEqual([0, 18]);
  });
  it('scn.undermarches-3 (13102): equally near the centre, the party that lost the Setup Roll-off chooses the wall', () => {
    for (const winner of [0, 1]) {
      const t = scene(Q, { mode: 'pvpve', size: 1 }).clear(true), w = t.s.map.w, m = t.s.map.h / 2;
      // Mirrored about the middle of the board, 3 squares to each side.
      t.set((s) => { s.scen.winner = winner; s.round = 2; s.scen.fallen = beamIds(t); s.units[t.id('A1')].sq = m * w + m - 4; s.units[t.id('B1')].sq = m * w + m + 3; });
      t.say('sq:').fire('roundEnd');
      expect(t.asked.find((a) => a.title.includes('Guardian'))!.side).toBe(1 - winner);
      const g = t.s.units.find((u) => u.key === ROCK)!;
      expect(t.cells(g.sq).length).toBe(1);
      const body = [g.sq, g.sq + 1, g.sq + w, g.sq + w + 1];
      expect(body.some((q) => [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].some((d) => G2(t.s).type[q + d] === 3))).toBe(true);
    }
  });
  const rock = (rows: string[]): ReturnType<typeof table> => table({ rows, who: { G: { m: ROCK }, A: hero, B: hero } });
  it('mon.rock-elemental-guardian.stone-fist (13093) mon.rock-elemental-guardian.multi-attack (13099): one Critical Hit on each of two targets Stuns nobody', () => {
    const t = rock(['GGA.', 'GGB.']);
    t.set((s) => { s.units[t.id('A')].hp = 9; });
    // The lower HP first: 8 + 1 takes A to 0, and the second fist goes to B.
    t.dice([8, 8], [8, 1], [20, 7, 'Injuries'], [8, 8], [8, 1]).start('G');
    expect([has(t, 'A', 'stunned'), has(t, 'B', 'stunned')]).toEqual([false, false]);
    expect([t.u('B').hp, t.left]).toEqual([81, 0]);
  });
  it('mon.rock-elemental-guardian.summon-rubble (13100): within 8", not at 8.5", and around the whole of a Large target', () => {
    // The Guardian fills columns 0 and 1: a target in column n is n - 1 inches away.
    for (const [col, falls] of [[9, true], [10, false]] as const) {
      const t = rock([`GG${'.'.repeat(col - 2)}A........`, `GG${'.'.repeat(col + 7)}`]);
      t.start('G');
      expect(t.s.patches.length > 0, `column ${col}`).toBe(falls);
    }
    const t = rock(['..............', '..............', '..............', 'GG.....A......', 'GG............', '..............', '..............', '..............']);
    t.set((s) => { s.units[t.id('A')].sz = 2; });
    t.start('G');
    const cells = t.s.patches.flatMap((p) => p.cells);
    // Columns 7 and 8, with 2" on either side.
    expect([4, 5, 10, 11].map((x) => cells.includes(t.sq(x, 3)))).toEqual([false, true, true, false]);
    expect([0, 1, 6, 7].map((y) => cells.includes(t.sq(7, y)))).toEqual([false, true, true, false]);
  });
  it('mon.rock-elemental-guardian.earth-glide (13097) mon.rock-elemental-guardian.tremorsense (13098): they find a Hidden Hero on the ground within 9"', () => {
    const seen = (col: number): boolean => { const t = rock([`GG${'.'.repeat(col - 2)}A...`, `GG${'.'.repeat(col + 2)}`]); t.set((s) => { s.units[t.id('A')].cond.push({ c: 'hidden' } as never); }); t.start('G'); return t.u('G').mon!.primary === t.id('A'); };
    expect(seen(6)).toBe(true);
    expect(table({ rows: ['GG..', 'GG..'], who: { G: { m: ROCK } } }).u('G').rules.map((r) => r.r)).toContain('sa.earth-glide');
  });
});

describe('The Outpost Raid', () => {
  it('mon.outpost-commander-deep-elf (13159) mon.outpost-commander-dwarf-commander (13177) mon.elite-guard (13195): LVL and HP at the ends of the scale', () => {
    for (const [lvl, boss, guard] of [[1, 5, 3], [10, 8, 5]] as const) {
      const e = raid('elf', { size: 1, lvl }), d = raid('dwarf', { size: 1, lvl }), g = (t: Scene) => t.s.units.find((u) => u.key === 'mon.elite-guard')!;
      expect([e.u('commander').lvl, d.u('commander').lvl, g(e).lvl, g(d).lvl]).toEqual([boss, boss, guard, guard]);
      // (5 x 1 x (4 + APL)) / 2, (5 x (5 + APL)) / 2, and (5 x (3 + APL)) / 2, each rounded down.
      expect([e.u('commander').hpMax, d.u('commander').hpMax, g(e).hpMax]).toEqual(lvl === 1 ? [12, 15, 10] : [35, 37, 32]);
      expect([e.u('commander').av - g(e).av, d.u('commander').av - g(d).av]).toEqual([1, 1]);
    }
  });
  it('mon.outpost-commander-deep-elf.poisoned-rapier (13166): no damage, no Check', () => {
    const t = table({ rows: ['CA'], who: { C: { m: ELF }, A: { ...hero, av: 20 } } });
    t.set((s) => { const c = s.units[t.id('C')]; c.rules = c.rules.filter((r) => !r.r.endsWith('umbral-veil')); });
    t.dice([8, 5], [8, 6]).start('C');
    expect([t.u('A').hp, t.left]).toEqual([90, 0]);
  });
  it('mon.outpost-commander-deep-elf.hand-crossbow (13167): a shot does not bring the poison of the Rapier', () => {
    const t = table({ rows: ['C.....A'], who: { C: { m: ELF }, A: hero } });
    t.set((s) => { const c = s.units[t.id('C')]; c.rules = c.rules.filter((r) => !r.r.endsWith('umbral-veil')); });
    t.dice([6, 2], [6, 3]).start('C');
    expect([t.u('A').hp, t.left]).toEqual([88, 0]);
  });
  it('mon.outpost-commander-deep-elf.command-underlings (13174): Spiders and the Deep Elf Guards at 6", not beyond it, and not Dwarf Guards', () => {
    const hit = (m: string, gap: number, tag?: string): number => {
      const t = table({ rows: [`AW${'.'.repeat(gap)}C`], who: { C: { m: ELF }, W: { m }, A: hero } });
      if (tag) t.set((s) => { s.units[t.id('W')].tags.push(tag); });
      t.dice(...Array.from({ length: 12 }, () => [m === 'mon.elite-guard' ? 8 : 0, 2, ''] as [number, number, string]).filter((x) => x[0]));
      if (m !== 'mon.elite-guard') t.free();
      t.start('W');
      return Number(t.evs('damage').find((e) => e.u === t.id('A'))?.n ?? -1);
    };
    // 1d8 + 0. A gap of 5 squares is 6".
    expect([hit('mon.elite-guard', 5, 'deep-elf'), hit('mon.elite-guard', 6, 'deep-elf'), hit('mon.elite-guard', 0, 'dwarf')]).toEqual([3, 2, 2]);
    expect(hit('mon.giant-tarantula', 0) - hit('mon.giant-tarantula', 12)).toBe(1);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175, 791): magical Darkness gives Cover, and does not block LOS, because the text does not say so', () => {
    const t = table({ rows: ['C.....AB..........D'], who: { C: { m: ELF }, A: hero, B: hero, D: hero } });
    t.start('C');
    expect(t.s.zones.map((z) => z.dark)).toEqual(['magical']);
    const u = (w: string) => t.u(w);
    expect(hasLos(t.s, u('D'), u('C'))).toBe(true);
    const v = view(t.s, u('D'), u('B'));
    expect([v.ok, v.by]).toEqual([true, 'dark']);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): the witchlight takes away the Cover of a cloud, but not that of Cover Terrain', () => {
    const t = table({ rows: ['C.....A'], who: { C: { m: ELF }, A: hero } });
    t.start('C').end();
    t.run((g) => { g.s.zones.push({ id: g.id(), r: 'fx.audit.cloud', own: -1, side: -1, name: 'Cloud', cells: [t.u('A').sq], until: { t: 'adventure' }, cover: true, v: {} } as never); g.s.terrKey += '!'; });
    t.set(() => {});
    expect(view(t.s, t.u('C'), t.u('A')).by).toBe('');
    const c = table({ rows: ['C.....A'], who: { C: { m: ELF }, A: hero } });
    c.start('C').end();
    c.set((s) => { s.map.type[c.u('A').sq] = 1; s.terrKey += '!'; });
    expect(view(c.s, c.u('C'), c.u('A')).cover).toBe(true);
  });
  it('mon.outpost-commander-deep-elf.superior-darkvision (13171) mon.outpost-commander-deep-elf.light-aversion (13172) mon.outpost-commander-deep-elf.fey-ancestry (13173): in Darkness no Disadvantage for the light, and no Cover for a target within 9"', () => {
    const t = table({ rows: ['C......A'], who: { C: { m: ELF }, A: hero } });
    t.set((s) => { const c = s.units[t.id('C')]; c.rules = c.rules.filter((r) => !r.r.endsWith('umbral-veil')); s.map.dark = true; } );
    t.run((g) => { g.s.zones.push({ id: g.id(), r: 'fx.audit.dark', own: -1, side: -1, name: 'Dark', cells: g.s.map.type.map((_, i) => i), until: { t: 'adventure' }, dark: 'normal', v: {} } as never); });
    t.set(() => {});
    t.dice([6, 4]).start('C');
    expect([t.u('A').hp, t.left]).toEqual([86, 0]);
  });
  it('mon.outpost-commander-dwarf-commander.stone-endurance (13192) mon.outpost-commander-dwarf-commander.forge-tempered (13193): 7 fire is 5 after Forge-Tempered, so it does not use up Stone Endurance; 8 fire is 6 and does', () => {
    const t = scene(R, { size: 4, lvl: 3 }), d = raid('dwarf', { size: 4, lvl: 3 }).clear();
    expect(t.end_).toBeNull();
    const burn = (n: number, type = 'fire'): number => { const was = d.u('commander').hp; d.ops('A1', [{ op: 'damage', to: '$x', roll: String(n), type: type as never }], { x: d.id('commander') }); return was - d.u('commander').hp; };
    d.dice();
    expect(burn(7)).toBe(5);
    // 1d6 + APL/3 = 2 + 1.
    d.dice([6, 2]);
    expect(burn(8)).toBe(3);
    expect(burn(9, 'psychic')).toBe(9);
  });
  it('mon.outpost-commander-dwarf-commander.forge-hammer (13186) mon.outpost-commander-dwarf-commander.heavy-crossbow (13187) mon.outpost-commander-dwarf-commander.darkvision (13191): APL/2 is added, in melee and at 12"', () => {
    const go = (rows: string[], d: number): number => { const t = table({ rows, who: { C: { m: DWARF }, A: { ...hero, lvl: 4 } }, apl: 4 } as never); t.dice([d, 3]).start('C'); expect(t.left).toBe(0); return 90 - t.u('A').hp; };
    expect(go(['CA'], 10)).toBe(3 + 2);
    expect(go([`C${'.'.repeat(11)}A`], 12)).toBe(3 + 2);
  });
  it('mon.elite-guard.shortsword (13202) mon.elite-guard.crossbow (13203): APL/3 is added, rounded down', () => {
    const go = (rows: string[]): number => { const t = table({ rows, who: { G: { m: 'mon.elite-guard' }, A: hero }, apl: 5 } as never); t.dice([8, 3]).start('G'); expect(t.left).toBe(0); return 90 - t.u('A').hp; };
    expect([go(['GA']), go([`G${'.'.repeat(11)}A`])]).toEqual([4, 4]);
  });
  it('scn.undermarches-4.alarm-system (13216): 12.5" from every Tower raises nothing, and nor does a Tower within 12" out of LOS', () => {
    let far = 0, hid = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(R, { size: 1, seed }).clear(), towers = t.s.map.features.filter((f) => f.sem?.includes('tower')).flatMap((f) => f.cells), free = (q: number): boolean => t.s.map.type[q] === 0 && !t.s.units.some((u) => u.at === 'in' && u.sq === q);
      const gap = (q: number): number => Math.min(...towers.map((x) => t.gap(q, x)));
      const at = (q: number): unknown => { t.set((s) => { delete s.scen.alarm; s.units[t.id('A1')].sq = q; }).fire('actEnd'); return t.s.scen.alarm; };
      const all = t.s.map.type.map((_, q) => q).filter(free);
      const out = all.find((q) => gap(q) > 12 && gap(q) <= 13); if (out !== undefined) { far++; expect(at(out)).toBeUndefined(); }
      const blind = all.find((q) => { if (gap(q) > 11) return false; t.set((s) => { s.units[t.id('A1')].sq = q; }); return !towers.some((x) => losToSq(t.s, t.u('A1'), x)); });
      if (blind !== undefined) { hid++; expect(at(blind)).toBeUndefined(); }
      const near = all.find((q) => { if (gap(q) !== 12) return false; t.set((s) => { s.units[t.id('A1')].sq = q; }); return towers.some((x) => t.gap(q, x) === 12 && losToSq(t.s, t.u('A1'), x)); });
      if (near !== undefined) expect(at(near)).toBe(1);
    }
    expect(far).toBeGreaterThan(0); expect(hid).toBeGreaterThan(0);
  });
  it('scn.undermarches-4.alarm-system (13216, R-241): Heroes of two parties fighting each other raise it as well', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 });
    t.set((s) => { delete s.scen.alarm; }).hurt('A1', 'B1', 1);
    expect(t.s.scen.alarm).toBe(1);
  });
  it('scn.undermarches-4.retrieving-the-battle-plans (13218): not with 1 AP, and not from afar', () => {
    const t = scene(R, { size: 2 }).clear(), b = t.way('plans', 'take');
    t.put('A1', 'plans').start('A1').set((s) => { s.units[t.id('A1')].ap = 1; });
    expect(t.no(b)).toBeTruthy();
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no(b)).toBeNull();
    t.set((s) => { s.units[t.id('A1')].sq = s.map.zones.x[0]; });
    expect(t.no(b)).toBeTruthy();
  });
  it('scn.undermarches-4.reinforcements (13220, 11035): the Group that comes is worth 0 CV, and none comes at the end of rounds 5 to 7', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear();
    t.free(); through(t, 4);
    const g = t.s.groups.at(-1)!, n = t.s.groups.length;
    t.set((s) => { s.scen.audit = 1; });
    t.fell(g.units[0] as never, 'A1');
    expect(t.coins(0)).toBe(0);
    through(t, 7);
    expect(t.s.groups.length).toBe(n);
  });
  it('scn.undermarches-4 (13226): the Plans first and the Commander afterwards, by one party, is the Full Objective: no bonus on top', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }).clear(), cv = t.u('commander').mon!.cv;
    t.use('A1', 'plans', 'take').end().leave('A1');
    expect(t.end_).toBeNull();
    t.fell('commander', 'A2').judge();
    expect(t.end_).toMatchObject({ winner: 0, coins: [24 + cv, 0] });
  });
});

describe('The closer', () => {
  it('scn.undermarches-3.blocked-exit (13117, 3427): the nearest space of a Large combatant is straight back from the Exit, not aslant; who stands beside it stays; and two Beams keep it open', () => {
    const sides = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) for (const beams of [1, 2]) {
      const t = scene(Q, { size: 2, seed }).clear(true), w = t.s.map.w, mx = t.s.map.zones.mx, to = String(t.s.scen.exit), mid = mx[mx.length >> 1];
      const back = { N: w, S: -w, W: 1, E: -1 }[to]!, corner = to === 'S' ? mid - w : to === 'E' ? mid - 1 : mid, along = Math.abs(back) === 1 ? w : 1;
      const large = [0, 1, w, w + 1].map((d) => corner + back + d);
      // Only where the ground straight behind is free can the answer be read off the board.
      if (large.some((q) => G2(t.s).type[q] >= 2)) continue;
      const beside = mid + 3 * back + 4 * along, free = G2(t.s).type[beside] < 2;
      t.set((s) => { s.round = 5; const u = s.units[t.id('A1')]; u.sz = 2; u.sq = corner; if (free) s.units[t.id('A2')].sq = beside; });
      standing(t, beams).fire('roundEnd');
      expect(t.u('A1').sq, `seed ${seed}, ${to}`).toBe(beams === 2 ? corner : corner + back);
      if (free) expect(t.u('A2').sq).toBe(beside);
      sides.add(to);
    }
    expect(sides.size).toBeGreaterThan(0);
  });
  it('scn.undermarches-3.blocked-exit (13117): a Knocked Out Hero is moved off the Exit too, and nobody lands on somebody else', () => {
    const t = scene(Q, { size: 2 }).clear(true), mx = t.s.map.zones.mx, m = mx.length >> 1;
    t.set((s) => { s.round = 5; s.units[t.id('A1')].sq = mx[m]; s.units[t.id('A1')].hp = 0; s.units[t.id('A2')].sq = mx[m - 1]; });
    standing(t, 0).fire('roundEnd');
    const at = [t.u('A1').sq, t.u('A2').sq];
    expect(at[0]).not.toBe(at[1]);
    for (const q of at) { expect(mx).not.toContain(q); expect(G2(t.s).type[q]).toBeLessThan(2); }
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175, 804): the witchlight takes the Cover of Darkness, but not that which a rule gives by distance (7117)', () => {
    const t = table({ rows: ['C.....A.............B'], who: { C: { m: ELF }, A: hero, B: { ...hero, side: 1 } } });
    t.start('C').end();
    expect(t.s.zones).toHaveLength(0);
    const lay = (x: object): void => { t.run((g) => { g.s.zones.push({ id: g.id(), r: 'fx.audit.dark', own: -1, side: -1, name: 'Dark', cells: [t.u('A').sq], until: { t: 'adventure' }, v: {}, ...x } as never); g.s.terrKey += '!'; }); t.set(() => {}); };
    lay({ dark: 'magical' });
    // From B, who does not see in the dark.
    expect(view(t.s, t.u('B'), t.u('A')).by).toBe('');
    t.set((s) => { s.global.push({ r: 'pow.druidic.weather-shift-heat-haze#do.0.rule', id: 9999, own: -1 } as never); });
    expect(view(t.s, t.u('B'), t.u('A')).by).toBe('rule');
    expect(view(t.s, t.u('C'), t.u('A')).cover).toBe(false);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175): as many enemies as possible, a Hidden one does not count, and the edge of 10" for the light', () => {
    // A and B fit one Aura, and B, D, and E another: the three are covered.
    const t = table({ rows: ['C.A.....B..D', '...........E'], who: { C: { m: ELF }, A: hero, B: hero, D: hero, E: hero } });
    t.free().start('C');
    expect(t.s.zones).toHaveLength(1);
    expect(['A', 'B', 'D', 'E'].map((x) => t.s.zones[0].cells!.includes(t.u(x).sq))).toEqual([false, true, true, true]);
    const h = table({ rows: ['C.....AB'], who: { C: { m: ELF }, A: hero, B: hero } });
    h.set((s) => { s.map.type[h.sq(7, 0)] = 1; s.units[h.id('B')].cond.push({ c: 'invisible' } as never); }).free().start('C');
    expect(h.s.zones).toHaveLength(0);
    for (const [gap, lit] of [[9, true], [10, false]] as const) {
      const e = table({ rows: [`C${'.'.repeat(gap)}A`], who: { C: { m: ELF }, A: hero } });
      e.free().start('C');
      expect(e.u('A').rules.some((r) => r.r.includes('umbral-veil')), `${gap + 1}"`).toBe(lit);
    }
  });
});

describe('sweep 3', () => {
  const outlined = (t: ReturnType<typeof table>, who: string): boolean => t.u(who).rules.some((r) => r.r.includes('umbral-veil'));
  it('mon.outpost-commander-deep-elf.umbral-veil (13175, 7683), sweep 3: of two who are equally near, the light takes the one with the lowest current HP, then the most recent attacker, and only then a die', () => {
    const go = (a: number, b: number, last = ''): [boolean, boolean] => {
      const t = table({ rows: ['A.......C.......B'], who: { C: { m: ELF }, A: { ...hero, hp: a }, B: { ...hero, hp: b } } });
      if (last) t.set((s) => { s.units[t.id('C')].mon!.lastHit = t.id(last); });
      t.dice().start('C');
      expect([t.s.zones.length, t.left]).toEqual([0, 0]);
      return [outlined(t, 'A'), outlined(t, 'B')];
    };
    expect([go(90, 40), go(40, 90), go(50, 50, 'A'), go(50, 50, 'B')]).toEqual([[false, true], [true, false], [true, false], [false, true]]);
    const tie = table({ rows: ['A.......C.......B'], who: { C: { m: ELF }, A: hero, B: hero } });
    // Their Primary Target is a tie of its own, settled before.
    tie.dice([2, 1, 'Primary Target'], [2, 2, 'Umbral Veil']).start('C');
    expect([outlined(tie, 'A'), outlined(tie, 'B'), tie.left]).toEqual([false, true, 0]);
    // The nearer one goes before the weaker one.
    const near = table({ rows: ['A......C.......B'], who: { C: { m: ELF }, A: hero, B: { ...hero, hp: 5 } } });
    near.dice().start('C');
    expect([outlined(near, 'A'), outlined(near, 'B')]).toEqual([true, false]);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175), sweep 3: both effects end the activation, last until the end of the round, and serve once per adventure', () => {
    for (const rows of [['C.....A'], ['C.....AB']]) {
      const who = { C: { m: ELF }, A: hero, ...(rows[0].includes('B') ? { B: hero } : {}) };
      const t = table({ rows, who } as never);
      t.free().start('C');
      expect([t.evs('attack').length, t.u('A').hp]).toEqual([0, 90]);
      const on = (): boolean => t.s.zones.length > 0 || outlined(t, 'A');
      expect(on()).toBe(true);
      t.free().round();
      expect(on()).toBe(false);
      t.start('C');
      expect([on(), t.evs('attack').length > 0]).toEqual([false, true]);
    }
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175), sweep 3: with nobody in reach it is not used up, and an outlined enemy cannot become Hidden', () => {
    const t = table({ rows: ['C...........A'], who: { C: { m: ELF }, A: hero } });
    t.set((s) => { s.units[t.id('C')].spd = 0; }).free().start('C').end();
    expect(outlined(t, 'A')).toBe(false);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(6, 0); }).start('C').end();
    expect(outlined(t, 'A')).toBe(true);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); });
    expect(has(t, 'A', 'hidden')).toBe(false);
  });
  it('mon.outpost-commander-deep-elf.umbral-veil (13175), sweep 3: the witchlight reaches 10" and no farther, and passes over a nearer enemy who is Hidden', () => {
    for (const [gap, hit] of [[9, true], [10, false]] as const) {
      const t = table({ rows: [`C${'.'.repeat(gap)}A`], who: { C: { m: ELF }, A: hero } });
      t.free().start('C');
      expect(outlined(t, 'A'), `${gap + 1}"`).toBe(hit);
    }
    const t = table({ rows: ['A...C.......B'], who: { C: { m: ELF }, A: hero, B: hero } });
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); }).free().start('C');
    expect([outlined(t, 'A'), outlined(t, 'B')]).toEqual([false, true]);
  });
  it('scn.undermarches-3.blocked-exit (13117), sweep 3: only at the end of Round 5, and an edge that an Aftershock opened is still a way out', () => {
    for (const n of [4, 5, 6]) {
      const t = scene(Q, { size: 2 }).clear(true);
      t.set((s) => { s.round = n; for (const u of s.units) u.hp = 90; }); standing(t, 1).free().fire('roundEnd');
      expect(Number(t.s.scen.mainShut ?? 0), `Round ${n}`).toBe(n === 5 ? 1 : 0);
    }
    const t = scene(Q, { size: 2 }).clear(true), edge = t.s.map.features.find((f) => f.sem?.includes('collapsed-tunnel') || /Collapsed Tunnel/.test(String(f.name)))!;
    expect(edge).toBeTruthy();
    t.set((s) => { s.round = 5; s.scen.opened = [edge.id]; }); standing(t, 0).fire('roundEnd');
    const x = t.j.def.exits!(t.s, t.u('A1'))!;
    // A corner square lies on both edges.
    const W = t.s.map.w, corner = (q: number): boolean => [0, W - 1].includes(q % W) && [0, t.s.map.h - 1].includes((q / W) | 0);
    expect([x.length > 0, x.filter((q) => t.s.map.zones.mx.includes(q)).every(corner)]).toEqual([true, true]);
    t.fire('partyPhaseStart' as never);
    expect(t.s.scen.opened).toEqual([edge.id]);
  });
});

describe('sweep 3, the second look at the witchlight', () => {
  const ID = 'mon.outpost-commander-deep-elf.umbral-veil';
  const outlined = (t: ReturnType<typeof table>, who: string): boolean => t.u(who).rules.some((r) => r.r.includes('umbral-veil'));
  const wound = (t: ReturnType<typeof table>, who: string, by: string, n: number): void => {
    const k = `fx.audum2.b${n}`;
    C.addProg(`${k}#do`, k, [{ op: 'damage', to: '$x', roll: String(n), type: 'psychic', ignoreAv: true }]);
    t.run((g) => g.push('prog', { c: ctx({ self: t.id(by), tgt: -1, by: t.id(by), own: t.id(by), ent: k, names: { x: t.id(who) } as never }), ps: [{ p: `${k}#do`, i: 0 }] }));
  };
  it(`${ID} (13175, 7685), f2: the lowest current HP goes before the most recent attacker, whose damage is remembered from real blows, the last one alone`, () => {
    const go = (a: number, b: number, ...blows: string[]): boolean[] => {
      const t = table({ rows: ['A.......C.......B'], who: { C: { m: ELF }, A: { ...hero, hp: a }, B: { ...hero, hp: b } } });
      for (const w of blows) wound(t, 'C', w, 1);
      t.dice().start('C');
      expect([t.s.zones.length, t.left]).toEqual([0, 0]);
      return [outlined(t, 'A'), outlined(t, 'B')];
    };
    expect([go(50, 49, 'A'), go(50, 50, 'A', 'B'), go(50, 50, 'B', 'A')]).toEqual([[false, true], [false, true], [true, false]]);
  });
  it(`${ID} (13175, 7687), f2: of three equally near, the die is only between the two who share the lowest HP`, () => {
    const blank = '.'.repeat(17), rows = Array.from({ length: 17 }, (_, y) => (y === 8 ? 'A.......C.......B' : y === 0 ? '........D........' : blank));
    const t = table({ rows, who: { C: { m: ELF }, A: { ...hero, hp: 60 }, B: { ...hero, hp: 40 }, D: { ...hero, hp: 40 } } });
    t.dice([2, 1, 'Primary Target'], [2, 2, 'Umbral Veil']).start('C');
    expect([t.s.zones.length, outlined(t, 'A'), Number(outlined(t, 'B')) + Number(outlined(t, 'D')), t.left]).toEqual([0, false, 1, 0]);
  });
  it(`${ID} (13175), f2: a nearer and weaker enemy behind a wall is not visible, and is passed over`, () => {
    const t = table({ rows: ['A.#.C.......B'], who: { C: { m: ELF }, A: { ...hero, hp: 3 }, B: hero } });
    t.free().start('C');
    expect([outlined(t, 'A'), outlined(t, 'B')]).toEqual([false, true]);
  });
  it(`${ID} (13175, 7691), f2: of two places with as many enemies, the one that covers no ally`, () => {
    const t = table({ rows: ['AB.......C.......DE', '.................G.'], who: { C: { m: ELF }, A: hero, B: hero, D: hero, E: hero, G: { m: 'mon.elite-guard' } } });
    t.free().start('C');
    const z = t.s.zones[0].cells!;
    expect([t.s.zones.length, ...['A', 'B', 'D', 'E', 'G'].map((w) => z.includes(t.u(w).sq))]).toEqual([1, true, true, false, false, false]);
    expect(['A', 'B', 'D', 'E'].some((w) => outlined(t, w))).toBe(false);
  });
});
