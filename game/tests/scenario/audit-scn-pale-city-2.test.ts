// The audit of The Haunted Mausoleum (13534) and The Clockwork Menagerie (13603). Expected values are worked out from the lines named.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, ready as open_, scene, type Scene } from './kit.ts';
import { picker } from '../../src/ai/random.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { step } from '../../src/engine/index.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { newGame } from '../../tools/load.ts';
import { abilityMod, addCond, isEnemy } from '../../src/engine/unit.ts';
import { adj, engaged } from '../../src/engine/space.ts';

const M = 'scn.pale-city-3', C = 'scn.pale-city-4', MAG = 'Pale Court Magistrate', G = 'mon.clockwork-guardian';
beforeAll(async () => { await load('scn-pale-city-2'); });
type R = { d: number; r: number; why: string };
const rolls = (t: Scene): R[] => t.evs('roll') as unknown as R[];
const dmg = (t: Scene) => t.evs('damage') as unknown as { u: number; raw: number; n: number; type: string }[];
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const cells = (t: Scene, id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
const box = (t: Scene, full: boolean): string => t.s.objs.find((o) => o.kind === 'sarcophagus' && !o.x?.open && (o.secret === 'Heirloom') === full)!.key;
const fresh = (t: Scene, who: string): Scene => { if (t.s.ask?.point === 'act') t.end(); t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }); return t; };
const away = (t: Scene, ...keys: string[]): Scene => t.set((s) => { for (const u of s.units) if (keys.includes(u.key) || keys.includes(String(u.x?.key))) u.at = 'gone'; });
function open(t: Scene, k: string, who = 'A1', die = 19): Scene { t.put(who, k); fresh(t, who).start(who); t.dice([20, die]); t.act(t.way(k, 'open')); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; }
const spirits = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.restless-spirit' && u.at === 'in');

describe('scn.pale-city-3', () => {
  it('scn.pale-city-3 (13597, 13599): the adventure goes on until every surviving Hero of a party is out, by any edge', () => {
    const t = scene(M, { mode: 'pvpve', size: 2 }).clear();
    t.leave('A1'); expect(t.end_).toBeNull();
    t.fell('A2', 'B1');
    t.judge();
    // R-59: A2 is Knocked Out, but lives, and has not escaped.
    expect(t.end_).toBeNull();
    t.set((s) => { s.units[t.id('A2')].at = 'dead'; }).judge();
    expect(t.end_).not.toBeNull();
  });
  it('scn.pale-city-3 (13599): the Coins of a Secondary Objective are not among "Heirlooms, Chests, and Monster CV"', () => {
    const t = scene(M, { mode: 'pvpve', size: 1 }).clear();
    t.set((s) => { s.parties[0]!.coins.push({ n: 50, why: 'x', kind: 'secondary' } as never); s.parties[1]!.coins.push({ n: 3, why: 'y', kind: 'cv' } as never); });
    // Both have left: where nobody has, every Coin counts (12015, R-332).
    t.set((s) => { for (const x of ['A1', 'B1']) s.units[t.id(x)].at = 'escaped'; }).judge();
    expect(t.end_?.winner).toBe(1);
  });
  it('scn.pale-city-3.opening-sarcophagi (13591): not from 2" away, not twice, and a failed attempt may be repeated', () => {
    const t = scene(M).clear(), k = box(t, false);
    open(t, k, 'A1', 1);
    expect(t.obj(k).x?.open).toBeFalsy();
    open(t, k);
    expect(t.obj(k).x?.open).toBe(1);
    fresh(t, 'A1').start('A1');
    expect(t.no(t.way(k, 'open'))).toBeTruthy();
  });
  it('scn.pale-city-3.restless-spirits (13581): with only a diagonal space free they still appear at once, Engaged with the opener', () => {
    const t = scene(M).clear(), hall = cells(t, 'hall'), objs = new Set(t.s.objs.map((o) => o.sq)), w = t.s.map.w;
    const type = t.s.map.type;
    const free = (q: number): boolean => hall.includes(q) && !objs.has(q) && type[q] === 0;
    const q = hall.find((x) => [0, 1, -1, w, -w, w + 1].every((d) => free(x + d)))!;
    t.put('A1', q);
    // Walls on the four orthogonal squares.
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() } as never; for (const d of [1, -1, w, -w]) (s.map.type as unknown as number[])[q + d] = 2; });
    const k = box(t, false);
    t.set((s) => { const o = s.objs.find((x) => x.key === k)!; o.sq = q; });
    fresh(t, 'A1').start('A1'); t.dice([20, 19]); t.act(t.way(k, 'open')); t.free();
    const l = spirits(t);
    expect(l).toHaveLength(1);
    expect(adj(t.s, l[0], t.u('A1'))).toBe(true);
    expect(engaged(t.s, t.u('A1'))).toBe(true);
  });
  it('mon.restless-spirit (13581): hostile to the Magistrate as well, and Immune to ice and poison', () => {
    const t = open(scene(M).clear(), box(scene(M).clear(), false));
    const sp = spirits(t)[0];
    expect(isEnemy(t.s, sp, t.u(MAG))).toBe(true);
    expect(isEnemy(t.s, t.u(MAG), sp)).toBe(true);
    const hp = sp.hp;
    for (const type of ['ice', 'poison'] as const) t.ops('A1', [{ op: 'damage', to: '$x', roll: '6', type }], { x: sp.id });
    expect(t.u(sp.id).hp).toBe(hp);
  });
  it('scn.pale-city-3.claiming-heirlooms (13593): the opener may take it in the same activation, for 1 more AP', () => {
    const t = scene(M).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    t.put('A1', k); fresh(t, 'A1').start('A1'); const ap = t.u('A1').ap;
    t.dice([20, 19]); t.act(t.way(k, 'open')); t.free(); t.act(t.way(h, 'take'));
    expect(ap - t.u('A1').ap).toBe(3);
    expect(t.obj(h).held).toBe(t.id('A1'));
  });
  it("scn.pale-city-3.desecrations-chill (13595): carrying one back in costs nobody anything, two carried out at once count twice, and a Knocked Out Hero inside suffers too", () => {
    const t = scene(M, { mode: 'pvpve', size: 2 }).clear();
    const ks = [0, 1].map(() => { const k = box(t, true); open(t, k); away(t, 'mon.restless-spirit', 'mon.pale-court-magistrate'); return k; });
    const hs = ks.map((k) => `h${k.slice(2)}`), hall = cells(t, 'hall'), was = abilityMod(t.s, t.u('A1'), 'SPI');
    for (const h of hs) { t.put('A2', h); fresh(t, 'A2').start('A2'); t.act(t.way(h, 'take')); if (t.s.ask?.point === 'act') t.end(); }
    t.put('A1', hall[14]).put('B1', hall[14]).put('B2', 2); t.fell('B1', 'A1');
    const go = (q: number): void => { t.put('A2', q); t.run((g) => g.fire('teleported', { u: t.id('A2') })); };
    go(hall[14]); expect(abilityMod(t.s, t.u('A1'), 'SPI')).toBe(was);
    go(2); expect(abilityMod(t.s, t.u('A1'), 'SPI')).toBe(was - 2);
    expect(t.u('B1').x?.chill).toBe(2);
    go(hall[14]); expect(abilityMod(t.s, t.u('A1'), 'SPI')).toBe(was - 2);
    t.round().round(); expect(abilityMod(t.s, t.u('A1'), 'SPI')).toBe(was - 2);
  });

  /** The Magistrate at one end of a clear stretch of the Grand Hall. */
  function hall(size = 2): { t: Scene; m: number } {
    for (let seed = 1; seed < 40; seed++) {
      const t = scene(M, { size, seed }).clear(); open(t, box(t, false)); away(t, 'mon.restless-spirit');
      const h = cells(t, 'hall'), objs = new Set(t.s.objs.map((o) => o.sq));
      const m = h.find((q) => Array.from({ length: 8 }, (_, i) => q + i).every((x) => h.includes(x) && !objs.has(x) && t.s.map.type[x] === 0));
      if (m === undefined) continue;
      t.round().round().round();
      return { t, m };
    }
    throw new Error('no clear stretch');
  }
  it('mon.pale-court-magistrate.spectral-chains (13568): the nearest *visible* enemy: a Hidden one who is closer does not prevent them', () => {
    const { t, m } = hall();
    t.put(MAG, m).put('A1', m + 2).put('A2', m + 6);
    t.run((g) => { addCond(g, g.s.units[t.id('A1')], 'hidden', {}); });
    expect(conds(t, 'A1')).toContain('hidden');
    t.start(MAG);
    expect(conds(t, 'A2')).toContain('immobilized');
    expect(conds(t, 'A1')).not.toContain('immobilized');
  });
  it('mon.pale-court-magistrate.spectral-chains (13568): the nearest *visible* enemy: one behind a wall who is closer does not prevent them', () => {
    const { t, m } = hall(), w = t.s.map.w;
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() } as never; const y = s.map.type as unknown as number[]; for (const d of [-2, -1, 0, 1, 2]) { y[m - w + d] = 3; y[m - 3 * w + d] = 3; } y[m - 2 * w] = 0; y[m - 2 * w - 1] = 3; y[m - 2 * w + 1] = 3; });
    t.put(MAG, m).put('A1', m - 2 * w).put('A2', m + 6);
    expect(t.u('A1').sq).toBe(m - 2 * w);
    t.start(MAG);
    expect(conds(t, 'A2')).toContain('immobilized');
    expect(conds(t, 'A1')).not.toContain('immobilized');
  });
  it('mon.pale-court-magistrate.spectral-chains (13568): the activation ends without an attack, and the ice comes with every activation until they pay', () => {
    const { t, m } = hall();
    t.set((s) => { s.units[t.id('A2')].at = 'gone'; }).put(MAG, m).put('A1', m + 7);
    t.start(MAG);
    expect(conds(t, 'A1')).toContain('immobilized');
    expect(t.evs('attack')).toHaveLength(0);
    // Each of two activations costs 1d4, and they hold until somebody pays for it.
    for (const n of [2, 4]) { const hp = t.u('A1').hp; t.round(); t.dice([4, n]); fresh(t, 'A1').start('A1'); t.free(); expect(hp - t.u('A1').hp).toBe(n); t.end(); }
    expect(conds(t, 'A1')).toContain('immobilized');
  });
  it('mon.pale-court-magistrate.chill-of-the-grave (13571): 1d8 + APL/2 ice at APL 4, with no Check when nothing gets through', () => {
    const x = scene(M, { size: 1, lvl: 4, rec: { A1: { items: [] } } }).clear(); open(x, box(x, false)); away(x, 'mon.restless-spirit');
    x.put(MAG, cells(x, 'hall')[14]).put('A1', cells(x, 'hall')[16]);
    const shot = (): void => { x.ops(MAG, [{ op: 'attack', who: 'self', at: '$x', nat: 'mon.pale-court-magistrate.chill-of-the-grave' }], { x: x.id('A1') }); };
    x.dice([8, 3], [20, 20]); shot(); x.free();
    expect(dmg(x).at(-1)).toMatchObject({ raw: 5, type: 'ice' });
    expect(conds(x, 'A1')).not.toContain('frightened');
  });
  it('mon.pale-court-magistrate.target-priority (13566): a carrier farther away comes before a nearer Hero, but a Companion or Hireling is no Hero', () => {
    const { t, m } = hall();
    t.put(MAG, m).put('A1', m + 2).put('A2', m + 6);
    t.start(MAG);
    expect(t.u(MAG).mon!.primary).toBe(t.id('A1'));
    if (t.s.ask?.point === 'act') t.end();
    t.round().put(MAG, m).put('A1', m + 2).put('A2', m + 6);
    // A2 tries to open a Sarcophagus, in vain.
    t.run((g) => { ((g.s.scen as Record<string, unknown>).$did ??= {}) && Object.assign((g.s.scen as Record<string, unknown>).$did as object, { sarcophagus: [[t.id('A2'), g.s.round]] }); });
    t.start(MAG);
    expect(t.u(MAG).mon!.primary).toBe(t.id('A2'));
  });
  it('mon.pale-court-magistrate.teleport (13577): from 7" they end 3" away, 4" nearer, and never farther', () => {
    const { t, m } = hall();
    t.set((s) => { s.units[t.id('A2')].at = 'gone'; }).put(MAG, m).put('A1', m + 7);
    t.start(MAG);
    const e = t.evs('teleport')[0] as unknown as { from: number; sq: number };
    expect(t.gap(e.sq, m + 7)).toBe(3);
  });
  it('mon.pale-court-magistrate (13562): Fly 7", and defeated by a party they pay 3 x (2 + 4 x APL), once', () => {
    const t = scene(M, { mode: 'pvpve', size: 1 }).clear(); open(t, box(t, false));
    expect(t.u(MAG).spd).toBe(14); // half inches
    const was = t.coins(0); t.fell(MAG, 'A1');
    expect(t.coins(0) - was).toBe(18);
    open(t, box(t, false));
    expect(t.s.units.filter((u) => u.name.startsWith(MAG))).toHaveLength(1);
  });
  it('mon.pale-court-magistrate.incorporeal (13575), mon.pale-court-magistrate.undead (13576): magical damage is not halved, and poison does nothing', () => {
    const { t } = hall();
    t.set((s) => { s.units[t.id(MAG)].av = 0; });
    const hp = t.u(MAG).hp;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '4', type: 'fire' }], { x: t.id(MAG) });
    expect(hp - t.u(MAG).hp).toBe(4);
    t.run((g) => { addCond(g, g.s.units[t.id(MAG)], 'poisoned', {}); });
    expect(conds(t, MAG)).not.toContain('poisoned');
  });
});

describe('scn.pale-city-4', () => {
  const bare = { A1: { items: [] }, A2: { items: [] } };
  const hit = (t: Scene, n: number, nat: string, who = 'A1'): Scene => t.ops(`gd${n}`, [{ op: 'attack', who: 'self', at: '$x', nat: `${G}.${nat}` }], { x: t.id(who) });
  const alone = (t: Scene, n: number): Scene => away(t, ...[1, 2, 3].filter((x) => x !== n).map((x) => `gd${x}`));
  it(`${G}.whirring-blades (13635): only those Engaged: not a Hero 2" above them on a platform`, () => {
    const t = alone(scene(C, { size: 2, rec: bare }), 2);
    const pf = t.s.map.features.filter((f) => f.sem?.includes('platform')).flatMap((f) => f.cells);
    const ok = (q: number): boolean => t.s.map.type[q] === 0 && t.s.map.elev[q] === 0 && cells(t, 'shop').includes(q) && !t.s.objs.some((o) => (o.cells ?? [o.sq]).includes(q));
    const up = pf.find((q) => t.s.map.elev[q] === 2 && [1, -1].some((d) => ok(q + d) && ok(q + 2 * d)))!;
    const d = [1, -1].find((x) => ok(up + x) && ok(up + 2 * x))!;
    t.put('gd2', up + d).put('A1', up + 2 * d).put('A2', up);
    expect([t.u('gd2').sq, t.u('A1').sq, t.u('A2').sq, t.u('A2').z - t.u('gd2').z]).toEqual([up + d, up + 2 * d, up, 2]);
    const hp = t.u('A2').hp;
    hit(t, 2, 'whirring-blades');
    expect(t.u('A2').hp).toBe(hp);
    expect(dmg(t).map((e) => e.u)).toEqual([t.id('A1')]);
  });
  it(`${G}.metal-claw (13634), ${G}.heavy-piston (13636): 1d8 + APL/2, so + 2 at APL 4, slashing and blunt`, () => {
    for (const [n, nat, type] of [[1, 'metal-claw', 'slashing'], [3, 'heavy-piston', 'blunt']] as const) {
      const t = alone(scene(C, { size: 1, lvl: 4, rec: bare }), n);
      t.put(`gd${n}`, 'centre').put('A1', t.u(`gd${n}`).sq + 1);
      t.dice([8, 3], [20, 20]); hit(t, n, nat); t.free();
      expect(dmg(t).map((e) => [e.raw, e.type])).toEqual([[5, type]]);
    }
  });
  it(`${G}.assigned-weapon (13639): the Guardian keeps only its own attack after a repair as well`, () => {
    const t = bench(); fix(t);
    expect(t.u('gd1').nat).toEqual([`${G}.metal-claw`]);
  });
  it(`${G}.construct (13640), ${G}.vulnerable (13641): 4 fire is only 4, and Poisoned has no hold`, () => {
    const t = scene(C, { size: 1 }).set((s) => { for (const u of s.units) if (u.key === G) u.av = 0; });
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '4', type: 'fire' }], { x: t.id('gd1') });
    expect(dmg(t).at(-1)!.n).toBe(4);
    t.run((g) => { addCond(g, g.s.units[t.id('gd1')], 'poisoned', {}); });
    expect(conds(t, 'gd1')).toHaveLength(0);
  });
  it(`${G} (13627): allied to one another outside an erratic attack, and no CV when defeated`, () => {
    const t = scene(C, { mode: 'pvpve', size: 1 });
    expect(isEnemy(t.s, t.u('gd1'), t.u('gd2'))).toBe(false);
    const was = t.coins(0); t.fell('gd1', 'A1');
    expect(t.coins(0)).toBe(was);
  });
  it(`${G}.core-drop (13643): a Hero may carry it away, and each Guardian drops the Core of its own number`, () => {
    const t = scene(C, { size: 1, lvl: 3 });
    for (const n of [3, 2]) { const q = t.u(`gd${n}`).sq; t.fell(`gd${n}`, 'A1'); expect(t.obj(`core${n}`).sq).toBe(q); }
    // 3 x (2 + 4 x 3).
    expect(t.obj('core2').cv).toBe(42);
    expect(t.s.objs.some((o) => o.key === 'core1')).toBe(false);
  });
  it('scn.pale-city-4.sparking-conduits (13653): a Hero 2" above the Conduit is not adjacent, one on the ground beside it is', () => {
    const t = scene(C, { size: 2 }).clear(true);
    const s0 = t.s.map, pf = s0.features.filter((f) => f.sem?.includes('platform')).flatMap((f) => f.cells);
    const up = pf.find((q) => s0.elev[q] === 2 && [1, -1].some((d) => s0.type[q + d] === 0 && s0.elev[q + d] === 0 && s0.type[q + 2 * d] === 0 && s0.elev[q + 2 * d] === 0))!;
    const d = [1, -1].find((x) => s0.type[up + x] === 0 && s0.elev[up + x] === 0 && s0.elev[up + 2 * x] === 0)!;
    t.set((s) => { s.map = { ...s.map, marks: { ...s.map.marks, sc1: [up + d] } }; });
    t.put('A1', up).put('A2', up + 2 * d);
    t.dice([2, 1, 'first'], [4, 1, 'Sparking'], [4, 3]).round();
    expect(dmg(t).map((e) => e.u)).toEqual([t.id('A2')]);
  });
  it('scn.pale-city-4 (13659): the Coins of a Secondary Objective are not among "Cores, Chests, and Monster CV"', () => {
    const t = scene(C, { mode: 'pvpve', size: 1 }).clear(true);
    t.set((s) => { s.parties[0]!.coins.push({ n: 50, why: 'x', kind: 'secondary' } as never); s.parties[1]!.coins.push({ n: 3, why: 'y', kind: 'loot' } as never); });
    // Both have left: where nobody has, every Coin counts (12015, R-332).
    t.set((s) => { for (const x of ['A1', 'B1']) s.units[t.id(x)].at = 'escaped'; }).judge();
    expect(t.end_?.winner).toBe(1);
  });
  it('scn.pale-city-4 (13619): solo, two Cores out are not enough while a Guardian stands', () => {
    const t = scene(C, { size: 1 }).clear();
    for (const n of [1, 2]) { t.fell(`gd${n}`, 'A1'); t.put('A1', `core${n}`); fresh(t, 'A1').start('A1'); t.act(t.way(`core${n}`, 'take')); if (t.s.ask?.point === 'act') t.end(); }
    t.leave('A1');
    expect(t.end_?.grade).not.toBe('major');
  });

  function bench(mode: 'pve' | 'pvpve' = 'pve'): Scene {
    const t = scene(C, { mode, size: 1 });
    t.clear().put('gd1', 'wb1').fell('gd1', 'A1').put('A1', 'wb1').set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.lockpicks', q: 1 }); });
    return away(t, 'gd2', 'gd3');
  }
  const fix = (t: Scene): Scene => { fresh(t, 'A1').start('A1'); t.dice([20, 19], [6, 4, 'Repair']); t.act(t.way('wb1', 'repair')); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; };
  it('scn.pale-city-4.repair-bench (13655): a Core that has been picked up cannot serve, even when it lies beside the Workbench again', () => {
    const t = bench();
    fresh(t, 'A1').start('A1'); expect(t.no(t.way('wb1', 'repair'))).toBeNull();
    t.act(t.way('core1', 'take')); t.end();
    t.ops('A1', [{ op: 'object', how: 'drop', of: 'carried', to: 'self' }]);
    expect(t.obj('core1').held).toBe(-1);
    t.put('A1', 'wb1'); fresh(t, 'A1').start('A1');
    expect(t.no(t.way('wb1', 'repair'))).toBeTruthy();
  });
  it('scn.pale-city-4.repair-bench (13655): on 1 or 2 the controlled Guardian moves and attacks by itself, and the activation ends', () => {
    let seen = 0;
    for (let seed = 1; seed < 30 && !seen; seed++) {
      const t = scene(C, { size: 1, seed });
      t.clear().put('gd1', 'wb1').fell('gd1', 'A1').put('A1', 'wb1').set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.lockpicks', q: 1 }); });
      away(t, 'gd2', 'gd3'); fix(t); t.round();
      t.run((g) => { addCond(g, g.s.units[t.id('gd1')], 'immobilized', {}); });
      t.start('gd1');
      if (rolls(t).find((e) => e.why === 'Erratic Programming')!.r > 2) continue;
      seen = 1;
      // The nearest legal combatant is the Hero who repaired it.
      expect((t.evs('attack') as unknown as { tg: number[] }[]).map((e) => e.tg)).toEqual([[t.id('A1')]]);
      expect(t.s.ask?.point === 'act' && t.s.ask.u === t.id('gd1')).toBe(false);
    }
    expect(seen).toBe(1);
  });
  it('scn.pale-city-4.repair-bench (13655), scn.pale-city-4 (13659): defeated again under control, it counts as defeated and drops nothing', () => {
    const t = fix(bench('pvpve')); t.round(); t.fell('gd1', 'B1');
    expect(t.u('gd1').at).toBe('dead');
    expect(t.s.objs.filter((o) => o.kind === 'core' && !o.gone)).toHaveLength(0);
    t.round().round();
    expect(t.u('gd1').at).toBe('dead');
  });
  it('scn.pale-city-4.repair-bench (13655): its new party fights beside it, the rival does not, and it can take no Core or Chest', () => {
    const t = fix(bench('pvpve')); t.round();
    expect(isEnemy(t.s, t.u('gd1'), t.u('A1'))).toBe(false);
    expect(isEnemy(t.s, t.u('gd1'), t.u('B1'))).toBe(true);
    t.put('gd1', 'c1').dice([6, 5, 'Erratic']).start('gd1');
    expect(t.no(t.way('c1', 'open'))).toBeTruthy();
  });
  it(`${G}.erratic-programming (13642): 1d6, 1d3, and then exactly one assigned attack against the Hero beside them`, () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = alone(scene(C, { seed, size: 2, rec: bare }), 1);
      t.put('gd1', 'centre'); const q = t.u('gd1').sq; t.put('A1', q + 1);
      t.set((s) => { s.units[t.id('A2')].at = 'gone'; });
      t.run((g) => { addCond(g, g.s.units[t.id('gd1')], 'immobilized', {}); });
      t.start('gd1');
      if (rolls(t).find((e) => e.why === 'Erratic Programming')!.r > 2) continue;
      expect(rolls(t).some((e) => e.d === 3)).toBe(true);
      expect(dmg(t).filter((e) => e.u === t.id('A1')).length).toBeLessThanOrEqual(1);
      expect(t.evs('attack')).toHaveLength(1);
      return;
    }
    throw new Error('no erratic roll');
  });
});

// The closer's own checks of what was corrected.
describe('the closer: scn.pale-city-3', () => {
  const coin = (t: Scene, side: 0 | 1, n: number, kind: string): Scene => t.set((s) => { s.parties[side]!.coins.push({ n, why: kind, kind } as never); });
  it('scn.pale-city-3 (13599, 13601): Heirlooms, Chests, and Monster CV all count, and at an equal count the total Coin Value decides (R-332)', () => {
    // One Heirloom at APL 1 is worth 18.
    for (const [more, winner] of [[17, 0], [18, 1], [19, 1]] as const) for (const kind of ['cv', 'loot']) {
      const t = scene(M, { mode: 'pvpve', size: 2 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
      open(t, k); away(t, 'mon.restless-spirit', 'mon.pale-court-magistrate');
      t.put('A1', h); fresh(t, 'A1').start('A1').act(t.way(h, 'take')); t.end();
      coin(t, 1, more, kind); coin(t, 1, 40, 'secondary');
      const shown = t.j.def.judge.progress!(t.j).filter((x) => x.label === 'Coin Value').map((x) => x.n);
      expect(shown).toEqual([0, more]);
      // One of B leaves too: a party of which nobody does loses to one that escaped (13599, R-332).
      t.set((s) => { s.units[t.id('B1')].at = 'escaped'; });
      t.leave('A1').leave('A2');
      expect(t.end_?.winner, `${kind} ${more}`).toBe(winner);
    }
  });
  it('scn.pale-city-3.opening-sarcophagi (13591): a failed Check brings neither Spirit nor Magistrate, a diagonal Hero may open, and one Sarcophagus opens once for everybody', () => {
    const t = scene(M, { mode: 'pvpve', size: 1 }).clear(), k = box(t, false), w = t.s.map.w;
    open(t, k, 'A1', 1);
    expect(t.s.units.some((u) => u.at === 'in' && ['mon.restless-spirit', 'mon.pale-court-magistrate'].includes(u.key))).toBe(false);
    const q = t.obj(k).sq;
    t.put('A1', 0).put('B1', q + w + 1);
    expect(t.u('B1').sq).toBe(q + w + 1);
    fresh(t, 'B1').start('B1'); t.dice([20, 19]).act(t.way(k, 'open')).free();
    expect(t.obj(k).x?.open).toBe(1);
    expect(spirits(t)).toHaveLength(1);
    expect(t.s.objs.some((o) => o.kind === 'heirloom')).toBe(false);
    t.end(); t.put('A1', k); fresh(t, 'A1').start('A1');
    expect(t.no(t.way(k, 'open'))).toBeTruthy();
  });
  it('scn.pale-city-3.restless-spirits (13581), mon.restless-spirit (13581): the second Spirit stands beside the second opener, not beside the first', () => {
    const t = scene(M).clear(), a = box(t, false); open(t, a);
    const first = spirits(t)[0].id, b = box(t, true); open(t, b, 'A2');
    const l = spirits(t);
    expect(l).toHaveLength(2);
    const two = l.find((u) => u.id !== first)!;
    expect(adj(t.s, two, t.u('A2'))).toBe(true);
    expect(adj(t.s, two, t.u('A1'))).toBe(false);
    // 10 + 2 x APL, AV 0, LVL 3, and (2 + 4 x APL) / 2 at APL 1.
    expect([two.hp, two.av, two.lvl, two.mon!.cv]).toEqual([12, 0, 3, 3]);
    expect(isEnemy(t.s, two, t.u('A1')) && isEnemy(t.s, two, t.u(MAG))).toBe(true);
  });
  it('scn.pale-city-3.restless-spirits (11037, 13581): with all eight spaces taken they take the nearest legal one, 2" away', () => {
    const t = scene(M).clear(), hall = cells(t, 'hall'), objs = new Set(t.s.objs.map((o) => o.sq)), w = t.s.map.w;
    const ring = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1], q = hall.find((x) => [0, ...ring].every((d) => hall.includes(x + d) && !objs.has(x + d) && t.s.map.type[x + d] === 0))!;
    t.put('A1', q).set((s) => { s.map = { ...s.map, type: s.map.type.slice() } as never; for (const d of ring) (s.map.type as unknown as number[])[q + d] = 2; });
    const k = box(t, false);
    t.set((s) => { s.objs.find((x) => x.key === k)!.sq = q; });
    fresh(t, 'A1').start('A1'); t.dice([20, 19]); t.act(t.way(k, 'open')); t.free();
    expect(spirits(t)).toHaveLength(1);
    expect(t.gap(spirits(t)[0].sq, q)).toBe(2);
  });
});

const lock = (t: Scene, who: string): Scene => t.set((s) => { s.units[t.id(who)].items.push({ e: 'gear.lockpicks', q: 1 }); });
function ready(o: Parameters<typeof scene>[1] = {}): Scene {
  const t = scene(C, { size: 1, ...o });
  return lock(away(t.clear().put('gd1', 'wb1').fell('gd1', 'A1').put('A1', 'wb1'), 'gd2', 'gd3'), 'A1');
}
const fix = (t: Scene, hp = 4, die = 19): Scene => { fresh(t, 'A1').start('A1'); t.dice([20, die], ...(die > 10 ? [[6, hp, 'Repair'] as [number, number, string]] : [])); t.act(t.way('wb1', 'repair')); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; };

describe('the closer: scn.pale-city-4', () => {
  it('scn.pale-city-4.repair-bench (13655, 1572): 1d6 HP, but never more than their Max HP of 5 at Party Size 1 and APL 1', () => {
    const t = fix(ready(), 6);
    expect([t.u('gd1').at, t.u('gd1').hp, t.u('gd1').hpMax]).toEqual(['in', 5, 5]);
  });
  it('scn.pale-city-4.repair-bench (13655, 469): placed adjacent to the Hero, not on a ledge 2" above', () => {
    const t = ready(), w = t.s.map.w, q = t.u('A1').sq, ring = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
    const taken = new Set(t.s.objs.flatMap((o) => (o.gone ? [] : o.cells ?? [o.sq])));
    const bench1 = cells(t, 'wb1'), low = ring.filter((d) => t.s.map.type[q + d] === 0 && !taken.has(q + d)).at(-1)!, z = t.s.map.elev[q];
    t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() } as never; for (const d of ring) if (!bench1.includes(q + d)) (s.map.elev as unknown as number[])[q + d] = d === low ? z : z + 2; });
    fix(t);
    expect(t.u('gd1').sq).toBe(q + low);
    expect(adj(t.s, t.u('gd1'), t.u('A1'))).toBe(true);
  });
  it('scn.pale-city-4.repair-bench (13655): one attempt in the whole adventure, for both parties together', () => {
    const t = lock(ready({ mode: 'pvpve' }), 'B1'); fix(t, 0, 1);
    expect(t.obj('core1').gone).toBeFalsy();
    t.put('A1', 0).put('B1', 'wb1'); fresh(t, 'B1').start('B1');
    expect(t.no(t.way('wb1', 'repair'))).toBeTruthy();
  });
  it('scn.pale-city-4.repair-bench (13655): a Core that fell from a Knocked Out carrier beside the Workbench cannot serve', () => {
    const t = lock(ready({ size: 2 }), 'A2');
    fresh(t, 'A1').start('A1').act(t.way('core1', 'take')); t.end();
    t.fell('A1');
    expect(t.obj('core1').held).toBe(-1);
    expect(t.gap('core1', 'wb1')).toBeLessThanOrEqual(3);
    t.put('A2', 'wb1'); fresh(t, 'A2').start('A2');
    expect(t.no(t.way('wb1', 'repair'))).toBeTruthy();
  });
  it('scn.pale-city-4.repair-bench (13655): in the second round too it has 2 AP and may take no Core, and in the third it is hostile to all and plays by itself', () => {
    const t = fix(ready({ size: 2 })); t.round().round();
    t.put('gd2', 'c2').fell('gd2', 'A1');
    const at2 = t.s.objs.find((o) => o.key === 'core2');
    expect(t.u('gd1').ap).toBe(2);
    t.dice([6, 3, 'Erratic']).start('gd1');
    expect(t.s.ask).toMatchObject({ point: 'act', u: t.id('gd1') });
    expect(at2).toBeDefined();
    { t.end(); t.put('gd1', 'core2'); t.set((s) => { const u = s.units[t.id('gd1')]; u.ap = 2; u.acted = false; }); t.dice([6, 3, 'Erratic']).start('gd1'); expect(t.no(t.way('core2', 'take'))).toBeTruthy(); }
    t.free().end().round();
    expect(isEnemy(t.s, t.u('gd1'), t.u('A1'))).toBe(true);
    expect(t.u('gd1').nat).toEqual([`${G}.metal-claw`]);
    t.dice([6, 3, 'Erratic']).free();
    t.start('gd1');
    expect(t.s.ask?.point === 'act' && t.s.ask.u === t.id('gd1')).toBe(false);
    expect(t.evs('ai').length > 0 || rolls(t).filter((e) => e.why === 'Erratic Programming').at(-1)!.r <= 2).toBe(true);
  });
  it('scn.pale-city-4 (13645, 469): a Guardian may not be placed 2" above their Workbench', () => {
    const t = scene(C, { mode: 'pvpve' }), b = cells(t, 'wb1'), w = t.s.map.w;
    const test = (t.j.def.groups as (a: unknown) => { units: { place: { test: (s: unknown, q: number) => boolean } }[] }[])({ s: t.s })[0].units[0].place.test;
    const q = b[0] - w;
    t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() } as never; (s.map.elev as unknown as number[])[q] = t.s.map.elev[b[0]]; });
    expect(test(t.s, q)).toBe(true);
    t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() } as never; (s.map.elev as unknown as number[])[q] = t.s.map.elev[b[0]] + 2; });
    expect(test(t.s, q)).toBe(false);
  });
  it('scn.pale-city-4 (13659): one party that has left does not end the adventure, and a Core that is carried still remains', () => {
    const t = scene(C, { mode: 'pvpve', size: 1 }).clear();
    for (const n of [1, 2, 3]) t.fell(`gd${n}`, 'A1');
    for (const k of ['core1', 'core2']) { t.put('A1', k); fresh(t, 'A1').start('A1').act(t.way(k, 'take')); t.end(); }
    t.put('B1', 'core3'); fresh(t, 'B1').start('B1').act(t.way('core3', 'take')); t.end();
    t.leave('A1');
    expect(t.end_).toBeNull();
    // Two Cores are 36, and one Core with 18 of Monster CV as well: a tie names no winner, so the total Coin Value decides, in which the 40 of a Secondary Objective count (R-332).
    t.set((s) => { s.parties[1]!.coins.push({ n: 18, why: 'x', kind: 'cv' } as never, { n: 40, why: 'y', kind: 'secondary' } as never); });
    t.leave('B1');
    expect(t.end_?.winner).toBe(1);
  });
  it('scn.pale-city-4.sparking-conduits (13653): friend, foe, and the Knocked Out alike, also diagonally and on the marker, 1" above, but not 2" away', () => {
    const t = scene(C, { size: 3 }).clear(true), w = t.s.map.w;
    const ok = (q: number): boolean => cells(t, 'shop').includes(q) && t.s.map.type[q] === 0 && t.s.map.elev[q] === 0 && !t.s.objs.some((o) => (o.cells ?? [o.sq]).includes(q));
    const q = cells(t, 'shop').find((x) => [-2, -1, 0, 1, 2].every((y) => [-2, -1, 0, 1, 2].every((d) => ok(x + y * w + d))))!;
    t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice(), marks: { ...s.map.marks, sc1: [q] } } as never; (s.map.elev as unknown as number[])[q - w - 1] = 1; s.units[t.id('gd1')].at = 'in'; });
    t.put('A1', q + w + 1).put('A2', q + 2).put('A3', q - w - 1).put('gd1', q);
    t.fell('A1');
    const n = dmg(t).length;
    t.fire('roundEnd');
    const who = (): number[] => dmg(t).slice(n).filter((e) => e.type === 'lightning').map((e) => e.u).sort();
    // Whichever Conduit was drawn, try until it is this one.
    for (let i = 0; i < 40 && !who().length; i++) t.fire('roundEnd');
    expect(who()).toEqual([t.id('A1'), t.id('A3'), t.id('gd1')].sort());
  });
});

describe('sweep 3: scn.pale-city-4', () => {
  /** A real setup in which the loser of the Setup Roll-off puts each Guardian as near to the earlier ones as the text allows. */
  const crowd = async (seed: number): Promise<{ chose: number[]; stand: number[]; sides: number[]; loser: number; w: number }> => {
    let s = newGame(await open_(), { seed, scenario: C, mode: 'pvpve', size: 1 }, picker(seed)).state;
    const chose: number[] = [], sides: number[] = [], w = s.map.w;
    for (let i = 0; i < 300 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) {
      let pick = suggested(s.ask) ?? [s.ask.options[0].id];
      if (/^Place Clockwork Guardian/.test(s.ask.title)) {
        const far = (q: number): number => Math.min(...chose.map((c) => distHalf(w, q, 1, c, 1))), l = s.ask.options.filter((o) => o.sq !== undefined);
        for (const o of l) expect(chose, 'nobody is offered a taken place').not.toContain(o.sq);
        const o = chose.length ? [...l].sort((a, b) => far(a.sq!) - far(b.sq!))[0] : l.find((x) => x.id === pick[0])!;
        pick = [o.id]; chose.push(o.sq!); sides.push(s.ask.side);
      }
      s = step(s, { n: s.ask.n, pick }).state;
    }
    return { chose, stand: s.units.filter((u) => u.key === G).map((u) => u.sq), sides, loser: 1 - Number(s.scen.winner), w };
  };
  it('scn.pale-city-4 (13645): "chooses each Guardian\'s exact position": each stands there and nowhere else, however near another Guardian is', async () => {
    let tight = 0;
    for (const seed of [4, 6, 13, 25, 29, 37]) {
      const { chose, stand, sides, loser, w } = await crowd(seed);
      expect(chose).toHaveLength(3);
      expect(stand, `seed ${seed}`).toEqual(chose);
      expect(sides).toEqual([loser, loser, loser]);
      if (chose.some((a, i) => chose.some((b, j) => i < j && distHalf(w, a, 1, b, 1) <= 2))) tight++;
    }
    // Some of these boards let two of them stand side by side.
    expect(tight).toBeGreaterThan(0);
  });
  it('scn.pale-city-4.repair-bench (13655, 955): a Core 3" from the Workbench serves, whatever its height, and one 3.5" away does not', () => {
    for (const [half, ok] of [[6, true], [7, false]] as const) {
      const t = lock(ready(), 'A1'), b = cells(t, 'wb1'), w = t.s.map.w;
      const q = [...t.s.map.type.keys()].find((c) => Math.min(...b.map((x) => distHalf(w, x, 1, c, 1))) === half)!;
      t.set((s) => { s.map = { ...s.map, elev: s.map.elev.slice() } as never; (s.map.elev as unknown as number[])[q] += 4; s.objs.find((o) => o.key === 'core1')!.sq = q; });
      fresh(t, 'A1').start('A1');
      expect(!t.no(t.way('wb1', 'repair')), `${half / 2}"`).toBe(ok);
    }
  });
  it('scn.pale-city-4.repair-bench (13655, 469): with every space beside the Hero taken, the Guardian stands in the nearest legal one, and the Core is expended', () => {
    const t = ready(), w = t.s.map.w, q = t.u('A1').sq, b = cells(t, 'wb1');
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() } as never; for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (!b.includes(q + d)) (s.map.type as unknown as number[])[q + d] = 2; });
    fix(t);
    expect(t.u('gd1').at).toBe('in');
    expect(t.obj('core1').gone).toBe(true);
    expect(t.gap('gd1', 'A1')).toBeLessThanOrEqual(3);
  });
});

describe('sweep 3, second auditor: scn.pale-city-4', () => {
  type Seen = { n: number; side: number; opts: number[]; must: number[]; taken: number[]; bench: boolean };
  /** A real setup with this edge. `must`: the free squares that the text allows, worked out here from the map alone. The last legal square offered is taken. */
  const real = async (seed: number, edge: string, mode: 'pve' | 'pvpve' = 'pvpve', far = true) => {
    let r = newGame(await open_(), { seed, scenario: C, mode, size: 1 }, picker(seed)), s = r.state;
    // Where each of them is set up: a Guardian may have had an activation before the first question of Round 1.
    const at = new Map<number, number>(), look = (): void => { for (const e of r.events as unknown as { t: string; how?: string; u: number; sq: number }[]) if (e.t === 'place' && e.how === 'setup') at.set(e.u, e.sq); };
    look();
    const seen: Seen[] = [], chose: number[] = [];
    let edges: string[] = [], chooser = -1;
    for (let i = 0; i < 300 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) {
      const w = s.map.w, m = /^Place Clockwork Guardian (\d)/.exec(s.ask.title);
      let pick = suggested(s.ask) ?? [s.ask.options[0].id];
      if (s.ask.title === 'Choose your edge.') { edges = s.ask.options.map((o) => o.id); chooser = s.ask.side; pick = [edge]; }
      if (m) {
        const b = s.map.features.find((f) => f.id === `wb${m[1]}`)?.cells ?? [], mid = [17 * w + 17, 17 * w + 18, 18 * w + 17, 18 * w + 18];
        const full = new Set(s.objs.filter((o) => !o.gone).flatMap((o) => o.cells ?? [o.sq]));
        const near = (q: number): boolean => (b.length
          ? b.some((c) => Math.abs((c % w) - (q % w)) <= 1 && Math.abs(Math.floor(c / w) - Math.floor(q / w)) <= 1 && Math.abs(s.map.elev[c] - s.map.elev[q]) <= 1)
          : mid.some((c) => distHalf(w, c, 1, q, 1) <= 6));
        const must = [...s.map.type.keys()].filter((q) => s.map.type[q] !== 2 && !b.includes(q) && !full.has(q) && !chose.includes(q) && near(q));
        const l = s.ask.options.filter((o) => o.sq !== undefined);
        seen.push({ n: Number(m[1]), side: s.ask.side, opts: l.map((o) => o.sq!).sort((x, y) => x - y), must, taken: [...chose], bench: b.length > 0 });
        const o = far ? l.at(-1)! : l[0];
        pick = [o.id]; chose.push(o.sq!);
      }
      r = step(s, { n: s.ask.n, pick }) as typeof r; s = r.state; look();
    }
    return { s, seen, chose, edges, chooser, stand: s.units.filter((u) => u.key === G).map((u) => at.get(u.id)!) };
  };
  it('scn.pale-city-4 (13645, 13649): whichever edge the winner takes, the loser is offered every free place that the text allows and no other, and each Guardian stands on the one chosen', async () => {
    let centre = 0;
    for (const edge of ['N', 'E', 'S', 'W']) for (const seed of [1, 2, 3, 5, 9]) for (const far of [true, false]) {
      const { s, seen, chose, stand } = await real(seed, edge, 'pvpve', far), at = `${edge}, seed ${seed}`;
      expect(seen.map((x) => x.n), at).toEqual([1, 2, 3]);
      for (const x of seen) { expect(x.opts, `${at}, Guardian ${x.n}`).toEqual(x.must); expect(x.side).toBe(1 - Number(s.scen.winner)); if (!x.bench) centre++; }
      expect(stand, at).toEqual(chose);
      expect(s.groups.map((x) => [x.awake, x.units.length])).toEqual([[true, 3]]);
    }
    // Some of these workshops have only 2 Workbenches.
    expect(centre).toBeGreaterThan(0);
  });
  it('scn.pale-city-4 (13649): the winner is offered all four edges, and the parties stand within 6" of opposite ones', async () => {
    for (const edge of ['N', 'E', 'S', 'W']) {
      const { s, edges, chooser } = await real(3, edge), win = Number(s.scen.winner);
      expect([...edges].sort()).toEqual(['E', 'N', 'S', 'W']);
      expect(chooser).toBe(win);
      const deep = (q: number, e: string): number => ({ N: Math.floor(q / 36), S: 35 - Math.floor(q / 36), W: q % 36, E: 35 - (q % 36) })[e]!;
      const other = { N: 'S', S: 'N', E: 'W', W: 'E' }[edge]!;
      for (const u of s.units.filter((x) => x.kind === 'hero')) expect(deep(u.sq, u.side === win ? edge : other), edge).toBeLessThan(6);
    }
  });
  it('scn.pale-city-4 (11080, 13645): solo, the party chooses the edge but no Guardian, and all 3 still stand where the text allows', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { s, seen, chooser, stand } = await real(seed, 'N', 'pve'), w = s.map.w;
      expect(chooser).toBe(0);
      expect(seen).toHaveLength(0);
      expect(new Set(stand).size).toBe(3);
      stand.forEach((q, i) => {
        const b = s.map.features.find((f) => f.id === `wb${i + 1}`)?.cells;
        if (b) { expect(b).not.toContain(q); expect(b.some((c) => distHalf(w, c, 1, q, 1) <= 3 && Math.abs((c % w) - (q % w)) <= 1 && Math.abs(Math.floor(c / w) - Math.floor(q / w)) <= 1)).toBe(true); }
        else expect(Math.min(...[17 * w + 17, 17 * w + 18, 18 * w + 17, 18 * w + 18].map((c) => distHalf(w, c, 1, q, 1)))).toBeLessThanOrEqual(6);
      });
      expect(s.scen.clock).toBe('clock.swarm');
    }
  });
  it('scn.pale-city-4 (13623, 13609, 13615): 2 to 3 platforms and Workbenches, 4 Conduits, and never more than the 3 Guardians', () => {
    for (let seed = 1; seed <= 8; seed++) for (const size of [1, 4]) {
      const t = scene(C, { seed, size, mode: 'pvpve' }), k = (x: RegExp): number => t.s.map.features.filter((f) => x.test(f.id)).length;
      for (const n of [k(/^pf\d$/), k(/^wb\d$/)]) { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(3); }
      expect(Object.keys(t.s.map.marks).filter((x) => /^sc\d$/.test(x))).toHaveLength(4);
      expect(t.s.units.filter((u) => u.kind === 'monster').map((u) => u.key)).toEqual([G, G, G]);
    }
  });
  it('scn.pale-city-4 (13619): 2 of 3 Heroes have to leave with the 2 Cores, and one alone is not enough', () => {
    const t = scene(C, { size: 3 }).clear();
    for (const n of [1, 2, 3]) t.fell(`gd${n}`, 'A1');
    for (const k of ['core1', 'core2']) { t.put('A1', k); fresh(t, 'A1').start('A1').act(t.way(k, 'take')); t.end(); }
    t.leave('A1');
    expect(t.end_?.grade).not.toBe('major');
    expect(t.j.need).toBe(2);
    if (!t.end_) { t.leave('A2'); if (!t.end_) t.leave('A3'); }
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.pale-city-4 (13659): Round 8 is still played, and the adventure is over after it; with every Hero defeated it is over at once, and nobody has won', () => {
    const t = scene(C, { mode: 'pvpve', size: 1 }).clear(true).until(8);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).not.toBeNull();
    const x = scene(C, { mode: 'pvpve', size: 1 }).clear();
    x.fell('A1'); x.judge();
    expect(x.end_).toBeNull();
    x.fell('B1'); x.judge();
    expect(x.s.round).toBe(1);
    expect(x.end_?.winner).toBe(-1);
  });
});
