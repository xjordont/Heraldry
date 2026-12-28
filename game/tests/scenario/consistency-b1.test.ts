// R-327: forced movement counts where a rule speaks of moving through, and flight above and a teleport do not. R-328: every nearest target by the shared
// tie-breakers. 11037: whoever had to wait for room has the rule of the arrival too.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const calm = (t: Scene): Scene => t.set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); });
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => calm(scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o })).clear(true);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const shove = (t: Scene, u: number, d: number, dir: number): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: u });
const sit = (t: Scene, who: string, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[t.id(who)], { sq: q, z: grid(s).elev[q] + up, hp: 60, hpMax: 60 }); });
const checks = (t: Scene): number => t.evs('check').length;
const paid = (t: Scene, id: string): number => ((t.s.parties[0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);

const BRAMBLE = 'sec.greenmark.entangling-bramble-patch', FLOOD = 'sec.undermarches.flooded-section-with-hidden-current', MAZE = 'sec.mire.grasping-mangrove-thicket-maze', BRIDGE = 'sec.undermarches.unstable-rock-bridge-hazard';

describe('Moving through (1359, R-327)', () => {
  const corner = (t: Scene, cells: readonly number[]): [number, number] => { const w = t.s.map.w; return [Math.min(...cells.map((q) => q % w)), Math.min(...cells.map((q) => (q / w) | 0))]; };
  const patch = (): [Scene, number] => { const t = go('scn.greenmark-1', BRAMBLE), z = t.s.zones.find((x) => x.name === 'Dense Brambles')!, [x, y] = corner(t, z.cells); return [t, y * t.s.map.w + x]; };
  it(`b1 ${BRAMBLE} (11227, 11232, 1385): the Brambles are Difficult Terrain, and a Push right through them asks a Check for each of the 4 squares`, () => {
    const [t, q] = patch();
    expect(grid(t.s).tags[q] & grid(t.s).tags[q + 1]).not.toBe(0);
    // 1 square outside costs 1", and each of the 4 in the Brambles 2".
    shove(sit(t, 'A1', q - 2).dice([20, 20], [20, 20], [20, 20], [20, 20]), t.id('A1'), 10, 3);
    expect([t.u('A1').sq, checks(t), t.left, conds(t, 'A1')]).toEqual([q + 4, 4, 0, []]);
  });
  it(`b1 ${BRAMBLE} (11232): the first failure holds them, and they need 1 AP to get free; in the air above and by a teleport nothing is asked`, () => {
    const [t, q] = patch();
    shove(sit(t, 'A1', q - 1).dice([20, 1]), t.id('A1'), 6, 3);
    expect([t.left, conds(t, 'A1')]).toEqual([0, ['immobilized']]);
    t.start('A1').act('ability:fx.sec-greenmark.brambled#act.free');
    expect(conds(t, 'A1')).toEqual([]);
    const [a, p] = patch();
    shove(sit(a, 'A1', p - 1, 4).dice(), a.id('A1'), 2, 3);
    const [b, r] = patch();
    sit(b, 'A1', r - 1).dice().run((g) => { g.push('place', { u: b.id('A1'), sq: r + 1, k: 'teleport' }); });
    expect([checks(a), b.u('A1').sq, checks(b)]).toEqual([0, r + 1, 0]);
  });
  const maze = (up = 0): Scene => {
    const t = go('scn.mire-1', MAZE), w = t.s.map.w, l = (t.s.scen as unknown as Record<string, number[]>).maze, [x, y] = corner(t, l), wide = l.filter((q) => ((q / w) | 0) === y).length === 6;
    t.set((s) => { for (const o of s.objs) if (o.key === 'pack') o.gone = true; s.zones = s.zones.filter((z) => z.name !== 'Murky Water'); });
    return Object.assign(sit(t, 'A1', y * w + x, up), { dir: wide ? 3 : 5 });
  };
  it(`b1 ${MAZE} (11832): 4" of a Push within the maze ask two Checks, and the second one, failed, holds them`, () => {
    const t = maze(), id = t.id('A1');
    shove(t.dice([20, 20], [20, 2]), id, 8, (t as unknown as { dir: number }).dir);
    expect([t.left, checks(t), conds(t, 'A1'), t.u('A1').x!.maze]).toEqual([0, 2, ['immobilized'], 0]);
  });
  it(`b1 ${MAZE} (11832, D-838): the inches of a Push and those of a walk add up, and a flight above does not count`, () => {
    const t = maze(), id = t.id('A1'), dir = (t as unknown as { dir: number }).dir, w = t.s.map.w;
    shove(t.dice(), id, 2, dir);
    const [x, y] = [t.u('A1').sq % w, (t.u('A1').sq / w) | 0];
    expect([checks(t), t.u('A1').x!.maze]).toEqual([0, 2]);
    t.start('A1').dice([20, 20]).move(dir === 3 ? x + 1 : x, dir === 3 ? y : y + 1);
    expect([t.left, checks(t)]).toEqual([0, 1]);
    const f = maze(4);
    shove(f.dice(), f.id('A1'), 4, (f as unknown as { dir: number }).dir);
    expect([checks(f), f.u('A1').x?.maze]).toEqual([0, undefined]);
  });
  const water = (): [Scene, number] => { const t = go('scn.undermarches-1', FLOOD); return [t, (t.s.scen as unknown as Record<string, number[]>).flood[0]]; };
  it(`b1 ${FLOOD} (11544, 11545): a Push from one end of the tunnel to the other asks one STR Check; passed, that party has navigated it, and failed, the current Pulls`, () => {
    const [t, q] = water();
    shove(sit(t, 'A1', q - 1).dice([20, 20]), t.id('A1'), 9, 3);
    expect([t.u('A1').sq, t.left, checks(t), paid(t, FLOOD)]).toEqual([q + 4, 0, 1, 18]);
    const [f, p] = water();
    shove(sit(f, 'A1', p - 1).dice([20, 1], [4, 1]), f.id('A1'), 9, 3);
    expect([f.left, checks(f), paid(f, FLOOD), f.evs('forced').length]).toEqual([0, 1, 0, 2]);
  });
  it(`b1 ${FLOOD} (11544): nobody who is pushed through the air above the water is asked`, () => {
    const [t, q] = water();
    shove(sit(t, 'A1', q - 1, 4).dice(), t.id('A1'), 3, 3);
    expect([checks(t), paid(t, FLOOD)]).toEqual([0, 0]);
  });
  it(`b1 ${BRIDGE} (11447): a Monster that is pushed over the whole bridge has crossed it, and one that is pushed onto it has not`, () => {
    for (const [d, dice] of [[4, [[6, 5]]], [2, []]] as const) {
      // The bridge runs either way across the chasm, as the board was turned: st is one square along it.
      const t = go('scn.undermarches-1', BRIDGE), c = t.obj('bridge').cells!, q = c[0], st = c[1] - c[0];
      t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold' }], at: 'obj:bridge', within: 6 }]);
      const [k, ...rest] = t.s.units.filter((u) => u.key === 'mon.kobold' && u.at === 'in').map((u) => u.id);
      // The rest of the Group waits at a corner, off the bridge.
      t.set((s) => { for (const [i, o] of rest.entries()) { s.units[o].sq = i + 1; s.units[o].z = grid(s).elev[i + 1]; } s.units[k].sq = q - st; s.units[k].z = grid(s).elev[q - st]; }).dice(...(dice as never as [number, number][]));
      shove(t, k, d, st === 1 ? 3 : 5);
      expect([d, t.s.units[k].sq, t.left]).toEqual([d, q + (d - 1) * st, 0]);
    }
  });
});

describe('The nearest target (7685 to 7690, R-328)', () => {
  it('b1 mon.clockwork-guardian.erratic-programming (13642): of two equally near, the one with the lower HP, then the one who hurt them most recently', () => {
    const whom = (hp2: number, ...by: string[]): string[] => {
      const seen = new Set<string>();
      let n = 0;
      for (let seed = 1; seed < 90 && n < 8; seed++) {
        const t = scene('scn.pale-city-4', { seed, size: 2, rec: bare }).clear().put('gd1', 'centre'), q = t.u('gd1').sq, id = t.id('gd1'), w = t.s.map.w;
        t.set((s) => { for (const u of s.units) if (u.kind === 'monster' && u.id !== id) u.at = 'gone'; s.units[id].cond.push({ c: 'immobilized', src: -1, by: -1, until: { t: 'adventure' } } as never); });
        // Both on the one side, so that a body of any Size is equally far from them.
        sit(t, 'A1', q - w); sit(t, 'A2', q + t.u('gd1').sz * w).set((s) => { s.units[t.id('A2')].hp = hp2; });
        if (t.gap('A1', 'gd1') !== t.gap('A2', 'gd1')) continue;
        for (const k of by) t.run((g) => { g.push('lose', { u: id, n: 1, by: t.id(k), sid: -1, ent: 'x', why: 'x' }); });
        t.free().start('gd1');
        const r = (t.evs('roll') as unknown as { r: number; why: string }[]).find((e) => e.why === 'Erratic Programming')!.r, hit = t.evs('attack')[0] as unknown as { tg: number[] } | undefined;
        if (r > 2 || !hit) continue;
        n++;
        seen.add(hit.tg[0] === t.id('A1') ? 'A1' : hit.tg[0] === t.id('A2') ? 'A2' : '-');
      }
      expect(n).toBeGreaterThan(5);
      return [...seen].sort();
    };
    expect([whom(10), whom(60, 'A2', 'A1'), whom(60, 'A1', 'A2')]).toEqual([['A2'], ['A1'], ['A2']]);
  });
});

describe('Whoever had to wait for room (11037)', () => {
  /** Nothing but `free` is open ground within 4" of the square. */
  const wall = (t: Scene, q: number, free: number[] | null): Scene => t.set((s) => {
    s.patches = s.patches.filter((p) => p.name !== 'b1');
    if (free) s.patches.push({ id: s.nextId++, name: 'b1', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => i !== q && !free.includes(i) && t.gap(i, q) <= 5) } as never);
    s.terrKey += 'b1';
  });
  it('b1 sec.mire.abandoned-witchs-hut (11838): a Stirge that comes later has the Poison of the Hut as well', () => {
    const t = go('scn.mire-1', 'sec.mire.abandoned-witchs-hut').put('A1', 'hut'), q = t.u('A1').sq;
    t.set((s) => { s.units[t.id('A2')].at = 'gone'; }).start('A1');
    const hut = t.obj('hut').cells ?? [t.obj('hut').sq], spot = Array.from({ length: t.s.map.w * t.s.map.h }, (_, i) => i).find((i) => i !== q && !hut.includes(i) && t.gap(i, q) <= 1.5 && !grid(t.s).type[i])!;
    wall(t, q, [spot]).dice([20, 2], [3, 3]).act(t.way('hut', 'search'));
    const l = () => t.s.units.filter((u) => u.key === 'mon.stirge' && u.at === 'in');
    expect(l().map((u) => u.sq)).toEqual([spot]);
    wall(t, q, null).set((s) => { s.round++; }).free().fire('monsterPhaseEnd');
    expect(l()).toHaveLength(3);
    expect(l().map((u) => u.rules.some((r) => r.r === 'fx.sec-mire.hex-drain'))).toEqual([true, true, true]);
  });
  /** The event finds no room for anybody, and they come once the ground is free again. */
  const later = (scn: string, sec: string, key: string, cells: (t: Scene) => number[], hook: 'moveStep' | 'enters'): Scene => {
    const t = go(scn, sec), l = cells(t), q = l[0], id = t.id('A1');
    const come = (): boolean => t.s.units.some((u) => u.key === key && u.at === 'in');
    wall(sit(t, 'A1', q), q, []).free().run((g) => g.fire(hook, { u: id, e: { kind: 'walk', trail: [q - 1, q] } }));
    expect(come()).toBe(false);
    wall(t, q, null).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(come()).toBe(true);
    return t;
  };
  const rules = (t: Scene, key: string): string[] => t.s.units.find((u) => u.key === key && u.at === 'in')!.rules.map((r) => r.r);
  it('b1 sec.pale-city.lingering-spirit-of-the-frozen-watch (11599): an Ice Wraith that comes later can be pacified as well', () => {
    const t = later('scn.pale-city-1', 'sec.pale-city.lingering-spirit-of-the-frozen-watch', 'mon.ice-wraith', (x) => (x.s.scen.sites as Record<string, number[]>).watch, 'moveStep');
    expect(rules(t, 'mon.ice-wraith')).toContain('sec.pale-city.lingering-spirit-of-the-frozen-watch');
  });
  it('b1 sec.sun-drowned.constrictor-ambush (11734): an Ambusher that comes later has the Advantage as well', () => {
    const t = later('scn.sun-drowned-1', 'sec.sun-drowned.constrictor-ambush', 'mon.giant-scorpion', (x) => x.s.objs.find((o) => o.x?.sec === 'sec.sun-drowned.constrictor-ambush' && o.secret === 'true')!.cells!, 'enters');
    expect(rules(t, 'mon.giant-scorpion')).toContain('fx.sec-sun-drowned.ambush');
  });
  it('b1 sec.mire.hags-misleading-trail (11881): a Bogling that comes later has the Advantage as well', () => {
    const t = later('scn.mire-1', 'sec.mire.hags-misleading-trail', 'mon.bogling', (x) => [x.s.objs.find((o) => o.x?.end && !o.gone)!.sq], 'moveStep');
    expect(rules(t, 'mon.bogling')).toContain('fx.sec-mire.hag-ambush');
  });
});
