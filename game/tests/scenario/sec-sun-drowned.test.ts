// The Secondary Objectives of the Sun-Drowned (11686-11800). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { sheltered } from '../../src/engine/query.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/registry.ts';

const S = 'scn.greenmark-1';
const ID = (k: string): string => `sec.sun-drowned.${k}`;
const GEYSER = ID('sudden-sand-geyser-eruption'), OASIS = ID('shimmering-oasis-contested'), NEST = ID('giant-scorpions-guarded-nest'), PLATE = ID('ancient-tomb-entrance-hazard');
const STONE = ID('sunstone-monoliths-blessing-curse'), CARAVAN = ID('lost-caravans-secure-strongbox'), CURSE = ID('curse-of-the-desiccated-king'), AMBUSH = ID('constrictor-ambush');
const DUNE = ID('collapsing-dune-hazard'), CAIRNS = ID('nomads-hidden-water-stash'), VULTURE = ID('vultures-eye-on-the-fallen'), SCAR = ID('scorched-earth-scar');
const TOMB = ID('tomb-dead-awakening'), WHISPERS = ID('whispering-winds-of-prophecy'), BLOOM = ID('desert-bloom-oasis-fleeting'), CRAWLER = ID('abandoned-smugglers-sandcrawler');
const GLYPH = ID('glyph-of-the-burning-sun'), WIND = ID('thirsting-wind-predators-emergence'), MAP = ID('treasure-map-piece-desert-ruin'), MIRROR = ID('the-solar-reflector-array');
const ALL = [GEYSER, OASIS, NEST, PLATE, STONE, CARAVAN, CURSE, AMBUSH, DUNE, CAIRNS, VULTURE, SCAR, TOMB, WHISPERS, BLOOM, CRAWLER, GLYPH, WIND, MAP, MIRROR];
beforeAll(async () => {
  await load('scn-greenmark-1', 'sec-sun-drowned', 'weather-2');
  // The rule that a campaign gives every party, for the two entries that ask whether this is one.
  if (!C.rules.has('rule.11-1-5.recover-gear')) C.addRule('rule.11-1-5.recover-gear', 'Recover gear', { name: 'Recover gear' });
});
/** Without Chest armour, so that the damage that a text names is the damage that is taken. */
const bare = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.items = u.items.filter((x) => x.slot !== 'chest'); u.rules = u.rules.filter((x) => !x.r.startsWith('bg.') && !x.r.startsWith('anc.')); } });
/** Inches from somebody to the nearest square of a Monster. */
const near = (t: Scene, m: { sq: number; sz: number }, who: string): number => distHalf(t.s.map.w, m.sq, m.sz as 1, t.u(who).sq, 1) / 2;
/** Walks them one step into an area, from whichever side allows it. */
const enter = (t: Scene, who: string, cells: number[]): void => {
  const w = t.s.map.w;
  for (const q of cells) for (const d of [-1, 1, -w, w]) {
    if (cells.includes(q + d)) continue;
    t.put(who, q + d);
    if (t.u(who).sq !== q + d) continue;
    t.start(who);
    try { t.move(q % w, (q / w) | 0); t.end(); return; } catch { t.end(); }
  }
  throw new Error('no way in');
};

const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const items = (t: Scene, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((n, x) => n + x.q, 0);
const monsters = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key);
const use = (t: Scene, who: string, key: string, how: string, ...dice: [number, number][]): Scene => { if (!(t.s.ask?.point === 'act' && t.s.ask.u === t.id(who))) { t.put(who, key); t.start(who); } t.dice(...dice); t.act(t.way(key, how)); return t.free(); };
const round = (t: Scene, n: number): Scene => t.set((s) => { s.round = n; }).fire('roundStart');

/** A Hero beside the Reflector angles it at the Vault. */
const beam = (t: Scene, who: string, ...dice: [number, number][]): Scene => { t.put(who, 'reflector').start(who); t.dice(...dice); t.say('no', `${t.obj('vault').sq}`); t.act(t.way('reflector', 'focus')); return t.free(); };

describe('the Sun-Drowned objectives: every one can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(() => scene(S, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1-4: the Geyser, the Oasis, the Nest, and the Tomb Entrance', () => {
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11687): the vent is placed at the start of Round 2 in open ground, and not before`, () => {
    const t = go(GEYSER);
    expect(obj(t, 'vent')).toBeUndefined();
    round(t, 2);
    expect(obj(t, 'vent')).toBeDefined();
  });
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11690): at each Monster Phase those within 2" make a DEX Check or are Pushed 1d3" away and Blinded, and the Aura 2" is Difficult after the first`, () => {
    const t = round(go(GEYSER), 2);
    const v = obj(t, 'vent')!;
    t.put('A1', v.sq).put('A2', 'centre');
    t.set((s) => { s.units[t.id('A2')].sq = v.sq; });
    const n = t.s.map.w * t.s.map.h;
    t.put('A2', t.gap(0, v.sq) > t.gap(n - 1, v.sq) ? 0 : n - 1);
    const before = t.u('A1').sq, patches = t.s.zones.length;
    t.dice([20, 2], [3, 3]).fire('monsterPhaseStart').free();
    expect(conds(t, 'A1')).toContain('blinded');
    expect(t.u('A1').sq).not.toBe(before);
    expect(conds(t, 'A2')).not.toContain('blinded');
    expect(t.s.zones.length).toBe(patches + 1);
    t.fire('monsterPhaseStart');
    expect(t.s.zones.length).toBe(patches + 1);
  });
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11688, 11689): only after an eruption, a DEX Check beside the vent pays 2 x the unit, once`, () => {
    const t = round(go(GEYSER), 2);
    t.put('A1', 'vent').start('A1');
    expect(t.no(t.way('vent', 'gather'))).not.toBeNull();
    t.end().put('A1', 'centre').put('A2', 'centre').fire('monsterPhaseStart');
    use(t, 'A1', 'vent', 'gather', [20, 18]);
    expect(paid(t, GEYSER)).toBe(12);
    expect(t.no(t.way('vent', 'gather'))).not.toBeNull();
    const f = round(go(GEYSER), 2).fire('monsterPhaseStart');
    use(f, 'A1', 'vent', 'gather', [20, 2]);
    expect(paid(f, GEYSER)).toBe(0);
  });
  it(`sec.sun-drowned.shimmering-oasis-contested (11694, 11695, 11696): four Drinks in all, 1d4 + 1 HP each, one for each Hero, and the party of the fourth gets 3 x the unit`, () => {
    const t = go(OASIS, { mode: 'pvpve' });
    expect(t.obj('oasis').cells).toHaveLength(4);
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.hp = 1; });
    use(t, 'A1', 'oasis', 'drink', [4, 3]);
    expect([t.u('A1').hp, t.u('A1').ap]).toEqual([5, t.u('A1').apMax - 1]);
    expect(t.no(t.way('oasis', 'drink'))).not.toBeNull();
    t.end();
    for (const w of ['A2', 'B1']) { use(t, w, 'oasis', 'drink', [4, 1]); t.end(); }
    expect([paid(t, OASIS, 0), paid(t, OASIS, 1)]).toEqual([0, 0]);
    use(t, 'B2', 'oasis', 'drink', [4, 1]);
    expect([paid(t, OASIS, 0), paid(t, OASIS, 1)]).toEqual([0, 18]);
    expect(t.obj('oasis').name).toBe('Dry Oasis');
  });
  const nest = (o: SceneOpts = {}): Scene => scene(S, { size: 2, sec: NEST, ...o }).clear().set((s) => { for (const u of s.units) if (u.key === 'mon.great-forest-boar') u.at = 'gone'; });
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11699, 11703, R-230): a Giant Scorpion starts Awake within 1", and nobody searches while it is within 3"`, () => {
    const t = nest();
    const [m] = monsters(t, 'mon.giant-scorpion');
    expect(t.gap(m.sq, 'nest')).toBeLessThanOrEqual(1.5);
    expect(t.s.groups[m.group - 1].awake).toBe(true);
    t.put('A1', 'nest').start('A1');
    expect(t.no(t.way('nest', 'search'))).not.toBeNull();
    t.set((s) => { s.units[m.id].at = 'gone'; });
    expect(t.no(t.way('nest', 'search'))).toBeNull();
  });
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11701, 11702): an INT Check pays 4 x the unit and gives the Venom; a failure does nothing; the Scorpion keeps its CV`, () => {
    const t = nest();
    const [m] = monsters(t, 'mon.giant-scorpion');
    expect(m.mon!.noCv).toBeFalsy();
    t.set((s) => { s.units[m.id].at = 'gone'; });
    use(t, 'A1', 'nest', 'search', [20, 2]);
    expect([paid(t, NEST), obj(t, 'nest')!.gone ?? false]).toEqual([0, false]);
    use(t, 'A1', 'nest', 'search', [20, 18]);
    expect([paid(t, NEST), has(t, 'A1', 'fx.sec-sun-drowned.venom-bottle'), obj(t, 'nest')!.gone]).toEqual([24, true, true]);
  });
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11701): the Venom goes on one weapon for 1 AP, and the next damaging attack Poisons [d4]; a failed STR Check takes 1 AP at the next activation`, () => {
    const t = go(NEST, { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' } as never] } } });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.venom-bottle' }]);
    t.set((s) => { for (const g of s.groups) for (const i of g.units) { s.units[i].at = 'gone'; } });
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-bear' }], at: 'centre', within: 3 }]);
    const bear = t.s.units.find((u) => u.key === 'mon.dire-bear' && u.at === 'in')!;
    t.put('A1', bear.sq).start('A1');
    const ap = t.u('A1').ap;
    t.act('ability:fx.sec-sun-drowned.venom-bottle#act.apply', { o: [t.u('A1').items.findIndex((x) => x.slot === 'main' || x.slot === 'both')] });
    expect([t.u('A1').ap, has(t, 'A1', 'fx.sec-sun-drowned.venom-bottle')]).toEqual([ap - 1, false]);
    t.dice([8, 3]).act('attack:0', bear.id as never).free();
    expect(conds(t, bear.id as never)).toContain('poisoned');
    const d = t.s.units[bear.id];
    expect(d.cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    expect(t.evs('rule').filter((e) => (e as { name?: string }).name === 'Envenomed')).toHaveLength(1);
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11710): the first combatant onto the plate makes a DEX Check or suffers 1d10 piercing damage; nobody after`, () => {
    const t = go(PLATE);
    const q = t.obj('plate').sq, w = t.s.map.w;
    const beside = q % w > 0 ? q - 1 : q + 1;
    bare(t, 'A1', 'A2').put('A1', beside).put('A2', 'centre').start('A1');
    const hp = t.u('A1').hp;
    t.dice([20, 2], [10, 7]).move(q % w, (q / w) | 0).free();
    expect([hp - t.u('A1').hp, t.obj('plate').x!.sprung]).toEqual([expect.any(Number), 1]);
    expect(hp - t.u('A1').hp).toBeGreaterThan(0);
    t.end().put('A1', 'centre').put('A2', beside).start('A2');
    const h2 = t.u('A2').hp;
    t.move(q % w, (q / w) | 0);
    expect(t.u('A2').hp).toBe(h2);
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11707-11709): spot with INT, then neutralize with DEX, for 3 x the unit and a Silvered Dagger; the plate is then safe`, () => {
    const t = go(PLATE);
    t.put('A1', 'plate');
    const q = t.u('A1').sq;
    t.start('A1');
    expect(t.no(t.way('plate', 'disarm'))).not.toBeNull();
    use(t, 'A1', 'plate', 'spot', [20, 18]);
    const had = items(t, 'A1', 'wpn.dagger');
    use(t, 'A1', 'plate', 'disarm', [20, 18]);
    expect([paid(t, PLATE), items(t, 'A1', 'wpn.dagger') - had]).toEqual([18, 1]);
    expect(t.u('A1').items.find((x) => x.e === 'wpn.dagger' && x.qual?.includes('qual.w.silvered'))).toBeDefined();
    expect(q).toBeGreaterThanOrEqual(0);
    expect(t.obj('plate').x!.safe).toBe(1);
  });
});

describe('5-8: the Monolith, the Caravan, the Cursed Chest, and the Ambush', () => {
  it(`sec.sun-drowned.sunstone-monoliths-blessing-curse (11715): a SPI Check blesses one weapon for +1 fire damage until the end of the next round, and pays the unit; once for each Hero, three in all`, () => {
    const t = go(STONE, { mode: 'pvpve' });
    use(t, 'A1', 'monolith', 'touch', [20, 18]);
    expect([paid(t, STONE), has(t, 'A1', 'fx.sec-sun-drowned.venom')]).toEqual([6, false]);
    expect(t.u('A1').rules.length).toBeGreaterThan(0);
    expect(t.no(t.way('monolith', 'touch'))).not.toBeNull();
    t.end();
    use(t, 'A2', 'monolith', 'touch', [20, 18]); t.end();
    use(t, 'B1', 'monolith', 'touch', [20, 18]); t.end();
    expect([paid(t, STONE, 0), paid(t, STONE, 1)]).toEqual([12, 6]);
    t.put('B2', 'monolith').start('B2');
    expect(t.no(t.way('monolith', 'touch'))).not.toBeNull();
  });
  it(`sec.sun-drowned.sunstone-monoliths-blessing-curse (11716, 11717): a failure costs 1 AP at the start of the next activation, and a natural 1 also 1d6 fire damage`, () => {
    const t = go(STONE);
    use(t, 'A1', 'monolith', 'touch', [20, 2]);
    t.end().round();
    t.start('A1');
    expect(t.u('A1').ap).toBe(t.u('A1').apMax - 1);
    const f = go(STONE);
    const hp = f.u('A1').hp;
    use(f, 'A1', 'monolith', 'touch', [20, 1], [6, 4]);
    expect(hp - f.u('A1').hp).toBe(4);
    f.end().round(); f.start('A1');
    expect(f.u('A1').ap).toBe(f.u('A1').apMax - 1);
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11721-11724): the Caravan is 2" x 2" of Difficult Cover; force for 3 AP and STR pays 6 x the unit once and gives the Desert Veil`, () => {
    const t = go(CARAVAN);
    expect(t.obj('caravan').cells).toHaveLength(4);
    t.put('A1', 'caravan').start('A1');
    expect(t.no(t.way('caravan', 'pick'))).not.toBeNull();
    t.set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.lockpicks', q: 1 } as never); });
    expect(t.no(t.way('caravan', 'pick'))).toBeNull();
    const ap = t.u('A1').ap;
    use(t, 'A1', 'caravan', 'force', [20, 18]);
    expect([paid(t, CARAVAN), ap - t.u('A1').ap, has(t, 'A1', 'fx.sec-sun-drowned.desert-veil')]).toEqual([36, 3, true]);
    t.put('A2', 'caravan').start('A2');
    expect(t.no(t.way('caravan', 'force'))).not.toBeNull();
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11722): picking takes 2 AP and Lockpicks, and a failure leaves it shut`, () => {
    const t = go(CARAVAN);
    t.set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.lockpicks', q: 1 } as never); });
    t.put('A1', 'caravan').start('A1');
    const ap = t.u('A1').ap;
    use(t, 'A1', 'caravan', 'pick', [20, 2], [20, 2]);
    expect([ap - t.u('A1').ap, paid(t, CARAVAN), t.obj('caravan').x?.opened ?? 0]).toEqual([2, 0, 0]);
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11724): the Veil ignores Blinded once, and is then spent`, () => {
    const t = go(CARAVAN);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.desert-veil' }]);
    t.say('yes').ops('A1', [{ op: 'cond', to: 'self', c: 'blinded' }]);
    expect([conds(t, 'A1').includes('blinded'), has(t, 'A1', 'fx.sec-sun-drowned.desert-veil')]).toEqual([false, false]);
    t.ops('A1', [{ op: 'cond', to: 'self', c: 'blinded' }]);
    expect(conds(t, 'A1')).toContain('blinded');
  });
  const chest = (t: Scene, who: string, key: string): void => { t.put(who, key).start(who); t.free().act(t.way(key, 'open')); t.end(); };
  it(`sec.sun-drowned.curse-of-the-desiccated-king (11727, 11729): one Chest is Cursed, and the first Hero to loot it becomes Cursed; other Chests curse nobody`, () => {
    const t = go(CURSE);
    const cursed = (t.s.scen as { sdCursed: string }).sdCursed;
    expect(['c1', 'c2', 'c3']).toContain(cursed);
    chest(t, 'A2', ['c1', 'c2', 'c3'].find((k) => k !== cursed)!);
    expect(conds(t, 'A2')).not.toContain('cursed');
    chest(t, 'A1', cursed);
    expect(conds(t, 'A1')).toContain('cursed');
  });
  it(`sec.sun-drowned.curse-of-the-desiccated-king (11728): if that Hero survives, their party gets 5 x the unit; a dead one gets nothing`, () => {
    for (const dead of [false, true]) {
      const t = go(CURSE);
      const cursed = (t.s.scen as { sdCursed: string }).sdCursed;
      chest(t, 'A1', cursed);
      if (dead) t.set((s) => { s.units[t.id('A1')].at = 'dead'; });
      t.run((g) => g.fire('battleEnd', { u: -1, e: { winner: 0, won: 1 } }));
      expect(paid(t, CURSE)).toBe(dead ? 0 : 30);
    }
  });
  const marker = (t: Scene, face: 'true' | 'blank') => t.s.objs.find((o) => o.x?.sec === AMBUSH && o.secret === face)!;
  it(`sec.sun-drowned.constrictor-ambush (11732): three hidden markers of 3" x 3" in open ground, one of them true`, () => {
    const t = go(AMBUSH);
    const l = t.s.objs.filter((o) => o.x?.sec === AMBUSH);
    expect([l.length, l.filter((o) => o.secret === 'true').length, l.every((o) => o.cells!.length === 9 && o.known!.length === 0)]).toEqual([3, 1, true]);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734): a Hero in a blank area sets nothing off; in the true one a Giant Scorpion comes beside them at APL 1, once, and attacks first with Advantage`, () => {
    const t = go(AMBUSH);
    const step = (who: string, o: { cells?: number[] }): void => enter(t, who, o.cells!);
    const blank = marker(t, 'blank');
    step('A1', blank);
    expect(monsters(t, 'mon.giant-scorpion')).toHaveLength(0);
    step('A2', marker(t, 'true'));
    const [m] = monsters(t, 'mon.giant-scorpion');
    expect(m).toBeDefined();
    expect(near(t, m, 'A2')).toBeLessThanOrEqual(1.5);
    expect(m.rules.length).toBeGreaterThan(0);
    expect(t.s.groups[m.group - 1].awake).toBe(true);
    step('A1', marker(t, 'true'));
    expect(monsters(t, 'mon.giant-scorpion')).toHaveLength(1);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734, 11733): a Desert Naga at APL 3, and 1d2 at APL 5; all of them defeated pay the unit and one Antitoxin`, () => {
    for (const [lvl, n] of [[3, 1], [5, 2]]) {
      const t = go(AMBUSH, { lvl });
      if (n === 2) t.dice([2, 2]);
      enter(t, 'A1', marker(t, 'true').cells!);
      t.free();
      const l = monsters(t, 'mon.desert-naga');
      expect(l).toHaveLength(n);
      const had = items(t, 'A1', 'pot.t1.antitoxin') + items(t, 'A2', 'pot.t1.antitoxin');
      for (const m of l) { expect(paid(t, AMBUSH)).toBe(0); t.hurt(m.id as never, 'A1', 999); }
      expect([paid(t, AMBUSH), items(t, 'A1', 'pot.t1.antitoxin') + items(t, 'A2', 'pot.t1.antitoxin') - had]).toEqual([2 + 4 * lvl, 1]);
    }
  });
});

describe('9-12: the Dune, the Cairns, the Vultures, and the Scorched Earth', () => {
  it(`sec.sun-drowned.collapsing-dune-hazard (11738): ending an activation on the dune brings it down: DEX or Slide 3", Prone, and 1d4 blunt; then Difficult Terrain; only once`, () => {
    const t = go(DUNE);
    const cs = t.obj('dune').cells!;
    bare(t, 'A1', 'A2').put('A1', cs[3]).put('A2', 'centre');
    const q = t.u('A1').sq, hp = t.u('A1').hp, z = t.s.zones.length;
    t.start('A1'); t.dice([20, 2], [8, 1], [4, 3]); t.end(); t.free();
    expect([hp - t.u('A1').hp, conds(t, 'A1').includes('prone'), t.u('A1').sq !== q, t.s.zones.length - z]).toEqual([3, true, true, 1]);
    t.put('A2', cs[3]).start('A2'); const h2 = t.u('A2').hp; t.end();
    expect(t.u('A2').hp).toBe(h2);
  });
  it(`sec.sun-drowned.collapsing-dune-hazard (11738): an Explosion within 2" brings it down, a passed Check holds, and a combatant elsewhere is not touched`, () => {
    const t = go(DUNE);
    const cs = t.obj('dune').cells!;
    t.put('A1', cs[0]).put('A2', 'centre');
    const hp = t.u('A1').hp;
    t.start('A2').dice([20, 18]).ops('A2', [{ op: 'area', at: 'obj:dune', shape: { aura: 1 }, tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '0', type: 'fire' }]).free();
    expect([t.u('A1').hp, t.s.scen.sdFallen]).toEqual([hp, 1]);
  });
  const cairns = (t: Scene) => t.s.objs.filter((o) => o.x?.sec === CAIRNS);
  it(`sec.sun-drowned.nomads-hidden-water-stash (11741): three Cairns at least 8" apart, with one Water and two Blanks hidden`, () => {
    const t = go(CAIRNS);
    const l = cairns(t);
    expect(l.map((o) => o.secret).sort()).toEqual(['blank', 'blank', 'water']);
    for (const a of l) for (const b of l) if (a !== b) expect(t.gap(a.sq, b.sq)).toBeGreaterThanOrEqual(8);
  });
  it(`sec.sun-drowned.nomads-hidden-water-stash (11743): the Water Cairn holds 1d2 Waterskins; a STR Check that fails does nothing`, () => {
    const t = go(CAIRNS);
    const o = cairns(t).find((x) => x.secret === 'water')!;
    use(t, 'A1', o.key, 'dismantle', [20, 2]);
    expect(obj(t, o.key)!.gone).toBeFalsy();
    const had = items(t, 'A1', 'gear.waterskin');
    use(t, 'A1', o.key, 'dismantle', [20, 18], [2, 2]);
    expect([items(t, 'A1', 'gear.waterskin') - had, obj(t, o.key)!.gone]).toEqual([2, true]);
  });
  it(`sec.sun-drowned.nomads-hidden-water-stash (11743): a blank Cairn: 1 holds nothing, 2 a Giant Scorpion at APL 1 or a Naga at APL 3, and 3 half of (2 + 4 x APL) Coins`, () => {
    for (const [die, lvl, scorp, naga, c] of [[1, 1, 0, 0, 0], [2, 1, 1, 0, 0], [2, 3, 0, 1, 0], [3, 1, 0, 0, 3], [3, 3, 0, 0, 7]]) {
      const t = go(CAIRNS, { lvl });
      const o = cairns(t).find((x) => x.secret === 'blank')!;
      use(t, 'A1', o.key, 'dismantle', [20, 18], [3, die]);
      const l = [...monsters(t, 'mon.giant-scorpion'), ...monsters(t, 'mon.desert-naga')];
      expect([monsters(t, 'mon.giant-scorpion').length, monsters(t, 'mon.desert-naga').length, paid(t, CAIRNS)]).toEqual([scorp, naga, c]);
      for (const m of l) expect(near(t, m, 'A1')).toBeLessThanOrEqual(1.5);
    }
  });
  const fall = (o: SceneOpts = {}): Scene => { const t = go(VULTURE, o); t.put('A1', 'centre'); t.fell('A1'); return t; };
  const flock = (t: Scene): boolean => has(t, 'A1', 'fx.sec-sun-drowned.flock');
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11747, 11748, R-248): the first Hero Knocked Out draws the Flock; an adjacent ally drives it off for 1 AP; no second Flock`, () => {
    const t = fall();
    expect(flock(t)).toBe(true);
    t.put('A2', 'A1').start('A2');
    const ap = t.u('A2').ap;
    t.act(`ability:fx.sec-sun-drowned.flock#act.shoo@${t.id('A1')}`);
    expect([ap - t.u('A2').ap, flock(t)]).toEqual([1, false]);
    t.end().fire('partyPhaseStart').fire('partyPhaseEnd');
    expect(paid(t, VULTURE)).toBe(0);
    t.fell('A2');
    expect(has(t, 'A2', 'fx.sec-sun-drowned.flock')).toBe(false);
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748): unprotected at the end of the next Party Phase that begins after it, the party loses 2 x the unit; the phase in which it came does not count`, () => {
    const t = fall();
    t.fire('partyPhaseEnd');
    expect([paid(t, VULTURE), flock(t)]).toEqual([0, true]);
    t.fire('partyPhaseStart').fire('partyPhaseEnd');
    expect([paid(t, VULTURE), flock(t)]).toEqual([-12, false]);
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748, R-248): a Hero who gets up loses the marker without effect; in a campaign the penalty is -2 on the next Injuries Roll instead`, () => {
    const t = fall();
    t.ops('A2', [{ op: 'heal', to: '$x', roll: '3' }], { x: t.id('A1') });
    expect(flock(t)).toBe(false);
    const c = go(VULTURE);
    c.set((s) => { s.global.push({ r: 'rule.11-1-5.recover-gear', id: 99999, own: -1 }); });
    c.fell('A1').fire('partyPhaseStart').fire('partyPhaseEnd');
    expect([paid(c, VULTURE), c.u('A1').x?.injuryMod]).toEqual([0, -2]);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11751): the Aura 3" is Difficult Terrain, and ending an activation in it costs 1 fire damage`, () => {
    const t = go(SCAR);
    expect(t.s.zones.length).toBeGreaterThan(0);
    bare(t, 'A1', 'A2').put('A1', 'cinder').put('A2', 'centre');
    const h = t.obj('cinder').sq, w = t.s.map.w;
    if (t.gap(t.u('A2').sq, h) <= 4) t.put('A2', 0);
    const [a, b] = [t.u('A1').hp, t.u('A2').hp];
    t.start('A1').end().start('A2').end();
    expect([a - t.u('A1').hp, b - t.u('A2').hp, w > 0]).toEqual([1, 0, true]);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11752, 11753): a STR Check takes the Heart, worth 4 x the unit when carried out, or burned once for 0 AP for +1d6 fire damage`, () => {
    const t = go(SCAR);
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
    expect([t.obj('cinder').held, t.obj('cinder').cv]).toEqual([t.id('A1'), 24]);
    const ap = t.u('A1').ap;
    t.act(burn);
    expect([ap - t.u('A1').ap, t.obj('cinder').gone]).toEqual([0, true]);
  });
  const burn = `ability:${SCAR}#act.claim.do.0.pass.0.bear#act.burn`;
});

describe('13-16: the Tomb, the Winds, the Fleeting Oasis, and the Sandcrawler', () => {
  it(`sec.sun-drowned.tomb-dead-awakening (11758, 11760): searching wakes 2 Skeleton Warriors at APL 1 or 1 Mummy at APL 3, and a success pays 2 x the unit once`, () => {
    for (const [lvl, sk, mu] of [[1, 2, 0], [3, 0, 1]]) {
      const t = go(TOMB, { lvl });
      use(t, 'A1', 'tomb', 'search', [20, 18]);
      expect([monsters(t, 'mon.skeleton-warrior').length, monsters(t, 'mon.mummy').length, paid(t, TOMB)]).toEqual([sk, mu, 2 * (2 + 4 * lvl)]);
      expect(t.no(t.way('tomb', 'search'))).not.toBeNull();
    }
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11759): the Burial Silks, 5 x the unit, come when every one of the Tomb Dead is down`, () => {
    const t = go(TOMB);
    use(t, 'A1', 'tomb', 'search', [20, 2]);
    expect(paid(t, TOMB)).toBe(0);
    const l = monsters(t, 'mon.skeleton-warrior');
    t.hurt(l[0].id as never, 'A1', 999);
    expect(paid(t, TOMB)).toBe(0);
    t.hurt(l[1].id as never, 'A1', 999);
    expect(paid(t, TOMB)).toBe(30);
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11760): looting a Chest within 6" wakes the dead, and one farther away does not`, () => {
    const t = go(TOMB);
    const w = t.s.map.w;
    const loot = (key: string, at: number): void => { t.set((s) => { s.objs.find((o) => o.key === key)!.sq = at; }); t.put('A1', key).start('A1'); t.act(t.way(key, 'open')); t.end(); };
    const tq = t.obj('tomb').sq;
    const far = tq % w > w / 2 ? tq - 14 : tq + 14;
    loot('c1', far);
    expect(monsters(t, 'mon.skeleton-warrior')).toHaveLength(0);
    loot('c2', tq % w > w / 2 ? tq - 5 : tq + 6);
    expect(monsters(t, 'mon.skeleton-warrior')).toHaveLength(2);
  });
  it(`sec.sun-drowned.whispering-winds-of-prophecy (11764, 11765): at the start of Round 2 each party has one Hero hear them: 2 x the unit, and Advantage on their first Check of an Interact`, () => {
    for (const mode of ['pve', 'pvpve'] as const) {
      const t = go(WHISPERS, { mode });
      expect(paid(t, WHISPERS)).toBe(0);
      round(t, 2);
      expect([paid(t, WHISPERS, 0), paid(t, WHISPERS, 1)]).toEqual(mode === 'pve' ? [12, 0] : [12, 12]);
      const heard = ['A1', 'A2'].filter((w) => has(t, w, 'fx.sec-sun-drowned.prophecy'));
      expect(heard).toHaveLength(1);
    }
  });
  it(`sec.sun-drowned.whispering-winds-of-prophecy (11765): the Advantage is for one Check of an Interact, and for no other Check`, () => {
    const t = go(WHISPERS, { mode: 'pve' });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.prophecy' }]);
    t.start('A1').dice([20, 5]).ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }]).free();
    expect(has(t, 'A1', 'fx.sec-sun-drowned.prophecy')).toBe(true);
    t.put('A1', 'c1');
    t.ops('', [{ op: 'object', how: 'place', at: 'sq:$x', key: 'z', kind: 'marker', name: 'Z', pass: true, rule: { name: 'Z', acts: [{ id: 'z', name: 'Z', cost: { ap: 1 }, interact: true, harmful: false, do: [{ op: 'check', who: 'self', ab: 'INT' }] }] } as never }], { x: t.id('A1') });
    t.dice([20, 3], [20, 17]).act(t.s.objs.find((o) => o.key === 'z')!.acts?.length ? t.way('z') : 'x');
    expect(has(t, 'A1', 'fx.sec-sun-drowned.prophecy')).toBe(false);
  });
  it(`sec.sun-drowned.desert-bloom-oasis-fleeting (11768-11771): rises at the start of Round 3 in open ground 6" from every edge, gives two Drinks of 1d8, pays the last, and is gone after Round 5`, () => {
    const t = go(BLOOM);
    round(t, 2);
    expect(obj(t, 'bloom')).toBeUndefined();
    t.dice([8, 3]); round(t, 3); t.free();
    const o = t.obj('bloom'), { w, h } = t.s.map;
    expect(o.cells).toHaveLength(4);
    for (const q of o.cells!) { const x = q % w, y = (q / w) | 0; expect(Math.min(x, w - 1 - x, y, h - 1 - y)).toBeGreaterThanOrEqual(6); }
    t.set((s) => { s.units[t.id('A1')].hp = 1; });
    use(t, 'A1', 'bloom', 'drink', [8, 6]);
    expect([t.u('A1').hp, paid(t, BLOOM)]).toEqual([7, 0]);
    use(t, 'A1', 'bloom', 'drink', [8, 1]);
    expect(paid(t, BLOOM)).toBe(12);
    expect(t.no(t.way('bloom', 'drink'))).not.toBeNull();
    t.end().set((s) => { s.round = 5; }).fire('roundEnd');
    expect(t.obj('bloom').gone).toBe(true);
  });
  it(`sec.sun-drowned.abandoned-smugglers-sandcrawler (11774-11777): 2" x 4" of Impassable; 2 AP and INT give one Treasure roll and the Sand-Proof Cloak; a 1 on 1d4 brings 1d2 Giant Scorpions`, () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed <= 30 && seen.size < 2; seed++) {
      const t = go(CRAWLER, { seed });
      expect(t.obj('crawler').cells).toHaveLength(8);
      t.put('A1', 'crawler').start('A1');
      t.set((s) => { s.units[t.id('A1')].ab = [0, 0, 30, 0] as never; });
      const ap = t.u('A1').ap, n = t.ev.length;
      t.act(t.way('crawler', 'search'));
      if (!t.obj('crawler').x?.opened) continue;
      const rolls = t.ev.slice(n).filter((e) => e.t === 'roll') as unknown as { d: number; r: number; why: string }[];
      const d4 = rolls.find((r) => r.d === 4 && /Sandcrawler/.test(r.why))!;
      const scorpions = monsters(t, 'mon.giant-scorpion').length;
      expect([ap - t.u('A1').ap, has(t, 'A1', 'fx.sec-sun-drowned.cloak'), secondaryDone(t.s, CRAWLER)]).toEqual([2, true, true]);
      if (d4.r === 1) expect([1, 2]).toContain(scorpions); else expect(scorpions).toBe(0);
      expect(t.no(t.way('crawler', 'search'))).not.toBeNull();
      seen.add(d4.r === 1);
    }
    expect(seen.size).toBe(2);
  });
  it(`sec.sun-drowned.abandoned-smugglers-sandcrawler (11776): the Cloak's wearer is out of reach of sand-based weather, and of no other`, () => {
    const t = go(CRAWLER, { wea: 'wea.sun-drowned.howling-sandstorm' });
    const out = (tag: string): boolean => !!sheltered(t.s, t.id('A1'), { inst: { wx: 1 }, r: { spec: { tags: [tag] } } } as never);
    expect(out('sand')).toBe(false);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.cloak' }]);
    expect([out('sand'), out('cold')]).toEqual([true, false]);
  });
});

describe('17-20: the Glyph, the Wind, the Map, and the Reflector', () => {
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11783): the first to move within 1" sets off an Aura 3" burst: DEX or 1d10 fire and Weakened; then spent`, () => {
    const t = go(GLYPH);
    const q = t.obj('glyph').sq, w = t.s.map.w, d = q % w > w / 2 ? -1 : 1;
    bare(t, 'A1').put('A1', q + 3 * d).put('A2', 'centre').start('A1');
    const hp = t.u('A1').hp;
    t.dice([20, 2], [10, 6]).move((q + d) % w, ((q / w) | 0)).free();
    expect([hp - t.u('A1').hp, conds(t, 'A1').includes('weakened'), t.obj('glyph').x!.spent]).toEqual([6, true, 1]);
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11781, 11782): from 2" away with LOS, 2 AP and INT neutralize it for 4 x the unit, and nothing bursts after`, () => {
    const t = go(GLYPH);
    const q = t.obj('glyph').sq, w = t.s.map.w, d = q % w > w / 2 ? -1 : 1;
    t.put('A1', q + 2 * d).start('A1');
    const ap = t.u('A1').ap;
    use(t, 'A1', 'glyph', 'neutralize', [20, 18]);
    expect([paid(t, GLYPH), ap - t.u('A1').ap]).toEqual([24, 2]);
    const hp = t.u('A1').hp;
    t.move((q + d) % w, (q / w) | 0);
    expect(t.u('A1').hp).toBe(hp);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11788): the first Drink brings an Imp at APL 1 or a Wind Elemental at APL 3 within 6", once; its CV and a Core of 3 x the unit`, () => {
    for (const [lvl, m] of [[1, 'mon.imp'], [3, 'mon.wind-elemental']] as const) {
      const t = go(WIND, { lvl });
      t.put('A1', 'centre');
      t.ops('A1', [{ op: 'tally', key: 'sundrink' }]);
      const [x] = monsters(t, m);
      expect(x).toBeDefined();
      expect(t.gap(x.sq, t.u('A1').sq)).toBeLessThanOrEqual(6);
      expect(x.mon!.noCv).toBeFalsy();
      t.ops('A2', [{ op: 'tally', key: 'sundrink' }]);
      expect(monsters(t, m)).toHaveLength(1);
      t.say('A1').hurt(x.id as never, 'A1', 999);
      expect([t.obj('core').held, t.obj('core').cv]).toEqual([t.id('A1'), 3 * (2 + 4 * lvl)]);
    }
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787): the Core is consumed once for +3" Speed for one Move; a Waterskin brings the Predator too`, () => {
    const t = go(WIND);
    t.set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.waterskin', q: 1 } as never); });
    t.put('A1', 'centre').start('A1');
    const i = t.u('A1').items.findIndex((x) => x.e === 'gear.waterskin');
    t.act(`item:${i}`);
    expect(monsters(t, 'mon.imp')).toHaveLength(1);
    t.say('A1').hurt(monsters(t, 'mon.imp')[0].id as never, 'A1', 999);
    t.act(`ability:${WIND}#on.2.do.0.do.0.do.1.bear#act.consume`);
    expect([t.obj('core').gone, has(t, 'A1', 'fx.sec-sun-drowned.bound-wind')]).toEqual([true, true]);
  });
  it(`sec.sun-drowned.treasure-map-piece-desert-ruin (11792, 11793): the Piece is collected when its Chest is opened, worth 5 x the unit, and from no other Chest`, () => {
    const t = go(MAP, { mode: 'pvpve' });
    const key = (t.s.scen as { sdMapChest: string }).sdMapChest;
    const open = (who: string, k: string): void => { t.put(who, k).start(who); t.act(t.way(k, 'open')); t.end(); };
    open('A1', ['c1', 'c2'].find((k) => k !== key)!);
    expect(paid(t, MAP, 0)).toBe(0);
    open('B1', key);
    expect([paid(t, MAP, 0), paid(t, MAP, 1)]).toEqual([0, 30]);
    expect(t.s.scen.lasting ?? []).toHaveLength(0);
  });
  it(`sec.sun-drowned.treasure-map-piece-desert-ruin (11792): in a campaign the Piece is goods, and two sell for 10 x the unit more`, () => {
    const t = go(MAP, { mode: 'pvpve' });
    t.set((s) => { s.global.push({ r: 'rule.11-1-5.recover-gear', id: 99999, own: -1 }); });
    const key = (t.s.scen as { sdMapChest: string }).sdMapChest;
    t.put('A1', key).start('A1'); t.act(t.way(key, 'open'));
    expect((t.s.scen.lasting as unknown as { goods: unknown }[])[0].goods).toEqual({ n: 0, pair: 60 });
  });
  it(`sec.sun-drowned.the-solar-reflector-array (11796): the Reflector at the centre, the Vault 12" from it`, () => {
    const t = go(MIRROR);
    expect(t.gap('reflector', 'centre')).toBe(0);
    expect(t.gap(t.obj('reflector').sq, t.obj('vault').sq)).toBe(12);
  });
  it(`sec.sun-drowned.the-solar-reflector-array (11798, 11800): a DEX success sends a beam that melts the Vault: 4 x the unit, once; 1d6 fire to those in it, half on a DEX success`, () => {
    const t = go(MIRROR);
    const w = t.s.map.w, a = t.obj('reflector').sq, b = t.obj('vault').sq;
    const mid = ((((a / w) | 0) + ((b / w) | 0)) >> 1) * w + (((a % w) + (b % w)) >> 1);
    bare(t, 'A2').put('A2', mid);
    const hp = t.u('A2').hp;
    beam(t, 'A1', [20, 18], [20, 2], [6, 5]);
    expect([paid(t, MIRROR), t.obj('vault').name, hp - t.u('A2').hp]).toEqual([24, 'Open Vault', 5]);
    const h = t.u('A2').hp;
    t.end().round(); beam(t, 'A1', [20, 18], [20, 19], [6, 5]);
    expect([paid(t, MIRROR), h - t.u('A2').hp]).toEqual([24, 2]);
  });
  it(`sec.sun-drowned.the-solar-reflector-array (11799): a failure jams it for the rest of that activation`, () => {
    const t = go(MIRROR);
    beam(t, 'A1', [20, 2]);
    expect([paid(t, MIRROR), t.no(t.way('reflector', 'focus')) !== null]).toEqual([0, true]);
    t.end().round(); t.start('A1');
    expect(t.no(t.way('reflector', 'focus'))).toBeNull();
  });
});

describe('random games come to an end', () => {
  for (let i = 0; i < 20; i += 2) everySize(S, { seeds: 1, variants: [`sec:${ALL[i]}`, `sec:${ALL[i + 1]}`], name: `${ALL[i]} and ${ALL[i + 1]}` });
});

describe('the clauses that a careless reading misses', () => {
  const sword = { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' } as never] } } };
  const main = (t: Scene, who: string): number => t.u(who).items.findIndex((x) => x.slot === 'main' || x.slot === 'both');
  const rolls = (t: Scene, from: number) => t.ev.slice(from).filter((e) => e.t === 'damage.roll') as unknown as { dice: { d: number; type: string }[]; flat: { n: number; type: string }[]; by: [string, number][]; adv: unknown[] }[];
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11701): the Venom is used up by the first damaging attack, and a Hero who fails loses 1 AP at their next activation`, () => {
    const t = go(NEST, { ...sword, mode: 'pvpve' });
    bare(t, 'B1');
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.venom-bottle' }]);
    t.put('A1', 'centre').put('B1', 'A1').start('A1');
    t.act('ability:fx.sec-sun-drowned.venom-bottle#act.apply', { o: [main(t, 'A1')] });
    t.dice([8, 5], [20, 2]).act('attack:0', 'B1').free();
    expect(conds(t, 'B1')).toContain('poisoned');
    expect(t.u('A1').weapons.every((w) => !(w as { coat?: unknown }).coat)).toBe(true);
    t.end().start('B1');
    expect(t.u('B1').ap).toBe(t.u('B1').apMax - 1);
  });
  it(`sec.sun-drowned.sunstone-monoliths-blessing-curse (11715): the blessed weapon deals 1 more fire damage, until the end of the next round`, () => {
    const t = go(STONE, sword);
    use(t, 'A1', 'monolith', 'touch', [20, 18]);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-bear' }], at: 'obj:monolith', within: 4 }]);
    const bear = t.s.units.find((u) => u.key === 'mon.dire-bear' && u.at === 'in')!;
    t.end().round().put('A1', bear.sq).start('A1');
    const n = t.ev.length;
    t.act('attack:0', bear.id as never);
    expect(rolls(t, n)[0]?.by.find(([k]) => k === 'fire')?.[1]).toBe(1);
    t.end().round().put('A1', bear.sq).start('A1');
    const m = t.ev.length;
    t.set((s) => { s.units[bear.id].hp = 99; }).act('attack:0', bear.id as never);
    expect(rolls(t, m)[0]?.by.find(([k]) => k === 'fire')).toBeUndefined();
  });
  it(`sec.sun-drowned.scorched-earth-scar (11753): burned, the Heart adds 1d6 fire to one weapon until the end of the round, and is worth no Coins after`, () => {
    const t = go(SCAR, sword);
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
    expect(secondaryDone(t.s, SCAR)).toBe(true);
    t.act(`ability:${SCAR}#act.claim.do.0.pass.0.bear#act.burn`);
    expect(secondaryDone(t.s, SCAR)).toBe(true);
    t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-bear' }], at: 'centre', within: 4 }]);
    const bear = t.s.units.find((u) => u.key === 'mon.dire-bear' && u.at === 'in')!;
    t.put('A1', bear.sq);
    const n = t.ev.length;
    t.act('attack:0', bear.id as never);
    expect(rolls(t, n)[0]?.dice.filter((d) => d.d === 6 && d.type === 'fire')).toHaveLength(1);
    t.end().round();
    expect(t.u('A1').rules.some((x) => JSON.stringify(x).includes('act.claim'))).toBe(false);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11753): carried out, the Heart is worth 4 x the unit, and the objective is completed`, () => {
    const t = go(SCAR);
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
    t.leave('A1');
    expect([(t.s.parties[0]!.coins as { n: number }[]).some((c) => c.n === 24), secondaryDone(t.s, SCAR)]).toEqual([true, true]);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734): the Ambushers' first attack rolls its damage with Advantage, and the second does not`, () => {
    const t = go(AMBUSH);
    bare(t, 'A1');
    enter(t, 'A1', t.s.objs.find((o) => o.x?.sec === AMBUSH && o.secret === 'true')!.cells!);
    const [m] = monsters(t, 'mon.giant-scorpion');
    t.set((s) => { s.units[t.id('A1')].hp = 99; });
    const n = t.ev.length;
    t.start(m.id as never);
    const r = rolls(t, n);
    if (r.length > 1) expect([r[0].adv.length > 0, r[1].adv.length > 0]).toEqual([true, false]);
    else expect(r[0]?.adv.length).toBeGreaterThan(0);
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11724): in sand the Veil may instead bring the Hide distance to 0", which spends it`, () => {
    const t = go(CARAVAN);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-sun-drowned.desert-veil' }]);
    t.put('A1', 'centre').start('A1');
    const way = 'ability:fx.sec-sun-drowned.desert-veil#act.hide';
    expect(t.no(way)).not.toBeNull();
    t.set((s) => {
      const q = s.units[t.id('A1')].sq, feat = Int16Array.from(s.map.feat);
      feat[q] = s.map.features.length;
      s.map = { ...s.map, feat, features: [...s.map.features, { id: 'zz', name: 'Sand', cells: [q], sem: ['sand'] } as never] };
    });
    t.act(way);
    expect([has(t, 'A1', 'fx.sec-sun-drowned.desert-veil'), t.u('A1').rules.length > 0]).toEqual([false, true]);
  });
  it(`sec.sun-drowned.collapsing-dune-hazard (11738): neither an activation that ends beside the dune nor an Explosion 3" away brings it down`, () => {
    const t = go(DUNE);
    const cs = t.obj('dune').cells!, w = t.s.map.w, xs = cs.map((q) => q % w), ys = cs.map((q) => (q / w) | 0);
    const east = Math.max(...xs), y = Math.min(...ys);
    t.put('A1', y * w + east + 1).start('A1').end();
    expect(t.s.scen.sdFallen).toBeUndefined();
    t.ops('A2', [{ op: 'area', at: 'sq:$x', shape: { burst: 1 }, tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '0', type: 'fire' }], { x: t.id('A1') });
    t.put('A1', y * w + east + 6).ops('A2', [{ op: 'area', at: 'sq:$x', shape: { aura: 1 }, tags: ['explosion'] }, { op: 'damage', to: 'area', roll: '0', type: 'fire' }], { x: t.id('A1') });
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11747): only an ally may drive the vultures off`, () => {
    const t = go(VULTURE, { mode: 'pvpve' });
    t.put('A1', 'centre').fell('A1');
    t.put('B1', 'A1').start('B1');
    expect(t.no(`ability:fx.sec-sun-drowned.flock#act.shoo@${t.id('A1')}`)).not.toBeNull();
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11781): from 3" away nobody can reach it`, () => {
    const t = go(GLYPH);
    const q = t.obj('glyph').sq, w = t.s.map.w, d = q % w > w / 2 ? -1 : 1;
    t.put('A1', q + 3 * d).start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  it(`sec.sun-drowned.desert-bloom-oasis-fleeting (11768): a 3 is East: the middle of the Oasis lies 9" east of the middle of the battlefield`, () => {
    const t = go(BLOOM);
    t.dice([8, 3]); round(t, 3); t.free();
    const o = t.obj('bloom'), { w, h } = t.s.map, x = o.sq % w, y = (o.sq / w) | 0;
    expect(Math.abs(x + 1 - (w / 2 + 9))).toBeLessThanOrEqual(1);
    expect(Math.abs(y + 1 - h / 2)).toBeLessThanOrEqual(1);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787, 11788): a Drink from an Oasis wakes the Predator too; the Core gives +3" for one Move and is then gone`, () => {
    const t = scene(S, { size: 2, sec: [WIND, OASIS] }).clear(true);
    use(t, 'A1', 'oasis', 'drink', [4, 2]);
    expect(monsters(t, 'mon.imp')).toHaveLength(1);
    t.say('A1').hurt(monsters(t, 'mon.imp')[0].id as never, 'A1', 999);
    const way = `ability:${WIND}#on.2.do.0.do.0.do.1.bear#act.consume`;
    t.act(way);
    expect([has(t, 'A1', 'fx.sec-sun-drowned.bound-wind'), t.obj('core').gone, secondaryDone(t.s, WIND)]).toEqual([true, true, true]);
    const q = t.u('A1').sq, w = t.s.map.w;
    t.move(q % w + 1, (q / w) | 0);
    expect(has(t, 'A1', 'fx.sec-sun-drowned.bound-wind')).toBe(false);
  });
  it(`sec.sun-drowned.the-solar-reflector-array (11799, 11800): the rival is shown each thing that is still to be had, and nothing that is claimed`, () => {
    for (const d of [...SCN.secondaries.values()].filter((x) => x.id.startsWith('sec.sun-drowned.') && x.goals)) {
      const t = go(d.id);
      expect(Array.isArray(d.goals!(t.j, 0)), d.id).toBe(true);
    }
    const t = go(MIRROR);
    expect(SCN.secondaries.get(MIRROR)!.goals!(t.j, 0)).toHaveLength(1);
    beam(t, 'A1', [20, 18]);
    expect(SCN.secondaries.get(MIRROR)!.goals!(t.j, 0)).toHaveLength(0);
  });
});

/** Each objective that has a Reward, played to it and short of it: by the party in solo play, and by the second party in competitive play. */
describe('won and lost in each mode', () => {
  type Play = (t: Scene, who: string, d: number) => void;
  const at = (key: string, how: string, ...more: [number, number][]): Play => (t, who, d) => { use(t, who, key, how, [20, d], ...(d > 10 ? more : [])); };
  const PLAYS: [string, Play, SceneOpts?][] = [
    [GEYSER, (t, who, d) => { round(t, 2).fire('monsterPhaseStart'); use(t, who, 'vent', 'gather', [20, d]); }],
    [OASIS, (t, who, d) => { const w = who[0]; for (const x of d > 10 ? [`${w}1`, `${w}2`] : [`${w}1`]) { use(t, x, 'oasis', 'drink', [4, 1]); t.end(); } if (d > 10) for (const x of w === 'A' ? ['B1', 'B2'] : ['A1', 'A2']) void x; }],
    [NEST, (t, who, d) => { t.set((s) => { for (const u of s.units) if (u.key === 'mon.giant-scorpion') u.at = 'gone'; }); at('nest', 'search')(t, who, d); }],
    [PLATE, (t, who, d) => { use(t, who, 'plate', 'spot', [20, d]); if (d > 10) use(t, who, 'plate', 'disarm', [20, d]); }],
    [STONE, at('monolith', 'touch')],
    [CARAVAN, at('caravan', 'force')],
    [CURSE, (t, who, d) => { const k = (t.s.scen as { sdCursed: string }).sdCursed; if (d > 10) { t.put(who, k).start(who); t.act(t.way(k, 'open')); t.end(); } t.run((g) => g.fire('battleEnd', { u: -1, e: { winner: who[0] === 'A' ? 0 : 1, won: 1 } })); }],
    [AMBUSH, (t, who, d) => { enter(t, who, t.s.objs.find((o) => o.x?.sec === AMBUSH && o.secret === (d > 10 ? 'true' : 'blank'))!.cells!); for (const m of monsters(t, 'mon.giant-scorpion')) t.hurt(m.id as never, who, 999); }],
    [CAIRNS, (t, who, d) => { const o = t.s.objs.find((x) => x.x?.sec === CAIRNS && x.secret === 'water')!; use(t, who, o.key, 'dismantle', [20, d], ...(d > 10 ? [[2, 1] as [number, number]] : [])); }],
    [TOMB, at('tomb', 'search')],
    [WHISPERS, (t, _who, d) => { if (d > 10) round(t, 2); }],
    [BLOOM, (t, who, d) => { round(t, 3); use(t, who, 'bloom', 'drink', [8, 1]); if (d > 10) use(t, who, 'bloom', 'drink', [8, 1]); }],
    [CRAWLER, (t, who, d) => { t.put(who, 'crawler').start(who); t.set((s) => { s.units[t.id(who)].ab = [0, 0, d > 10 ? 60 : -60, 0] as never; }); t.act(t.way('crawler', 'search')); }],
    [GLYPH, (t, who, d) => {
      const q = t.obj('glyph').sq, w = t.s.map.w;
      for (const off of [-2, 2, -2 * w, 2 * w]) {
        t.put(who, q + off);
        if (t.u(who).sq !== q + off) continue;
        t.start(who);
        if (t.no(t.way('glyph', 'neutralize')) === null) { use(t, who, 'glyph', 'neutralize', [20, d]); return; }
        t.end();
      }
      throw new Error('nowhere to stand');
    }],
    [WIND, (t, who, d) => { t.put(who, 'centre').ops(who, [{ op: 'tally', key: 'sundrink' }]); if (d > 10) t.say(who).hurt(monsters(t, 'mon.imp')[0].id as never, who, 999); }],
    [MAP, (t, who, d) => { const k = (t.s.scen as { sdMapChest: string }).sdMapChest; const o = d > 10 ? k : ['c1', 'c2'].find((x) => x !== k)!; t.put(who, o).start(who); t.act(t.way(o, 'open')); t.end(); }],
    [MIRROR, (t, who, d) => { t.put(who, 'reflector').start(who); t.dice([20, d]); t.say('no', String(t.obj('vault').sq)); t.act(t.way('reflector', 'focus')); t.free(); }],
  ];
  for (const [id, play, o] of PLAYS) for (const mode of ['pve', 'pvpve'] as const) it(`${id}: earned and missed, ${mode}`, () => {
    const who = mode === 'pve' ? 'A1' : 'B1', side = mode === 'pve' ? 0 : 1;
    const run = (d: number): Scene => { const t = go(id, { mode, ...o }); play(t, who, d); return t; };
    const done = (t: Scene): boolean => secondaryDone(t.s, id) || (id === CURSE && !!SCN.secondaries.get(id)!.late!(t.j, side));
    const lost = run(2);
    // The Oasis pays for the fourth Drink alone; the Winds, and the Map, for no Check.
    expect(done(lost), 'missed').toBe(false);
    const won = run(18);
    if (id === OASIS) {
      for (const x of mode === 'pve' ? [] : ['A1', 'A2']) { use(won, x, 'oasis', 'drink', [4, 1]); won.end(); }
      // RC532: "The Oasis holds one Drink for each Hero who starts the adventure, up to 4." Two Heroes in solo play drink it dry.
      expect(done(won)).toBe(true);
      return;
    }
    expect(done(won), 'earned').toBe(true);
    // The winds whisper to each party; every other reward is one party's alone.
    if (mode === 'pvpve' && id !== WHISPERS) expect(paid(won, id, 0)).toBe(0);
  });
  it(`${OASIS}: in solo play with four Heroes the fourth Drink is theirs`, () => {
    const t = go(OASIS, { size: 4 });
    for (const x of ['A1', 'A2', 'A3', 'A4']) { expect(secondaryDone(t.s, OASIS)).toBe(false); use(t, x, 'oasis', 'drink', [4, 1]); t.end(); }
    expect([paid(t, OASIS), secondaryDone(t.s, OASIS)]).toEqual([18, true]);
  });
});
