// The audit of consistency-b1 in the scenarios: what arrives stands adjacent (2.6, 11037), forced movement passes what it passes (1359, R-327), and ties (R-328).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { table, type Table, type Who } from '../kit.ts';
import { grid } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); });
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const shove = (t: Scene, u: number, d: number, dir: number): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: u });
const port = (t: Scene, u: number, sq: number): Scene => t.run((g) => { g.push('place', { u, sq, k: 'teleport' }); });
const sit = (t: Scene, who: string | number, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[t.id(who)], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const strong = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; });
const checks = (t: Scene): number => t.evs('check').length;
const paid = (t: Scene, id: string, side = 0): number => ((t.s.parties[side as 0]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const F = (t: Scene): Record<string, number[]> => t.s.scen as unknown as Record<string, number[]>;
const flat = (t: Scene, wall: number[] = []): Scene => t.set((s) => { const type = new Uint8Array(s.map.type.length); for (const q of wall) type[q] = 3; s.map = { ...s.map, type, tags: new Uint16Array(s.map.tags.length), elev: new Int8Array(s.map.elev.length), feat: new Int16Array(s.map.feat.length).fill(-1) }; s.patches = []; s.zones = []; s.terrKey = `flat${wall.length}:${wall[0]}`; });

/** Open ground without anybody near a square. The zones stay. */
const flatAround = (t: Scene, q: number): Scene => t.set((s) => { const w = s.map.w, type = s.map.type.slice(), tags = s.map.tags.slice(), elev = s.map.elev.slice(); for (let i = 0; i < type.length; i++) if (Math.abs(i % w - q % w) <= 5 && Math.abs(((i / w) | 0) - ((q / w) | 0)) <= 5) { type[i] = 0; tags[i] = 0; elev[i] = 0; } s.map = { ...s.map, type, tags, elev }; s.patches = []; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; s.terrKey = `around${q}`; });

describe('What arrives stands adjacent (2.6, 11037)', () => {
  const A = 'scn.ashlands-1', U = 'scn.undermarches-3', P = 'scn.pale-city-1';
  /** The mover comes close by their own Shift (R-207, owner), or uses the object until a Check lets the Monster in. */
  const near = (key: string, r: number) => (t: Scene): void => { const q = t.obj(key).sq, g = grid(t.s), to = Array.from(g.type.keys()).find((c) => !g.type[c] && t.gap(c, q) <= r && t.gap(c, q) >= 1 && g.elev[c] === g.elev[q] && !t.s.units.some((u) => u.at === 'in' && u.sq === c)); if (to !== undefined) t.stepIn('A1', to); };
  const act = (key: string) => (t: Scene): void => {
    // Some boards leave no free place beside the object: another seed has one.
    const g = grid(t.s), z = g.elev[t.obj(key).sq], to = Array.from(g.type.keys()).find((c) => !g.type[c] && t.gap(c, key) <= 1 && t.gap(c, key) > 0 && Math.abs(g.elev[c] - z) <= 2 && !t.s.units.some((u) => u.at === 'in' && u.sq === c));
    if (to === undefined) return;
    sit(t, 'A1', to).start('A1').free();
    if (t.no(t.way(key)) === null) t.act(t.way(key));
  };
  const byKind = (sec: string) => (t: Scene): void => { const o = t.s.objs.find((x) => !x.gone && x.acts?.some((a) => a.startsWith(sec)))!; act(o.key)(t); };
  const sq = (f: (t: Scene) => number) => (t: Scene): void => { port(t, t.id('A1'), f(t)); };
  type Row = [id: string, scn: string, run: (t: Scene) => void, by: Record<number, [string, number[]]>, anchor: 'A1' | 'obj', cv: boolean, awake?: boolean];
  const guard = { 1: ['mon.undead-warrior', [1]], 3: ['mon.stone-sentinel', [1]], 5: ['mon.stone-sentinel', [1]], 6: ['mon.iron-golem', [1]] } as Row[3];
  const ROWS: Row[] = [
    ['sec.ashlands.animated-statue-hazard', A, act('statue'), guard, 'obj', true],
    ['sec.ashlands.tomb-guardians-test', A, byKind('sec.ashlands.tomb-guardians-test'), guard, 'obj', false],
    ['sec.ashlands.haunted-sarcophagus', A, byKind('sec.ashlands.haunted-sarcophagus'), { 2: ['mon.possessed-corpse', [1]], 3: ['mon.spectre', [1]], 6: ['mon.spectre', [1]] }, 'A1', false],
    ['sec.ashlands.restless-grave-spirit', A, near('grave', 3), { 2: ['mon.possessed-corpse', [1]], 5: ['mon.spectre', [1]], 6: ['mon.spectre', [2]] }, 'A1', false],
    ['sec.undermarches.spider-ambush-ledge-and-eggs', U, (t) => { const o = t.s.objs.find((x) => x.x?.sec === 'sec.undermarches.spider-ambush-ledge-and-eggs' && !x.gone)!; near(o.key, 2)(t); }, { 2: ['mon.giant-black-widow', [1]], 3: ['mon.giant-black-widow', [1, 2]] }, 'A1', false],
    ['sec.undermarches.predators-treasure-lure', U, act('coins'), { 2: ['mon.giant-black-widow', [1]], 3: ['mon.vrymk', [1]], 4: ['mon.vrymk', [1]], 5: ['mon.cryptstrangler', [1]] }, 'A1', false],
    ['sec.undermarches.predators-glowing-lure', U, (t) => { const o = t.s.objs.find((x) => x.x?.sec === 'sec.undermarches.predators-glowing-lure' && !x.gone)!; near(o.key, 1)(t); }, { 2: ['mon.giant-black-widow', [1]], 3: ['mon.vrymk', [1]] }, 'A1', true],
    ['sec.pale-city.haunted-ice-cave', P, byKind('sec.pale-city.haunted-ice-cave'), { 1: ['mon.frost-ghoul', [1]], 3: ['mon.frost-ghoul', [1]], 4: ['mon.ice-wraith', [1]] }, 'A1', false],
    ['sec.pale-city.lingering-spirit-of-the-frozen-watch', P, sq((t) => (t.s.scen.sites as unknown as Record<string, number[]>).watch[0]), { 1: ['mon.ice-wraith', [1]], 6: ['mon.ice-wraith', [1]] }, 'A1', false, false],
    ['sec.sun-drowned.constrictor-ambush', 'scn.sun-drowned-1', sq((t) => t.s.objs.find((o) => o.x?.sec === 'sec.sun-drowned.constrictor-ambush' && o.secret === 'true')!.cells![0]), { 2: ['mon.giant-scorpion', [1]], 4: ['mon.desert-naga', [1]], 5: ['mon.desert-naga', [1, 2]] }, 'A1', true],
    ['sec.sun-drowned.nomads-hidden-water-stash', 'scn.sun-drowned-1', byKind('sec.sun-drowned.nomads-hidden-water-stash'), { 2: ['mon.giant-scorpion', [1]], 3: ['mon.desert-naga', [1]] }, 'A1', false],
    ['sec.mire.abandoned-witchs-hut', 'scn.mire-1', byKind('sec.mire.abandoned-witchs-hut'), { 1: ['mon.stirge', [1, 2, 3]], 6: ['mon.stirge', [1, 2, 3]] }, 'A1', false],
  ];
  for (const [id, scn, run, by, anchor, cv, awake = true] of ROWS) it(`c1 ${id}: at each APL the right Monster, adjacent, ${awake ? 'Awake' : 'Resting'}, and worth ${cv ? 'their CV' : 'nothing'}`, () => {
    for (const lvl of Object.keys(by).map(Number)) {
      const [m, n] = by[lvl];
      let came = 0;
      for (let seed = 1; seed <= 40 && came < 3; seed++) {
        const t = strong(go(scn, id, { lvl, seed })), was = t.s.units.length, o = t.s.objs.find((x) => !x.gone && x.x?.sec === id), spots = o ? t.cells(o.key) : [];
        run(t);
        const l = t.s.units.slice(was).filter((u) => u.at === 'in' && u.kind === 'monster');
        if (!l.length) continue;
        came++;
        const tag = `${id} APL ${lvl} seed ${seed}`, a = anchor === 'A1' ? t.cells('A1') : spots, z = anchor === 'A1' ? t.u('A1').z : null;
        expect([tag, ...new Set(l.map((u) => u.key))]).toEqual([tag, m]);
        expect(n, tag).toContain(l.length);
        for (const u of l) {
          const sz = Math.max(1, u.sz), w = t.s.map.w, all = Array.from({ length: sz * sz }, (_, i) => u.sq + (i % sz) + ((i / sz) | 0) * w);
          const d = Math.min(...all.flatMap((c) => a.map((b) => t.gap(c, b))));
          expect([tag, d <= 1.5, z === null || Math.abs(u.z - z) <= 2]).toEqual([tag, true, true]);
          expect([tag, t.s.groups[u.group - 1].awake, !!u.mon!.cv && !(u.mon as { noCv?: boolean }).noCv]).toEqual([tag, awake, cv]);
        }
      }
      expect(came, `${id} APL ${lvl}`).toBeGreaterThan(0);
    }
  });
});

describe('Whoever had to wait for room (11037)', () => {
  const GRAVE = 'sec.ashlands.restless-grave-spirit';
  it(`c1 ${GRAVE} (11358): a Spectre that waited for room is hostile to the party of that Hero alone, as one that came at once is`, () => {
    const mild = (wait: boolean): unknown => {
      const t = go('scn.ashlands-1', GRAVE, { mode: 'pvpve', lvl: 3, rec: {} }), q = t.obj('grave').sq, g = grid(t.s), at = Array.from(g.type.keys()).find((c) => !g.type[c] && t.gap(c, q) <= 3 && t.gap(c, q) >= 1)!;
      const wall = (on: boolean): Scene => t.set((s) => { s.patches = s.patches.filter((p) => p.name !== 'c1'); if (on) s.patches.push({ id: s.nextId++, name: 'c1', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => i !== at && t.gap(i, at) <= 5) } as never); s.terrKey += 'c1'; });
      const come = () => t.s.units.find((u) => u.key === 'mon.spectre' && u.at === 'in');
      if (wait) wall(true);
      t.stepIn('B1', at);
      expect(!!come()).toBe(!wait);
      if (wait) wall(false).set((s) => { s.round++; }).fire('monsterPhaseEnd');
      return t.s.groups[come()!.group - 1].mild;
    };
    const now = mild(false);
    expect(now).toEqual(['all', '']);
    expect(mild(true)).toEqual(now);
  });
  /** Nobody finds room near the square, and at the end of the next Monster Phase there is room again. */
  const block = (t: Scene, at: number, on: boolean): Scene => t.set((s) => { s.patches = s.patches.filter((p) => p.name !== 'c1'); if (on) s.patches.push({ id: s.nextId++, name: 'c1', type: 2, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((i) => t.gap(i, at) <= 5) } as never); s.terrKey += 'c1'; });
  const later = (t: Scene, at: number, come: (t: Scene) => void, m: string) => {
    const l = () => t.s.units.filter((u) => u.key === m && u.at === 'in');
    block(t, at, true); come(t); expect(l()).toHaveLength(0);
    block(t, at, false).set((s) => { s.round++; }).fire('monsterPhaseEnd'); expect(l().length).toBeGreaterThan(0);
    return l();
  };
  it('c1 sec.undermarches.kobold-scavenger-warren-exit (11484): a Kobold that waited for room scavenges too', () => {
    const t = go('scn.undermarches-3', 'sec.undermarches.kobold-scavenger-warren-exit').set((s) => { s.round = 3; });
    const l = later(t, t.obj('tunnel').sq, (x) => { x.free().fire('roundStart'); }, 'mon.kobold');
    expect(l.map((u) => u.rules.some((r) => r.r === 'fx.sec-undermarches.scavenger'))).toEqual(l.map(() => true));
  });
  it('c1 sec.pale-city.territorial-tundra-wolf-pack (11638, 11639): the first Monster of the pack is the Alpha, also when it had to wait for room', () => {
    const PACK = 'sec.pale-city.territorial-tundra-wolf-pack', at = (t: Scene): number => { const q = t.obj('den').sq, g = grid(t.s); return Array.from(g.type.keys()).find((c) => !g.type[c] && t.gap(c, q) >= 5 && t.gap(c, q) <= 6)!; };
    const pays = (wait: boolean): number => {
      const t = go('scn.pale-city-1', PACK), q = at(t), come = (x: Scene): void => { x.free(); x.stepIn('A1', q); };
      if (wait) later(t, t.obj('den').sq, come, 'mon.tundra-wolf'); else come(t);
      const w = t.s.units.find((u) => u.key === 'mon.tundra-wolf' && u.at === 'in')!;
      t.fell(w.name, 'A1');
      return paid(t, PACK);
    };
    // 4 x 6.
    expect([pays(false), pays(true)]).toEqual([24, 24]);
  });
  it('c1 sec.sun-drowned.tomb-dead-awakening (11760): the Tomb Dead who waited for room stand within the Sealed Tomb', () => {
    const t = go('scn.sun-drowned-1', 'sec.sun-drowned.tomb-dead-awakening'), tomb = t.s.objs.find((o) => o.x?.sec === 'sec.sun-drowned.tomb-dead-awakening')!, cells = t.cells(tomb.key);
    const l = later(t, cells[0], (x) => { x.ops('A1', [{ op: 'custom', fn: 'sd.wake' } as never]); }, 'mon.skeleton-warrior');
    expect(l.map((u) => cells.includes(u.sq))).toEqual([true, true]);
  });
});

describe('Forced movement (1359, R-327)', () => {
  const BRAMBLE = 'sec.greenmark.entangling-bramble-patch', MAZE = 'sec.mire.grasping-mangrove-thicket-maze', FLOOD = 'sec.undermarches.flooded-section-with-hidden-current', BRIDGE = 'sec.undermarches.unstable-rock-bridge-hazard';
  const corner = (t: Scene, l: readonly number[]): number => Math.min(...l.map((q) => (q / t.s.map.w) | 0)) * t.s.map.w + Math.min(...l.map((q) => q % t.s.map.w));
  const patch = (): [Scene, number] => { const t = strong(go('scn.greenmark-1', BRAMBLE)); return [t, corner(t, t.s.zones.find((x) => x.name === 'Dense Brambles')!.cells)]; };
  it(`c1 ${BRAMBLE} (11232): from inside to outside only the squares of the Brambles count, a diagonal one is one, and somebody already held or Knocked Out is asked nothing`, () => {
    const [t, q] = patch(), w = t.s.map.w;
    shove(sit(t, 'A1', q + 2).dice([20, 20]), t.id('A1'), 3, 3);
    expect([t.u('A1').sq - q, checks(t), t.left]).toEqual([4, 1, 0]);
    const [d, p] = patch();
    shove(sit(d, 'A1', p).dice([20, 20], [20, 20]), d.id('A1'), 6, 4);
    expect([d.u('A1').sq - p, checks(d), d.left]).toEqual([2 * w + 2, 2, 0]);
    const [k, r] = patch();
    sit(k, 'A1', r - 1).set((s) => { const u = s.units[k.id('A1')]; u.hp = 0; }).dice();
    shove(k, k.id('A1'), 4, 3);
    expect([k.u('A1').sq - r, checks(k)]).toEqual([1, 0]);
  });
  it(`c1 ${BRAMBLE} (11227, 1382): a Hero who walks through pays 2" for each square, and has one Check for each`, () => {
    const [t, q] = patch(), w = t.s.map.w;
    sit(t, 'A1', q - 1).start('A1').dice([20, 20], [20, 20]);
    t.move((q + 1) % w, ((q + 1) / w) | 0, [q % w, (q / w) | 0]);
    expect([t.u('A1').sq - q, checks(t), t.left]).toEqual([1, 2, 0]);
    expect(t.evs('step')).toHaveLength(2);
  });
  it(`c1 ${MAZE} (11832): a Push aslant counts 1.5" a square, so that 3 squares, 4.5", ask two Checks, and a Monster is asked too`, () => {
    for (const who of ['A1', 'bogling']) {
      const t = strong(go('scn.mire-1', MAZE)), w = t.s.map.w, l = F(t).maze, at = corner(t, l);
      t.set((s) => { for (const o of s.objs) if (o.key === 'pack') o.gone = true; s.zones = s.zones.filter((z) => z.name !== 'Murky Water'); });
      let id = t.id('A1');
      if (who !== 'A1') { t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.bogling' }], at: 'obj:pack', within: 9 }]); t.free(); id = t.s.units.at(-1)!.id; if (t.s.units[id].at !== 'in') t.set((s) => { s.units[id].at = 'in'; }); }
      sit(t, id, at).dice([20, 20], [20, 20]);
      shove(t, id, 9, 4);
      // 529 and R-333: the Maze is ground that the Secondary Objective places, so a Monster succeeds on both Checks, without a die, and is not held.
      expect([who, t.s.units[id].sq - at, checks(t), t.left, t.s.units[id].x!.maze, t.s.units[id].cond.some((c) => c.c === 'immobilized')]).toEqual(who === 'A1' ? [who, 3 * w + 3, 2, 0, 1, false] : [who, 3 * w + 3, 0, 2, 1, false]);
    }
  });
  it(`c1 ${FLOOD} (11544, 11545, D-802): pushed in and on, out of the far end, in one movement or after a stop inside, they have navigated the tunnel, also when somebody else failed before; pushed back out of the near one they have not`, () => {
    // RC532 11645: "The first party whose Hero gets from one end of the flooded section to the other without failing a Check finds a pouch ... The crossing may take more than one Move."
    const out = (dir: 3 | 7, fail = false, stop = false): number => {
      const t = strong(go('scn.undermarches-1', FLOOD)), q = F(t).flood[0], w = t.s.map.w;
      t.set((s) => { s.units[t.id('A2')].sq = 0; });
      if (fail) { shove(sit(t, 'A2', q - 1).dice([20, 1], [4, 1]), t.id('A2'), 2, 3); sit(t.free(), 'A2', 0); }
      sit(t.free(), 'A1', q - 1);
      if (dir === 7 || stop || fail) t.start('A1').dice([20, 20]).move(q % w, (q / w) | 0).end().free(); else t.dice([20, 20]);
      shove(t, t.id('A1'), 12, dir);
      expect(t.u('A1').sq - q).toSatisfy((d: number) => (dir === 3 ? d >= 4 : d < 0));
      return paid(t, FLOOD);
    };
    expect([out(3), out(7), out(3, true), out(3, false, true)]).toEqual([18, 0, 18, 18]);
  });
  it(`c1 ${FLOOD} (11546): pushed through, failing at the far end, they are Pulled back toward a hazard on the near side, and nothing is paid`, () => {
    const t = strong(go('scn.undermarches-1', FLOOD)), q = F(t).flood[0];
    t.set((s) => { s.units[t.id('A2')].sq = 0; s.patches.push({ id: s.nextId++, cells: [q - 3], name: 'Fire', addTags: 32 } as never); s.terrKey += 'f'; });
    sit(t, 'A1', q - 1).dice([20, 1], [4, 1]);
    shove(t, t.id('A1'), 9, 3);
    // 1385: 1" does not pay for a square of Difficult Terrain, so that a Pull of 1" goes nowhere.
    expect([t.u('A1').sq - q, checks(t), t.left, paid(t, FLOOD)]).toEqual([4, 1, 0, 0]);
  });
  it(`c1 ${BRIDGE} (11447): on by one Push and off the far end by the next is a crossing, back the way it came is none, and a second Monster of the Group brings no second die in the round`, () => {
    // The bridge runs either way across the chasm, as the board was turned: st is one square along it, E across it, and W back.
    const t = go('scn.undermarches-1', BRIDGE), c = t.obj('bridge').cells!, q = c[0], st = c[1] - c[0], E = st === 1 ? 3 : 5, W = st === 1 ? 7 : 1;
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold', n: 2 }], at: 'obj:bridge', within: 6 }]);
    const [a, b] = t.s.units.filter((u) => u.key === 'mon.kobold' && u.at === 'in').map((u) => u.id);
    sit(t, b, 0); sit(t, a, q - st).dice();
    shove(shove(t, a, 2, E), a, 2, W);
    expect([t.u(a).sq, t.left]).toEqual([q - st, 0]);
    shove(t, a, 2, E).dice([6, 5]);
    shove(t, a, 2, E);
    expect([t.u(a).sq, t.left]).toEqual([q + 3 * st, 0]);
    sit(t, a, 0 + 5); shove(sit(t, b, q - st), b, 4, E);
    expect(t.u(b).sq).toBe(q + 3 * st);
    const f = go('scn.undermarches-1', BRIDGE), fc = f.obj('bridge').cells!, p = fc[0], fs = fc[1] - fc[0];
    f.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold' }], at: 'obj:bridge', within: 6 }]);
    const k = f.s.units.find((u) => u.key === 'mon.kobold' && u.at === 'in')!.id;
    shove(sit(f, k, p - fs, 4).dice(), k, 4, fs === 1 ? 3 : 5);
    expect(f.evs('roll').filter((e) => (e as unknown as { d: number }).d === 6 && /Bridge/.test(String((e as unknown as { why: string }).why)))).toHaveLength(0);
  });
  it('c1 mon.guardian-shade.shadow-meld (13275): carried past a gap in LOS of a Hero in the light they are Hidden no longer; with no gap, by a teleport past it, or when the Hero is the one who moves, they stay so', () => {
    const run = (gap: boolean, how: 'push' | 'teleport' | 'hero'): boolean => {
      const t = scene('scn.undermarches-5', { size: 2, rec: bare }).clear(true), w = t.s.map.w, id = t.id('shade');
      flat(t, Array.from({ length: w }, (_, x) => 15 * w + x).filter((q) => !(gap && q % w === 18)));
      t.set((s) => { for (const u of s.units) if (u.id !== id && u.id !== t.id('A1')) u.at = 'gone'; s.scen.none = 1; });
      t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' } as never]);
      sit(t, id, 13 * w + 14); sit(t, 'A1', (how === 'hero' ? 19 : 18) * w + (how === 'hero' ? 30 : 18));
      t.ops('shade', [{ op: 'grant', to: 'self', rule: 'fx.scn-undermarches-3.melded', until: 'adventure' }, { op: 'cond', to: 'self', c: 'hidden', until: 'adventure' }]);
      expect(t.u('shade').cond.map((c) => c.c)).toContain('hidden');
      if (how === 'push') shove(t, id, 8, 3); else if (how === 'teleport') port(t, id, 13 * w + 22); else { sit(t, id, 13 * w + 18); port(t, t.id('A1'), 19 * w + 18); }
      if (how !== 'hero') expect(t.u('shade').sq).toBe(13 * w + 22);
      return t.u('shade').cond.some((c) => c.c === 'hidden');
    };
    expect([run(true, 'push'), run(false, 'push'), run(true, 'teleport'), run(true, 'hero')]).toEqual([false, true, true, true]);
  });
  it('c1 scn.greenmark-5.emissary-guarded-state (12367): a Reeve pushed past at 4", or teleported from one side to the other, has not been within 3"', () => {
    const go5 = (y: number, how: 'push' | 'teleport'): boolean => {
      const t = scene('scn.greenmark-5', { size: 2, lvl: 1, rec: bare }), clues = t.j.objs('clue'), w = t.s.map.w;
      for (let i = 0; i <= Math.floor(clues.length / 2); i++) { t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).put('A1', clues[i].key).start('A1'); t.dice([20, 20]).act(t.way(clues[i].key)).end().free(); }
      const e = t.s.units.find((u) => u.x?.key === 'emissary')!.id, r = t.s.units.find((u) => /reeve/.test(u.key ?? ''))!.id;
      flat(t.clear(true)); sit(t, e, 18 * w + 18); sit(t, 'A1', 19 * w + 18); sit(t, 'A2', 34 * w + 4); sit(t, r, y * w + 14);
      t.set((s) => { s.units[e].x = { ...s.units[e].x, freed: 1, with: t.id('A1') }; s.units[r].hp = s.units[r].hpMax = 200; });
      if (how === 'push') shove(t, r, 8, 3); else port(t, r, y * w + 22);
      expect(t.u(r).sq).toBe(y * w + 22);
      return t.s.units[e].x!.with === t.id('A1') && !!t.s.units[e].x!.freed;
    };
    expect([go5(14, 'push'), go5(16, 'push'), go5(16, 'teleport')]).toEqual([true, false, true]);
  });
});

describe('Flight above a hazard of the ground (R-327)', () => {
  const over = (sec: string, zone: RegExp, up: number): Scene => {
    const t = strong(go('scn.mire-1', sec)), w = t.s.map.w, l = t.s.zones.find((z) => zone.test(z.name))!.cells, y = Math.min(...l.map((q) => (q / w) | 0)), row = l.filter((q) => ((q / w) | 0) === y), q = Math.min(...row), n = row.filter((c) => c - q < row.length).length;
    // The row of the pit, and a free square on either side.
    t.set((s) => { const type = s.map.type.slice(), elev = s.map.elev.slice(), tags = s.map.tags.slice(); for (let i = -2; i <= n + 1; i++) { type[q + i] = 0; elev[q + i] = 0; tags[q + i] = 0; } s.map = { ...s.map, type, elev, tags }; s.patches = []; s.terrKey += 'over'; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; });
    shove(sit(t, 'A1', q - 1, up).free(), t.id('A1'), 2 * n + 1, 3);
    return t;
  };
  it('c1 sec.mire.bubbling-tar-pit (11826): a Push through the Tar Pit catches them, and one through the air above it does not', () => {
    const caught = (up: number): [boolean, boolean] => { const t = over('sec.mire.bubbling-tar-pit', /Tar Pit/, up); return [conds(t, 'A1').includes('immobilized'), t.u('A1').hp < 60]; };
    expect([caught(0), caught(4)]).toEqual([[true, true], [false, false]]);
  });
});

describe('Flight above the leeches (R-327)', () => {
  it('c1 sec.mire.leech-infested-shallows (11806): a Push through the water brings leeches, and one through the air above it brings none', () => {
    const got = (up: number): boolean => {
      const t = strong(go('scn.mire-1', 'sec.mire.leech-infested-shallows')), w = t.s.map.w, l = t.s.zones.find((z) => /Leech/.test(z.name))!.cells, q = Math.min(...l);
      t.set((s) => { const type = s.map.type.slice(); type[q - 1] = 0; s.map = { ...s.map, type }; s.patches = []; s.terrKey += 'leech'; for (const u of s.units) if (u.kind !== 'thing') u.sq = 0; });
      expect(q % w).toBeGreaterThan(0);
      shove(sit(t, 'A1', q - 1, up).free(), t.id('A1'), 3, 3);
      return !!(t.s.scen as unknown as Record<string, unknown>).leeched;
    };
    expect([got(0), got(6)]).toEqual([true, false]);
  });
});

describe('The nearest target (7685 to 7690, R-328)', () => {
  const hero = (): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0 });
  const pick = (m: string, row: string, k: string, ...by: string[]): string => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const t: Table = table({ rows: [row], who: { W: { m, hp: 90 }, B: hero(), C: hero(), D: hero() }, seed } as never).free();
      for (const x of by) t.run((g) => { g.push('lose', { u: t.id('W'), n: 1, by: t.id(x), sid: -1, ent: 'x', why: 'x' }); });
      t.start('W');
      const u = (t.evs(k)[0] as unknown as { u: number }).u;
      seen.add(['B', 'C', 'D'].find((x) => t.id(x) === u)!);
    }
    return [...seen].sort().join('');
  };
  it('c1 mon.broken-saint-revenant.condemning-gaze (12797): of two at 4" the later attacker makes the Check, although somebody at 7" hurt them last', () => {
    expect([pick('mon.broken-saint-revenant', 'B...W...C..D', 'check', 'B', 'C', 'D'), pick('mon.broken-saint-revenant', 'B...W...C..D', 'check', 'C', 'B', 'D')]).toEqual(['C', 'B']);
  });
  it('c1 mon.flame-guardian.cinder-burst (13920): of two equally near the later attacker is burst, although somebody farther away hurt them last', () => {
    expect([pick('mon.flame-guardian', 'B...W....C...D', 'damage', 'B', 'C', 'D'), pick('mon.flame-guardian', 'B...W....C...D', 'damage', 'C', 'B', 'D')]).toEqual(['C', 'B']);
  });
  it('c1 sec.pale-city.awakening-frozen-statue (11575, 7688): of two Heroes equally near with equal HP, the one who hurt that Guardian most recently', () => {
    const STATUE = 'sec.pale-city.awakening-frozen-statue';
    const whom = (...by: string[]): string => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 12; seed++) {
        const t = strong(go('scn.pale-city-1', STATUE, { seed })), w = t.s.map.w;
        const u = t.s.units.find((x) => x.group && t.s.groups[x.group - 1].x?.sec === STATUE)!.id;
        flat(t); sit(t, u, 18 * w + 18); sit(t, 'A1', 18 * w + 14); sit(t, 'A2', 18 * w + 22);
        for (const k of by) t.run((g) => { g.push('lose', { u, n: 1, by: t.id(k), sid: -1, ent: 'x', why: 'x' }); });
        t.ops('', [{ op: 'custom', fn: 'pcHunt' } as never]);
        const to = t.s.units[u].rules.find((r) => r.r === 'fx.sec-pale-city.hunt')?.v?.t;
        seen.add(to === t.id('A1') ? 'A1' : to === t.id('A2') ? 'A2' : '-');
      }
      return [...seen].sort().join('+');
    };
    expect([whom('A1', 'A2'), whom('A2', 'A1'), whom('A2'), whom()]).toEqual(['A2', 'A1', 'A2', 'A1+A2']);
  });
});

describe('The rows that waited for another auditor', () => {
  const GLYPH = 'sec.pale-city.glyph-of-absolute-zero';
  it(`c1 ${GLYPH} (11665): a Monster sets it off too, 3" from the glyph is in the burst and 4" is not, a failure is 2d6 ice and Immobilized, a success nothing, and it bursts once`, () => {
    const t = strong(go('scn.pale-city-3', GLYPH)), w = t.s.map.w;
    flat(t);
    t.set((s) => { for (const u of s.units) { u.items = []; u.weapons = []; u.av = 0; u.rules = u.kind === 'hero' ? [] : u.rules; } });
    const q = 18 * w + 18; t.set((s) => { const o = s.objs.find((x) => x.key === 'glyph')!; o.sq = q; delete o.cells; });
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold' }], at: 'obj:glyph', within: 6 }]);
    const k = t.s.units.at(-1)!.id;
    sit(t, k, q - 2); sit(t, 'A1', q + 3); sit(t, 'A2', q + 4 * w);
    t.set((s) => { s.units[k].hp = s.units[k].hpMax = 40; }).free();
    shove(t, k, 2, 3);
    const c = t.evs('check') as unknown as { u: number; ok: boolean }[];
    // 529 and R-333: a Monster succeeds on the Check of a marker, without a die, and a success is nothing.
    expect(c.map((x) => x.u)).toEqual([t.id('A1')]); expect([t.u(k).hp, t.u(k).cond.some((x) => x.c === 'immobilized')]).toEqual([40, false]);
    for (const id of [t.id('A1')]) { const e = c.find((x) => x.u === id)!, hurt = t.u(id).hpMax - t.u(id).hp, held = t.u(id).cond.some((x) => x.c === 'immobilized'); expect([id, held, hurt >= 2 || (!held && hurt === 0)]).toEqual([id, !e.ok, true]); expect(hurt > 0).toBe(!e.ok); }
    expect([t.u('A2').hp, !!t.s.objs.find((o) => o.key === 'glyph' && !o.gone)]).toEqual([60, false]);
    const n = checks(t); sit(t, 'A2', q - w); shove(t, t.id('A2'), 2, 5);
    expect(checks(t)).toBe(n);
  });
  it('c1 sec.ashlands.pressure-plate-alarm (11337): a teleport, and a Push onto or across a plate, sound it, and a Push through the air above does not (R-327)', () => {
    const plate = (how: 'teleport' | 'onto' | 'across' | 'aloft'): number => {
      const t = go('scn.ashlands-1', 'sec.ashlands.pressure-plate-alarm');
      const p = t.obj('plate1').sq; flatAround(t, p);
      sit(t, 'A1', p - 1, how === 'aloft' ? 4 : 0);
      if (how === 'teleport') port(t, t.id('A1'), p); else { shove(t, t.id('A1'), how === 'onto' ? 1 : 2, 3); expect(t.u('A1').sq - p).toBe(how === 'onto' ? 0 : 1); }
      return Number(t.s.scen.ashAlarm ?? 0);
    };
    expect([plate('teleport'), plate('onto'), plate('across'), plate('aloft')]).toEqual([1, 1, 1, 0]);
  });
});
