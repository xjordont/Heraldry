// RC531 audit, job 12: the changed clauses of sec-undermarches, scn-greenmark-2, scn-undermarches-2, camp-town, weapons, scroll-1, and scroll-2 entries.
// Every expected result is worked out by hand from source/Heraldry_RC531.md. Numbers in names are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { legal, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import U2 from '../../src/scenarios/scn-undermarches-2.scn.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { openCampaign, type Roll } from '../../src/campaign/index.ts';
import { viewOf } from '../../src/campaign/save.ts';
import { stock } from '../../src/campaign/town.ts';

let db: Db;
const BATCHES = ['sec-undermarches', 'scn-greenmark-2', 'scn-undermarches-2', 'camp-town', 'weapons', 'scroll-1', 'scroll-2', 'monsters-basic'];
beforeAll(async () => { await load(...BATCHES); db = await ready(...BATCHES); });

const SEC = (k: string): string => `sec.undermarches.${k}`;
const BRIDGE = SEC('unstable-rock-bridge-hazard'), SPRING = SEC('subterranean-spring-of-vigour');
const UM3 = 'scn.undermarches-3', GM3 = 'scn.greenmark-3', GM4 = 'scn.greenmark-4';
/** Only the rules of the objective: the Quake of the scenario stays out of the way. */
const calm = (t: Scene): Scene => t.set((s) => { s.global = s.global.filter((x) => !x.r.startsWith('fx.scn')); });
const go = (sec: string, o: Record<string, unknown> = {}): Scene => calm(scene(UM3, { size: 2, sec, lvl: 1, ...o })).clear(true);
const obj = (t: Table, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const paid = (t: Table, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const stand = (t: Table, who: string, q: number): Table => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = G2(s).elev[q]; });
const xy = (t: Table, q: number): [number, number] => [q % t.s.map.w, Math.floor(q / t.s.map.w)];

describe('sec-undermarches', () => {
  it('sec.undermarches.unstable-rock-bridge-hazard (11548): a combatant on the section that crumbles moves to the nearest legal space, 1" away', () => {
    const t = go(BRIDGE), o = obj(t, 'bridge')!, l = [...o.cells!], q = l[1];
    stand(t, 'A1', q);
    // 5 damage from one source: 1d6 shows 2, and the random section is the second of three. RC532: "A combatant on it must pass a DEX Check or suffer 1d6 blunt damage and become Prone; then move them to the nearest legal space."
    t.dice([6, 2], [3, 2], [20, 20]).hurt(o.body![0] as never, 'A2', 5);
    const u = t.u('A1');
    expect([t.left, obj(t, 'bridge')!.cells!.length, obj(t, 'bridge')!.cells!.includes(q), u.at, u.sq === q, distHalf(t.s.map.w, q, 1, u.sq, 1)]).toEqual([0, 2, false, 'in', false, 2]);
  });
  it('sec.undermarches.subterranean-spring-of-vigour (11563, 11564): one drink for each Hero who starts the adventure; with one of four gone, one drink is left over, and nobody finds the Geode yet', () => {
    // RC532 11562: "The Spring holds one drink for each Hero who starts the adventure, up to 4."
    const t = scene(UM3, { mode: 'pvpve', size: 2, sec: SPRING, lvl: 1 }).clear(true), drink = (w: string): Scene => { t.put(w, 'spring').start(w).dice([6, 1]).act(t.way('spring', 'drink')); t.end(); return t; };
    drink('A1');
    // A1 leaves play, and the Spring keeps its 4 drinks.
    t.set((s) => { s.units[t.id('A1')].at = 'escaped'; });
    drink('A2'); drink('B1');
    expect([paid(t, SPRING, 0), paid(t, SPRING, 1), !!obj(t, 'spring')]).toEqual([0, 0, true]);
    drink('B2');
    // The fourth drink is the last: 2 x (2 + 4 x 1) = 12.
    expect([paid(t, SPRING, 0), paid(t, SPRING, 1), obj(t, 'spring') ?? null]).toEqual([0, 12, null]);
  });
});

describe('scn-greenmark-2', () => {
  it('scn.greenmark-3 (12281, 12311): the Barricade is as long as the Trail is wide, and the Captain stands on the side of Wagon 2', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(GM3, { mode: 'pvpve', size: 4, seed }), why = `seed ${seed}`, f = t.s.map.features;
      const bar = f.find((x) => x.id === 'bar')!.cells, row = xy(t, bar[0])[1];
      const across = f.find((x) => x.id === 'trail')!.cells.filter((q) => xy(t, q)[1] === row);
      expect([...bar].sort((a, b) => a - b), why).toEqual([...across].sort((a, b) => a - b));
      expect(t.s.objs.filter((o) => o.kind === 'barricade').length, why).toBe(across.length);
      const side = (q: number): number => Math.sign(xy(t, q)[1] - row);
      expect([side(t.u('captain').sq), t.gap('captain', 'w2') <= 1], why).toEqual([side(t.obj('w2').sq), true]);
    }
  });
  it('mon.broodmother-spider (12377): she is a Beast', () => {
    expect(scene(GM4, { size: 2 }).u('brood').tags).toContain('beast');
  });
});

describe('scn-undermarches-2', () => {
  const fns = (U2 as unknown as { fns: Record<string, (c: unknown, a: number) => number> }).fns;
  it('mon.outpost-commander-deep-elf.command-underlings (13278): Deep Elves, Giant Black Widows, and Giant Tarantulas, and no other spider, such as a Broodmother Spider', () => {
    const t = table({ rows: ['ABCDE...', '........', '........'], who: { A: { m: 'mon.giant-black-widow' }, B: { m: 'mon.giant-tarantula' }, C: { m: 'mon.deep-elf-warrior' }, D: { m: 'mon.broodmother-spider' }, E: { m: 'mon.kobold' } } } as never);
    expect(['A', 'B', 'C', 'D', 'E'].map((k) => fns.underling({ s: t.s }, t.id(k)))).toEqual([1, 1, 1, 0, 0]);
  });
  it('mon.outpost-commander-deep-elf.command-underlings (13278): a Giant Black Widow within 6" deals 1 more damage, and none beyond', () => {
    const bonus = (gap: number): number[] => {
      const t = table({ rows: [`AW${'.'.repeat(gap)}C`], who: { C: { m: 'mon.outpost-commander-deep-elf' }, W: { m: 'mon.giant-black-widow' }, A: { plain: [0, 0, 0, 0], hp: 60 } } } as never);
      t.free().start('W');
      const r = t.evs('damage.roll')[0] as unknown as { flat: { n: number; why?: string }[] };
      return r.flat.filter((x) => x.why === 'Command Underlings').map((x) => x.n);
    };
    // A gap of 5 squares is 6": the Commander is within 6" of the Widow. A gap of 12 is beyond.
    expect([bonus(5), bonus(12)]).toEqual([[1], []]);
  });
  it('scn.undermarches-3 (13186): each Collapsed Tunnel edge is a 1" strip of Blocking Terrain along a battlefield edge', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(UM3, { size: 2, seed }), { w, h } = t.s.map;
      for (const id of ['cw', 'ce']) {
        const l = t.s.map.features.find((f) => f.id === id)!.cells, xs = new Set(l.map((q) => q % w)), ys = new Set(l.map((q) => (q / w) | 0));
        const strip = (xs.size === 1 && [0, w - 1].includes([...xs][0])) || (ys.size === 1 && [0, h - 1].includes([...ys][0]));
        expect([strip, l.every((q) => G2(t.s).type[q] === 3)], `${id}, seed ${seed}`).toEqual([true, true]);
      }
    }
  });
});

describe('camp-town', () => {
  const home = (n = 10): Roll => [20, n, 'Journey'];
  it('rule.11-2-4 (15569): the rival sees the Components of the other party as they were until the Town Phase ends, and then as they are', () => {
    expect(openCampaign(db)).toEqual([]);
    const t = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 5], [10, 5]).dice(home(), home()).win();
    expect([t.q.at, t.q.side]).toEqual(['town.act', 0]);
    const was = [...t.c.parties[0].comps];
    t.set((c) => { c.parties[0].comps.push('comp.the-vault'); });
    t.say('end');
    expect([t.q.at, t.q.side]).toEqual(['town.act', 1]);
    // Open information, but the change is revealed when the Town Phase ends: the rival does not see it yet, and its owner does.
    expect([viewOf(t.c, 1).parties[0].comps, viewOf(t.c, 0).parties[0].comps]).toEqual([was, [...was, 'comp.the-vault']]);
    t.free().say('end');
    expect(t.c.phase).not.toBe('town');
    expect(viewOf(t.c, 1).parties[0].comps).toEqual([...was, 'comp.the-vault']);
  });
  it('town.buy-and-sell-goods (15592): enhanced items from the Tier 1 and Tier 2 Enhanced tables at list price, and every other one, and a permanent special item, only by Commission Rare Item', () => {
    // RC532 15591: "items from the Tier 1 and Tier 2 Enhanced tables at list price. Every other enhanced item, and every permanent special item, requires Commission Rare Item."
    const l = stock(1), of = (f: (x: (typeof l)[number]) => boolean) => l.filter(f);
    expect(of((x) => x.item.e === 'wpn.longsword' && !x.item.qual).map((x) => x.how)).toEqual(['market']);
    const enhanced = of((x) => !!x.item.qual?.length && x.rarity !== 'rare' && x.rarity !== 'very rare' && x.rarity !== 'legendary' && !x.no);
    expect(enhanced.length).toBeGreaterThan(0);
    expect(new Set(enhanced.filter((x) => x.tier < 3).map((x) => x.how))).toEqual(new Set(['market']));
    expect(new Set(enhanced.filter((x) => x.tier > 2).map((x) => x.how))).toEqual(new Set(['commission']));
    // Tier 4: "only if the party's current APL is 7+; that item's purchase price increases by 25%".
    const four = (apl: number) => stock(apl).filter((x) => !!x.item.qual?.length && x.tier === 4);
    expect([four(6).some((x) => x.how), four(7).every((x) => x.how === 'commission' && x.cost === x.price! + Math.floor(x.price! / 4))]).toEqual([false, true]);
    expect(of((x) => x.item.e === 'itm.ember-dagger').map((x) => x.how)).toEqual(['commission']);
  });
});

describe('weapons', () => {
  it('trait.versatile (3669): with the other hand empty a Longsword Parries two-handed with the higher die, and beside a Buckler with the lower', () => {
    const parry = (items: { e: string; q: number }[], d: number): number => {
      const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.mace', q: 1 }] } }, B: { plain: [3, 0, 0, 0], side: 1, hp: 40, rec: { items } } } } as never).start('A');
      t.say('react.parry').dice([6, 3], [d, 2, 'Parry']).act('attack:0', 'B');
      expect(t.left).toBe(0);
      return (t.evs('parry')[0] as unknown as { dice: { d: number }[] }).dice[0].d;
    };
    expect([parry([{ e: 'wpn.longsword', q: 1 }], 10), parry([{ e: 'wpn.longsword', q: 1 }, { e: 'shd.buckler', q: 1 }], 8)]).toEqual([10, 8]);
  });
  it('rule.7-9.throwing-knives (3755): the Item Quality of a set goes with every knife in it, the third as the first', () => {
    const t = table({ rows: ['A...B'], who: { A: { plain: [0, 2, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.throwing-knives', q: 3, qual: ['qual.w.silvered'] }] } }, B: { plain: [0, 0, 0, 0], side: 1, hp: 90 } } } as never).start('A').free();
    for (let i = 0; i < 3; i++) t.act('attack:0:thrown', 'B');
    expect(t.evs('damage.roll').map((e) => (e as unknown as { name: string }).name)).toEqual(['Silvered Throwing Knives', 'Silvered Throwing Knives', 'Silvered Throwing Knives']);
  });
});

describe('scrolls', () => {
  const OK: [number, number][] = [[20, 15], [20, 15]];
  const hero = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: items.map((e) => ({ e, q: 1 })) }, ...x });
  const open = (items: string[], who: Record<string, Who>, rows: string[]): Table => table({ rows, who: { A: hero(items, { ap: 9 }), ...who } } as never).start('A');
  it('scr.arcane.t3.scroll-of-teleport (4615): a Knocked Out adjacent ally may be brought to a space beside the destination', () => {
    const t = open(['scr.arcane.t3.scroll-of-teleport'], { C: hero([], { hp: 0 }), B: { plain: [0, 0, 0, 0], side: 1, hp: 20 } }, ['AC' + '.'.repeat(25) + 'B', '.'.repeat(28)]);
    expect(t.u('C').hp).toBe(0);
    t.dice(...OK).act('item:0', [20, 0], 'C');
    const [x, y] = xy(t, t.u('C').sq);
    expect([t.u('A').sq === t.sq(20, 0), Math.abs(x - 20) <= 1 && y <= 1, t.u('C').hp]).toEqual([true, true, 0]);
  });
  it('scr.arcane.t1.scroll-of-expeditious-retreat (4576): the enemy who was nearest counts, also one out of LOS', () => {
    const t = open(['scr.arcane.t1.scroll-of-expeditious-retreat'], { B: { plain: [0, 0, 0, 0], side: 1, hp: 20 } }, ['.....A.#B.......', '................']);
    t.dice(...OK).act('item:0');
    // RC532 4573: "you cannot willingly end a movement closer to the enemy who was nearest to you when you read this scroll". It no longer asks for LOS.
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(6, 0))).toBeNull();
  });
});
