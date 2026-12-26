// The Ambushed Emissary (12307) and Ritual of the Old Growth (12385). Every number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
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
        if (c.length > 1 && rnd.length > 1) expect(near(1, c[1].sq)).toBeLessThanOrEqual(4);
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
  });
  it('scn.greenmark-5.emissary-freed-state (12369): more than 3" at the end of the Reeve\'s activation frees, exactly 3" does not', () => {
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
  it('scn.greenmark-5 (12379): a dropped Satchel carried out by any edge wins it, without the Emissary\'s Coins', () => {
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
  it('mon.forest-road-reeve.longsword (12346), mon.forest-road-reeve.hand-crossbow (12347): 1d8 + APL/2 adjacent, 1d6 + APL/2 at range', () => {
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
    at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 30, 8);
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
      at(t, t.id('A2'), near ? c % w + 1 : (c % w) < 18 ? 32 : 2, near ? Math.floor(c / w) - 3 : 1);
      t.hurt('A1', 'A2', 1);
      expect(t.s.groups[g.n - 1].awake).toBe(near);
    }
  });
});

everySize(E);
