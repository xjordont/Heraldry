// The Secondary Objectives of the Undermarches (11442-11556). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { Scene as SceneClass } from './kit.ts';
import { G2 } from '../../src/engine/space.ts';
import { mods } from '../../src/engine/query.ts';
import { soundness } from '../../tools/invariants.ts';
declare module './kit.ts' { interface Scene { no2(q: number): boolean } }
SceneClass.prototype.no2 = function (this: Scene, q: number): boolean { const g = G2(this.s); return g.type[q] !== 0 || this.s.units.some((u) => u.at === 'in' && u.sq === q && u.kind !== 'thing') || this.s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q)); };

const S = 'scn.undermarches-3';
const ID = (k: string): string => `sec.undermarches.${k}`;
const BRIDGE = ID('unstable-rock-bridge-hazard'), GEODE = ID('luminous-crystal-geode-harvest'), EGGS = ID('spider-ambush-ledge-and-eggs'), SPRING = ID('subterranean-spring-of-vigour');
const FUNGUS = ID('cavern-fungus-grove-hazard-and-boon'), MINER = ID('lost-miners-final-stand'), ECHO = ID('echoing-chasm-of-nightmares'), KOBOLD = ID('kobold-scavenger-warren-exit');
const LOG = ID('ancient-cave-hazard-swinging-log'), COINS = ID('predators-treasure-lure'), SULPHUR = ID('sulphur-pool-and-geyser'), GLOW = ID('predators-glowing-lure');
const ELF = ID('deep-elf-ritual-remnants'), GUANO = ID('unstable-guano-platform'), WARNING = ID('chasm-echoes-of-warning'), LODE = ID('the-lodestone-anomaly');
const EMBER = ID('dormant-ember-guardians'), FLOOD = ID('flooded-section-with-hidden-current'), PROPHECY = ID('geode-of-minor-prophecy'), RUMBLE = ID('rumbling-forewarning-of-collapse');
const ALL = [BRIDGE, GEODE, EGGS, SPRING, FUNGUS, MINER, ECHO, KOBOLD, LOG, COINS, SULPHUR, GLOW, ELF, GUANO, WARNING, LODE, EMBER, FLOOD, PROPHECY, RUMBLE];
beforeAll(async () => { await load('sec-undermarches'); });

/** Only the rules of the objective: the Quake of the scenario stays out of the way. */
const calm = (t: Scene): Scene => t.set((s) => { s.global = s.global.filter((x) => !x.r.startsWith('fx.scn')); });
/** The free square that satisfies `ok`. */
function free(t: Scene, ok: (x: number, y: number) => boolean): number {
  const w = t.s.map.w;
  for (let q = 0; q < w * t.s.map.h; q++) if (!t.no2(q) && ok(q % w, (q / w) | 0)) return q;
  throw new Error('no such square');
}
/** Stands somebody exactly there. Nothing answers it. */
const set = (t: Scene, who: string, q: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = G2(s).elev[q]; });
const go = (sec: string, o: SceneOpts = {}): Scene => calm(scene(S, { size: 2, sec, lvl: 1, ...o })).clear(sec !== EMBER);
/** Squares in a straight line, open and empty, that lead up to `q`: [first, ..., last before q]. */
function lane(t: Scene, q: number, n: number): { x: number; y: number; dx: number; dy: number } {
  const w = t.s.map.w, [x, y] = [q % w, (q / w) | 0];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ok = Array.from({ length: n }, (_, i) => i + 1).every((i) => { const a = x - dx * i, b = y - dy * i; return a >= 0 && b >= 0 && a < w && b < t.s.map.h && !t.no2(b * w + a); });
    if (ok) return { x, y, dx, dy };
  }
  throw new Error('no free lane');
}
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === `fx.sec-undermarches.${r}`);
const live = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const W = (t: Scene): number => t.s.map.w;
const xy = (t: Scene, q: number): [number, number] => [q % W(t), (q / W(t)) | 0];
const at = (t: Scene, x: number, y: number): number => y * W(t) + x;
/** Uses an object with a Check that shows `d`. */
const check = (t: Scene, who: string, key: string, how: string, d: number, ...more: [number, number, string?][]): Scene => { t.put(who, key).start(who); t.dice([20, d], ...more); t.act(t.way(key, how)); return t; };

describe('the Undermarches objectives: every one can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) for (const s of [S, 'scn.undermarches-5']) expect(() => scene(s, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1-4: the Bridge, the Geode, the Eggs, and the Spring', () => {
  it(`sec.undermarches.unstable-rock-bridge-hazard (11445): a chasm 3" wide, and a 1" bridge with HP 15 and AV 1 across it`, () => {
    const t = go(BRIDGE), o = obj(t, 'bridge')!;
    expect([o.cells!.length, t.u(o.body![0]).hp, t.u(o.body![0]).av]).toEqual([3, 15, 1]);
  });
  it(`sec.undermarches.unstable-rock-bridge-hazard (11447): 5 damage from one source rolls 1d6, and on 1-3 a section crumbles; 4 damage rolls nothing`, () => {
    const t = go(BRIDGE), b = obj(t, 'bridge')!.body![0];
    t.put('A1', 'bridge');
    t.dice().hurt(t.u(b).id as never, 'A1', 4);
    expect([obj(t, 'bridge')!.cells!.length, t.left]).toEqual([3, 0]);
    t.dice([6, 4]).hurt(t.u(b).id as never, 'A1', 5);
    expect(obj(t, 'bridge')!.cells!.length).toBe(3);
  });
  it(`sec.undermarches.unstable-rock-bridge-hazard (11446): the party that demolishes it gains 2 x the unit of Coins`, () => {
    const t = go(BRIDGE), b = obj(t, 'bridge')!.body![0];
    t.hurt(t.u(b).id as never, 'A1', 99);
    expect([obj(t, 'bridge') ?? null, paid(t, BRIDGE), secondaryDone(t.s, BRIDGE)]).toEqual([null, 12, true]);
  });
  it(`sec.undermarches.luminous-crystal-geode-harvest (11452): the first success pays 1 x the unit and 1d2 Shards, the second Hero 2 x and 1 Shard, and the Geode is depleted`, () => {
    const t = go(GEODE);
    check(t, 'A1', 'geode', 'crack', 18, [2, 2], [4, 3]);
    expect([paid(t, GEODE), t.s.scen.shards]).toEqual([6, { [t.id('A1')]: 2 }]);
    expect(t.no(t.way('geode', 'crack'))).toBeTruthy();
    t.end();
    check(t, 'A2', 'geode', 'crack', 18, [4, 3]);
    expect([paid(t, GEODE), (t.s.scen.shards as Record<number, number>)[t.id('A2')], obj(t, 'geode') ?? null]).toEqual([18, 1, null]);
    t.end().fire('battleEnd');
    expect(paid(t, GEODE)).toBe(18 + 5);
  });
  it(`sec.undermarches.luminous-crystal-geode-harvest (11451): on a 1 of 1d4 with no Resting Group a Giant Centipede comes within 3", Awake, at APL 1, and a Black Widow at APL 3`, () => {
    for (const [lvl, m] of [[1, 'mon.giant-centipede'], [3, 'mon.giant-black-widow']] as const) {
      const t = check(go(GEODE, { lvl }), 'A1', 'geode', 'crack', 2, [4, 1]);
      const [c] = live(t, m);
      expect([t.s.groups[c.group - 1].awake, t.gap(c.sq, 'geode') <= 3, paid(t, GEODE)]).toEqual([true, true, 0]);
    }
  });
  it(`sec.undermarches.luminous-crystal-geode-harvest (11452): a Shard is crushed for Light in an Aura 2" until the end of the round, and one that is kept sells for 1c`, () => {
    const t = check(go(GEODE), 'A1', 'geode', 'crack', 18, [2, 1], [4, 3]);
    const free = t.u('A1').ap;
    t.dice().act('ability:fx.sec-undermarches.shard#act.crush');
    expect([(t.s.scen.shards as Record<number, number>)[t.id('A1')], t.s.zones.some((z) => z.light), t.u('A1').ap]).toEqual([0, true, free]);
    t.end().round();
    expect(t.s.zones.some((z) => z.name === 'Luminous Shard')).toBe(false);
    const u = check(go(GEODE), 'A1', 'geode', 'crack', 18, [2, 1], [4, 3]);
    u.end().fire('battleEnd');
    expect(paid(u, GEODE)).toBe(6 + 1);
  });
  it(`sec.undermarches.spider-ambush-ledge-and-eggs (11455, 11458): the sac has HP 1 and AV 0, and the first Hero within 2" brings 1 Black Widow beside them at APL 1, once`, () => {
    const t = go(EGGS), o = obj(t, 'sac1')!, b = t.u(o.body![0]), { x, y, dx, dy } = lane(t, o.sq, 4);
    expect([b.hp, b.av]).toEqual([1, 0]);
    set(t, 'A1', at(t, x - 4 * dx, y - 4 * dy)).start('A1').move(x - 3 * dx, y - 3 * dy);
    expect(live(t, 'mon.giant-black-widow')).toHaveLength(0);
    t.move(x - 2 * dx, y - 2 * dy);
    const [w] = live(t, 'mon.giant-black-widow');
    expect([live(t, 'mon.giant-black-widow').length, t.s.groups[w.group - 1].awake, t.gap(w.sq, t.u('A1').sq) <= 1.5, obj(t, 'sac1')!.x!.sprung]).toEqual([1, true, true, 1]);
  });
  it(`sec.undermarches.spider-ambush-ledge-and-eggs (11458): at APL 3 it is 1d2 Black Widows`, () => {
    const t = go(EGGS, { lvl: 3 }), { x, y, dx, dy } = lane(t, obj(t, 'sac1')!.sq, 3);
    set(t, 'A1', at(t, x - 3 * dx, y - 3 * dy)).start('A1').say('A1').move(x - 2 * dx, y - 2 * dy);
    expect([1, 2]).toContain(live(t, 'mon.giant-black-widow').length);
  });
  it(`sec.undermarches.spider-ambush-ledge-and-eggs (11457): destroying a sac pays 1 x the unit to the destroying party`, () => {
    const t = go(EGGS), b = t.u(obj(t, 'sac1')!.body![0]).id;
    t.hurt(b as never, 'A1', 1);
    expect([paid(t, EGGS), obj(t, 'sac1') ?? null]).toEqual([6, null]);
  });
  it(`sec.undermarches.spider-ambush-ledge-and-eggs (11457): an intact sac is collected for 1 AP, and pays 2 x the unit only when extracted`, () => {
    const t = go(EGGS);
    const ledge = t.s.patches.find((x) => x.name === 'High ledge')!; set(t, 'A1', ledge.cells.find((c) => c !== obj(t, 'sac1')!.sq && !t.no2(c))!).start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('sac1', 'collect'));
    expect([obj(t, 'sac1')!.held, t.u('A1').ap, paid(t, EGGS)]).toEqual([t.id('A1'), ap - 1, 0]);
    t.end().leave('A1');
    expect(paid(t, EGGS)).toBe(12);
  });
  it(`sec.undermarches.subterranean-spring-of-vigour (11462): one drink for each Hero heals 1d6, and gives +1 AP in the next activation`, () => {
    const t = go(SPRING);
    t.set((s) => { s.units[t.id('A1')].hp -= 8; });
    const hp = t.u('A1').hp;
    t.put('A1', 'spring').start('A1').dice([6, 5]).act(t.way('spring', 'drink'));
    expect(t.u('A1').hp).toBe(hp + 5);
    expect(t.no(t.way('spring', 'drink'))).toBeTruthy();
    t.end().round().start('A1');
    expect(t.u('A1').ap).toBe(t.u('A1').apMax + 1);
    t.end().round().start('A1');
    expect(t.u('A1').ap).toBe(t.u('A1').apMax);
  });
  it(`sec.undermarches.subterranean-spring-of-vigour (11463): the fourth drink, across both parties, finds 2 x the unit, and there is no fifth`, () => {
    const t = scene(S, { mode: 'pvpve', size: 3, sec: SPRING, lvl: 1 }).clear(true);
    for (const w of ['A1', 'B1', 'A2', 'B2']) { t.put(w, 'spring').start(w).dice([6, 1]).act(t.way('spring', 'drink')); t.end(); }
    expect([paid(t, SPRING, 0), paid(t, SPRING, 1), obj(t, 'spring') ?? null]).toEqual([0, 12, null]);
  });
});

/** Stands a Hero just outside an area of the scenario's facts, and walks them in. */
function intoArea(t: Scene, who: string, k: string): Scene {
  const l = t.s.scen[k] as unknown as number[], w = W(t);
  for (const q of l) for (const d of [-1, 1, -w, w]) {
    const from = q + d;
    if (l.includes(from) || t.no2(from) || t.no2(q) || Math.abs((from % w) - (q % w)) > 1) continue;
    return set(t, who, from).start(who).move(q % w, (q / w) | 0);
  }
  throw new Error('no way in');
}

/** A real Source with a tag: an ability of the Hero that reaches the square they stand on. */
function boom(t: Scene, who: string, tag: 'sound' | 'explosion' | 'stone', d = 18): Scene {
  const r = `fx.um.${tag}`;
  if (!C.rules.has(r)) C.addRule(r, r, { name: r, acts: [{ id: 'go', name: r, cost: {}, tags: [tag], target: [{ t: 'area', shape: { aura: 1 }, hits: 'any' }], do: [] }] });
  t.set((s) => { if (!s.units[t.id(who)].rules.some((x) => x.r === r)) s.units[t.id(who)].rules.push({ r, id: s.nextId++, own: -1 }); });
  if (t.s.ask?.point === 'act') t.end();
  t.start(who).dice([20, d]).act(`ability:${r}#act.go`).free();
  return t.end();
}
describe('5-8: the Fungus Grove, the Miner, the Echoes, and the Kobolds', () => {
  it(`sec.undermarches.cavern-fungus-grove-hazard-and-boon (11467, 11468): entering asks a SPI Check; a success attunes, and no second Check is made`, () => {
    const t = go(FUNGUS);
    t.dice([20, 18], [20, 17]);
    intoArea(t, 'A1', 'grove');
    expect([has(t, 'A1', 'attuned'), paid(t, FUNGUS), t.left]).toEqual([true, 0, 0]);
    t.end();
    expect(t.evs('check').length).toBe(1);
  });
  it(`sec.undermarches.cavern-fungus-grove-hazard-and-boon (11468): the first party with two attuned Heroes gains 2 x the unit; the token adds 1d4 to one Check`, () => {
    const t = go(FUNGUS);
    t.dice([20, 18], [20, 17], [20, 16], [20, 15]).free();
    intoArea(t, 'A1', 'grove').end();
    intoArea(t, 'A2', 'grove');
    expect(paid(t, FUNGUS)).toBe(12);
  });
  it(`sec.undermarches.cavern-fungus-grove-hazard-and-boon (11469): a failure rolls 1d4: Poisoned [d4], Sleeping, Slowed, or Weakened`, () => {
    for (const [d, c] of [[1, 'poisoned'], [2, 'sleeping'], [3, 'slowed'], [4, 'weakened']] as const) {
      const t = go(FUNGUS);
      t.dice([20, 1], [20, 2], [4, d], [20, 18], [20, 17]);
      intoArea(t, 'A1', 'grove');
      expect(conds(t, 'A1')).toContain(c);
      if (c === 'poisoned') expect(t.u('A1').cond.find((x) => x.c === 'poisoned')!.d).toBe(4);
    }
  });
  it(`sec.undermarches.lost-miners-final-stand (11474): the remains give 2 x the unit and the Journal; reading it places an Unstable Wall with HP 10 and AV 1, at least 6" from the edges`, () => {
    const t = go(MINER);
    t.put('A1', 'remains').start('A1').act(t.way('remains', 'examine'));
    const j = obj(t, 'journal')!;
    expect([paid(t, MINER), j.held, obj(t, 'remains') ?? null]).toEqual([12, t.id('A1'), null]);
    const read = 'ability:fx.sec-undermarches.journal#act.read';
    const g = t.s.map.w, all = Array.from({ length: g * t.s.map.h }, (_, i) => i);
    const sq = all.find((q) => !t.no(read, xy(t, q)));
    if (sq === undefined) console.log(all.map((q) => t.no(read, xy(t, q))).filter((v, i, l) => l.indexOf(v) === i));
    expect(t.no(read, xy(t, all[0]))).toBeTruthy();
    expect(sq).toBeDefined();
    t.act(read, xy(t, sq!));
    const wall = obj(t, 'unstable-wall')!;
    // Its body is the rock of the wall, and no combatant that stands inside one.
    expect(soundness(t.s).filter((x) => x.includes('Unstable Wall'))).toEqual([]);
    expect([t.u(wall.body![0]).hp, t.u(wall.body![0]).av]).toEqual([10, 1]);
    for (const q of wall.cells!) { const [x, y] = xy(t, q); expect(Math.min(x, y, g - 1 - x, t.s.map.h - 1 - y)).toBeGreaterThanOrEqual(6); }
    const before = paid(t, MINER), b = t.u(wall.body![0]).id;
    t.end().hurt(b as never, 'A2', 99);
    expect([paid(t, MINER) - before, obj(t, 'unstable-wall') ?? null]).toEqual([12, null]);
    for (const q of wall.cells!) expect(G2(t.s).type[q]).toBe(0);
  });
    it(`sec.undermarches.echoing-chasm-of-nightmares (11479): a sound within 6" echoes, and its maker passes a SPI Check or is Frightened; beyond 6" it does not`, () => {
    const t = go(ECHO), o = obj(t, 'chasm')!, [x, y] = xy(t, Math.min(...o.cells!));
    set(t, 'A1', at(t, x - 2, y));
    boom(t, 'A1', 'sound', 1);
    expect(conds(t, 'A1')).toContain('frightened');
    expect(t.s.scen.echoes).toEqual([1, 0]);
    t.put('A2', free(t, (a, b) => Math.abs(a - x) >= 12 && Math.abs(b - y) <= 3));
    boom(t, 'A2', 'sound', 1);
    expect([conds(t, 'A2').includes('frightened'), t.s.scen.echoes]).toEqual([false, [1, 0]]);
  });
  it(`sec.undermarches.kobold-scavenger-warren-exit (11484): at the start of Round 3, 1d3+1 Kobolds come within 1" of the Tunnel Exit, Awake`, () => {
    const t = go(KOBOLD);
    t.until(2);
    expect(live(t, 'mon.kobold')).toHaveLength(0);
    t.until(3);
    const l = live(t, 'mon.kobold');
    expect(l.length).toBeGreaterThanOrEqual(2);
    expect(l.length).toBeLessThanOrEqual(4);
    for (const k of l) expect([t.gap(k.sq, 'tunnel') <= 1.5, t.s.groups[k.group - 1].awake]).toEqual([true, true]);
  });
  it(`sec.undermarches.kobold-scavenger-warren-exit (11484): a Kobold takes a dropped objective, walks to the Exit, and escapes with it, and then nobody is paid`, () => {
    const t = go(KOBOLD);
    t.until(3);
    const [k, ...rest] = live(t, 'mon.kobold');
    t.set((s) => { for (const u of rest) s.units[u.id].at = 'gone'; });
    const [kx, ky] = xy(t, k.sq), dx = kx < 18 ? 1 : -1;
    t.run((g) => { const s = g.s; s.objs.push({ id: s.objs.length, kind: 'objective', key: 'idol', name: 'Idol', sq: at(t, kx + 3 * dx, ky), held: -1, x: { carry: 1, dropped: 1 } }); });
    for (const h of ['A1', 'A2']) t.put(h, at(t, kx < 18 ? W(t) - 2 : 1, h === 'A1' ? 1 : 34));
    const name = k.id as never;
    t.start(name);
    expect(obj(t, 'idol')!.held).toBe(k.id);
    for (let i = 0; i < 4 && t.u(name).at === 'in'; i++) { if (t.s.ask?.u === k.id) t.end(); t.round().start(name); }
    expect([t.u(name).at, t.s.scen.koboldGot]).toEqual(['gone', 1]);
    t.fire('battleEnd');
    expect(paid(t, KOBOLD)).toBe(0);
  });
  it(`sec.undermarches.kobold-scavenger-warren-exit (11483): the party that defeated the most Kobolds gains 2 x the unit; a tie gives each 1 x`, () => {
    const t = go(KOBOLD);
    t.until(3);
    const [k] = live(t, 'mon.kobold');
    t.hurt(k.id as never, 'A1', 99).fire('battleEnd');
    expect(paid(t, KOBOLD)).toBe(12);
    const p = scene(S, { mode: 'pvpve', size: 2, sec: KOBOLD, lvl: 1 }).clear(true);
    p.until(3);
    const [a, b] = live(p, 'mon.kobold');
    p.hurt(a.id as never, 'A1', 99).hurt(b.id as never, 'B1', 99).fire('battleEnd');
    expect([paid(p, KOBOLD, 0), paid(p, KOBOLD, 1)]).toEqual([6, 6]);
  });
});

/** Puts a Hero on the ledge, beside what stands there. */
const onLedge = (t: Scene, who: string, key: string): Scene => { const o = obj(t, key)!, p = t.s.patches.find((x) => x.name?.endsWith('edge'))!; return set(t, who, p.cells.find((c) => c !== o.sq && !t.no2(c))!); };
/** Walks a Hero onto a square from its neighbour in the direction (dx, dy). */
const step = (t: Scene, who: string, x: number, y: number, dx: number, dy: number): Scene => set(t, who, at(t, x - dx, y - dy)).start(who).move(x, y);

describe('9-12: the Log, the two Lures, and the Geyser', () => {
  const crossing = (t: Scene): [number, number, number, number] => {
    const l = obj(t, 'wire')!.cells ?? [obj(t, 'wire')!.sq], [x, y] = xy(t, l[0]);
    const across = l.length > 1 && l[1] - l[0] === 1;
    return [x, y, across ? 0 : 1, across ? 1 : 0];
  };
  it(`sec.undermarches.ancient-cave-hazard-swinging-log (11492): the first to cross springs the log: a failed DEX Check is 2d6 blunt damage and Prone, once`, () => {
    const t = go(LOG, { rec: { A1: { items: [] } } }), [x, y, dx, dy] = crossing(t);
    const hp = t.u('A1').hp;
    t.dice([20, 1], [6, 3], [6, 4]);
    step(t, 'A1', x, y, dx, dy);
    expect([hp - t.u('A1').hp, conds(t, 'A1').includes('prone'), obj(t, 'wire') ?? null, t.left]).toEqual([7, true, null, 0]);
  });
  it(`sec.undermarches.ancient-cave-hazard-swinging-log (11489, 11491): a secured wire cannot trigger, and pays 3 x the unit`, () => {
    const t = go(LOG), [x, y, dx, dy] = crossing(t);
    set(t, 'A1', at(t, x - dx, y - dy)).start('A1').dice([20, 18]).act(t.way('wire', 'secure'));
    expect([paid(t, LOG), obj(t, 'wire') ?? null]).toEqual([18, null]);
    t.end();
    t.dice();
    step(t, 'A2', x, y, dx, dy);
    expect(t.left).toBe(0);
  });
  it(`sec.undermarches.ancient-cave-hazard-swinging-log (11490): a failure to secure it triggers it, and no Coins are paid`, () => {
    const t = go(LOG), [x, y, dx, dy] = crossing(t);
    set(t, 'A1', at(t, x - dx, y - dy)).start('A1').dice([20, 1]).act(t.way('wire', 'secure'));
    expect([paid(t, LOG), obj(t, 'wire') ?? null]).toEqual([0, null]);
  });
  it(`sec.undermarches.predators-treasure-lure (11497): taking the false Coins removes them and places a Widow at APL 1, a Vrymk at APL 3, beside the Hero`, () => {
    for (const [lvl, m] of [[1, 'mon.giant-black-widow'], [3, 'mon.vrymk']] as const) {
      const t = go(COINS, { lvl });
      onLedge(t, 'A1', 'coins').start('A1').act(t.way('coins', 'take'));
      const [w] = live(t, m);
      expect([obj(t, 'coins') ?? null, t.s.groups[w.group - 1].awake, t.gap(w.sq, t.u('A1').sq) <= 1.5, paid(t, COINS)]).toEqual([null, true, true, 0]);
      expect(live(t, 'mon.cryptstrangler')).toHaveLength(0);
    }
  });
  it(`sec.undermarches.predators-treasure-lure (11497): at APL 5 a Cryptstrangler, and a failed STR Check Immobilizes until 1 AP and a STR or DEX Check`, () => {
    const t = go(COINS, { lvl: 5 });
    onLedge(t, 'A1', 'coins').start('A1').dice([20, 1]).act(t.way('coins', 'take'));
    expect(live(t, 'mon.cryptstrangler')).toHaveLength(1);
    expect(conds(t, 'A1')).toContain('immobilized');
    const ap = t.u('A1').ap;
    t.say('STR').dice([20, 19]).act('ability:fx.sec-undermarches.strangled#act.escape');
    expect([conds(t, 'A1').includes('immobilized'), t.u('A1').ap]).toEqual([false, ap - 1]);
  });
  it(`sec.undermarches.predators-treasure-lure (11496): when the hidden Monster is defeated, a Chest with 1 Treasure roll appears in its space`, () => {
    const t = go(COINS);
    onLedge(t, 'A1', 'coins').start('A1').act(t.way('coins', 'take'));
    const [w] = live(t, 'mon.giant-black-widow'), sq = w.sq;
    t.end().hurt(w.id as never, 'A1', 999);
    const c = obj(t, 'lair')!;
    expect([c.kind, c.sq, c.x!.n, secondaryDone(t.s, COINS)]).toEqual(['chest', sq, 1, true]);
  });
  it(`sec.undermarches.sulphur-pool-and-geyser (11500): ending an activation in the Pool is 1 acid damage`, () => {
    const t = go(SULPHUR, { rec: { A2: { items: [] } } }), l = t.s.scen.pool as unknown as number[];
    const q = l.find((c) => c !== obj(t, 'vent')!.sq)!, hp = t.u('A2').hp;
    set(t, 'A2', q).start('A2').end();
    expect(hp - t.u('A2').hp).toBe(1);
  });
  it(`sec.undermarches.sulphur-pool-and-geyser (11504): capping the vent for 2 AP pays 4 x the unit and stops the Geyser; a failure does neither`, () => {
    const t = check(go(SULPHUR), 'A1', 'vent', 'cap', 1);
    expect([paid(t, SULPHUR), t.s.scen.vented]).toEqual([0, undefined]);
    const u = check(go(SULPHUR), 'A1', 'vent', 'cap', 18);
    expect([paid(u, SULPHUR), u.s.scen.vented]).toEqual([24, 1]);
    u.end().dice().fire('monsterPhaseStart');
    expect(u.left).toBe(0);
  });
  it(`sec.undermarches.sulphur-pool-and-geyser (11505): on a 1-2 the Geyser erupts in a 3" Line: a failed DEX Check is 1d8 fire and a Push of 1" away`, () => {
    const t = go(SULPHUR, { rec: { A2: { items: [] } } }), v = obj(t, 'vent')!, [x, y] = xy(t, v.sq);
    const [dx, dy, d] = ([[1, 0, 3], [-1, 0, 7], [0, -1, 1], [0, 1, 5]] as const).find(([a, b]) => [1, 2, 3].every((i) => { const i2 = x + a * i, j2 = y + b * i; return i2 >= 0 && j2 >= 0 && i2 < W(t) && j2 < t.s.map.h && !t.no2(at(t, i2, j2)); }))!;
    set(t, 'A2', at(t, x + 2 * dx, y + 2 * dy));
    const hp = t.u('A2').hp;
    t.dice([6, 2], [8, d], [20, 1], [8, 5], [2, 1, 'direction']).fire('monsterPhaseStart');
    expect([hp - t.u('A2').hp, t.u('A2').sq]).toEqual([5, at(t, x + 3 * dx, y + 3 * dy)]);
    t.free().dice([6, 3]).fire('monsterPhaseStart');
    expect(t.left).toBe(0);
  });
  it(`sec.undermarches.predators-glowing-lure (11510): within 1" the Lure is removed, and a Widow (APL 1) or a Vrymk (APL 3) is beside the Hero; 2" away nothing`, () => {
    for (const [lvl, m] of [[1, 'mon.giant-black-widow'], [3, 'mon.vrymk']] as const) {
      const t = go(GLOW, { lvl }), { x, y, dx, dy } = lane(t, obj(t, 'glow')!.sq, 3);
      set(t, 'A1', at(t, x - 3 * dx, y - 3 * dy)).start('A1').move(x - 2 * dx, y - 2 * dy);
      expect(live(t, m)).toHaveLength(0);
      t.move(x - dx, y - dy);
      const [w] = live(t, m);
      expect([obj(t, 'glow') ?? null, t.s.groups[w.group - 1].awake, t.gap(w.sq, t.u('A1').sq) <= 1.5]).toEqual([null, true, true]);
      const before = paid(t, GLOW);
      t.end().hurt(w.id as never, 'A1', 999);
      expect([paid(t, GLOW) - before, w.mon!.noCv ? 0 : 1]).toEqual([5 * (2 + 4 * lvl), 1]);
    }
  });
});

describe('13-16: the Ritual, the Platform, the Warning, and the Lodestone', () => {
  it(`sec.undermarches.deep-elf-ritual-remnants (11515): a success gives the party the Knowledge of Shadow Magic and 1 x the unit`, () => {
    const t = check(go(ELF), 'A1', 'alcove', 'examine', 18);
    expect([paid(t, ELF), t.s.parties[0]!.heroes.length, obj(t, 'alcove') ?? null]).toEqual([6, 2, null]);
  });
  it(`sec.undermarches.deep-elf-ritual-remnants (11516): a failure is Disadvantage on the next SPI Check against Frightened`, () => {
    const t = check(go(ELF), 'A1', 'alcove', 'examine', 1);
    expect([paid(t, ELF), has(t, 'A1', 'unnerved'), has(t, 'A2', 'unnerved')]).toEqual([0, true, false]);
    t.dice([20, 19], [20, 2]).ops('A1', [{ op: 'check', who: 'self', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }]);
    expect([conds(t, 'A1').includes('frightened'), t.left]).toEqual([true, 0]);
  });
  const platform = (t: Scene): number[] => t.s.scen.platform as unknown as number[];
  it(`sec.undermarches.unstable-guano-platform (11521): one combatant on it is safe; two make it fall: they are Prone, unhurt, and 2" down, and the strongbox holds 1 Treasure roll`, () => {
    const t = go(GUANO), [x, y] = xy(t, platform(t)[0]), west = x > 1, from = west ? x - 1 : x + 3, into = west ? x : x + 2;
    set(t, 'A1', at(t, from, y)).start('A1').move(into, y).end();
    expect(obj(t, 'strongbox') ?? null).toBeNull();
    const hp = t.u('A1').hp + t.u('A2').hp;
    set(t, 'A2', at(t, from, y + 1)).start('A2').move(into, y + 1);
    expect([conds(t, 'A1').includes('prone'), conds(t, 'A2').includes('prone'), t.u('A1').hp + t.u('A2').hp, t.u('A1').z, obj(t, 'strongbox')!.x!.n]).toEqual([true, true, hp, -2, 1]);
  });
  it(`sec.undermarches.unstable-guano-platform (11521): an Explosion on any part of it collapses it`, () => {
    const t = go(GUANO), [x, y] = xy(t, platform(t)[0]);
    boom(set(t, 'A1', at(t, x + 1, y + 1)), 'A1', 'explosion');
    expect([conds(t, 'A1').includes('prone'), obj(t, 'strongbox')!.x!.n]).toEqual([true, 1]);
  });
  it(`sec.undermarches.chasm-echoes-of-warning (11525, 11527): it shows no marker, pays 1 x the unit, gives the party Advantage on its next Initiative roll, and is resolved once`, () => {
    // RC532: "calls into the dark and listens to what comes back. That party gains Advantage on its next Initiative roll."
    const t = scene(S, { size: 2, sec: WARNING, lvl: 1 });
    t.set((s) => { const o = s.objs.find((x) => x.key !== 'echo')!; o.secret = 'the real one'; o.known = []; });
    const o = t.s.objs.find((x) => x.secret === 'the real one')!;
    t.say(o.name).put('A1', 'echo').start('A1').act(t.way('echo', 'shout'));
    expect([paid(t, WARNING), t.s.objs.find((x) => x.id === o.id)!.known]).toEqual([6, []]);
    expect(mods(t.s, 'custom', t.id('A2'), { e: { k: 'initAdv', side: 0 } }).length).toBe(1);
    t.end().put('A2', 'echo').start('A2');
    expect(t.no(t.way('echo', 'shout'))).toBeTruthy();
  });
  it(`sec.undermarches.the-lodestone-anomaly (11531): at the start of a round every combatant within 4" is pulled 1", and one beyond is not`, () => {
    const t = go(LODE), [x, y] = xy(t, obj(t, 'lodestone')!.sq), dx = x < 18 ? 1 : -1;
    set(t, 'A1', at(t, x + 4 * dx, y)).put('A2', at(t, x + 6 * dx, y));
    t.fire('roundStart');
    expect([Math.abs(xy(t, t.u('A1').sq)[0] - x), Math.abs(xy(t, t.u('A2').sq)[0] - x)]).toEqual([3, 6]);
  });
  it(`sec.undermarches.the-lodestone-anomaly (11531): a Hero beside it is Immobilized until 1 AP wrenches them free`, () => {
    const t = go(LODE), [x, y] = xy(t, obj(t, 'lodestone')!.sq), dx = x < 18 ? 1 : -1;
    set(t, 'A1', at(t, x + 2 * dx, y)).start('A1').move(x + dx, y);
    expect(conds(t, 'A1')).toContain('immobilized');
    const ap = t.u('A1').ap;
    t.act('ability:fx.sec-undermarches.lodged#act.wrench');
    expect([conds(t, 'A1').includes('immobilized'), t.u('A1').ap]).toEqual([false, ap - 1]);
  });
  it(`sec.undermarches.the-lodestone-anomaly (11531): a Monster beside it is held until the end of its next activation`, () => {
    const t = scene(S, { size: 2, sec: LODE, lvl: 1 });
    const m = t.s.units.find((u) => u.kind === 'monster' && u.at === 'in')!, id = m.id as never;
    // D-1128 (owner): by any means, being put there too.
    t.put(id, 'lodestone').run((g) => { g.fire('placed', { u: m.id, e: { kind: 'swap' } } as never); });
    expect(conds(t, id)).toContain('immobilized');
    t.set((s) => { s.groups[m.group - 1].awake = true; }).start(id);
    if (t.s.ask?.u === m.id) t.end();
    expect(conds(t, id)).not.toContain('immobilized');
  });
  it(`sec.undermarches.the-lodestone-anomaly (11533, 11534): a failed STR Check may be tried again; a success gives the Core, worth 4 x the unit when extracted, and ends the field`, () => {
    const t = go(LODE), [x, y] = xy(t, obj(t, 'lodestone')!.sq), dx = x < 18 ? 1 : -1, how = 'pry';
    check(t, 'A1', 'lodestone', how, 1);
    expect(obj(t, 'lodestone')).toBeDefined();
    t.end().round();
    t.put('A2', 'lodestone').start('A2').dice([20, 18]).act(t.way('lodestone', how));
    expect([obj(t, 'core')!.held, obj(t, 'core')!.cv, obj(t, 'lodestone') ?? null]).toEqual([t.id('A2'), 24, null]);
    t.end().put('A1', at(t, x + 3 * dx, y)).fire('roundStart');
    expect(Math.abs(xy(t, t.u('A1').sq)[0] - x)).toBe(3);
  });
});

describe('17-20: the Guardians, the Flood, the Prophecy, and the Rumbling', () => {
  const guards = (t: Scene) => t.s.units.filter((u) => u.at === 'in' && u.group && t.s.groups[u.group - 1].x?.sec === EMBER);
  it(`sec.undermarches.dormant-ember-guardians (11537): one Troglodyte at APL 1, two at APL 3, one Vault Ooze at APL 5, within 1" of the formation, and Resting`, () => {
    for (const [lvl, m, n] of [[1, 'mon.troglodyte', 1], [3, 'mon.troglodyte', 2], [5, 'mon.vault-ooze', 1]] as const) {
      const t = go(EMBER, { lvl });
      expect(guards(t).map((u) => u.key)).toEqual(Array(n).fill(m));
      expect(t.s.groups[guards(t)[0].group - 1].awake).toBe(false);
    }
  });
  it(`sec.undermarches.dormant-ember-guardians (11537): damage alone does not wake them; Interact [1 AP] wakes every one`, () => {
    const t = go(EMBER, { lvl: 3 }), [g] = guards(t);
    t.hurt(g.id as never, 'A1', 1);
    expect(t.s.groups[g.group - 1].awake).toBe(false);
    t.put('A1', 'formation').start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('formation', 'awaken'));
    expect([t.s.groups[g.group - 1].awake, t.u('A1').ap]).toEqual([true, ap - 1]);
    expect(guards(t).every((u) => u.rules.some((r) => r.r === 'fx.sec-undermarches.disturbed' && r.v!.t === t.id('A1')))).toBe(true);
  });
  it(`sec.undermarches.dormant-ember-guardians (11540): an Explosion within 6" wakes them, and who caused it is their Primary Target; one farther off does not`, () => {
    const t = go(EMBER), [g] = guards(t), [x, y] = xy(t, obj(t, 'formation')!.sq);
    boom(t.put('A1', free(t, (a, b) => Math.abs(a - x) >= 14 || Math.abs(b - y) >= 14)), 'A1', 'explosion');
    expect(t.s.groups[g.group - 1].awake).toBe(false);
    boom(t.put('A2', 'formation'), 'A2', 'explosion');
    expect([t.s.groups[g.group - 1].awake, guards(t)[0].rules.find((r) => r.r === 'fx.sec-undermarches.disturbed')!.v!.t]).toEqual([true, t.id('A2')]);
  });
  it(`sec.undermarches.dormant-ember-guardians (11539): defeating every Guardian pays 5 x the unit, and not before the last`, () => {
    const t = go(EMBER, { lvl: 3 }), [a, b] = guards(t);
    t.hurt(a.id as never, 'A1', 999);
    expect(paid(t, EMBER)).toBe(0);
    t.hurt(b.id as never, 'A1', 999);
    expect([paid(t, EMBER), a.mon!.noCv ? 0 : 1]).toEqual([5 * 14, 1]);
  });
  const flood = (t: Scene) => { const l = t.s.scen.flood as unknown as number[]; return { x: l[0] % W(t), y: (l[0] / W(t)) | 0 }; };
  it(`sec.undermarches.flooded-section-with-hidden-current (11545): a success moves through undisplaced, and two movements with a stop inside find the pouch`, () => {
    // RC532: "The crossing may take more than one Move."
    const t = go(FLOOD), { x, y } = flood(t);
    const row = y;
    set(t, 'A1', at(t, x - 1, row)).start('A1').dice([20, 18], [20, 17]).move(x + 1, row).free();
    expect(paid(t, FLOOD)).toBe(0);
    t.end().round().start('A1').move(x + 3, row).move(x + 4, row);
    expect(paid(t, FLOOD)).toBe(18);
  });
  it(`sec.undermarches.flooded-section-with-hidden-current (11546): a failure Pulls 1d4" toward the nearest hazard or edge, and finds no pouch`, () => {
    const t = go(FLOOD, { seed: 6 }), { x, y } = flood(t);
    const row = y;
    set(t, 'A1', at(t, x - 1, row)).start('A1').dice([20, 1], [4, 2]).move(x, row);
    expect(t.u('A1').sq).not.toBe(at(t, x, row));
    expect(paid(t, FLOOD)).toBe(0);
  });
  it(`sec.undermarches.geode-of-minor-prophecy (11551): a success gives the Boon and 1 x the unit and the Geode crumbles; a failure gives nothing`, () => {
    const t = check(go(PROPHECY), 'A1', 'prophecy', 'divine', 1);
    expect([paid(t, PROPHECY), has(t, 'A1', 'boon'), obj(t, 'prophecy') !== undefined]).toEqual([0, false, true]);
    const u = check(go(PROPHECY), 'A1', 'prophecy', 'divine', 18);
    expect([paid(u, PROPHECY), has(u, 'A1', 'boon'), obj(u, 'prophecy') ?? null]).toEqual([6, true, null]);
  });
  it(`sec.undermarches.rumbling-forewarning-of-collapse (11555, 11556): at the end of Round 2 the best SPI Check senses it, marks 2" x 2", is paid 2 x the unit, and the ceiling falls at Round 3`, () => {
    const t = go(RUMBLE, { rec: { A1: { items: [] } } });
    t.until(2);
    t.set((s) => { s.global = s.global.filter((x) => x.r === RUMBLE); });
    t.dice([20, 12], [20, 19]).round().free();
    const fall = t.s.scen.fall as unknown as number[];
    expect([fall.length, paid(t, RUMBLE), t.s.scen.sensed]).toEqual([4, 12, t.id('A2')]);
    for (const q of fall) for (const z of ['A', 'B']) if (t.s.map.zones[z]) expect(t.gap(q, z)).toBeGreaterThanOrEqual(3);
    set(t, 'A1', fall[0]);
    const hp = t.u('A1').hp;
    t.set((s) => { s.units[t.id('A1')].hp = 30; });
    const hp2 = t.u('A1').hp;
    t.dice([20, 1], [10, 7]).fire('monsterPhaseStart');
    void hp; void hp2;
    expect((t.evs('damage').at(-1) as unknown as { raw: number }).raw).toBe(7);
  });
  it(`sec.undermarches.rumbling-forewarning-of-collapse (11555): if nobody succeeds it falls on a random Hero, and nobody is paid`, () => {
    const t = go(RUMBLE);
    t.until(2);
    t.set((s) => { s.global = s.global.filter((x) => x.r === RUMBLE); });
    t.dice([20, 1], [20, 1], [2, 1]).round().free();
    expect([paid(t, RUMBLE), (t.s.scen.fall as unknown as number[]).length]).toEqual([0, 4]);
  });
});

describe('the clauses at their edges', () => {
  /** A free square on the chasm's side, within 6". */
  const nearChasm = (t: Scene): number => { const [x, y] = xy(t, Math.min(...obj(t, 'chasm')!.cells!)); return free(t, (a, b) => Math.abs(a - x) <= 4 && Math.abs(b - y) <= 2); };
  it(`sec.undermarches.echoing-chasm-of-nightmares (11478): the third echo of a party brings a Black Widow (APL 1) or a Vrymk (APL 3) to the chasm's edge, once; defeating it pays its CV and 5 x the unit`, () => {
    for (const [lvl, m] of [[1, 'mon.giant-black-widow'], [3, 'mon.vrymk']] as const) {
      const t = go(ECHO, { lvl });
      set(t, 'A1', nearChasm(t));
      boom(t, 'A1', 'sound'); boom(t, 'A1', 'explosion');
      expect(live(t, m)).toHaveLength(0);
      boom(t, 'A1', 'sound');
      const [w] = live(t, m);
      expect([live(t, m).length, t.s.groups[w.group - 1].awake, w.mon!.noCv ? 0 : 1, t.gap(w.sq, 'chasm') <= 2]).toEqual([1, true, 1, true]);
      boom(t, 'A1', 'sound'); boom(t, 'A1', 'sound'); boom(t, 'A1', 'sound');
      expect(live(t, m)).toHaveLength(1);
      t.hurt(w.id as never, 'A1', 999);
      expect(paid(t, ECHO)).toBe(5 * (2 + 4 * lvl));
    }
  });
  it(`sec.undermarches.echoing-chasm-of-nightmares (11479): stone that is moved without a loud sound is no echo`, () => {
    const t = go(ECHO);
    set(t, 'A1', nearChasm(t));
    boom(t, 'A1', 'stone');
    expect(t.s.scen.echoes).toBeUndefined();
  });
  const scavenger = (t: Scene) => { t.until(3); const [k, ...rest] = live(t, 'mon.kobold'); t.set((s) => { for (const u of rest) s.units[u.id].at = 'gone'; }); for (const h of ['A1', 'A2']) set(t, h, free(t, (a, b) => Math.abs(a - (k.sq % W(t))) + Math.abs(b - ((k.sq / W(t)) | 0)) >= 30)); return k; };
  const chest = (t: Scene, q: number): Scene => t.run((g) => { const s = g.s; s.objs.push({ id: s.objs.length, kind: 'chest', key: 'box', name: 'Treasure Chest', sq: q, held: -1, x: { n: 1 } }); });
  it(`sec.undermarches.kobold-scavenger-warren-exit (11484, D-796): a Kobold takes the nearest unlooted Treasure Chest, also one that a Hero stands beside, and drops it where it falls`, () => {
    const t = go(KOBOLD), k = scavenger(t), [kx, ky] = xy(t, k.sq);
    t.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.gone = true; });
    const q = free(t, (a, b) => Math.abs(a - kx) + Math.abs(b - ky) === 3);
    chest(t, q);
    t.start(k.id as never);
    expect(obj(t, 'box')!.held).toBe(k.id);
    const where = t.u(k.id as never).sq;
    t.hurt(k.id as never, 'A1', 999);
    expect([obj(t, 'box')!.held, obj(t, 'box')!.sq, t.gap(where, q) <= 1.5]).toEqual([-1, where, true]);
    const u = go(KOBOLD), j = scavenger(u), [jx, jy] = xy(u, j.sq);
    u.set((s) => { for (const o of s.objs) if (o.kind === 'chest') o.gone = true; });
    const p = free(u, (a, b) => Math.abs(a - jx) + Math.abs(b - jy) === 6);
    chest(u, p);
    set(u, 'A1', free(u, (a, b) => Math.abs(a - (p % W(u))) + Math.abs(b - ((p / W(u)) | 0)) === 1));
    u.start(j.id as never);
    expect(obj(u, 'box')!.held).toBe(j.id);
  });
  it(`sec.undermarches.kobold-scavenger-warren-exit (11484): Kobolds attack only while Engaged`, () => {
    const t = go(KOBOLD), k = scavenger(t);
    set(t, 'A1', free(t, (a, b) => Math.abs(a - (k.sq % W(t))) + Math.abs(b - ((k.sq / W(t)) | 0)) === 5));
    t.start(k.id as never);
    expect(t.last.filter((e) => e.t === 'damage' || e.t === 'attack')).toHaveLength(0);
  });
  it(`sec.undermarches.spider-ambush-ledge-and-eggs (11456): a sac that is put down again can be attacked again`, () => {
    const t = go(EGGS), o = obj(t, 'sac1')!;
    const p = t.s.patches.find((x) => x.name === 'High ledge')!;
    set(t, 'A1', p.cells.find((c) => c !== o.sq && !t.no2(c))!).start('A1').act(t.way('sac1', 'collect'));
    t.hurt('A1', 'A2', 999);
    const d = obj(t, 'sac1')!;
    expect([d.held, t.u(d.body![0] as never).hp]).toEqual([-1, 1]);
  });
  /** A Hero who casts Arcane Dart as a necrotic Power. */
  const necro = (t: Scene): Scene => {
    const r = 'fx.um.necro';
    if (!C.rules.has(r)) C.addRule(r, r, { name: r, mods: [{ q: 'dmgType', v: 'necrotic', type: 'all' }] });
    return t.set((s) => { const u = s.units[t.id('A1')]; u.rules.push({ r, id: s.nextId++, own: -1 }); u.powers.push('pow.arcane.arcane-dart'); });
  };
  const know = (t: Scene): Scene => { check(t, 'A1', 'alcove', 'examine', 18, [20, 17]); t.end().round(); return t; };
  it(`sec.undermarches.deep-elf-ritual-remnants (11515): the next necrotic Power may deal an additional 1d4, once`, () => {
    const t = necro(go(ELF, { lvl: 1, rec: { A1: { items: [] } } }));
    know(t);
    const m = t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.troglodyte' }], at: 'sq:heroes()', within: 6 }]);
    const foe = live(m, 'mon.troglodyte')[0].id as never;
    set(t, 'A1', free(t, (a, b) => Math.abs(a - (t.u(foe).sq % W(t))) + Math.abs(b - ((t.u(foe).sq / W(t)) | 0)) === 2));
    t.say('additional').free().start('A1').dice([20, 15], [4, 3], [4, 4]).act('power:pow.arcane.arcane-dart', foe);
    expect((t.evs('damage').at(-1) as unknown as { raw: number }).raw).toBe(7);
    t.free().end().round().start('A1').act('power:pow.arcane.arcane-dart', foe);
    expect(t.last.filter((e) => e.t === 'roll' && JSON.stringify(e).includes('Shadow'))).toHaveLength(0);
    expect(t.s.units[t.id('A2')].rules.some((x) => x.r === 'fx.sec-undermarches.shadow')).toBe(false);
  });
  it(`sec.undermarches.deep-elf-ritual-remnants (11515): or the caster chooses that it lasts until the end of the next round`, () => {
    const t = necro(go(ELF, { lvl: 1, rec: { A1: { items: [] } } }));
    know(t);
    t.set((s) => { s.units[t.id('A1')].powers.push('pow.arcane.stage-smoke'); });
    t.say('lasts').start('A1').dice([20, 15]).act('power:pow.arcane.stage-smoke', xy(t, t.u('A1').sq));
    const z = t.s.zones.find((x) => x.own === t.id('A1'))!;
    expect([z.until, t.s.units[t.id('A2')].rules.some((x) => x.r === 'fx.sec-undermarches.shadow')]).toEqual([{ t: 'roundEnd', r: t.s.round + 1 }, false]);
  });
  it(`sec.undermarches.geode-of-minor-prophecy (11551): the Boon is Advantage on one Interact Check with a Primary Objective element, and on nothing else`, () => {
    const t = check(go(PROPHECY), 'A1', 'prophecy', 'divine', 18, [20, 17]);
    t.end().round();
    t.run((g) => { g.s.objs.push({ id: g.s.objs.length, kind: 'marker', key: 'seal', name: 'Seal', sq: g.s.units[t.id('A1')].sq + 1, held: -1, x: { primary: 1 } }); });
    if (!C.rules.has('fx.um.seal')) C.addRule('fx.um.seal', 'fx.um.seal', { name: 'seal', acts: [{ id: 'try', name: 'try', cost: { ap: 1 }, interact: true, do: [{ op: 'check', who: 'self', ab: 'INT' }] }] });
    t.set((s) => { s.objs.find((o) => o.key === 'seal')!.acts = ['fx.um.seal#act.try']; });
    expect(has(t, 'A1', 'boon')).toBe(true);
    t.start('A1').say('Prophetic').free().act(t.way('seal', 'try'));
    const c = t.last.find((e) => e.t === 'check') as unknown as { adv: string[] };
    expect(c.adv).toContain('Prophetic Boon');
    expect(has(t, 'A1', 'boon')).toBe(false);
  });
  it(`sec.undermarches.cavern-fungus-grove-hazard-and-boon (11468): the attuned add 1d4 to one Check, declared before the roll, and only one`, () => {
    const t = go(FUNGUS);
    t.dice([20, 18], [20, 17]);
    intoArea(t, 'A1', 'grove').end().free();
    t.say('attuned').ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(JSON.stringify(t.last.find((e) => e.t === 'check'))).toContain('Attuned to the Grove');
    t.ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(JSON.stringify(t.last.find((e) => e.t === 'check'))).not.toContain('Attuned to the Grove');
  });
  it(`sec.undermarches.dormant-ember-guardians (11540): an effect that moves stone within 6" wakes them`, () => {
    const t = go(EMBER), g = t.s.units.find((u) => u.key === 'mon.troglodyte' && u.at === 'in')!;
    boom(t.put('A1', 'formation'), 'A1', 'stone');
    expect(t.s.groups[g.group - 1].awake).toBe(true);
  });
  it(`sec.undermarches.unstable-rock-bridge-hazard (11447): a Monster Group that crosses the bridge rolls 1d6, once for the Group`, () => {
    const t = go(BRIDGE), l = obj(t, 'bridge')!.cells!, [x, y] = xy(t, l[0]);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold', n: 2 }], at: 'obj:bridge', within: 6 }]);
    const [a, b] = live(t, 'mon.kobold');
    const over = (u: number): void => {
      const sqs = [at(t, x - 1, y), at(t, x, y), at(t, x + 1, y), at(t, x + 2, y), at(t, x + 3, y)];
      for (let i = 1; i < sqs.length; i++) t.run((g) => { g.s.units[u].sq = sqs[i]; g.fire('moveStep', { u, e: { trail: [sqs[i - 1], sqs[i]], kind: 'walk' } }); });
    };
    t.dice([6, 5]);
    over(a.id);
    over(b.id);
    expect(t.left).toBe(0);
  });
  it(`sec.undermarches.chasm-echoes-of-warning (11525): in competitive play it shows no face of a hidden marker either: the Coins and the Advantage are for the calling party`, () => {
    // RC532: "That party gains Advantage on its next Initiative roll." It no longer looks at a marker.
    const t = scene(S, { mode: 'pvpve', size: 2, sec: WARNING, lvl: 1 }).clear(true);
    t.run((g) => { g.s.objs.push({ id: g.s.objs.length, kind: 'marker', key: 'hid', name: 'Face-down marker', sq: 0, held: -1, secret: 'real', known: [] }); });
    t.say(`o${obj(t, 'hid')!.id}`).put('A1', 'echo').start('A1').act(t.way('echo', 'shout'));
    expect([obj(t, 'hid')!.known, paid(t, WARNING, 0), paid(t, WARNING, 1)]).toEqual([[], 6, 0]);
    const u = scene(S, { mode: 'pvpve', size: 2, sec: WARNING, lvl: 1 }).clear(true);
    u.put('B1', 'echo').start('B1').act(u.way('echo', 'shout'));
    expect([paid(u, WARNING, 1), u.s.ask?.point]).toEqual([6, 'act']);
    expect(['A1', 'B1'].map((x) => mods(u.s, 'custom', u.id(x), { e: { k: 'initAdv' } }).length)).toEqual([0, 1]);
  });
  it(`sec.undermarches.predators-glowing-lure (11510): Interact with the Lure also brings the Lurker`, () => {
    const t = go(GLOW);
    onIt(t, 'A1', 'glow').start('A1').act(t.way('glow', 'touch'));
    expect([live(t, 'mon.giant-black-widow').length, obj(t, 'glow') ?? null]).toEqual([1, null]);
  });
});
/** Beside an object, without a step that anything could answer. */
const onIt = (t: Scene, who: string, key: string): Scene => { const o = obj(t, key)!; return set(t, who, free(t, (a, b) => Math.abs(a - (o.sq % W(t))) + Math.abs(b - ((o.sq / W(t)) | 0)) === 1)); };

describe('random games with each objective', () => {
  for (const id of ALL) everySize(S, { seeds: 1, variants: [`sec:${id}`], name: id });
});
