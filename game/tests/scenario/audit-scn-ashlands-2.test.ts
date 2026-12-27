// The audit of scn-ashlands-2: The Shifting Sands of Time (12616), The Sealed Archive (12671), and the Libram Warden (12699).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { edgesOf } from '../../src/scenarios/objects.ts';
import type { Sq } from '../../src/engine/types.ts';

const A3 = 'scn.ashlands-3', A4 = 'scn.ashlands-4', LIB = 'mon.libram-warden';
beforeAll(async () => { await load('scn-ashlands-2'); });
const pvp = (o: SceneOpts = {}): SceneOpts => ({ mode: 'pvpve', size: 1, ...o });
const cells = (t: Scene, i: number): Sq[] => t.s.map.features.find((f) => f.id === `uz${i}`)!.cells;
const num = (a: number[]): number[] => [...a].sort((x, y) => x - y);
const chests = (t: Scene) => t.s.objs.filter((o) => o.kind === 'chest');
const caches = (t: Scene) => t.s.objs.filter((o) => o.kind === 'cache');
/** The shift of a round with four zones left, in solo play: the first zone, and this d6. */
const first = (t: Scene, roll: number): Scene => t.set((s) => { s.round = 2; }).dice([4, 1], [6, roll]).fire('roundStart').free() as Scene;
const bare = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const x of who) { const u = s.units[t.id(x)]; u.rules = []; u.av = 0; } }) as Scene;
const xy = (t: Scene, q: Sq): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
const full = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }) as Scene;

describe('audit: scn.ashlands-3', () => {
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12658): the hazard covers exactly the 3" x 3" of the zone, spares whoever stood inside, and catches the next Hero at its corner', () => {
    const t = bare(scene(A3, { size: 2, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true) as Scene, 'A1', 'A2'), zone = num(cells(t, 1)), corner = zone[0], w = t.s.map.w;
    t.put('A2', zone[4]);
    first(t, 4);
    const lies = () => t.s.zones.filter((z) => z.name === 'Minor hazard');
    expect(num(lies()[0].cells!)).toEqual(zone);
    // A2 stood in it when it was marked, and does not enter it by a step from one of its squares to the next.
    const hp = t.u('A2').hp;
    t.start('A2').dice().move(...xy(t, zone[5])).end().free();
    expect(t.u('A2').hp).toBe(hp);
    expect(lies()).toHaveLength(1);
    const out = [corner - 1, corner - w, corner - w - 1].find((q) => { t.put('A1', q); return t.u('A1').sq === q; })!;
    expect(out).toBeDefined();
    const was = t.u('A1').hp;
    full(t, 'A1').start('A1').dice([4, 3]).move(...xy(t, corner));
    expect(t.left).toBe(0);
    expect(t.u('A1').hp).toBe(was - 3);
    expect(lies()).toHaveLength(0);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12659): somebody on the centre does not stop the Chest', () => {
    const t = scene(A3, { size: 2 }).clear(true) as Scene, mid = num(cells(t, 1))[4];
    t.put('A1', mid);
    expect(t.u('A1').sq).toBe(mid);
    first(t, 6);
    expect(chests(t)).toHaveLength(1);
    expect(t.gap(chests(t)[0].sq, mid)).toBeLessThanOrEqual(2);
  });
  it('scn.ashlands-3.shifting-terrain-and-hidden-treasure (12657): the change covers the whole zone, brings no Chest, and is still there at the end', () => {
    const t = bare(scene(A3, { size: 1 }).clear(true) as Scene, 'A1'), l = num(cells(t, 1));
    first(t, 1);
    t.set((s) => { s.round = 8; }).fire('roundEnd');
    expect(num(t.s.patches.filter((p) => p.name === 'Shifted sand').flatMap((p) => p.cells))).toEqual(l);
    expect(chests(t)).toHaveLength(0);
  });
  it('scn.ashlands-3.temporal-instability (12663): failed in two rounds before one activation, the Hero loses 1 AP in that activation, and the effect that waited takes 1 AP in the one after it, and no more (R-271)', () => {
    const t = scene(A3, { size: 1 }).clear(true) as Scene;
    // The order beside the Pressure Clock, the SPI Check, and the effect.
    for (let i = 0; i < 2; i++) t.dice([2, 1], [20, 1], [2, 1]).fire('roundEnd').free();

    const max = t.u('A1').apMax;
    full(t, 'A1').start('A1');
    expect(t.u('A1').ap).toBe(max - 1);
    full(t.end() as Scene, 'A1').start('A1');
    expect(t.u('A1').ap).toBe(max - 1);
    full(t.end() as Scene, 'A1').start('A1');
    expect(t.u('A1').ap).toBe(max);
  });
  it('scn.ashlands-3.temporal-instability (12663): the party that chose the Hero chooses the direction of the Slide', () => {
    const t = scene(A3, pvp()).clear(true) as Scene;
    t.put('A1', 'centre').put('B1', 'uz1');
    const at = t.u('A1').sq;
    // A chooses first: B1 passes. B's choice fails A1, who slides 3".
    t.say('Slide').dice([20, 20], [20, 1], [3, 3]).fire('roundEnd');
    expect(t.left).toBe(0);
    const dirs = t.asked.filter((a) => a.side === 1);
    expect(dirs.length).toBeGreaterThanOrEqual(2);
    expect(t.gap(at, t.u('A1').sq)).toBeGreaterThan(0);
  });
  it('scn.ashlands-3 (12667): one escaped Hero of two does not end it, nor while the other is Knocked Out, and it ends once they are dead (R-59)', () => {
    const t = scene(A3, pvp({ size: 2 })).clear(true) as Scene;
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.fell('A2');
    t.judge();
    expect(t.end_).toBeNull();
    t.set((s) => { s.units[t.id('A2')].at = 'dead'; }).judge();
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.ashlands-3 (12665): neither far edge touches the corner, and a Hero with nothing may use them', () => {
    const t = scene(A3, pvp()).clear(true) as Scene, z = t.s.scen.zone as string[];
    const a = edgesOf(t.s, t.s.map.zones[z[0]]), b = edgesOf(t.s, t.s.map.zones[z[1]]);
    expect([...a, ...b].sort().join('')).toBe('ENSW');
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1 });
  });
});

describe('audit: scn.ashlands-4', () => {
  it('scn.ashlands-4 (12723, 12724, 12696, 12697): opposite chambers for Groups 1 and 2, two Caches in one and one in the other, and Chests outside the hall', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(A4, { size: 4, seed });
      const room = (q: Sq): string => (t.gap(q, 'ch1') < t.gap(q, 'ch2') ? 'ch1' : 'ch2');
      const of = (g: number): string => room(t.s.units[t.s.groups[g].units[0]].sq);
      expect(of(0), `seed ${seed}`).not.toBe(of(1));
      const n = caches(t).filter((o) => room(o.sq) === 'ch1').length;
      expect([1, 2]).toContain(n);
      for (const o of caches(t)) expect(Math.min(t.gap(o.sq, 'ch1'), t.gap(o.sq, 'ch2'))).toBe(0);
      for (const o of chests(t)) expect(Math.min(...['ch1', 'ch2', 'hall'].map((x) => t.gap(o.sq, x)))).toBeGreaterThan(0);
    }
  });
  it('scn.ashlands-4 (12696): the Greater Cache is not always under the same marker', () => {
    const at = new Set(Array.from({ length: 14 }, (_, i) => caches(scene(A4, { size: 1, seed: i + 1 })).findIndex((o) => o.secret === 'Greater')));
    expect(at.size).toBe(3);
  });
  it('scn.ashlands-4.dust-hazards (12731): once spent it does nothing to the next, and the two others stay', () => {
    const t = bare(scene(A4, { size: 2 }).clear(true) as Scene, 'A1', 'A2'), m = t.obj('dh1').sq, w = t.s.map.w;
    for (const [who, dice] of [['A1', [[20, 20]]], ['A2', []]] as [string, [number, number][]][]) {
      t.put(who, m + 4 * w); full(t, who).start(who).dice(...dice).move(...xy(t, m + w)).end();
      expect(t.left).toBe(0);
      t.free();
      t.put(who, 'A');
    }
    expect(['dh1', 'dh2', 'dh3'].map((k) => !!t.obj(k).gone)).toEqual([true, false, false]);
  });
  it('scn.ashlands-4.dust-hazards (12731) and scn.ashlands-3 (12658): set off from afar (4658), each is spent and spares the user', () => {
    const t = bare(scene(A4, { size: 2 }).clear(true) as Scene, 'A1'), hp = t.u('A1').hp;
    t.dice().ops('A1', [{ op: 'spring', at: 'mark:dh1' }]);
    expect(t.obj('dh1').gone).toBe(true);
    expect(t.s.zones.filter((z) => z.name === 'Dust Hazard')).toHaveLength(2);
    expect(t.u('A1').hp).toBe(hp);
    const u = bare(scene(A3, { size: 2 }).clear(true) as Scene, 'A1');
    first(u, 3);
    u.dice().ops('A1', [{ op: 'spring', at: '$q', r: 2 }], { q: placeAt(num(cells(u, 1))[4]) });
    expect(u.s.zones.filter((z) => z.name === 'Minor hazard')).toHaveLength(0);
  });
  it('scn.ashlands-4.dust-hazards (12731): forced movement within 1" does not spring it, and an own Shift does (R-207)', () => {
    const t = bare(scene(A4, { size: 2 }).clear(true) as Scene, 'A1'), m = t.obj('dh1').sq, w = t.s.map.w;
    // From 2" away, one square toward the marker: 10.1 counts 1 North, 3 East, 5 South, and 7 West.
    const [, dir] = ([[2 * w, 1], [-2, 3], [-2 * w, 5], [2, 7]] as const).find(([d]) => { t.put('A1', m + d); return t.u('A1').sq === m + d; })!;
    const from = t.u('A1').sq;
    // R-207 (owner): only one's own Move or Shift moves within a distance; a Push, a Pull, a Slide, or a teleport does not.
    t.ops('A1', [{ op: 'slide', to: 'self', d: 1, dir: dir as never }]);
    expect([t.u('A1').sq !== from, !!t.obj('dh1').gone]).toEqual([true, false]);
    t.dice([20, 20]).set((s) => { s.units[t.id('A1')].sq = from; }).glide('A1', 1, dir);
    expect(t.left).toBe(0);
    expect(t.obj('dh1').gone).toBe(true);
  });
  it('scn.ashlands-4.reading-the-codex (12738): after a failure not again in the same activation, but another Hero may try, and the same one in the next', () => {
    const t = scene(A4, { size: 2 }).clear(true) as Scene;
    t.put('A1', 'lectern').put('A2', 'lectern').set((s) => { for (const x of ['A1', 'A2']) s.units[t.id(x)].ap = 6; });
    t.start('A1').dice([20, 1]).act(t.way('lectern', 'read'));
    expect(t.u('A1').ap).toBe(4);
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
    t.end().free().start('A2');
    expect(t.no(t.way('lectern', 'read'))).toBeNull();
    t.end().set((s) => { s.units[t.id('A1')].ap = 4; }).start('A1');
    expect(t.no(t.way('lectern', 'read'))).toBeNull();
  });
  it('scn.ashlands-4.reading-the-codex (12735): a Codex dropped elsewhere cannot be read at the lectern', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, l = t.obj('lectern').sq;
    t.use('A1', 'codex', 'take').end();
    t.put('A1', l + 8).fell('A1');
    expect(t.obj('codex').held).toBe(-1);
    expect(t.gap(t.obj('codex').sq, l)).toBeGreaterThan(2);
    full(t.put('B1', 'lectern') as Scene, 'B1').start('B1');
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
  });
  it('scn.ashlands-4.reading-the-codex (12737): read after the party has already carried the Greater Cache out, it still counts, once', () => {
    const t = scene(A4, { size: 2 }).clear(true) as Scene, coin = 2 + 4 * t.s.apl, g = caches(t).find((o) => o.secret === 'Greater')!;
    t.use('A1', g.key, 'take').leave('A1');
    expect(t.j.worth(0, 'objective')).toBe(2 * coin);
    // One of two is half the party, so the adventure is won; look at the rule itself.
    expect(t.end_).toMatchObject({ winner: 0 });
    const u = scene(A4, pvp({ size: 2 })).clear(true) as Scene, h = caches(u).find((o) => o.secret === 'Greater')!;
    u.use('A1', h.key, 'take').leave('A1');
    u.put('A2', 'lectern'); full(u, 'A2').start('A2').dice([20, 20], [20, 20]).act(u.way('lectern', 'read')).free();
    expect(u.j.worth(0, 'objective')).toBe(3 * coin);
    u.leave('A2');
    expect(u.end_ === null || u.end_.coins[0] === 3 * coin).toBe(true);
  });
  it('scn.ashlands-4.picking-up-the-codex (12740): it drops where its bearer falls, for the other party to take', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, l = t.obj('lectern').sq;
    t.use('A1', 'codex', 'take').end().put('A1', l + 8).fell('A1');
    full(t, 'B1').use('B1', 'codex', 'take');
    expect(t.obj('codex').held).toBe(t.id('B1'));
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1 });
    expect(t.end_!.coins[1]).toBe(6 * (2 + 4 * t.s.apl));
  });
  it('scn.ashlands-4.hidden-information (12733): the objects do not tell the value of a Cache before it is picked up', () => {
    const t = scene(A4, pvp()).clear(true) as Scene;
    expect(new Set(caches(t).map((o) => JSON.stringify([o.name, o.cv, o.x, o.kind]))).size).toBe(1);
  });
});

describe('audit: mon.libram-warden', () => {
  const duel = (who = {}) => table({ rows: ['WA'], who: { W: { m: LIB }, A: { plain: [0, 0, 0, 0], side: 0 }, ...who } });
  it('mon.libram-warden.whispering-hex (12717): not after the Paper Knife Swarm, nor when AV stops the whole Tome', () => {
    const t = duel();
    t.set((s) => { s.apl = 1; }).dice([2, 1], [8, 5]).start('W');
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(15);
    const u = duel({ A: { plain: [0, 0, 0, 0], side: 0, av: 5 } });
    u.set((s) => { s.apl = 1; }).dice([2, 2], [10, 5]).start('W');
    expect(u.left).toBe(0);
    expect(u.u('A').hp).toBe(20);
    expect(u.u('A').cond).toEqual([]);
  });
  it('mon.libram-warden.target-priority (12707): a Tablet Cache in hand does not draw it', () => {
    const t = scene(A4, pvp({ size: 2 })).clear() as Scene;
    t.set((s) => { s.groups[t.u('warden').group - 1].awake = true; }).put('warden', 'centre').put('A1', 'centre');
    t.put('A2', t.u('warden').sq + 3 * t.s.map.w);
    t.set((s) => { const o = s.objs.find((x) => x.kind === 'cache')!, u = s.units[t.id('A2')]; o.held = u.id; u.carry.push(o.id); });
    t.free().start('warden');
    expect((t.last.find((e) => e.t === 'ai') as { prim?: number }).prim).toBe(t.id('A1'));
  });
  it('mon.libram-warden.still-form (12716): an enemy who ends an activation at 4" does not wake it, and at 3" with a wall between neither', () => {
    for (const [rows, awake] of [[['W...A'], false], [['W..A.'], true], [['W.#A.'], false]] as [string[], boolean][]) {
      const t = table({ rows, who: { W: { m: LIB, asleep: true }, A: { plain: [0, 0, 0, 0] } } });
      t.start('A').end();
      expect(t.s.groups[t.u('W').group - 1].awake, rows[0]).toBe(awake);
    }
  });
  it('mon.libram-warden.construct (12715): it is a Construct by its tag, and cannot be Poisoned', () => {
    const t = duel();
    expect(t.u('W').tags).toContain('construct');
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'poisoned', {}); });
    expect(t.u('W').cond).toEqual([]);
  });
});

describe('closing: scn.ashlands-4.reading-the-codex', () => {
  const read = (t: Scene, who: string, ...dice: [number, number][]): Scene => { t.put(who, 'lectern'); return full(t, who).start(who).dice(...dice).act(t.way('lectern', 'read')).free() as Scene; };
  const seen = (t: Scene, side: number): number => caches(t).filter((o) => o.known?.includes(side as 0)).length;
  it('scn.ashlands-4.reading-the-codex (12738) closing: the failed reader may still take the Codex in the same activation, and learns and earns nothing', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, coin = 2 + 4 * t.s.apl, g = caches(t).find((o) => o.secret === 'Greater')!;
    t.put('A1', 'lectern').set((s) => { s.units[t.id('A1')].ap = 6; }).start('A1').dice([20, 1]).act(t.way('lectern', 'read')).free();
    expect(seen(t, 0)).toBe(0);
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
    t.act(t.way('codex', 'take'));
    expect(t.u('A1').ap).toBe(3);
    t.end(); full(t, 'A1').use('A1', g.key, 'take').leave('A1');
    expect(t.end_!.coins[0]).toBe(8 * coin);
  });
  it('scn.ashlands-4.reading-the-codex (12738) closing: failed in one round, the same Hero may try in the next round, and fail again', () => {
    const t = scene(A4, { size: 1 }).clear(true) as Scene;
    read(t, 'A1', [20, 1]).end().round();
    read(t, 'A1', [20, 1]);
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
    t.end().round();
    read(t, 'A1', [20, 20]);
    expect(seen(t, 0)).toBe(3);
  });
  it('scn.ashlands-4.reading-the-codex (12735) closing: 2 AP and adjacent to the lectern, neither with 1 AP nor from two squares away', () => {
    const t = scene(A4, { size: 1 }).clear(true) as Scene, l = t.obj('lectern').sq, w = t.s.map.w;
    t.put('A1', 'lectern').set((s) => { s.units[t.id('A1')].ap = 1; }).start('A1');
    expect(t.no(t.way('lectern', 'read'))).toMatch(/AP/);
    t.end();
    const far = [2, -2, 2 * w, -2 * w].find((d) => { t.put('A1', l + d); return t.u('A1').sq === l + d; })!;
    expect(far).toBeDefined();
    full(t, 'A1').start('A1');
    expect(t.no(t.way('lectern', 'read'))).not.toBeNull();
    t.end();
    const diag = [w + 1, w - 1, 1 - w, -1 - w].find((d) => { t.put('A1', l + d); return t.u('A1').sq === l + d; })!;
    expect(diag).toBeDefined();
    full(t, 'A1').start('A1');
    expect(t.no(t.way('lectern', 'read'))).toBeNull();
  });
  it('scn.ashlands-4.reading-the-codex (12737) closing: the markers stay face down where they lay, and only the reader\'s party has seen them', () => {
    const t = scene(A4, pvp()).clear(true) as Scene, was = caches(t).map((o) => [o.sq, o.name, o.cv, o.held]);
    // Thoughtwake is a Scholar (2498): Advantage with an inscription.
    read(t, 'B1', [20, 20], [20, 20]);
    expect(caches(t).map((o) => [o.sq, o.name, o.cv, o.held])).toEqual(was);
    expect([seen(t, 0), seen(t, 1)]).toEqual([0, 3]);
  });
  it('scn.ashlands-4.reading-the-codex (12737) closing: read by both parties, the bonus goes once, to the one that extracts the Greater Cache', () => {
    for (const late of [false, true]) {
      const t = scene(A4, pvp({ size: 2 })).clear(true) as Scene, coin = 2 + 4 * t.s.apl, g = caches(t).find((o) => o.secret === 'Greater')!;
      read(t, 'B1', [20, 20]).end();
      if (!late) read(t, 'A1', [20, 20]).end();
      full(t, 'A2').use('A2', g.key, 'take').leave('A2');
      expect(t.j.worth(0, 'objective')).toBe((late ? 2 : 3) * coin);
      if (late) read(t, 'A1', [20, 20]).end();
      t.leave('B2');
      expect(t.j.worth(0, 'objective')).toBe(3 * coin);
      expect(t.j.worth(1, 'objective')).toBe(0);
    }
  });
  it('scn.ashlands-4.reading-the-codex (12737) closing: a Lesser Cache carried out before or after the reading earns no bonus', () => {
    const t = scene(A4, pvp({ size: 3 })).clear(true) as Scene, coin = 2 + 4 * t.s.apl, l = caches(t).filter((o) => o.secret === 'Lesser');
    full(t, 'A1').use('A1', l[0].key, 'take').leave('A1');
    read(t, 'A2', [20, 20], [20, 20]).end();
    expect(t.j.worth(0, 'objective')).toBe(coin);
    full(t, 'A3').use('A3', l[1].key, 'take').leave('A3');
    expect(t.j.worth(0, 'objective')).toBe(2 * coin);
  });
});

describe('closing: mon.libram-warden.target-priority', () => {
  /** The Warden Awake in the centre, A1 beside it, and somebody else 3" off who holds the Codex. */
  const hall = (hold: (t: Scene) => number): Scene => {
    const t = scene(A4, pvp()).clear() as Scene;
    t.set((s) => { s.groups[t.u('warden').group - 1].awake = true; }).put('warden', 'centre').put('A1', 'centre').put('B1', 'A');
    const x = hold(t);
    return t.set((s) => { const o = s.objs.find((y) => y.key === 'codex')!; o.held = x; s.units[x].carry.push(o.id); }) as Scene;
  };
  const wolf = (t: Scene, hostile: string): number => {
    t.ops('A1', [{ op: 'arrive', key: 'wolf', units: [{ m: 'mon.dire-wolf' }], at: '$q', within: 4, hostile } as never], { q: placeAt(t.u('warden').sq + 4 * t.s.map.w) });
    return t.s.units.find((u) => u.key === 'mon.dire-wolf' && u.at === 'in')!.id;
  };
  const prim = (t: Scene): number => { t.free().start('warden'); return (t.last.find((e) => e.t === 'ai') as { prim?: number }).prim!; };
  it('mon.libram-warden.target-priority (12707) closing: an enemy who is no Hero and has the Codex draws it, and a friend with it does not', () => {
    let x = -1;
    const t = hall((y) => (x = wolf(y, 'all')));
    expect(t.gap('warden', 'A1')).toBeLessThan(t.gap('warden', t.s.units[x].sq));
    expect(prim(t)).toBe(x);
    const u = hall((y) => wolf(y, 'parties'));
    expect(prim(u)).toBe(u.id('A1'));
  });
  it('mon.libram-warden.target-priority (12707) closing: a Hidden bearer is no valid target, and the normal priorities apply', () => {
    for (const hidden of [false, true]) {
      const t = hall((y) => { y.put('B1', y.u('warden').sq + 3 * y.s.map.w); return y.id('B1'); });
      if (hidden) t.run((g) => { addCond(g, g.s.units[t.id('B1')], 'hidden', {}); });
      expect(prim(t)).toBe(t.id(hidden ? 'A1' : 'B1'));
    }
  });
});
