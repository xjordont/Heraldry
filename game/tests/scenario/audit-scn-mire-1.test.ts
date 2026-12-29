// Independent audit of scn-mire-1: every expected value is worked out from manuscript lines 14245 to 14389.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { G2, view } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';

const M1 = 'scn.mire-1', M2 = 'scn.mire-2', SHADE = 'mon.salttides-shade';
beforeAll(async () => { await load('scn-mire-1'); });
type S = ReturnType<typeof scene>;
const has = (t: Table, who: string, c: string): any => t.u(who).cond.find((x) => (x as any).c === c);
const shade = (t: S) => t.s.units.filter((u) => u.key === SHADE);
const claim = (t: S, who: string, nat: number, dmg?: number): S => {
  t.put(who, 'reliquary').start(who);
  t.dice([20, nat], ...(dmg ? [[6, dmg] as [number, number]] : [])).act(t.way('reliquary'));
  t.free(); return t;
};

describe('audit scn.mire-1', () => {
  it('scn.mire-1.claiming-the-reliquary (14308): after a failure not again in the same activation, but by another Hero, and in the next activation', () => {
    const t = claim(scene(M1, { size: 2 }).clear(true), 'A1', 1, 2);
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no(t.way('reliquary'))).not.toBeNull();
    t.end();
    t.set((s) => { for (const i of s.parties[0]!.heroes) { s.units[i].ap = 3; s.units[i].acted = false; } });
    t.put('A2', 'reliquary').start('A2');
    expect(t.no(t.way('reliquary'))).toBeNull();
    t.end().round();
    t.start('A1');
    expect(t.no(t.way('reliquary'))).toBeNull();
  });
  it('scn.mire-1 (14291): the Shade stands adjacent to the Reliquary, not on it, for several boards', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(M1, { size: 2, seed }).clear(true), q = t.obj('reliquary').sq, w = t.s.map.w;
      // The Hero stands beside the pedestal, which stays free.
      t.put('A1', q + 1); claim(t, 'A1', 1, 1);
      if (t.u('A1').sq === q) { t.end(); }
      const x = shade(t)[0].sq, d = [Math.abs(x % w - q % w), Math.abs(Math.floor(x / w) - Math.floor(q / w))];
      expect(Math.max(...d), `seed ${seed}`).toBe(1);
    }
  });
  it('scn.mire-1 (14291): beside a free pedestal too', () => {
    const t = scene(M1, { size: 2 }).clear(true), q = t.obj('reliquary').sq;
    t.put('A1', q + 1).start('A1');
    expect(t.u('A1').sq).toBe(q + 1);
    t.dice([20, 1], [6, 1]).act(t.way('reliquary'));
    expect(shade(t)[0].sq).not.toBe(q);
    expect(t.gap(shade(t)[0].sq, q)).toBeLessThanOrEqual(1.5);
  });
  it('scn.mire-1 (14299): the marks of both Groups, the second swarm, and the pool, on many boards', () => {
    for (const size of [1, 4]) for (let seed = 1; seed <= 15; seed++) {
      const t = scene(M1, { size, seed, mode: size === 4 ? 'pvpve' : 'pve' }), at = `size ${size}, seed ${seed}`;
      const pool = t.s.scen.pool as number[], san = [...t.cells('san'), ...t.cells('entry')];
      expect(pool.length, at).toBeGreaterThan(3);
      expect(pool.some((q) => san.includes(q)), at).toBe(false);
      expect(t.s.groups.filter((g) => g.x?.patrol).length, at).toBeLessThanOrEqual(1);
      const isle = t.s.map.features.filter((f) => /^bi/.test(f.id)).flatMap((f) => f.cells);
      expect(isle, at).toContain(t.s.map.marks.g1[0]);
      const two = t.s.units.find((u) => u.x?.key === 'leech2');
      if (two) { expect(G2(t.s).tags[two.sq] & TAG.shallow, at).toBeTruthy(); expect(t.gap('leech2', 'entry'), at).toBeLessThanOrEqual(6); }
      for (const u of t.s.units.filter((x) => x.side !== 2)) expect(pool.includes(u.sq) && t.s.groups.some((g) => g.x?.patrol && g.awake), at).toBe(false);
    }
  });
  it('scn.mire-1 (14300): a Hero who flies over the water does not wake Group 2, and a swim does', () => {
    const t = scene(M1, { size: 2 }), g = t.s.groups.find((x) => x.x?.patrol)!, q = (t.s.scen.pool as number[])[0];
    t.put('leech1', q).run((gg) => gg.fire('moveStep', { u: t.id('leech1') }));
    expect(t.s.groups[g.n - 1].awake).toBe(false);
    t.put('A1', q).run((gg) => gg.fire('forcedEnd', { u: t.id('A1') }));
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
  it('scn.mire-1.murky-water (14306): a sight line is not limited, outside the mound or across its water, but for a Giant Leech Swarm', () => {
    // "A Giant Leech Swarm in the Barrow's water can be seen only from within 1"." (RC532 14409)
    const t = scene(M1, { size: 2 }).clear(true), san = t.cells('san');
    const out = t.s.map.zones.A;
    t.put('A1', out[0]).put('A2', out[4]);
    expect(view(t.s, t.u('A1'), t.u('A2')).ok).toBe(true);
    t.put('A1', san[0]).put('A2', san[san.length - 1]);
    expect(view(t.s, t.u('A2'), t.u('A1')).ok).toBe(true);
  });
  it('scn.mire-1 (14291): the Shade keeps its CV of 2 x coin, and a second attempt brings no second one after its defeat', () => {
    const t = claim(scene(M1, { size: 2 }).clear(true), 'A1', 1, 1);
    t.end();
    const id = shade(t)[0].id;
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic', ignoreAv: true }], { x: id });
    expect(t.j.worth(0, 'cv')).toBe(2 * (2 + 4 * t.s.apl));
    t.round(); claim(t, 'A2', 1, 1);
    expect(shade(t)).toHaveLength(1);
  });
  it('scn.mire-1 (14312): a bearer who falls drops the Reliquary, and the round limit then goes by Coin Value', () => {
    const t = claim(scene(M1, { size: 2, mode: 'pvpve' }).clear(true), 'A1', 20);
    t.end().fell('A1');
    expect(t.obj('reliquary')).toMatchObject({ held: -1 });
    expect(t.end_).toBeNull();
    t.until(9);
    expect(t.end_).toMatchObject({ winner: -1 });
  });
  it('mon.salttides-shade (14275): LVL has a floor of 4 and a ceiling of 7', () => {
    for (const [lvl, L, hp, av] of [[1, 4, 25, 1], [10, 7, 70, 3]] as const) {
      const t = claim(scene(M1, { size: 2, lvl }).clear(true), 'A1', 20);
      expect(shade(t)[0]).toMatchObject({ lvl: L, hp, av });
    }
  });
  const P = { plain: [0, 0, 0, 0] as [number, number, number, number] };
  it('mon.salttides-shade.spectral-claw (14282): fully absorbed damage brings no Check', () => {
    const t = table({ rows: ['SA'], who: { S: { m: SHADE }, A: { ...P, thp: 0 } } });
    t.dice([20, 20], [8, 7], [20, 2]).start('S');
    expect(has(t, 'A', 'frightened')).toBeTruthy();
    if (!C.rules.has('fx.audit.immune')) C.addRule('fx.audit.immune', 'fx.audit.immune', { name: 'Immune', mods: [{ q: 'immune', v: 'necrotic' }] });
    const u = table({ rows: ['SA'], who: { S: { m: SHADE }, A: { ...P, rules: ['fx.audit.immune'] } } });
    u.dice([20, 20], [8, 7]).start('S');
    expect([u.u('A').hp, !!has(u, 'A', 'frightened')]).toEqual([20, false]);
  });
  it('mon.salttides-shade.curse-of-the-mire (14288): only the nearest, and 8" is still within', () => {
    const t = table({ rows: ['S..A....B'], who: { S: { m: SHADE }, A: P, B: P } });
    t.free().start('S');
    expect(t.evs('check').filter((e: any) => e.ab === 'STR').map((e: any) => e.u)).toEqual([t.id('A')]);
    const n = (rows: string[]) => { const x = table({ rows, who: { S: { m: SHADE }, A: P } }); x.start('S'); return x.evs('check').filter((e: any) => e.ab === 'STR').length; };
    expect([n(['S.......A']), n(['S........A'])]).toEqual([1, 0]);
  });
  it('mon.salttides-shade.bound-to-reliquary (14289): it follows the bearer, and never ends more than 10" away', () => {
    const t = claim(scene(M1, { size: 2 }).clear(true), 'A1', 20);
    t.end();
    const id = shade(t)[0].id, w = t.s.map.w, row = 2 * w;
    t.put(id as never, row + 2).put('A2', row + 3).put('A1', row + 11);
    // The other Hero is out of reach: the leash runs from the bearer.
    t.put('A2', 20 * w + 2).start(id).end();
    expect(t.gap(t.s.units[id].sq, 'A1')).toBeLessThanOrEqual(10);
  });
  it('mon.giant-leech-swarm.draining-bite (14295): a Total Miss leaves nobody Bleeding, and acid is not resisted', () => {
    const t = table({ rows: ['LA'], who: { L: { m: 'mon.giant-leech-swarm' }, A: P } });
    t.dice([4, 2]).start('L');
    expect(has(t, 'A', 'bleeding')).toBeTruthy();
    const m = table({ rows: ['LA'], who: { L: { m: 'mon.giant-leech-swarm' }, A: P } });
    m.dice([4, 1]).start('L');
    expect([m.u('A').hp, !!has(m, 'A', 'bleeding')]).toEqual([20, false]);
    const h = (type: string) => { const x = scene(M1).clear(); x.ops('A1', [{ op: 'damage', to: '$x', roll: '6', type: type as never }], { x: x.id('leech1') }); return 10 - x.u('leech1').hp; };
    expect(['blunt', 'piercing', 'slashing', 'acid', 'fire'].map(h)).toEqual([3, 3, 3, 6, 6]);
  });
});

describe('audit scn.mire-2', () => {
  const pileOf = (t: S, face: string) => t.j.objs('pile').find((p) => !p.gone && p.secret === face)!;
  const loot = (t: S, who: string, face: string) => { const o = pileOf(t, face); t.put(who, o.sq).start(who).act(`interact:${o.id}:${o.acts![0]}`); t.free().end(); return o; };
  const camp = (t: S) => t.s.groups.find((x) => x.x?.camp)!;
  const held = (t: S) => t.s.units[camp(t).units[0]].at;
  const sole = (t: S) => t.set((s) => { for (const x of s.groups) if (x.x?.rnd && !x.x?.camp) for (const i of x.units) s.units[i].at = 'gone'; });
  it('scn.mire-2 (14343): the Piles and the Goblins stand in the encampment, and only one Group waits, on many boards', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M2, { mode: 'pvpve', size: 4, lvl: 8, seed }), enc = t.cells('enc'), at = `seed ${seed}`;
      for (const o of t.j.objs('pile')) expect(enc, at).toContain(o.sq);
      for (const u of t.s.units.filter((x) => /^(shaman|goblin)/.test(String(x.x?.key)))) expect(enc, at).toContain(u.sq);
      expect(t.s.units.filter((x) => /^goblin/.test(String(x.x?.key))), at).toHaveLength(6);
      expect(t.s.groups.filter((g) => g.x?.camp), at).toHaveLength(1);
      expect(t.gap('g1', 'enc'), at).toBeLessThanOrEqual(1.5);
    }
  });
  it('scn.mire-2 (14371): an attack on the Goblin, by a Companion or a Summon too, is an attack on the encampment', () => {
    for (const kind of ['hero', 'summon', 'companion']) {
      const t = sole(scene(M2, { size: 2 }));
      expect(held(t)).toBe('reserve');
      t.set((s) => { s.units[t.id('A2')].kind = kind as never; });
      t.attacked('goblin1', 'A2');
      expect(held(t), kind).toBe('in');
    }
  });
  it('scn.mire-2 (14371): a Total Miss is an attack on the encampment all the same', () => {
    const t = sole(scene(M2, { size: 2, rec: { A2: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }] } } }));
    t.put('A2', t.u('goblin1').sq).start('A2').dice([4, 1], [4, 1], [4, 1]);
    t.act('attack:0', 'goblin1');
    expect([t.evs('damage').length, held(t)]).toEqual([0, 'in']);
  });
  it('scn.mire-2 (14371): a Power over an area is no real attack on the encampment (D-998)', () => {
    const t = sole(scene(M2, { size: 2, rec: { A2: { powers: ['pow.druidic.entangling-roots'], lvl: 5 } } }));
    const q = t.u('goblin1').sq, w = t.s.map.w;
    t.put('A2', q).set((s) => { s.units[t.id('A2')].nrg = 20; s.units[t.id('A2')].ap = 3; }).start('A2');
    t.dice([20, 19], [20, 19]).act('power:pow.druidic.entangling-roots', { at: [q % w, Math.floor(q / w)] });
    expect([t.evs('damage').length, held(t)]).toEqual([0, 'reserve']);
  });
  it('scn.mire-2 (14371): attacked during the Monster Phase, Group 1 wakes only in that of the next round', () => {
    const t = sole(scene(M2, { size: 2 }));
    t.fire('monsterPhaseStart').attacked('shaman', 'A1');
    expect([held(t), camp(t).awake]).toEqual(['in', false]);
    t.round();
    t.fire('monsterPhaseStart');
    expect(camp(t).awake).toBe(true);
  });
  it('scn.mire-2 (14371): harm to a Monster outside the encampment that is not of the Shaman does not count', () => {
    const t = scene(M2, { size: 4, mode: 'pvpve' }), o = t.s.groups.find((g) => g.x?.rnd && !g.x?.camp);
    if (o) {
      t.put(o.units[0] as never, t.s.map.zones.A[0]);
      t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }], { x: o.units[0] });
      expect(held(t)).toBe('reserve');
    }
    expect(o).toBeTruthy();
  });
  it('scn.mire-2.looting-an-offering-pile (14379): one Hero with two Piles carries two bundles, and both count as brought out', () => {
    const t = scene(M2, { size: 4 }).clear(true);
    loot(t, 'A1', 'coin'); loot(t, 'A1', 'coin');
    expect(t.s.objs.filter((o) => o.kind === 'loot' && o.held === t.id('A1'))).toHaveLength(2);
    t.leave('A1');
    expect(t.end_).toBeNull();
    // 14337: two of three Piles are enough, but the Amulet is needed as well.
    loot(t, 'A2', 'sun'); t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.mire-2 (14345): the worth of the Amulet follows whoever takes it from the fallen', () => {
    const t = scene(M2, { mode: 'pvpve', size: 2 }).clear(true), roles = t.s.scen.roles as string[], coin = 2 + 4 * t.s.apl;
    loot(t, 'A1', 'sun'); t.fell('A1');
    expect(t.obj('amulet').held).toBe(-1);
    t.put('B1', t.obj('amulet').sq).start('B1').act(t.way('amulet'));
    expect(t.obj('amulet').held).toBe(t.id('B1'));
    expect(t.obj('amulet').cv).toBe((roles[1] === "Priests' Agents" ? 8 : 4) * coin);
  });
  it('scn.mire-2 (14386): Party B with the Amulet wins over a Party A with more in total', () => {
    const t = scene(M2, { mode: 'pvpve', size: 2 }).clear(true), b = (t.s.scen.roles as string[])[0] === "Priests' Agents" ? 'B' : 'A', a = b === 'A' ? 'B' : 'A';
    loot(t, `${b}1`, 'sun'); t.leave(`${b}1`);
    t.ops(`${a}1`, [{ op: 'coins', n: 500, kind: 'loot' }]).until(8);
    expect(t.end_).toMatchObject({ winner: b === 'A' ? 0 : 1 });
  });
  it('scn.mire-2.at-home-in-the-water (14377): not while Engaged, not without a Swim Speed, and Hidden goes with the water', () => {
    const run = (o: { near?: boolean; who?: string }) => {
      const t = scene(M2, { size: 1 }).clear(true), wet = t.cells('pl1').filter((q) => G2(t.s).tags[q] & TAG.shallow), who = o.who ?? 'shaman';
      const q = wet.find((x) => wet.includes(x + 1))!;
      t.put('A1', o.near ? q + 1 : t.s.map.zones.A[0]).put(who, q).run((g) => g.fire('actEnd', { u: t.id(who) }));
      return t;
    };
    const t = run({});
    expect(!!has(t, 'shaman', 'hidden')).toBe(true);
    t.round();
    expect(!!has(t, 'shaman', 'hidden')).toBe(true);
    expect(!!has(run({ near: true }), 'shaman', 'hidden')).toBe(false);
    expect(!!has(run({ who: 'A1' }), 'A1', 'hidden')).toBe(false);
  });
  const P = { plain: [0, 0, 0, 0] as [number, number, number, number] }, SH = { m: 'mon.lizardfolk-scale-shaman' };
  it('mon.lizardfolk-scale-shaman.swamp-gas-orb (14356): the centre is within 8", the Aura reaches 2" more, allies are spared, and nobody moves', () => {
    const run = (d: number) => { const t = table({ rows: [`S${'.'.repeat(d - 1)}A`], who: { S: SH, A: P } }); const q = t.u('S').sq; t.start('S'); return [!!has(t, 'A', 'poisoned'), t.u('S').sq === q]; };
    expect([run(10), run(11)]).toEqual([[true, true], [false, false]]);
    const t = table({ rows: ['S...AG'], who: { S: SH, A: P, G: { m: 'mon.lizardfolk-hunter' } } });
    t.start('S');
    expect([!!has(t, 'A', 'poisoned'), !!has(t, 'G', 'poisoned')]).toEqual([true, false]);
  });
  it('mon.lizardfolk-scale-shaman.quarterstaff (14359): 1d6 blunt at APL 1, where Command adds nothing to the Shaman itself', () => {
    if (!C.rules.has('fx.audit.quiet')) C.addRule('fx.audit.quiet', 'fx.audit.quiet', { name: 'Quiet', mods: [{ q: 'noAiSteps' }] });
    const t = table({ rows: ['SA'], who: { S: { ...SH, rules: ['fx.audit.quiet'] }, A: P } });
    t.dice([6, 4]).start('S');
    expect(t.evs('damage')[0]).toMatchObject({ type: 'blunt', raw: 4 });
  });
  it('mon.lizardfolk-scale-shaman.command (14364): 6" is within and 7" is not, a Goblin gains nothing, and nor does damage of the Shaman', () => {
    const raw = (m: string, gap: number): number => { const t = table({ rows: [`S${'.'.repeat(gap - 1)}HA`], who: { S: SH, H: { m }, A: P }, seed: 3 } as never); t.start('H'); return (t.evs('damage')[0] as any).raw; };
    expect([raw('mon.lizardfolk-hunter', 6) - raw('mon.lizardfolk-hunter', 7), raw('mon.goblin', 6) - raw('mon.goblin', 7)]).toEqual([1, 0]);
  });
  it('mon.lizardfolk-scale-shaman.ritual-chant (14365): 8" is within and 9" is not, for a Monster that is no Lizardfolk', () => {
    const dice = (d: number) => {
      const t = table({ rows: [`S${'.'.repeat(d - 1)}G..A`], who: { S: SH, G: { m: 'mon.goblin' }, A: { ...P, rec: { powers: ['pow.arcane.arcane-bolt'], lvl: 3 }, nrg: 20 } } });
      // The Shaman's activation alone: its start is all that counts here.
      t.run((g) => g.fire('actStart', { u: t.id('S') }));
      t.free().set((s) => { s.units[t.id('A')].ap = 3; }).start('A').act('power:pow.arcane.arcane-bolt', 'G');
      return (t.evs('check')[0] as any).d.length;
    };
    expect([dice(8), dice(9)]).toEqual([2, 1]);
  });
});

/* The closer: every clause of the two corrected entries, worked out from 14308 and from 14316 to 14389. */
describe('closer scn.mire-1', () => {
  it('scn.mire-1.claiming-the-reliquary (14308): closer: 2 AP and not 1, adjacent and not 2" away, and by nobody but a Hero', () => {
    const t = scene(M1, { size: 2 }).clear(true), q = t.obj('reliquary').sq, b = t.way('reliquary');
    t.put('A1', q + 1).start('A1');
    expect(t.u('A1').sq).toBe(q + 1);
    t.set((s) => { s.units[t.id('A1')].ap = 1; });
    expect(t.no(b)).toMatch(/AP/);
    t.set((s) => { s.units[t.id('A1')].ap = 2; });
    expect(t.no(b)).toBeNull();
    t.set((s) => { s.units[t.id('A1')].kind = 'summon'; });
    expect(t.no(b)).not.toBeNull();
    t.set((s) => { s.units[t.id('A1')].kind = 'hero'; });
    t.dice([20, 1], [6, 4]).act(b);
    expect(t.u('A1').ap).toBe(0);
    const far = scene(M1, { size: 2 }).clear(true);
    far.put('A1', q + 2);
    expect(far.gap('A1', q)).toBeGreaterThanOrEqual(2);
    far.start('A1');
    expect(far.no(far.way('reliquary'))).not.toBeNull();
  });
  it('scn.mire-1.claiming-the-reliquary (14308): closer: a failure costs 1d6 psychic and leaves the Reliquary, a later activation of the same round may try again, and a success costs no HP', () => {
    const t = scene(M1, { size: 2 }).clear(true), hp = t.u('A1').hp;
    claim(t, 'A1', 1, 5);
    expect(hp - t.u('A1').hp).toBe(5);
    expect(t.evs('damage')).toHaveLength(1);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic', raw: 5 });
    expect(t.obj('reliquary').held).toBe(-1);
    // New AP opens no second attempt while the activation lasts.
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no(t.way('reliquary'))).not.toBeNull();
    t.end().set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.acted = false; });
    t.start('A1');
    expect(t.no(t.way('reliquary'))).toBeNull();
    t.dice([20, 20]).act(t.way('reliquary'));
    expect([t.obj('reliquary').held, hp - t.u('A1').hp]).toEqual([t.id('A1'), 5]);
  });
  it('scn.mire-1.claiming-the-reliquary (14308): closer: another Hero takes up a dropped Reliquary by the same Check, for 2 AP', () => {
    const t = claim(scene(M1, { size: 2 }).clear(true), 'A1', 20);
    t.end().fell('A1');
    t.put('A2', 'reliquary').start('A2');
    const ap = t.u('A2').ap;
    t.dice([20, 1], [6, 1]).act(t.way('reliquary'));
    expect([ap - t.u('A2').ap, t.obj('reliquary').held]).toEqual([2, -1]);
  });
});
describe('closer scn.mire-2', () => {
  const camp = (t: S) => t.s.groups.find((x) => x.x?.camp)!;
  const held = (t: S) => t.s.units[camp(t).units[0]].at;
  const sole = (t: S) => t.set((s) => { for (const x of s.groups) if (x.x?.rnd && !x.x?.camp) for (const i of x.units) s.units[i].at = 'gone'; });
  const ROOTS = 'pow.druidic.entangling-roots', BOLT = 'pow.arcane.arcane-bolt';
  const caster = (p: string) => { const t = sole(scene(M2, { size: 2, rec: { A2: { powers: [p], lvl: 5 } } })); return t.set((s) => { s.units[t.id('A2')].nrg = 20; s.units[t.id('A2')].ap = 3; }); };
  it('scn.mire-2 (14371): closer: a real attack by a Companion or a Summon that misses brings Group 1, and one by a Monster does not', () => {
    for (const kind of ['companion', 'summon'] as const) {
      const t = sole(scene(M2, { size: 2, rec: { A2: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }] } } }));
      t.set((s) => { s.units[t.id('A2')].kind = kind; }).put('A2', t.u('goblin1').sq).start('A2').dice([4, 1], [4, 1], [4, 1]);
      t.act('attack:0', 'goblin1');
      expect([t.evs('damage').length, held(t)], kind).toEqual([0, 'in']);
    }
    const m = sole(scene(M2, { size: 2 }));
    m.hurt('goblin1', 'shaman', 1);
    expect(held(m)).toBe('reserve');
    // 14371 speaks of an attack on the encampment, not of one that its Monsters make.
    m.hurt('A1', 'goblin1', 1);
    expect(held(m)).toBe('reserve');
  });
  it('scn.mire-2 (14371): closer: attacks on several of them bring Group 1 once, Resting, at its marker, and only the Monster Phase wakes it', () => {
    const t = caster(ROOTS), q = t.u('goblin1').sq, w = t.s.map.w, n = t.s.units.length;
    t.put('goblin2', q).put('A2', q).start('A2');
    t.dice([20, 19], [20, 19]).act(`power:${ROOTS}`, { at: [q % w, Math.floor(q / w)] }).free();
    expect(has(t, 'goblin1', 'immobilized') && has(t, 'goblin2', 'immobilized')).toBeTruthy();
    expect(held(t)).toBe('reserve');
    t.attacked('goblin1', 'A2').attacked('goblin2', 'A2');
    expect(held(t)).toBe('in');
    expect(t.s.units).toHaveLength(n);
    const ids = camp(t).units;
    expect(t.evs('place').filter((e: any) => ids.includes(e.u)).length).toBeLessThanOrEqual(ids.length);
    for (const i of ids) expect(t.gap(t.s.units[i].sq, 'g1')).toBeLessThanOrEqual(4);
    expect(camp(t).awake).toBe(false);
    t.end();
    expect(camp(t).awake).toBe(false);
    t.fire('monsterPhaseStart');
    expect(camp(t).awake).toBe(true);
  });
  it('scn.mire-2 (14371): closer: a harmful Power cast at a Goblin is no real attack (D-998), and neither is an area that never comes about', () => {
    const t = caster(BOLT);
    t.put('A2', t.u('goblin1').sq).start('A2').dice([20, 2], [20, 2], [6, 3], [6, 3]).act(`power:${BOLT}`, 'goblin1');
    expect([(t.evs('cast.result')[0] as any).ok, t.evs('damage').length, held(t)]).toEqual([false, 0, 'reserve']);
    const u = caster(ROOTS), q = u.u('goblin1').sq, w = u.s.map.w;
    u.put('A2', q).start('A2').dice([20, 2], [20, 2]).act(`power:${ROOTS}`, { at: [q % w, Math.floor(q / w)] });
    expect([(u.evs('cast.result')[0] as any).ok, held(u)]).toEqual([false, 'reserve']);
  });
  it('scn.mire-2 (14371): closer: neither a Hero in the encampment, nor harm to a Hero there, nor healing a Goblin is an attack on it', () => {
    const t = sole(scene(M2, { mode: 'pvpve', size: 2 }));
    t.put('A1', t.u('goblin1').sq).put('B1', t.u('goblin2').sq).hurt('B1', 'A1', 1);
    t.ops('A1', [{ op: 'heal', to: '$x', roll: '1' }], { x: t.id('goblin1') });
    expect(held(t)).toBe('reserve');
  });
  it('scn.mire-2 (14367): closer: the Shaman and 2 + APL/2 Goblins stand Awake in the encampment, none on a Pile or on another, on many boards', () => {
    for (const [lvl, n] of [[1, 2], [5, 4], [8, 6], [10, 6]]) for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M2, { mode: 'pvpve', size: 4, lvl, seed }), enc = t.cells('enc'), at = `level ${lvl}, seed ${seed}`;
      const l = t.s.units.filter((x) => /^(shaman|goblin)/.test(String(x.x?.key)));
      expect(l, at).toHaveLength(n + 1);
      expect(l.every((u) => enc.includes(u.sq) && t.s.groups[u.group - 1].awake), at).toBe(true);
      const all = t.s.units.filter((u) => u.at === 'in').flatMap((u) => { const z = Math.max(1, u.sz); return Array.from({ length: z * z }, (_, i) => u.sq + (i % z) + Math.floor(i / z) * t.s.map.w); });
      expect(new Set(all).size, at).toBe(all.length);
      for (const o of t.j.objs('pile')) expect(all, at).not.toContain(o.sq);
    }
  }, 120000);
  it('scn.mire-2 (14343): closer: neither party sees what lies beneath a Pile, and the Sunstone is not always under the same one', () => {
    const under = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(M2, { mode: 'pvpve', seed });
      under.add(t.j.objs('pile').find((o) => o.secret === 'sun')!.key as string);
      for (const side of [0, 1] as const) expect(viewFor(t.s, side).objs.filter((o) => o.kind === 'pile').map((o) => o.secret), `seed ${seed}`).toEqual([null, null, null]);
    }
    expect(under.size).toBe(3);
  });
  it('scn.mire-2 (14381): closer: every edge is a way out, for a Hero who carries nothing too', () => {
    const t = scene(M2, { mode: 'pvpve' }), { w, h } = t.s.map, x = t.s.map.zones.x;
    expect([0, w - 1, (h - 1) * w, h * w - 1].every((q) => x.includes(q))).toBe(true);
    t.clear(true).leave('A1');
    expect(t.u('A1').at).toBe('escaped');
  });
  it('scn.mire-2 (14383, 14387): closer: loot that is not brought out counts for nothing, and the end comes after Round 7 and not before', () => {
    const t = scene(M2, { mode: 'pvpve', size: 2 }).clear(true), b = (t.s.scen.roles as string[])[0] === "Priests' Agents" ? 'B' : 'A', a = b === 'A' ? 'B' : 'A';
    const o = t.j.objs('pile').find((p) => p.secret === 'coin')!;
    t.put(`${b}1`, o.sq).start(`${b}1`).act(`interact:${o.id}:${o.acts![0]}`).free().end();
    t.ops(`${a}1`, [{ op: 'coins', n: 1, kind: 'loot' }]).until(7);
    expect(t.end_).toBeNull();
    t.until(8);
    expect(t.end_).toMatchObject({ winner: a === 'A' ? 0 : 1 });
  });
  it('scn.mire-2 (14383): closer: a party that has escaped ends nothing while a Pile is left, and all Heroes defeated ends it', () => {
    const t = scene(M2, { mode: 'pvpve', size: 1 }).clear(true);
    t.leave('A1');
    expect(t.end_).toBeNull();
    const u = scene(M2, { mode: 'pvpve', size: 1 }).clear(true).fell('A1');
    u.fell('B1').round();
    expect(u.end_).not.toBeNull();
  });
});
