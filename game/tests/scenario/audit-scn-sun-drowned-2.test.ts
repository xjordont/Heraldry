// The audit of Tomb of the Sunken Kings (13949) and The Sandwyrm's Lair (14017). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { ctx } from '../../src/engine/flow.ts';
import { placeAt } from '../../src/engine/place.ts';
import { engaged } from '../../src/engine/space.ts';
import type { Op } from '../../src/engine/types.ts';
import { primaryNow } from '../../src/monsters/index.ts';

const T = 'scn.sun-drowned-3', D = 'scn.sun-drowned-4', H = 'mon.tomb-herald', W = 'mon.great-sandwyrm', PLATE = `${T}.ancient-hazards`;
beforeAll(async () => { await load('scn-sun-drowned-2'); });
let np = 0;
const run = (t: Table, who: string, ops: Op[], names: Record<string, unknown> = {}): Table => { const k = `fx.at.p${np++}`, u = t.id(who); C.addProg(`${k}#do`, k, ops); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] })); };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const tomb = (o: SceneOpts = {}): Scene => scene(T, o).clear();
const lair = (o: SceneOpts = {}): Scene => scene(D, o).clear();
const kind = (t: Scene, k: string) => t.s.objs.filter((o) => o.kind === k);
const tough = (hp = 90) => ({ plain: [0, 0, 0, 0], hp });
const big = (extra: string, h = 3): string[] => [`W..${extra}`, ...Array(h - 1).fill('.'.repeat(3 + extra.length))];
const field = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { W: { m: W }, ...who } } as never);
const herald = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { G: { m: H }, ...who } } as never);
const sink = (t: Table, who = 'W'): void => { run(t, who, [{ op: 'spend', id: `${W}.burrow-and-emerge` }, { op: 'custom', fn: 'sd2Sink' }]); };
const under = (t: Table, who = 'W'): boolean => !!t.u(who).x?.burrow;

describe('audit: the Tomb', () => {
  it('audit scn.sun-drowned-3 (13961, 14990, 14996): 1, 2, 3, and 3 Sarcophagi for 1 to 4 Heroes, and always 3 in competitive play', () => {
    for (const [size, n] of [[1, 1], [2, 2], [3, 3], [4, 3]]) expect(kind(tomb({ size }), 'sarcophagus')).toHaveLength(n);
    expect(kind(tomb({ size: 1, mode: 'pvpve' }), 'sarcophagus')).toHaveLength(3);
  });
  it('audit scn.sun-drowned-3 (13971, 13965): one Sarcophagus is one Treasure roll and one load, whatever the roll gives', () => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const t = tomb({ seed, lvl: 1 + (seed % 10) }), k = kind(t, 'sarcophagus')[0].key;
      t.say('yes').set((s) => { s.objs.find((o) => o.key === k)!.x!.open = 1; });
      t.use('A1', k, '#act.loot');
      expect(kind(t, 'loot')).toHaveLength(1);
      expect(t.no(t.way(k, '#act.loot'))).not.toBeNull();
      n++;
    }
    expect(n).toBe(40);
  });
  it('audit scn.sun-drowned-3 (14013): the party that escapes wins, however rich the one that stayed inside', () => {
    const t = tomb({ mode: 'pvpve', size: 1 });
    t.ops('B1', [{ op: 'coins', n: '500' }]);
    t.leave('A1');
    expect(t.end_).toBeNull();
    expect(t.until(9).end_).toMatchObject({ winner: 0 });
  });
  it('audit scn.sun-drowned-3 (14013): when both escape, the higher total Coin Value wins', () => {
    const t = tomb({ mode: 'pvpve', size: 1 });
    t.ops('B1', [{ op: 'coins', n: '5' }]);
    t.leave('A1'); t.leave('B1');
    if (!t.end_) t.until(9);
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('audit scn.sun-drowned-3.sarcophagus-seals (14009): 1 AP does not open it, and what one Hero opened another may loot', () => {
    const t = tomb(), k = kind(t, 'sarcophagus')[0].key;
    t.put('A1', k).start('A1').set((s) => { s.units[t.id('A1')].ap = 1; s.units[t.id('A1')].ab = [30, 0, 0, 0]; });
    expect(t.no(t.way(k, '#act.force'))).toMatch(/AP/);
    t.set((s) => { s.units[t.id('A1')].ap = 2; }).act(t.way(k, '#act.force'));
    t.end().use('A2', k, '#act.loot');
    expect(kind(t, 'loot')[0].held).toBe(t.id('A2'));
  });
  it('audit scn.sun-drowned-3.desert-kings-trinket (14007): the loser of the extraction keeps none, and the Trinket is no Coin Value', () => {
    const t = tomb({ lvl: 3 }), k = kind(t, 'sarcophagus')[0].key;
    t.set((s) => { s.objs.find((o) => o.key === k)!.x!.open = 1; });
    t.say('yes').use('A1', k, '#act.loot');
    const l = kind(t, 'loot')[0], worth = JSON.stringify(l.cv);
    t.set((s) => { (s.objs[l.id].x ??= {}).trinket = 1; });
    expect(JSON.stringify(t.s.objs[l.id].cv)).toBe(worth);
    t.fire('battleEnd');
    expect(t.s.scen.lasting).toBeUndefined();
  });
});

describe('audit: Pressure Plates', () => {
  const setup = (dx: number, dy: number, hero = 'A1'): { t: Scene; p: { id: number; sq: number }; w: number } => {
    const t = tomb({ size: 2, seed: 3 }), p = kind(t, 'trap')[0], w = t.s.map.w;
    t.put('A2', t.s.map.zones.A[0]).put(hero, p.sq + dx + dy * w);
    return { t, p, w };
  };
  it('audit scn.sun-drowned-3.ancient-hazards (14005, 4658): the plate is a trap for whatever asks', () => {
    expect(C.rules.get(PLATE)!.spec.tags).toContain('trap');
  });
  it('audit scn.sun-drowned-3.ancient-hazards (14005): "a Hero" may neutralize it, a Hireling may not', () => {
    const { t, p } = setup(0, 2), id = `interact:${p.id}:${PLATE}#act.disarm`;
    t.start('A1');
    expect(t.no(id)).toBeNull();
    t.set((s) => { s.units[t.id('A1')].kind = 'hireling'; });
    expect(t.no(id)).not.toBeNull();
  });
  it('audit scn.sun-drowned-3.ancient-hazards (14005): a failed INT Check leaves the plate as it was', () => {
    const { t, p } = setup(0, 2);
    t.start('A1').set((s) => { const u = s.units[t.id('A1')]; u.ab = [0, 0, 0, 0]; u.luck = 0; });
    t.dice([20, 1, 'Check']).act(`interact:${p.id}:${PLATE}#act.disarm`);
    expect([!!t.s.objs[p.id].gone, !!t.s.objs[p.id].x?.spent]).toEqual([false, false]);
  });
  it('audit scn.sun-drowned-3.ancient-hazards (14005): 2" away is not within 1", and a Shift to 1" is', () => {
    const { t, p, w } = setup(0, 2), to = (q: number): [number, number] => [q % w, (q / w) | 0];
    // Stood 2" from it, in the corridor: a step to the side of the lane at 2" sets nothing off.
    const side = [1, -1].find((d) => { t.put('A1', p.sq + 2 * w).put('A1', p.sq + 2 * w + d); return t.u('A1').sq === p.sq + 2 * w + d; })!;
    t.put('A1', p.sq + 2 * w).start('A1');
    t.move(...to(p.sq + 2 * w + side));
    expect(!!t.s.objs[p.id].gone).toBe(false);
    t.move(...to(p.sq + 2 * w));
    expect(!!t.s.objs[p.id].gone).toBe(false);
    t.free().act('shift', to(p.sq + w));
    expect(!!t.s.objs[p.id].gone).toBe(true);
  });
});

describe('audit: the Tomb Herald', () => {
  it('audit mon.tomb-herald.terror-aura (14096): entering the Aura calls for no SPI Check, and 4" away neither', () => {
    // RC531 14096: "An enemy non-Monster combatant that starts their activation within 3" of this Monster", and no longer one entering it.
    const t = herald(['G......A', '........'], { A: plain });
    t.start('A').dice().move(3, 0);
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
    const far = herald(['G......A', '........'], { A: plain });
    far.start('A').dice().move(4, 0);
    expect(has(far, 'A', 'frightened')).toBe(false);
    const in2 = herald(['G......A', '........'], { A: plain });
    in2.start('A').dice().move(2, 0);
    expect([has(in2, 'A', 'frightened'), in2.left]).toEqual([false, 0]);
  });
  it('audit mon.tomb-herald.terror-aura (14096, 1359): a Push to within 3" calls for no Check', () => {
    // RC531 14096: only the start of an activation within 3" calls for the Check.
    const t = herald(['G...A..B'], { A: plain, B: { ...plain, side: 1 } });
    t.dice();
    run(t, 'B', [{ op: 'push', to: '$x', d: 1 }], { x: t.id('A') });
    expect([t.u('A').sq, has(t, 'A', 'frightened'), t.left]).toEqual([3, false, 0]);
  });
  it('audit mon.tomb-herald.desiccating-grasp (13983): 6" is within, 7" is not', () => {
    const six = herald(['G.....A'], { A: plain });
    six.dice([6, 1, 'Desiccating Grasp']).start('G');
    expect(six.u('A').hp).toBe(18);
    const seven = herald(['G......A'], { A: plain });
    seven.start('G');
    expect(seven.evs('damage').some((e) => (e as { ent?: string }).ent === `${H}.desiccating-grasp`)).toBe(false);
  });
  it('audit mon.tomb-herald.desiccating-grasp (13983): a Knocked Out Hero is a visible enemy too (7673), and the nearest one suffers it', () => {
    const t = herald(['GB.A'], { A: plain, B: plain });
    t.set((s) => { const b = s.units[t.id('B')]; b.hp = 0; });
    run(t, 'B', [{ op: 'cond', to: 'self', c: 'prone' }]);
    t.dice([6, 2, 'Desiccating Grasp']).start('G');
    // 1791: whoever suffers damage while Knocked Out marks a Wound.
    expect([t.u('A').hp, t.u('B').wounds, t.left]).toEqual([20, 1, 0]);
  });
  it('audit mon.tomb-herald.slam-of-ages (13986): no damage, no Check', () => {
    const t = herald(['GA'], { A: { plain: [0, 0, 0, 0], av: 30 } });
    run(t, 'G', [{ op: 'spend', id: `${H}.desiccating-grasp` }]);
    t.dice([6, 1, 'Recharge'], [10, 2, 'Slam']).start('G');
    expect([t.u('A').hp, has(t, 'A', 'weakened'), t.left]).toEqual([20, false, 0]);
  });
  it('audit mon.tomb-herald.undead (13990): no Poisoned and no Bleeding', () => {
    const t = herald(['G.A'], { A: plain });
    run(t, 'A', [{ op: 'cond', to: '$x', c: 'poisoned', d: 4 }, { op: 'cond', to: '$x', c: 'bleeding' }], { x: t.id('G') });
    expect(t.u('G').cond).toEqual([]);
  });
  it('audit mon.tomb-herald.vulnerable (13991): blunt damage is not doubled', () => {
    const t = herald(['G.A'], { A: plain }), hp = t.u('G').hp;
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '4', type: 'blunt', ignoreAv: true }], { x: t.id('G') });
    expect(hp - t.u('G').hp).toBe(4);
  });
});

describe('audit: under the sand', () => {
  it('audit mon.great-sandwyrm.burrow-and-emerge (14053): an attack with a weapon may target the marker', () => {
    const t = field(big('A...'), { A: { hero: 'hero.basic.ironscar' } });
    sink(t);
    // The marker is at (1, 1), and (2, 1) is beside it.
    t.start('A').move(2, 1);
    expect(t.no('attack:0', 'W')).toBeNull();
  });
  it('audit mon.great-sandwyrm.burrow-and-emerge (14053, 1475): the Sandwyrm is off the battlefield, so nobody is Engaged with the marker', () => {
    const t = field(big('.A'), { A: plain });
    sink(t);
    t.set((s) => { s.units[t.id('A')].sq = t.u('W').sq + 1; });
    expect(engaged(t.s, t.u('A'))).toBe(false);
  });
  it('audit mon.great-sandwyrm.burrow-and-emerge (14053): HP loss is no damage: they come up at the end, without an attack', () => {
    const t = field(['W...............', '................', '................', '...........A....'], { A: tough() });
    sink(t);
    run(t, 'A', [{ op: 'lose', to: '$x', roll: '2' }], { x: t.id('W') });
    t.start('W');
    expect([under(t), t.u('W').sz, t.u('A').hp]).toEqual([false, 3, 90]);
  });
  it('audit mon.great-sandwyrm.burrow-and-emerge (14053): damage from before the dive does not count', () => {
    const t = field(['W...............', '................', '................', '...........A....'], { A: tough() });
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }], { x: t.id('W') });
    sink(t);
    t.start('W');
    expect([under(t), t.u('A').hp]).toEqual([false, 90]);
  });
  it('audit mon.great-sandwyrm.burrow-and-emerge (14053): they come up beside a Hero, never over one', () => {
    const t = field(['W.........', '..........', '..........', '.....A....', '..........', '..........', '..........'], { A: tough() });
    sink(t);
    t.set((s) => { s.units[t.id('A')].sq = t.u('W').sq; });
    t.start('W');
    const u = t.u('W');
    expect([u.sz, under(t) && !t.u('W').x?.attacked]).toEqual([3, false]);
    expect(distHalf(t.s.map.w, u.sq, 3, t.u('A').sq, 1)).toBe(2);
    expect(t.u('A').hp).toBeLessThan(90);
  });
  it('audit mon.great-sandwyrm.swallow-whole (14054): if the adventure ends while they are burrowed, the swallowed lie Prone at the marker', () => {
    const t = lair({ size: 2 });
    t.start('sandwyrm').end();
    t.ops('sandwyrm', [{ op: 'remove', who: '$x', how: 'swallowed', rule: { name: 'Swallowed' } }, { op: 'custom', fn: 'sd2Sink' }], { x: t.id('A1') });
    t.fire('battleEnd');
    expect([t.u('A1').at, has(t, 'A1', 'prone')]).toEqual(['in', true]);
    expect(distHalf(t.s.map.w, t.u('sandwyrm').sq, 1, t.u('A1').sq, 1)).toBeLessThanOrEqual(3);
  });
});

describe('audit: the Sandwyrm strikes', () => {
  const maw = (nat: number, who: Record<string, unknown>): Table => { const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1, ...who } }); t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], ...(nat ? [[20, nat, 'Injuries'] as [number, number, string]] : [])).start('W'); return t; };
  it('audit mon.great-sandwyrm.swallow-whole (14054, 1781): a 3 at -2 is a 1: they are dead, and nobody is swallowed', () => {
    expect(maw(3, {}).u('A').at).toBe('dead');
  });
  it('audit mon.great-sandwyrm.swallow-whole (14054, 2226): without an Injuries Roll the -2 does not wait for the next one', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    run(t, 'A', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Resolve', on: [{ at: 'zeroAfter', do: [{ op: 'nowound', to: 'self' }] }] } }]);
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw']).start('W');
    expect([t.u('A').at, t.u('A').hp, t.evs('injury').length]).toEqual(['swallowed', 0, 0]);
    expect(t.u('A').x?.injuryMod).toBeUndefined();
  });
  it('audit mon.great-sandwyrm.swallow-whole (14054, 1781): a penalty that waited from elsewhere counts once with it, and is spent', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1 } });
    t.set((s) => { (s.units[t.id('A')].x ??= {}).injuryMod = -2; });
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 16, 'Injuries']).start('W');
    expect((t.evs('injury')[0] as unknown as { n: number }).n).toBe(12);
    expect([t.u('A').x?.injuryMod, t.u('A').x?.maw]).toEqual([undefined, undefined]);
  });
  it('audit mon.great-sandwyrm.swallow-whole (7766): when they fall, the swallowed are Prone beside where they were', () => {
    const t = maw(16, {});
    expect(t.u('A').at).toBe('swallowed');
    run(t.free(), 'A', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: t.id('W') });
    expect([t.u('A').at, has(t, 'A', 'prone')]).toEqual(['in', true]);
  });
  it('audit mon.great-sandwyrm.titanic-maw (14048): a Hero who keeps 1 HP is not swallowed', () => {
    const t = field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 7 } });
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw']).start('W');
    // 5 + APL 1.
    expect([t.u('A').at, t.u('A').hp]).toEqual(['in', 1]);
  });
  it('audit mon.great-sandwyrm.bursting-slam (14049): a passed STR Check, and no Push', () => {
    const t = field(big('A...'), { A: tough() }), sq = t.u('A').sq;
    t.dice([2, 2, 'which attack'], [10, 3, 'Bursting Slam'], [20, 20, 'Check']).start('W');
    expect([t.u('A').hp, t.u('A').sq, t.left]).toEqual([87, sq, 0]);
  });
  it('audit mon.great-sandwyrm.tremorsense (14055, 7771): through a wall at 9" on the ground, not at 10", and not in the air', () => {
    const at = (gap: number): Table => { const r = `...#${'.'.repeat(gap - 2)}A`; return field([`W${r.slice(1)}`, `...#${'.'.repeat(gap - 1)}`, `...#${'.'.repeat(gap - 1)}`], { A: plain }); };
    const seen = (t: Table): number => primaryNow(t.s, t.u('W')).tied.length;
    expect([seen(at(9)), seen(at(10))]).toEqual([1, 0]);
    const up = at(9);
    up.set((s) => { s.units[up.id('A')].z = 4; });
    expect(seen(up)).toBe(0);
  });
  it('audit mon.great-sandwyrm (14045): LVL and CV at both ends of the scale', () => {
    const of = (lvl: number) => { const u = lair({ size: 3, lvl }).u('sandwyrm'); return [u.lvl, u.hpMax, u.mon!.cv]; };
    // APL 3: 15 x 9 / 2 = 67, and 4 x 14. APL 7: 15 x 13 / 2 = 97, and 4 x 30.
    expect(of(3)).toEqual([6, 67, 56]);
    expect(of(7)).toEqual([10, 97, 120]);
  });
  it('audit mon.tomb-herald (13977): LVL and CV at both ends of the scale', () => {
    const of = (lvl: number) => { const u = tomb({ size: 3, lvl }).u('herald'); return [u.lvl, u.hpMax, u.av, u.mon!.cv]; };
    // APL 2: 15 x 7 / 2 = 52, and 3 x 10. APL 6: 15 x 11 / 2 = 82, and 3 x 26.
    expect(of(2)).toEqual([4, 52, 2, 30]);
    expect(of(6)).toEqual([8, 82, 4, 78]);
  });
  it('audit mon.tomb-herald.target-priority (13981): the next activation of that Hero ends it, and another object does not count', () => {
    const t = tomb({ size: 2 }), k = kind(t, 'sarcophagus')[0].key, prio = (): number[] => { t.set((s) => { const h = s.units[t.id('herald')]; h.mon!.primary = -1; }); return primaryNow(t.s, t.u('herald')).tied; };
    t.put('A1', k).put('herald', k).put('A2', t.u('herald').sq);
    t.start('A1').act(t.way(k, '#act.force')).end();
    expect(prio()).toEqual([t.id('A1')]);
    t.free().start('A1').end().start('A2').act(t.way(k, '#act.force')).end();
    expect(prio()).toEqual([t.id('A2')]);
  });
});

describe('audit: the Hoard', () => {
  it('audit scn.sun-drowned-4.looting-the-hoard (14068): the last roll at Tiers 2, 4, and 5', () => {
    for (const [lvl, pot, item] of [[3, 2, 2], [7, 4, 4], [9, 5, 4]]) {
      const said = new Set<string>();
      for (let seed = 1; seed <= 10; seed++) {
        const t = lair({ seed, lvl, mode: 'pvpve', size: 1 });
        t.start('sandwyrm').end().fell('sandwyrm', 'A1');
        t.put('A1', 'hoard').start('A1');
        const n = t.evs('note').length;
        t.act(t.way('hoard', '#act.loot'));
        for (const m of t.evs('note').slice(n).map((e) => (e as unknown as { text?: string }).text ?? '').join(';').matchAll(/Tier (\d) (Potions|Special Items)/gi)) said.add(`${m[2]} ${m[1]}`);
      }
      expect([...said].filter((x) => x.startsWith('Special'))).toEqual([`Special Items ${item}`]);
      expect(said.has(`Potions ${pot}`)).toBe(true);
    }
  });
  it('audit scn.sun-drowned-4.looting-the-hoard (14068): 1 AP is not enough, nor is 2" away', () => {
    const t = lair({ size: 1 });
    t.start('sandwyrm').end().fell('sandwyrm', 'A1');
    t.put('A1', 'hoard').start('A1').set((s) => { s.units[t.id('A1')].ap = 1; });
    expect(t.no(t.way('hoard', '#act.loot'))).toMatch(/AP/);
    const o = t.obj('hoard');
    t.set((s) => { s.units[t.id('A1')].ap = 3; s.units[t.id('A1')].sq = o.sq + 2; });
    expect(t.no(t.way('hoard', '#act.loot'))).not.toBeNull();
  });
  it('audit scn.sun-drowned-4 (14074): the looters win against a richer party, and the Sandwyrm alone does not end it', () => {
    const t = lair({ mode: 'pvpve', size: 1 });
    t.start('sandwyrm').end().fell('sandwyrm', 'A1');
    expect(t.end_).toBeNull();
    t.ops('A1', [{ op: 'coins', n: '5000' }]);
    t.use('B1', 'hoard', '#act.loot');
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('audit scn.sun-drowned-4 (14075): the Hoard not looted, the higher Coin Value wins over the damage', () => {
    const t = lair({ mode: 'pvpve', size: 1 });
    t.start('sandwyrm').end();
    t.hurt('sandwyrm', 'B1', 3).ops('A1', [{ op: 'coins', n: '5' }]).until(10);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('audit scn.sun-drowned-4 (14061, 14062, R-23): Group 1 within 3" of a dune ridge, and Group 2 within 3" of a Chest', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const t = scene(D, { seed, size: 4 }), w = t.s.map.w;
      const at = (m: string): number => t.s.map.marks[m][0];
      const dunes = t.s.map.features.filter((f) => f.id.startsWith('dr')).flatMap((f) => f.cells);
      expect(Math.min(...dunes.map((q) => distHalf(w, q, 1, at('g1'), 1)))).toBeLessThanOrEqual(6);
      expect(Math.min(...kind(t, 'chest').map((o) => distHalf(w, o.sq, 1, at('g2'), 1)))).toBeLessThanOrEqual(6);
      for (const g of t.s.groups.filter((x) => x.x?.rnd)) expect(g.awake).toBe(false);
    }
  });
});

describe('closing audit: the Terror Aura', () => {
  it('closer mon.tomb-herald.terror-aura (14096): "within 3"" is a distance through Blocking Terrain for whoever starts there, and walking up behind it calls for nothing', () => {
    // RC531 14096 measures "within 3" of this Monster" (7832), where RC529 spoke of the Aura (2.7.3).
    const start = herald(['G#A', '.#.', '.#.', '.#.', '.#.'], { A: plain });
    start.dice([20, 1, 'Terror Aura']).start('A');
    expect([has(start, 'A', 'frightened'), start.left]).toEqual([true, 0]);
    const enter = herald(['G#..A.', '.#....', '.#....', '.#....', '.#....'], { A: plain });
    enter.start('A').dice().move(3, 0);
    expect(has(enter, 'A', 'frightened')).toBe(false);
  });
  it('closer mon.tomb-herald.terror-aura (13992): starting in it is one Check, and moving about inside is none', () => {
    const t = herald(['G..A....', '........'], { A: plain });
    t.dice([20, 20, 'Terror Aura']).start('A');
    expect(t.left).toBe(0);
    t.dice().move(2, 0).move(2, 1);
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
  });
  it('closer mon.tomb-herald.terror-aura (13992): the Herald coming closer is not an enemy entering, nor is a fallen Herald an Aura', () => {
    const t = herald(['G.....A', '.......'], { A: plain });
    t.dice();
    run(t, 'G', [{ op: 'move', who: 'self', d: 4, toward: '$x', must: true, straight: true }], { x: t.id('A') });
    expect([distHalf(7, t.u('G').sq, 1, t.u('A').sq, 1) <= 6, has(t, 'A', 'frightened')]).toEqual([true, false]);
    const dead = herald(['G.....A', '.......'], { A: plain });
    run(dead, 'A', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: dead.id('G') });
    dead.start('A').dice().move(2, 0);
    expect(has(dead, 'A', 'frightened')).toBe(false);
  });
  it('closer mon.tomb-herald.terror-aura (14096, 9725, 497): beside a Demon, the Herald\'s Terror Aura is the same-named one, and one Check is made', () => {
    // RC531 14096 gives the Herald the universal Terror Aura (7859). Under 2.1.2 (497) the build counts two Terror Auras once, as it does for any two Monsters.
    const t = table({ rows: ['X.AG', '....', '....'], who: { G: { m: H }, X: { m: 'mon.demon' }, A: plain } } as never);
    t.dice([20, 20, 'Terror Aura']).start('A');
    expect(t.left).toBe(0);
  });
});

describe('closing audit: Pressure Plates', () => {
  const at = (dy: number, o: SceneOpts = {}): { t: Scene; p: { id: number; sq: number }; w: number; id: string } => {
    const t = tomb({ size: 2, seed: 3, ...o }), p = kind(t, 'trap')[0], w = t.s.map.w;
    t.put('A2', t.s.map.zones.A[0]).put('A1', p.sq + dy * w);
    return { t, p, w, id: `interact:${p.id}:${PLATE}#act.disarm` };
  };
  it('closer scn.sun-drowned-3.ancient-hazards (14005): neither a Hireling nor a Companion sets it off, and it waits for the first Hero', () => {
    const { t, p, w } = at(2);
    t.set((s) => { s.units[t.id('A1')].kind = 'hireling'; });
    t.start('A1').dice().move(p.sq % w, (p.sq / w | 0) + 1).end();
    expect(!!t.s.objs[p.id].gone).toBe(false);
    t.free().put('A1', p.sq + 3 * w).put('A2', p.sq + 2 * w).start('A2').set((s) => { s.units[t.id('A2')].ab = [0, 0, 0, 0]; });
    t.dice([20, 20, 'Check']).move(p.sq % w, (p.sq / w | 0) - 1);
    expect([!!t.s.objs[p.id].gone, t.left]).toEqual([true, 0]);
  });
  it('closer scn.sun-drowned-3.ancient-hazards (14005): the Interact needs LOS, and costs 1 AP', () => {
    const { t, p, w, id } = at(2);
    t.start('A1');
    expect(t.no(id)).toBeNull();
    t.set((s) => { s.units[t.id('A1')].ap = 0; });
    expect(t.no(id)).toMatch(/AP/);
    // A wall is raised between the two, three squares wide.
    const u = at(2);
    run(u.t, 'A1', [-1, 0, 1].map((d): Op => ({ op: 'terrain', at: `$w${d + 1}`, shape: { rect: [1, 1] }, type: 3, h: 6 })), Object.fromEntries([-1, 0, 1].map((d) => [`w${d + 1}`, placeAt(u.p.sq + w + d)])));
    u.t.start('A1');
    expect(u.t.no(id)).not.toBeNull();
  });
  it('closer scn.sun-drowned-3.ancient-hazards (14005, 4658): a 10-foot Pole sets it off, and spares the Hero', () => {
    const { t, p } = at(4), hp = t.u('A1').hp;
    t.dice();
    run(t, 'A1', [{ op: 'spring', at: `$x`, r: 2 }], { x: t.id('A1') });
    expect(!!t.s.objs[p.id].gone).toBe(false);
    t.put('A1', p.sq + 2 * t.s.map.w);
    run(t, 'A1', [{ op: 'spring', at: `$x`, r: 2 }], { x: t.id('A1') });
    expect([!!t.s.objs[p.id].gone, t.u('A1').hp, t.u('A1').cond.length]).toEqual([true, hp, 0]);
  });
  it('closer scn.sun-drowned-3.ancient-hazards (14005): 1, 2, or 3 plates from one roll, all on the board before a Hero is', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = tomb({ size: 1, mode: 'pvpve', seed }), l = t.laid, n = kind(t, 'trap').length;
      seen.add(n);
      const why = l.map((e) => { const x = e as unknown as { t: string; how?: string; name?: string; why?: string }; return x.t === 'roll' && x.why === 'Pressure Plates' ? 'roll' : x.t === 'place' && x.how === 'deploy' ? 'hero' : x.name === 'Pressure Plate' ? 'plate' : ''; }).filter(Boolean);
      expect(why.filter((x) => x === 'roll')).toHaveLength(1);
      expect(why.indexOf('hero')).toBeGreaterThan(why.lastIndexOf('plate'));
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });
});

describe('closing audit: the Burrow marker', () => {
  /** A stands beside the marker. */
  const beside = (who: Record<string, unknown> = { A: { hero: 'hero.basic.ironscar' } }): Table => {
    const t = field(big('.A......'), who);
    sink(t);
    return t.set((s) => { s.units[t.id('A')].sq = t.u('W').sq + 1; });
  };
  it('closer mon.great-sandwyrm.burrow-and-emerge (14053, 1475): nobody Engages the marker, walking away provokes nothing, and it can still be struck', () => {
    const t = beside(), hp = t.u('W').hp;
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('W'))]).toEqual([false, false]);
    t.start('A');
    expect(t.no('attack:0', 'W')).toBeNull();
    t.act('attack:0', 'W');
    expect(t.u('W').hp).toBeLessThan(hp);
    const n = t.u('A').hp;
    t.move(6, 1);
    expect(t.u('A').hp).toBe(n);
  });
  it('closer mon.great-sandwyrm.burrow-and-emerge (14053, 1475): once they emerge beside a Hero, the two are Engaged again', () => {
    const t = beside({ A: tough() });
    t.start('W');
    if (under(t)) throw new Error('still under');
    expect([t.u('W').sz, t.u('A').hp < 90, t.u('A').sq === t.u('W').sq]).toEqual([3, true, false]);
    // The Recharge was spent by the dive, so whether they go under again is the die's: either way the two rules agree.
    expect(engaged(t.s, t.u('A'))).toBe(distHalf(t.s.map.w, t.u('W').sq, 3, t.u('A').sq, 1) <= 3 && !under(t));
  });
  it('closer mon.great-sandwyrm.burrow-and-emerge (14053, 1475): another Monster beside the same Hero still Engages them', () => {
    const t = field(big('.A......').map((r, i) => (i === 0 ? r.replace(/\.$/, 'X') : r)), { A: plain, X: { m: 'mon.dire-wolf' } });
    sink(t);
    t.set((s) => { s.units[t.id('A')].sq = t.u('W').sq + 1; s.units[t.id('X')].sq = t.u('W').sq + 2; });
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('X')), engaged(t.s, t.u('W'))]).toEqual([true, true, false]);
  });
});

describe('closing audit: Swallow Whole', () => {
  const near = (who: Record<string, unknown> = {}): Table => field(big('A...'), { A: { plain: [0, 0, 0, 0], hp: 1, ...who } });
  it('closer mon.great-sandwyrm.swallow-whole (14054): a Hero whom something keeps at 1 HP is not swallowed, and carries no -2', () => {
    const t = near();
    run(t, 'A', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Ward', on: [{ at: 'zeroBefore', do: [{ op: 'survive', to: 'self', hp: 1 }] }] } }]);
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw']).start('W');
    expect([t.u('A').at, t.u('A').hp, t.u('A').x?.injuryMod, t.u('A').x?.maw]).toEqual(['in', 1, undefined, undefined]);
  });
  it('closer mon.great-sandwyrm.swallow-whole (14054, 1843): 18 at -2 is 16: back to 1 HP inside, and 1 AP with a STR or a DEX Check gets them out, Prone beside the Sandwyrm', () => {
    const t = near();
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 18, 'Injuries']).start('W').end();
    expect([t.u('A').at, t.u('A').hp]).toEqual(['swallowed', 1]);
    t.free().start('A');
    const ap = t.u('A').ap;
    t.set((x) => { x.units[t.id('A')].ab = [30, 30, 0, 0]; }).act('ability:core.swallowed#act.escape');
    expect([t.u('A').at, has(t, 'A', 'prone'), ap - t.u('A').ap]).toEqual(['in', true, 1]);
    expect(distHalf(t.s.map.w, t.u('W').sq, 3, t.u('A').sq, 1)).toBeLessThanOrEqual(3);
  });
  it('closer mon.great-sandwyrm.swallow-whole (14054, 1778): a third Wound is death without a roll, and nobody is swallowed', () => {
    const t = near();
    t.set((s) => { s.units[t.id('A')].wounds = 2; });
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw']).start('W');
    expect([t.u('A').at, t.left]).toEqual(['dead', 0]);
  });
  it('closer mon.great-sandwyrm.swallow-whole (14054): the Maw\'s -2 is gone from the next Injuries Roll of the same Hero', () => {
    const t = near();
    t.dice([2, 1, 'which attack'], [12, 5, 'Titanic Maw'], [20, 18, 'Injuries']).start('W').end();
    run(t.free(), 'A', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: t.id('W') });
    t.dice([20, 12, 'Injuries']);
    run(t, 'A', [{ op: 'lose', to: 'self', roll: '999', sure: true }]);
    expect(t.evs('injury').map((e) => (e as unknown as { n: number }).n)).toEqual([16, 12]);
  });
});

describe('sweep 3: the Terror Aura', () => {
  it('mon.tomb-herald.terror-aura (14096), sweep 3: whoever leaves and comes back within 3" in the same activation checks nothing more', () => {
    // RC531 14096: one Check at the start of the activation, and none for entering again.
    const t = herald(['G..A......', '..........', '..........'], { A: { ...plain, hp: 60 } });
    t.set((s) => { s.units[t.id('A')].ap = 3; });
    t.dice([20, 20, 'Terror Aura']).start('A').move(5, 0).dice().move(3, 1).move(2, 2);
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
  });
  it('mon.tomb-herald.terror-aura (14096), sweep 3: a teleport to within 3" calls for nothing, and the Herald and their own allies never check', () => {
    // RC531 14096: only the start of an activation within 3" calls for the Check.
    const t = herald(['G.......A', '.X.......'], { A: plain, X: { m: 'mon.skeleton-warrior' } });
    t.dice().run((g) => g.push('place', { u: t.id('A'), sq: t.sq(2, 0), by: -1, k: 'teleport' }));
    expect([has(t, 'A', 'frightened'), t.left]).toEqual([false, 0]);
    t.free().start('X');
    expect(has(t, 'X', 'frightened')).toBe(false);
  });
});
