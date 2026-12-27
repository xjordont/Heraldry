// An independent audit of what the correctors changed last: acts of objects are done beside the object, the seal of a Chest, the Unstable Wall, the Ward Steps, and the Boon tokens.
// Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { actions } from '../../src/engine/legal.ts';
import { viewFor } from '../../src/engine/view.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import { DEF } from '../../src/scenarios/index.ts';
import { J } from '../../src/scenarios/judge.ts';
import { invariants } from '../../tools/invariants.ts';

beforeAll(async () => { await load(); });

const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, sec, lvl: 1, rec: { A1: { items: [] }, A2: { items: [] } }, ...o }).clear(true);
const W = (t: Scene): number => t.s.map.w;
const xy = (t: Scene, q: number): [number, number] => [q % W(t), (q / W(t)) | 0];
const all = (t: Scene): number[] => Array.from({ length: W(t) * t.s.map.h }, (_, q) => q);
const cellsOf = (o: { cells?: number[]; sq: number }): number[] => o.cells ?? [o.sq];
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const live = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const open = (t: Scene, q: number): boolean => G2(t.s).type[q] === 0 && !t.s.units.some((u) => u.at === 'in' && u.kind !== 'thing' && u.sq === q) && !t.s.objs.some((o) => !o.gone && o.held < 0 && cellsOf(o).includes(q));
const stand = (t: Scene, who: string | number, q: number): Scene => { if (t.s.ask?.point === 'act') t.end(); return t.set((s) => { const u = s.units[t.id(who as never)]; u.sq = q; u.at = 'in'; u.z = G2(s).elev[q]; u.ap = u.apMax; u.acted = false; }); };
const off = (t: Scene, q: number, key: string): number => Math.min(...cellsOf(obj(t, key)!).map((c) => distHalf(W(t), q, 1, c, 1))) / 2;

describe('an Interact is done beside its object (961)', () => {
  const PLATE = 'sec.ashlands.pressure-plate-alarm', GEODE = 'sec.undermarches.luminous-crystal-geode-harvest', LURE = 'sec.undermarches.predators-treasure-lure', MINER = 'sec.undermarches.lost-miners-final-stand', MAP = 'scn.undermarches-2.picking-up-the-survey-map';
  for (const [id, line, scn, sec, key, how] of [
    [PLATE, 11335, 'scn.ashlands-1', PLATE, 'plate1', 'disable'], [GEODE, 11451, 'scn.undermarches-3', GEODE, 'geode', 'crack'], [LURE, 11497, 'scn.undermarches-3', LURE, 'coins', 'take'],
    [MINER, 11473, 'scn.undermarches-3', MINER, 'remains', 'examine'], [MAP, 13048, 'scn.undermarches-2', 'none', 'map', 'take'],
  ] as const) it(`${id} (${line}): one button beside the object, for a Hero of either party, and none that works from 2" or from across the map`, () => {
    const t = go(scn, sec, { mode: 'pvpve', rec: {} }), at = obj(t, key)!, w = W(t), z = G2(t.s).elev[at.sq];
    const spots = all(t).filter((q) => open(t, q) && G2(t.s).elev[q] === z);
    const near = [spots.find((q) => off(t, q, key) <= 1), all(t).find((q) => open(t, q) && G2(t.s).elev[q] === 0 && off(t, q, key) >= 2 && off(t, q, key) < 3), all(t).find((q) => open(t, q) && off(t, q, key) > 12)];
    for (const who of ['A1', 'B1']) near.forEach((q, i) => {
      expect(q, `${i} ${w}`).toBeDefined();
      stand(t, who, q!).start(who);
      const mine = actions(t.s, t.id(who)).filter((b) => b.id.endsWith(`#act.${how}`) && !b.no);
      expect([who, i, mine.map((b) => b.id)]).toEqual([who, i, i ? [] : [t.way(key, how)]]);
      expect(t.no(t.way(key, how)) === null).toBe(i === 0);
      expect(t.no(`ability:${t.way(key, how).split(':').slice(2).join(':')}`)).not.toBeNull();
      t.end();
    });
  });
});

describe('sec.ashlands.pressure-plate-alarm', () => {
  const ID = 'sec.ashlands.pressure-plate-alarm', plates = (t: Scene) => t.s.objs.filter((o) => o.kind === 'plate' && !o.gone);
  const many = (n: number, o: SceneOpts = {}): Scene => { for (let seed = 1; seed < 60; seed++) { const t = go('scn.ashlands-1', ID, { seed, ...o }); if (plates(t).length === n) return t; } throw new Error('no such board'); };
  const off1 = (t: Scene, who: string, key: string): Scene => { if (t.s.ask?.point === 'act') t.end(); return t.free().set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }).put(who, key).start(who).dice([20, 19]).act(t.way(key, 'disable')).free().end(); };
  it(`${ID} (11336): two parties that share the plates gain 1 x the unit for each, and neither the additional Coins`, () => {
    const t = many(2, { mode: 'pvpve', rec: {} });
    off1(t, 'A1', 'plate1'); off1(t, 'B1', 'plate2');
    expect([paid(t, ID, 0), paid(t, ID, 1), plates(t).length]).toEqual([6, 6, 0]);
  });
  it(`${ID} (11336): the only plate placed is every plate: 1 x and 2 x the unit`, () => { const t = many(1); off1(t, 'A1', 'plate1'); expect(paid(t, ID)).toBe(18); });
  it(`${ID} (11337): a disabled plate sounds no alarm, and whoever flies over one has not moved onto it (R-327), but whoever lands on it has`, () => {
    for (const how of ['disabled', 'flown over', 'landed on'] as const) {
      let t!: Scene, q = 0;
      for (let seed = 1; seed < 60; seed++) { t = go('scn.ashlands-1', ID, { seed }); q = obj(t, 'plate1')!.sq; if (q % W(t) > 2 && q % W(t) < W(t) - 3 && [q - 1, q + 1].every((c) => open(t, c) && G2(t.s).elev[c] === G2(t.s).elev[q])) break; }
      const [x, y] = xy(t, q);
      if (how === 'disabled') { off1(t, 'A2', 'plate1'); stand(t, 'A2', all(t).find((c) => open(t, c) && distHalf(W(t), c, 1, q, 1) > 20)!); } else t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 6 }] } }]);
      stand(t, 'A1', q - 1).start('A1').free();
      if (how === 'disabled') t.move(x + 1, y, [x, y]); else if (how === 'landed on') t.act('move:fly', [x, y]); else { t.act('move:fly', [x + 1, y]); expect(t.evs('step').map((e) => (e as { sq?: number }).sq)).toContain(q); }
      expect([how, t.u('A1').sq, t.s.scen.ashAlarm ?? 0]).toEqual([how, how === 'landed on' ? q : q + 1, how === 'landed on' ? 1 : 0]);
      expect([how, plates(t).some((o) => o.sq === q)]).toEqual([how, how === 'flown over']);
    }
  });
});

describe('sec.undermarches.luminous-crystal-geode-harvest', () => {
  const ID = 'sec.undermarches.luminous-crystal-geode-harvest', S = 'scn.undermarches-3';
  const resting = (t: Scene, m: string, d: number, n = 1): number => {
    t.ops('', [{ op: 'arrive', key: `r${d}`, units: [{ m, n: String(n) }], at: 'obj:geode', within: d }]);
    const g = t.s.groups.at(-1)!, spots = all(t).filter((q) => open(t, q) && G2(t.s).elev[q] === 0 && off(t, q, 'geode') >= d && off(t, q, 'geode') <= d + 4);
    g.units.forEach((u, i) => stand(t, u as never, spots[i * 3]));
    t.set((s) => { s.groups[g.n - 1].awake = false; });
    return g.n;
  };
  it(`${ID} (11451): the total Level of the Group counts, a nearer Group that is too strong stays Resting, and nothing is placed`, () => {
    const t = go(S, ID, { lvl: 4 }), lvl = (n: number): number => t.s.groups[n - 1].units.reduce((k, i) => k + t.s.units[i].lvl, 0);
    // Half of APL 4 is 2: three creatures of Level 1 are too many, and one is not.
    const near = resting(t, 'mon.giant-centipede', 3, 3), far = resting(t, 'mon.giant-centipede', 9, 1), was = t.s.units.length;
    expect([lvl(near) > 2, lvl(far) <= 2]).toEqual([true, true]);
    t.put('A1', 'geode').start('A1').dice([20, 1], [4, 1]).act(t.way('geode', 'crack'));
    expect([t.s.groups[near - 1].awake, t.s.groups[far - 1].awake, t.s.units.length - was, t.left]).toEqual([false, true, 0, 0]);
  });
  it(`${ID} (11451, 11452): the second success rolls 1d4 too, at APL 2 a Centipede comes, and nobody cracks the depleted Geode`, () => {
    const t = go(S, ID, { lvl: 2, size: 3, rec: { A1: { items: [] }, A2: { items: [] }, A3: { items: [] } } });
    const crack = (who: string, ...d: [number, number][]): void => { t.put(who, 'geode').start(who).dice(...d).act(t.way('geode', 'crack')); expect(t.left).toBe(0); t.free().end(); };
    crack('A1', [20, 19], [2, 2], [4, 4]);
    expect(paid(t, ID)).toBe(10);
    crack('A2', [20, 19], [4, 1]);
    expect([paid(t, ID), live(t, 'mon.giant-centipede').length, obj(t, 'geode') ?? null]).toEqual([30, 1, null]);
    t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    // The matched set of three: 5c, and not 3c.
    expect(paid(t, ID)).toBe(35);
  });
  it(`${ID} (11452): with one Shard of the set crushed, the rest sell for 1c each`, () => {
    const t = go(S, ID);
    t.put('A1', 'geode').start('A1').dice([20, 19], [2, 2], [4, 4]).act(t.way('geode', 'crack')).free().end();
    t.put('A2', 'geode').start('A2').dice([20, 19], [4, 4]).act(t.way('geode', 'crack')).free();
    t.act('ability:fx.sec-undermarches.shard#act.crush').end();
    t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    expect(paid(t, ID)).toBe(6 + 12 + 2);
  });
});

describe('sec.undermarches.lost-miners-final-stand', () => {
  const ID = 'sec.undermarches.lost-miners-final-stand', S = 'scn.undermarches-3', READ = 'ability:fx.sec-undermarches.journal#act.read';
  const built = (o: SceneOpts = {}): { t: Scene; q: number } => {
    const t = go(S, ID, o);
    t.put('A1', 'remains').start('A1').act(t.way('remains', 'examine'));
    const q = all(t).find((c) => open(t, c) && !t.no(READ, xy(t, c)))!;
    t.act(READ, xy(t, q)).end();
    return { t, q };
  };
  it(`${ID} (11474): the Unstable Wall is 2" of the rock through its full thickness (D-795), at least 6" from every edge, HP 10 and AV 1, its terrain names it, and the battle is sound`, () => {
    const { t } = built(), o = obj(t, 'unstable-wall')!, l = cellsOf(o), h = t.s.map.h;
    expect(paid(t, ID)).toBe(12);
    const at = (q: number): number => (l.includes(q) ? G2(t.s).type[q] : -1), [sx, sy] = [0, 1].map((i) => new Set(l.map((c) => xy(t, c)[i])).size);
    expect([Math.min(sx, sy) === 2 || Math.max(sx, sy) === 2, l.length, l.every((c) => at(c) === 3)]).toEqual([true, sx * sy, true]);
    for (const c of l) { const [x, y] = xy(t, c); expect(Math.min(x, y, W(t) - 1 - x, h - 1 - y)).toBeGreaterThanOrEqual(6); expect(G2(t.s).type[c]).toBe(3); }
    expect(t.s.patches.filter((p) => p.obj === o.id).flatMap((p) => p.cells).sort()).toEqual([...l].sort());
    expect(o.body!.map((b) => [t.s.units[b].hpMax, t.s.units[b].av])).toEqual(o.body!.map(() => [10, 1]));
    expect(invariants(t.s)).toEqual([]);
  });
  it(`${ID} (11474): destroyed by a Hero it pays 2 x the unit once and lies open 2" wide, by the rival it pays the rival, and by a Monster nobody`, () => {
    for (const by of ['A1', 'B1', 'mon'] as const) {
      const { t, q } = built({ mode: 'pvpve', rec: {} }), o = obj(t, 'unstable-wall')!, l = cellsOf(o);
      t.ops('', [{ op: 'arrive', key: 'm', units: [{ m: 'mon.troglodyte' }], at: 'obj:unstable-wall', within: 12 }]);
      const who = by === 'mon' ? live(t, 'mon.troglodyte')[0].id : by;
      const hit = (d: number): Scene => t.ops(who as never, [{ op: 'damage', to: '$x', roll: String(d), type: 'blunt', ignoreAv: true }], { x: o.body![0] });
      hit(9);
      expect([by, !!obj(t, 'unstable-wall'), G2(t.s).type[l[0]]]).toEqual([by, true, 3]);
      hit(1);
      expect([by, paid(t, ID, 0), paid(t, ID, 1)]).toEqual([by, by === 'A1' ? 24 : 12, by === 'B1' ? 12 : 0]);
      expect([obj(t, 'unstable-wall') ?? null, l.map((c) => G2(t.s).type[c]), t.s.patches.some((p) => p.obj === o.id), invariants(t.s)]).toEqual([null, l.map(() => 0), false, []]);
      if (by === 'A1') { const to = l.find((c) => distHalf(W(t), c, 1, q, 1) <= 2)!; stand(t, 'A2', q).start('A2').free().move(...xy(t, to)); expect(t.u('A2').sq).toBe(to); }
    }
  });
});

describe('sec.undermarches.predators-treasure-lure', () => {
  const ID = 'sec.undermarches.predators-treasure-lure';
  it(`${ID} (11496, 11497): by APL 2, 4, and 6 the hidden Monster is adjacent and Awake, the Coins pay nothing, and only its defeat leaves the Chest in its space`, () => {
    for (const [lvl, m] of [[2, 'mon.giant-black-widow'], [4, 'mon.vrymk'], [6, 'mon.cryptstrangler']] as const) {
      const t = go('scn.undermarches-3', ID, { lvl });
      expect(live(t, m)).toHaveLength(0);
      // The pile lies on its ledge, 2" up: from below it is not adjacent.
      stand(t, 'A1', t.s.patches.find((p) => p.name === 'Ledge')!.cells.find((c) => open(t, c))!).start('A1');
      const ap = t.u('A1').ap;
      t.dice(...(lvl === 6 ? [[20, 19] as [number, number]] : [])).act(t.way('coins', 'take')).free();
      const [x, ...more] = live(t, m), a = t.u('A1');
      expect([m, more.length, distHalf(W(t), a.sq, 1, x.sq, x.sz) <= 2, t.s.groups[x.group - 1].awake, ap - a.ap, paid(t, ID), obj(t, 'coins') ?? null, obj(t, 'lair') ?? null]).toEqual([m, 0, true, true, 1, 0, null, null]);
      const space = t.cells(x.id as never as string).length ? x.sq : -1;
      t.end().fell(x.id as never, 'A2');
      const chest = obj(t, 'lair')!, n = Math.max(1, x.sz), [cx, cy] = xy(t, chest.sq), [sx, sy] = xy(t, space);
      expect([chest.kind, chest.x?.n, cx >= sx && cx < sx + n && cy >= sy && cy < sy + n]).toEqual(['chest', 1, true]);
      expect(paid(t, ID)).toBe(0);
    }
  });
});

describe('scn.undermarches-2.picking-up-the-survey-map', () => {
  it('scn.undermarches-2.picking-up-the-survey-map (13048): defeated, its bearer drops it in their own space, and there a rival takes it for 1 AP, but no Monster, and nobody while it is carried', () => {
    const t = go('scn.undermarches-2', 'none', { mode: 'pvpve', rec: {} });
    t.put('A1', 'map').start('A1').act(t.way('map', 'take')).end();
    const at = t.u('A1').sq;
    t.put('B1', at).start('B1');
    expect(t.no(t.way('map', 'take'))).not.toBeNull();
    t.end().fell('A1', 'B1');
    expect([obj(t, 'map')!.held, obj(t, 'map')!.sq]).toEqual([-1, at]);
    t.set((s) => { const u = s.units[t.id('B1')]; u.ap = u.apMax; u.acted = false; }).start('B1');
    const ap = t.u('B1').ap;
    t.act(t.way('map', 'take'));
    expect([obj(t, 'map')!.held, ap - t.u('B1').ap]).toEqual([t.id('B1'), 1]);
  });
});

describe('scn.pale-city-1.looting-treasures', () => {
  const ID = 'scn.pale-city-1.looting-treasures', S = 'scn.pale-city-1';
  const key = (t: Scene, n: number): string => t.s.objs.find((o) => o.kind === 'chest' && o.secret === n)!.key;
  /** What the player is offered: from what the player may see, and from what is true. */
  const ways = (t: Scene, who: string, k: string): string[][] => [viewFor(t.s, t.u(who).side as 0), t.s].map((s) => actions(s, t.id(who)).filter((b) => b.id.startsWith(`interact:${t.obj(k).id}:`) && !b.no).map((b) => b.id.split('#act.')[1]));
  const beside = (t: Scene, k: string): number => all(t).find((q) => open(t, q) && G2(t.s).elev[q] === G2(t.s).elev[t.obj(k).sq] && off(t, q, k) <= 1)!;
  it(`${ID} (13454): for each of the five Chests, what the player sees offers what the rules allow, and an attempt shows the seal to both parties at no cost (D-950)`, () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const t = scene(S, { mode: 'pvpve', size: 4 }).clear(true), k = key(t, n), want = n === 2 || n === 3 ? ['unseal'] : ['loot'];
      stand(t, 'A1', beside(t, k)).start('A1');
      expect([n, ...ways(t, 'A1', k)]).toEqual([n, ['loot'], ['loot']]);
      if (want[0] === 'unseal') { const ap = t.u('A1').ap; t.act(t.way(k, 'loot')); expect(t.u('A1').ap).toBe(ap); }
      expect([n, ...ways(t, 'A1', k)]).toEqual([n, want, want]);
      expect([n, viewFor(t.s, 1).objs[t.obj(k).id].name.includes('Magically Sealed')]).toEqual([n, n === 2 || n === 3]);
    }
  });
  it(`${ID} (13454): however a Hero comes to the Chest in their activation, by a teleport, a push, or a place, the seal is not shown before they declare an attempt, and is before they pay`, () => {
    for (const how of ['teleport', 'place', 'push'] as const) {
      const t = scene(S, { mode: 'pvpve', size: 4 }).clear(true), k = key(t, 2), q = beside(t, k), [cx, cy] = xy(t, t.obj(k).sq), [x, y] = xy(t, q);
      const from = how === 'push' ? all(t).find((c) => { const [a, b] = xy(t, c); return a === x + (x - cx) && b === y + (y - cy); })! : all(t).find((c) => open(t, c) && off(t, c, k) > 6 && off(t, c, k) < 9)!;
      stand(t, 'A1', from).start('A1');
      expect([how, !!t.obj(k).x?.shown]).toEqual([how, false]);
      if (how === 'teleport') t.run((g) => g.push('place', { u: t.id('A1'), sq: q, k: 'teleport' }));
      else if (how === 'place') t.run((g) => g.push('place', { u: t.id('A1'), sq: q, k: 'place' }));
      else t.ops('B1', [{ op: 'push', to: '$x', d: 1, dir: String(['0,-1', '1,-1', '1,0', '1,1', '0,1', '-1,1', '-1,0', '-1,-1'].indexOf(`${cx - x},${cy - y}`) + 1) }] as never, { x: t.id('A1') });
      expect([how, ...ways(t, 'A1', k)]).toEqual([how, ['loot'], ['loot']]);
      t.act(t.way(k, 'loot'));
      expect([how, ...ways(t, 'A1', k)]).toEqual([how, ['unseal'], ['unseal']]);
    }
  });
});

describe('sec.greenmark.spider-nest-infestation', () => {
  const ID = 'sec.greenmark.spider-nest-infestation';
  it(`${ID} (11253): a Leader who is dead gives way to a Knocked Out Hero, who takes the one Antitoxin, and a party of the dead takes none`, () => {
    for (const left of [true, false]) {
      const t = go('scn.greenmark-1', ID), tonics = (): number => t.s.units.filter((u) => u.side === 0).reduce((n, u) => n + u.items.filter((i) => i.e === 'pot.t1.antitoxin').reduce((k, i) => k + i.q, 0), 0);
      const sac = t.s.objs.find((o) => o.kind === 'egg')!, lead = t.s.parties[0]!.leader, was = tonics();
      t.dice([4, 4]).ops('A2', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: sac.body![0] });
      expect([t.left, paid(t, ID)]).toEqual([0, 6]);
      t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = 0; if (u.id === lead || !left) u.at = 'dead'; } });
      t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 0, winner: null } }));
      expect([left, tonics() - was]).toEqual([left, left ? 1 : 0]);
    }
  });
});

describe('scn.greenmark-6', () => {
  it('scn.greenmark-6 (12453): the same battle ends in the same state whether or not the Ward Steps were asked about, and what is forfeit stays so for that party alone', () => {
    const play = (ask: boolean): Scene => {
      const t = scene('scn.greenmark-6', { mode: 'pvpve', size: 2, variants: ['role:Protection,Protection'] }).clear(), def = DEF.of(t.s)!;
      const q = (): void => { if (ask) for (const side of [0, 1] as const) { const j = new J(t.s, def); def.judge.progress!(j); def.goals!(j, side); def.judge.lost?.(j); } };
      const ent = t.s.units.find((u) => u.key === 'mon.old-growth-treant')!;
      for (const who of ['A1', 'B1']) { q(); t.put(who, 'mothertree').start(who).dice([20, 20]).act(t.way('mothertree', 'tend')).free().end(); }
      q(); t.attacked(ent.id as never, 'A2'); q();
      return t;
    };
    const a = play(false), b = play(true);
    expect(JSON.stringify(b.s)).toBe(JSON.stringify(a.s));
    const steps = (t: Scene): number[] => DEF.of(t.s)!.judge.progress!(new J(t.s, DEF.of(t.s)!)).filter((x) => x.label === 'Ward Steps').map((x) => x.n);
    expect([steps(a), steps(b)]).toEqual([[0, 1], [0, 1]]);
    // The next round: the forfeited party tends no more, and the other does.
    a.round();
    for (const [who, ok] of [['A1', false], ['B1', true]] as const) { a.put(who, 'mothertree').start(who); expect([who, a.no(a.way('mothertree', 'tend')) === null]).toEqual([who, ok]); a.end(); }
  });
});

/* The second pass: what consistency-b2 corrected in these three. */

/** Bare, level ground everywhere, with nobody but the Heroes, who wait far away. */
const bare = (t: Scene, wall: number[] = [], low: number[] = []): Scene => t.set((s) => {
  const n = s.map.type.length, type = new Uint8Array(n), elev = new Int8Array(n).fill(low.length ? 4 : 0);
  for (const q of wall) type[q] = 2;
  for (const q of low) elev[q] = 0;
  s.map = { ...s.map, type, elev, tags: new Uint16Array(n), feat: new Int16Array(n).fill(-1) }; s.patches = [];
  s.terrKey = `sa${wall.length}:${wall[0] ?? ''}:${low.length}:${low[0] ?? ''}`;
  for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; u.z = elev[u.sq]; }
  // No objective marker blocks the way (1333).
  for (const o of s.objs) (o.x ??= {}).pass = true;
});
const slide = (t: Scene, who: string, d: number): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir: 3 } as never], { x: t.id(who) });
const round = (t: Scene, q: number, r: number): number[] => all(t).filter((c) => distHalf(W(t), c, 1, q, 1) <= 2 * r);
const setAt = (t: Scene, who: string | number, q: number): Scene => t.set((s) => { const u = s.units[t.id(who as never)]; u.sq = q; u.at = 'in'; u.z = G2(s).elev[q]; });

describe('sec.ashlands.pressure-plate-alarm, carried across', () => {
  const ID = 'sec.ashlands.pressure-plate-alarm', plates = (t: Scene) => t.s.objs.filter((o) => o.kind === 'plate' && !o.gone);
  const heard = (t: Scene): number => t.evs('note').filter((e) => /sounds the alarm/.test(String((e as unknown as { text?: string }).text))).length;
  const board = (n: number): Scene => { for (let seed = 1; seed < 60; seed++) { const t = go('scn.ashlands-1', ID, { seed }); if (plates(t).length === n) return t; } throw new Error('no such board'); };
  const mid = (t: Scene): number => (t.s.map.h >> 1) * W(t) + (W(t) >> 1);
  it(`${ID} (11337): one Push across two plates sounds both, and one off a ledge sounds the plate at its brink`, () => {
    const t = board(2), q = mid(t);
    t.set((s) => { s.objs.find((o) => o.key === 'plate1')!.sq = q; s.objs.find((o) => o.key === 'plate2')!.sq = q + 1; for (const z of s.zones) if (z.name === 'Pressure Plate') z.cells = z.cells!.map(() => 0); });
    // The zones are laid anew where the plates now lie.
    t.set((s) => { const l = s.zones.filter((z) => z.name === 'Pressure Plate'); l.forEach((z, i) => { z.cells = [q + i]; }); });
    bare(t); setAt(t, 'A1', q - 1); slide(t, 'A1', 4);
    expect([t.u('A1').sq - q, plates(t).length, heard(t)]).toEqual([3, 0, 2]);
    const l = board(1), p = obj(l, 'plate1')!.sq, w = W(l);
    bare(l, [], all(l).filter((c) => c % w > p % w)); setAt(l, 'A1', p - 1); slide(l, 'A1', 3);
    expect([l.u('A1').z, plates(l).length, heard(l)]).toEqual([0, 0, 1]);
  });
  it(`${ID} (11337, 1409): whoever Jumps over a plate does not enter its space, and whoever lands on it does`, () => {
    const got = [1, 0].map((beyond) => {
      const t = board(1), q = obj(t, 'plate1')!.sq; bare(t); setAt(t, 'A1', q - 1);
      t.dice([20, 19]).run((g) => { const u = g.s.units[t.id('A1')]; g.push('move', { u: u.id, mode: 'walk', path: beyond ? [[q + 1, 'j']] : [[q, 'j']], max: 24, move: 1 }); });
      return [t.u('A1').sq - q, plates(t).length, heard(t)];
    });
    expect(got).toEqual([[1, 1, 0], [0, 0, 1]]);
  });
  it(`${ID} (11337): the plate wakes who rests at 10", and not beyond, and a plate that has sounded can no longer be disabled`, () => {
    const t = board(1), q = obj(t, 'plate1')!.sq, w = W(t), dir = q % w < w / 2 ? 1 : -1;
    // A wall hides the Hero from them, so that nothing but the alarm can wake them.
    bare(t).set((s) => { for (let y = 0; y < s.map.h; y++) s.map.type[y * w + (q % w) + 3 * dir] = 3; s.terrKey += 'wall'; });
    for (const k of ['near', 'far']) t.ops('', [{ op: 'arrive', key: k, awake: false, units: [{ m: 'mon.kobold' }], at: 'obj:plate1', within: 6 } as never]);
    const awake = (k: string): boolean => t.s.groups.find((x) => x.x?.sent === k)!.awake, one = (k: string): number => t.s.groups.find((x) => x.x?.sent === k)!.units[0];
    setAt(t, one('near'), q + 10 * dir); setAt(t, one('far'), q + 11 * dir);
    setAt(t, 'A2', q + w); setAt(t, 'A1', q - 1);
    expect([awake('near'), awake('far')]).toEqual([false, false]);
    slide(t, 'A1', 1);
    expect([awake('near'), awake('far'), plates(t).length, paid(t, ID)]).toEqual([true, false, 0, 0]);
  });
});

// R-207 (owner): the Hero comes by an own Shift, for a teleport moves nobody within a distance.
describe('sec.ashlands.restless-grave-spirit, late', () => {
  const ID = 'sec.ashlands.restless-grave-spirit';
  const search = (t: Scene): boolean => { if (t.s.ask?.point === 'act') t.end(); t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).start('A1').free(); return t.no(t.way('grave', 'search')) === null; };
  it(`${ID} (11354, 11037): while the spirit waits for room it is not dealt with, so the grave cannot be searched, and once it has come and is defeated it can`, () => {
    const t = go('scn.ashlands-1', ID), at = obj(t, 'grave')!.sq + 1, wall = round(t, at, 6).filter((c) => c !== at);
    bare(t, wall);
    t.stepIn('A1', at);
    expect([live(t, 'mon.possessed-corpse').length, t.s.scen.ashSpirit]).toEqual([0, 1]);
    expect(search(t)).toBe(false);
    t.end(); bare(t).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(live(t, 'mon.possessed-corpse')).toHaveLength(1);
    expect(search(t)).toBe(false);
    t.end(); t.fell(live(t, 'mon.possessed-corpse')[0].name, 'A2');
    expect(search(t)).toBe(true);
  });
  it(`${ID} (11354, 11037): of two Spectres one finds room: with that one defeated the grave stays shut until the other has come and is defeated too`, () => {
    const t = go('scn.ashlands-1', ID, { lvl: 6 }), at = obj(t, 'grave')!.sq + 1, one = at + 1, up = () => live(t, 'mon.spectre').filter((u) => u.hp > 0);
    bare(t, round(t, at, 6).filter((c) => c !== at && c !== one));
    t.stepIn('A1', at);
    expect(up().map((u) => u.sq)).toEqual([one]);
    t.fell(up()[0].name, 'A2');
    expect(search(t)).toBe(false);
    t.end(); bare(t).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(up()).toHaveLength(1);
    expect(search(t)).toBe(false);
    t.end(); t.fell(up()[0].name, 'A2');
    expect(search(t)).toBe(true);
  });
  it(`${ID} (11354, 11037): a spirit that finds no room at the later moment either has failed to come, and the grave can be searched`, () => {
    const t = go('scn.ashlands-1', ID), at = obj(t, 'grave')!.sq + 1, wall = round(t, at, 6).filter((c) => c !== at);
    bare(t, wall);
    t.stepIn('A1', at);
    t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(live(t, 'mon.possessed-corpse')).toHaveLength(0);
    expect(search(t)).toBe(true);
  });
});

describe('sec.undermarches.kobold-scavenger-warren-exit, late', () => {
  const ID = 'sec.undermarches.kobold-scavenger-warren-exit';
  /** Kobolds that found no room at the start of Round 3, and came later. */
  const came = (o: SceneOpts = {}, scn = 'scn.undermarches-3'): Scene => {
    const t = go(scn, ID, o), q = obj(t, 'tunnel')!.sq;
    bare(t, round(t, q, 5)).set((s) => { s.round = 3; }).fire('roundStart');
    expect(live(t, 'mon.kobold')).toHaveLength(0);
    bare(t).set((s) => { for (const x of s.objs) if (x.kind === 'chest') x.gone = true; s.round++; }).fire('monsterPhaseEnd');
    expect(live(t, 'mon.kobold').length).toBeGreaterThanOrEqual(2);
    for (const k of live(t, 'mon.kobold')) expect([t.gap(k.sq, 'tunnel') <= 1.5, t.s.groups[k.group - 1].awake]).toEqual([true, true]);
    return t;
  };
  it(`${ID} (11483): the defeat of late Kobolds counts for the party that defeated the most, and a tie pays each party half`, () => {
    for (const [by, want] of [[['A1'], [12, 0]], [['A1', 'B1'], [6, 6]]] as const) {
      const t = came({ mode: 'pvpve', rec: {} }), l = live(t, 'mon.kobold');
      by.forEach((h, i) => t.fell(l[i].name, h));
      t.fire('battleEnd');
      expect([paid(t, ID, 0), paid(t, ID, 1)]).toEqual(want);
    }
  });
  it(`${ID} (11484): a late Kobold fetches the objective that a fallen Hero has dropped, not one that lies where it was laid, brings it out on a later activation, and nobody is paid`, () => {
    const t = came({}, 'scn.undermarches-2'), q = obj(t, 'tunnel')!.sq, w = W(t), [x, y] = xy(t, q), k = live(t, 'mon.kobold')[0].id as never as string;
    for (const u of live(t, 'mon.kobold').slice(1)) t.fell(u.name, 'A1');
    const inward = x === 0 ? 1 : x === w - 1 ? -1 : y === 0 ? w : -w, from = t.u(k).sq, spot = q + 5 * inward;
    const far = all(t).filter((c) => distHalf(w, c, 1, q, 1) > 40);
    setAt(t, 'A2', far[0]); setAt(t, 'A1', far[5]);
    t.set((s) => { const m = s.objs.find((o) => o.key === 'map')!; m.sq = spot; m.held = -1; });
    t.start(k);
    expect([obj(t, 'map')!.held, t.u(k).sq]).toEqual([-1, from]);
    t.set((s) => { const m = s.objs.find((o) => o.key === 'map')!, u = s.units[t.id('A1')]; m.held = u.id; m.sq = -1; u.carry.push(m.id); u.sq = spot; });
    t.fell('A1', k);
    expect([obj(t, 'map')!.held, obj(t, 'map')!.sq]).toEqual([-1, spot]);
    const turn = (): void => { t.set((s) => { s.units[t.id(k)].acted = false; }).start(k); };
    for (let i = 0; i < 3 && obj(t, 'map')!.held < 0; i++) turn();
    expect([obj(t, 'map')!.held, t.u(k).at]).toEqual([t.id(k), 'in']);
    for (let i = 0; i < 3 && t.u(k).at === 'in'; i++) turn();
    expect([t.u(k).at, obj(t, 'map')]).toEqual(['gone', undefined]);
    t.fire('battleEnd');
    expect(paid(t, ID)).toBe(0);
  });
});
