// An independent audit of Plunder of the Frozen Ruins (13412), The Alchemist's Frozen Laboratory (13464), and the Alchemical Golem. Expected values are worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { table } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { load, ready, scene, type Scene } from './kit.ts';
beforeAll(async () => { await ready(); await load('scn-pale-city-1', 'gear', 'druidic-3', 'sorcery-2'); });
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
    t.put('A1', k).start('A1').set((s) => { s.units[t.id('A1')].ap = 1; });
    expect(t.no(t.way(k, 'unseal'))).toMatch(/AP/);
    expect(t.no(t.way(k, 'loot'))).not.toBeNull();
  });
  it('audit scn.pale-city-1.attracting-attention (13456): the fourth and fifth looting bring nobody, because the counter began again', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true), was = t.s.groups.length;
    for (const [i, n] of [1, 2, 3, 4, 5].entries()) {
      const k = chest(t, n);
      t.put('A1', k).start('A1').set((s) => { const u = s.units[t.id('A1')]; u.hp = u.hpMax; u.ab![2] = 60; });
      t.use('A1', k, n === 2 || n === 3 ? 'unseal' : 'loot');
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
