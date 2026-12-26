// The audit of The Ice Wyrm's Hoard (13663) and The Icebound Court (13739).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { T } from '../../src/scenarios/data.ts';
import { TAG } from '../../src/engine/types.ts';
import { soundness } from '../../tools/invariants.ts';

const C5 = 'scn.pale-city-5', C6 = 'scn.pale-city-6', MAG = 'mon.frost-bailiff-magistrate', MEPHIT = 'mon.ice-mephit', SUMMON = `${MAG}.summon-ice-mephit`, WALL = `${MAG}.wall-of-ice`;
beforeAll(async () => {
  await load('scn-pale-city-3', 'monsters-basic', 'monsters-9');
  C.addRule('fx.audit.noice', 'fx.audit.noice', { name: 'No Ice', mods: [{ q: 'immune', v: 'ice' }] });
  C.addRule('fx.audit.calm', 'fx.audit.calm', { name: 'Calm', mods: [{ q: 'noAttack' }, { q: 'noMove' }] });
  C.addRule('fx.audit.all', 'fx.audit.all', { name: 'All', mods: [{ q: 'resist', v: 'all' }] });
});
const plain = { plain: [0, 0, 0, 0] };
const bow = { plain: [0, 0, 0, 0], hp: 90, rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } };
const hp = (t: Table | Scene, who: string) => t.u(who).hp;
const court = (rows: string[], who: Record<string, unknown>) => table({ rows, who } as never);
const spend = (t: Table, ...ids: string[]) => t.set((s) => { for (const i of ids) i === WALL ? ((s.units[t.id('M')].x ??= {}).walled = 1) : (s.units[t.id('M')].mon!.spent[i] = true); });
const wallOf = (t: Table | Scene) => t.s.objs.find((o) => o.key === 'icewall' && !o.gone);
const bare = Object.fromEntries(['A', 'B'].flatMap((p) => [1, 2, 3, 4].map((i) => [`${p}${i}`, { items: [] }])));

describe('Scenario 5', () => {
  it('scn.pale-city-5 (13683, 13712): Slippery lair about the Wyrm, several Blocking pillars, and a Resting Group by a Chest, on many boards', () => {
    for (let seed = 1; seed <= 8; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(C5, { seed, mode, size: 2 }), m = t.s.map, lair = t.cells('lair');
      expect(lair.filter((q) => m.tags[q] & TAG.slippery).length).toBeGreaterThan(90);
      expect(new Set(m.features.filter((f) => /pillar/i.test(f.name)).map((f) => f.id)).size).toBeGreaterThanOrEqual(2);
      expect(Math.min(t.gap('g2', 'c1'), t.gap('g2', 'c2'))).toBeLessThanOrEqual(3);
      const w = m.w, c = t.cells('wyr'), x = c.map((q) => q % w), y = c.map((q) => Math.floor(q / w));
      expect([Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]).toEqual([17, 18, 17, 18]);
      for (const h of [...t.j.heroes(0), ...(mode === 'pvpve' ? t.j.heroes(1) : [])]) { const hx = h.sq % w, hy = Math.floor(h.sq / w); expect(Math.min(hx, hy, 35 - hx, 35 - hy)).toBeLessThan(6); }
    }
  });
  it('scn.pale-city-5 (13733): the party with the larger share of the damage gains the Coins, not the one that struck last', () => {
    const t = scene(C5, { mode: 'pvpve' }).clear();
    const all = hp(t, 'wyrm'), most = Math.floor(all / 2) + 1;
    t.hurt('wyrm', 'B1', most).fell('wyrm', 'A1');
    // The Wyrm's CV is 4 x 6 for A, and 3 x 6 go to B.
    expect(t.until(9).end_).toMatchObject({ winner: 0, coins: [24, 18] });
  });
  it('scn.pale-city-5 (13679): with four Heroes the Hoard and one of them is not enough, and the second completes it', () => {
    const t = scene(C5, { size: 4 }).clear().fell('wyrm', 'A1').use('A1', 'hoard', 'act.loot').end().leave('A1');
    expect(t.end_).toBeNull();
    expect(t.leave('A2').end_).toMatchObject({ winner: 0 });
  });
  it('scn.pale-city-5.looting-the-hoard (13726): only when adjacent, only once, and a fallen bearer leaves it for a friend', () => {
    const t = scene(C5, { size: 2, lvl: 5 }).clear().fell('wyrm', 'A1');
    const far = t.s.map.zones.A[0];
    t.put('A1', far).start('A1');
    expect(t.no(t.way('hoard'))).not.toBeNull();
    t.end().put('A1', 'hoard').start('A1').set((s) => { s.units[t.id('A1')].ap = 3; }).act(t.way('hoard', 'act.loot')).end();
    const pile = t.s.objs.find((o) => o.kind === 'loot' && o.name === 'Central Hoard Pile')!;
    expect(t.obj('hoard').gone).toBeTruthy();
    t.fell('A1', '');
    expect(t.s.objs[pile.id]).toMatchObject({ held: -1 });
    expect(t.s.objs[pile.id].gone).toBeFalsy();
    t.use('A2', t.s.objs[pile.id].key);
    expect(t.s.objs[pile.id].held).toBe(t.id('A2'));
  });
  it('scn.pale-city-5.looting-the-hoard (13685): the Potion is one Tier below the treasure, and never below Tier 1', () => {
    for (const lvl of [1, 5, 9]) for (let seed = 1; seed <= 4; seed++) {
      const t = scene(C5, { size: 1, lvl, seed }).clear().fell('wyrm', 'A1');
      t.set((s) => { s.units[t.id('A1')].luck = 0; }).use('A1', 'hoard', 'act.loot');
      // Treasure Tiers at APL 1, 5, and 9 are 1, 3, and 5.
      const low = { 1: 1, 5: 2, 9: 4 }[lvl]!, list = T.tables.get(`tier-${low}-potions`)!.entries.map((x: unknown) => (x as { item?: { e: string } }).item?.e);
      expect((t.s.objs.find((o) => o.kind === 'loot' && !o.gone)!.x!.items as { e: string }[]).some((i) => list.includes(i.e))).toBe(true);
    }
  });
  it('scn.pale-city-5.wyrms-lair-effects (13722): one die for each of two Heroes, AV counts, and never the same Hero twice', () => {
    const t = scene(C5, { mode: 'pvpve', size: 2, rec: bare }).clear(true);
    const me = t.s.scen.winner ? 'A' : 'B', foe = me === 'A' ? 'B' : 'A';
    t.set((s) => { s.round = 3; for (const u of s.units) { u.av = 0; u.rules = []; } s.units[t.id(`${foe}1`)].av = 2; });
    const b = [1, 2].map((i) => hp(t, `${foe}${i}`)), own = [1, 2].map((i) => hp(t, `${me}${i}`));
    // Three are rolled, and two are there: both, once each.
    t.dice([3, 3, 'Icicles'], [4, 4], [4, 4]).say('Falling Icicles').fire('roundEnd');
    expect([1, 2].map((i) => b[i - 1] - hp(t, `${foe}${i}`))).toEqual([2, 4]);
    expect([1, 2].map((i) => hp(t, `${me}${i}`))).toEqual(own);
    expect(t.left).toBe(0);
  });
  it('scn.pale-city-5.wyrms-lair-effects (13724): frozen ground is Slippery, and cannot be frozen again while it is', () => {
    const t = scene(C5, { mode: 'pvpve', size: 1 }).clear(true);
    t.say('Flash Freeze').fire('roundEnd');
    const first = t.s.zones.find((z) => z.name === 'Flash Freeze')!.cells, n = t.asked.length;
    t.say('Flash Freeze').fire('roundEnd');
    const q = t.asked.slice(n).find((x) => x.title.includes('centre'))!;
    expect(q.options.some((o) => first.includes(o.sq!))).toBe(false);
  });
});

describe('Scenario 6', () => {
  it('scn.pale-city-6 (13764, 13785, 13787): Slippery ground, Bodyguards within 2" on every board, and a Resting Group outside the throne chamber', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(C6, { seed, mode: 'pvpve', size: 1, lvl: 9 }), m = t.s.map, chamber = t.cells('tc');
      expect(chamber.filter((q) => m.type[q] < 2).every((q) => m.tags[q] & TAG.slippery)).toBe(true);
      expect(t.s.units.filter((u) => u.key === MEPHIT).map((u) => t.gap(u.sq, 'magistrate') <= 2)).toEqual([true, true, true, true]);
      expect(t.cells('g1').some((q) => chamber.includes(q))).toBe(false);
      expect(t.cells('thr')).toContain(t.u('magistrate').sq);
    }
  });
  it('scn.pale-city-6 (13743): the 1d2 decides, and both faces occur', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(C6, { mode: 'pvpve', seed }), rolls = t.laid.filter((e) => e.t === 'roll' && Number(e.d ?? e.die) === 2), first = (t.s.scen.roles as string[])[Number(t.s.scen.winner)] === 'Shard Seekers';
      const face = rolls.map((e) => Number(e.r)).at(0);
      expect(face === 1 || face === 2).toBe(true);
      expect(first).toBe(face === 1);
      seen.add(face!);
    }
    expect(seen.size).toBe(2);
  });
  it('scn.pale-city-6 (13809): the other party\'s item brings its worth and no victory, and the bonus goes to its owner alone', () => {
    const t = scene(C6, { mode: 'pvpve', size: 2 }).clear();
    t.set((s) => { s.scen.roles = ['Shard Seekers', 'Bounty Hunters']; });
    // A takes the Staff, which is B's, and B nothing: nobody has a designated item, so it goes on.
    t.fell('magistrate', 'A1').use('A1', 'staff').end().leave('A1').round();
    expect(t.end_).toBeNull();
    // A then brings the Shard: it is theirs, so 18 + 30 + 30 + 12.
    t.use('A2', 'shard').end().leave('A2').round();
    expect(t.end_).toMatchObject({ winner: 0, coins: [90, 0] });
  });
  it('scn.pale-city-6.claiming-the-magistrates-items (13803): from beside the space, one Interact for each, and a rival may have the other', () => {
    const t = scene(C6, { mode: 'pvpve', size: 1 }).clear(true);
    t.set((s) => { s.units[t.id('magistrate')].at = 'in'; });
    const at = t.u('magistrate').sq, w = t.s.map.w;
    t.fell('magistrate', 'A1').put('A1', at + 1).put('B1', at + w).start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('shard')).act(t.way('staff'));
    expect([ap - t.u('A1').ap, t.obj('shard').held, t.obj('staff').held]).toEqual([2, t.id('A1'), t.id('A1')]);
    const u = scene(C6, { mode: 'pvpve', size: 1 }).clear().fell('magistrate', 'A1');
    u.put('A1', u.s.map.zones.A[0]).start('A1');
    expect(u.no(u.way('shard'))).not.toBeNull();
    u.end().use('A1', 'shard').end().use('B1', 'staff');
    expect([u.obj('shard').held, u.obj('staff').held]).toEqual([u.id('A1'), u.id('B1')]);
  });
  it('scn.pale-city-6.frigid-sanctum (13799): AV is no help, Resistant to all is spared, Monsters suffer, and a Knocked Out Hero marks a Wound (1791)', () => {
    const x = court(['A.....W.....R......K.C'], { A: { ...plain, av: 5 }, W: { m: 'mon.dire-wolf' }, R: { ...plain, rules: ['fx.audit.all'] }, K: plain, C: plain });
    x.set((s) => { s.global.push({ r: `${C6}.frigid-sanctum`, id: s.nextId++, own: -1 }); });
    x.run((g) => { g.push('lose', { u: x.id('K'), n: 20, src: -1 }); });
    const wolf = hp(x, 'W'), wounds = x.u('K').wounds;
    expect(hp(x, 'K')).toBe(0);
    x.round();
    expect([hp(x, 'A'), wolf - hp(x, 'W'), hp(x, 'R'), hp(x, 'C'), x.u('K').wounds - wounds]).toEqual([19, 1, 20, 19, 1]);
  });
});

describe('the Magistrate', () => {
  it('mon.frost-bailiff-magistrate.icicle-bolt (13775): APL/2 at APL 5 is 2, and AV does not reduce ice', () => {
    const t = scene(C6, { size: 1, lvl: 5, rec: bare }).clear(true), m = t.id('magistrate');
    t.set((s) => { s.units[m].at = 'in'; s.units[m].x = { ...s.units[m].x, walled: 1 }; s.units[m].mon!.spent[SUMMON] = true; s.units[t.id('A1')].av = 4; s.units[t.id('A1')].rules = []; });
    t.put('A1', t.u('magistrate').sq + 3);
    const b = hp(t, 'A1');
    t.dice([6, 1, 'Recharge'], [8, 3]).start('magistrate');
    expect([b - hp(t, 'A1'), t.left]).toEqual([5, 0]);
  });
  it('mon.frost-bailiff-magistrate.frozen-touch (13776): no damage, no Check', () => {
    const t = court(['MA'], { M: { m: MAG }, A: { ...plain, rules: ['fx.audit.noice'] } });
    spend(t, SUMMON, WALL);
    t.dice([6, 1, 'Recharge'], [6, 4, 'Frozen']).start('M');
    expect([hp(t, 'A'), t.left, t.u('A').cond.length]).toEqual([20, 0, 0]);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): with 4 there the ability is not used, so it is ready when one falls', () => {
    const t = court(['M...........A', '.............', '.............', '.............'], { M: { m: MAG }, A: { ...plain, hp: 900 } });
    spend(t, WALL);
    const all = () => t.s.units.filter((u) => u.key === MEPHIT && u.at === 'in');
    for (let i = 0; i < 4; i++) { t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; s.units[t.id('M')].used = {}; }); t.start('M'); if (t.s.ask?.point === 'act') t.end(); }
    expect(all()).toHaveLength(4);
    t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; s.units[t.id('M')].used = {}; });
    t.start('M');
    expect(all()).toHaveLength(4);
    expect(t.u('M').mon!.spent[SUMMON]).toBeFalsy();
    t.set((s) => { const u = s.units[all()[0].id]; u.at = 'dead'; u.hp = 0; });
    t.start('M');
    expect(all()).toHaveLength(4);
    expect(t.s.units.filter((u) => u.key === MEPHIT)).toHaveLength(5);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): it comes within 3" of the Magistrate and leaves the Bodyguards out of the count', () => {
    const t = court(['A..............M', '.........bcde...', '................', '................'], { M: { m: MAG }, A: { ...plain, hp: 900 }, b: { m: MEPHIT }, c: { m: MEPHIT }, d: { m: MEPHIT }, e: { m: MEPHIT } });
    const old = t.s.units.filter((u) => u.key === MEPHIT).length, at = t.u('M').sq, w = t.s.map.w;
    spend(t, WALL);
    t.start('M');
    const l = t.s.units.filter((u) => u.key === MEPHIT);
    expect(l).toHaveLength(old + 1);
    const p = t.evs('placed').length ? l.at(-1)!.sq : l.at(-1)!.sq, dx = Math.max(0, Math.abs(p % w - at % w)), dy = Math.abs(Math.floor(p / w) - Math.floor(at / w));
    expect(Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2)).toBeLessThanOrEqual(3);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): a summoned Mephit keeps its printed 2c (11035: a scenario-specific Monster retains their printed CV), and the Bodyguards stand in another Group', () => {
    const t = scene(C6, { mode: 'pvpve', size: 1, lvl: 1 }).clear(), old = t.s.units.filter((u) => u.key === MEPHIT).map((u) => u.id);
    t.set((s) => { s.units[t.id('magistrate')].x = { ...s.units[t.id('magistrate')].x, walled: 1 }; });
    t.start('magistrate');
    const u = t.s.units.find((x) => x.key === MEPHIT && !old.includes(x.id))!;
    expect(u.group).not.toBe(t.u('magistrate').group);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '9', type: 'fire' }], { x: u.id });
    expect([t.s.units[u.id].at, t.coins(0)]).toEqual(['dead', 2]);
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): it cuts off the two enemies of one side, not the one of the other, and has one end beside its maker', () => {
    const t = court(['..................', '..................', '..................', '...............B..', 'A.......M.........', '...............C..', '..................', '..................', '..................'], { M: { m: MAG }, A: bow, B: bow, C: bow });
    spend(t, SUMMON);
    const m0 = t.u('M').sq, w = t.s.map.w;
    t.start('M').end();
    const o = wallOf(t)!, near = (q: number) => Math.max(Math.abs(q % w - m0 % w), Math.abs(Math.floor(q / w) - Math.floor(m0 / w)));
    expect(o.cells).toHaveLength(6);
    expect(Math.min(near(o.cells![0]), near(o.cells!.at(-1)!))).toBe(1);
    expect(o.cells!.every((q) => t.s.units.every((u) => u.x?.obj === o.id || u.sq !== q))).toBe(true);
    // Every one of those cells is Blocking for all.
    t.set((s) => { s.units[t.id('M')].sq = m0; });
    t.start('B'); expect(t.no('attack:0', 'M')).toMatch(/Blocking/); t.end();
    t.start('C'); expect(t.no('attack:0', 'M')).toMatch(/Blocking/); t.end();
    t.start('A'); expect(t.no('attack:0', 'M')).toBeNull();
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): it fails every Check without a die, AV 2 counts against blunt, and it is gone with its body at 0 HP', () => {
    const t = scene(C6, { size: 1, rec: bare }).clear(true), m = t.id('magistrate');
    t.set((s) => { s.units[m].at = 'in'; s.units[m].mon!.spent[SUMMON] = true; });
    t.start('magistrate');
    const o = wallOf(t)!, body = t.s.units.find((u) => u.x?.obj === o.id)!.id;
    expect(o.cells!.every((q) => t.s.map.type[q] < 2)).toBe(true);
    const n = t.evs('roll').length;
    t.ops('A1', [{ op: 'check', who: '$x', ab: 'DEX', pass: [], fail: [{ op: 'damage', to: '$x', roll: '10', type: 'blunt' }] }], { x: body });
    expect(t.evs('roll').length).toBe(n);
    expect(t.s.units[body].hp).toBe(7);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '8', type: 'blunt' }], { x: body });
    expect(t.s.units[body].hp).toBe(1);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: 'blunt' }], { x: body });
    expect([!!t.s.objs[o.id].gone, t.s.units[body].at === 'in']).toEqual([true, false]);
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): no legal placement, no wall', () => {
    const t = court(['#######', '#M...A#', '#######'], { M: { m: MAG }, A: { ...plain, hp: 90 } });
    spend(t, SUMMON);
    t.start('M');
    expect(t.s.objs.filter((o) => o.key === 'icewall').map((o) => o.cells)).toEqual([]);
  });
  it('scn.pale-city-6.shattering-ice-walls (13801): measured from every square of the real wall, 1" and no diagonal, one die for all (R-267)', () => {
    const x = scene(C6, { mode: 'pvpve', size: 2, rec: bare }).clear(true), w = x.s.map.w, open = (q: number) => x.s.map.type[q] === 0;
    // A free block of 9 x 4 squares.
    let at = -1;
    for (let q = w; at < 0 && q < w * (x.s.map.h - 5); q++) if (q % w > 1 && q % w < w - 10 && [0, 1, 2, 3].every((dy) => [...Array(9).keys()].every((dx) => open(q + dy * w + dx)))) at = q;
    const cells = [1, 2, 3, 4, 5, 6].map((i) => at + w + i);
    x.set((s) => { for (const u of s.units) { u.av = 0; if (u.kind === 'hero') u.rules = []; } });
    x.ops('', [{ op: 'object', how: 'place', at: '$wall', kind: 'wall', key: 'icewall', name: 'Wall of Ice', hp: 15, av: 2, terrain: { type: 3, h: 3 }, rule: `${C6}.shattering-ice-walls` } as never], { wall: cells, wallCells: cells });
    const o = wallOf(x)!;
    expect(o.cells).toHaveLength(6);
    // Beside the far end, beside the middle, diagonal to the end, and 2 squares off.
    x.put('A1', at + w + 7).put('A2', at + 2 * w + 3).put('B1', at + 2 * w + 7).put('B2', at + 3 * w + 5);
    const who = ['A1', 'A2', 'B1', 'B2'], b = who.map((u) => hp(x, u)), body = x.s.units.find((u) => u.x?.obj === o.id)!.id;
    x.dice([4, 4]).ops('B2', [{ op: 'damage', to: '$x', roll: '20', type: 'fire' }], { x: body });
    expect(who.map((u, i) => b[i] - hp(x, u)).sort()).toEqual([0, 0, 4, 4]);
    expect([b[2] - hp(x, 'B1'), b[3] - hp(x, 'B2'), x.left]).toEqual([0, 0, 0]);
  });
  it('mon.frost-bailiff-magistrate.immune (13782) and .vulnerable (13783): ice is nothing and fire is doubled, with their AV on', () => {
    const t = court(['M.A'], { M: { m: MAG }, A: plain }), b = hp(t, 'M');
    const hit = (type: string) => { const k = `fx.audit.h${type}`; C.addRule(k, k, { name: k, on: [{ at: 'roundEnd', do: [{ op: 'damage', to: `enemies(self, 9)`, roll: '2', type }] }] } as never); t.set((s) => { s.units[t.id('A')].rules = [{ r: k, id: s.nextId++, own: t.id('A') }] as never; }); t.round(); };
    hit('ice'); expect(b - hp(t, 'M')).toBe(0);
    hit('fire'); expect(b - hp(t, 'M')).toBe(4);
  });
});

describe('the Ice Mephit', () => {
  it('mon.ice-mephit.death-burst (13797): friend and foe within 1", a die for each, and Mephits are Immune', () => {
    const t = court(['.W.', 'AEF', '..B'], { E: { m: MEPHIT }, W: { m: 'mon.dire-wolf' }, F: { m: MEPHIT }, A: { ...plain, av: 3 }, B: plain }), w = hp(t, 'W');
    t.dice([4, 4], [4, 4], [4, 4]);
    t.run((g) => { g.push('lose', { u: t.id('E'), n: 99, src: -1 }); });
    expect([20 - hp(t, 'A'), 20 - hp(t, 'B'), w - hp(t, 'W'), hp(t, 'F')]).toEqual([4, 0, 4, 8]);
  });
  it('mon.ice-mephit.frost-claws (13797): melee only, ice that AV does not reduce, and no APL', () => {
    const t = court(['EA'], { E: { m: MEPHIT }, A: { ...plain, av: 4 } });
    t.set((s) => { s.apl = 6; });
    t.dice([6, 5]).start('E');
    expect([20 - hp(t, 'A'), t.left]).toEqual([5, 0]);
  });
  it('mon.ice-mephit (13797): it flies 6", and a scenario Mephit is worth 2c to whoever defeats it', () => {
    const t = scene(C6, { mode: 'pvpve', size: 1 }).clear();
    const u = t.s.units.find((x) => x.key === MEPHIT)!;
    t.ops('B1', [{ op: 'damage', to: '$x', roll: '9', type: 'fire' }], { x: u.id });
    expect([t.s.units[u.id].at, t.coins(1)]).toEqual(['dead', 2]);
  });
});

describe('the closer', () => {
  const mephits = (t: Table) => t.s.units.filter((u) => u.key === MEPHIT && u.at === 'in');
  const kill = (t: Table, id: number) => t.run((g) => { g.push('lose', { u: id, n: 99, src: -1 }); });
  /** A whole activation of the Magistrate in a new round. */
  const next = (t: Table) => { t.set((s) => { s.units[t.id('M')].used = {}; s.units[t.id('M')].acted = false; s.round++; }); t.start('M'); if (t.s.ask?.point === 'act') t.end(); };
  const far = { ...plain, hp: 900 };
  const recharge = (t: Table) => t.evs('roll').filter((e) => String(e.why ?? '').includes('Recharge')).length;

  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): Recharge 5-6, so a 4 leaves it spent and a 5 brings one', () => {
    const t = court(['M...........A', '.............', '.............', '.............'], { M: { m: MAG, rules: ['fx.audit.calm'] }, A: far });
    spend(t, WALL);
    next(t);
    expect([mephits(t).length, !!t.u('M').mon!.spent[SUMMON]]).toEqual([1, true]);
    t.dice([6, 4, 'Recharge']); next(t);
    expect([mephits(t).length, !!t.u('M').mon!.spent[SUMMON]]).toEqual([1, true]);
    t.dice([6, 5, 'Recharge']); next(t);
    expect([mephits(t).length, !!t.u('M').mon!.spent[SUMMON], t.left]).toEqual([2, true, 0]);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): only its own count, so with 4 Bodyguards and 3 of its own a fourth comes, and then no fifth and no Recharge die', () => {
    const t = court(['M...........A', '.............', '.............', '.........bcde'], { M: { m: MAG }, A: far, b: { m: MEPHIT }, c: { m: MEPHIT }, d: { m: MEPHIT }, e: { m: MEPHIT } });
    spend(t, WALL);
    const own = () => mephits(t).filter((u) => u.group === t.s.units.at(-1)!.group).length, n = mephits(t).length;
    for (let i = 0; i < 4; i++) { t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; }); next(t); }
    expect([mephits(t).length - n, own()]).toEqual([4, 4]);
    // Ready with 4 there: it stays ready round after round, and what is ready rolls nothing.
    t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; });
    const dice = recharge(t);
    next(t); next(t);
    expect([own(), !!t.u('M').mon!.spent[SUMMON], recharge(t) - dice]).toEqual([4, false, 0]);
    // The death of a Bodyguard makes no room under the cap, and the death of one of its own does.
    kill(t, t.id('b')); next(t);
    expect([own(), !!t.u('M').mon!.spent[SUMMON]]).toEqual([4, false]);
    kill(t, t.s.units.at(-1)!.id); next(t);
    expect([own(), !!t.u('M').mon!.spent[SUMMON]]).toEqual([4, true]);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780): six in the adventure, also when they fall one by one, and never a seventh', () => {
    const t = court(['M...........A', '.............', '.............', '.............'], { M: { m: MAG }, A: far });
    spend(t, WALL);
    const seen: number[] = [];
    for (let i = 0; i < 9; i++) {
      t.set((s) => { delete s.units[t.id('M')].mon!.spent[SUMMON]; }); next(t);
      seen.push(t.s.units.filter((u) => u.key === MEPHIT).length);
      for (const u of mephits(t)) kill(t, u.id);
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 6, 6, 6]);
  });
  it('mon.frost-bailiff-magistrate.summon-ice-mephit (13780, 7786): before the wall, in printed order, and it does not act in the Monster Phase that placed it (11035)', () => {
    const t = court(['..............', '..............', 'M............A', '..............', '..............', '..............'], { M: { m: MAG }, A: far });
    t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: t.id('M') }); });
    const l = t.last.map((e) => e.t), m = mephits(t)[0];
    expect(l.indexOf('reinforce')).toBeGreaterThanOrEqual(0);
    expect(wallOf(t)).toBeTruthy();
    expect(wallOf(t)!.cells).not.toContain(m.sq);
    expect(m.acted).toBe(true);
  });

  it('scn.pale-city-6 (13760): the panel counts one item, whichever it is, and never two of one', () => {
    for (const [first, second] of [['shard', 'staff'], ['staff', 'shard']]) {
      const t = scene(C6, { size: 4 }).clear(), line = () => t.j.def.judge.progress!(t.j).filter((x) => x.of).map((x) => [x.label, x.n, x.of]);
      expect(line()).toEqual([['The Magistrate is defeated', 0, 1], ['An item is extracted', 0, 1], ['Heroes extracted', 0, 2]]);
      t.fell('magistrate', 'A1').use('A1', first);
      // Carried is not extracted.
      expect(line()[1]).toEqual(['An item is extracted', 0, 1]);
      t.end().leave('A1');
      expect(t.end_).toBeNull();
      expect(line()).toEqual([['The Magistrate is defeated', 1, 1], ['An item is extracted', 1, 1], ['Heroes extracted', 1, 2]]);
      t.use('A2', second).end().leave('A2');
      expect(line()).toEqual([['The Magistrate is defeated', 1, 1], ['An item is extracted', 1, 1], ['Heroes extracted', 2, 2]]);
      expect(t.end_).toMatchObject({ winner: 0 });
    }
    const u = scene(C6, { size: 4 }).clear().fell('magistrate', 'A1').use('A1', 'shard');
    u.act(u.way('staff')).end().leave('A1');
    expect(u.j.def.judge.progress!(u.j)[1]).toMatchObject({ n: 1, of: 1 });
  });
  it('scn.pale-city-6 (13745): the competitive panel counts for each party its own item alone', () => {
    const t = scene(C6, { mode: 'pvpve', size: 2 }).clear();
    t.set((s) => { s.scen.roles = ['Bounty Hunters', 'Shard Seekers']; });
    const line = () => t.j.def.judge.progress!(t.j).filter((x) => x.label.includes('item')).map((x) => [x.label, x.n, x.side]);
    t.fell('magistrate', 'A1').use('A1', 'shard').end().leave('A1');
    expect(line()).toEqual([['Bounty Hunters: item extracted', 0, 0], ['Shard Seekers: item extracted', 0, 1]]);
    t.use('A2', 'staff').end().leave('A2');
    expect(line()).toEqual([['Bounty Hunters: item extracted', 1, 0], ['Shard Seekers: item extracted', 0, 1]]);
  });
  it('scn.pale-city-6 (13764, 13766, 13787, 13791): all ground is Slippery, 3 or 4 pillars and ice walls, a Chest in each side chamber, and deployment within 6" of opposite edges', () => {
    for (let seed = 1; seed <= 6; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(C6, { seed, mode, size: 2, lvl: 4 }), m = t.s.map, w = m.w, f = (re: RegExp) => m.features.filter((x) => re.test(x.name));
      expect([w, m.h]).toEqual([36, 36]);
      expect(m.type.every((x, q) => x >= 2 || !!(m.tags[q] & TAG.slippery))).toBe(true);
      const pillars = f(/^(Frozen pillar|Ice wall)$/i).length;
      expect(pillars >= 3 && pillars <= 4).toBe(true);
      const side = f(/^Side chamber$/i).map((x) => x.cells);
      expect(side).toHaveLength(2);
      const chests = t.s.objs.filter((o) => o.kind === 'chest');
      expect(chests.map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      expect(side.map((c) => chests.filter((o) => c.includes(o.sq)).length)).toEqual([1, 1]);
      const edge = (q: number) => [Math.floor(q / w), 35 - Math.floor(q / w), q % w, 35 - (q % w)];
      const zones = t.s.scen.zone as string[], far = zones.map((z) => [0, 1, 2, 3].find((i) => t.cells(z).every((q) => edge(q)[i] < 6)));
      expect(far.every((x) => x !== undefined)).toBe(true);
      if (mode === 'pvpve') expect([[0, 1], [2, 3]]).toContainEqual([...far].sort());
      for (const p of t.s.parties) for (const h of p?.heroes ?? []) expect(t.cells(zones[p!.side])).toContain(t.s.units[h].sq);
      // Without other instructions the random Group rests, and the Magistrate's is Awake with 1 + 4/3 Bodyguards.
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      const own = t.s.groups[t.u('magistrate').group - 1];
      expect([own.awake, own.units.length]).toEqual([true, 3]);
    }
  });
  it('scn.pale-city-6 (13805): an empty-handed companion stays, also after an item is out, and the way out is any open square of any edge', () => {
    const t = scene(C6, { mode: 'pvpve', size: 2 }).clear().fell('magistrate', 'A1').use('A1', 'staff').end();
    expect(() => t.leave('A2')).toThrow(/no way out/);
    const x = t.s.map.zones.x, w = 36;
    expect(new Set(x)).toEqual(new Set([...Array(36 * 36).keys()].filter((q) => [q % w, Math.floor(q / w)].some((v) => v === 0 || v === 35) && t.s.map.type[q] < 2)));
    t.leave('A1');
    expect([t.u('A1').at, t.obj('staff').x?.out ? 1 : 0]).toEqual(['escaped', 1]);
    expect(() => t.leave('A2')).toThrow(/no way out/);
  });
  it('scn.pale-city-6 (13766, 13807): a fallen bearer drops the item, and whoever carries it out then is counted, not who had it first', () => {
    const t = scene(C6, { mode: 'pvpve', size: 2 }).clear();
    t.set((s) => { s.scen.roles = ['Shard Seekers', 'Bounty Hunters']; });
    t.fell('magistrate', 'B1').use('B1', 'shard').end().fell('B1', 'A1');
    expect(t.obj('shard')).toMatchObject({ held: -1 });
    t.use('A1', 'shard').end().leave('A1');
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): its body stands in its own wall and is no fault, a Hero in that wall is one, and the wall goes at the end of the second round after', () => {
    const t = court(['..............', '..............', 'M............A', '..............', '..............', '..............'], { M: { m: MAG }, A: far });
    spend(t, SUMMON);
    t.start('M').end();
    const o = wallOf(t)!, inWall = () => soundness(t.s).filter((x) => x.includes('inside a wall')), was = t.u('A').sq;
    expect(inWall()).toEqual([]);
    const body = t.s.units.find((u) => u.x?.obj === o.id)!;
    t.set((s) => { s.units[t.id('A')].sq = o.cells!.find((q) => q !== body.sq)!; });
    expect(inWall()).toHaveLength(1);
    t.set((s) => { s.units[t.id('A')].sq = was; });
    t.round().round();
    expect(wallOf(t)).toBeTruthy();
    t.round();
    expect(wallOf(t)).toBeUndefined();
    expect(o.cells!.every((q) => t.s.map.type[q] === 0)).toBe(true);
    // Once per adventure.
    t.start('M');
    expect(wallOf(t)).toBeUndefined();
  });
});
