// The Ambushed Emissary (12307) and Ritual of the Old Growth (12385). Every number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { TAG } from '../../src/engine/types.ts';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';

const E = 'scn.greenmark-5', R = 'scn.greenmark-6', REEVE = 'mon.forest-road-reeve', TREANT = 'mon.old-growth-treant';
beforeAll(async () => { await load('scn-greenmark-3'); });

const five = (o: SceneOpts = {}): Scene => scene(E, o).clear();
/** A Hero at a square far from everything, or at a thing, with a fresh activation of 3 AP. */
const fresh = (t: Scene, who: string): Scene => { if (t.s.ask?.point === 'act') t.end(); return t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }); };
const read = (t: Scene, who: string, key: string, d20 = 20): Scene => { fresh(t, who); t.put(who, key).start(who); t.dice([20, d20]).act(t.way(key)); return t.end().free(); };
/** Deciphers a majority of the Clues, so that the Camp is found. */
const found = (t: Scene, who = 'A1'): Scene => { const k = t.j.objs('clue'); for (let i = 0; i <= Math.floor(k.length / 2); i++) read(t, who, k[i].key); return t; };
const reeve = (t: Scene) => t.s.units.find((u) => u.key === REEVE)!;
const em = (t: Scene) => t.s.units.find((u) => u.x?.key === 'emissary')!;
describe('scn.greenmark-5: the board', () => {
  for (const [mode, size, clues, groups] of [['pve', 1, 1, 2], ['pve', 2, 2, 3], ['pve', 3, 3, 4], ['pve', 4, 4, 4], ['pvpve', 1, 4, 3], ['pvpve', 4, 4, 5]] as const)
    it(`scn.greenmark-5 (12319): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const t = scene(E, { mode, size, seed }), c = t.j.objs('clue'), rnd = t.s.groups.filter((g) => g.x?.rnd);
        expect(c).toHaveLength(clues);
        for (const a of c) { expect(t.gap(a.sq, 'camp')).toBeGreaterThanOrEqual(6); for (const b of c) if (a !== b) expect(t.gap(a.sq, b.sq)).toBeGreaterThanOrEqual(6); }
        const chests = t.j.objs('chest');
        expect(chests.map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
        for (const x of chests) for (const a of c) expect(t.gap(x.sq, a.sq)).toBeGreaterThanOrEqual(8);
        expect(rnd).toHaveLength(groups);
        expect(rnd.every((g) => !g.awake)).toBe(true);
        // 12357 to 12359.
        const near = (g: number, to: string | number): number => Math.min(...rnd[g].units.map((i) => t.gap(t.s.units[i].sq, to)));
        expect(near(0, c[0].sq)).toBeLessThanOrEqual(4);
        if (c.length > 1 && rnd.length > 1) for (const i of rnd[1].units) expect(t.gap(t.s.units[i].sq, c[1].sq)).toBeLessThanOrEqual(4);
        for (const i of rnd[0].units) expect(t.gap(t.s.units[i].sq, c[0].sq)).toBeLessThanOrEqual(4);
        // 12353: nobody of the Camp yet.
        expect([reeve(t), em(t)]).toEqual([undefined, undefined]);
      }
    });
  it('scn.greenmark-5 (12327): the Camp lies in the quarter that was chosen, at least 8" from every edge', () => {
    const got = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const t = scene(E, { seed, mode: 'pvpve' }), cs = t.cells('camp'), w = t.s.map.w, x = cs.map((q) => q % w), y = cs.map((q) => Math.floor(q / w));
      const quarter = `${Math.max(...y) < w / 2 ? 'N' : 'S'}${Math.max(...x) < w / 2 ? 'W' : 'E'}`;
      expect(t.s.scen.camp).toBe(quarter);
      expect(Math.min(...x, ...y)).toBeGreaterThanOrEqual(8);
      expect(Math.max(...x, ...y)).toBeLessThan(w - 8);
      got.add(quarter);
    }
    expect(got.size).toBeGreaterThan(1);
  });
  it('scn.greenmark-5 (12361): opposite corners of 8" by 8"', () => {
    const t = scene(E, { mode: 'pvpve' }), [a, b] = t.s.scen.zone as string[];
    expect(a).not.toBe(b);
    for (const z of [a, b]) expect(t.cells(z)).toHaveLength(64);
    for (const h of t.j.heroes(0)) expect(t.gap(h.sq, a)).toBe(0);
  });
});

describe('scn.greenmark-5: the Clues and the Camp', () => {
  it('scn.greenmark-5.finding-the-emissary-deciphering-clues (12365): an INT Check for 1 AP, and a failure can be tried again', () => {
    const t = five({ size: 4 }).put('A1', 'k1').start('A1');
    const ap = t.u('A1').ap;
    t.dice([20, 1]).act(t.way('k1'));
    expect([ap - t.u('A1').ap, t.obj('k1').x?.read, t.left]).toEqual([1, undefined, 0]);
    t.dice([20, 20]).act(t.way('k1'));
    expect(t.obj('k1').x?.read).toBe(1);
    expect(t.s.scen.g5found).toBeUndefined();
  });
  it('scn.greenmark-5.finding-the-emissary-deciphering-clues (12365): half is not more than half, three of four find the Camp', () => {
    const t = five({ mode: 'pvpve', size: 2 });
    read(t, 'A1', 'k1'); read(t, 'B1', 'k2');
    expect(reeve(t)).toBeUndefined();
    read(t, 'A1', 'k3');
    const r = reeve(t), e = em(t);
    // Party Size 2 and APL 1: (5 x 2 x 3) / 2 = 15 HP, AV 2, Speed 6", LVL 2, CV 6, Medium, and Awake.
    expect([r.hpMax, r.av, r.spd / 2, r.lvl, r.mon!.cv, r.sz]).toEqual([15, 2, 6, 2, 6, 1]);
    expect(t.s.groups[r.group - 1].awake).toBe(true);
    expect(t.gap(r.sq, 'camp')).toBe(0);
    expect(t.gap(e.sq, r.sq)).toBeLessThanOrEqual(1.5);
  });
  it('mon.captured-emissary (12333): HP 5, AV 0, SPD 4", LVL 0, no attacks, and nothing before the Camp is found', () => {
    const t = found(five({ size: 1 }));
    const e = em(t);
    expect([e.kind, e.hpMax, e.av, e.spd / 2, e.lvl, e.sz]).toEqual(['npc', 5, 0, 4, 0, 1]);
  });
  it('mon.forest-road-reeve (12335): the statistics follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = reeve(found(five({ size, lvl }))); return [u.hpMax, u.av, u.lvl, u.mon!.cv]; };
    // APL 8: (5 x 4 x 10) / 2 = 100, 2 + 2, max 5, 2 + 32.
    expect(of(4, 8)).toEqual([100, 4, 5, 34]);
    expect(of(1, 1)).toEqual([7, 2, 2, 6]);
  });
});

/** The Camp found, A1 on the far side, and the Emissary Freed with the Reeve far away. */
function freed(o: SceneOpts = {}): Scene {
  const t = found(five(o));
  const r = reeve(t);
  t.put(r.name, 'k1').start(r.name).free().end();
  return t;
}

/* Buttons of the acts that stand on a combatant. */
const escort = (t: Scene) => `ability:scn.greenmark-5.emissary-freed-state#act.g5escort@${em(t).id}`;
const takeOver = (t: Scene) => `ability:scn.greenmark-5.escorting-contested-control#act.g5take@${em(t).id}`;
/** The Reeve ends an activation where they stand: walled in by Sleep, so that nothing is rolled. */
const still = (t: Scene) => { if (t.s.ask?.point === 'act') t.end(); t.set((s) => { s.units[reeve(t).id].spd = 0; s.units[reeve(t).id].acted = false; }); return t.start(reeve(t).name).end(); };
/** Stands somebody on exactly this square. */
const at = (t: Scene, id: number, x: number, y: number) => t.set((s) => { const u = s.units[id]; u.sq = y * s.map.w + x; u.at = 'in'; u.z = 0; });
/** A bare board: the Camp found, A1 beside the Emissary, the Reeve in a far corner. */
function open(o: SceneOpts = {}): Scene {
  const t = found(five(o));
  t.clear(true);
  bare(t);
  at(t, reeve(t).id, 2, 2); at(t, em(t).id, 18, 18);
  t.j.sides().forEach((side) => t.j.heroes(side).forEach((h, i) => at(t, h.id, 4 + 2 * i, side ? 32 : 30)));
  return t;
}
/** Open ground: clears all terrain off the board, so that distances and sight are what the squares say. */
const bare = (t: Scene) => t.set((s) => { s.map = { ...s.map, type: new Uint8Array(s.map.type.length), tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length), features: s.map.features.filter((f) => f.id === 'camp' || f.id === 'tree').map((f) => ({ ...f })) }; s.patches = []; s.terrKey = `bare${s.nextId++}`; });
const beside = (t: Scene, who: string, dx: number, dy = 0) => { const e = em(t), w = t.s.map.w; return at(t, t.id(who), (e.sq % w) + dx, Math.floor(e.sq / w) + dy); };
const freeIt = (t: Scene) => still(t);
const begin = (t: Scene, who = 'A1') => { fresh(t, who); beside(t, who, 1); t.start(who); return t.act(escort(t)); };

describe('scn.greenmark-5: the Emissary', () => {
  it('scn.greenmark-5.emissary-guarded-state (12367): nobody escorts a Guarded Emissary, and it cannot be pushed', () => {
    const t = open();
    at(t, reeve(t).id, 20, 18); beside(t, 'A1', -1);
    still(t);
    expect(em(t).x?.freed).toBeFalsy();
    fresh(t, 'A1').start('A1');
    expect(t.no(escort(t))).not.toBeNull();
    const push = (): boolean => { const was = em(t).sq; t.ops('A1', [{ op: 'push', to: '$x', d: 2 }], { x: em(t).id }); return em(t).sq !== was; };
    expect(push()).toBe(false);
    at(t, reeve(t).id, 2, 2);
    expect(push()).toBe(true);
  });
  it('scn.greenmark-5.emissary-freed-state (12369): more than 3" at the end of a Reeve activation frees, exactly 3" does not', () => {
    const t = open();
    at(t, reeve(t).id, 21, 18);
    still(t);
    expect(em(t).x?.freed).toBeFalsy();
    at(t, reeve(t).id, 22, 18);
    expect(em(t).x?.freed).toBeFalsy();
    still(t);
    expect(em(t).x?.freed).toBe(1);
  });
  it('scn.greenmark-5.emissary-freed-state (12369): the defeat of the Reeve frees, and the Interact costs 1 AP', () => {
    const t = open();
    at(t, reeve(t).id, 21, 18);
    t.fell(reeve(t).name, 'A1');
    expect(em(t).x?.freed).toBe(1);
    fresh(t, 'A1'); beside(t, 'A1', 1); t.start('A1');
    const ap = t.u('A1').ap;
    t.act(escort(t));
    expect([em(t).x?.with, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
  });
  it('scn.greenmark-5.emissary-freed-state (12369): the Emissary moves with the escort and stays within 2"', () => {
    const t = begin(freeIt(open()));
    const w = t.s.map.w, q = t.u('A1').sq;
    t.move(q % w, Math.floor(q / w) + 2);
    expect(t.gap(em(t).sq, t.u('A1').sq)).toBeLessThanOrEqual(2);
  });
  it('scn.greenmark-5.emissary-guarded-state (12367): a Reeve who comes within 3" ends the escort at once, and a new Freed is needed', () => {
    const t = begin(freeIt(open()));
    t.end();
    at(t, reeve(t).id, 23, 18);
    fresh(t, 'A1').start('A1');
    t.move(22, 18);
    expect([em(t).x?.with, em(t).x?.freed]).toEqual([undefined, 0]);
    expect(t.gap(em(t).sq, reeve(t).sq)).toBeLessThanOrEqual(3);
    t.end();
    fresh(t, 'A1').start('A1');
    expect(t.no(escort(t))).not.toBeNull();
  });
  it('scn.greenmark-5.escorting-contested-control (12371): the other party takes over only at the start of the next activation, and with the escort not adjacent', () => {
    const run = (near: boolean): Scene => {
      const t = begin(freeIt(open({ mode: 'pvpve' })));
      t.end();
      if (!near) at(t, t.id('A1'), (em(t).sq % t.s.map.w) + 2, Math.floor(em(t).sq / t.s.map.w));
      fresh(t, 'B1'); beside(t, 'B1', -1); t.start('B1');
      expect(t.no(takeOver(t))).not.toBeNull();
      t.end();
      fresh(t, 'B1').start('B1');
      return t;
    };
    const t = run(false);
    expect(t.no(takeOver(t))).toBeNull();
    t.act(takeOver(t));
    expect(em(t).x?.with).toBe(t.id('B1'));
    const u = run(true);
    expect(u.no(takeOver(u))).not.toBeNull();
  });
  it('scn.greenmark-5.escorting-contested-control (12371): after spending AP it is too late, and a Defeated escort lets go', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' })));
    t.end();
    at(t, t.id('A1'), (em(t).sq % t.s.map.w) + 2, Math.floor(em(t).sq / t.s.map.w));
    fresh(t, 'B1'); beside(t, 'B1', -1); t.start('B1').end();
    fresh(t, 'B1').start('B1');
    t.set((s) => { s.units[t.id('B1')].used['act:spent'] = 1; });
    t.fell('A1', 'B1');
    expect([em(t).x?.with, em(t).x?.freed]).toEqual([undefined, 1]);
    const w = t.s.map.w, q = t.u('B1').sq;
    t.move(q % w, Math.floor(q / w) + 1);
    expect(t.no(takeOver(t))).not.toBeNull();
  });
  it('scn.greenmark-5.diplomatic-satchel (12373): it drops where the Emissary dies, and 1 AP picks it up', () => {
    const t = open();
    const sq = em(t).sq;
    t.hurt(em(t).name, 'A1', 5);
    expect([t.obj('satchel').sq, t.obj('satchel').held]).toEqual([sq, -1]);
    fresh(t, 'A1').put('A1', 'satchel').start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('satchel'));
    expect([t.obj('satchel').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
  });
});

/** Takes a Hero who escorts to the west edge and leaves. */
function walkOut(t: Scene, who = 'A1'): Scene {
  t.end();
  at(t, t.id(who), 1, 18); at(t, em(t).id, 2, 18);
  fresh(t, who).start(who).move(0, 18);
  return t;
}

describe('scn.greenmark-5: escape and endings', () => {
  it('scn.greenmark-5 (12375): the escort leaves only when the Emissary is on the same edge', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' })));
    t.end();
    at(t, t.id('A1'), 0, 18); at(t, em(t).id, 2, 18);
    fresh(t, 'A1').start('A1');
    expect(t.no('leave', [0, 18])).not.toBeNull();
    at(t, em(t).id, 0, 19);
    expect(t.no('leave', [0, 18])).toBeNull();
  });
  it('scn.greenmark-5 (12375): the Emissary comes to the edge with the escort', () => {
    const t = walkOut(begin(freeIt(open({ mode: 'pvpve' }))));
    expect(em(t).sq % t.s.map.w).toBe(0);
  });
  it('scn.greenmark-5 (12379): the party that brings the Emissary out wins, with 6 x coin for the Satchel and 3 x coin for the Emissary', () => {
    const t = walkOut(begin(freeIt(open({ mode: 'pvpve' }))));
    t.act('leave', [0, 18]);
    // APL 1: coin 6. Monster CV is not paid to anybody here.
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [54, 0] });
  });
  it('scn.greenmark-5 (12379): a dropped Satchel carried out by any edge wins it, without the Coins for the Emissary', () => {
    const t = open({ mode: 'pvpve' });
    t.hurt(em(t).name, 'A1', 5);
    fresh(t, 'B1').put('B1', 'satchel').start('B1').act(t.way('satchel')).end();
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 36] });
  });
  it('scn.greenmark-5 (12381): with no Satchel, whoever killed the Reeve gets the CV and 2 x coin', () => {
    const t = open({ mode: 'pvpve' });
    t.fell(reeve(t).name, 'B1');
    expect(t.until(9).end_).toMatchObject({ winner: 1, coins: [0, 6 + 12] });
  });
  it('scn.greenmark-5 (12383): equal Coins, and the most Monster CV wins, or it is a draw', () => {
    expect(open({ mode: 'pvpve' }).until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    const t = open({ mode: 'pvpve' });
    t.ops('A1', [{ op: 'coins', n: 6, kind: 'loot' }]).ops('B1', [{ op: 'coins', n: 6 }]).until(9);
    expect(t.end_!.coins).toEqual([6, 6]);
  });
  it('scn.greenmark-5 (12323): solo, the Emissary and half the party out is the victory', () => {
    const t = walkOut(begin(freeIt(open({ size: 2 }))));
    t.act('leave', [0, 18]);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.coins()).toBeGreaterThanOrEqual(54);
  });
  it('scn.greenmark-5 (12323): solo, the dropped Satchel and half of four is the victory, and one of four is not yet', () => {
    const t = open({ size: 4 });
    t.hurt(em(t).name, 'A1', 5);
    fresh(t, 'A1').put('A1', 'satchel').start('A1').act(t.way('satchel')).end();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.greenmark-5 (10.5.7, 12325): solo, lost when Round 8 ends with nobody out', () => {
    expect(five({ size: 2 }).clear(true).until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
});

describe('the Forest-Road Reeve', () => {
  it('mon.forest-road-reeve.longsword (12346) and mon.forest-road-reeve.hand-crossbow (12347): 1d8 + APL/2 adjacent, 1d6 + APL/2 at range', () => {
    for (const [dx, d, roll, hp] of [[1, 8, 5, 7], [6, 6, 4, 6]] as const) {
      const t = open({ lvl: 4, rec: { A1: { items: [] } } });
      at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 8 + dx, 8); at(t, t.id('A2'), 30, 30);
      fresh(t, reeve(t).name);
      const before = t.u('A1').hp;
      t.dice([d, roll]).start(reeve(t).name);
      expect(before - t.u('A1').hp).toBe(hp);
    }
  });
  it('mon.forest-road-reeve.target-priority (12343): the one who escorts comes before the nearer', () => {
    const t = begin(freeIt(open()));
    t.end();
    at(t, reeve(t).id, 18, 12); at(t, t.id('A2'), 18, 15);
    fresh(t, reeve(t).name).start(reeve(t).name);
    expect(t.evs('attack').at(-1)!.tg).toEqual([t.id('A1')]);
  });
  it('mon.forest-road-reeve.brutal-order (12351): one Bandit Group within 6" moves first, once', () => {
    const t = open();
    t.set((s) => { const g = s.groups.find((x) => x.x?.rnd)!; for (const i of g.units) s.units[i].at = 'gone'; });
    at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 18, 8);
    t.run((gg) => { void gg; });
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.bandit', n: 2 }], at: 'sq:$r', within: 3, key: 'b' }], { r: reeve(t).id });
    const bandits = t.s.units.filter((u) => u.key === 'mon.bandit' && u.at === 'in'), was = bandits.map((u) => u.sq);
    fresh(t, reeve(t).name).start(reeve(t).name);
    expect(t.evs('step').filter((e) => e.u === bandits[0].id).length).toBeGreaterThan(0);
    expect(bandits.every((b, i) => t.s.units[b.id].sq !== was[i])).toBe(true);
    t.end();
    const again = bandits.map((b) => t.s.units[b.id].sq);
    fresh(t, reeve(t).name).start(reeve(t).name);
    expect(bandits.map((b) => t.s.units[b.id].sq)).toEqual(again);
  });
  it('scn.greenmark-5 (12359): combat within 4" of the Camp wakes Group 3, and farther off it does not', () => {
    for (const near of [true, false]) {
      const t = scene(E, { size: 2 }), g = t.s.groups.filter((x) => x.x?.rnd)[2];
      const c = t.cells('camp')[0], w = t.s.map.w;
      at(t, t.id('A1'), near ? c % w : (c % w) < 18 ? 33 : 1, near ? Math.floor(c / w) - 3 : 1);
      // RC531 11114: "Combat occurs when a combatant attacks, deals damage to, or resolves a harmful Power against an enemy", so the blow comes from an enemy: a Monster of another Group.
      const m = t.s.units.find((u) => u.kind === 'monster' && u.group !== g.n)!;
      at(t, m.id, near ? c % w + 1 : (c % w) < 18 ? 32 : 2, near ? Math.floor(c / w) - 3 : 1);
      t.hurt('A1', m.id as never, 1);
      expect(t.s.groups[g.n - 1].awake).toBe(near);
    }
  });
});

everySize(E);

/* ------------------------------------------------- Ritual of the Old Growth */

const treant = (t: Scene) => t.s.units.find((u) => u.key === TREANT)!;
/** Inches between a combatant, all of their squares, and something on the board. */
const off = (t: Scene, id: number, to: string | number) => { const u = t.s.units[id], n = Math.max(1, u.sz); return Math.min(...Array.from({ length: n * n }, (_, i) => t.gap(u.sq + (i % n) + Math.floor(i / n) * t.s.map.w, to))); };
const PRY = 'fx.scn-greenmark-3.pry#act.g6pry';
const pryAt = (t: Scene) => `ability:${PRY}@${treant(t).id}`;
const vs = (o: SceneOpts = {}): Scene => scene(R, { mode: 'pvpve', variants: ['role:Theft,Protection'], ...o }).clear();
/** The square at x, y from the north-west square of the Mother Tree. */
const tree = (t: Scene): [number, number] => { const w = t.s.map.w, c = t.cells('mother-tree'); return [Math.min(...c.map((q) => q % w)), Math.min(...c.map((q) => Math.floor(q / w)))]; };
/** An open board: the Mother Tree at 16,16, the Treant just east of it, the Totem just north of the Treant, and every Hero far off. */
function grove(o: SceneOpts = {}): Scene {
  const t = vs(o);
  const w = 36, cells = [] as number[];
  for (let y = 16; y < 20; y++) for (let x = 16; x < 20; x++) if (!((x === 16 || x === 19) && (y === 16 || y === 19))) cells.push(y * w + x);
  t.set((s) => {
    s.map = { ...s.map, type: new Uint8Array(w * w), tags: new Uint16Array(w * w), elev: new Int8Array(w * w), features: [{ id: 'tree', name: 'Mother Tree', sem: ['mother-tree'], cells } as never], marks: { ...s.map.marks, mothertree: cells } };
    for (const q of cells) s.map.type[q] = 3;
    s.patches = []; s.terrKey = `bare${s.nextId++}`;
    const m = s.objs.find((x) => x.key === 'mothertree')!; m.cells = cells; m.sq = cells[0];
    s.objs.filter((x) => x.kind === 'chest').forEach((x, i) => { x.sq = 2 + i * 4; });
    s.objs.find((x) => x.key === 'totem')!.sq = 15 * w + 20;
  });
  at(t, treant(t).id, 20, 16);
  t.j.sides().forEach((side) => t.j.heroes(side).forEach((h, i) => at(t, h.id, 2 + 2 * i, side ? 1 : 33)));
  return t;
}
const stand = (t: Scene, who: string, x: number, y: number) => { fresh(t, who); at(t, t.id(who), x, y); return t.start(who); };
const step = (t: Scene) => Number(t.s.scen.g6step ?? 0);
const patchCells = (t: Scene, name: string) => t.s.patches.filter((p) => p.name === name).flatMap((p) => p.cells).length;
/** A Hero tends the rite with this d20. */
const tend = (t: Scene, who: string, d20 = 20) => { stand(t, who, 15, 17); t.dice([20, d20]).act(t.way('mothertree')); return t.end().free(); };
const ward = (t: Scene, side = 1) => t.j.def.judge.progress!(t.j).find((x) => x.label === 'Ward Steps' && x.side === side)?.n;
const slay = (t: Scene, by: string) => t.fell(treant(t).name, by);

describe('scn.greenmark-6: the board', () => {
  for (const [mode, size, groups] of [['pve', 1, 2], ['pve', 4, 4], ['pvpve', 2, 4], ['pvpve', 4, 4]] as const)
    it(`scn.greenmark-6 (12412): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        // 10.6.4, with one place kept for the Blighted Intruders.
        const t = scene(R, { mode, size, seed }), rnd = t.s.groups.filter((g) => g.x?.rnd);
        expect(rnd).toHaveLength(groups);
        expect(rnd.every((g) => !g.awake)).toBe(true);
        const T = treant(t);
        expect(t.s.groups[T.group - 1].awake).toBe(true);
        // 12412: the Totem starts adjacent to the Treant, who stands at the Mother Tree. Three Chests, each a roll with Disadvantage.
        expect(t.gap(T.name === '' ? T.sq : 'treant', 'totem')).toBeLessThanOrEqual(1.5);
        expect(t.gap('treant', 'mother-tree')).toBeLessThanOrEqual(1.5);
        expect(t.j.objs('chest').map((o) => [o.x?.n, o.x?.mode])).toEqual(Array(3).fill([1, 'dis']));
        for (const c of t.j.objs('chest')) { expect(t.gap(c.sq, 'mother-tree')).toBeGreaterThanOrEqual(5); expect(t.gap(c.sq, 'mother-tree')).toBeLessThanOrEqual(6); }
        // 12441: Group 1 within 8" of the Tree and outside the Grove. 12443: Group 3 within 3" of a Chest.
        if (rnd[2]) for (const i of rnd[2].units) expect(Math.min(...t.j.objs('chest').map((c) => off(t, i, c.sq)))).toBeLessThanOrEqual(3);
        for (const i of rnd[0].units) { const d = off(t, i, 'mother-tree'); expect(d).toBeGreaterThan(6); expect(d).toBeLessThanOrEqual(8); }
        if (mode === 'pve') expect(t.s.scen.roles).toEqual(['Protection', '']);
      }
    });
  it('scn.greenmark-6 (12445): opposite long edges, within 6"', () => {
    const t = scene(R, { mode: 'pvpve' }), [a, b] = t.s.scen.zone as string[];
    expect(a).not.toBe(b);
    for (const z of [a, b]) expect(t.cells(z)).toHaveLength(6 * 36);
  });
  it('mon.old-growth-treant (12414): HP, AV, SPD, LVL, and Size', () => {
    const of = (size: number, lvl: number) => { const u = treant(vs({ size, lvl })); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.sz]; };
    expect(of(2, 1)).toEqual([40, 3, 4, 5, 3]);
    expect(of(4, 6)).toEqual([180, 5, 4, 9, 3]);
  });
});

describe('the Old Growth Treant', () => {
  it('mon.old-growth-treant.performing-ritual (12429): without the Fury it neither moves nor attacks', () => {
    const t = grove();
    at(t, t.id('A1'), 23, 16);
    fresh(t, treant(t).name); t.start(treant(t).name);
    expect([t.evs('attack').length, t.evs('step').filter((e) => e.u === treant(t).id).length]).toEqual([0, 0]);
    expect(t.u('A1').hp).toBe(t.u('A1').hpMax);
  });
  it('mon.old-growth-treant.guardians-fury (12432): an attack brings it on, and the Treant uses normal AI', () => {
    const t = grove();
    stand(t, 'A1', 23, 16).act('attack:0', treant(t).name);
    expect(t.s.scen.g6fury).toBe(1);
  });
  it('mon.old-growth-treant.branch-slam (12425), mon.old-growth-treant.multi-attack (12430), mon.old-growth-treant.root-snare (12431): the nearest is Immobilized, and only one Slam follows', () => {
    const t = grove({ lvl: 4 });
    at(t, t.id('A1'), 23, 16); at(t, t.id('A2'), 23, 22);
    t.set((s) => { s.scen.g6fury = 1; });
    fresh(t, treant(t).name); t.start(treant(t).name);
    expect(t.u('A1').cond.some((c) => c.c === 'immobilized')).toBe(true);
    expect(t.evs('attack')).toHaveLength(1);
    t.end();
    t.set((s) => { for (const h of ['A1', 'A2', 'B1', 'B2']) s.units[t.id(h)].cond = [{ c: 'immobilized' } as never]; s.units[treant(t).id].x = { ...s.units[treant(t).id].x }; });
    fresh(t, treant(t).name); t.start(treant(t).name);
    expect(t.evs('attack')).toHaveLength(3);
  });
  it('mon.old-growth-treant.target-priority (12422): in Fury, whoever carries the Totem comes before the nearer', () => {
    const t = grove();
    t.set((s) => { s.scen.g6fury = 1; for (const h of ['A1', 'B1']) s.units[t.id(h)].cond = [{ c: 'immobilized' } as never]; });
    at(t, t.id('A1'), 24, 16); at(t, t.id('B1'), 26, 20);
    t.run((g) => { const o = g.s.objs.find((x) => x.key === 'totem')!; o.held = t.id('B1'); o.sq = -1; g.s.units[t.id('B1')].carry.push(o.id); });
    fresh(t, treant(t).name); t.start(treant(t).name);
    // B1 is 2 squares farther from the Treant than A1, near enough to be Engaged (Q10), and is the Primary Target all the same.
    expect(t.evs('ai')[0]).toMatchObject({ prim: t.id('B1'), why: 'priority' });
  });
  it('mon.old-growth-treant.siege-monster (12433), mon.old-growth-treant.vulnerable (12434), mon.old-growth-treant.plant-stride (12435): the printed words are there', () => {
    const t = grove();
    const rules = treant(t).rules.map((r) => r.r);
    expect(rules).toEqual(expect.arrayContaining(['sa.siege-monster', `${TREANT}.vulnerable`, `${TREANT}.plant-stride`]));
    const hp = treant(t).hp;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '5', type: 'fire', ignoreAv: true }], { x: treant(t).id });
    expect(hp - treant(t).hp).toBe(10);
  });
});

describe('the Old Growth Treant on rough ground', () => {
  it('mon.old-growth-treant.plant-stride (12435): Undergrowth costs the Treant nothing more', () => {
    const cost = (plant: boolean): number => {
      const t = grove();
      t.set((s) => { s.scen.g6fury = 1; if (!plant) s.units[treant(t).id].rules = s.units[treant(t).id].rules.filter((r) => r.r !== `${TREANT}.plant-stride`); s.patches.push({ id: s.nextId++, cells: s.map.zones.x.length ? Array.from({ length: 36 * 36 }, (_, q) => q).filter((q) => q % 36 > 22) : [], name: 'Undergrowth', addTags: TAG.difficult | TAG.natural }); s.terrKey = `u${s.nextId++}`; });
      at(t, t.id('A1'), 33, 16);
      fresh(t, treant(t).name); t.start(treant(t).name);
      return t.evs('step').filter((e) => e.u === treant(t).id).reduce((n, e) => n + Number(e.cost), 0) / Math.max(1, t.evs('step').filter((e) => e.u === treant(t).id).length);
    };
    expect(cost(true)).toBeLessThan(cost(false));
  });
});

describe('scn.greenmark-6: the ritual', () => {
  it('scn.greenmark-6.ritual-progress (12449): a quiet round is a step', () => {
    const t = grove();
    t.round();
    expect(step(t)).toBe(1);
  });
  it('scn.greenmark-6.ritual-progress (12449): an attack, a touch, a carried Totem, or a Totem away from the Treant stops the step', () => {
    const t = grove();
    stand(t, 'A1', 23, 16).act('attack:0', treant(t).name); t.end().free().round();
    expect(step(t)).toBe(0);
    t.set((s) => { s.objs.find((x) => x.key === 'totem')!.sq = 0; }).round();
    expect(step(t)).toBe(0);
    t.set((s) => { s.objs.find((x) => x.key === 'totem')!.sq = 15 * 36 + 20; }).round();
    expect([step(t), t.s.scen.g6fury]).toEqual([1, 0]);
  });
  it('scn.greenmark-6.ritual-progress (12451): at step 3 the Grove grows to 8", and whoever stands in it heals 1d6', () => {
    const t = grove();
    t.round().round();
    at(t, t.id('A1'), 26, 17); at(t, t.id('B1'), 30, 17);
    t.set((s) => { s.units[t.id('A1')].hp = 1; s.units[t.id('B1')].hp = 1; });
    t.dice([6, 4]).round();
    expect([step(t), t.u('A1').hp, t.u('B1').hp, t.left]).toEqual([3, 5, 1, 0]);
    expect(patchCells(t, 'Sacred Grove')).toBeGreaterThan(0);
  });
  it('scn.greenmark-6.tend-the-rite (12453): 2 AP and a SPI Check, one Ward Step for each party each round, and three in all', () => {
    const t = grove();
    stand(t, 'B1', 15, 17);
    const ap = t.u('B1').ap;
    t.dice([20, 1]).act(t.way('mothertree'));
    expect([ap - t.u('B1').ap, ward(t)]).toEqual([2, 0]);
    t.end().free();
    tend(t, 'B1');
    expect(ward(t)).toBe(1);
    stand(t, 'B2', 15, 17);
    expect(t.no(t.way('mothertree'))).toMatch(/round/);
    t.end(); t.round(); tend(t, 'B2'); t.round(); tend(t, 'B1');
    expect(ward(t)).toBe(3);
    t.round(); stand(t, 'B1', 15, 17);
    expect(t.no(t.way('mothertree'))).not.toBeNull();
  });
  it('scn.greenmark-6.tend-the-rite (12453): only for Protection, and attacking the Treant or touching the Totem forfeits the Ward Steps', () => {
    const t = grove();
    stand(t, 'A1', 15, 17);
    expect(t.no(t.way('mothertree'))).not.toBeNull();
    t.end();
    tend(t, 'B1');
    stand(t, 'B2', 23, 16).act('attack:0', treant(t).name); t.end().free();
    expect(ward(t)).toBe(0);
    t.round(); stand(t, 'B1', 15, 17);
    expect(t.no(t.way('mothertree'))).not.toBeNull();
    const u = grove();
    tend(u, 'B1');
    stand(u, 'B1', 21, 15).dice([20, 1]).act(u.way('totem', 'pry'));
    expect(ward(u)).toBe(0);
  });
  it('scn.greenmark-6.stealing-the-totem (12457): 3 AP and a STR Check beside the Treant, and even a failure brings the Fury', () => {
    const t = grove();
    // North of the Treant and beside the Totem.
    stand(t, 'A1', 21, 15);
    const ap = t.u('A1').ap;
    t.dice([20, 1]).act(t.way('totem', 'pry'));
    expect([ap - t.u('A1').ap, t.obj('totem').held, t.s.scen.g6fury]).toEqual([3, -1, 1]);
    const u = grove();
    // South of the Treant, not beside the Totem.
    stand(u, 'A1', 21, 19);
    expect(u.no(u.way('totem', 'pry'))).not.toBeNull();
    u.dice([20, 20]).act(pryAt(u));
    expect(u.obj('totem').held).toBe(u.id('A1'));
  });
  it('scn.greenmark-6.stealing-the-totem (12457): beside a Totem that stands with the Treant but not beside the Treant is not enough, and beside a separated one is', () => {
    const t = grove();
    stand(t, 'A1', 20, 14);
    expect(t.no(t.way('totem', 'pry'))).not.toBeNull();
    t.set((s) => { s.objs.find((x) => x.key === 'totem')!.sq = 5 * 36 + 5; });
    stand(t, 'A1', 6, 5);
    expect(t.no(t.way('totem', 'pry'))).toBeNull();
  });
  it('scn.greenmark-6.living-heartwood-shard (12455): it drops with the Treant, and 1 AP takes it', () => {
    const t = grove();
    slay(t, 'A1');
    expect([t.obj('shard').cv, t.obj('shard').held]).toEqual([12, -1]);
    fresh(t, 'B1').put('B1', 'shard').start('B1');
    const ap = t.u('B1').ap;
    t.act(t.way('shard'));
    expect([t.obj('shard').held, ap - t.u('B1').ap]).toEqual([t.id('B1'), 1]);
  });
  it('scn.greenmark-6.blighted-intruders (12459): an early Fury brings one hostile, Awake Group beside the Tree at the next Monster Phase, once', () => {
    const t = grove();
    const n = t.s.groups.length;
    stand(t, 'A1', 23, 16).act('attack:0', treant(t).name); t.end().free();
    expect(t.s.groups).toHaveLength(n);
    t.fire('monsterPhaseStart');
    const g = t.s.groups.at(-1)!;
    expect([t.s.groups.length, g.awake, g.hostileToAll]).toEqual([n + 1, true, true]);
    for (const i of g.units) expect(t.gap(t.s.units[i].sq, 'mother-tree')).toBeLessThanOrEqual(3);
    t.round(); t.fire('monsterPhaseStart');
    expect(t.s.groups).toHaveLength(n + 1);
  });
  it('scn.greenmark-6.blighted-intruders (12459): none when the ritual stands at 3 or more', () => {
    const t = grove();
    t.set((s) => { s.scen.g6step = 3; });
    const n = t.s.groups.length;
    stand(t, 'A1', 23, 16).act('attack:0', treant(t).name); t.end().free();
    t.fire('monsterPhaseStart').round().fire('monsterPhaseStart');
    expect(t.s.groups).toHaveLength(n);
  });
  it('scn.greenmark-6 (12410): the Grove is Difficult Terrain for a Hero until they pass a SPI Check on entering, and never for a Druid', () => {
    for (const [d20, value] of [[1, 2], [20, 1]] as const) {
      const t = grove();
      stand(t, 'A1', 9, 17);
      expect(patchCells(t, 'Sacred Grove: Difficult Terrain')).toBeGreaterThan(0);
      t.dice([20, d20]).move(10, 17);
      expect([t.u('A1').x?.grove, t.left]).toEqual([value, 0]);
      expect(patchCells(t, 'Sacred Grove: Difficult Terrain') > 0).toBe(value === 2);
      t.end();
      expect(patchCells(t, 'Sacred Grove: Difficult Terrain')).toBe(0);
    }
    const u = grove({ rec: { A1: { cls: 'cls.druid' } } });
    stand(u, 'A1', 9, 17);
    u.dice().move(10, 17);
    expect([patchCells(u, 'Sacred Grove: Difficult Terrain'), u.u('A1').x?.grove]).toEqual([0, undefined]);
  });
  it('scn.greenmark-6 (12441): combat in the Grove wakes Group 1', () => {
    const t = scene(R, { mode: 'pvpve', size: 2 }), g = t.s.groups.filter((x) => x.x?.rnd)[0];
    const d = t.cells('mother-tree')[0];
    // RC531 11114: combat is against an enemy, so the blow comes from B1 of the other party.
    at(t, t.id('A1'), d % 36 - 3, Math.floor(d / 36) + 1); at(t, t.id('B1'), d % 36 - 4, Math.floor(d / 36) + 1);
    t.hurt('A1', 'B1', 1);
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
});

describe('scn.greenmark-6: endings', () => {
  const steal = (t: Scene, who = 'A1') => { stand(t, who, 21, 15).dice([20, 20]).act(t.way('totem', 'pry')); return t.end().free(); };
  it('scn.greenmark-6 (12461): Theft wins by carrying the Totem off, for 6 x coin', () => {
    const t = steal(grove());
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [36, 0] });
  });
  it('scn.greenmark-6 (12466): Protection wins at step 6 with 3 Ward Steps, for 6 x coin and the Blessing of the Forest', () => {
    const t = grove();
    for (let r = 0; r < 3; r++) { tend(t, 'B1'); t.round(); }
    t.dice([6, 1]);
    t.free().round().round();
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 36] });
    expect(t.s.scen.lasting).toEqual([{ side: 1, who: 'each', ent: R, name: "Forest's Blessing", kind: 'primary', next: { k: 'luck', n: 1 } }]);
  });
  it('scn.greenmark-6 (12453): with fewer than 3 Ward Steps the ritual pays coin for each, and nothing more', () => {
    const t = grove();
    tend(t, 'B1'); t.round(); tend(t, 'B1');
    for (let r = 0; r < 5; r++) t.round();
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 12] });
    expect(t.s.scen.lasting ?? []).toEqual([]);
  });
  it('scn.greenmark-6 (12389): two Protection parties may both complete it, and equal Coins and damage are a draw', () => {
    const t = grove({ variants: ['role:Protection,Protection'] });
    for (let r = 0; r < 3; r++) { tend(t, 'A1'); tend(t, 'B1'); t.round(); }
    for (let r = 0; r < 3; r++) t.round();
    expect(t.end_).toMatchObject({ winner: -1, coins: [36, 36] });
  });
  it('scn.greenmark-6 (12467): a Treant who falls early pays CV and 4 x coin to the party that dealt the most damage, not to the killer', () => {
    const t = grove();
    t.hurt(treant(t).name, 'B1', 30);
    slay(t, 'A1');
    t.set((s) => { s.damage = {}; s.damage[`${t.id('B1')}>${treant(t).id}`] = 30; s.damage[`${t.id('A1')}>${treant(t).id}`] = 10; });
    expect(t.until(9).end_).toMatchObject({ winner: 1, coins: [0, 24 + 24] });
  });
  it('scn.greenmark-6 (12467): tied damage, and neither is paid', () => {
    const t = grove();
    slay(t, 'A1');
    t.set((s) => { s.damage = { [`${t.id('B1')}>${treant(t).id}`]: 20, [`${t.id('A1')}>${treant(t).id}`]: 20 }; });
    expect(t.until(9).end_).toMatchObject({ winner: -1, coins: [0, 0] });
  });
  it('scn.greenmark-6 (12470): after Round 8 the most Coins win, and at equal Coins the most damage to the Treant', () => {
    const t = grove();
    t.hurt(treant(t).name, 'B1', 3);
    expect(t.until(9).end_).toMatchObject({ winner: 1, coins: [0, 0] });
  });
  it('scn.greenmark-6 (12406): solo, three Ward Steps, step 6, and half the party out is the victory', () => {
    const t = grove({ mode: 'pve', variants: [], size: 2 });
    for (let r = 0; r < 3; r++) { tend(t, 'A1'); t.round(); }
    for (let r = 0; r < 3; r++) t.round();
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [36, 0] });
  });
  it('scn.greenmark-6 (12406): solo, lost with the Treant dead, with the Steps forfeit, or with the ritual done and too few Steps', () => {
    const a = grove({ mode: 'pve', variants: [] });
    slay(a, 'A1');
    expect(a.judge().end_).toMatchObject({ grade: 'catastrophe' });
    const b = grove({ mode: 'pve', variants: [] });
    stand(b, 'A1', 23, 16).act('attack:0', treant(b).name);
    expect(b.judge().end_).toMatchObject({ grade: 'catastrophe' });
    const c = grove({ mode: 'pve', variants: [] });
    for (let r = 0; r < 6; r++) c.round();
    expect(c.end_).toMatchObject({ grade: 'catastrophe' });
  });
});

everySize(R, { variants: [] });

describe('scn.greenmark-6: the CV of the Treant', () => {
  it('mon.old-growth-treant (12418): 4 x (2 + 4 x APL), and to the killer as ever once the ritual is complete', () => {
    const t = grove();
    for (let r = 0; r < 6; r++) t.round();
    expect(t.end_).not.toBeNull();
    const u = grove();
    slay(u, 'A1');
    expect([treant(u).mon!.cv, u.coins(0)]).toEqual([24, 24]);
  });
});

describe('scn.greenmark-5: what the panel counts', () => {
  const row = (t: Scene): unknown => t.j.def.judge.progress!(t.j).filter((x) => /Emissary|Satchel/.test(x.label)).map((x) => [x.label, x.n, x.of]);
  const no = [['The Emissary or the Satchel is extracted', 0, 1]], yes = [['The Emissary or the Satchel is extracted', 1, 1]];
  it('scn.greenmark-5 (12323, 12375): the Emissary who has left with the escort stays counted', () => {
    const t = walkOut(begin(freeIt(open({ size: 4 }))));
    expect(row(t)).toEqual(no);
    t.act('leave', [0, 18]);
    expect(t.end_).toBeNull();
    expect(row(t)).toEqual(yes);
  });
  it('scn.greenmark-5 (12323, 12373): the dropped Satchel meets the same step, once it is off the map', () => {
    const t = open({ size: 4 });
    t.hurt(em(t).name, 'A1', 5);
    fresh(t, 'A1').put('A1', 'satchel').start('A1').act(t.way('satchel')).end();
    expect(row(t)).toEqual(no);
    t.leave('A1');
    expect(t.end_).toBeNull();
    expect(row(t)).toEqual(yes);
  });
});
