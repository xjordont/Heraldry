// Audit of The Ambushed Emissary (12307) and Ritual of the Old Growth (12385). Every number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { TAG } from '../../src/engine/types.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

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
const treant = (t: Scene) => t.s.units.find((u) => u.key === TREANT)!;
/** Inches between a combatant, all of their squares, and something on the board. */
const off = (t: Scene, id: number, to: string | number) => { const u = t.s.units[id], n = Math.max(1, u.sz); return Math.min(...Array.from({ length: n * n }, (_, i) => t.gap(u.sq + (i % n) + Math.floor(i / n) * t.s.map.w, to))); };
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
const hold = (t: Scene, who: string) => t.run((g) => { const o = g.s.objs.find((x) => x.key === 'totem')!; o.held = t.id(who); o.sq = -1; g.s.units[t.id(who)].carry.push(o.id); });
const immob = (t: Scene, who: string) => t.u(who).cond.some((c) => c.c === 'immobilized');
const ai = (t: Scene) => { fresh(t, treant(t).name); return t.start(treant(t).name); };
const slams = (t: Scene) => t.evs('attack').filter((e) => e.u === treant(t).id).length;

describe('audit: The Ambushed Emissary', () => {
  it('scn.greenmark-5 (12359): Group 3 stands 6" from the centre of the Camp', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(E, { mode: 'pvpve', size: 2, seed }), g = t.s.groups.filter((x) => x.x?.rnd)[2], c = t.cells('campc');
      const d = Math.min(...g.units.map((i) => Math.min(...c.map((q) => off(t, i, q)))));
      expect(d).toBeGreaterThanOrEqual(5); expect(d).toBeLessThanOrEqual(7);
    }
  });
  it('scn.greenmark-5 (12375): the Emissary walks no more than 4" in one movement of the escort, and to the edge only then', () => {
    for (const [hx, ex, edge] of [[3, 4, true], [4, 5, false]] as const) {
      const t = begin(freeIt(open({ mode: 'pvpve' }))); t.end();
      at(t, t.id('A1'), hx, 18); at(t, em(t).id, ex, 19);
      fresh(t, 'A1').start('A1').move(0, 18);
      expect(em(t).sq % t.s.map.w === 0).toBe(edge);
    }
  });
  it('scn.greenmark-5 (12375): an escort who sets out from afar does not leave without the Emissary', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' }))); t.end();
    at(t, t.id('A1'), 3, 18); at(t, em(t).id, 4, 18);
    fresh(t, 'A1').start('A1');
    if (t.no('leave', [0, 18]) === null) t.act('leave', [0, 18]);
    expect([t.u('A1').at, t.end_]).toEqual(['in', null]);
  });
  it('scn.greenmark-5 (12379): the Reeve dead and the Emissary out: CV to the killer, no bounty', () => {
    const t = open({ mode: 'pvpve' });
    t.fell(reeve(t).name, 'B1');
    begin(t); t.end(); at(t, t.id('A1'), 1, 18); at(t, em(t).id, 2, 18);
    fresh(t, 'A1').start('A1').move(0, 18).act('leave', [0, 18]);
    expect(t.end_).toMatchObject({ winner: 0, coins: [54, 6] });
  });
  it('mon.captured-emissary (12333, R-24): the Reeve beside them goes for a Hero, and an area reaches them', () => {
    const t = open();
    at(t, reeve(t).id, 19, 18); at(t, t.id('A1'), 24, 18);
    fresh(t, reeve(t).name).start(reeve(t).name);
    expect(t.evs('attack').filter((e) => e.u === reeve(t).id).map((e) => e.tg)).toEqual([[t.id('A1')]]);
    t.hurt(em(t).name, 'A1', 2);
    expect(em(t).hp).toBe(3);
  });
  it('mon.forest-road-reeve (12335): halves round down, and the Level goes no lower than 2', () => {
    const of = (size: number, lvl: number) => { const u = reeve(found(five({ size, lvl }))); return [u.hpMax, u.av, u.lvl, u.mon!.cv]; };
    // (5 x 3 x 3) / 2 = 22, and (5 x 3 x 6) / 2 = 45 at APL 4 with AV 3.
    expect(of(3, 1)).toEqual([22, 2, 2, 6]);
    expect(of(3, 4)).toEqual([45, 3, 4, 18]);
  });
  it('mon.forest-road-reeve.target-priority (12343): with nobody escorting, a Hero beside the Emissary is nothing special', () => {
    const t = open();
    at(t, reeve(t).id, 18, 12); beside(t, 'A1', 1); at(t, t.id('A2'), 18, 15);
    fresh(t, reeve(t).name).start(reeve(t).name);
    expect(t.evs('attack').at(-1)!.tg).toEqual([t.id('A2')]);
  });
  it('mon.forest-road-reeve.longsword (12346): APL 1 adds nothing, and APL 6 adds 3', () => {
    for (const [lvl, plus] of [[1, 0], [6, 3]] as const) {
      const t = open({ lvl, rec: { A1: { items: [] } } });
      at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 9, 8); at(t, t.id('A2'), 30, 30);
      fresh(t, reeve(t).name); const was = t.u('A1').hp;
      t.dice([8, 3]).start(reeve(t).name);
      expect(was - t.u('A1').hp).toBe(3 + plus);
    }
  });
  it('mon.forest-road-reeve.hand-crossbow (12347): 8" is in range, and 1d6 it is', () => {
    const t = open({ lvl: 2, rec: { A1: { items: [] } } });
    at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 16, 8); at(t, t.id('A2'), 30, 30);
    fresh(t, reeve(t).name); const was = t.u('A1').hp;
    t.dice([6, 2]).start(reeve(t).name);
    expect([was - t.u('A1').hp, t.evs('step').filter((e) => e.u === reeve(t).id).length]).toEqual([3, 0]);
  });
  it('mon.forest-road-reeve.brutal-order (12351): a Group beyond 6" is not ordered and spends nothing, and each moves at most their Speed', () => {
    const t = open();
    at(t, reeve(t).id, 8, 8); at(t, t.id('A1'), 34, 8); at(t, t.id('A2'), 34, 10);
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.bandit', n: 2 }], at: 'sq:$r', within: 3, key: 'b' }], { r: reeve(t).id });
    const b = t.s.units.filter((u) => u.key === 'mon.bandit' && u.at === 'in').map((u) => u.id), spd = t.s.units[b[0]].spd / 2;
    at(t, b[0], 8, 25); at(t, b[1], 9, 25);
    fresh(t, reeve(t).name).start(reeve(t).name).end();
    expect(b.map((i) => t.s.units[i].sq)).toEqual([25 * 36 + 8, 25 * 36 + 9]);
    at(t, reeve(t).id, 8, 8); at(t, b[0], 10, 8); at(t, b[1], 20, 12);
    const was = b.map((i) => t.s.units[i].sq);
    fresh(t, reeve(t).name).start(reeve(t).name);
    b.forEach((i, k) => { const d = t.gap(was[k], t.s.units[i].sq); expect(d).toBeGreaterThan(spd - 1); expect(d).toBeLessThanOrEqual(spd); });
  });
  it('scn.greenmark-5.finding-the-emissary-deciphering-clues (12365): nobody reads a Clue twice or from afar, and two of three find the Camp', () => {
    const t = five({ size: 3 });
    const k1 = t.way('k1');
    read(t, 'A1', 'k1');
    fresh(t, 'A2').put('A2', 'k1').start('A2');
    expect(t.no(k1)).not.toBeNull();
    expect(t.no(t.way('k2'))).not.toBeNull();
    t.end();
    expect(reeve(t)).toBeUndefined();
    read(t, 'A1', 'k2');
    expect(reeve(t)).toBeDefined();
  });
  it('scn.greenmark-5.emissary-guarded-state (12367): a Reeve who walks up on their own ends the escort', () => {
    const t = begin(freeIt(open())); t.end();
    at(t, reeve(t).id, 18, 12); t.set((s) => { s.units[reeve(t).id].spd = 12; });
    t.ops(reeve(t).name, [{ op: 'move', who: 'self', d: 6, straight: true, must: true, toward: '$x' }], { x: em(t).id });
    expect(t.gap(reeve(t).sq, em(t).sq)).toBeLessThanOrEqual(3);
    expect([em(t).x?.with, em(t).x?.freed]).toEqual([undefined, 0]);
  });
  it('scn.greenmark-5.emissary-freed-state (12369): an ally of the escort begins an escort of their own, an opponent does not', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' })));
    expect(t.no(escort(t))).not.toBeNull();
    t.end();
    fresh(t, 'B1'); beside(t, 'B1', 0, 1); t.start('B1');
    expect(t.no(escort(t))).not.toBeNull();
    t.end();
    fresh(t, 'A2'); beside(t, 'A2', -1); t.start('A2').act(escort(t));
    expect(em(t).x?.with).toBe(t.id('A2'));
  });
  it('scn.greenmark-5.escorting-contested-control (12371): the right lapses with the next activation', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' }))); t.end();
    beside(t, 'A1', 2);
    fresh(t, 'B1'); beside(t, 'B1', -1); t.start('B1').end();
    at(t, t.id('B1'), 4, 32); fresh(t, 'B1').start('B1').end();
    beside(t, 'B1', -1); fresh(t, 'B1').start('B1');
    expect(t.no(takeOver(t))).not.toBeNull();
  });
  it('scn.greenmark-5.diplomatic-satchel (12373): a Defeated carrier drops it, and the other party may take it', () => {
    const t = open({ mode: 'pvpve' });
    t.hurt(em(t).name, 'A1', 5);
    fresh(t, 'B1').put('B1', 'satchel').start('B1').act(t.way('satchel')).end();
    t.fell('B1', 'A1');
    expect(t.obj('satchel').held).toBe(-1);
    fresh(t, 'A1').put('A1', 'satchel').start('A1').act(t.way('satchel'));
    expect(t.obj('satchel').held).toBe(t.id('A1'));
  });
});

describe('audit: Ritual of the Old Growth', () => {
  it('scn.greenmark-6 (12442): Group 2 stands on an approach path', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(R, { mode: 'pvpve', seed }), g = t.s.groups.filter((x) => x.x?.rnd)[1];
      const way = ['p1', 'p2', 'p3'].flatMap((id) => t.s.map.features.filter((f) => f.id === id).flatMap((f) => f.cells));
      expect(Math.min(...g.units.map((i) => Math.min(...way.map((q) => off(t, i, q)))))).toBeLessThanOrEqual(1);
    }
  });
  it('scn.greenmark-6 (12410): whoever flies over the Grove does not enter its ground', () => {
    const t = grove();
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 6 }] } }]);
    stand(t, 'A1', 9, 17);
    t.dice().act('move:fly', [11, 17]);
    expect(t.u('A1').x?.grove).toBeFalsy();
  });
  it('scn.greenmark-6 (12389): of two Protection parties that complete it, the higher Coin Value wins', () => {
    const t = grove({ variants: ['role:Protection,Protection'] });
    for (let r = 0; r < 3; r++) { tend(t, 'A1'); tend(t, 'B1'); t.round(); }
    t.ops('A1', [{ op: 'coins', n: 5, kind: 'loot' }]);
    for (let r = 0; r < 3; r++) t.round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [41, 36] });
  });
  it('mon.old-growth-treant (12414): the caps of the Level, and the CV', () => {
    const of = (size: number, lvl: number) => { const u = treant(vs({ size, lvl })); return [u.hpMax, u.av, u.lvl, u.mon!.cv]; };
    // (5 x 3 x 12) / 2 = 90, 3 + 1, 6, 4 x 14. At APL 8: (5 x 1 x 22) / 2 = 55, 3 + 2, 9 and not 11, 4 x 34.
    expect(of(3, 3)).toEqual([90, 4, 6, 56]);
    expect(of(1, 8)).toEqual([55, 5, 9, 136]);
  });
  it('mon.old-growth-treant.target-priority (12422): once the carrier has let go and acted again, the nearest comes first', () => {
    const t = grove();
    t.set((s) => { s.scen.g6fury = 1; for (const h of ['A1', 'B1']) s.units[t.id(h)].cond = [{ c: 'immobilized' } as never]; });
    at(t, t.id('A1'), 26, 16); at(t, t.id('B1'), 28, 20);
    ai(t);
    expect(t.evs('ai')[0]).toMatchObject({ prim: t.id('A1') });
  });
  it('mon.old-growth-treant.branch-slam (12425), mon.old-growth-treant.siege-monster (12433): 1d10 + APL/2 at 2" without a step, and a Hero is no object', () => {
    const t = grove({ lvl: 4, rec: { A1: { items: [] } } });
    t.set((s) => { s.scen.g6fury = 1; });
    at(t, t.id('A1'), 24, 17);
    fresh(t, treant(t).name); const was = t.u('A1').hp;
    t.dice([10, 5]).start(treant(t).name);
    expect([was - t.u('A1').hp, t.left, t.evs('step').filter((e) => e.u === treant(t).id).length]).toEqual([7, 0, 0]);
  });
  it('mon.old-growth-treant.performing-ritual (12429): in the Fury the Treant moves and attacks', () => {
    const t = grove(); at(t, t.id('A1'), 27, 17); t.set((s) => { s.scen.g6fury = 1; });
    ai(t);
    expect([t.evs('step').filter((e) => e.u === treant(t).id).length > 0, slams(t)]).toEqual([true, 1]);
  });
  it('mon.old-growth-treant.multi-attack (12430), mon.old-growth-treant.root-snare (12431): 8" is snared, 9" is not', () => {
    for (const [x, yes] of [[30, true], [31, false]] as const) {
      const t = grove(); at(t, t.id('A1'), x, 17); t.set((s) => { s.scen.g6fury = 1; });
      ai(t);
      expect(immob(t, 'A1')).toBe(yes);
    }
  });
  it('mon.old-growth-treant.root-snare (12431): a Hidden enemy is no target, and the next one is', () => {
    const t = grove(); t.set((s) => { s.scen.g6fury = 1; s.units[t.id('A1')].cond = [{ c: 'hidden' } as never]; });
    at(t, t.id('A1'), 26, 17); at(t, t.id('A2'), 28, 17);
    ai(t);
    expect([immob(t, 'A1'), immob(t, 'A2')]).toEqual([false, true]);
  });
  it('mon.old-growth-treant.guardians-fury (12432): a Totem carried into the round and lost there leaves the Fury on', () => {
    const t = grove();
    stand(t, 'A1', 21, 15).dice([20, 20]).act(t.way('totem', 'pry')); t.end().free().round();
    expect([step(t), t.obj('totem').held]).toEqual([0, t.id('A1')]);
    at(t, t.id('A1'), 21, 15); t.fell('A1', 'B1');
    expect(t.gap('treant', 'totem')).toBeLessThanOrEqual(1.5);
    t.round();
    expect([step(t), t.s.scen.g6fury]).toEqual([0, 1]);
    t.round();
    expect([step(t), t.s.scen.g6fury]).toEqual([1, 0]);
  });
  it('mon.old-growth-treant.guardians-fury (12432): the attack of a Monster counts too, and costs nobody their Ward Steps', () => {
    const t = grove(); tend(t, 'B1');
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.bandit', n: 1 }], at: 'sq:$r', within: 1, key: 'b', hostile: 'all' }], { r: treant(t).id });
    const b = t.s.units.find((u) => u.key === 'mon.bandit' && u.at === 'in')!;
    t.ops(b.name, [{ op: 'attack', who: 'self', at: '$x', free: true }], { x: treant(t).id });
    expect([t.s.scen.g6fury, ward(t)]).toEqual([1, 1]);
  });
  it('mon.old-growth-treant.vulnerable (12434): fire alone is doubled', () => {
    for (const [type, n] of [['fire', 6], ['ice', 3]] as const) {
      const t = grove(), hp = treant(t).hp;
      t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type }], { x: treant(t).id });
      expect(hp - treant(t).hp).toBe(n);
    }
  });
  it('mon.old-growth-treant.plant-stride (12435): ground that is neither forest nor undergrowth slows the Treant', () => {
    const cost = (tags: number): number => {
      const t = grove();
      t.set((s) => { s.scen.g6fury = 1; s.patches.push({ id: s.nextId++, cells: Array.from({ length: 36 * 36 }, (_, q) => q).filter((q) => q % 36 > 22), name: 'Ground', addTags: tags }); s.terrKey = `v${s.nextId++}`; });
      at(t, t.id('A1'), 33, 16); ai(t);
      return t.evs('step').filter((e) => e.u === treant(t).id).length;
    };
    // Speed 4": four squares of undergrowth, and two of rubble (the first may begin on open ground).
    expect(cost(TAG.difficult | TAG.natural)).toBe(4);
    expect(cost(TAG.difficult)).toBeLessThan(4);
  });
  it('scn.greenmark-6.ritual-progress (12451): 8" is in the grown Grove, 9" is not, and the ritual goes on past step 3', () => {
    const t = grove(); t.round().round();
    at(t, t.id('A1'), 27, 17); at(t, t.id('A2'), 28, 17);
    t.set((s) => { for (const h of ['A1', 'A2']) s.units[t.id(h)].hp = 1; });
    t.dice([6, 5]).round();
    expect([t.u('A1').hp, t.u('A2').hp, t.left]).toEqual([6, 1, 0]);
    t.free().round();
    expect(step(t)).toBe(4);
  });
  it('scn.greenmark-6.tend-the-rite (12453): each party has its own Step in a round, and one forfeits alone', () => {
    const t = grove({ variants: ['role:Protection,Protection'] });
    tend(t, 'A1'); tend(t, 'B1');
    expect([ward(t, 0), ward(t, 1)]).toEqual([1, 1]);
    stand(t, 'A2', 23, 16).act('attack:0', treant(t).name);
    expect([ward(t, 0), ward(t, 1)]).toEqual([0, 1]);
  });
  it('scn.greenmark-6.living-heartwood-shard (12455): 2 x coin to whoever carries it off, beside the reward for the damage', () => {
    const t = grove(); slay(t, 'A1');
    fresh(t, 'B1').put('B1', 'shard').start('B1').act(t.way('shard')).end();
    t.leave('B1');
    expect(t.coins(1)).toBe(12);
    expect(t.until(9).end_).toMatchObject({ winner: 0, coins: [48, 12] });
  });
  it('scn.greenmark-6.stealing-the-totem (12457): a Protection party that carries it off is paid for it, forfeits, and completes nothing', () => {
    const t = grove(); tend(t, 'B1');
    stand(t, 'B2', 21, 15).dice([20, 20]).act(t.way('totem', 'pry')); t.end().free();
    expect(ward(t)).toBe(0);
    t.leave('B2');
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 36] });
    expect(t.s.scen.lasting ?? []).toEqual([]);
  });
  it('scn.greenmark-6.blighted-intruders (12459): on the real board all of them stand within 3" of the Tree, worth no CV, and a Fury in the Monster Phase waits for the next', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(R, { mode: 'pvpve', seed, variants: ['role:Theft,Protection'] }).clear(), n = t.s.groups.length;
      t.set((s) => { s.phase = 'monster'; });
      t.ops('', [{ op: 'attack', who: '$a', at: '$x', free: true }], { a: t.id('A1'), x: treant(t).id });
      if (!t.s.scen.g6fury) { fresh(t, 'A1'); t.set((s) => { s.phase = 'monster'; }); t.run((g) => { g.fire('pickedUp', { u: -1 }); }); hold(t, 'A1'); t.run((g) => { g.fire('pickedUp', { u: t.id('A1') }); }); }
      expect(t.s.scen.g6fury).toBe(1);
      t.fire('monsterPhaseStart');
      expect(t.s.groups).toHaveLength(n);
      t.round().fire('monsterPhaseStart');
      expect(t.s.groups).toHaveLength(n + 1);
      const g = t.s.groups.at(-1)!;
      for (const i of g.units) { expect(off(t, i, 'mother-tree')).toBeLessThanOrEqual(3); }
      const was = t.coins(0); t.ops('A1', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic', ignoreAv: true }], { x: g.units[0] });
      expect([t.s.units[g.units[0]].at === 'in', t.coins(0)]).toEqual([false, was]);
    }
  });
});

describe('closing audit', () => {
  const HARD = 'Sacred Grove: Difficult Terrain';
  const led = (hx: number, ex: number, o: SceneOpts = {}) => { const t = begin(freeIt(open({ mode: 'pvpve', ...o }))); t.end(); at(t, t.id('A1'), hx, 18); at(t, em(t).id, ex, 18); return fresh(t, 'A1').start('A1'); };
  const xy = (t: Scene, id: number) => { const q = t.s.units[id].sq; return [q % 36, Math.floor(q / 36)]; };

  it('scn.greenmark-5 (12375): escort and Emissary leave together in one Move that begins away from the edge', () => {
    const t = led(2, 3), ap = t.u('A1').ap;
    t.act('leave', [0, 18]);
    expect([t.u('A1').at === 'in', em(t).at === 'in', ap - t.u('A1').ap]).toEqual([false, false, 1]);
    // APL 1: 6 x 6 for the Satchel, and 3 x 6 for the Emissary.
    expect(t.end_).toMatchObject({ winner: 0, coins: [54, 0] });
  });
  it('scn.greenmark-5 (12375, 11029): no declared way out from where the Emissary cannot come to the edge', () => {
    // 5" to go for the Emissary, who walks 4" at most.
    const t = led(3, 5);
    expect(t.no('leave', [0, 18])).not.toBeNull();
    expect(xy(t, em(t).id)).toEqual([5, 18]);
    // An edge is an edge: from 2" away both can.
    expect(led(2, 3).no('leave', [0, 18])).toBeNull();
  });
  it('scn.greenmark-5 (12375): two in a corner leave by the edge that both touch, and not by another', () => {
    const t = led(2, 3);
    at(t, t.id('A1'), 0, 0); at(t, em(t).id, 2, 0);
    expect(t.no('leave', [0, 0])).toBeNull();
    at(t, t.id('A1'), 0, 1); at(t, em(t).id, 1, 0);
    expect(t.no('leave', [0, 1])).not.toBeNull();
  });
  it('scn.greenmark-5.emissary-freed-state (12369): the ally pays 1 AP and has to be adjacent, and then the Emissary moves with the ally alone', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' }))); t.end();
    fresh(t, 'A2'); beside(t, 'A2', -2); t.start('A2');
    expect(t.no(escort(t))).not.toBeNull();
    t.end(); fresh(t, 'A2'); beside(t, 'A2', -1); t.start('A2');
    const ap = t.u('A2').ap; t.act(escort(t));
    expect([ap - t.u('A2').ap, em(t).x?.with]).toEqual([1, t.id('A2')]);
    t.end(); const was = em(t).sq;
    fresh(t, 'A1').start('A1').move(23, 18).end();
    expect(em(t).sq).toBe(was);
    fresh(t, 'A2').start('A2').move(14, 18);
    expect(em(t).sq).not.toBe(was);
    expect(t.gap('A2', em(t).name)).toBeLessThanOrEqual(2);
  });
  it('scn.greenmark-5.emissary-freed-state (12369): a Hero who cannot move moves nobody, and a Guarded Emissary has no ally to take them over', () => {
    const t = begin(freeIt(open({ mode: 'pvpve' }))); t.end();
    const was = em(t).sq;
    t.set((s) => { s.units[t.id('A1')].cond = [{ c: 'immobilized' } as never]; });
    fresh(t, 'A1').start('A1');
    expect(t.no('move', [21, 18])).not.toBeNull();
    expect(em(t).sq).toBe(was);
    t.end(); at(t, reeve(t).id, 18, 15);
    fresh(t, 'A2'); beside(t, 'A2', -1); t.start('A2');
    expect(t.no(escort(t))).not.toBeNull();
  });
  it('scn.greenmark-6 (12410): who passes the Check has paid no additional movement and walks on, who fails has', () => {
    for (const [d20, more] of [[20, 3], [1, 0]] as const) {
      const t = grove(); t.set((s) => { const u = s.units[t.id('A1')]; u.spd = 12; u.luck = 0; }); stand(t, 'A1', 9, 17);
      // Speed 6" pays for three squares of the Grove at 2" each. After a pass they have cost 1" each, and 3" are left.
      expect(t.no('move', [13, 17])).not.toBeNull();
      const ap = t.u('A1').ap;
      t.dice([20, d20]); t.stop = true; t.move(12, 17);
      expect(xy(t, t.id('A1'))).toEqual([12, 17]);
      if (more) {
        expect([t.ask?.domain, (t.ask!.ctx as { max: number }).max]).toEqual(['path', 2 * more]);
        t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [13, 14, 15].map((x) => [17 * 36 + x, 'w'] as [number, 'w']) } });
        expect(xy(t, t.id('A1'))).toEqual([15, 17]);
      }
      // One Move in all, and nothing is offered twice.
      expect([t.ask?.point, ap - t.u('A1').ap, t.left]).toEqual(['act', 1, 0]);
    }
  });
  it('scn.greenmark-6 (12410): from step 3 the Difficult Terrain and its Check begin at 8"', () => {
    const t = grove(); t.round().round().round();
    expect(step(t)).toBe(3);
    // The Tree begins at x = 16: 8" from it is x = 8.
    stand(t, 'A1', 7, 17); t.dice([20, 1]).move(8, 17);
    expect([t.u('A1').x?.grove, patchCells(t, HARD) > 0]).toEqual([2, true]);
  });
  it('mon.old-growth-treant.root-snare (12431): nobody behind the Mother Tree, not the nearest if already Immobilized, and one alone', () => {
    const t = grove(); t.set((s) => { s.scen.g6fury = 1; s.units[t.id('A1')].cond = [{ c: 'immobilized' } as never]; });
    at(t, t.id('A1'), 24, 17); at(t, t.id('A2'), 26, 17); at(t, t.id('B1'), 27, 18); at(t, t.id('B2'), 15, 18);
    ai(t);
    expect(['A2', 'B1', 'B2'].map((x) => immob(t, x))).toEqual([true, false, false]);
    expect(slams(t)).toBe(1);
    const u = grove(); u.set((s) => { s.scen.g6fury = 1; });
    at(u, treant(u).id, 21, 16); at(u, u.id('A1'), 15, 17); ai(u);
    expect(immob(u, 'A1')).toBe(false);
  });
  it('mon.old-growth-treant.root-snare (12431): with nobody left to snare, both Slams fall', () => {
    const t = grove({ lvl: 4 }); t.set((s) => { s.scen.g6fury = 1; const u = s.units[t.id('A1')]; u.cond = [{ c: 'immobilized' } as never]; u.hp = u.hpMax = 99; });
    at(t, t.id('A1'), 24, 17); ai(t);
    expect(slams(t)).toBe(2);
  });
  it('mon.old-growth-treant.guardians-fury (12432): a quiet round ends the Fury once the ritual is complete too, and an attack keeps it', () => {
    const t = grove({ mode: 'pve', variants: [] });
    for (let r = 0; r < 3; r++) { tend(t, 'A1'); t.round(); }
    for (let r = 0; r < 3; r++) t.round();
    expect([step(t), t.s.scen.g6done, t.end_]).toEqual([6, 1, null]);
    stand(t, 'A2', 23, 16).act('attack:0', treant(t).name); t.end();
    expect(t.s.scen.g6fury).toBe(1);
    t.round(); expect(t.s.scen.g6fury).toBe(1);
    t.round(); expect([t.s.scen.g6fury, step(t)]).toEqual([0, 6]);
  });
  it('mon.old-growth-treant.guardians-fury (12432): a Totem that lies away from the Treant keeps the Fury, however quiet', () => {
    const t = grove(); t.set((s) => { s.scen.g6fury = 1; s.objs.find((x) => x.key === 'totem')!.sq = 5 * 36 + 30; });
    t.round().round();
    expect([t.s.scen.g6fury, step(t)]).toEqual([1, 0]);
  });
  it('scn.greenmark-6.ritual-progress (12449): carried and put down again beside the Treant in one round is no quiet round, and the next one is', () => {
    const t = grove(); t.round();
    expect(step(t)).toBe(1);
    stand(t, 'A1', 21, 15).dice([20, 20]).act(t.way('totem', 'pry')); t.end().free();
    t.fell('A1', 'B1');
    expect([t.obj('totem').held, t.gap('treant', 'totem') <= 1.5]).toEqual([-1, true]);
    t.round(); expect(step(t)).toBe(1);
    t.round(); expect(step(t)).toBe(2);
  });
  it('scn.greenmark-6.ritual-progress (12451): the growth heals Heroes of both parties once, no Monster, and the new ring is Cover', () => {
    const t = grove(); t.round().round();
    at(t, t.id('A1'), 24, 17); at(t, t.id('B1'), 8, 17);
    t.set((s) => { for (const h of ['A1', 'B1']) s.units[t.id(h)].hp = 1; s.units[treant(t).id].hp -= 9; });
    const hp = treant(t).hp;
    t.dice([6, 2], [6, 4]).round();
    expect([t.u('A1').hp, t.u('B1').hp].sort()).toEqual([3, 5]); expect([treant(t).hp, t.left]).toEqual([hp, 0]);
    const ring = t.s.patches.find((p) => p.name === 'Sacred Grove')!;
    expect([ring.type, ring.cells.includes(17 * 36 + 8), ring.cells.includes(17 * 36 + 7)]).toEqual([1, true, false]);
    // The next round grows nothing and heals nobody.
    const was = t.u('A1').hp; t.free().round(); expect(t.u('A1').hp).toBe(was);
  });
});
