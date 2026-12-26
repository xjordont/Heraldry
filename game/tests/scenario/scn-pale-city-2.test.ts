// The Haunted Mausoleum (13534) and The Clockwork Menagerie (13603). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { abilityMod, addCond } from '../../src/engine/unit.ts';
import { hasLos } from '../../src/engine/space.ts';

const M = 'scn.pale-city-3', C = 'scn.pale-city-4';
beforeAll(async () => { await load('scn-pale-city-2'); });

const mag = 'Pale Court Magistrate';
const gon = (t: Scene, n: number): boolean => t.u(`gd${n}`).at === 'dead';
/** The Sarcophagus that holds an Heirloom, or not. */
const box = (t: Scene, full: boolean, skip = 0): string => t.s.objs.filter((o) => o.kind === 'sarcophagus' && !o.x?.open && (o.secret === 'Heirloom') === full)[skip].key;
/** A1 (or another) opens one with a passed STR Check, and the activation ends. */
function open(t: Scene, key: string, who = 'A1'): Scene { t.put(who, key).set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }); t.start(who); t.dice([20, 19]); t.act(t.way(key, 'open')); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; }
const named = (t: Scene, key: string) => t.s.units.filter((u) => u.key === key && u.at === 'in');
/** A square inside, or outside, the mausoleum. */
const cell = (t: Scene, inside: boolean): number => t.s.map.features.find((f) => f.id === 'hall')!.cells[inside ? 0 : 0] && (inside ? t.s.map.features.find((f) => f.id === 'hall')!.cells[14] : 2);

describe('scn.pale-city-3', () => {
  it(`scn.pale-city-3 (13556): 5 Sarcophagi over the scaled number of Heirlooms, a Chest, and one Resting Group`, () => {
    for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3], ['pvpve', 4, 3]] as const) {
      const t = scene(M, { mode, size });
      const s = t.s.objs.filter((o) => o.kind === 'sarcophagus');
      expect(s).toHaveLength(5);
      expect(s.filter((o) => o.secret === 'Heirloom'), `${mode} ${size}`).toHaveLength(n);
      expect(s.every((o) => o.known && !o.known.length)).toBe(true);
      expect(t.s.objs.filter((o) => o.kind === 'chest')).toHaveLength(1);
      const rnd = t.s.groups.filter((g) => g.x?.rnd);
      expect(rnd.every((g) => !g.awake)).toBe(true);
      // 10.6.4 with two Groups reserved: 2, 3, 4, and 4 Groups.
      expect(rnd.length).toBeLessThanOrEqual(4);
      expect(t.s.units.some((u) => u.key === 'mon.pale-court-magistrate')).toBe(false);
    }
  });
  it(`scn.pale-city-3 (13587): the parties deploy on opposite short edges, outside`, () => {
    const t = scene(M, { mode: 'pvpve', size: 2 });
    for (const [a, z] of [['A1', 'A'], ['A2', 'A'], ['B1', 'B'], ['B2', 'B']]) expect(t.s.map.zones[z === 'A' ? (t.s.map.zones.A.includes(t.u('A1').sq) ? 'A' : 'B') : (t.s.map.zones.A.includes(t.u('A1').sq) ? 'B' : 'A')]).toContain(t.u(a).sq);
  });
  it(`scn.pale-city-3.opening-sarcophagi (13591): Interact 2 AP and a STR Check; a failure leaves it shut`, () => {
    const t = scene(M).clear(), k = box(t, true);
    t.put('A1', k); t.start('A1'); const ap = t.u('A1').ap;
    t.dice([20, 1]); t.act(t.way(k, 'open'));
    expect(ap - t.u('A1').ap).toBe(2);
    expect(t.obj(k).x?.open).toBeFalsy();
    expect(t.s.units.some((u) => u.key === 'mon.restless-spirit')).toBe(false);
  });
  it(`scn.pale-city-3.opening-sarcophagi (13591): a success opens it, reveals the face, and places its Spirit; an Empty one has no Heirloom`, () => {
    const t = scene(M).clear(), e = box(t, false);
    open(t, e);
    expect(t.obj(e).name).toMatch(/empty/);
    expect(t.s.objs.filter((o) => o.kind === 'heirloom')).toHaveLength(0);
    expect(named(t, 'mon.restless-spirit')).toHaveLength(1);
    open(t, box(t, true));
    expect(t.s.objs.filter((o) => o.kind === 'heirloom')).toHaveLength(1);
  });
  it(`scn.pale-city-3.restless-spirits (13581): HP 10 + 2 x APL, AV 0, LVL 3, CV (2 + 4 x APL)/2, Engaged with the opener, hostile to all, one for each`, () => {
    for (const lvl of [1, 3]) {
      const t = scene(M, { lvl }).clear();
      open(t, box(t, true)); open(t, box(t, false), 'A2');
      const l = named(t, 'mon.restless-spirit');
      expect(l).toHaveLength(2);
      expect(l[0]).toMatchObject({ hpMax: 10 + 2 * lvl, av: 0, lvl: 3 });
      expect(l[0].mon!.cv).toBe(Math.max(1, Math.floor((2 + 4 * lvl) / 2)));
      expect(t.gap(l[0].sq, t.u('A1').sq)).toBeLessThanOrEqual(1.5);
      expect(t.s.groups[l[0].group - 1]).toMatchObject({ awake: true, hostileToAll: true });
    }
  });
  it(`mon.restless-spirit (13581): the Ice Wraith's Frost Touch, 3d8 ice, and a failed SPI Check Slows`, () => {
    const t = scene(M).clear();
    open(t, box(t, false));
    const sp = named(t, 'mon.restless-spirit')[0];
    const hp = t.u('A1').hp;
    t.dice([8, 2], [8, 3], [8, 4], [20, 1]);
    t.put('A1', sp.sq);
    t.ops(sp.name, [{ op: 'attack', who: 'self', at: '$x', nat: 'mon.ice-wraith.frost-touch' }], { x: t.id('A1') });
    expect(hp - t.u('A1').hp).toBeGreaterThan(0);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('slowed');
  });
  it(`scn.pale-city-3.claiming-heirlooms (13593): adjacent to the Heirloom, Interact 1 AP, once the Sarcophagus is open`, () => {
    const t = scene(M).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    expect(t.s.objs.some((o) => o.key === h)).toBe(false);
    open(t, k);
    t.put('A2', h); t.start('A2'); const ap = t.u('A2').ap;
    t.act(t.way(h, 'take'));
    expect(ap - t.u('A2').ap).toBe(1);
    expect(t.obj(h).held).toBe(t.id('A2'));
    // 13556: 3 x (2 + 4 x APL) Coins at APL 1.
    expect(t.obj(h).cv).toBe(18);
  });
  it(`scn.pale-city-3.desecrations-chill (13595): each crossing of the outer wall gives every Hero inside -1 SPI, to -3, not the carrier, and not those outside`, () => {
    const t = scene(M, { mode: 'pvpve', size: 2 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    for (const g of t.s.units.filter((u) => u.key === 'mon.restless-spirit' || u.key === 'mon.pale-court-magistrate')) t.set((s) => { s.units[g.id].at = 'gone'; });
    const inCell = cell(t, true), spi = (n: string): number => abilityMod(t.s, t.u(n), 'SPI'), base = ['A1', 'B1'].map(spi);
    t.put('A2', h); t.start('A2'); t.act(t.way(h, 'take')); t.end();
    t.put('A1', inCell).put('B1', inCell).put('B2', 2);
    const carry = (into: number, n: number): void => { t.put('A2', into); for (let i = 0; i < n; i++) t.run((g) => g.fire('teleported', { u: t.id('A2') })); };
    for (let i = 1; i <= 4; i++) {
      carry(inCell, 1); carry(2, 1);
      expect([spi('A1') - base[0], spi('B1') - base[1]]).toEqual([-Math.min(i, 3), -Math.min(i, 3)]);
      expect(t.u('A1').x?.chill).toBe(Math.min(i, 3));
    }
    expect(t.u('A2').x?.chill).toBeUndefined();
    expect(t.u('B2').x?.chill).toBeUndefined();
  });
  it(`scn.pale-city-3.desecrations-chill (13595): a Hero who walks out past the wall with an Heirloom chills those inside`, () => {
    const t = scene(M, { size: 2 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; });
    t.put('A2', h); t.start('A2'); t.act(t.way(h, 'take')); t.end();
    t.put('A1', t.s.map.features.find((f) => f.id === 'hall')!.cells[14]);
    const y = (t.s.map.features.find((f) => f.id === 'dw1')!.cells[0] / 36) | 0;
    t.put('A2', y * 36 + 6).set((s) => { const u = s.units[t.id('A2')]; u.ap = u.apMax; u.acted = false; s.objs.find((o) => o.key === h)!.x!.in = 1; });
    const row = (t.u('A2').sq / 36) | 0;
    expect(t.u('A2').sq % 36).toBe(6);
    t.start('A2').move(3, row);
    expect(t.u('A2').sq).toBe(row * 36 + 3);
    expect(t.u('A1').x?.chill).toBe(1);
  });
  it(`mon.pale-court-magistrate (13558): deployed Awake in the Grand Crypt when a Sarcophagus opens, once, with HP (5 x Party Size x (4 + APL))/2, AV 1 + APL/4, LVL 4 to 8, CV 3 x (2 + 4 x APL)`, () => {
    for (const [size, lvl] of [[1, 1], [4, 4]]) {
      const t = scene(M, { size, lvl }).clear();
      open(t, box(t, false)); open(t, box(t, true), 'A1');
      const l = t.s.units.filter((u) => u.key === 'mon.pale-court-magistrate');
      expect(l).toHaveLength(1);
      expect(l[0]).toMatchObject({ hpMax: Math.floor((5 * size * (4 + lvl)) / 2), av: 1 + Math.floor(lvl / 4), lvl: Math.max(4, Math.min(8, lvl + 2)) });
      expect(l[0].mon!.cv).toBe(3 * (2 + 4 * lvl));
      expect(t.s.groups[l[0].group - 1].awake).toBe(true);
      expect(t.gap(l[0].sq, 'gc')).toBeLessThanOrEqual(2);
    }
  });
  it(`mon.pale-court-magistrate (13579): not at setup; a Hero who enters the Grand Crypt brings them`, () => {
    const t = scene(M).clear();
    expect(t.s.units.some((u) => u.key === 'mon.pale-court-magistrate')).toBe(false);
    const gc = t.s.map.features.find((f) => f.id === 'gc')!.cells;
    t.put('A1', gc[0]).run((g) => g.fire('teleported', { u: t.id('A1') }));
    expect(named(t, 'mon.pale-court-magistrate')).toHaveLength(1);
  });
  const withMag = (): Scene => { const t = scene(M).clear(); open(t, box(t, false)); t.set((s) => { for (const u of s.units) if (u.key === 'mon.restless-spirit') u.at = 'gone'; }); return t; };
  /** A clear stretch of the Grand Hall: the Magistrate at one end, and A1 so many squares east. */
  function hallway(t: Scene, d: number): number {
    const hall = t.s.map.features.find((f) => f.id === 'hall')!.cells, taken = new Set(t.s.objs.map((o) => o.sq));
    for (const m of hall) {
      const row = Array.from({ length: d + 1 }, (_, i) => m + i);
      if (!row.every((q) => hall.includes(q) && !taken.has(q))) continue;
      t.put('A2', 0).set((s) => { s.units[t.id('A2')].at = 'gone'; }).put(mag, m).put('A1', m + d);
      if (t.u(mag).sq === m && t.u('A1').sq === m + d && hasLos(t.s, t.u(mag), t.u('A1'))) return m;
      t.set((s) => { s.units[t.id('A2')].at = 'in'; });
    }
    throw new Error('no clear stretch');
  }
  it(`mon.pale-court-magistrate.spectral-chains (13568): the nearest enemy within 10" is Immobilized, takes 1d4 ice each activation, and breaks free with Interact 2 AP`, () => {
    const t = withMag();
    hallway(t, 4);
    t.dice([6, 6, 'Recharge'], [1, 1, 'teleport']).free();
    t.set((s) => { for (const u of s.units) if (u.key === 'mon.pale-court-magistrate') u.used = {}; });
    t.start(mag);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('immobilized');
    const hp = t.u('A1').hp;
    t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; });
    t.dice([4, 3]); t.start('A1');
    expect(hp - t.u('A1').hp).toBe(3);
    t.free(); const ap = t.u('A1').ap;
    t.act('ability:fx.scn-pale-city-2.chains#act.break');
    expect(ap - t.u('A1').ap).toBe(2);
    expect(t.u('A1').cond.map((c) => c.c)).not.toContain('immobilized');
  });
  it(`mon.pale-court-magistrate.spectral-chains (13568): no step when the nearest enemy is held by the chains already, even with another in range`, () => {
    const t = withMag(), two = t.id('A2');
    const m = hallway(t, 6);
    t.set((s) => { s.units[two].at = 'in'; }).put('A1', m + 1).put('A2', m + 6);
    t.start(mag); if (t.s.ask?.point === 'act') t.end();
    expect(t.u('A1').cond.map((c) => c.c)).toContain('immobilized');
    t.round().put(mag, m).start(mag);
    expect(t.u('A2').cond.map((c) => c.c)).not.toContain('immobilized');
  });
  it(`mon.pale-court-magistrate.target-priority (13566): a Hero who carries an Heirloom or is opening a Sarcophagus comes first`, () => {
    const t = withMag(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    t.set((s) => { for (const u of s.units) if (u.key === 'mon.restless-spirit') u.at = 'gone'; });
    t.put('A2', h); t.start('A2'); t.act(t.way(h, 'take')); t.end();
    // Two rounds on, A1 has opened nothing lately.
    t.round().round();
    const two = t.id('A2');
    const m = hallway(t, 6);
    t.set((s) => { s.units[two].at = 'in'; }).put('A2', m + 6).put('A1', m + 1);
    t.start(mag);
    expect(t.u(mag).mon!.primary).toBe(t.id('A2'));
  });
  it(`mon.pale-court-magistrate.teleport (13577): up to 4" to the legal space nearest to the Primary Target, not when Engaged`, () => {
    const t = withMag();
    hallway(t, 8);
    t.start(mag);
    expect(t.evs('teleport')).toHaveLength(1);
    const e1 = t.evs('teleport')[0] as unknown as { from: number; sq: number };
    expect(t.gap(e1.from, e1.sq)).toBeGreaterThan(0);
    expect(t.gap(e1.from, e1.sq)).toBeLessThanOrEqual(4);
    const e = withMag(); hallway(e, 1); e.start(mag);
    expect(e.evs('teleport')).toHaveLength(0);
  });
  it(`mon.pale-court-magistrate.chill-of-the-grave (13571): Ranged 8", 1d8 + APL/2 ice, then a failed SPI Check Frightens`, () => {
    const t = withMag();
    hallway(t, 5);
    const hp = t.u('A1').hp;
    t.dice([8, 5], [20, 1]);
    t.ops(mag, [{ op: 'attack', who: 'self', at: '$x', nat: 'mon.pale-court-magistrate.chill-of-the-grave' }], { x: t.id('A1') });
    expect(hp - t.u('A1').hp).toBeGreaterThan(0);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('frightened');
    const p = withMag(); hallway(p, 5); p.dice([8, 5], [20, 19]);
    p.ops(mag, [{ op: 'attack', who: 'self', at: '$x', nat: 'mon.pale-court-magistrate.chill-of-the-grave' }], { x: p.id('A1') });
    expect(p.u('A1').cond.map((c) => c.c)).not.toContain('frightened');
  });
  it(`mon.pale-court-magistrate.incorporeal (13575): Resistant to non-magical weapon damage`, () => {
    const t = withMag();
    hallway(t, 1);
    t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; s.units[t.id(mag)].av = 0; });
    t.start('A1').act('attack:0', mag);
    const d = t.evs('damage').at(-1) as unknown as { raw: number; n: number };
    expect(d.n).toBeLessThanOrEqual(Math.ceil(d.raw / 2));
  });
  it(`mon.pale-court-magistrate.undead (13576): Immune to Frightened and Bleeding`, () => {
    const t = withMag();
    for (const c of ['frightened', 'bleeding'] as const) t.run((g) => { addCond(g, g.s.units[t.id(mag)], c, {}); });
    expect(t.u(mag).cond).toHaveLength(0);
  });
  it(`scn.pale-city-3 (13599): solo, half the Heirlooms and half the party extracted wins`, () => {
    const t = scene(M, { size: 2 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; });
    t.put('A1', h); t.start('A1'); t.act(t.way(h, 'take')); t.end();
    t.leave('A1');
    // 2 Heroes: 2 Heirlooms, so 1 is half; 1 Hero is half the party. The adventure goes on until the others are out or it ends.
    t.set((s) => { s.units[t.id('A2')].at = 'gone'; }).judge();
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it(`scn.pale-city-3 (13599): solo, lost when the rounds run out with nothing extracted`, () => {
    const t = scene(M, { size: 2 }).clear().until(9);
    expect(t.end_?.grade).toBe('catastrophe');
  });
  it(`scn.pale-city-3 (13599, 13601): competitive, the party with the higher Coin Value wins`, () => {
    const t = scene(M, { mode: 'pvpve', size: 1 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; });
    t.put('A1', h); t.start('A1'); t.act(t.way(h, 'take')); t.end();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it(`scn.pale-city-3 (13601): competitive, neither party extracts anything: a draw`, () => {
    expect(scene(M, { mode: 'pvpve', size: 1 }).clear().until(9).end_?.winner).toBe(-1);
  });
  it(`scn.pale-city-3 (13601): the Tiebreaker counts the Heirlooms that each party escaped with`, () => {
    const t = scene('scn.pale-city-3', { mode: 'pvpve', size: 1 }).clear(), k = box(t, true), h = `h${k.slice(2)}`;
    open(t, k);
    t.set((s) => { const o = s.objs.find((x) => x.key === h)!; o.gone = true; o.owner = 1; o.x = { ...o.x, out: 'core' }; });
    expect([0, 1].map((side) => t.j.def.judge.tie(t.j, side as 0 | 1))).toEqual([0, 1]);
  });
  it(`scn.pale-city-3: the goals follow the board`, () => {
    const t = scene(M).clear();
    const g = (): string[] => t.j.def.goals!(t.j, 0).map((x) => x.k);
    expect(g().filter((k) => k === 'use')).toHaveLength(6);
    open(t, box(t, true));
    expect(g()).toContain('carry');
    expect(g()).toContain('kill');
  });
});

describe('scn.pale-city-4', () => {
  const guard = (t: Scene, n: number) => t.u(`gd${n}`);
  it(`mon.clockwork-guardian (13627): 3 Awake, one Group, HP (5 x Party Size x (1 + APL))/2, AV 2 + APL/2, LVL 2 to 5, no CV`, () => {
    for (const [size, lvl] of [[1, 1], [3, 4]]) {
      const t = scene(C, { size, lvl });
      const l = [1, 2, 3].map((n) => guard(t, n));
      expect(t.s.groups).toHaveLength(1);
      expect(t.s.groups[0].awake).toBe(true);
      expect(l[0]).toMatchObject({ hpMax: Math.floor((5 * size * (1 + lvl)) / 2), av: 2 + Math.floor(lvl / 2), lvl: Math.max(2, Math.min(5, lvl)) });
      expect(l[0].mon!.cv).toBe(0);
    }
  });
  it(`scn.pale-city-4 (13645): each Guardian stands beside a Workbench, the others within 3" of the centre`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(C, { seed, mode: 'pvpve' });
      for (let n = 1; n <= 3; n++) {
        const b = t.s.map.features.find((f) => f.id === `wb${n}`);
        if (b) expect(t.gap(`gd${n}`, `wb${n}`)).toBeLessThanOrEqual(1.5);
        else expect(Math.min(...[17 * 36 + 17, 17 * 36 + 18, 18 * 36 + 17, 18 * 36 + 18].map((q) => t.gap(`gd${n}`, q)))).toBeLessThanOrEqual(3);
      }
    }
  });
  it(`scn.pale-city-4 (13625, 13649): 3 Disadvantage Chests, no Core at setup, and opposite edges`, () => {
    const t = scene(C, { mode: 'pvpve' });
    const c = t.s.objs.filter((o) => o.kind === 'chest');
    expect(c.map((o) => [o.x?.n, o.x?.mode])).toEqual(Array(3).fill([1, 'dis']));
    expect(t.s.objs.filter((o) => o.kind === 'core')).toHaveLength(0);
    expect(t.gap('A1', 'B1')).toBeGreaterThan(20);
  });
  it(`scn.pale-city-4 (13625): a looted Chest holds Tinker's Tools on a 1 of 1d4, and not otherwise`, () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 24 && seen.size < 2; seed++) {
      const t = scene(C, { seed, size: 1 }).clear(true);
      const tools = (): number => t.u('A1').items.filter((i) => i.e === 'gear.tinkers-tools').reduce((a, i) => a + i.q, 0), was = tools();
      t.put('A1', 'c1'); t.start('A1'); t.act(t.way('c1'));
      const d4 = (t.evs('roll') as unknown as { d: number; r: number; why: string }[]).filter((e) => e.d === 4 && e.why === 'Treasure Chest').at(-1)!;
      expect(tools() > was).toBe(d4.r === 1);
      seen.add(tools() > was);
    }
    expect(seen.size).toBe(2);
  });
  it(`mon.clockwork-guardian.assigned-weapon (13639): each Guardian has only the attack of their number`, () => {
    const t = scene(C);
    expect([1, 2, 3].map((n) => guard(t, n).nat)).toEqual([['mon.clockwork-guardian.metal-claw'], ['mon.clockwork-guardian.whirring-blades'], ['mon.clockwork-guardian.heavy-piston']]);
  });
  /** A1 and A2 beside a Guardian in open floor, the other Guardians away. */
  function fight(n: number): Scene {
    const t = scene(C, { size: 2, rec: { A1: { items: [] }, A2: { items: [] } } });
    t.put(`gd${n}`, 'centre');
    const g = guard(t, n).sq;
    t.put('A1', g + 1).put('A2', g - 1);
    for (const m of [1, 2, 3]) if (m !== n) t.set((s) => { s.units[t.id(`gd${m}`)].at = 'gone'; });
    return t;
  }
  const hit = (t: Scene, n: number, nat: string, who = 'A1'): void => { t.ops(`gd${n}`, [{ op: 'attack', who: 'self', at: '$x', nat: `mon.clockwork-guardian.${nat}` }], { x: t.id(who) }); };
  it(`mon.clockwork-guardian.metal-claw (13634): a Critical Hit Immobilizes, another hit does not`, () => {
    const t = fight(1); t.dice([8, 4]); hit(t, 1, 'metal-claw');
    expect(t.u('A1').cond.map((c) => c.c)).not.toContain('immobilized');
    const c = fight(1); c.dice([8, 8], [8, 1]); hit(c, 1, 'metal-claw');
    expect(c.u('A1').cond.map((x) => x.c)).toContain('immobilized');
  });
  it(`mon.clockwork-guardian.whirring-blades (13635): every Engaged enemy suffers 1d6 + APL/2`, () => {
    const t = fight(2), a = t.u('A1').hp, b = t.u('A2').hp;
    t.dice([6, 5]); hit(t, 2, 'whirring-blades');
    expect(a - t.u('A1').hp).toBeGreaterThan(0);
    expect(b - t.u('A2').hp).toBeGreaterThan(0);
  });
  it(`mon.clockwork-guardian.heavy-piston (13636): a failed STR Check pushes 2" away, a passed one does not`, () => {
    for (const [d, moved] of [[1, 2], [20, 0]]) {
      const t = fight(3), was = t.u('A1').sq;
      t.dice([8, 6], [20, d], [2, 1, 'direction']); hit(t, 3, 'heavy-piston');
      expect(t.gap(was, t.u('A1').sq)).toBe(moved);
    }
  });
  it(`mon.clockwork-guardian.construct (13640), mon.clockwork-guardian.vulnerable (13641): lightning does more, and no Bleeding`, () => {
    const t = fight(1), hp = guard(t, 1).hp;
    t.ops('', [{ op: 'damage', to: '$x', roll: '4', type: 'lightning', ignoreAv: true }], { x: t.id('gd1') });
    expect(hp - guard(t, 1).hp).toBeGreaterThan(4);
    t.run((g) => { addCond(g, g.s.units[t.id('gd1')], 'bleeding', {}); });
    expect(guard(t, 1).cond.map((c) => c.c)).not.toContain('bleeding');
  });
  /** What Guardian `n` rolled for Erratic Programming. */
  const rolled = (t: Scene): number => (t.evs('roll') as unknown as { r: number; why: string }[]).find((e) => e.why === 'Erratic Programming')!.r;
  /** The first seed whose roll is one of `want`. Guardian `n` cannot move, another Guardian is beside it, and the Hero is farther. */
  function wild(n: number, m: number, want: number[]): Scene {
    for (let seed = 1; seed < 60; seed++) {
      const t = scene(C, { seed, size: 1, rec: { A1: { items: [] } } });
      t.put(`gd${n}`, 'centre');
      const q = guard(t, n).sq;
      t.put(`gd${m}`, q + 1).put('A1', q - 36 * 3);
      t.run((g) => { addCond(g, g.s.units[t.id(`gd${n}`)], 'immobilized', {}); });
      t.start(`gd${n}`);
      if (want.includes(rolled(t))) return t;
    }
    throw new Error('no such roll');
  }
  it(`mon.clockwork-guardian.erratic-programming (13642): on 1 or 2 they attack the nearest combatant, even another Guardian, and the activation ends without AI`, () => {
    for (const d6 of [1, 2]) {
      const t = wild(1, 2, [d6]);
      expect(t.evs('attack').map((e) => (e as unknown as { tg: number[] }).tg)).toEqual([[t.id('gd2')]]);
      expect(t.evs('ai')).toHaveLength(0);
    }
  });
  it(`mon.clockwork-guardian.erratic-programming (13642): on 3 to 6 they use normal AI`, () => {
    for (const d6 of [3, 6]) expect(wild(1, 2, [d6]).evs('ai').length).toBeGreaterThan(0);
  });
  it(`mon.clockwork-guardian.erratic-programming (13642): the move is 1d3" in a random direction, and with no legal target the activation ends`, () => {
    const far = new Set<number>();
    for (let seed = 1; seed < 80 && far.size < 3; seed++) {
      const t = scene(C, { seed, size: 1 });
      t.put('gd1', 'centre');
      for (const n of [2, 3]) t.set((s) => { s.units[t.id(`gd${n}`)].at = 'gone'; });
      t.start('gd1');
      if (rolled(t) > 2) continue;
      const d3 = (t.evs('roll') as unknown as { d: number; r: number }[]).find((e) => e.d === 3);
      expect(d3).toBeDefined();
      const steps = t.evs('step').length;
      expect(steps).toBeLessThanOrEqual(d3!.r);
      far.add(d3!.r);
      expect(t.evs('attack')).toHaveLength(0);
      expect(t.evs('ai')).toHaveLength(0);
    }
    expect(far.size).toBe(3);
  });
  it(`mon.clockwork-guardian.whirring-blades (13635): in an erratic attack every other combatant beside them suffers it`, () => {
    const t = wild(2, 1, [1, 2]);
    expect(t.evs('damage').map((e) => (e as unknown as { u: number }).u)).toContain(t.id('gd1'));
  });
  it(`mon.clockwork-guardian.core-drop (13643): the first defeat leaves a Core worth 3 x (2 + 4 x APL) where they stood`, () => {
    const t = scene(C, { size: 1 }).clear();
    const sq = guard(t, 1).sq;
    t.fell('gd1', 'A1');
    expect(t.obj('core1')).toMatchObject({ sq, cv: 18 });
    expect(t.s.objs.filter((o) => o.kind === 'core')).toHaveLength(1);
  });
  it(`scn.pale-city-4.sparking-conduits (13653): at the end of each round, 1d4 lightning to each combatant beside one randomly chosen Conduit`, () => {
    for (const [conduit, hurt] of [[1, 3], [2, 0]]) {
      const t = scene(C, { size: 1 }).clear(true);
      t.put('A1', t.s.map.marks.sc1[0] + 1);
      t.dice([2, 1, 'first'], [4, conduit, 'Sparking'], [4, 3]).round();
      const mine = (t.evs('damage') as unknown as { u: number; raw: number; type: string }[]).filter((e) => e.u === t.id('A1'));
      expect(mine.map((e) => [e.raw, e.type])).toEqual(hurt ? [[hurt, 'lightning']] : []);
    }
  });
  /** Guardian 1 defeated beside Workbench 1, and A1 there with Lockpicks. */
  function bench(mode: 'pve' | 'pvpve' = 'pve'): Scene {
    const t = scene(C, { mode, size: 1 });
    t.clear().put('gd1', 'wb1').fell('gd1', 'A1');
    t.put('A1', 'wb1').set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.lockpicks', q: 1 }); });
    for (const n of [2, 3]) t.set((s) => { s.units[t.id(`gd${n}`)].at = 'gone'; });
    return t;
  }
  it(`scn.pale-city-4.repair-bench (13655): a success expends the Core, stands the Guardian beside the Hero with 1d6 HP, and gives the party 2 AP for 2 rounds, then hostile to all`, () => {
    const t = bench();
    t.start('A1'); const ap = t.u('A1').ap;
    t.dice([20, 19], [6, 4, 'Repair']);
    t.act(t.way('wb1', 'repair'));
    expect(ap - t.u('A1').ap).toBe(3);
    t.free();
    expect(t.obj('core1').gone).toBeTruthy();
    expect(guard(t, 1)).toMatchObject({ at: 'in', hp: 4, side: 0, kind: 'npc', ap: 0 });
    expect(t.gap('gd1', 'A1')).toBeLessThanOrEqual(1.5);
    t.end(); t.round();
    expect(guard(t, 1).ap).toBe(2);
    t.round();
    expect(guard(t, 1)).toMatchObject({ ap: 2, kind: 'npc' });
    t.round();
    expect(guard(t, 1)).toMatchObject({ kind: 'monster', side: 2 });
    expect(t.s.groups[guard(t, 1).group - 1].hostileToAll).toBe(true);
    t.fell('gd1', 'A1');
    expect(t.s.objs.filter((o) => o.key === 'core1')).toHaveLength(1);
  });
  it(`scn.pale-city-4.repair-bench (13655): a failure expends the one use, and needs tools or Lockpicks, and a Core on the floor within 3"`, () => {
    const t = bench();
    t.start('A1'); t.dice([20, 1]); t.act(t.way('wb1', 'repair')); t.free();
    expect(guard(t, 1).at).toBe('dead');
    if (t.s.ask?.point === 'act') t.end();
    t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }); t.start('A1');
    expect(t.no(t.way('wb1', 'repair'))).toBeTruthy();
    const n = bench(); n.set((s) => { s.units[n.id('A1')].items = []; }); n.start('A1');
    expect(n.no(n.way('wb1', 'repair'))).toBeTruthy();
    const c = bench(); c.set((s) => { s.objs.find((o) => o.key === 'core1')!.sq = c.s.map.zones.A[0]; }); c.start('A1');
    expect(c.no(c.way('wb1', 'repair'))).toBeTruthy();
  });
  it(`scn.pale-city-4.repair-bench (13655): Tinker's Tools serve too, a picked-up Core cannot be repaired, and a repaired Guardian is played by its party but contests nothing`, () => {
    const t = bench();
    t.set((s) => { s.units[t.id('A1')].items = [{ e: 'gear.tinkers-tools', q: 1 }]; });
    t.start('A1'); t.dice([20, 19], [6, 3, 'Repair']); t.act(t.way('wb1', 'repair')); t.free();
    if (t.s.ask?.point === 'act') t.end();
    t.round().put('A1', t.s.map.zones.A[0]);
    t.dice([6, 4, 'Erratic']).start('gd1');
    expect(t.s.ask).toMatchObject({ point: 'act', u: t.id('gd1') });
    expect(t.evs('ai')).toHaveLength(0);
    const p = bench();
    p.start('A1'); p.act(p.way('core1', 'take')); p.end();
    p.set((s) => { const u = s.units[p.id('A1')]; u.ap = u.apMax; u.acted = false; }); p.start('A1');
    expect(p.no(p.way('wb1', 'repair'))).toBeTruthy();
  });
  it(`scn.pale-city-4 (13659): solo, every Guardian defeated and 2 of 3 Cores extracted wins`, () => {
    const t = scene(C, { size: 1 }).clear();
    for (const n of [1, 2, 3]) t.fell(`gd${n}`, 'A1');
    t.put('A1', 'core1'); t.start('A1'); t.act(t.way('core1', 'take')); t.end();
    t.put('A1', 'core2'); t.start('A1'); t.act(t.way('core2', 'take')); t.end();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it(`scn.pale-city-4 (13659): solo, lost when the rounds run out`, () => {
    expect(scene(C, { size: 1 }).clear(true).until(9).end_?.grade).toBe('catastrophe');
  });
  it(`scn.pale-city-4 (13659, 13661): competitive, the higher Coin Value wins, and equal parties draw`, () => {
    const t = scene(C, { mode: 'pvpve', size: 1 }).clear();
    for (const n of [1, 2, 3]) t.fell(`gd${n}`, 'A1');
    for (const [who, k] of [['A1', 'core1'], ['A1', 'core2'], ['B1', 'core3']] as const) { t.put(who, k); t.start(who); t.act(t.way(k, 'take')); t.end(); }
    t.leave('A1'); t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 0 });
    expect(scene(C, { mode: 'pvpve', size: 1 }).clear().until(9).end_?.winner).toBe(-1);
  });
  it(`scn.pale-city-4 (13661): the Tiebreaker counts the Intact Cores that each party escaped with`, () => {
    const t = scene('scn.pale-city-4', { mode: 'pvpve', size: 1 }).clear();
    for (const n of [1, 2]) t.fell(`gd${n}`, 'A1');
    t.set((s) => { for (const o of s.objs.filter((x) => x.kind === 'core')) { o.gone = true; o.owner = 1; o.x = { ...o.x, out: 'core' }; } });
    expect([0, 1].map((side) => t.j.def.judge.tie(t.j, side as 0 | 1))).toEqual([0, 2]);
  });
  it(`scn.pale-city-4: the goals follow the board`, () => {
    const t = scene(C, { size: 1 }).clear();
    const g = (): string[] => t.j.def.goals!(t.j, 0).map((x) => x.k);
    expect(g().filter((k) => k === 'kill')).toHaveLength(3);
    t.fell('gd1', 'A1');
    expect(g()).toContain('carry');
  });
  it(`scn.pale-city-4 (13659): the adventure ends once all are down and no Core is left`, () => {
    const t = scene(C, { mode: 'pvpve', size: 1 }).clear();
    for (const n of [1, 2, 3]) t.fell(`gd${n}`, 'A1');
    expect(t.end_).toBeNull();
    for (const k of ['core1', 'core2', 'core3']) t.set((s) => { const o = s.objs.find((x) => x.key === k)!; o.gone = true; o.x = { ...o.x, out: 'core' }; o.owner = 0; });
    t.judge();
    expect(t.end_).not.toBeNull();
    expect(gon(t, 1)).toBe(true);
  });
});

everySize(M);
everySize(C);

it('scn.pale-city-3 (13550): alone, no count asks for all five Sarcophagi, and between rivals it stays', () => {
  const of = (mode: 'pve' | 'pvpve') => { const t = scene(M, { mode }); return t.j.def.judge.progress!(t.j).find((x) => x.label === 'Sarcophagi opened')!; };
  expect(of('pve')).toEqual({ label: 'Sarcophagi opened', n: 0 });
  expect(of('pvpve')).toMatchObject({ n: 0, of: 5 });
});
