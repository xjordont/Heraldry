// An independent audit of Plunder of the Frozen Ruins (13412), The Alchemist's Frozen Laboratory (13464), and the Alchemical Golem. Expected values are worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { table } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { step } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { picker } from '../../src/ai/random.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { progress } from '../../src/scenarios/judge.ts';
import { newGame } from '../../tools/load.ts';
import { load, ready, scene, type Scene } from './kit.ts';
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready(); await load('scn-pale-city-1', 'gear', 'druidic-3', 'sorcery-2', 'sorcery-3'); });
const S = 'scn.pale-city-1', L = 'scn.pale-city-2', G = 'mon.alchemical-golem', SPRAY = `${G}.caustic-spray`;
const chest = (t: Scene, n: number): string => t.s.objs.find((o) => o.kind === 'chest' && o.secret === n)!.key;
const strip = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.items = u.items.filter((i) => !/torch|lantern/.test(i.e)); });
const half = (t: Scene, a: number, b: number): number => { const x = t.s.units[a], y = t.s.units[b]; return distHalf(t.s.map.w, x.sq, x.sz, y.sq, y.sz); };

describe('audit: Plunder of the Frozen Ruins', () => {
  it('audit scn.pale-city-1 (13448): each random Group stands at least 6" from every Chest and 8" from every deployment zone', () => {
    for (const mode of ['pve', 'pvpve'] as const) for (let seed = 1; seed <= 3; seed++) {
      const t = scene(S, { mode, size: 4, seed }), w = t.s.map.w;
      const zones = mode === 'pve' ? [t.s.map.zones[(t.s.scen.zone as string[] | undefined)?.[0] ?? 'A']] : [t.s.map.zones.A, t.s.map.zones.B];
      for (const g of t.s.groups) {
        const lead = t.s.units[g.units[0]];
        for (const c of t.s.objs.filter((o) => o.kind === 'chest')) expect(distHalf(w, lead.sq, lead.sz, c.sq, 1), `${mode} ${seed} chest`).toBeGreaterThanOrEqual(12);
        for (const z of zones) for (const q of z) expect(distHalf(w, lead.sq, lead.sz, q, 1), `${mode} ${seed} zone`).toBeGreaterThanOrEqual(16);
      }
    }
  });
  it('audit scn.pale-city-1 (13440): an opener whom the rigged Chest Knocks Out still makes the one Treasure roll, and the contents stay in play', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true), k = chest(t, 5);
    t.put('A1', k).start('A1').set((s) => { const u = s.units[t.id('A1')]; u.hp = 1; u.av = 0; u.items = []; });
    t.use('A1', k, 'loot');
    expect(t.u('A1').hp).toBe(0);
    expect(t.evs('note').filter((e) => (e as { k?: string }).k === 'treasure')).toHaveLength(1);
    const b = t.s.objs.find((o) => o.x?.chest === 5)!;
    expect(b.gone).toBeFalsy();
    expect(b.held).toBe(-1);
    expect(t.coins(0)).toBe(0);
  });
  it('audit scn.pale-city-1.looting-treasures (13454): the rival who picks the dropped contents up and escapes has their Coins', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true), k = chest(t, 4);
    t.put('A1', k).start('A1').use('A1', k, 'loot');
    t.fell('A1'); t.end();
    const b = t.s.objs.find((o) => o.x?.chest === 4)!;
    expect(b.held).toBe(-1);
    t.use('B1', b.key);
    expect(b && t.s.objs[b.id].held).toBe(t.id('B1'));
    t.leave('B1');
    expect(t.coins(1)).toBeGreaterThan(0);
    expect(t.coins(0)).toBe(0);
  });
  it('audit scn.pale-city-1.looting-treasures (13454): a Sealed Chest is not looted for the 1 AP that is left', () => {
    const t = scene(S, { size: 4 }).clear(true), k = chest(t, 3);
    // D-950: the attempt shows the seal, and the 1 AP is still there.
    t.put('A1', k).start('A1').set((s) => { s.units[t.id('A1')].ap = 1; }).act(t.way(k, 'loot'));
    expect(t.u('A1').ap).toBe(1);
    expect(t.no(t.way(k, 'unseal'))).toMatch(/AP/);
    expect(t.no(t.way(k, 'loot'))).not.toBeNull();
  });
  it('audit scn.pale-city-1.attracting-attention (13456): the fourth and fifth looting bring nobody, because the counter began again', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true), was = t.s.groups.length;
    for (const [i, n] of [1, 2, 3, 4, 5].entries()) {
      const k = chest(t, n);
      t.put('A1', k).start('A1').set((s) => { const u = s.units[t.id('A1')]; u.hp = u.hpMax; u.ab![2] = 60; });
      t.use('A1', k, 'loot'); if (n === 2 || n === 3) t.use('A1', k, 'unseal');
      expect(t.s.groups.length - was, `looting ${i + 1}`).toBe(i >= 2 ? 1 : 0);
      t.clear(true).end().round();
    }
    expect(t.s.scen.paleAttention).toBe(2);
  });
  it('audit scn.pale-city-1 (13460): a Knocked Out Hero survives and holds the end off, and a dead one does not', () => {
    for (const dead of [false, true]) {
      const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true);
      t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.gone = true; const u = s.units[t.id('A2')]; u.hp = 0; if (dead) u.at = 'dead'; });
      t.leave('A1').judge();
      expect(!!t.end_, `${dead}`).toBe(dead);
    }
  });
});

describe('audit: the Laboratory', () => {
  it('audit scn.pale-city-2 (13513): Group 1 waits in the icy street and Group 2 inside a building beside the Laboratory, and the parties fill 6" of opposite edges', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(L, { size: 4, seed, mode: 'pvpve' }), m = t.s.map;
      const rnd = t.s.groups.filter((g) => g.name !== 'Alchemical Golem');
      const at = (i: number): string => { const q = t.s.units[rnd[i].units[0]].sq; return m.features.filter((f) => f.cells.includes(q)).map((f) => f.id).join(' '); };
      expect(at(0), `${seed}`).not.toMatch(/lab|bd/);
      expect(at(1), `${seed}`).toMatch(/bd2/);
      for (const z of [m.zones.A, m.zones.B]) expect(z).toHaveLength(36 * 6);
    }
  });
  it('audit scn.pale-city-2 (13530): the Coins of a Secondary Objective are not compared: only Reagents, Chests, and Monster CV', () => {
    const t = scene(L, { mode: 'pvpve', size: 1 }).clear(true);
    t.leave('A1'); t.round();
    t.set((s) => {
      s.parties[0]!.coins.push({ n: 10, why: 'kill', banked: false, kind: 'cv' } as never);
      s.parties[1]!.coins.push({ n: 50, why: 'a favour', banked: false, kind: 'secondary' } as never, { n: 9, why: 'x', banked: false, kind: 'loot' } as never);
    });
    t.leave('B1').until(9);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('audit scn.pale-city-2 (13486): one Rare Reagent for each party is worth nothing more to either', () => {
    const t = scene(L, { mode: 'pvpve', size: 1 }).clear(true);
    t.use('A1', 'rc1', 'loot'); t.end().round(); t.use('B1', 'rc2', 'loot'); t.end().round();
    t.leave('A1'); t.leave('B1'); t.until(9);
    for (const x of [0, 1] as const) expect((t.s.parties[x]!.coins as { why: string }[]).filter((c) => /Rare Reagents/.test(c.why))).toEqual([]);
  });
  it('audit scn.pale-city-2.looting-a-reagent-chest (13522): from 2" away it cannot be looted, and there is nothing left for a second looting', () => {
    const t = scene(L, { size: 4 }).clear(true);
    t.put('A1', 'A').start('A1');
    expect(t.no(t.way('rc1', 'loot'))).not.toBeNull();
    const way = t.way('rc1', 'loot');
    t.end().put('A2', 'rc1').start('A2').use('A2', 'rc1', 'loot');
    expect(t.no(way)).not.toBeNull();
  });
  it('audit scn.pale-city-2.volatile-reagents (13524): an Explosion of any type destroys it with 6, not with 5, and ice that is no Explosion does not', () => {
    const boom = (n: number, tags: string[]): boolean => {
      const t = scene(L, { size: 4 }).clear(true), q = t.obj('rc1').sq;
      t.ops('', [{ op: 'area', at: 'point', shape: { burst: 1 }, tags: tags as never }, { op: 'damage', to: 'area', roll: String(n), type: 'ice' }], { point: q });
      expect(q).toBeGreaterThanOrEqual(0);
      return !!t.obj('rc1').gone;
    };
    expect([boom(6, ['explosion']), boom(5, ['explosion']), boom(30, [])]).toEqual([true, false, false]);
  });
});

/** A1 on open frozen ground, with room all around. */
const icy = (size = 2, bag: Record<string, { e: string; q: number; slot?: 'worn' | 'off' }[]> = {}): { t: Scene; x: number; y: number } => {
  const t = scene(L, { size, rec: Object.fromEntries(['A1', 'A2'].slice(0, size).map((a) => [a, { items: bag[a] ?? [] }])) as never }).clear(true), w = t.s.map.w;
  const taken = new Set(t.s.map.features.filter((f) => f.id !== 'ground' && !f.id.startsWith('z')).flatMap((f) => f.cells));
  for (const o of t.s.objs) taken.add(o.sq);
  for (const u of t.s.units) if (u.at === 'in') taken.add(u.sq);
  for (let y = 2; y < 33; y++) for (let x = 2; x < 28; x++) if ([-1, 0, 1, 2, 3, 4, 5, 6].every((i) => [-w, 0, w].every((j) => !taken.has(y * w + x + i + j)))) { t.put('A1', y * w + x); return { t, x, y }; }
  throw new Error('no open ground');
};
/** Ice damage that reaches this Hero at the end of the round, before what their own armour and ancestry take off. */
const cold = (t: Scene, who = 'A1'): number => { t.round(); return (t.last as unknown as { t: string; u: number; type: string; parts?: { raw: number; mult: number }[] }[]).filter((e) => e.t === 'damage' && e.type === 'ice' && e.u === t.id(who)).reduce((n, e) => n + (e.parts?.[0].raw ?? 0) * (e.parts?.[0].mult ?? 1), 0); };

describe('audit: Slippery Ground and Intense Cold', () => {
  it('audit scn.pale-city-2.intense-cold (13526): a lit Torch or Lantern warms its bearer and who is within 1", and an extinguished one nobody', () => {
    for (const e of ['gear.torch', 'gear.lantern']) {
      const { t, x, y } = icy(2, { A2: [{ e, q: 1, slot: 'off' }] });
      t.put('A2', t.sq(x + 1, y));
      expect([cold(t), cold(t, 'A2')], e).toEqual([0, 0]);
      t.put('A2', t.sq(x + 2, y));
      expect(cold(t), `${e} at 2"`).toBe(1);
    }
    const { t } = icy(1, { A1: [{ e: 'gear.torch', q: 1, slot: 'off' }] });
    t.start('A1').act('ability:gear.torch#act.off').end();
    expect(cold(t)).toBe(1);
  });
  it('audit scn.pale-city-2.intense-cold (13526): a Lantern or a candle that stands within 1" warms, and a hooded Lantern does not', () => {
    for (const [name, out, lost] of [['Lantern', 0, 0], ['Candle', 0, 0], ['Lantern', 1, 1]] as const) {
      const { t, x, y } = icy(1);
      t.ops('', [{ op: 'object', how: 'place', at: 'point', kind: 'light', name, light: 2, x: { out } }], { point: t.sq(x + 1, y) });
      expect(cold(t), `${name} ${out}`).toBe(lost);
    }
  });
  it('audit scn.pale-city-2.intense-cold (13526): fire-based effects warm while they last, and unlit Oil and holy light do not', () => {
    for (const [r, name, lost] of [['pow.druidic.wildfire-ring#do.0.rule', 'Wildfire Ring', 0], ['pow.sorcery.heat-mirage#do.0.rule', 'Heat Mirage', 0], ['gear.oil#use.do.0.rule', 'Oil', 1], ['', 'Lantern of Faith', 1]] as const) {
      const { t, x, y } = icy(1);
      t.set((s) => { s.zones.push({ id: 900, r, own: t.id('A1'), side: 0, name, cells: [t.sq(x + 1, y)], until: { k: 'adventure' } } as never); });
      const ice = (t.round().evs('damage') as unknown as { type: string }[]).filter((e) => e.type === 'ice').length;
      expect(ice, name).toBe(lost);
    }
  });
  it('audit scn.pale-city-2.intense-cold (13526, 4665): Arctic Gear, which names this rule, protects its wearer', () => {
    for (const worn of [true, false]) {
      const { t, x, y } = icy(2, { A2: worn ? [{ e: 'gear.arctic-gear', q: 1, slot: 'worn' }] : [] }), hp = t.u('A2').hp;
      t.put('A2', t.sq(x + 5, y)).round();
      expect(hp - t.u('A2').hp, `${worn}`).toBe(worn ? 0 : 1);
    }
  });
  it('audit scn.pale-city-2.intense-cold (13526): every square of the Laboratory is inside, its doorways and upper floor too, and Monsters outside feel nothing', () => {
    const { t, x, y } = icy();
    t.set((s) => { s.units[t.id('golem')].at = 'in'; }).put('golem', t.sq(x + 5, y));
    const hp = t.u('golem').hp;
    t.round();
    expect(t.u('golem').hp).toBe(hp);
    const lab = t.s.map.features.filter((f) => /^(lab|lab1|lab2|labu|labs|dw\d)$/.test(f.id));
    expect(lab.length).toBeGreaterThan(2);
    for (const f of lab) {
      const free = f.cells.find((q) => !t.s.objs.some((o) => !o.gone && o.sq === q) && !t.s.map.features.some((z) => /labw|labi/.test(z.id) && z.cells.includes(q)));
      if (free === undefined) continue;
      const u = strip(scene(L, { size: 2 }).clear(true)).put('A1', free);
      if (u.u('A1').sq === free) expect(cold(u), f.id).toBe(0);
    }
  });
  it('audit scn.pale-city-2.slippery-ground (13520): a pushed Hero makes no Check, and one who fails may still act and stand up', () => {
    const { t, x, y } = icy(1);
    t.start('A1').dice().ops('', [{ op: 'push', to: '$u', d: 2, dir: '3' }], { u: t.id('A1') });
    expect(t.evs('check')).toHaveLength(0);
    t.put('A1', t.sq(x, y)).dice([20, 1]).move(x + 1, y);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('prone');
    expect(t.no('stand')).toBeNull();
  });
});

describe('audit: Alchemical Golem', () => {
  const duel = (rows: string[], a: Record<string, unknown> = {}, b: Record<string, unknown> = {}) => table({ rows, who: { G: { m: G }, A: { plain: [0, 0, 0, 0], side: 0, ...a }, ...(rows.join('').includes('B') ? { B: { plain: [0, 0, 0, 0], side: 0, ...b } } : {}) } });
  const av = (t: ReturnType<typeof duel>, who: string): number => avPlan(t.s, t.u(who), null, -1, false).n;
  const spent = (t: ReturnType<typeof duel>): ReturnType<typeof duel> => t.set((s) => { s.units[t.id('G')].mon!.spent[SPRAY] = true; });
  it('audit mon.alchemical-golem (13492): the numbers at the ends of the formulas', () => {
    // Party Size 1, APL 1: 5 x 1 x 5 / 2 = 12. APL 7: 5 x 1 x 11 / 2 = 27, AV 2 + 2, Level 8 held at 7, and CV 2 x 30.
    expect(scene(L, { size: 1, lvl: 1 }).u('golem')).toMatchObject({ hpMax: 12, av: 2, lvl: 3 });
    expect(scene(L, { size: 1, lvl: 7 }).u('golem')).toMatchObject({ hpMax: 27, av: 4, lvl: 7, mon: { cv: 60 } });
  });
  it('audit mon.alchemical-golem.construct (13505), mon.alchemical-golem.immune (13506): neither Poisoned nor Bleeding takes hold, and Burning does', () => {
    const t = scene(L, { size: 1 });
    for (const c of ['poisoned', 'bleeding', 'burning'] as const) t.ops('A1', [{ op: 'cond', to: '$x', c, ...(c === 'poisoned' ? { d: 4 } : {}), until: 'adventure' }], { x: t.id('golem') });
    expect(t.u('golem').cond.map((c) => c.c)).toEqual(['burning']);
  });
  it('audit mon.alchemical-golem.caustic-spray (13498): 1 AV less until the end of the round from metal armour alone', () => {
    const t = duel(['G.A....', '..B....', '.......'], { rec: { items: [{ e: 'arm.mail-shirt', q: 1, slot: 'chest' }] } }, { rec: { items: [{ e: 'arm.leather-coat', q: 1, slot: 'chest' }] } });
    const was = [av(t, 'A'), av(t, 'B')];
    t.dice([6, 4]).start('G');
    expect(t.evs('damage')).toHaveLength(2);
    expect([av(t, 'A'), av(t, 'B')]).toEqual([was[0] - 1, was[1]]);
    t.free().round();
    expect([av(t, 'A'), av(t, 'B')]).toEqual(was);
  });
  it('audit mon.alchemical-golem.target-priority (13496): loot of the Treasure Chest outside, or of nothing, draws nobody', () => {
    const t = spent(duel(['G.A....', '.......', '.......', 'B......']));
    t.set((s) => { s.objs.push({ id: 0, kind: 'loot', key: 'l', name: 'Treasure', sq: -1, held: t.id('B'), x: {} } as never); s.units[t.id('B')].carry = [0]; });
    t.start('G');
    expect((t.last.find((e) => e.t === 'ai') as unknown as { prim: number }).prim).toBe(t.id('A'));
  });
  it('audit mon.alchemical-golem.swirling-vials (13501): armour does not lessen acid, and an 8 explodes', () => {
    const t = spent(duel(['GA.....', '.......'], { av: 5 }));
    t.dice([6, 1, 'Recharge'], [4, 1], [8, 8], [8, 3], [20, 20]);
    const hp = t.u('A').hp;
    t.start('G');
    expect(hp - t.u('A').hp).toBe(11 + Math.floor(t.s.apl / 2));
  });
  it('audit mon.alchemical-golem.swirling-vials (13501): its damage is attack damage, so it is asked about as such', () => {
    const t = spent(duel(['GA.....', '.......']));
    t.dice([6, 1, 'Recharge'], [4, 1], [8, 3]).start('G');
    const a = t.evs('damage')[0] as unknown as { src: number };
    const src = t.evs('src.start').find((e) => (e as unknown as { src?: number; sid?: number }).src === a.src || (e as unknown as { sid?: number }).sid === a.src) as unknown as { k?: string };
    expect(src?.k).toBe('attack');
  });
  it('audit mon.alchemical-golem.unstable-core (13507): 2" away is hurt, 3" is not, friend and foe alike, by one roll', () => {
    const t = scene(L, { size: 3, mode: 'pvpve' }).clear(true), { x, y } = icy(1);
    t.set((s) => { s.units[t.id('golem')].at = 'in'; });
    t.put('golem', t.sq(x, y)).put('A1', t.sq(x + 1, y)).put('B1', t.sq(x + 2, y)).put('A2', t.sq(x + 3, y));
    for (const u of ['A3', 'B2', 'B3']) t.set((s) => { s.units[t.id(u)].at = 'gone'; });
    expect([half(t, t.id('golem'), t.id('B1')), half(t, t.id('golem'), t.id('A2'))]).toEqual([4, 6]);
    const l = ['A1', 'B1', 'A2'], hp = l.map((a) => t.u(a).hp);
    t.dice([4, 2], [6, 1]).fell('golem');
    expect(l.map((a, i) => hp[i] - t.u(a).hp)).toEqual([1 + t.s.apl, 1 + t.s.apl, 0]);
  });
});

/* ------------------------------------------------------------- the closer */

/** Every question of a real competitive setup, answered as suggested, and the winner of the Setup Roll-off. */
const setupAsks = (seed: number, size: number): { asks: { side: number; title: string; at: number[]; s: State }[]; winner: number } => {
  let s = newGame(db, { seed, scenario: S, mode: 'pvpve', size }, picker(seed)).state;
  const asks: { side: number; title: string; at: number[]; s: State }[] = [];
  for (let i = 0; i < 300 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) {
    asks.push({ side: s.ask.side, title: s.ask.title, at: s.ask.options.map((o) => o.sq ?? -1), s });
    s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? [s.ask.options[0].id] }).state;
  }
  return { asks, winner: Number(s.scen.winner) };
};
const feats = (t: Scene, what: string) => t.s.map.features.filter((f) => f.sem?.includes(what));

describe('closer: Plunder of the Frozen Ruins', () => {
  it('closer scn.pale-city-1 (13448, R-263): the parties place all five Groups in turn, and the loser of the Setup Roll-off the first, whoever that is', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12 && seen.size < 2; seed++) {
      const { asks, winner } = setupAsks(seed, 4), l = asks.filter((a) => /^Place Monster Group/.test(a.title));
      seen.add(winner);
      expect(l.map((a) => a.side), `${seed}`).toEqual([0, 1, 0, 1, 0].map((x) => (x ? winner : 1 - winner)));
      // Every square that is offered is far enough away: 6" from each Chest and 8" from both zones.
      for (const a of l) {
        const w = a.s.map.w, chests = a.s.objs.filter((o) => o.kind === 'chest').map((o) => o.sq), zones = [...a.s.map.zones.A, ...a.s.map.zones.B];
        expect(a.at.length).toBeGreaterThan(5);
        for (const q of a.at) { expect(Math.min(...chests.map((c) => distHalf(w, q, 1, c, 1)))).toBeGreaterThanOrEqual(12); expect(Math.min(...zones.map((c) => distHalf(w, q, 1, c, 1)))).toBeGreaterThanOrEqual(16); }
      }
    }
    expect(seen.size).toBe(2);
  });
  it('closer scn.pale-city-1 (13434, R-263): the parties place the five Chests in turn, the loser first', () => {
    const { asks, winner } = setupAsks(3, 2), l = asks.filter((a) => /Arcane Treasure Chest/.test(a.title));
    expect(l.map((a) => a.side)).toEqual([0, 1, 0, 1, 0].map((x) => (x ? winner : 1 - winner)));
  });
  it('closer scn.pale-city-1 (13448): not only the first, but every Monster of a Group stands 6" from every Chest and 8" from every deployment zone, and near its Group', () => {
    let n = 0;
    for (const mode of ['pve', 'pvpve'] as const) for (let seed = 1; seed <= 10; seed++) {
      const t = scene(S, { mode, size: 4, seed }), w = t.s.map.w, zones = (mode === 'pve' ? [t.s.map.zones[(t.s.scen.zone as string[])[0]]] : [t.s.map.zones.A, t.s.map.zones.B]).flat();
      const chests = t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.sq);
      for (const g of t.s.groups) for (const id of g.units) {
        const u = t.s.units[id], why = `${mode} ${seed} ${u.name}`;
        n++;
        expect(u.at, why).toBe('in');
        expect(g.awake, why).toBe(false);
        for (const c of chests) expect(distHalf(w, u.sq, u.sz, c, 1), `${why}, Chest`).toBeGreaterThanOrEqual(12);
        for (const q of zones) expect(distHalf(w, u.sq, u.sz, q, 1), `${why}, zone`).toBeGreaterThanOrEqual(16);
        expect(half(t, id, g.units[0]), `${why}, Group`).toBeLessThanOrEqual(12);
      }
      const all = t.s.units.filter((u) => u.at === 'in').flatMap((u) => { const k = Math.max(1, u.sz); return Array.from({ length: k * k }, (_, i) => u.sq + (i % k) + ((i / k) | 0) * w); });
      expect(new Set(all).size, 'nobody shares a square').toBe(all.length);
    }
    expect(n).toBeGreaterThan(100);
  });
  it('closer scn.pale-city-1 (13432): 36" x 36", 8 to 10 wall sections, 3 or 4 larger buildings, rubble, ice, and elevated positions', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(S, { size: 4, seed }), walls = feats(t, 'wall').filter((f) => !f.sem!.includes('building')).length, houses = feats(t, 'building').length;
      expect([t.s.map.w, t.s.map.h]).toEqual([36, 36]);
      expect(walls).toBeGreaterThanOrEqual(8); expect(walls).toBeLessThanOrEqual(10);
      expect(houses).toBeGreaterThanOrEqual(3); expect(houses).toBeLessThanOrEqual(4);
      expect(feats(t, 'rubble').length * feats(t, 'ice').length * feats(t, 'height').length).toBeGreaterThan(0);
    }
  });
  it('closer scn.pale-city-1 (13440, 13456, 13460): what a Knocked Out opener leaves can be picked up and brought out, and their looting counts for the counter', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true), k = chest(t, 5), was = t.s.groups.length;
    t.set((s) => { s.scen.paleAttention = 2; });
    t.put('A1', k).start('A1').set((s) => { const u = s.units[t.id('A1')]; u.hp = 1; u.av = 0; u.items = []; });
    t.use('A1', k, 'loot');
    expect(t.u('A1').hp).toBe(0);
    expect(t.s.groups.length).toBe(was + 1);
    const g = t.s.groups[was];
    expect(g.awake).toBe(true);
    for (const id of g.units) expect(half(t, id, t.id('A1'))).toBeLessThanOrEqual(12);
    expect(t.s.scen.paleAttention).toBe(0);
    t.clear(true); if (t.s.ask?.point === 'act') t.end();
    const b = t.s.objs.find((o) => o.x?.chest === 5)!;
    expect(b.held).toBe(-1);
    expect(distHalf(t.s.map.w, b.sq, 1, t.u('A1').sq, 1)).toBeLessThanOrEqual(3);
    t.use('A2', b.key);
    expect(t.s.objs[b.id].held).toBe(t.id('A2'));
    expect(t.coins(0)).toBe(0);
    t.leave('A2');
    expect(t.coins(0)).toBeGreaterThan(0);
  });
  it('closer scn.pale-city-1 (13460): contents still on the battlefield after Round 8 are worth nothing to their bearer, however rich', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true), k = chest(t, 4);
    t.use('A1', k, 'loot').end(); t.leave('A2'); t.leave('B1');
    t.set((s) => { s.parties[1]!.coins.push({ n: 1, why: 'x', banked: false, kind: 'loot' } as never); });
    t.until(8); expect(t.end_).toBeNull();
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

describe('closer: the Laboratory', () => {
  it('closer scn.pale-city-2 (13484): 6 or 7 buildings, a Laboratory of 6" x 8", 4 to 6 Barricades and Debris, and slippery streets', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(L, { size: 4, seed }), m = t.s.map, lab = feats(t, 'laboratory')[0];
      const houses = new Set(feats(t, 'building').map((f) => /^lab/.test(f.id) ? 'lab' : f.id.replace(/w$/, '')));
      expect(houses.size).toBeGreaterThanOrEqual(6); expect(houses.size).toBeLessThanOrEqual(7);
      expect(lab.cells).toHaveLength(48);
      const n = feats(t, 'barricade').length + feats(t, 'debris').length;
      expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(6);
      for (const f of feats(t, 'barricade')) for (const q of f.cells) expect(m.type[q]).toBe(2);
      for (const f of feats(t, 'debris')) for (const q of f.cells) expect(m.type[q]).toBe(1);
    }
  });
  it('closer scn.pale-city-2 (13486): the Reagent Chests are inside the Laboratory, no two of them in one room on one level', () => {
    const t = scene(L, { size: 4 }), m = t.s.map, lab = new Set(feats(t, 'laboratory')[0].cells), w = m.w;
    const sq = ['rc1', 'rc2', 'rc3'].map((k) => t.obj(k).sq), up = new Set(feats(t, 'upper-floor').flatMap((f) => f.cells));
    for (const q of sq) expect(lab.has(q)).toBe(true);
    expect(lab.has(t.obj('tc').sq)).toBe(false);
    // A room: the squares that hang together without a wall or a doorway between them, on one level.
    const door = new Set(feats(t, 'doorway').flatMap((f) => f.cells)), room = (q: number): string => {
      const got = new Set([q]), todo = [q];
      while (todo.length) { const x = todo.pop()!; for (const y of [x - 1, x + 1, x - w, x + w]) if (lab.has(y) && !got.has(y) && m.type[y] !== 3 && !door.has(y) && up.has(y) === up.has(q)) { got.add(y); todo.push(y); } }
      return String(Math.min(...got));
    };
    expect(new Set(sq.map(room)).size).toBe(3);
  });
  it('closer scn.pale-city-2 (13513, 13514): every Monster of Group 1 waits in the streets, and every one of Group 2 inside the building beside the Laboratory', () => {
    for (const mode of ['pve', 'pvpve'] as const) for (let seed = 1; seed <= 10; seed++) {
      const t = scene(L, { size: 4, seed, mode }), [one, two] = t.s.groups.filter((g) => (g.x as { rnd?: number } | undefined)?.rnd);
      const built = new Set([...feats(t, 'building'), ...feats(t, 'doorway'), ...feats(t, 'upper-floor')].flatMap((f) => f.cells)), house = t.s.map.features.find((f) => f.id === 'bd2')!;
      const cells = (id: number): number[] => { const u = t.s.units[id], n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * t.s.map.w); };
      for (const id of one.units) for (const q of cells(id)) expect(built.has(q), `${mode} ${seed} ${t.s.units[id].name}`).toBe(false);
      for (const id of two.units) for (const q of cells(id)) expect(house.cells.includes(q), `${mode} ${seed} ${t.s.units[id].name}`).toBe(true);
      expect([one.awake, two.awake]).toEqual([false, false]);
    }
  });
  it('closer scn.pale-city-2 (13530, 13486): the Coins of the Reagents themselves, of Chests, and of Monster CV are compared, and the panel shows the same sum', () => {
    const t = scene(L, { mode: 'pvpve', size: 1 }).clear(true), c = 2 + 4 * t.s.apl;
    for (const k of ['rc1', 'rc2']) { t.use('A1', k, 'loot'); t.end().round(); }
    t.set((s) => { for (const o of s.objs) if (o.x?.reagent) o.x = { ...o.x, coins: 0, items: [] }; });
    t.leave('A1'); t.leave('B1');
    t.set((s) => {
      // Two Reagents together are worth 2 x 2 x c. The rival has 1 Coin less in Monster CV and in loot, and a fortune in favours.
      s.parties[1]!.coins.push({ n: 2 * c, why: 'kill', banked: false, kind: 'cv' } as never, { n: 2 * c - 1, why: 'x', banked: false, kind: 'loot' } as never, { n: 99 * c, why: 'a favour', banked: false, kind: 'secondary' } as never);
    });
    expect(progress(t.s).find((x) => x.label === 'Coin Value' && x.side === 1)!.n).toBe(4 * c - 1);
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('closer scn.pale-city-2 (13530): it goes on while a Reagent lies on the ground, and ends when the last one is brought out', () => {
    const t = scene(L, { mode: 'pvpve', size: 2 }).clear(true);
    t.set((s) => { for (const o of s.objs) if (o.key === 'rc2' || o.key === 'rc3') o.gone = true; });
    t.use('A1', 'rc1', 'loot'); t.fell('A1'); if (t.s.ask?.point === 'act') t.end(); t.judge();
    expect(t.end_).toBeNull();
    const b = t.s.objs.find((o) => o.x?.reagent)!;
    t.use('B1', b.key); t.judge(); expect(t.end_).toBeNull();
    t.leave('B1').judge();
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

describe('closer: Intense Cold', () => {
  it('closer scn.pale-city-2.intense-cold (13526): an Ashen Vortex, which is fire, warms while it lasts, and holy light, fog, and a Downpour do not', () => {
    const t = icy(1), at = t.t.sq(t.x + 1, t.y);
    const zone = (ent: string, name: string): number => { const { t: b } = icy(1); b.set((s) => { s.zones.push({ id: 901, r: '', ent, own: b.id('A1'), side: 0, name, cells: [at], until: { k: 'adventure' } } as never); }); return cold(b); };
    expect(zone('pow.sorcery.ashen-vortex', 'Ashen Vortex')).toBe(0);
    expect(zone('itm.the-burning-bridge', 'The Burning Bridge')).toBe(1);
    expect(zone('pow.druidic.fog-bank', 'Fog Bank')).toBe(1);
    const { t: b } = icy(1);
    b.ops('A1', [{ op: 'weather', until: 'adventure', rule: 'pow.druidic.weather-shift-downpour#do.0.rule' } as never]);
    expect(cold(b)).toBe(1);
  });
  it('closer scn.pale-city-2.intense-cold (13526): the zone that the Power really lays, until the end of the round, warms at the end of the round', () => {
    const { t, x, y } = icy(2, {});
    t.put('A2', t.sq(x + 6, y)).set((s) => { const u = s.units[t.id('A2')]; u.powers = ['pow.sorcery.ashen-vortex']; u.ab![3] = 40; u.ab![2] = 40; u.nrg = u.nrgMax = 30; u.hp = u.hpMax = 60; u.ap = u.apMax = 5; });
    t.start('A2').act('power:pow.sorcery.ashen-vortex', { at: [x + 3, y] } as never).end();
    const z = t.s.zones.find((q) => q.name === 'Ashen Vortex')!;
    expect(z.ent ?? z.r).toMatch(/ashen-vortex/);
    t.put('A1', z.cells[0]);
    expect(cold(t)).toBe(0);
    expect(cold(t), 'the next round, when it is gone').toBe(1);
  });
  it('closer scn.pale-city-2.intense-cold (13526): a diagonal neighbour is within 1" (2.6, owner), and a Lantern set down warms until it is hooded', () => {
    const { t, x, y } = icy(2, { A2: [{ e: 'gear.torch', q: 1, slot: 'off' }] });
    t.put('A2', t.sq(x + 1, y + 1));
    expect(half(t, t.id('A1'), t.id('A2'))).toBeGreaterThan(2);
    expect(cold(t)).toBe(0);
    const { t: b } = icy(1, { A1: [{ e: 'gear.lantern', q: 1, slot: 'off' }] });
    b.start('A1').act('item:0').end();
    const o = b.s.objs.find((q) => q.name === 'Lantern')!;
    expect(b.u('A1').items.some((i) => i.e === 'gear.lantern' && i.q > 0)).toBe(false);
    expect(cold(b)).toBe(0);
    b.start('A1').act(`interact:${o.id}:fx.gear.placed-lantern#act.hood`).end();
    expect(cold(b)).toBe(1);
  });
  it('closer scn.pale-city-2.intense-cold (13526): inside every building with a floor, and in its doorways, nobody is cold', () => {
    const t0 = scene(L, { size: 2 });
    const l = t0.s.map.features.filter((f) => /^(bd\d|bd\dd\d)$/.test(f.id) && (f.sem?.includes('floor') || f.sem?.includes('doorway')));
    expect(l.length).toBeGreaterThan(4);
    for (const f of l) for (const q of [f.cells[0], f.cells[f.cells.length - 1]]) {
      const t = strip(scene(L, { size: 2 }).clear(true)).put('A1', q);
      if (t.u('A1').sq === q) expect(cold(t), `${f.id} ${q}`).toBe(0);
    }
  });
});

describe('closer: Swirling Vials', () => {
  const duel = (a: Record<string, unknown> = {}) => { const t = table({ rows: ['.GA....', '.......'], who: { G: { m: G }, A: { plain: [0, 0, 0, 0], side: 0, ...a } } }); return t.set((s) => { s.units[t.id('G')].mon!.spent[SPRAY] = true; }); };
  type Dmg = { u: number; n: number; type: string };
  it('closer mon.alchemical-golem.swirling-vials (13501): one 1d4 and one 1d8 + APL/2, once, with no universal rider of a Critical Hit', () => {
    for (const apl of [1, 5]) {
      const t = duel().set((s) => { s.apl = apl; });
      t.dice([6, 1, 'Recharge'], [4, 3], [8, 8], [8, 2], [20, 20]);
      const hp = t.u('A').hp;
      t.start('G');
      expect(hp - t.u('A').hp).toBe(10 + (apl === 5 ? 2 : 0));
      expect(t.evs('damage').map((e) => (e as unknown as Dmg).type)).toEqual(['fire']);
      expect(t.u('A').cond).toEqual([]);
      expect(t.left).toBe(0);
    }
  });
  it('closer mon.alchemical-golem.swirling-vials (13501): the type is known when the attack is declared, before anybody chooses a Reaction', () => {
    const t = duel({ ap: 4 });
    t.dice([6, 1, 'Recharge'], [4, 4], [8, 5]).start('G');
    const at = (f: (e: { t: string; d?: number; types?: string[] }) => boolean): number => t.ev.findIndex((e) => f(e as never));
    const type = at((e) => e.t === 'roll' && e.d === 4), told = at((e) => e.t === 'attack' && e.types?.join() === 'poison'), window = at((e) => e.t === 'react.window'), hit = at((e) => e.t === 'damage.roll');
    expect(type).toBeGreaterThan(0);
    expect([type < told, told < window, window < hit]).toEqual([true, true, true]);
    expect(t.asked.some((q) => q.point === 'react')).toBe(true);
  });
  it('closer mon.alchemical-golem.swirling-vials (13501): a Dodge avoids the damage and the Push of a Critical Hit, for it was no hit', () => {
    const t = duel();
    t.set((s) => { s.units[t.id('A')].ap = 4; }).say('react.dodge').dice([6, 1, 'Recharge'], [4, 1], [8, 8], [8, 1], [20, 20]);
    const hp = t.u('A').hp, sq = t.u('A').sq;
    t.start('G');
    expect([t.u('A').hp, t.u('A').sq]).toEqual([hp, sq]);
  });
  it('closer mon.alchemical-golem.swirling-vials (13501, 1645, 1677): neither Block nor Parry answers acid, ice, fire, or poison, and Dodge does', () => {
    for (const type of [1, 2, 3, 4]) {
      const t = duel({ plain: [20, 0, 0, 0], ap: 4, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'shd.heater-shield', q: 1, slot: 'off' }] } });
      t.dice([6, 1, 'Recharge'], [4, type], [8, 4]).start('G');
      const ids = t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options.map((o) => o.id)).join(' ');
      expect(ids).toMatch(/react\.dodge/);
      expect(ids).not.toMatch(/react\.(block|parry)/);
    }
  });
  it('closer mon.alchemical-golem.swirling-vials (13501): without a Critical Hit there is no Check and no Push', () => {
    const t = duel();
    t.dice([6, 1, 'Recharge'], [4, 2], [8, 7]);
    const sq = t.u('A').sq;
    t.start('G');
    expect(t.u('A').sq).toBe(sq);
    expect(t.evs('check')).toHaveLength(0);
    expect(t.left).toBe(0);
  });
});

/* ------------------------------------------------------------- sweep 3 */

describe('sweep 3: Groups before the parties, and heat', () => {
  /** Where the Monsters stand when the first Hero is to be deployed, and where they stand in Round 1. */
  const twice = (scenario: string, mode: 'pve' | 'pvpve', size: number, seed: number): { first: State; last: State } => {
    let s = newGame(db, { seed, scenario, mode, size }, picker(seed)).state, first: State | null = null;
    for (let i = 0; i < 400 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) {
      if (!first && s.units.some((u) => u.kind === 'monster' && u.at === 'in')) first = s;
      s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? [s.ask.options[0].id] }).state;
    }
    return { first: first!, last: s };
  };
  const stands = (s: State): string => s.units.filter((u) => u.kind === 'monster').map((u) => `${u.name} ${u.at} ${u.sq}`).join();
  it('sweep-3 scn.pale-city-1 (13448, 14965): the Groups stand Resting, at their distances, when the first Hero is placed, and nothing moves them afterwards', () => {
    for (const size of [1, 3, 4]) for (let seed = 21; seed <= 24; seed++) {
      const { first, last } = twice(S, 'pvpve', size, seed), w = first.map.w;
      expect(first.units.some((u) => u.kind === 'hero' && u.at === 'in')).toBe(false);
      expect(stands(last)).toBe(stands(first));
      const chests = first.objs.filter((o) => o.kind === 'chest').map((o) => o.sq), zones = [...first.map.zones.A, ...first.map.zones.B];
      // Only Random Monster Groups: a Secondary Objective has its own words for where its Monsters stand.
      for (const u of first.units.filter((x) => x.kind === 'monster' && first.groups[x.group - 1].x?.rnd)) {
        expect(u.at).toBe('in');
        expect(first.groups[u.group - 1].awake).toBe(false);
        expect(Math.min(...chests.map((c) => distHalf(w, u.sq, u.sz, c, 1))), `${seed} ${u.name}`).toBeGreaterThanOrEqual(12);
        expect(Math.min(...zones.map((c) => distHalf(w, u.sq, u.sz, c, 1))), `${seed} ${u.name}`).toBeGreaterThanOrEqual(16);
      }
    }
  });
  it('sweep-3 scn.pale-city-2 (13513, 13514): in the street and in the building before the first Hero is placed, for Party Sizes 1 to 4, and only the Golem is Awake', () => {
    for (const size of [1, 2, 3, 4]) for (let seed = 21; seed <= 23; seed++) {
      const { first, last } = twice(L, 'pvpve', size, seed), w = first.map.w;
      expect(stands(last)).toBe(stands(first));
      const built = new Set(first.map.features.filter((f) => ['building', 'doorway', 'upper-floor'].some((k) => f.sem?.includes(k))).flatMap((f) => f.cells)), house = first.map.features.find((f) => f.id === 'bd2')!.cells;
      const cells = (i: number): number[] => { const u = first.units[i], n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, k) => u.sq + (k % n) + ((k / n) | 0) * w); };
      const [one, two] = first.groups.filter((g) => g.x?.rnd);
      expect(one.units.flatMap(cells).filter((q) => built.has(q)), `${size} ${seed}`).toEqual([]);
      expect(two.units.flatMap(cells).filter((q) => !house.includes(q)), `${size} ${seed}`).toEqual([]);
      expect(first.groups.filter((g) => g.awake && !g.x?.sec).map((g) => g.name)).toEqual(['Alchemical Golem']);
    }
  });
  it('sweep-3 scn.pale-city-2.intense-cold (13526, 1791): a Hero who is Knocked Out in the street suffers it too, unless a fire burns beside them', () => {
    for (const fire of [false, true]) {
      const { t } = icy(1);
      // Whoever falls on the ice slides 2" (915), so the fire is laid where they lie.
      t.fell('A1');
      if (fire) t.set((s) => { s.zones.push({ id: 901, r: '', ent: 'scn.pale-city-2', own: -1, side: -1, name: 'Burning Webs', cells: [t.u('A1').sq + 1], until: { k: 'adventure' } } as never); });
      const n = t.evs('damage').length;
      t.fire('roundEnd');
      expect(t.evs('damage').slice(n)).toHaveLength(fire ? 0 : 1);
    }
  });
  it('sweep-3 scn.pale-city-2.intense-cold (13526): a ring of Wildfire warms who stands 1" from it, not 2", and only while it burns', () => {
    for (const [d, n] of [[1, 0], [2, 1]]) {
      const { t, x, y } = icy(1);
      t.set((s) => { s.zones.push({ id: 902, r: 'pow.druidic.wildfire-ring#do.0.rule', ent: 'pow.druidic.wildfire-ring', own: t.id('A1'), side: 0, name: 'Wildfire Ring', cells: [t.sq(x + d, y)], until: { k: 'adventure' } } as never); });
      const cold1 = (): number => { const k = t.evs('damage').length; t.fire('roundEnd'); return t.evs('damage').slice(k).filter((e) => (e as { ent?: string }).ent === `${L}.intense-cold`).length; };
      expect(cold1(), `${d}"`).toBe(n);
      t.set((s) => { s.zones = []; });
      expect(cold1()).toBe(1);
    }
  });
});
