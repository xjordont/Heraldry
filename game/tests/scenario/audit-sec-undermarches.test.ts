// The independent audit of the Secondary Objectives of the Undermarches (11442-11556). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import { G2 } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { placeAt } from '../../src/engine/place.ts';
import { DEF } from '../../src/scenarios/index.ts';
import { J } from '../../src/scenarios/judge.ts';
import { primaryOf } from '../../src/monsters/target.ts';
import { sees } from '../../src/monsters/sight.ts';

const S = 'scn.undermarches-3', ID = (k: string): string => `sec.undermarches.${k}`;
const BRIDGE = ID('unstable-rock-bridge-hazard'), GEODE = ID('luminous-crystal-geode-harvest'), EGGS = ID('spider-ambush-ledge-and-eggs'), SPRING = ID('subterranean-spring-of-vigour');
const FUNGUS = ID('cavern-fungus-grove-hazard-and-boon'), MINER = ID('lost-miners-final-stand'), ECHO = ID('echoing-chasm-of-nightmares'), KOBOLD = ID('kobold-scavenger-warren-exit');
const LOG = ID('ancient-cave-hazard-swinging-log'), COINS = ID('predators-treasure-lure'), SULPHUR = ID('sulphur-pool-and-geyser'), GLOW = ID('predators-glowing-lure');
const ELF = ID('deep-elf-ritual-remnants'), GUANO = ID('unstable-guano-platform'), WARNING = ID('chasm-echoes-of-warning'), LODE = ID('the-lodestone-anomaly');
const EMBER = ID('dormant-ember-guardians'), FLOOD = ID('flooded-section-with-hidden-current'), PROPHECY = ID('geode-of-minor-prophecy'), RUMBLE = ID('rumbling-forewarning-of-collapse');
beforeAll(async () => { await load('sec-undermarches'); });

const calm = (t: Scene): Scene => t.set((s) => { s.global = s.global.filter((x) => !x.r.startsWith('fx.scn')); });
const go = (sec: string, o: SceneOpts = {}): Scene => calm(scene(S, { size: 2, sec, lvl: 1, rec: { A1: { items: [] }, A2: { items: [] } }, ...o })).clear(sec !== EMBER);
const duel = (sec: string, o: SceneOpts = {}): Scene => go(sec, { mode: 'pvpve', rec: {}, ...o }).clear(sec !== EMBER);
const W = (t: Scene): number => t.s.map.w;
const xy = (t: Scene, q: number): [number, number] => [q % W(t), (q / W(t)) | 0];
const at = (t: Scene, x: number, y: number): number => y * W(t) + x;
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const cellsOf = (o: { cells?: number[]; sq: number }): number[] => o.cells ?? [o.sq];
const live = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === `fx.sec-undermarches.${r}`);
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const set = (t: Scene, who: string, q: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = G2(s).elev[q]; });
const open = (t: Scene, q: number): boolean => G2(t.s).type[q] === 0 && !t.s.units.some((u) => u.at === 'in' && u.kind !== 'thing' && u.sq === q) && !t.s.objs.some((o) => !o.gone && o.held < 0 && cellsOf(o).includes(q));
/** A free square for which `ok` is true. */
function free(t: Scene, ok: (x: number, y: number) => boolean): number { for (let q = 0; q < W(t) * t.s.map.h; q++) if (open(t, q) && G2(t.s).elev[q] === 0 && ok(...xy(t, q))) return q; throw new Error('no such square'); }
/** A straight way of n open squares that leads to q. */
function lane(t: Scene, q: number, n: number): [number, number] {
  const [x, y] = xy(t, q);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) if (Array.from({ length: n }, (_, i) => i + 1).every((i) => { const a = x - dx * i, b = y - dy * i; return a >= 0 && b >= 0 && a < W(t) && b < t.s.map.h && open(t, at(t, a, b)); })) return [dx, dy];
  throw new Error('no lane');
}
const push = (t: Scene, who: string, by: string, dx: number, dy: number, d: number): Scene => { const u = t.u(who); return t.ops(by, [{ op: 'push', to: '$x', d, from: '$from' }] as never, { x: u.id, from: placeAt(u.sq - dx - dy * W(t)) }); };
const goals = (t: Scene, id: string, side: 0 | 1 = 0) => SCN.secondaries.get(id)!.goals!(new J(t.s, DEF.of(t.s)!, true), side);

describe('1-4', () => {
  it('sec.undermarches.unstable-rock-bridge-hazard (11445): a real weapon attack can be aimed at the bridge, and its AV 1 counts', () => {
    const t = go(BRIDGE, { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } } }), b = t.u(obj(t, 'bridge')!.body![0] as never), [x, y] = xy(t, b.sq);
    set(t, 'A1', at(t, x - 1, y)).start('A1');
    expect(t.no('attack:0', b.id)).toBeNull();
  });
  it('sec.undermarches.unstable-rock-bridge-hazard (11446, 11447): on a 1-3 one section of three goes, and whoever takes the last one is paid 2 x the unit once', () => {
    const t = go(BRIDGE);
    for (const left of [2, 1, 0]) {
      const o = obj(t, 'bridge')!, b = o.body![0];
      t.set((s) => { for (const i of o.body!) s.units[i].hp = 15; });
      if (left) t.dice([6, 3], [left + 1, 1]); else t.dice([6, 3]);
      t.hurt(b as never, 'A2', 5);
      expect(t.left).toBe(0);
      t.free();
      expect(obj(t, 'bridge')?.cells?.length ?? 0).toBe(left);
      expect(paid(t, BRIDGE)).toBe(left ? 0 : 12);
    }
  });
  it('sec.undermarches.luminous-crystal-geode-harvest (11452): each party that holds a part sells for 1c each, and no set', () => {
    const t = duel(GEODE);
    t.put('A1', 'geode').start('A1').dice([20, 19], [2, 2], [4, 4]).act(t.way('geode', 'crack')).end();
    t.put('B1', 'geode').start('B1').dice([20, 19], [4, 4]).act(t.way('geode', 'crack')).end();
    expect([paid(t, GEODE, 0), paid(t, GEODE, 1)]).toEqual([6, 12]);
    t.free().fire('battleEnd');
    expect([paid(t, GEODE, 0), paid(t, GEODE, 1)]).toEqual([6 + 2, 12 + 1]);
  });
  it('sec.undermarches.luminous-crystal-geode-harvest (11451): a Resting Group of Level 1 wakes on a 1 at APL 1, and then nothing is placed', () => {
    const t = go(GEODE).ops('', [{ op: 'arrive', key: 'nap', awake: false, units: [{ m: 'mon.kobold' }], at: 'obj:geode', within: 6 }] as never);
    const g = t.s.groups[live(t, 'mon.kobold')[0].group - 1];
    t.set((s) => { s.groups[g.n - 1].awake = false; });
    t.put('A1', 'geode').start('A1');
    t.set((s) => { s.groups[g.n - 1].awake = false; });
    t.dice([20, 19], [2, 1], [4, 1]).act(t.way('geode', 'crack'));
    expect([t.s.groups[g.n - 1].awake, live(t, 'mon.giant-centipede').length]).toEqual([true, 0]);
  });
  it('sec.undermarches.spider-ambush-ledge-and-eggs (11455): the sac can be attacked from beside it on the ledge', () => {
    const t = go(EGGS, { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } } }), o = obj(t, 'sac1')!, l = t.s.patches.find((p) => p.name === 'High ledge')!.cells;
    set(t, 'A1', l.find((q) => open(t, q))!).start('A1');
    expect(t.no('attack:0', o.body![0])).toBeNull();
  });
  it('sec.undermarches.spider-ambush-ledge-and-eggs (11458): a Hero who is pushed to within 2" of the sac sets it off, and a teleport there does not', () => {
    // "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it." (RC532 1505) "Teleportation does not count."
    const t = go(EGGS), q = obj(t, 'sac1')!.sq, [x, y] = xy(t, q), [dx, dy] = lane(t, q, 5);
    set(t, 'A1', at(t, x - 4 * dx, y - 4 * dy));
    push(t, 'A1', 'A2', dx, dy, 2);
    expect([t.gap(t.u('A1').sq, q), live(t, 'mon.giant-black-widow').length]).toEqual([2, 1]);
    const v = go(EGGS), r = obj(v, 'sac1')!.sq, [a, b] = xy(v, r), [ex, ey] = lane(v, r, 5);
    set(v, 'A1', at(v, a - 4 * ex, b - 4 * ey));
    v.run((g) => g.push('place', { u: v.id('A1'), sq: at(v, a - 2 * ex, b - 2 * ey), k: 'teleport', by: v.id('A1') }));
    expect([v.gap(v.u('A1').sq, r), live(v, 'mon.giant-black-widow').length]).toEqual([2, 0]);
  });
  it('sec.undermarches.spider-ambush-ledge-and-eggs (11456, 11457): the rival still wants a sac that has been set off, and wants its bearer off the board', () => {
    const t = go(EGGS), o = obj(t, 'sac1')!;
    t.set((s) => { s.objs[o.id].x!.sprung = 1; });
    expect(goals(t, EGGS)).toContainEqual({ k: 'carry', obj: o.id, worth: 12 });
    set(t, 'A1', t.s.patches.find((p) => p.name === 'High ledge')!.cells.find((q) => open(t, q))!).start('A1').act(t.way('sac1', 'collect'));
    expect(goals(t, EGGS)).toContainEqual({ k: 'exit', who: t.id('A1'), worth: 12 });
  });
  it('sec.undermarches.subterranean-spring-of-vigour (11462): one drink for each Hero holds in later rounds too', () => {
    const t = go(SPRING);
    t.put('A1', 'spring').start('A1').dice([6, 1]).act(t.way('spring', 'drink')).free().end().round().start('A1');
    expect(t.no(t.way('spring', 'drink'))).toBeTruthy();
  });
});

describe('5-8', () => {
  const edge = (t: Scene): [number, number, number, number] => { const l = t.s.scen.grove as unknown as number[], [x, y] = xy(t, l[0]); for (let j = 0; j < 4; j++) { if (open(t, at(t, x - 1, y + j))) return [x - 1, y + j, x, y + j]; if (open(t, at(t, x + 4, y + j))) return [x + 4, y + j, x + 3, y + j]; } throw new Error('no edge'); };
  it('sec.undermarches.cavern-fungus-grove-hazard-and-boon (11467): a Hero who fails on entering and ends the activation there makes a second Check; a Monster makes none', () => {
    const t = go(FUNGUS), [a, b, x, y] = edge(t);
    set(t, 'A1', at(t, a, b)).start('A1').dice([20, 2], [20, 2], [4, 3], [20, 3], [20, 3], [4, 4]).move(x, y).end();
    expect([t.left, conds(t, 'A1').includes('slowed'), conds(t, 'A1').includes('weakened')]).toEqual([0, true, true]);
  });
  it('sec.undermarches.cavern-fungus-grove-hazard-and-boon (11468): the token spent, the Hero is still attuned, and one from each party is not two', () => {
    const t = duel(FUNGUS), [a, b, x, y] = edge(t);
    set(t, 'A1', at(t, a, b)).start('A1').dice([20, 19], [20, 19]).move(x, y).end().free();
    t.say('attuned').ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(has(t, 'A1', 'attuned')).toBe(false);
    t.put('A1', free(t, (i, j) => Math.abs(i - x) + Math.abs(j - y) > 12));
    t.set((s) => { s.units[t.id('B1')].ab = [0, 0, 0, 30]; });
    set(t, 'B1', at(t, a, b)).start('B1').move(x, y).end();
    expect(has(t, 'B1', 'attuned')).toBe(true);
    expect([paid(t, FUNGUS, 0), paid(t, FUNGUS, 1)]).toEqual([0, 0]);
    t.put('B1', free(t, (i, j) => Math.abs(i - x) + Math.abs(j - y) > 12));
    set(t, 'A1', at(t, a, b)).start('A1').dice().move(x, y).end();
    expect(t.left).toBe(0);
  });
  it('sec.undermarches.lost-miners-final-stand (11474): the Unstable Wall can be attacked from the square before it', () => {
    const t = go(MINER, { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } } });
    t.put('A1', 'remains').start('A1').act(t.way('remains', 'examine'));
    const read = 'ability:fx.sec-undermarches.journal#act.read', q = Array.from({ length: W(t) * t.s.map.h }, (_, i) => i).find((c) => open(t, c) && !t.no(read, xy(t, c)))!;
    t.act(read, xy(t, q)).end().round();
    const wall = obj(t, 'unstable-wall')!;
    set(t, 'A1', q).start('A1');
    expect(wall.body!.some((b) => t.no('attack:0', b) === null)).toBe(true);
  });
  it('sec.undermarches.echoing-chasm-of-nightmares (11478): echoes are counted for each party: two and two bring nothing', () => {
    const t = duel(ECHO), r = 'fx.aum.sound', near = t.s.map.w, c = cellsOf(obj(t, 'chasm')!);
    if (!C.rules.has(r)) C.addRule(r, r, { name: r, acts: [{ id: 'go', name: r, cost: {}, tags: ['sound'], target: [{ t: 'area', shape: { aura: 1 }, hits: 'any' }], do: [] }] });
    expect(near).toBeGreaterThan(0);
    for (const w of ['A1', 'B1', 'A1', 'B1']) {
      t.put(w, c[0]).set((s) => { if (!s.units[t.id(w)].rules.some((x) => x.r === r)) s.units[t.id(w)].rules.push({ r, id: s.nextId++, own: -1 }); });
      t.start(w).dice([20, 19]).act(`ability:${r}#act.go`).free().end().round();
    }
    expect([t.s.scen.echoes, live(t, 'mon.giant-black-widow').length]).toEqual([[2, 2], 0]);
  });
  it('sec.undermarches.kobold-scavenger-warren-exit (11483): with no Kobold defeated nobody is paid, and they are worth 0 CV (11037)', () => {
    const t = go(KOBOLD).until(3);
    expect(live(t, 'mon.kobold').every((u) => u.mon!.noCv)).toBe(true);
    t.fire('battleEnd');
    expect(paid(t, KOBOLD)).toBe(0);
  });
});

describe('8, in play', () => {
  it('sec.undermarches.kobold-scavenger-warren-exit (11484): an Engaged Kobold attacks, and one with nothing to fetch stays where it is', () => {
    const t = go(KOBOLD).until(3), [k, ...rest] = live(t, 'mon.kobold');
    t.set((s) => { for (const u of rest) s.units[u.id].at = 'gone'; for (const o of s.objs) if (o.kind === 'chest') o.gone = true; });
    const [x, y] = xy(t, k.sq), was = k.sq;
    set(t, 'A2', free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) > 25));
    set(t, 'A1', free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) > 25)).start(k.id as never);
    expect([t.u(k.id as never).sq, t.last.some((e) => e.t === 'attack')]).toEqual([was, false]);
    t.round();
    set(t, 'A1', free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) === 1)).start(k.id as never);
    expect(t.last.some((e) => e.t === 'attack')).toBe(true);
  });
});

describe('9-12', () => {
  const wire = (t: Scene): { l: number[]; px: number; py: number } => { const l = cellsOf(obj(t, 'wire')!), [x, y] = xy(t, l[0]), solid = (i: number): boolean => i < 0 || i >= W(t) || G2(t.s).type[at(t, i, y)] >= 2, a = l.length > 1 ? l[1] - l[0] === 1 : solid(x - 1) && solid(x + 1); return { l, px: a ? 0 : 1, py: a ? 1 : 0 }; };
  it('sec.undermarches.ancient-cave-hazard-swinging-log (11492): whoever crosses it at a slant is struck all the same along the line behind the wire, and so is one who stands 2" behind it', () => {
    let seen = 0;
    for (let seed = 1; seed < 30 && seen < 2; seed++) {
      const t = go(LOG, { seed }), { l, px, py } = wire(t), [x, y] = xy(t, l[0]);
      const from = [[x - px + py, y - py + px], [x - px - py, y - py - px]].find(([i, j]) => i >= 0 && j >= 0 && i < W(t) && j < t.s.map.h && open(t, at(t, i, j)));
      const back = at(t, x + 2 * px, y + 2 * py);
      if (!from || !open(t, back) || !open(t, at(t, x - px, y - py))) continue;
      seen++;
      set(t, 'A2', back); set(t, 'A1', at(t, from[0], from[1]));
      t.run((g) => { const u = g.s.units[t.id('A1')], was = u.sq; u.sq = l[0]; g.fire('moveStep', { u: u.id, e: { trail: [was, l[0]], kind: 'walk' } }); });
      expect([t.evs('check').length, t.evs('check').map((e) => (e as unknown as { u: number }).u).sort()]).toEqual([2, [t.id('A1'), t.id('A2')].sort()]);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('sec.undermarches.ancient-cave-hazard-swinging-log (11492): a combatant who is pushed over the wire crosses it', () => {
    const t = go(LOG), { l, px, py } = wire(t), [x, y] = xy(t, l[0]);
    set(t, 'A1', at(t, x - px, y - py));
    push(t, 'A1', 'A2', px, py, 1);
    expect([obj(t, 'wire') ?? null, t.evs('check').length]).toEqual([null, 1]);
  });
  it('sec.undermarches.predators-treasure-lure (11497): a Hero who passes the STR Check is not seized by the Cryptstrangler', () => {
    const t = go(COINS, { lvl: 5 }), q = t.s.patches.find((p) => p.name === 'Ledge')!.cells.find((c) => open(t, c))!;
    set(t, 'A1', q).start('A1').dice([20, 19]).act(t.way('coins', 'take'));
    expect([live(t, 'mon.cryptstrangler').length, conds(t, 'A1').includes('immobilized')]).toEqual([1, false]);
  });
  it('sec.undermarches.sulphur-pool-and-geyser (11500, 11505): a Monster too suffers 1 acid damage, and a capped vent is wanted no more', () => {
    const t = go(SULPHUR).ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.troglodyte' }], at: 'obj:vent', within: 6 }] as never), m = live(t, 'mon.troglodyte')[0], hp = m.hp, l = t.s.scen.pool as unknown as number[];
    set(t, m.id as never, l.find((q) => q !== obj(t, 'vent')!.sq)!);
    t.fire('roundStart').run((g) => g.fire('actEnd', { u: m.id }));
    expect(hp - t.u(m.id as never).hp).toBe(1);
    expect(goals(t, SULPHUR)).toHaveLength(1);
    t.set((s) => { s.scen.vented = 1; });
    expect(goals(t, SULPHUR)).toHaveLength(0);
  });
  it('sec.undermarches.predators-glowing-lure (11508): the Lure stands in a pool of water, whatever the cavern', () => {
    for (const s of [S, 'scn.undermarches-1', 'scn.undermarches-5']) for (const seed of [1, 2, 3]) { const t = scene(s, { size: 2, seed, sec: GLOW, lvl: 1 }); expect(G2(t.s).tags[obj(t, 'glow')!.sq] & (TAG.shallow | TAG.deep)).not.toBe(0); }
  });
  it('sec.undermarches.predators-glowing-lure (11510): a Hero whose own Shift goes to within 1" brings the Lurker, and a Push does not (R-207)', () => {
    const t = go(GLOW), q = obj(t, 'glow')!.sq, [x, y] = xy(t, q), [dx, dy] = lane(t, q, 4);
    set(t, 'A1', at(t, x - 4 * dx, y - 4 * dy));
    push(t, 'A1', 'A2', dx, dy, 3);
    expect([!!obj(t, 'glow'), live(t, 'mon.giant-black-widow').length]).toEqual([true, 0]);
    t.stepIn('A1', at(t, x - dx, y - dy));
    expect([obj(t, 'glow') ?? null, live(t, 'mon.giant-black-widow').length]).toEqual([null, 1]);
  });
});

describe('13-16', () => {
  const necro = (t: Scene, ...p: string[]): Scene => {
    if (!C.rules.has('fx.aum.necro')) C.addRule('fx.aum.necro', 'fx.aum.necro', { name: 'necro', mods: [{ q: 'dmgType', v: 'necrotic', type: 'all' }] });
    return t.set((s) => { const u = s.units[t.id('A1')]; u.rules.push({ r: 'fx.aum.necro', id: s.nextId++, own: -1 }); u.powers.push(...p); }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-undermarches.shadow' }]);
  };
  it('sec.undermarches.deep-elf-ritual-remnants (11515): a longer Power that fails to be cast leaves nothing for the one after it', () => {
    const t = necro(go(ELF), 'pow.arcane.stage-smoke');
    t.say('lasts').start('A1').dice([20, 5]).act('power:pow.arcane.stage-smoke', xy(t, t.u('A1').sq)).free();
    expect([has(t, 'A1', 'shadow'), has(t, 'A1', 'shadow-long')]).toEqual([false, false]);
  });
  it('sec.undermarches.deep-elf-ritual-remnants (11515): it lengthens that Power alone, not a condition that something else of theirs has laid', () => {
    const t = necro(go(ELF), 'pow.arcane.stage-smoke');
    t.ops('A1', [{ op: 'cond', to: '$x', c: 'slowed' }] as never, { x: t.id('A2') });
    const was = JSON.stringify(t.u('A2').cond.find((c) => c.c === 'slowed')!.until);
    t.say('lasts').start('A1').dice([20, 15]).act('power:pow.arcane.stage-smoke', xy(t, t.u('A1').sq)).free();
    expect(t.s.zones.find((z) => z.own === t.id('A1'))!.until).toEqual({ t: 'roundEnd', r: t.s.round + 1 });
    expect(JSON.stringify(t.u('A2').cond.find((c) => c.c === 'slowed')?.until)).toBe(was);
  });
  it('sec.undermarches.unstable-guano-platform (11521): a combatant pushed onto it is the second', () => {
    const t = go(GUANO), l = t.s.scen.platform as unknown as number[], [x, y] = xy(t, l[0]), west = open(t, at(t, x - 1, y)) && open(t, at(t, x - 2, y)), from = west ? x - 1 : x + 3;
    set(t, 'A1', at(t, x + 1, y + 1)); set(t, 'A2', at(t, from, y));
    push(t, 'A2', 'A1', west ? 1 : -1, 0, 1);
    expect([conds(t, 'A1').includes('prone'), conds(t, 'A2').includes('prone'), obj(t, 'strongbox')?.x?.n]).toEqual([true, true, 1]);
  });
  it('sec.undermarches.chasm-echoes-of-warning (11527): resolved once for both parties, and wanted no more', () => {
    const t = duel(WARNING);
    expect(goals(t, WARNING)).toHaveLength(1);
    t.put('A1', 'echo').start('A1').act(t.way('echo', 'shout')).end();
    expect(goals(t, WARNING)).toHaveLength(0);
    t.put('B1', 'echo').start('B1');
    expect(t.no(t.way('echo', 'shout'))).toBeTruthy();
  });
  it('sec.undermarches.the-lodestone-anomaly (11530): the Aura does not pass Blocking Terrain (2.7.3, 706)', () => {
    const t = go(LODE), [x, y] = xy(t, obj(t, 'lodestone')!.sq), dx = x < 18 ? 1 : -1;
    t.set((s) => { s.patches.push({ id: s.nextId++, name: 'wall', type: 3, elev: 6, cells: [-2, -1, 0, 1, 2].map((i) => at(t, x + 2 * dx, y + i)) } as never); });
    const q = at(t, x + 4 * dx, y);
    t.set((s) => { s.terrKey = `${s.terrKey}w`; });
    set(t, 'A1', q).fire('roundStart');
    expect(t.evs('forced').length + t.evs('push').length + (t.u('A1').sq === q ? 0 : 1)).toBe(0);
  });
  it('sec.undermarches.the-lodestone-anomaly (11533): the end of the field frees only from the field, not from a web', () => {
    const t = go(LODE), [x, y] = xy(t, obj(t, 'lodestone')!.sq), dx = x < 18 ? 1 : -1;
    // D-1128 (owner): it holds whoever becomes adjacent, and not those who are at the start of a round.
    set(t, 'A1', at(t, x + 2 * dx, y)).fire('roundStart');
    t.start('A1').act('ability:fx.sec-undermarches.lodged#act.wrench').end();
    t.set((s) => { const u = s.units[t.id('A1')]; u.sq = at(t, x + 6 * dx, y); u.lock = []; });
    t.ops('A2', [{ op: 'cond', to: '$x', c: 'immobilized', until: 'adventure' }] as never, { x: t.id('A1') });
    t.put('A2', 'lodestone').start('A2').dice([20, 19]).act(t.way('lodestone', 'pry'));
    expect([obj(t, 'core')?.held, conds(t, 'A1').includes('immobilized')]).toEqual([t.id('A2'), true]);
    expect(goals(t, LODE)).toEqual([{ k: 'exit', who: t.id('A2'), worth: 24 }]);
  });
});

describe('17-20', () => {
  const guards = (t: Scene) => t.s.units.filter((u) => u.at === 'in' && u.group && t.s.groups[u.group - 1].x?.sec === EMBER);
  it('sec.undermarches.dormant-ember-guardians (11540): stone that comes down within 6" wakes them, and far away it does not', () => {
    const t = go(EMBER), [g] = guards(t), [x, y] = xy(t, obj(t, 'formation')!.sq);
    const fall = (q: number): Scene => t.set((s) => { s.patches.push({ id: s.nextId++, name: 'Collapsed ceiling', cells: [q], addTags: 0 } as never); }).fire('roundEnd');
    t.fire('battleStart').fire('roundEnd');
    expect(t.s.groups[g.group - 1].awake).toBe(false);
    fall(free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) >= 16));
    expect(t.s.groups[g.group - 1].awake).toBe(false);
    fall(free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) === 4));
    expect(t.s.groups[g.group - 1].awake).toBe(true);
    expect(goals(t, EMBER)).toEqual([{ k: 'kill', u: g.id, worth: 30 }]);
  });
  const flood = (t: Scene): [number, number] => xy(t, (t.s.scen.flood as unknown as number[])[0]);
  const walk = (t: Scene, who: string, ...p: [number, number][]): Scene => { set(t, who, at(t, ...p[0])).start(who); for (const q of p.slice(1)) t.move(...q); return t.end(); };
  it('sec.undermarches.flooded-section-with-hidden-current (11543, 11545): it is a tunnel, with walls on both sides, and who turns back has not navigated it', () => {
    const t = go(FLOOD), [x, y] = flood(t);
    for (const i of [0, 1, 2, 3]) expect([G2(t.s).type[at(t, x + i, y - 1)], G2(t.s).type[at(t, x + i, y)], G2(t.s).type[at(t, x + i, y + 2)]]).toEqual([3, 0, 3]);
    t.dice([20, 19], [20, 19]);
    walk(t, 'A1', [x - 1, y], [x, y], [x - 1, y]);
    expect(paid(t, FLOOD)).toBe(0);
  });
  it('sec.undermarches.flooded-section-with-hidden-current (11545): whoever stops inside it and walks out at the other end later has done it', () => {
    // RC532: "The first party whose Hero gets from one end of the flooded section to the other without failing a Check finds a pouch ... The crossing may take more than one Move."
    const t = duel(FLOOD), [x, y] = flood(t);
    set(t, 'B1', at(t, x - 1, y)).start('B1').dice([20, 19]).move(x + 1, y).free().end().round().start('B1').move(x + 4, y);
    expect([paid(t, FLOOD, 0), paid(t, FLOOD, 1)]).toEqual([0, 18]);
  });
  it('sec.undermarches.geode-of-minor-prophecy (11551): the Boon is no use for an Interact with anything but a Primary Objective', () => {
    const t = go(PROPHECY);
    t.put('A1', 'prophecy').start('A1').dice([20, 19]).act(t.way('prophecy', 'divine')).free().end().round();
    expect(has(t, 'A1', 'boon')).toBe(true);
    t.say('Prophetic').ops('A1', [{ op: 'check', who: 'self', ab: 'INT' }]);
    expect(has(t, 'A1', 'boon')).toBe(true);
  });
  const third = (t: Scene): Scene => t.until(2).set((s) => { s.global = s.global.filter((x) => x.r === RUMBLE); });
  it('sec.undermarches.rumbling-forewarning-of-collapse (11555): the margin is that of the total, not of the die', () => {
    const t = third(go(RUMBLE));
    t.set((s) => { s.units[t.id('A1')].ab = [0, 0, 0, 5]; s.units[t.id('A2')].ab = [0, 0, 0, 0]; });
    t.dice([20, 13], [20, 15]).round().free();
    expect([t.s.scen.sensed, paid(t, RUMBLE)]).toEqual([t.id('A1'), 12]);
    expect(t.s.zones.find((z) => z.name === 'Marked ceiling')?.cells.length).toBe(4);
  });
  it('sec.undermarches.rumbling-forewarning-of-collapse (11555): with no success it comes down where that Hero stands when it collapses', () => {
    const t = third(go(RUMBLE));
    t.dice([20, 1], [20, 1], [2, 1]).round().free();
    const who = t.s.scen.fallOn as unknown as number, q = free(t, (a, b) => a > 8 && b > 8 && a < 26 && b < 26);
    expect(who).toBeGreaterThanOrEqual(0);
    set(t, who as never, q).dice([20, 1], [10, 4]).fire('monsterPhaseStart');
    expect([t.left, (t.evs('damage').at(-1) as unknown as { raw: number }).raw]).toEqual([0, 4]);
  });
});

describe('the closer: the corrections tried again', () => {
  const steps = (t: Scene, who: string, trail: number[], kind = 'walk'): Scene => { for (let i = 1; i < trail.length; i++) t.run((g) => { const u = g.s.units[t.id(who)]; if (u.at !== 'in') return; u.sq = trail[i]; g.fire('moveStep', { u: u.id, e: { trail: [trail[i - 1], trail[i]], kind } }); g.fire('enters', { u: u.id, e: { trail: [trail[i - 1], trail[i]], kind } }); }); return t; };
  const guards = (t: Scene) => t.s.units.filter((u) => u.at === 'in' && u.group && t.s.groups[u.group - 1].x?.sec === EMBER);
  const awake = (t: Scene): boolean => t.s.groups[guards(t)[0].group - 1].awake;
  it('sec.undermarches.spider-ambush-ledge-and-eggs (11455-11458, 11037): a sac under later rock goes to the nearest space, whole and untriggered, and does there all that it did before', () => {
    const t = go(EGGS), was = obj(t, 'sac1')!.sq;
    t.ops('', [{ op: 'terrain', at: '$q', type: 3, name: 'Rock' }] as never, { q: placeAt(was) });
    const o = obj(t, 'sac1')!, q = o.sq;
    expect([q !== was, G2(t.s).type[q] <= 1, t.s.units[o.body![0]].sq, t.s.units[o.body![0]].hp, !!o.x?.sprung]).toEqual([true, true, q, 1, false]);
    const [x, y] = xy(t, q), far = free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) > 20), near = free(t, (a, b) => Math.hypot(a - x, b - y) <= 2);
    for (const n of [1, 1]) { steps(t, 'A1', [far, near]); expect(live(t, 'mon.giant-black-widow')).toHaveLength(n); }
    t.hurt(o.body![0] as never, 'A1', 1);
    expect([obj(t, 'sac1') ?? null, paid(t, EGGS)]).toEqual([null, 6]);
  });
  it('sec.undermarches.spider-ambush-ledge-and-eggs (11458): from APL 3 it is 1d2 Widows, Awake, beside the Hero', () => {
    const t = go(EGGS, { lvl: 3 }), [x, y] = xy(t, obj(t, 'sac1')!.sq), far = free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) > 20), near = free(t, (a, b) => Math.hypot(a - x, b - y) === 2);
    t.set((s) => { for (const o of s.objs) if (o.key === 'sac2') o.gone = true; }).dice([2, 2]);
    steps(t, 'A1', [far, near]);
    const l = live(t, 'mon.giant-black-widow');
    expect([l.length, l.every((u) => t.s.groups[u.group - 1].awake), t.left]).toEqual([2, true, 0]);
  });
  it('sec.undermarches.ancient-cave-hazard-swinging-log (11492): a Large combatant crosses with whichever of its squares comes first, and whoever stands 3" behind the wire is safe', () => {
    let seen = 0;
    for (let seed = 1; seed < 60 && seen < 2; seed++) {
      const t = go(LOG, { seed }), l = cellsOf(obj(t, 'wire')!), across = l.length > 1 && l[1] - l[0] === 1;
      if (l.length < 2) continue;
      // From the north or the west: its square at the head is one behind the first, so that only its far side touches the wire.
      const d = across ? W(t) : 1, start = l[0] - 3 * d, end = l[0] - d, safe = l[0] + 3 * d;
      if (![start, start + d, end].every((q) => q >= 0 && open(t, q)) || !open(t, safe) || !open(t, l[0] + 2 * d)) continue;
      seen++;
      set(t, 'A2', safe);
      t.set((s) => { s.units[t.id('A1')].sz = 2; });
      steps(t, 'A1', [start, start + d], 'walk');
      expect([!!obj(t, 'wire'), t.evs('check').length], `seed ${seed}`).toEqual([true, 0]);
      steps(t, 'A1', [start + d, end]);
      expect([obj(t, 'wire') ?? null, t.evs('check').map((e) => (e as unknown as { u: number }).u)], `seed ${seed}`).toEqual([null, [t.id('A1')]]);
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('sec.undermarches.ancient-cave-hazard-swinging-log (11492): in the air above it nothing is sprung', () => {
    const t = go(LOG), l = cellsOf(obj(t, 'wire')!);
    steps(t, 'A1', [free(t, () => true), l[0]], 'fly');
    expect([!!obj(t, 'wire'), t.evs('check').length]).toEqual([true, 0]);
  });
  it('sec.undermarches.predators-treasure-lure (11497): where no Cryptstrangler can be placed, no STR Check is made and nobody is seized', () => {
    const t = go(COINS, { lvl: 5 }), q = t.s.patches.find((p) => p.name === 'Ledge')!.cells.find((c) => open(t, c))!;
    set(t, 'A1', q);
    t.set((s) => { s.patches.push({ id: s.nextId++, name: 'full', type: 3, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i).filter((c) => c !== q && c !== s.units[t.id('A2')].sq && c !== obj(t, 'coins')!.sq) } as never); s.terrKey += 'x'; });
    t.start('A1').act(t.way('coins', 'take'));
    expect([obj(t, 'coins') ?? null, live(t, 'mon.cryptstrangler').length, t.evs('check').length, conds(t, 'A1').includes('immobilized')]).toEqual([null, 0, 0, false]);
  });
  it('sec.undermarches.sulphur-pool-and-geyser (11500-11505): capped by a Hero, it erupts no more and is wanted by neither party, but the Pool still burns', () => {
    const t = duel(SULPHUR);
    t.put('A1', 'vent').start('A1').dice([20, 19]).act(t.way('vent', 'cap')).free().end();
    expect([paid(t, SULPHUR), goals(t, SULPHUR).length, goals(t, SULPHUR, 1).length]).toEqual([24, 0, 0]);
    t.dice().fire('monsterPhaseStart');
    set(t, 'B1', (t.s.scen.pool as unknown as number[]).find((q) => q !== obj(t, 'vent')!.sq && open(t, q))!);
    const hp = t.u('B1').hp;
    t.run((g) => g.fire('actEnd', { u: t.id('B1') }));
    expect(hp - t.u('B1').hp).toBe(1);
  });
  it('sec.undermarches.predators-glowing-lure (11510): an own Shift to within 1" counts (R-207), to a diagonal square too (2.6, owner), and a teleport, 2.5", and a Monster do not', () => {
    const t = go(GLOW, { lvl: 3 }), q = obj(t, 'glow')!.sq, [x, y] = xy(t, q), far = free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) > 20);
    const diag = free(t, (a, b) => Math.abs(a - x) === 1 && Math.abs(b - y) === 1), off = free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) === 3 && Math.abs(a - x) * Math.abs(b - y) === 2), near = free(t, (a, b) => Math.abs(a - x) + Math.abs(b - y) === 1);
    steps(t, 'A1', [far, off]);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold' }], at: '$q', within: 3 }] as never, { q: placeAt(far) });
    steps(t, live(t, 'mon.kobold')[0].id as never, [far, near]);
    expect([!!obj(t, 'glow'), live(t, 'mon.vrymk').length]).toEqual([true, 0]);
    t.set((s) => { s.units[live(t, 'mon.kobold')[0].id].at = 'gone'; });
    set(t, 'A1', far).ops('A1', [{ op: 'teleport', who: 'self', d: 60, to: '$to' }] as never, { to: placeAt(near) });
    expect(!!obj(t, 'glow')).toBe(true);
    t.stepIn('A1', diag);
    expect([t.u('A1').sq, obj(t, 'glow') ?? null, live(t, 'mon.vrymk').length]).toEqual([diag, null, 1]);
  });
  it('sec.undermarches.deep-elf-ritual-remnants (11515): a necrotic Sorcery works although its Casting Check fails, and so it lasts longer too', () => {
    const P = 'pow.sorcery.ember-net';
    const t = go(ELF);
    if (!C.rules.has('fx.aum.necro')) C.addRule('fx.aum.necro', 'fx.aum.necro', { name: 'necro', mods: [{ q: 'dmgType', v: 'necrotic', type: 'all' }] });
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp += 30; u.rules.push({ r: 'fx.aum.necro', id: s.nextId++, own: -1 }); u.powers.push(P); }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-undermarches.shadow' }]).put('A2', t.u('A1').sq);
    t.say('lasts').start('A1').dice([20, 5]).act(`power:${P}`, 'A2');
    expect([t.u('A2').cond.find((c) => c.c === 'immobilized')?.until, has(t, 'A1', 'shadow'), has(t, 'A1', 'shadow-long')]).toEqual([{ t: 'roundEnd', r: t.s.round + 1 }, false, false]);
  });
  it('sec.undermarches.chasm-echoes-of-warning (11525-11527): with nothing to reveal the Coins are paid all the same, once, and neither party wants it any more', () => {
    const t = duel(WARNING).clear(true);
    t.put('B1', 'echo').start('B1').act(t.way('echo', 'shout')).end();
    expect([paid(t, WARNING, 0), paid(t, WARNING, 1), goals(t, WARNING, 0).length, goals(t, WARNING, 1).length]).toEqual([0, 6, 0, 0]);
    t.put('B2', 'echo').start('B2');
    expect(t.no(t.way('echo', 'shout'))).toBeTruthy();
  });
  const beside = (t: Scene): [number, number, number] => { const [x, y] = xy(t, obj(t, 'lodestone')!.sq); return [x, y, x < 18 ? 1 : -1]; };
  it('sec.undermarches.the-lodestone-anomaly (11531): whoever has wrenched free and steps to another square beside it is not held again, at the next start of a round either (D-1128, owner)', () => {
    const t = go(LODE), [x, y, dx] = beside(t);
    set(t, 'A1', at(t, x + 2 * dx, y)).start('A1').move(x + dx, y).act('ability:fx.sec-undermarches.lodged#act.wrench');
    const q = [1, -1].map((j) => at(t, x + dx, y + j)).find((c) => open(t, c))!;
    steps(t, 'A1', [t.u('A1').sq, q]);
    expect(conds(t, 'A1')).not.toContain('immobilized');
    t.end().round();
    expect(conds(t, 'A1')).not.toContain('immobilized');
  });
  it('sec.undermarches.the-lodestone-anomaly (11531): one who uses no AP is pulled, and held as well (D-1128, owner)', () => {
    const t = go(LODE), [x, y, dx] = beside(t);
    t.set((s) => { const u = s.units[t.id('A1')]; u.apMax = 0; u.ap = 0; });
    set(t, 'A1', at(t, x + 2 * dx, y)).fire('roundStart');
    expect([t.u('A1').sq, conds(t, 'A1').includes('immobilized'), has(t, 'A1', 'lodged')]).toEqual([at(t, x + dx, y), true, true]);
  });
  it('sec.undermarches.the-lodestone-anomaly (11531): 1 AP does not wrench anybody out of a web, and the field takes hold when the web is gone', () => {
    const t = go(LODE), [x, y, dx] = beside(t);
    set(t, 'A1', at(t, x + 2 * dx, y)).ops('', [{ op: 'cond', to: '$x', c: 'immobilized', until: 'nextRoundEnd' }] as never, { x: t.id('A1') });
    t.set((s) => { s.units[t.id('A1')].sq = at(t, x + dx, y); }).run((g) => { g.fire('placed', { u: t.id('A1'), e: { kind: 'swap' } } as never); });
    const was = t.u('A1').cond.find((c) => c.c === 'immobilized')!;
    expect([has(t, 'A1', 'lodged'), (was.until as { t: string }).t]).toEqual([false, 'roundEnd']);
    t.ops('', [{ op: 'uncond', to: '$x', c: 'immobilized' }] as never, { x: t.id('A1') });
    expect([conds(t, 'A1').includes('immobilized'), has(t, 'A1', 'lodged')]).toEqual([true, true]);
    t.start('A1').act('ability:fx.sec-undermarches.lodged#act.wrench');
    expect([conds(t, 'A1').includes('immobilized'), has(t, 'A1', 'lodged')]).toEqual([false, false]);
  });
  /** A cave wall of one square, as the map would have it. */
  const rock = (t: Scene, q: number): Scene => t.set((s) => { const type = s.map.type.slice(), feat = s.map.feat.slice(); type[q] = 3; feat[q] = s.map.features.length; s.map = { ...s.map, type, feat, features: [...s.map.features, { id: 'aum', name: 'Cave wall', type: 3, tags: 0, cells: [q], sem: ['cave-wall'] } as never] }; s.terrKey += 'r'; });
  it('sec.undermarches.dormant-ember-guardians (11540): whoever breaks a wall of rock within 6" wakes them and is their Primary Target; 8" away is too far', () => {
    for (const [d, wake] of [[6, true], [8, false]] as const) {
      const t = go(EMBER);
      const q = free(t, (a, b) => t.gap(at(t, a, b), 'formation') === d && [1, -1].some((i) => a + i >= 0 && a + i < W(t) && open(t, at(t, a + i, b)))), [a, b] = xy(t, q);
      rock(t, q);
      t.set((s) => { s.units[t.id('A1')].rules.push({ r: 'itm.the-world-breaker', id: s.nextId++, own: -1 }); });
      set(t, 'A1', [1, -1].map((i) => at(t, a + i, b)).find((c) => open(t, c))!).start('A1');
      const how = 'ability:itm.the-world-breaker#act.break';
      expect(t.no(how, [a, b])).toBeNull();
      t.act(how, [a, b]);
      expect([G2(t.s).type[q], awake(t), guards(t).every((u) => u.rules.some((r) => r.r === 'fx.sec-undermarches.disturbed' && Number((r.v as Record<string, number>).t) === t.id('A1')) === wake)]).toEqual([0, wake, true]);
    }
  });
  it('sec.undermarches.dormant-ember-guardians (11540): an Explosion that is nobody\'s doing wakes them too', () => {
    const t = go(EMBER), k = 'fx.aum.keg';
    if (!C.rules.has(k)) C.addRule(k, k, { name: k, tags: ['explosion'], on: [{ at: 'monsterPhaseStart', do: [{ op: 'area', at: 'obj:formation', shape: { aura: 2 }, tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '1', type: 'fire' }] }] } as never);
    t.set((s) => { s.global.push({ r: k, id: s.nextId++, own: -1 } as never); }).fire('monsterPhaseStart');
    expect(awake(t)).toBe(true);
    expect(guards(t).some((u) => u.rules.some((r) => r.r === 'fx.sec-undermarches.disturbed'))).toBe(false);
  });
  it('sec.undermarches.flooded-section-with-hidden-current (11543-11545): on every board there is a tunnel of 4" with an end at each side, and one way through it is one Check and the pouch', () => {
    for (const n of [1, 2, 3, 4, 5, 6]) for (const seed of [1, 3, 6, 12]) {
      const t = calm(scene(`scn.undermarches-${n}`, { size: 2, seed, sec: FLOOD, lvl: 1 })).clear(true).set((s) => { s.global = s.global.filter((x) => x.r === FLOOD); }), l = t.s.scen.flood as unknown as number[], down = !!t.s.scen.floodDown, d = down ? W(t) : 1, e = down ? 1 : W(t), across = l.length / 4;
      const why = `scenario ${n}, seed ${seed}`;
      expect([l.length === 4 || l.length === 8, l.every((q) => (G2(t.s).tags[q] & TAG.difficult) !== 0)], why).toEqual([true, true]);
      for (const i of [0, 1, 2, 3]) expect([G2(t.s).type[l[0] + i * d - e], G2(t.s).type[l[0] + i * d + across * e]], why).toEqual([3, 3]);
      t.dice([20, 19]);
      steps(t, 'A1', [-1, 0, 1, 2, 3, 4].map((i) => l[0] + i * d));
      expect([t.left, paid(t, FLOOD)], why).toEqual([0, 18]);
    }
  });
  it('sec.undermarches.flooded-section-with-hidden-current (11544, 11545): after a failure the way out at the far end finds nothing, and another Hero of the party may still do it (D-802)', () => {
    const t = go(FLOOD), l = t.s.scen.flood as unknown as number[], way = [-1, 0, 1, 2, 3, 4].map((i) => l[0] + i);
    t.dice([20, 1], [4, 1]);
    steps(t, 'A1', way);
    expect(paid(t, FLOOD)).toBe(0);
    t.dice([20, 19]);
    steps(t, 'A2', way);
    expect([t.left, paid(t, FLOOD)]).toEqual([0, 18]);
  });
  const third = (t: Scene): Scene => t.until(2).set((s) => { s.global = s.global.filter((x) => x.r === RUMBLE); });
  it('sec.undermarches.rumbling-forewarning-of-collapse (11555): the mark can be seen until it falls, it is 3" from every zone, and a Monster under it passes (529) and nobody beside it is struck', () => {
    const t = third(go(RUMBLE));
    t.dice([20, 19], [20, 1]).round().free();
    const l = t.s.scen.fall as unknown as number[], zones = Object.entries(t.s.map.zones).filter(([k]) => /^[A-Z]$/.test(k)).flatMap(([, z]) => z);
    expect(t.s.round).toBe(3);
    expect(t.s.zones.find((z) => z.name === 'Marked ceiling')!.cells).toEqual([...l].sort((a, b) => a - b));
    expect(Math.min(...l.map((q) => Math.min(...zones.map((z) => t.gap(q, z)))))).toBeGreaterThanOrEqual(3);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.troglodyte' }], at: '$q', within: 9 }] as never, { q: placeAt(l[0]) });
    const m = live(t, 'mon.troglodyte')[0], hit = l.find((q) => open(t, q) || m.sq === q);
    if (hit !== undefined) set(t, m.id as never, hit);
    const out = free(t, (a, b) => !l.includes(at(t, a, b)));
    set(t, 'A1', out); set(t, 'A2', free(t, (a, b) => !l.includes(at(t, a, b)) && at(t, a, b) !== out));
    const n = t.evs('damage').length;
    t.fire('monsterPhaseStart');
    const got = t.evs('damage').slice(n) as unknown as { u: number }[];
    // 529 and R-333: the marked area is a hazard that the Secondary Objective places, so the Monster under it succeeds, and suffers nothing.
    expect([got.map((e) => e.u), t.s.scen.fall === undefined]).toEqual([[], true]);
    t.fire('monsterPhaseStart');
    expect(t.evs('damage').length).toBe(n + got.length);
  });
});

describe('sweep 3', () => {
  const NEC = 'fx.aum.necro', DART = 'pow.arcane.arcane-dart', SMOKE = 'pow.arcane.stage-smoke';
  const knows = (t: Scene, who: string, necrotic = true): Scene => {
    if (!C.rules.has(NEC)) C.addRule(NEC, NEC, { name: 'necro', mods: [{ q: 'dmgType', v: 'necrotic', type: 'all' }] });
    return t.set((s) => { const u = s.units[t.id(who)]; u.nrg = 10; if (necrotic) u.rules.push({ r: NEC, id: s.nextId++, own: -1 }); u.powers.push(DART, SMOKE); });
  };
  const shadowAsked = (t: Scene): number => t.asked.filter((a) => a.options.some((o) => /additional 1d4/.test(o.label))).length;
  it('sec.undermarches.deep-elf-ritual-remnants (11515): a Power that is neither necrotic nor Darkness uses nothing up, and any Hero of the party has the next one', () => {
    const t = go(ELF); knows(t, 'A1', false); knows(t, 'A2');
    t.put('A1', 'alcove').start('A1').dice([20, 19]).act(t.way('alcove', 'examine')).end().round();
    const known = (): boolean => (t.s.parties[0]!.rules ?? []).some((x) => x.r === 'fx.sec-undermarches.shadow'); // It is the party's, not a Hero's.
    expect(known()).toBe(true);
    t.start('A1').dice([20, 15]).act(`power:${SMOKE}`, xy(t, t.u('A1').sq)).free().end();
    expect([shadowAsked(t), known()]).toEqual([0, true]);
    t.say('lasts').start('A2').dice([20, 15]).act(`power:${SMOKE}`, xy(t, t.u('A2').sq)).free().end();
    expect([shadowAsked(t), known()]).toEqual([1, false]);
    t.round().start('A1').dice([20, 15]).act(`power:${SMOKE}`, xy(t, t.u('A1').sq)).free(); expect(shadowAsked(t)).toBe(1);
  });
  it('sec.undermarches.deep-elf-ritual-remnants (11515): in an Area of Effect the additional 1d4 is part of the one damage roll that everyone in it suffers', () => {
    const P = 'pow.arcane.storm-of-annihilation', t = go(ELF, { lvl: 6 }); knows(t, 'A1');
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.troglodyte', n: 2 }], at: 'centre', within: 12 }] as never);
    const l = live(t, 'mon.troglodyte'), q = free(t, (a, b) => a + 4 < W(t) && [1, 2, 3, 4].every((d) => open(t, at(t, a + d, b))));
    set(t, 'A2', W(t) * t.s.map.h - 1); set(t, 'A1', q);
    t.set((s) => { const u = s.units[t.id('A1')]; u.nrg = 20; u.rules = u.rules.filter((r) => r.r === NEC); u.powers.push(P); l.forEach((m, i) => { const x = s.units[m.id]; x.sq = q + 2 + i; x.hp = x.hpMax = 90; }); });
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-undermarches.shadow' }] as never);
    // 6d6 + INT, and 1d4: six 1s, the caster's INT, and 3.
    const int = t.u('A1').ab![2];
    t.say('additional').start('A1').dice([20, 19], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [4, 3]).act(`power:${P}`, { dir: q + 4 } as never);
    expect([t.left, (t.evs('damage') as unknown as { raw: number }[]).map((e) => e.raw)]).toEqual([0, [9 + int, 9 + int]]);
  });
  it('sec.undermarches.deep-elf-ritual-remnants (11516): the Disadvantage waits for a Check against Frightened, and is for one alone', () => {
    const t = go(ELF);
    t.put('A1', 'alcove').start('A1').dice([20, 2]).act(t.way('alcove', 'examine')).end();
    const dis = (x: Record<string, unknown>): boolean => { t.set((s) => { s.units[t.id('A1')].rules = s.units[t.id('A1')].rules.filter((r) => r.r.startsWith('fx.sec-undermarches')); }).dice([20, 15], [20, 15]).ops('A1', [{ op: 'check', who: 'self', ...x }] as never); return JSON.stringify(t.last.find((e) => e.t === 'check')).includes('Unnerved'); };
    expect([dis({ ab: 'SPI' }), dis({ ab: 'INT', against: 'frightened' }), dis({ ab: 'SPI', against: 'stunned' }), dis({ ab: 'SPI', against: 'frightened' }), dis({ ab: 'SPI', against: 'frightened' })]).toEqual([false, false, false, true, false]);
  });
  const near = (t: Scene): [number, number, number] => { const [x, y] = xy(t, obj(t, 'lodestone')!.sq); return [x, y, x < 18 ? 1 : -1]; };
  it('sec.undermarches.the-lodestone-anomaly (11531): a Monster who comes beside it in its own activation is held through the next one', () => {
    const t = go(LODE), [x, y, dx] = near(t);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.kobold' }], at: '$q', within: 3 }] as never, { q: placeAt(at(t, x + 8 * dx, y)) });
    const m = live(t, 'mon.kobold')[0].id as never as string, held = (): boolean => conds(t, m).includes('immobilized');
    set(t, m, at(t, x + 2 * dx, y)).start(m);
    t.run((g) => { const u = g.s.units[Number(m)]; u.sq = at(t, x + dx, y); g.fire('moveStep', { u: u.id, e: { trail: [at(t, x + 2 * dx, y), u.sq], kind: 'walk' } }); });
    expect(held()).toBe(true);
    if (t.s.ask?.point === 'act') t.end();
    expect(held()).toBe(true);
  });
  it('sec.undermarches.the-lodestone-anomaly (11531): 4" is pulled and 4.5" is not; a combatant in the way stops it, and nobody is hurt', () => {
    const t = go(LODE), [x, y, dx] = near(t), way = [2, 3, 4, 5].map((d) => at(t, x + d * dx, y));
    if (!way.every((q) => open(t, q))) throw new Error('the way is not open');
    set(t, 'A1', way[2]); set(t, 'A2', way[1]);
    t.set((s) => { s.units[t.id('A2')].sq = way[1]; }).ops('', [{ op: 'cond', to: '$x', c: 'prone' }] as never, { x: t.id('A2') });
    const hp = [t.u('A1').hp, t.u('A2').hp]; t.dice().fire('roundStart');
    expect([xy(t, t.u('A2').sq), [way[1], way[2]].includes(t.u('A1').sq), t.u('A1').hp, t.u('A2').hp]).toEqual([xy(t, way[0]), true, ...hp]);
    const f = go(LODE), [a, b, d] = near(f); set(f, 'A2', 0); set(f, 'A1', at(f, a + 5 * d, b)).fire('roundStart');
    expect(f.u('A1').sq).toBe(at(f, a + 5 * d, b));
  });
  const guards = (t: Scene) => t.s.units.filter((u) => u.at === 'in' && u.group && t.s.groups[u.group - 1].x?.sec === EMBER), awake = (t: Scene): boolean => t.s.groups[guards(t)[0].group - 1].awake;
  it('sec.undermarches.dormant-ember-guardians (11540): an Explosion whose edge lies 6" away wakes them, and 7" away it does not; the first to disturb them stays the target', () => {
    const K = 'fx.aum.bang'; if (!C.rules.has(K)) C.addRule(K, K, { name: K, tags: ['explosion'], acts: [{ id: 'go', name: 'bang', cost: { ap: 0 }, target: [{ t: 'area', shape: { burst: 1 }, range: 99, los: false, hits: 'any' }], do: [] }] } as never);
    const t = go(EMBER), up = (): boolean => t.s.groups[guards(t)[0].group - 1].awake;
    t.set((s) => { for (const w of ['A1', 'A2']) s.units[t.id(w)].rules.push({ r: K, id: s.nextId++, own: -1 }); });
    const [fx, fy] = xy(t, obj(t, 'formation')!.sq), off = (d: number): [number, number] => { const q = [[d, 0], [-d, 0], [0, d], [0, -d]].map(([a, b]) => [fx + a, fy + b] as [number, number]).find(([a, b]) => a >= 0 && b >= 0 && a < W(t) && b < t.s.map.h && open(t, at(t, a, b))); if (!q) throw new Error(`no square ${d} away`); return q; };
    set(t, 'A1', free(t, (a, b) => Math.abs(a - fx) + Math.abs(b - fy) > 16)); t.start('A2').act(`ability:${K}#act.go`, { at: off(8) }).free().end();
    expect(up()).toBe(false);
    t.start('A1').act(`ability:${K}#act.go`, { at: off(7) }).free().end(); expect(up()).toBe(true);
    t.set((s) => { const u = s.units[t.id('A2')]; u.acted = false; u.ap = 3; }).start('A2').act(`ability:${K}#act.go`, { at: off(3) }).free();
    for (const g of guards(t)) expect(g.rules.filter((r) => r.r === 'fx.sec-undermarches.disturbed').map((r) => Number((r.v as Record<string, number>).t))).toEqual([t.id('A1')]);
  });
  /** A Dragon Egg (4238) so far from the formation, with A2 beside it or with nobody in its Aura 3", bursts. Are the Guardians up? */
  const egg = (d: number, near: boolean): boolean => {
    const t = go(EMBER), f = obj(t, 'formation')!, far = (q: number, c: number): boolean => t.gap(q, c) > 6;
    const q = free(t, (a, b) => t.gap(at(t, a, b), 'formation') === d && guards(t).every((u) => t.gap(at(t, a, b), u.sq) > 3.5));
    for (const w of ['A1', 'A2']) set(t, w, w === 'A2' && near ? free(t, (a, b) => t.gap(at(t, a, b), q) === 1) : free(t, (a, b) => far(at(t, a, b), q) && far(at(t, a, b), f.sq)));
    t.ops('A1', [{ op: 'zone', at: '$q', until: 'adventure', name: 'Dragon Egg', rule: { on: [{ at: 'roundEnd', whole: true, do: [{ op: 'area', at: 'point', shape: { aura: 3 }, hits: 'any', tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '2d6', type: 'fire' }, { op: 'endZone' }] }] } }] as never, { q: placeAt(q) });
    t.fire('roundEnd').free();
    expect(t.s.zones.some((z) => z.name === 'Dragon Egg')).toBe(false);
    return t.s.groups[guards(t)[0].group - 1].awake;
  };
  it('sec.undermarches.dormant-ember-guardians (11540): a Dragon Egg that bursts 5" away beside a Hero wakes them, and one 10" away does not', () => {
    expect([egg(5, true), egg(10, true)]).toEqual([true, false]);
  });
  it('sec.undermarches.dormant-ember-guardians (11540): a Dragon Egg that bursts 5" away wakes them although nobody stands in its Aura', () => {
    expect(egg(5, false)).toBe(true);
  });
  it('sec.undermarches.dormant-ember-guardians (11538): nobody is offered the Interact away from the formation, not even as an ability of their own', () => {
    const t = go(EMBER, { lvl: 3 }), use = t.way('formation', 'awaken'), own = `ability:${EMBER}#act.awaken`;
    set(t, 'A1', free(t, (a, b) => t.gap(at(t, a, b), 'formation') > 9)).start('A1');
    expect([t.no(use), t.no(own)].map((x) => x === null)).toEqual([false, false]);
    expect(awake(t)).toBe(false);
    t.end(); t.put('A2', 'formation').start('A2');
    expect(t.no(use)).toBeNull();
    t.act(use).free();
    expect(guards(t).every((g) => g.rules.some((r) => r.r === 'fx.sec-undermarches.disturbed' && Number((r.v as Record<string, number>).t) === t.id('A2')))).toBe(true);
    expect(awake(t)).toBe(true);
  });
  it('sec.undermarches.dormant-ember-guardians (11540): the real Dragon Egg, bursting with nobody in its Aura 3", wakes them from 9" away and not from 10"; who placed it is their Primary Target', () => {
    for (const [d, wake] of [[9, true], [10, false]] as const) {
      // In a straight line from the formation, with open ground from 6" on, so that the edge of the Aura lies at d - 3.
      const [t, fx, fy, line] = ((): [Scene, number, number, number[]] => {
        for (let seed = 1; seed <= 30; seed++) {
          const t = go(EMBER, { seed, rec: { A1: { items: [{ e: 'pot.t3.dragon-egg', q: 1 }] }, A2: { items: [] } } }), [x, y] = xy(t, obj(t, 'formation')!.sq);
          const l = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([i, j]) => Array.from({ length: d - 4 }, (_, n) => [x + i * (n + 6), y + j * (n + 6)]).every(([a, b]) => a >= 0 && b >= 0 && a < W(t) && b < t.s.map.h && open(t, at(t, a, b))));
          if (l) return [t, x, y, l];
        }
        throw new Error('no open line');
      })();
      const egg = [fx + line[0] * d, fy + line[1] * d] as [number, number], away = (a: number, b: number): boolean => Math.abs(a - egg[0]) + Math.abs(b - egg[1]) > 9;
      set(t, 'A2', free(t, away)); set(t, 'A1', at(t, egg[0] + line[0], egg[1] + line[1])).start('A1').act('item:0', egg).free();
      set(t, 'A1', free(t, away)).end();
      expect(awake(t)).toBe(false);
      const hits = t.evs('damage').length;
      t.fire('roundEnd').free();
      expect([t.s.zones.some((z) => z.name === 'Dragon Egg'), t.evs('damage').length, awake(t)], `${d}"`).toEqual([false, hits, wake]);
      expect(guards(t).map((g) => g.rules.filter((r) => r.r === 'fx.sec-undermarches.disturbed').map((r) => Number((r.v as Record<string, number>).t))), `${d}"`).toEqual([wake ? [t.id('A1')] : []]);
    }
  });
  it('sec.undermarches.dormant-ember-guardians (11540): both Guardians take the one who disturbed them before a nearer Hero, and the other once that one is no longer legal', () => {
    const t = go(EMBER, { lvl: 3 }), ids = guards(t).map((m) => m.id);
    expect(ids).toHaveLength(2);
    // Every square where both Guardians see a Hero, from the nearest to the farthest.
    const spots: [number, number][] = [];
    for (let q = 0; q < W(t) * t.s.map.h; q++) if (open(t, q) && G2(t.s).elev[q] === 0) { const d = Math.max(...ids.map((i) => t.gap(q, t.s.units[i].sq))); if (d <= 6) { set(t, 'A1', q); if (ids.every((i) => sees(t.s, t.s.units[i], t.u('A1')))) spots.push([d, q]); } }
    spots.sort((a, b) => a[0] - b[0]);
    const near = spots[0], far = spots.filter(([d, q]) => ids.every((i) => t.gap(q, t.s.units[i].sq) > t.gap(near[1], t.s.units[i].sq)) && d > near[0])[0];
    set(t, 'A2', near[1]); set(t, 'A1', far[1]);
    const first = (): number[][] => ids.map((i) => primaryOf(t.s, t.s.units[i]).tied);
    expect(first()).toEqual([[t.id('A2')], [t.id('A2')]]);
    t.ops('A1', [{ op: 'area', at: 'obj:formation', shape: { aura: 6 }, hits: 'ally', tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '1', type: 'fire' }] as never).free();
    expect([awake(t), first()]).toEqual([true, [[t.id('A1')], [t.id('A1')]]]);
    t.set((s) => { s.units[t.id('A1')].at = 'escaped'; });
    expect(first()).toEqual([[t.id('A2')], [t.id('A2')]]);
  });
  it('sec.undermarches.dormant-ember-guardians (11537-11538): a Hero who walks up in plain sight does not wake them; the Interact asks a Hero beside the formation, 1 AP, and can be done once', () => {
    const t = go(EMBER, { lvl: 3 }), f = obj(t, 'formation')!, use = t.way('formation', 'awaken');
    // Two squares side by side, one 1" and one 2" from the formation: both far inside the 6" and 12" that wake others (7623-7624).
    const to = free(t, (a, b) => t.gap(at(t, a, b), 'formation') === 1 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => a + i >= 0 && b + j >= 0 && a + i < W(t) && b + j < t.s.map.h && open(t, at(t, a + i, b + j)) && t.gap(at(t, a + i, b + j), 'formation') === 2)), [x, y] = xy(t, to);
    const from = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => at(t, x + i, y + j)).find((q) => open(t, q) && t.gap(q, 'formation') === 2)!;
    set(t, 'A2', free(t, (a, b) => t.gap(at(t, a, b), f.sq) > 12)); set(t, 'A1', from); t.start('A1');
    expect(t.no(use)).not.toBeNull();
    t.move(x, y).free();
    expect([guards(t).length, awake(t)]).toEqual([2, false]);
    const ap = t.u('A1').ap;
    t.act(use).free();
    expect([awake(t), ap - t.u('A1').ap]).toEqual([true, 1]);
    expect(t.no(use)).not.toBeNull();
  });
  it('sec.undermarches.flooded-section-with-hidden-current (11546, R-231): the current goes to the nearest Dangerous Terrain rather than to a nearer edge, and a Push into the water asks one Check (R-327)', () => {
    const t = go(FLOOD), l = t.s.scen.flood as unknown as number[], [x, y] = xy(t, l[0]);
    t.set((s) => { s.patches.push({ id: s.nextId++, cells: [l[3] + 3], name: 'Fire', addTags: TAG.dangerous } as never); s.terrKey += 'f'; });
    set(t, 'A2', 0); set(t, 'A1', at(t, x - 1, y)).start('A1').dice([20, 1], [4, 4]).move(x, y);
    // 1385: Difficult Terrain counts against the distance of a Pull, so 4" are 2 squares.
    expect([t.left, xy(t, t.u('A1').sq)]).toEqual([0, [x + 2, y]]);
    const p = go(FLOOD), m = p.s.scen.flood as unknown as number[]; set(p, 'A1', m[0] - 1); p.dice([20, 20]); push(p, 'A1', 'A2', 1, 0, 2);
    expect([p.evs('check').length, paid(p, FLOOD), p.left]).toEqual([1, 0, 0]);
  });
});
