// The audit of The Bandit's Toll (12159) and The Spider's Silk Route (12236). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { sum } from '../../src/engine/query.ts';
import { priority } from '../../src/monsters/target.ts';

const S3 = 'scn.greenmark-3', S4 = 'scn.greenmark-4', CAP = 'mon.toll-captain', BROOD = 'mon.broodmother-spider';
const FREE = 'ability:fx.scn-greenmark-2.webbed#act.free';
beforeAll(async () => { await load('scn-greenmark-2'); });

const hero = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 60 };
const armed = (e: string, slot = 'main') => ({ ...hero, rec: { items: [{ e, q: 1, slot }] } });
const field = (rows: string[], who: Record<string, unknown>, apl = 1): Table => table({ rows, who } as never).set((s) => { s.apl = apl; });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const fresh = (t: Table, ...who: string[]): void => { t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.ap = 3; u.acted = false; } }); };
const webs = (t: Table) => t.s.zones.filter((z) => z.name === 'Webbed Section');
const central = (t: Scene) => webs(t).find((z) => z.cells.includes(t.obj('b1').sq))!;
const quiet = (o: object = {}): Scene => scene(S4, o).clear(true);
const xy = (t: Table, q: number): [number, number] => [q % t.s.map.w, Math.floor(q / t.s.map.w)];

describe('audit: the Toll Captain', () => {
  it('mon.toll-captain (12197): the fractions of HP round down, and AV rises at APL 3 and 6', () => {
    const of = (size: number, lvl: number) => { const u = scene(S3, { size, lvl }).u('captain'); return [u.hpMax, u.av, u.lvl]; };
    // 5 x 1 x 5 / 2 = 12.5; 5 x 3 x 9 / 2 = 67.5.
    expect(of(1, 2)).toEqual([12, 2, 2]);
    expect(of(3, 6)).toEqual([67, 4, 6]);
  });
  it('mon.toll-captain.scimitar (12200): APL/2 rounds down, and an 8 explodes', () => {
    const t = field(['CA'], { C: { m: CAP }, A: hero }, 3);
    t.dice([8, 8], [8, 2]).start('C');
    expect([t.u('A').hp, t.left]).toEqual([60 - 8 - 2 - 1, 0]);
  });
  it('mon.toll-captain.shortbow (12201): not used at 13" without movement', () => {
    const t = field(['C............A'], { C: { m: CAP, cond: { immobilized: true } }, A: hero });
    t.dice().start('C');
    expect(t.u('A').hp).toBe(60);
  });
  it('mon.toll-captain.command-raiders (12205): the Bandit Shifts toward its own Primary Target, the nearest enemy it sees, a Knocked Out one too (D-869, X2)', () => {
    const t = field(['C....', '.....', 'K..B......A'], { C: { m: CAP }, B: { m: 'mon.bandit' }, A: hero, K: { ...hero, hp: 0, cond: { knockedOut: true, prone: true } } });
    const x = t.u('B').sq;
    t.start('C');
    expect(t.u('B').sq).toBe(x - 1);
  });
  it('mon.toll-captain.command-raiders (12205): one Bandit of two, every activation, and a Bandit Captain is not a Bandit', () => {
    const t = field(['C......', '.B.D...', '.....A.'], { C: { m: CAP }, B: { m: 'mon.bandit' }, D: { m: 'mon.bandit' }, A: { ...hero, hp: 500 } });
    const by = () => t.evs('attack').filter((e) => [t.id('B'), t.id('D')].includes((e.by ?? e.u) as number)).length;
    t.start('C').end();
    expect(by()).toBe(1);
    t.round(); fresh(t, 'C'); t.start('C');
    expect(by()).toBe(2);
    const u = field(['C...', '.K..', '..A.'], { C: { m: CAP }, K: { m: 'mon.bandit-captain' }, A: hero });
    u.start('C');
    expect(u.evs('attack').filter((e) => (e.by ?? e.u) === u.id('K'))).toHaveLength(0);
  });
  it('mon.toll-captain.command-raiders (12205): the Captain acts afterwards even when the Bandit has no target', () => {
    const t = field(['BCA'], { C: { m: CAP }, B: { m: 'mon.bandit', cond: { blinded: true } }, A: hero });
    t.start('C');
    expect(t.evs('attack').some((e) => (e.by ?? e.u) === t.id('C'))).toBe(true);
  });
  it('mon.toll-captain.parry (12206): attacks from two Heroes, by any damage, are each parried, and it uses no AP or Reaction', () => {
    const t = field(['ACB'], { C: { m: CAP, hp: 40 }, A: armed('wpn.longsword'), B: armed('wpn.mace') });
    const ap = t.u('C').ap;
    t.start('A').dice([8, 4], [8, 6]).act('attack:0', 'C').end();
    t.start('B').dice([6, 4], [8, 6]).act('attack:0', 'C');
    expect([t.u('C').hp, t.u('C').ap, t.evs('parry').length, t.left]).toEqual([40, ap, 2, 0]);
  });
  it('mon.toll-captain.parry (12206): the total of an exploded attack counts, and a failure applies AV once', () => {
    const t = field(['AC'], { C: { m: CAP, hp: 40 }, A: armed('wpn.longsword') });
    // 8 + 3 = 11 against 7: 11 - 2.
    t.start('A').dice([8, 8], [8, 3], [8, 7]).act('attack:0', 'C');
    expect(t.evs('parry')).toHaveLength(1);
    expect(40 - t.u('C').hp).toBe(9);
  });
  it('mon.toll-captain.parry (12206): a natural 1 takes the AV from that attack alone', () => {
    const t = field(['AC'], { C: { m: CAP, hp: 40 }, A: armed('wpn.longsword') });
    t.start('A').dice([8, 5], [8, 1]).act('attack:0', 'C');
    expect(40 - t.u('C').hp).toBe(5);
    t.dice([8, 5], [8, 5], [8, 2]).act('attack:0', 'C');
    // Multiple Attacks: the lower of 5 and 5, less AV 2.
    expect(40 - t.u('C').hp).toBe(5 + 3);
  });
  const av = (t: Scene): number => sum(t.s, 'av', t.id('captain'));
  it('mon.toll-captain.take-hostage (12207): it begins as well when a Hero is brought next to the Captain without a Move', () => {
    const t = scene(S3, { size: 2 }).clear(), c = t.obj('w2').sq;
    t.put('captain', c + 1).put('A1', c + 6).put('A2', 0).set((s) => { s.units[t.id('captain')].hp = 5; });
    t.say('yes').ops('A1', [{ op: 'teleport', who: 'self', d: 8, where: `dist($sq, $x) <= 1` } as never], { x: t.id('captain') });
    expect(t.gap('A1', 'captain')).toBeLessThanOrEqual(1.5);
    expect(av(t)).toBe(1);
  });
  it('mon.toll-captain.take-hostage (12207): while it holds Wagon 2, Wagon 1 can be looted; when the Captain dies, Wagon 2 too', () => {
    const t = scene(S3, { size: 4 }).clear(), c = t.obj('w2').sq;
    t.put('captain', c + 1).put('A1', c + 2).set((s) => { s.units[t.id('captain')].hp = Math.floor(s.units[t.id('captain')].hpMax / 4) + 1; });
    t.hurt('captain', 'A1', 1);
    expect(av(t)).toBe(1);
    t.put('A2', 'w1').start('A2');
    expect(t.no(t.way('w1'))).toBeNull();
    t.end().put('A3', 'w2').start('A3');
    expect(t.no(t.way('w2'))).toBeTruthy();
    t.fell('captain', 'A1');
    expect(t.no(t.way('w2'))).toBeNull();
  });
});

describe('audit: The Bandit\'s Toll', () => {
  it('scn.greenmark-3.the-barricade (12221): a Hero attacks one section, and its AV of 2 counts', () => {
    const t = scene(S3, { size: 2, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] as never } } }).clear(true), b = t.obj('barricade1'), body = b.body![0];
    t.put('A1', b.sq + t.s.map.w).start('A1');
    const hp = t.s.units[body].hp;
    t.act('attack:0', body);
    const e = t.evs('damage').find((x) => x.u === body);
    expect(hp).toBe(15);
    expect(15 - t.s.units[body].hp).toBe(e ? e.n : 0);
    expect(t.s.units[t.obj('barricade2').body![0]].hp).toBe(15);
  });
  it('scn.greenmark-3.bandit-reinforcements (12223): they give 0 CV (11037), and in solo play chance settles equal edges', () => {
    const t = scene(S3, { size: 4 }).clear();
    t.put('captain', 3 * 36 + 3).until(4);
    const l = t.s.units.filter((u) => u.key === 'mon.bandit' && u.at === 'in');
    expect(l).toHaveLength(1);
    expect(l[0].sq % 36 === 0 || l[0].sq < 36).toBe(true);
    const c = t.coins();
    t.fell(l[0].id as never, 'A1');
    expect(t.coins()).toBe(c);
  });
  it('scn.greenmark-3.looting-wagons (12225): a Wagon is looted once, and not from 2" away', () => {
    const t = scene(S3, { size: 2 }).clear();
    t.put('captain', 0).put('A1', t.obj('w2').sq + 2).start('A1');
    expect(t.no(t.way('w2'))).toBeTruthy();
    t.end(); fresh(t, 'A1');
    t.use('A1', 'w2', 'loot');
    expect(t.no(t.way('w2'))).toBeTruthy();
    expect(t.j.tally('wagons')).toBe(1);
  });
  it('scn.greenmark-3 (12229): the Captain\'s death without half the Wagons does not end it, nor the Wagons without his death', () => {
    const t = scene(S3, { mode: 'pvpve', size: 2 }).clear().fell('captain', 'A1').judge();
    expect(t.end_).toBeNull();
    const u = scene(S3, { mode: 'pvpve', size: 2 }).clear();
    for (const [h, w] of [['A1', 'w1'], ['B1', 'w2'], ['A2', 'w3']]) { u.use(h, w, 'loot').end(); }
    expect(u.end_).toBeNull();
  });
});

describe('audit: the Broodmother', () => {
  const den = (rows: string[], who: Record<string, unknown>): Table => field(rows, { M: { m: BROOD }, ...who });
  it('mon.broodmother-spider (12264): halves round down', () => {
    // 5 x 1 x 7 / 2 = 17.5; LVL 2 + 2; AV 2.
    const u = scene(S4, { size: 1, lvl: 2 }).u('brood');
    expect([u.hpMax, u.lvl, u.av]).toEqual([17, 4, 2]);
  });
  it('mon.broodmother-spider.venomous-fangs (12271): one bite in each activation, with APL/2 rounded down', () => {
    const t = den(['MA', '..'], { A: { ...hero, cond: { immobilized: true } } });
    t.set((s) => { s.apl = 5; }).dice([10, 4], [20, 20]).start('M');
    expect([t.u('A').hp, t.left]).toEqual([60 - 4 - 2, 0]);
  });
  it('mon.broodmother-spider.potent-poison (12275): no damage, no Check', () => {
    const t = den(['MA', '..'], { A: { ...hero, av: 30, cond: { immobilized: true } } });
    t.dice([10, 6]).start('M');
    expect([t.u('A').hp, t.left, has(t, 'A', 'poisoned')]).toEqual([60, 0, false]);
  });
  it('mon.broodmother-spider.web-barrage (12276): each combatant in the area, so her own Tarantula too', () => {
    const t = den(['M.....AT....', '............'], { A: hero, T: { m: 'mon.giant-tarantula' } });
    t.start('M');
    expect([has(t, 'A', 'immobilized'), has(t, 'T', 'immobilized')]).toEqual([true, true]);
  });
  it('mon.broodmother-spider.web-barrage (12276): it is made again on a target who is free, and not on one still held', () => {
    const t = den(['M......A..........', '..................'], { A: { ...hero, hp: 500 } });
    t.start('M').end();
    expect(webs(t)).toHaveLength(1);
    fresh(t, 'M'); t.start('M').end();
    expect(webs(t)).toHaveLength(1);
    t.set((s) => { const a = s.units[t.id('A')]; a.cond = []; a.sq = 14; }); fresh(t, 'M'); t.start('M');
    expect(webs(t)).toHaveLength(2);
  });
  it('mon.broodmother-spider.web-barrage (12276): the one it holds can be cut free, outside the new section', () => {
    const t = den(['M.......A.........', '..................', '..................'], { A: { ...hero, plain: [30, 9, 0, 0] } });
    t.start('M').end();
    const z = webs(t)[0]; fresh(t, 'A');
    t.set((s) => { s.units[t.id('M')].at = 'gone'; });
    for (let i = 0; i < 9 && has(t, 'A', 'immobilized'); i++) { if (i) { t.end(); fresh(t, 'A'); } t.start('A').say('STR').act(FREE, 'A'); }
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(z.cells).not.toContain(t.u('A').sq);
  });
  it('mon.broodmother-spider.web-walker (12277): she ends her activation in a section without a Check or Immobilized', () => {
    const t = den(['M...A.....', '..........'], { A: { ...hero, hp: 500 } });
    t.start('M').end();
    expect(webs(t)[0].cells).toContain(t.u('M').sq);
    expect(has(t, 'M', 'immobilized')).toBe(false);
  });
  it('mon.broodmother-spider.web-walker (12277): a combatant who ignores rain does not ignore webs', () => {
    const t = den(['M........A....', '..............'], { A: { ...hero, rules: ['bg.sailor'] } });
    t.start('M').end();
    const left = Math.min(...webs(t)[0].cells.map((c) => c % t.s.map.w));
    t.set((s) => { const a = s.units[t.id('A')]; a.cond = []; a.sq = left - 1; s.units[t.id('M')].at = 'gone'; });
    expect(legal.pathInfo(t.s, t.u('A'), 'walk', [[left, 'w']])!.cost).toBe(4);
  });
  it('mon.broodmother-spider.target-priority (12268): it ends with their next activation, and an attack on her is no reason', () => {
    const t = scene(S4, { size: 2 }).clear(), pref = (w: string): number => priority(t.s, t.u('brood'), t.u(w))!;
    t.put('escort1', t.u('A2').sq + 1); fresh(t, 'A2'); t.start('A2').act('attack:0', 'escort1').end();
    expect(pref('A2')).toBe(1);
    t.round(); fresh(t, 'A2'); t.start('A2').end();
    expect(pref('A2')).toBe(0);
    t.put('A1', t.u('brood').sq + 2); fresh(t, 'A1'); t.start('A1').act('attack:0', 'brood').end();
    expect(pref('A1')).toBe(0);
  });
});

describe('audit: The Spider\'s Silk Route', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) for (const size of [1, 2]) it(`scn.greenmark-4 (12279): the resting pair starts in one Webbed Section, ${size} a side, seed ${seed}`, () => {
    const t = scene(S4, { size, seed }), rest = t.s.groups[t.u('brood').group].units.map((i) => t.s.units[i].sq);
    const homes = webs(t).filter((z) => rest.every((q) => z.cells.includes(q)));
    expect(homes).toHaveLength(1);
    expect(homes[0]).not.toBe(central(t));
  });
  it('scn.greenmark-4.webbed-sections-movement-penalty (12289): forced movement into a section asks the Check too', () => {
    // 2", because each inch into Difficult Terrain counts double.
    const t = quiet({ size: 2 }), z = central(t), top = Math.min(...z.cells), w = t.s.map.w;
    t.put('A2', top - w).put('A1', top - 2 * w).dice([20, 2]).ops('A1', [{ op: 'push', to: '$x', d: 2 } as never], { x: t.id('A2') });
    expect([t.u('A2').sq, has(t, 'A2', 'immobilized'), t.left]).toEqual([top, true, 0]);
  });
  it('scn.greenmark-4.webbed-sections-movement-penalty (12289): an adjacent enemy Hero cannot cut them free', () => {
    const t = quiet({ mode: 'pvpve', size: 2 }), z = central(t), top = Math.min(...z.cells);
    t.put('A1', top).start('A1').dice([20, 2]).end().free();
    t.put('B1', top - t.s.map.w); fresh(t, 'B1'); t.start('B1');
    expect(t.no(`${FREE}@${t.id('A1')}`, 'A1')).toBeTruthy();
  });
  it('scn.greenmark-4.webbed-sections-movement-penalty (12289): who is Immobilized by something else has nothing to cut', () => {
    const t = quiet({ size: 2 });
    t.put('A1', 0).set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; }).ops('A1', [{ op: 'cond', to: 'self', c: 'immobilized' } as never]).start('A1');
    expect(t.no(FREE, 'A1')).toBeTruthy();
  });
  it('scn.greenmark-4.harvesting-silk (12291): it takes 2 AP and an adjacent Hero', () => {
    const t = quiet({ size: 2 }).put('A1', 'b2').start('A1').set((s) => { s.units[t0(s)].ap = 1; });
    function t0(s: { units: { name: string; kind: string; side: number }[] }): number { return s.units.findIndex((u) => u.kind === 'hero' && u.side === 0); }
    expect(t.no(t.way('b2', 'harvest'))).toBeTruthy();
    const u = quiet({ size: 2 }), [x] = xy(u, u.obj('b2').sq);
    u.put('A1', x).start('A1');
    expect(u.no(u.way('b2', 'harvest'))).toBeTruthy();
  });
  it('scn.greenmark-4.harvesting-silk (12293): the worth follows the APL, 3 or 2 times 14 at APL 3', () => {
    for (const [die, cv] of [[20, 42], [2, 28]]) {
      const t = quiet({ size: 2, lvl: 3 }).put('A1', 'b1').start('A1').dice([20, die]).use('A1', 'b1', 'harvest');
      expect(t.obj('b1').cv).toBe(cv);
    }
  });
  it('scn.greenmark-4.ruined-bundles (12297): it can be harvested no more', () => {
    const t = quiet({ size: 4 }).put('A1', 'b1').start('A1').dice([20, 1]);
    const way = t.way('b1', 'harvest');
    t.use('A1', 'b1', 'harvest'); t.end(); t.free(); fresh(t, 'A1'); t.put('A1', t.obj('b1').sq).start('A1');
    expect(t.no(way)).toBeTruthy();
  });
  it('scn.greenmark-4.flammable-webs (12299): an area of fire over an empty section clears it, and one beside it, or a failed casting, does not', () => {
    const go = (off: number, die = 19): number => {
      const t = quiet({ size: 2, lvl: 5, rec: { A1: { powers: ['pow.arcane.fireball'], int: 5 } } } as never), n = webs(t).length, z = central(t);
      const q = z.cells[4], w = t.s.map.w;
      t.put('A2', 1).put('A1', q - 9 * w).set((s) => { const u = s.units[t.id('A1')]; u.nrg = 9; u.ap = 4; }).start('A1').dice([20, die]);
      t.act('power:pow.arcane.fireball', { at: xy(t, q - off * w) } as never);
      return n - webs(t).length;
    };
    expect([go(0), go(5), go(0, 2)]).toEqual([1, 0, 0]);
  });
  it('scn.greenmark-4.flammable-webs (12299): two Heroes hurt by one fire are burnt once each, and a Hero outside not at all', () => {
    const t = quiet({ size: 3 }), z = central(t);
    t.put('A1', z.cells[0]).put('A2', z.cells[z.cells.length - 1]).put('A3', 0).set((s) => { for (const u of s.units) { u.hp = u.hpMax = 40; u.av = 0; } });
    t.dice([4, 1], [4, 1]).ops('A3', [{ op: 'damage', to: '$l', roll: '5', type: 'fire' }], { l: [t.id('A1'), t.id('A2')] });
    expect([t.left, t.u('A3').hp]).toEqual([0, 40]);
    expect(t.s.zones.some((x) => x.id === z.id)).toBe(false);
  });
  it('scn.greenmark-4 (12303): the reward for the killing blow is no Silk, and a Bundle that is dropped is not escaped with', () => {
    const t = quiet({ mode: 'pvpve', size: 2 });
    fresh(t, 'A1'); t.put('A1', 'b1').start('A1').dice([20, 20]).use('A1', 'b1', 'harvest').free().end().fell('A1', 'B1');
    expect([t.obj('b1').held, t.j.extracted('silk', 0).length]).toEqual([-1, 0]);
    t.leave('A2');
    // R-59: A1, who is Knocked Out, still lives and lies there. The round limit ends it.
    t.until(99);
    expect(t.end_!.winner).not.toBe(0);
  });
});

describe('audit: the boards', () => {
  it('scn.greenmark-3 (12179, 12209, 12215, 12217): terrain, the Captain, Group 3, and the parties stand where the text says', () => {
    for (let seed = 1; seed <= 10; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(S3, { mode, size: 4, seed }), why = `seed ${seed}, ${mode}`, f = t.s.map.features, n = (k: string): number => f.filter((x) => x.sem?.includes(k)).length;
      expect([t.s.map.w, t.s.map.h], why).toEqual([36, 36]);
      expect(n('tree'), why).toBeGreaterThanOrEqual(6); expect(n('tree'), why).toBeLessThanOrEqual(8);
      expect(n('undergrowth'), why).toBeGreaterThanOrEqual(3); expect(n('undergrowth'), why).toBeLessThanOrEqual(4);
      // RC531 12281: "Place one "Makeshift Barricade" (as long as the Trail is wide, ...) across the Trail". The Trail is about 3-4" wide.
      const bar = t.cells('barricade').length;
      expect(bar, why).toBeGreaterThanOrEqual(3); expect(bar, why).toBeLessThanOrEqual(4);
      expect(t.gap('captain', 'w2'), why).toBeLessThanOrEqual(1);
      const g3 = t.s.map.marks.g3[0];
      for (const w of ['w1', 'w2', 'w3', 'A', 'B']) expect(t.gap(g3, w), `${why}, ${w}`).toBeGreaterThanOrEqual(8);
      expect(t.s.map.type[g3] === 1 || (t.s.map.feat[g3] >= 0 && f[t.s.map.feat[g3]].sem?.some((x) => x === 'tree' || x === 'undergrowth')), why).toBe(true);
      for (const side of t.j.sides()) { const ys = t.j.heroes(side).map((h) => xy(t, h.sq)[1]); expect(ys.every((y) => y < 6) || ys.every((y) => y >= 30), why).toBe(true); }
    }
  });
  it('scn.greenmark-4 (12256, 12258, 12279, 12283, 12285): terrain, Bundles, Chests, Monsters, and parties stand where the text says', () => {
    for (let seed = 1; seed <= 10; seed++) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene(S4, { mode, size: 4, seed }), why = `seed ${seed}, ${mode}`, rav = t.s.map.features.filter((x) => x.sem?.includes('ravine') || x.sem?.includes('web') || x.id === 'rav').flatMap((x) => x.cells);
      const trees = t.s.map.features.filter((x) => x.sem?.includes('tree')).length;
      expect(trees, why).toBeGreaterThanOrEqual(4); expect(trees, why).toBeLessThanOrEqual(6);
      for (const k of ['b1', 'b2', 'b3']) expect(rav, why).toContain(t.obj(k).sq);
      for (const q of [t.obj('c1').sq, t.obj('c2').sq, t.s.map.marks.g1[0], ...t.j.sides().flatMap((x) => t.j.heroes(x).map((h) => h.sq))]) { expect(rav, why).not.toContain(q); expect(t.s.map.elev[q], why).toBeGreaterThanOrEqual(0); }
      expect(t.gap('brood', 'b1'), why).toBeLessThanOrEqual(1);
      for (const k of ['escort1', 'escort2']) expect(t.gap(k, 'brood'), why).toBeLessThanOrEqual(2);
      for (const side of t.j.sides()) { const ys = t.j.heroes(side).map((h) => xy(t, h.sq)[1]); expect(ys.every((y) => y < 6) || ys.every((y) => y >= 30), why).toBe(true); }
    }
  });
});

describe('the closer', () => {
  const swings = (t: Table, who: string) => t.evs('attack').filter((e) => (e.by ?? e.u) === t.id(who));
  const captive = (hp: number): Scene => {
    const t = scene(S3, { size: 2 }).clear();
    return t.put('captain', t.obj('w2').sq + 1).put('A1', t.obj('w2').sq + 2).put('A2', 0).set((s) => { s.units[t.id('captain')].hp = hp; });
  };
  const av = (t: Scene): number => sum(t.s, 'av', t.id('captain'));

  it('mon.toll-captain.command-raiders (12205): only the commanded attack has Disadvantage, and the Bandit still has its own activation', () => {
    const t = field(['C....', '....B', '....A'], { C: { m: CAP }, B: { m: 'mon.bandit' }, A: hero });
    t.dice([2, 1], [6, 6], [6, 2], [6, 1]).start('C').end();
    const n = t.evs('damage').length, spent = t.u('B');
    expect([t.left, swings(t, 'B').length, spent.acted]).toEqual([0, 1, false]);
    // One d6 for the shortsword, plus 3.
    t.free().start('B');
    const e = t.evs('damage').slice(n).find((x) => x.u === t.id('A')) as unknown as { dice?: { kept?: boolean; k?: string }[] } | undefined;
    expect(swings(t, 'B')).toHaveLength(2);
    expect((e?.dice ?? []).filter((d) => d.kept === false)).toHaveLength(0);
  });
  it('mon.toll-captain.command-raiders (12205): at 6" exactly, an Immobilized Bandit cannot Shift and attacks all the same', () => {
    const t = field(['C.....B...A'], { C: { m: CAP }, B: { m: 'mon.bandit', cond: { immobilized: true } }, A: hero }), x = t.u('B').sq;
    t.start('C');
    expect([t.u('B').sq, swings(t, 'B').length]).toEqual([x, 1]);
  });
  it('mon.toll-captain.command-raiders (12205): a Shift of 1" does not enter Difficult Terrain (1347)', () => {
    const t = field(['C.dBdd...A', '..dddd....'], { C: { m: CAP }, B: { m: 'mon.bandit' }, A: hero }), x = t.u('B').sq;
    t.start('C');
    expect([t.u('B').sq, swings(t, 'B').length]).toEqual([x, 1]);
  });

  it('mon.toll-captain.take-hostage (12207): a Hero high above the Captain is not adjacent (935, 1475), and seizes nothing until he is down', () => {
    const t = captive(6);
    t.set((s) => { s.units[t.id('A1')].z = 12; });
    t.hurt('captain', 'A2', 1);
    expect([t.u('captain').hp, av(t)]).toEqual([5, 0]);
    t.set((s) => { s.units[t.id('A1')].z = s.units[t.id('captain')].z; }).hurt('captain', 'A2', 1);
    expect(av(t)).toBe(1);
  });
  it('mon.toll-captain.take-hostage (12207): a Knocked Out Hero does not count, and one who rises beside the Captain does', () => {
    const t = captive(6).set((s) => { const u = s.units.find((x) => x.kind === 'hero')!; u.hp = 0; u.cond = [{ c: 'prone', by: -1 }, { c: 'knockedOut', by: -1 }] as never; });
    expect(t.u('A1').hp).toBe(0);
    t.hurt('captain', 'A2', 1);
    expect(av(t)).toBe(0);
    t.ops('A2', [{ op: 'heal', to: '$x', roll: '5' }], { x: t.id('A1') });
    expect([t.u('A1').hp > 0, av(t)]).toEqual([true, 1]);
  });
  it('mon.toll-captain.take-hostage (12207): healed above 25%, it is over, and falling again without a Hero there does not bring it back', () => {
    const t = captive(6).hurt('captain', 'A1', 1);
    expect(av(t)).toBe(1);
    t.put('A1', 1).ops('captain', [{ op: 'heal', to: 'self', roll: '4' }]);
    expect([t.u('captain').hp, av(t)]).toEqual([9, 0]);
    t.hurt('captain', 'A2', 5);
    expect([t.u('captain').hp, av(t)]).toEqual([4, 0]);
  });

  const lay = (rows: string[], who: Record<string, unknown> = {}): Table => field(rows, { M: { m: BROOD }, A: { ...hero, hp: 500 }, ...who });
  const step = (t: Table, who: string, from: number): number => {
    t.set((s) => { for (const u of s.units) { u.cond = []; if (u.id !== t.id(who)) u.at = 'gone'; } const u = s.units[t.id(who)]; u.at = 'in'; u.sq = from; });
    return legal.pathInfo(t.s, t.u(who), 'walk', [[from + 1, 'w']])!.cost;
  };
  it('mon.broodmother-spider.web-barrage (12276): the 2" are measured from every side of a Large target, and a Knocked Out Hero in the area is Immobilized too', () => {
    const t = lay(['M......A..K.B.', '..............', '..............', '..............', '..............'], { K: { ...hero, hp: 0, cond: { knockedOut: true, prone: true } }, B: hero });
    t.set((s) => { s.units[t.id('A')].sz = 2; s.units[t.id('M')].mon!.lastHit = t.id('A'); }).start('M');
    // A stands on columns 7 and 8, rows 0 and 1: the area ends with column 10 and row 3.
    const z = webs(t)[0], w = t.s.map.w;
    expect([z.cells.includes(10), z.cells.includes(11), z.cells.includes(5), z.cells.includes(4), z.cells.includes(3 * w + 7), z.cells.includes(4 * w + 7)]).toEqual([true, false, true, false, true, false]);
    expect([has(t, 'A', 'immobilized'), has(t, 'K', 'immobilized'), has(t, 'B', 'immobilized')]).toEqual([true, true, false]);
  });
  it('mon.broodmother-spider.web-barrage (12276): its ground is Difficult until fire clears it, and no longer', () => {
    const t = lay(['M........A......', '................']).start('M').end(), left = Math.min(...webs(t)[0].cells);
    expect(step(t, 'A', left - 1)).toBe(4);
    t.run((g) => g.push('dmg', { u: t.id('A'), sid: -1, by: -1, r: { by: [['fire', 1]], crit: false }, plain: true } as never));
    t.set((s) => { s.units[t.id('A')].sq = left + 1; }).run((g) => g.push('dmg', { u: t.id('A'), sid: -1, by: -1, r: { by: [['fire', 1]], crit: false }, plain: true } as never));
    expect(webs(t)).toHaveLength(0);
    expect(step(t, 'A', left - 1)).toBe(2);
  });
  it('mon.broodmother-spider.web-walker (12277): the web costs her nothing, and Difficult Terrain under it still costs double', () => {
    // Her front column enters column 7, the first of the area.
    for (const [ground, cost] of [['.', 2], ['d', 4]] as const) {
      const g = ground.repeat(7), t = lay([`M......${ground}${ground}A${ground}${ground}.....`, `.......${g}...`]).start('M').end();
      expect(Math.min(...webs(t)[0].cells)).toBe(7);
      expect(step(t, 'M', 5)).toBe(cost);
    }
  });
  it('mon.broodmother-spider.web-walker (12277): pushed into a section she makes no Check, and another cause of Immobilized still holds her', () => {
    const t = quiet({ size: 2 }), z = central(t);
    // From the floor of the Ravine, west of the section: 2" of a push is one square of Difficult Terrain.
    const left = Math.min(...z.cells);
    t.put('brood', left - 2).put('A1', left - 4).set((s) => { s.units[t.id('brood')].sq = left - 2; s.units[t.id('A1')].sq = left - 6; }).dice().ops('A1', [{ op: 'push', to: '$x', d: 2 } as never], { x: t.id('brood') });
    expect([t.u('brood').sq, z.cells.includes(t.u('brood').sq + 1), has(t, 'brood', 'immobilized')]).toEqual([left - 1, true, false]);
    t.free().ops('A1', [{ op: 'cond', to: '$x', c: 'immobilized' } as never], { x: t.id('brood') });
    expect(has(t, 'brood', 'immobilized')).toBe(true);
  });

  it('scn.greenmark-4 (12256, 12279): over 20 boards of each size, the resting pair is in the right section, and the Ravine and its webs have the printed measures', () => {
    for (let seed = 1; seed <= 20; seed++) for (const size of [1, 2, 3, 4]) {
      const t = scene(S4, { size, seed }), why = `seed ${seed}, size ${size}`, w = t.s.map.w, l = webs(t);
      const rest = t.s.groups.find((g) => g.name === 'Resting Giant Tarantulas')!, at = rest.units.map((i) => t.s.units[i].sq);
      const homes = l.filter((z) => at.every((q) => z.cells.includes(q)));
      expect([rest.awake, new Set(at).size, homes.length], why).toEqual([false, 2, 1]);
      const off = (z: { cells: number[] }): number => Math.min(...z.cells.map((q) => t.gap(q, 'b1')));
      if (size === 1) expect(off(homes[0]), why).toBe(Math.max(...l.map(off)));
      else expect(homes[0].cells, why).toContain(t.obj('b2').sq);
      for (const k of ['escort1', 'escort2']) expect(t.gap(k, 'brood'), why).toBeLessThanOrEqual(2);
      for (const z of l) { const xs = z.cells.map((q) => q % w), n = Math.max(...xs) - Math.min(...xs) + 1; expect([2, 3], why).toContain(n); }
      const rav = new Set(t.s.map.features.filter((f) => f.id === 'rav' || f.sem?.includes('web')).flatMap((f) => f.cells));
      for (let x = 0; x < w; x++) { const n = [...rav].filter((q) => q % w === x).length; expect(n >= 6 && n <= 8, `${why}, column ${x}: ${n}`).toBe(true); }
    }
  });
  it('scn.greenmark-4 (12303): one whole Bundle beats a damaged one, whatever else the other party has', () => {
    const t = quiet({ mode: 'pvpve', size: 2 });
    fresh(t, 'A1'); t.dice([20, 2]).use('A1', 'b1', 'harvest').free().end();
    fresh(t, 'B1'); t.dice([20, 20]).use('B1', 'b2', 'harvest').free().end();
    t.fell('brood', 'A2').leave('A1').leave('B1');
    expect([t.obj('b1').cv! * 3, t.j.extracted('silk', 0).length, t.j.extracted('silk', 1).length]).toEqual([t.obj('b2').cv! * 2, 1, 1]);
    t.leave('A2');
    expect(t.end_!.winner).toBe(1);
  });
});

describe('sweep 3, auditor e1', () => {
  const av = (t: Table): number => sum(t.s, 'av', t.id('captain'));
  const captive = (): Scene => {
    const t = scene(S3, { size: 2 }).clear(), w = t.s.map.w, q = t.obj('w2').sq;
    return t.put('A2', 0).set((s) => { s.map = { ...s.map, type: new Uint8Array(s.map.type.length), tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length) }; s.terrKey = 'bare'; for (const o of s.objs) if (o.kind === 'barricade') o.gone = true; const c = s.units[t.id('captain')]; c.sq = q + 1; c.hp = 6; s.units[t.id('A1')].sq = q + 2 + w; });
  };
  it('mon.toll-captain.take-hostage (12207, 935): a Hero across a corner of two walls has no LOS, so the Captain is not Engaged with them', () => {
    const t = captive(), w = t.s.map.w, c = t.u('captain').sq;
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; s.map.type[c + 1] = 3; s.map.type[c + w] = 3; s.terrKey = 'corner'; });
    t.hurt('captain', 'A2', 1); expect(av(t)).toBe(0);
    const u = captive(); u.hurt('captain', 'A2', 1); expect(av(u)).toBe(1);
  });
  it('mon.toll-captain.take-hostage (12207): 1" of space between them still holds the Wagon, and a push beyond that lets it go', () => {
    const t = captive(); t.hurt('captain', 'A1', 1); expect(av(t)).toBe(1);
    const q = t.obj('w2').sq, w = t.s.map.w;
    t.put('A1', q + w).set((s) => { s.units[t.id('A1')].sq = q - 1; });
    t.ops('A1', [{ op: 'push', to: '$x', d: 2 } as never], { x: t.id('captain') });
    expect([t.gap('captain', 'w2') > 1, av(t)]).toEqual([true, 0]);
    // Back beside the Wagon, but with no Hero there: nothing begins again.
    t.set((s) => { s.units[t.id('captain')].sq = q + 1; s.units[t.id('A1')].sq = 40; }).hurt('captain', 'A2', 1);
    expect(av(t)).toBe(0);
  });
  it('mon.toll-captain.take-hostage (12207): it stops the looting of that Wagon by either party', () => {
    const t = scene(S3, { mode: 'pvpve', size: 1 }).clear(), q = t.obj('w2').sq;
    t.put('captain', q + 1).set((s) => { s.units[t.id('captain')].hp = 2; s.units[t.id('captain')].hpMax = 12; }).put('A1', q + 2);
    t.set((s) => { s.units[t.id('A1')].sq = s.units[t.id('captain')].sq + 1; }).hurt('captain', 'A1', 1);
    expect(av(t)).toBe(1);
    t.put('B1', 'w2').start('B1');
    expect(t.no(t.way('w2', 'loot'))).not.toBeNull();
  });

  const lay = (rows: string[], who: Record<string, unknown> = {}): Table => field(rows, { M: { m: BROOD }, A: { ...hero, hp: 500 }, ...who });
  it('mon.broodmother-spider.web-barrage (12276): beside its target she stands in the area herself, and still attacks and is free', () => {
    const t = lay(['M.A......', '.........']).start('M');
    expect(webs(t)).toHaveLength(1);
    expect([has(t, 'A', 'immobilized'), has(t, 'M', 'immobilized')]).toEqual([true, false]);
    expect(t.evs('attack').some((e) => (e.by ?? e.u) === t.id('M'))).toBe(true);
  });
  it('mon.broodmother-spider.web-barrage (12276, 1924): a target freed in their activation is free, but the section stays, and burns those in it for 1d4', () => {
    const t = lay(['M.......A......', '...............']).start('M').end();
    t.set((s) => { s.units[t.id('A')].cond = []; });
    t.dice([4, 3], [4, 2]).run((g) => g.push('dmg', { u: t.id('A'), sid: -1, by: -1, r: { by: [['fire', 5]], crit: false }, plain: true } as never));
    expect([webs(t).length, 500 - t.u('A').hp >= 8]).toEqual([0, true]);
  });
  it('mon.broodmother-spider.web-barrage (12276): a target immune to Immobilized is not held, and the area is webbed all the same', () => {
    const t = lay(['M.......A......', '...............']);
    C.addRule('fx.audit.firm', 'fx.audit.firm', { name: 'Firm', mods: [{ q: 'condImmune', v: 'immobilized' }] });
    t.set((s) => { s.units[t.id('A')].rules.push({ r: 'fx.audit.firm', id: s.nextId++, own: t.id('A') } as never); }).start('M');
    expect([has(t, 'A', 'immobilized'), webs(t).length]).toEqual([false, 1]);
  });
  it('mon.broodmother-spider.web-walker (12277): on a printed section she pays only for the floor of the Ravine under it, and nothing beyond its edge', () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = quiet({ size: 2, seed }), w = t.s.map.w, rav = new Set(t.s.map.features.filter((f) => f.id === 'rav').flatMap((f) => f.cells));
      for (const z of webs(t)) for (const c of z.cells) {
        // Two squares side by side at one height, the second one web, for a body of one square.
        if (c % w === 0 || !z.cells.includes(c) || t.s.map.elev[c] !== t.s.map.elev[c - 1] || t.s.objs.some((o) => !o.gone && [c, c - 1].includes(o.sq))) continue;
        t.set((s) => { for (const u of s.units) if (u.key !== BROOD) u.at = 'gone'; const u = s.units[t.id('brood')]; u.at = 'in'; u.sq = c - 1; u.sz = 1; u.z = s.map.elev[c - 1]; });
        const cost = legal.pathInfo(t.s, t.u('brood'), 'walk', [[c, 'w']])?.cost;
        if (cost === undefined) continue;
        expect(cost, `seed ${seed}, ${c}`).toBe(rav.has(c) ? 4 : 2);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});
