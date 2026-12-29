// The Ice Wyrm's Hoard (13663) and The Icebound Court (13739), with their Monsters.
import { beforeAll, describe, expect, it } from 'vitest';
import { EXITS } from '../../src/engine/move.ts';
import { everySize, load, scene, type Scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';

const C5 = 'scn.pale-city-5', C6 = 'scn.pale-city-6';
const WYRM = 'mon.ice-wyrm', MAG = 'mon.frost-bailiff-magistrate', MEPHIT = 'mon.ice-mephit';
beforeAll(async () => { await load('scn-pale-city-3', 'monsters-basic', 'monsters-9'); });

const units = (t: Scene, key: string) => t.s.units.filter((u) => u.key === key && u.at === 'in');
const stat = (t: Scene, key: string) => { const u = units(t, key)[0]; return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
const plain = { plain: [0, 0, 0, 0] };
const hp = (t: Table | Scene, who: string) => t.u(who).hp;

describe(`scn.pale-city-5: the board`, () => {
  for (const [mode, size, groups] of [['pve', 1, 2], ['pve', 4, 4], ['pvpve', 2, 4], ['pvpve', 4, 5]] as const)
    it(`scn.pale-city-5 (13685): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(C5, { mode, size });
      expect(t.s.groups.filter((g) => g.x?.rnd)).toHaveLength(groups);
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      expect(t.s.groups[t.u('wyrm').group - 1].awake).toBe(true);
      expect(t.gap('wyrm', 'hoard')).toBeLessThanOrEqual(2);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      for (const h of t.j.heroes(0)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[0])).toBe(0);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.pursuit' : undefined);
    });
  it(`mon.ice-wyrm (13687): HP, AV, Speed, LVL, CV, and Size follow Party Size and APL`, () => {
    // (5 x 4 x (5 + 1)) / 2 = 60, AV 3, LVL 6, CV 4 x 6. At APL 9 and size 2: 70, AV 7, LVL 10, CV 4 x 38.
    expect(stat(scene(C5, { size: 4, lvl: 1 }), WYRM)).toEqual([60, 3, 6, 6, 24, 2]);
    expect(stat(scene(C5, { size: 2, lvl: 9 }), WYRM)).toEqual([70, 7, 6, 10, 152, 2]);
  });
});

describe(`scn.pale-city-5.looting-the-hoard`, () => {
  it(`scn.pale-city-5.looting-the-hoard (13726): illegal while the Wyrm lives, and costs 3 AP`, () => {
    const t = scene(C5, { size: 2 }).clear();
    t.put('A1', 'hoard').start('A1');
    expect(t.no(t.way('hoard'))).not.toBeNull();
    t.fell('wyrm', 'A1');
    t.set((s) => { s.units[t.id('A1')].ap = 2; });
    expect(t.no(t.way('hoard'))).toMatch(/AP/);
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    t.act(t.way('hoard'));
    expect(t.u('A1').ap).toBe(0);
  });
  it(`scn.pale-city-5.looting-the-hoard (13726): solo, it is carried, holds three rolls and a Potion, and is banked only when extracted`, () => {
    const t = scene(C5, { size: 2 }).clear().fell('wyrm', 'A1');
    t.use('A1', 'hoard', 'act.loot');
    const pile = t.s.objs.find((o) => o.name === 'Central Hoard Pile' && o.kind === 'loot')!;
    expect(pile.held).toBe(t.id('A1'));
    expect((pile.x!.items as { e: string }[]).some((i) => i.e.startsWith('pot.'))).toBe(true);
    expect(t.evs('note').filter((e) => e.k === 'treasure')).toHaveLength(3);
    const before = t.coins(0);
    t.end().leave('A1');
    expect(t.coins(0)).toBeGreaterThan(before);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it(`scn.pale-city-5 (13679): solo, the Wyrm dead and Heroes out without the Hoard is no victory`, () => {
    const t = scene(C5, { size: 2 }).clear().fell('wyrm', 'A1').leave('A1').leave('A2');
    expect(t.end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
    expect(scene(C5).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it(`scn.pale-city-5.looting-the-hoard (13726): competitive, the looting party gains it at once and wins`, () => {
    const t = scene(C5, { mode: 'pvpve' }).clear().fell('wyrm', 'A1');
    t.use('B1', 'hoard', 'act.loot');
    expect(t.s.objs.some((o) => o.kind === 'loot')).toBe(false);
    expect(t.coins(1)).toBeGreaterThan(0);
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
  });
});

describe(`scn.pale-city-5: victory in competitive play`, () => {
  it(`scn.pale-city-5 (13733): Hoard not looted, the most damage to the Wyrm gains 3 x (2 + 4 x APL)`, () => {
    const t = scene(C5, { mode: 'pvpve' }).clear().hurt('wyrm', 'B1', 5).fell('wyrm', 'A1');
    t.hurt('wyrm', 'B1', 0);
    // A dealt the killing blow with 999, which is all the HP left, so it is the larger share.
    expect(t.until(9).end_).toMatchObject({ winner: 0, coins: [24 + 18, 0] });
  });
  it(`scn.pale-city-5 (13735): with the Wyrm alive the most Coin Value wins, and Monster CV breaks a tie`, () => {
    expect(scene(C5, { mode: 'pvpve' }).clear().hurt('wyrm', 'A1', 5).ops('B1', [{ op: 'coins', n: 3, kind: 'loot' }]).until(9).end_).toMatchObject({ winner: 1, coins: [0, 3] });
    expect(scene(C5, { mode: 'pvpve' }).clear().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it(`scn.pale-city-5 (13728): no escape in competitive play`, () => {
    expect(() => scene(C5, { mode: 'pvpve' }).clear().leave('A1')).toThrow(/no way out/);
  });
  everySize('scn.pale-city-5');
});

describe(`scn.pale-city-5.wyrms-lair-effects`, () => {
  it(`scn.pale-city-5.wyrms-lair-effects (13722): solo, on 1-3 Falling Icicles strike 1d3 random Heroes for 1d4 each, less AV`, () => {
    const t = scene(C5, { size: 2, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true);
    t.set((s) => { for (const u of s.units) u.av = 0; s.global = s.global.filter((x) => x.r.startsWith('scn.')); });
    const a = [hp(t, 'A1'), hp(t, 'A2')];
    t.dice([6, 3, 'Lair'], [3, 2, 'Icicles'], [2, 1, 'Icicles'], [4, 3], [4, 1]).fire('roundEnd');
    // 1d4 of 3 on the Dwarf, and of 1 on the other. RC532 2320: Dwarven Resilience reduces "poison damage" alone.
    expect([a[0] - hp(t, 'A1') + a[1] - hp(t, 'A2'), t.left]).toEqual([4, 0]);
  });
  it(`scn.pale-city-5.wyrms-lair-effects (13724): solo, on 4-6 Flash Freeze makes ground with a Hero on it Slippery until the end of the next round`, () => {
    let t!: Scene;
    for (let seed = 1; seed <= 20 && !t?.s.zones.some((z) => z.name === 'Flash Freeze'); seed++) t = scene(C5, { size: 1, seed }).clear(true).fire('roundEnd');
    const zone = t.s.zones.find((z) => z.name === 'Flash Freeze')!;
    expect(zone.cells).toHaveLength(9);
    expect(zone.cells).toContain(t.u('A1').sq);
    t.round();
    expect(t.s.zones.some((z) => z.name === 'Flash Freeze' && z.id === zone.id)).toBe(true);
    t.round();
    expect(t.s.zones.some((z) => z.id === zone.id)).toBe(false);
  });
  it(`scn.pale-city-5.wyrms-lair-effects (13721): competitive, the loser of the Setup Roll-off chooses first, and picks the enemy Heroes`, () => {
    const bare = Object.fromEntries(['A', 'B'].flatMap((p) => [1, 2, 3, 4].map((i) => [`${p}${i}`, { items: [] }])));
    const t = scene(C5, { mode: 'pvpve', size: 4, rec: bare }).clear(true);
    const loser = 1 - Number(t.s.scen.winner);
    t.set((s) => { for (const u of s.units) u.av = 0; s.round = 1; });
    const before = ['A', 'B'].flatMap((p) => [1, 2, 3, 4].map((i) => [`${p}${i}`, hp(t, `${p}${i}`)] as const));
    t.dice([3, 1, 'Icicles'], [4, 2]).say('Falling Icicles').fire('roundEnd');
    const enemy = loser ? 'A' : 'B';
    const lost = before.filter(([w, h]) => hp(t, w) < h);
    expect(lost.map(([w, h]) => [w[0], h - hp(t, w)])).toEqual([[enemy, 2]]);
    expect(t.asked.find((q) => q.title.includes('which effect'))!.side).toBe(loser);
    expect(t.left).toBe(0);
  });
});

describe('mon.ice-wyrm in its lair', () => {
  const wyrm = (rows: string[], who: Record<string, unknown>) => table({ rows, who: { W: { m: WYRM }, ...who } } as never);
  it(`mon.ice-wyrm.bite (13698): Frost Breath unready, one Bite and two Claws with their ice`, () => {
    const t = wyrm(['WWA', 'WW.'], { A: { ...plain, hp: 90 } });
    t.set((s) => { s.units[t.id('W')].mon!.spent['mon.ice-wyrm.frost-breath'] = true; });
    t.start('W');
    expect(t.evs('damage').length).toBeGreaterThanOrEqual(3);
  });
});

describe(`scn.pale-city-6: the board`, () => {
  for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4])
    it(`scn.pale-city-6 (13785): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(C6, { mode, size, lvl: 6 });
      expect(units(t, MEPHIT)).toHaveLength(3);
      expect(units(t, MEPHIT).every((u) => t.gap(u.sq, 'magistrate') <= 2 && u.group === t.u('magistrate').group)).toBe(true);
      expect(t.s.groups[t.u('magistrate').group - 1].awake).toBe(true);
      expect(t.s.objs.filter((o) => o.kind === 'chest')).toHaveLength(2);
      expect(t.s.objs.some((o) => o.kind === 'relic')).toBe(false);
      if (mode === 'pvpve') expect([...(t.s.scen.roles as string[])].sort()).toEqual(['Bounty Hunters', 'Shard Seekers']);
    });
  it(`scn.pale-city-6 (13785): 1 + APL/3 Bodyguards, maximum 4`, () => {
    expect([1, 3, 6, 9].map((lvl) => units(scene(C6, { lvl }), MEPHIT).length)).toEqual([1, 2, 3, 4]);
  });
  it(`scn.pale-city-6 (13743): on a 1 the Roll-off winner is the Shard Seekers`, () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(C6, { mode: 'pvpve', seed }), r = t.laid.find((e) => e.t === 'roll' && /Role/.test(String(e.why ?? e.reason ?? '')));
      const n = r ? Number((r as never as { r?: number; face?: number }).r ?? (r as never as { face: number }).face) : 0;
      if (n) expect((t.s.scen.roles as string[])[Number(t.s.scen.winner)]).toBe(n === 1 ? 'Shard Seekers' : 'Bounty Hunters');
    }
  });
  it(`mon.frost-bailiff-magistrate (13768): HP, AV, LVL, and CV follow Party Size and APL`, () => {
    // (5 x 4 x (4 + 1)) / 2 = 50, AV 1, LVL 5, CV 3 x 6. APL 9: 130 for size 4, AV 4, LVL 9, CV 3 x 38.
    expect(stat(scene(C6, { size: 4, lvl: 1 }), MAG)).toEqual([50, 1, 6, 5, 18, 1]);
    expect(stat(scene(C6, { size: 4, lvl: 9 }), MAG)).toEqual([130, 4, 6, 9, 114, 1]);
  });
  it(`scn.pale-city-6.ice-mephits (13797): the profile of every Ice Mephit: HP 8, AV 1, Speed 5", S, LVL 2, CV 2`, () => {
    expect(stat(scene(C6), MEPHIT)).toEqual([8, 1, 5, 2, 2, 0]);
  });
});

describe('the Court: its Monsters', () => {
  const court = (rows: string[], who: Record<string, unknown>) => table({ rows, who } as never);
  it('mon.frost-bailiff-magistrate.icicle-bolt (13775): 1d8 + APL/2 ice at 12"', () => {
    const t = court(['M..........A'], { M: { m: MAG }, A: plain });
    t.set((s) => { s.units[t.id('M')].x = { walled: 1 }; s.units[t.id('M')].mon!.spent['mon.frost-bailiff-magistrate.summon-ice-mephit'] = true; });
    t.dice([6, 1, 'Recharge'], [8, 5]).start('M');
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    expect([20 - hp(t, 'A'), t.left]).toEqual([5, 0]);
  });
  // The wall and the summoning have tests of their own below.
  it('mon.frost-bailiff-magistrate.frozen-touch (13776): 1d6 ice, and a failed STR Check Slows', () => {
    for (const [d, slowed] of [[1, true], [20, false]] as const) {
      const t = court(['MA'], { M: { m: MAG }, A: plain });
      t.set((s) => { s.units[t.id('M')].x = { walled: 1 }; s.units[t.id('M')].mon!.spent['mon.frost-bailiff-magistrate.summon-ice-mephit'] = true; });
      t.dice([6, 1, 'Recharge'], [6, 4, 'Frozen'], [20, d]).start('M');
      expect([20 - hp(t, 'A'), t.left]).toEqual([4, 0]);
      expect(t.u('A').cond.some((c) => c.c === 'slowed')).toBe(slowed);
    }
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): an Awake Mephit within 3", hostile to all, and not a fifth', () => {
    const t = court(['M.........A', '...........', '...........'], { M: { m: MAG }, A: plain });
    t.set((s) => { s.units[t.id('M')].x = { walled: 1 }; });
    t.start('M');
    const l = t.s.units.filter((u) => u.key === MEPHIT);
    expect(l).toHaveLength(1);
    const g = t.s.groups[l[0].group - 1];
    expect([g.awake, g.hostileToAll]).toEqual([true, true]);
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): once, 6 squares of Blocking Terrain with HP 15 and AV 2, gone at the end of the second round after', () => {
    const rows = ['............', '.M........A.', '............', '............', '............', '............', '............'];
    const t = court(rows, { M: { m: MAG }, A: plain });
    t.set((s) => { s.round = 1; s.units[t.id('M')].mon!.spent['mon.frost-bailiff-magistrate.summon-ice-mephit'] = true; });
    t.start('M').end();
    const o = t.s.objs.find((x) => x.key === 'icewall' && !x.gone)!;
    expect(o.cells).toHaveLength(6);
    const body = t.s.units.find((u) => u.x?.obj === o.id)!;
    expect([body.hpMax, body.av]).toEqual([15, 2]);
    t.start('M').end();
    expect(t.s.objs.filter((x) => x.key === 'icewall')).toHaveLength(1);
    t.round().round();
    expect(t.s.objs.find((x) => x.key === 'icewall')!.gone).toBeFalsy();
    t.round();
    expect(t.s.objs.find((x) => x.key === 'icewall')!.gone).toBe(true);
  });
  it(`scn.pale-city-6.shattering-ice-walls (13801): fire breaks it and hurts those within 1" for 1d4, less AV, and other damage does not`, () => {
    for (const [type, av, hurt] of [['fire', 0, 3], ['fire', 1, 2], ['blunt', 0, 0]] as const) {
      const t = scene(C6, { rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true);
      t.ops('', [{ op: 'object', how: 'place', at: 'sq:$x', kind: 'wall', key: 'w', name: 'Wall of Ice', hp: 15, av: 2, rule: `${C6}.shattering-ice-walls`, terrain: { type: 3 } } as never], { x: t.id('A2') });
      const o = t.obj('w'), body = t.s.units.find((u) => u.x?.obj === o.id)!;
      t.put('A1', o.sq);
      t.set((s) => { s.units[t.id('A1')].av = av; });
      const before = hp(t, 'A1');
      if (type === 'fire') t.dice([4, 3], [4, 3]);
      t.ops('A1', [{ op: 'damage', to: '$y', roll: '99', type }], { y: body.id });
      expect(t.obj('w').gone).toBe(true);
      expect(before - hp(t, 'A1')).toBe(hurt);
    }
  });
  it(`scn.pale-city-6.frigid-sanctum (13799): 1 ice at the end of the round, not for the Engaged, the Resistant, or the Immune`, () => {
    C.addRule('fx.scene.coat', 'fx.scene.coat', { name: 'Coat', mods: [{ q: 'resist', v: 'ice' }] });
    const x = court(['A.......BC......M....R'], { A: plain, B: plain, C: { m: 'mon.dire-wolf' }, M: { m: MEPHIT }, R: { ...plain, rules: ['fx.scene.coat'] } });
    x.set((s) => { s.global.push({ r: `${C6}.frigid-sanctum`, id: s.nextId++, own: -1 }); });
    x.round();
    expect([hp(x, 'A'), hp(x, 'B'), hp(x, 'M'), hp(x, 'R')]).toEqual([19, 20, 8, 20]);
  });
  it('mon.ice-mephit.death-burst (13797): when defeated', () => {
    const s = scene(C6, { lvl: 1 }).clear(true);
    const m = s.s.units.find((u) => u.key === MEPHIT)!;
    s.set((st) => { st.units[m.id].at = 'in'; st.units[m.id].hp = 8; });
    const w = s.s.map.w;
    s.put('A1', m.sq + 1).put('A2', m.sq + w * 5);
    s.set((st) => { for (const u of st.units) u.av = 0; });
    const before = [hp(s, 'A1'), hp(s, 'A2')];
    const at = s.gap('A1', m.sq);
    s.dice([4, 3]).ops('A1', [{ op: 'damage', to: '$x', roll: '99', type: 'fire' }], { x: m.id });
    expect(at).toBeLessThanOrEqual(1);
    expect([before[0] - hp(s, 'A1'), before[1] - hp(s, 'A2')]).toEqual([3, 0]);
  });
  it('mon.frost-bailiff-magistrate.immune (13782) and mon.ice-mephit.immune (13797): ice does nothing', () => {
    const t = scene(C6).clear(true);
    for (const u of t.s.units.filter((x) => x.key === MAG || x.key === MEPHIT)) {
      t.set((s) => { s.units[u.id].at = 'in'; s.units[u.id].av = 0; });
      t.ops('A1', [{ op: 'damage', to: '$x', roll: '4', type: 'ice' }], { x: u.id });
      expect(t.s.units[u.id].hp).toBe(u.hpMax);
    }
  });
  it('mon.frost-bailiff-magistrate.vulnerable (13783) and mon.ice-mephit.vulnerable (13797): fire is doubled', () => {
    const t = scene(C6).clear(true);
    for (const u of t.s.units.filter((x) => x.key === MAG || x.key === MEPHIT)) {
      t.set((s) => { s.units[u.id].at = 'in'; s.units[u.id].av = 0; });
      t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: 'fire' }], { x: u.id });
      expect(u.hpMax - t.s.units[u.id].hp).toBe(6);
    }
  });
});

describe(`scn.pale-city-6: the Magistrate's items and endings`, () => {
  const roles = (t: Scene, a: string, b: string): Scene => t.set((s) => { s.scen.roles = [a, b]; });
  it(`scn.pale-city-6.claiming-the-magistrates-items (13803): both drop where the Magistrate fell, each picked up for 1 AP, one at a time, and worth 5 x (2 + 4 x APL)`, () => {
    const t = scene(C6, { size: 2, lvl: 3 }).clear();
    expect(t.s.objs.some((o) => o.kind === 'relic')).toBe(false);
    const at = t.u('magistrate').sq;
    t.fell('magistrate', 'A1');
    expect([t.obj('shard').sq, t.obj('staff').sq]).toEqual([at, at]);
    expect([t.obj('shard').cv, t.obj('staff').cv]).toEqual([70, 70]);
    t.put('A1', at).start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('shard'));
    expect([t.obj('shard').held, t.obj('staff').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), -1, 1]);
  });
  it(`scn.pale-city-6 (13760): solo, either item and half the party is the victory, with no bonus`, () => {
    const t = scene(C6, { size: 2 }).clear().fell('magistrate', 'A1').use('A1', 'staff');
    t.end().leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, coins: [18 + 30, 0] });
    expect(scene(C6, { size: 2 }).clear().fell('magistrate', 'A1').leave('A1').leave('A2').end_).toMatchObject({ grade: 'withdrawal' });
    expect(scene(C6).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it(`scn.pale-city-6 (13805): competitive, a Hero may leave with an item or without (X1)`, () => {
    const t = scene(C6, { mode: 'pvpve' }).clear();
    expect(EXITS.of(t.s, t.u('A1'))!.cells).toEqual(t.s.map.zones.x);
    t.fell('magistrate', 'A1').use('B1', 'shard').end().leave('B1');
    expect(t.u('B1').at).toBe('escaped');
  });
  it(`scn.pale-city-6 (13807, 13809): it ends at the end of the round, and the only party with its item wins and gains 2 x (2 + 4 x APL) more`, () => {
    const t = roles(scene(C6, { mode: 'pvpve' }).clear(), 'Shard Seekers', 'Bounty Hunters');
    t.fell('magistrate', 'A1').use('B1', 'staff').end().leave('B1');
    t.ops('A1', [{ op: 'coins', n: 500, kind: 'loot' }]);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 1, coins: [518, 42] });
  });
  it(`scn.pale-city-6 (13810): both with their items, the higher Coin Value wins`, () => {
    const t = roles(scene(C6, { mode: 'pvpve' }).clear(), 'Shard Seekers', 'Bounty Hunters');
    t.fell('magistrate', 'A1').use('A1', 'shard').end().use('B1', 'staff').end().leave('A1').leave('B1');
    t.ops('A2', [{ op: 'coins', n: 1, kind: 'loot' }]).round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [49, 30] });
  });
  it(`scn.pale-city-6 (13811): neither with its own item, the most Coin Value wins, and Monster CV breaks a tie`, () => {
    const t = roles(scene(C6, { mode: 'pvpve' }).clear(), 'Shard Seekers', 'Bounty Hunters');
    // B carries off the Shard, which is not theirs.
    t.fell('magistrate', 'A1').use('B1', 'shard').end().leave('B1').until(9);
    expect(t.end_).toMatchObject({ winner: 1, coins: [18, 30] });
    const u = roles(scene(C6, { mode: 'pvpve' }).clear(), 'Shard Seekers', 'Bounty Hunters').until(9);
    expect(u.end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  everySize('scn.pale-city-6');
});

describe('the Ice Mephit', () => {
  const court = (rows: string[], who: Record<string, unknown>) => table({ rows, who } as never);
  it('mon.ice-mephit.frost-claws (13797): 1d6 ice', () => {
    const t = court(['MA'], { M: { m: MEPHIT }, A: plain });
    t.dice([6, 4]).start('M');
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    expect([20 - hp(t, 'A'), t.left]).toEqual([4, 0]);
  });
  it('mon.ice-mephit.small (13797): Small, with its universal rule', () => {
    const t = court(['MA'], { M: { m: MEPHIT }, A: plain });
    expect(t.u('M').sz).toBe(0);
    expect(t.u('M').rules.map((r) => r.r)).toContain('sa.small');
  });
});

describe('further limits', () => {
  const court = (rows: string[], who: Record<string, unknown>) => table({ rows, who } as never);
  const SUMMON = 'mon.frost-bailiff-magistrate.summon-ice-mephit';
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): at most 4 at once, and 6 in the adventure', () => {
    const t = court(['M..........A', '............', '............', '............'], { M: { m: MAG }, A: { ...plain, hp: 500 } });
    t.set((s) => { s.units[t.id('M')].x = { walled: 1 }; });
    const all = () => t.s.units.filter((u) => u.key === MEPHIT);
    const turn = () => { t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; s.units[t.id('M')].used = {}; }); t.start('M'); if (t.s.ask?.point === 'act') t.end(); };
    for (let i = 0; i < 4; i++) turn();
    expect(all()).toHaveLength(4);
    turn();
    expect(all()).toHaveLength(4);
    for (let n = 0; n < 4; n++) { t.set((s) => { for (const u of s.units) if (u.key === MEPHIT) { u.at = 'dead'; u.hp = 0; } }); turn(); }
    expect(all()).toHaveLength(6);
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): the wall stands between the Magistrate and the enemy', () => {
    const t = court(['............', '.M........A.', '............', '............', '............', '............', '............'], { M: { m: MAG }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } } });
    t.set((s) => { s.units[t.id('M')].mon!.spent[SUMMON] = true; });
    t.start('M').end();
    const o = t.s.objs.find((x) => x.key === 'icewall')!, body = t.s.units.find((u) => u.x?.obj === o.id)!;
    t.start('A');
    expect(t.no('attack:0', 'M')).toMatch(/Blocking/);
    expect(t.no('attack:0', body.id)).toBeNull();
  });
  it('mon.ice-mephit.death-burst (13797): a diagonal neighbour is within 1" (2.6, owner)', () => {
    const s = scene(C6, { rec: { A1: { items: [] } } }).clear(true), m = s.s.units.find((u) => u.key === MEPHIT)!, w = s.s.map.w;
    s.set((st) => { st.units[m.id].at = 'in'; st.units[m.id].hp = 1; });
    s.put('A1', m.sq + w + 1);
    const before = hp(s, 'A1');
    expect(s.gap('A1', m.sq)).toBeGreaterThan(1);
    s.ops('A2', [{ op: 'damage', to: '$x', roll: '9', type: 'fire' }], { x: m.id });
    expect([s.s.units[m.id].at, hp(s, 'A1') < before]).toEqual(['dead', true]);
  });
  it(`scn.pale-city-5.wyrms-lair-effects (13721): in Round 2 the winner of the Setup Roll-off chooses, and picks the frozen ground`, () => {
    const t = scene(C5, { mode: 'pvpve', size: 2 }).clear(true);
    t.set((s) => { s.round = 2; });
    t.say('Flash Freeze').fire('roundEnd');
    const winner = Number(t.s.scen.winner);
    expect(t.asked.find((q) => q.title.includes('which effect'))!.side).toBe(winner);
    const q = t.asked.find((x) => x.title.includes('centre'))!;
    expect(q.side).toBe(winner);
    const zone = t.s.zones.find((z) => z.name === 'Flash Freeze')!;
    expect(zone.cells).toHaveLength(9);
    // 13724: only ground that is not already Slippery.
    const lair = t.cells('lair');
    expect(q.options.every((o) => !lair.includes(o.sq!))).toBe(true);
  });
  it(`scn.pale-city-5 (13735): the rival goes from the Wyrm to the Hoard`, () => {
    const t = scene(C5, { mode: 'pvpve' }).clear(), goals = () => t.j.def.goals!(t.j, 1).map((g) => g.k);
    expect(goals()).toContain('kill');
    t.fell('wyrm', 'A1');
    expect(goals()).not.toContain('kill');
    expect(t.j.def.goals!(t.j, 1)).toContainEqual(expect.objectContaining({ k: 'use', obj: t.obj('hoard').id }));
  });
  it(`scn.pale-city-6 (13745): the rival goes from the Magistrate to the items`, () => {
    const t = scene(C6, { mode: 'pvpve' }).clear();
    expect(t.j.def.goals!(t.j, 0)).toContainEqual(expect.objectContaining({ k: 'kill', u: t.id('magistrate') }));
    t.fell('magistrate', 'A1').use('A1', 'shard');
    expect(t.j.def.goals!(t.j, 0)).toContainEqual(expect.objectContaining({ k: 'exit', who: t.id('A1') }));
    expect(t.j.def.goals!(t.j, 1)).toContainEqual(expect.objectContaining({ k: 'deny', u: t.id('A1') }));
  });
});
