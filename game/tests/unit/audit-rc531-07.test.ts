// RC531 audit, job 07: the changed clauses of items-5, backgrounds, poison-1, and five scenario batches that no earlier test checks. Numbers in
// brackets are lines of source/Heraldry_RC531.md, and every expected result is worked out by hand from that text.
import { beforeAll, describe, expect, it } from 'vitest';
import { legal, table, type Table, type Who } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from '../scenario/kit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import type { Op } from '../../src/engine/types.ts';

beforeAll(async () => { await load('items-5', 'backgrounds', 'scn-sun-drowned-3', 'scn-greenmark-3', 'scn-ashlands-1', 'scn-ashlands-2'); });

type Ab = [number, number, number, number];
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const asked = (t: Table, what: string): boolean => t.asked.some((q) => JSON.stringify(q).includes(what));
const held = (e: string, slot = 'both', ab: Ab = [2, 0, 0, 3], x: Partial<Who> = {}): Who => ({ plain: ab, ...x, rec: { items: [{ e, q: 1, slot: slot as never }] } } as Who);

/* ------------------------------------------------------------ items-5 */

describe('items-5', () => {
  const STRIKE = 'ability:itm.old-wodes-iron-shod-staff#act.strike';
  it('itm.old-wodes-iron-shod-staff (5153): a standing stone will do, a map piece or a scenario marker, though it is not Natural; a wall or a Cairn will not', () => {
    const piece = (sem: string[]): string | null => table({ rows: ['#A......'], who: { A: held('itm.old-wodes-iron-shod-staff') }, feature: { '#': { sem, name: 'Piece' } } } as never).start('A').no(STRIKE);
    expect(piece(['standing-stone'])).toBeNull();
    expect(piece(['wall'])).not.toBeNull();
    const marker = (name: string, at = 0): string | null => table({ rows: ['.A......'], who: { A: held('itm.old-wodes-iron-shod-staff') } }).run((g) => { addObj(g, { at, kind: 'stone', key: 's1', name } as never); }).start('A').no(STRIKE);
    expect([marker('Standing Stone'), marker('Cairn'), marker('Standing Stone', 4)].map((x) => x === null)).toEqual([true, false, false]);
  });
  it('itm.old-wodes-iron-shod-staff (5153): "a standing stone or a terrain feature with the Natural tag": any adjacent Natural piece will do, and not one 2 squares off', () => {
    // 'n' is Natural Difficult Terrain, and '~' Natural Shallow Water; neither is a standing stone.
    const at = (row: string): string | null => table({ rows: [row], who: { A: held('itm.old-wodes-iron-shod-staff') } }).start('A').no(STRIKE);
    expect([at('nA......'), at('~A......'), at('n.A.....'), at('dA......')].map((x) => x === null)).toEqual([true, true, false, false]);
  });
  it('itm.the-three-strike-staff (5179): a failed Strike the Ground spends the use, and the staff still frightens a Beast it strikes', () => {
    const GROUND = 'ability:itm.the-three-strike-staff#act.ground';
    const t = table({ rows: ['A...M...'], who: { A: held('itm.the-three-strike-staff', 'both', [3, 0, 0, 0], { hp: 10 }), M: { m: 'mon.dire-wolf', hp: 30 } } });
    // SPI 0 and a 13 is 13, against 14: a failure.
    t.start('A').dice([20, 13]).act(GROUND);
    expect(has(t, 'M', 'stunned')).toBe(false);
    t.end().round().set((s) => { s.units[t.id('M')].sq = t.sq(1, 0); }).start('A');
    expect(t.no(GROUND)).not.toBeNull();
    t.dice([8, 4]).act('attack:0', 'M');
    expect(has(t, 'M', 'frightened')).toBe(true);
  });
  it('itm.vanes-blood-written-tome (5074): more than 8 HP, not counting Temporary HP', () => {
    const dart = 'pow.arcane.arcane-dart';
    const go = (hp: number, thp: number, rolls: [number, number][]): Table => {
      const t = table({ rows: ['A...B...'], who: { A: { plain: [0, 0, 3, 0], hp, thp, nrg: 10, rec: { items: [{ e: 'itm.vanes-blood-written-tome', q: 1, slot: 'off' }], powers: [dart], nrgMax: 10 } } as Who, B: { plain: [0, 0, 0, 0], side: 1, hp: 60 } } });
      return t.say('yes').start('A').dice(...rolls).act(`power:${dart}`, 'B');
    };
    const no: [number, number][] = [[20, 12], [4, 2], [4, 2]];
    // RC532 5071: "Use this only if you have more than 8 HP, not counting Temporary HP."
    expect(asked(go(9, 0, [[4, 2], [4, 3], [20, 1], [4, 2], [4, 2], [4, 2], [4, 2]]), 'formula in your own blood')).toBe(true);
    expect([asked(go(6, 3, no), 'formula in your own blood'), asked(go(8, 0, no), 'formula in your own blood')]).toEqual([false, false]);
  });
});

/* ------------------------------------------------------------ backgrounds */

describe('backgrounds', () => {
  const lose = (t: Table, who: string, k: number, ent: string): number => { const before = t.u(who).hp; t.run((g) => { g.push('lose', { u: t.id(who), n: k, by: -1, sid: -1, ent, why: ent }); }); return before - t.u(who).hp; };
  it('bg.nomad (2501): a Collision, terrain from an item, and a hazard of a Special Ability are not reduced and spend nothing; the map\'s terrain then is', () => {
    const t = table({ rows: ['A.......'], who: { A: { plain: [0, 0, 0, 0], hp: 20, rules: ['bg.nomad'] } } }).say('yes');
    expect([lose(t, 'A', 2, 'rule.4-4-6'), lose(t, 'A', 2, 'itm.caltrops'), lose(t, 'A', 2, 'sa.burning-aura'), lose(t, 'A', 2, 'rule.2-9-4'), lose(t, 'A', 2, 'rule.2-9-4')]).toEqual([2, 2, 2, 1, 2]);
  });
  it('bg.performer (2549): an enemy reduced to 0 HP by that damage does not use it, so the next enemy damaged that round does', () => {
    const sword = { rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }] } };
    const t = table({ rows: ['AB......', 'DC......'], who: { A: { plain: [0, 0, 0, 0], ap: 9, rules: ['bg.performer'], ...sword }, B: { m: 'mon.dire-wolf', hp: 1 }, C: { plain: [0, 0, 0, 0], hp: 40 }, D: { plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...sword } } });
    // 5 to the Wolf at 1 HP, who falls; the second attack has Disadvantage: two dice, the lower 5 kept.
    t.start('A').say('yes').dice([8, 5], [8, 5], [8, 6]).act('attack:0', 'B').act('attack:0', 'D'); // RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
    expect(t.u('B').hp).toBe(0);
    expect(t.u('D').rules.some((r) => r.r.startsWith('bg.performer'))).toBe(true);
    t.end().start('D').dice([8, 5]).act('attack:0', 'C');
    expect(40 - t.u('C').hp).toBe(4);
  });
});

/* ------------------------------------------------------------ The Cursed Colossus and the Cinder Lord */

describe('scn-sun-drowned-3', () => {
  const five = (o: SceneOpts = {}): Scene => scene('scn.sun-drowned-5', { size: 2, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } }, ...o }).clear();
  const part = (t: Scene, p: string): number[] => t.s.map.features.find((f) => f.id === p)!.cells;
  const body = (t: Scene, q: number): number => t.obj('statue').body!.find((i) => t.s.units[i].sq === q)!;
  const wake = (t: Scene): Scene => t.hurt(body(t, part(t, 'coll')[0]) as never, 'A1', 15);
  const used = (t: Table): number => (t.evs('av').at(-1) as unknown as { used: number }).used;
  it('mon.cursed-colossus.glowing-rune-weakness (14229): a Hero 2" higher than the Colossus but not standing on it, and far from the marker, meets its AV', () => {
    const go = (up: number): number => {
      const t = wake(five({ rec: { A1: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' as never }] } } })), w = t.s.map.w, c = t.u('colossus'), n = Math.max(1, c.sz), x0 = c.sq % w, y0 = Math.floor(c.sq / w);
      // A square 3" from the Colossus, as far from the marker as there is.
      const ring: number[] = [];
      for (let y = y0 - 3; y <= y0 + n + 2; y++) for (let x = x0 - 3; x <= x0 + n + 2; x++) if (x === x0 - 3 || y === y0 - 3 || x === x0 + n + 2 || y === y0 + n + 2) ring.push(y * w + x);
      const q = ring.filter((s) => s >= 0 && !t.s.units.some((u) => u.at === 'in' && u.sq === s) && t.s.map.type[s] === 0).sort((a, b) => t.gap('rune', b) - t.gap('rune', a))[0];
      t.set((s) => { s.map = { ...s.map, elev: s.map.elev.map((v, i) => (i === q ? up : v)) as Int8Array }; s.terrKey += 'h'; const u = s.units[t.id('A1')]; u.sq = q; u.z = up; u.ap = 3; });
      expect(t.gap('rune', 'A1')).toBeGreaterThan(1);
      t.dice([6, 4], [6, 4]).start('A1').act('attack:0', 'colossus');
      return used(t);
    };
    const low = go(0);
    expect(low).toBeGreaterThan(0);
    // RC529 let "a position above the Colossus" ignore the AV; RC531 asks that they stand on it (14229).
    expect(go(2)).toBe(low);
  });
  it('mon.bound-cinder-lord.cinder-wall (14297): a Jump crosses the line, which is Impassable Terrain, and takes 1d8 fire', () => {
    const t = table({ rows: ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........'], who: { L: { m: 'mon.bound-cinder-lord' }, A: { plain: [3, 3, 0, 0], hp: 60 }, B: { plain: [0, 0, 0, 0], hp: 60 } } });
    // The rule of the battle that the scenario lays down (scn.sun-drowned-6), as it stands in s.global there.
    t.set((s) => { s.global.push({ r: 'fx.scn-sun-drowned-3.cinder-leap', id: s.nextId++, own: -1 } as never); });
    expect(scene('scn.sun-drowned-6', { size: 2 }).s.global.map((x) => x.r)).toContain('fx.scn-sun-drowned-3.cinder-leap');
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!, w = t.s.map.w;
    // A square of the line whose neighbours east and west are open, and A on its west: a Jump of 1" over it, declared as such.
    const q = z.cells.find((c) => t.s.patches.some((x) => x.name === 'Cinder Wall' && x.cells.includes(c)) && !z.cells.includes(c - 1) && !z.cells.includes(c + 1) && c % w > 0 && !t.s.units.some((u) => [c - 1, c + 1].includes(u.sq)))!;
    t.set((s) => { const a = s.units[t.id('A')]; a.sq = q - 1; a.ap = 3; });
    expect(legal.path(t.s, t.id('A'), 'walk', q)).toBeFalsy();
    const p = [[q + 1, 'j']];
    const hp = t.u('A').hp;
    // DEX 3 and a 15 pass the Jump's Check; then the line burns for 4.
    t.dice([20, 15], [8, 4]).start('A');
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: p } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q + 1, 4, 0]);
    // The first crossing of the round burns, and the Jump back does not (14297).
    t.set((s) => { s.units[t.id('A')].ap = 3; s.units[t.id('A')].acted = false; }).end().start('A').dice([20, 15]);
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[q - 1, 'j']] } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q - 1, 4, 0]);
  });
  it('mon.bound-cinder-lord.cinder-wall (14297): "each combatant\'s first entry or crossing each round" burns once across all walls, not once per wall', () => {
    const t = table({ rows: ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........'], who: { L: { m: 'mon.bound-cinder-lord' }, A: { plain: [3, 3, 0, 0], hp: 60 }, B: { plain: [0, 0, 0, 0], hp: 60 } } });
    t.set((s) => { s.global.push({ r: 'fx.scn-sun-drowned-3.cinder-leap', id: s.nextId++, own: -1 } as never); });
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!, w = t.s.map.w;
    const q = z.cells.find((c) => t.s.patches.some((x) => x.name === 'Cinder Wall' && x.cells.includes(c)) && !z.cells.includes(c - 1) && !z.cells.includes(c + 1) && c % w > 0 && c % w < w - 5 && !t.s.units.some((u) => [c - 1, c + 1, c + 3, c + 4, c + 5].includes(u.sq)))!;
    // A second wall in the same round, 4 squares east of the first: q + 4 is on it, and q + 3 and q + 5 are not on either.
    t.set((s) => { const z0 = s.zones.find((x) => x.id === z.id)!; s.zones.push({ ...z0, id: s.nextId++, cells: z0.cells.map((c) => c + 4) }); const a = s.units[t.id('A')]; a.sq = q - 1; a.ap = 3; });
    const z2 = t.s.zones[t.s.zones.length - 1];
    expect([z2.cells.includes(q + 4), [q + 3, q + 5].some((c) => z.cells.includes(c) || z2.cells.includes(c))]).toEqual([true, false]);
    const hp = t.u('A').hp;
    // The first Jump crosses the first wall and burns for 4.
    t.dice([20, 15], [8, 4]).start('A');
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[q + 1, 'j']] } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q + 1, 4, 0]);
    // Then, the same round, A crosses the second wall: their first crossing this round is spent, so no second 1d8.
    t.set((s) => { const a = s.units[t.id('A')]; a.sq = q + 3; a.ap = 3; a.acted = false; }).end().start('A').dice([20, 15]);
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[q + 5, 'j']] } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q + 5, 4, 0]);
  });
  it('scn.sun-drowned-6 (14285): the Obsidian Dais is 6" by 6" and 2" high, whatever the seed', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene('scn.sun-drowned-6', { size: 2, seed }), w = t.s.map.w, d = t.s.map.features.filter((f) => f.sem?.includes('dais')).flatMap((f) => f.cells);
      const xs = d.map((q) => q % w), ys = d.map((q) => Math.floor(q / w));
      expect([d.length, Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1]).toEqual([36, 6, 6]);
      expect(d.every((q) => t.s.map.elev[q] === 2)).toBe(true);
    }
  });
});

/* ------------------------------------------------------------ Greenmark */

describe('scn-greenmark-3', () => {
  const E = 'scn.greenmark-5', REEVE = 'mon.forest-road-reeve';
  const five = (o: SceneOpts = {}): Scene => scene(E, o).clear();
  const fresh = (t: Scene, who: string): Scene => { if (t.s.ask?.point === 'act') t.end(); return t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }); };
  const read = (t: Scene, who: string, key: string): Scene => { fresh(t, who); t.put(who, key).start(who); t.dice([20, 20]).act(t.way(key)); return t.end().free(); };
  const found = (t: Scene): Scene => { const k = t.j.objs('clue'); for (let i = 0; i <= Math.floor(k.length / 2); i++) read(t, 'A1', k[i].key); return t; };
  const reeve = (t: Scene) => t.s.units.find((u) => u.key === REEVE)!;
  const at = (t: Scene, id: number, x: number, y: number) => t.set((s) => { const u = s.units[id]; u.sq = y * s.map.w + x; u.at = 'in'; u.z = 0; });
  it('mon.forest-road-reeve.brutal-order (12454): a Resting Group with a Bandit, within 6", moves up to its Speed toward the Reeve\'s Primary Target', () => {
    const t = found(five()).clear(true);
    t.set((s) => { s.map = { ...s.map, type: new Uint8Array(s.map.type.length), tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length), features: s.map.features.filter((f) => f.id === 'camp').map((f) => ({ ...f })) }; s.patches = []; s.terrKey = `bare${s.nextId++}`; });
    at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 8, 20); at(t, t.id('A2'), 34, 34);
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.bandit', n: 2 }], at: 'sq:$r', within: 3, key: 'b' } as Op], { r: reeve(t).id });
    const b = t.s.units.filter((u) => u.key === 'mon.bandit' && u.at === 'in').map((u) => u.id);
    at(t, b[0], 10, 8); at(t, b[1], 12, 8);
    t.set((s) => { s.groups[s.units[b[0]].group - 1].awake = false; });
    const before = b.map((i) => t.gap(t.s.units[i].sq, 'A1'));
    fresh(t, reeve(t).name).start(reeve(t).name);
    const after = b.map((i) => t.gap(t.s.units[i].sq, 'A1'));
    after.forEach((d, k) => expect(d).toBeLessThan(before[k] - 2));
  });
  it('scn.greenmark-5 (12432): the two Treasure Chests are placed at least 8" from every Clue', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = five({ seed }), chests = t.s.objs.filter((o) => o.kind === 'chest'), clues = t.s.objs.filter((o) => o.kind === 'clue');
      expect(chests).toHaveLength(2);
      for (const c of chests) for (const k of clues) expect(t.gap(c.key!, k.key!)).toBeGreaterThanOrEqual(8);
    }
  });
  it('mon.old-growth-treant (12532): the Treant is a Plant', () => {
    const t = scene('scn.greenmark-6', { mode: 'pvpve', variants: ['role:Theft,Protection'] });
    const u = t.s.units.find((x) => x.key === 'mon.old-growth-treant')!;
    expect(u.tags).toContain('plant');
    expect(u.rules.map((r) => r.r)).toContain('sa.plant');
  });
});

/* ------------------------------------------------------------ Ashlands */

describe('scn-ashlands', () => {
  it('scn.ashlands-1 (12598): three Unstable Floor sections, each 2" by 2", inside the dome and at least 2" apart (two clear squares, 3" between centres)', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene('scn.ashlands-1', { seed }), w = t.s.map.w, dome = t.s.map.features.find((f) => f.name === 'Collapsed Dome')!.cells;
      const fl = t.s.map.features.filter((f) => f.name === 'Unstable Floor');
      expect(fl).toHaveLength(3);
      for (const f of fl) {
        const xs = f.cells.map((q) => q % w), ys = f.cells.map((q) => Math.floor(q / w));
        expect([f.cells.length, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]).toEqual([4, 1, 1]);
        expect(f.cells.every((q) => dome.includes(q))).toBe(true);
      }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(Math.min(...fl[i].cells.flatMap((a) => fl[j].cells.map((b) => t.gap(a, b))))).toBeGreaterThanOrEqual(3);
    }
  });
  it('scn.ashlands-4 (12793): for Collapse every Tablet Cache on the battlefield is a Primary Objective marker, the Lesser ones too', () => {
    const t = scene('scn.ashlands-4', { mode: 'pve' }), caches = t.s.objs.filter((o) => o.kind === 'cache');
    expect(t.s.scen.clock).toBe('clock.collapse');
    expect(caches.map((o) => !!o.x?.primary)).toEqual([true, true, true]);
  });
});
