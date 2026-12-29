// Audit of the entries that RC531 changed, list 01: the adventure layer (section 10), the Swarm clock, four Monsters, five Talents,
// The Iron-Vein Vault, two Druidic Rituals, Sanctuary, and Biting Wind Chill. Every expected number is worked out from the RC531 text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, table, type Table, type Who } from '../kit.ts';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { controls } from '../../src/engine/object.ts';
import { on, view } from '../../src/engine/space.ts';
import type { Op } from '../../src/engine/types.ts';
import { parts, spots } from '../../src/scenarios/placing.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { sees } from '../../src/monsters/sight.ts';
import { chooseGround } from '../../src/scenarios/choose.ts';
import { distHalf } from '../../src/engine/geom.ts';

beforeAll(async () => { await load(); });

let n = 0;
/** Runs these ops with `by` as `self`. */
const run = (t: Table, by: string, ops: Op[], names: Record<string, unknown> = {}): Table => {
  const k = `fx.rc531-01.t${n++}`, u = t.id(by);
  C.addProg(`${k}#do`, k, ops);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] } as never));
};

describe('the Swarm clock', () => {
  const end = (t: Scene, r: number): Scene => t.set((s) => { s.round = r; }).fire('roundEnd') as Scene;
  it('clock.swarm (14901): the Resting Group that wakes is chosen by Random Determination, and either one may be', () => {
    const woke = new Set<number>();
    for (const face of [1, 2]) {
      const t = scene('scn.sun-drowned-5', { size: 2 }).free() as Scene, stone = t.u('colossus').group;
      const live = t.s.groups.filter((g) => g.n !== stone && g.units.some((i) => on(t.s.units[i])));
      t.set((s) => { for (const g of live) s.groups[g.n - 1].awake = false; });
      if (live.length < 2) continue;
      t.dice([live.length, face, 'Swarm']); end(t, 3);
      const l = t.evs('clock') as unknown as { group: number; k: string }[];
      expect(l.filter((x) => x.k === 'wakes').map((x) => x.group)).toEqual([live[face - 1].n]);
      expect(t.left).toBe(0);
      woke.add(l[0].group);
    }
    expect(woke.size).toBe(2);
  });
});

describe('10.1: preparation', () => {
  it('rule.10-1.preparation-steps (11213): no marker may cut off part of the battlefield, and none stands on another', () => {
    const t = scene('scn.greenmark-1', { mode: 'pve', size: 2 }).clear(true) as Scene, { w, h } = t.s.map;
    // A whole row, edge to edge, parts the battlefield; one square of open ground does not.
    const row = Array.from({ length: w }, (_, x) => 17 * w + x);
    expect(parts(t.s, row)).toBe(true);
    const open = [...t.s.map.type.keys()].find((q) => q % w > 3 && q % w < w - 4 && q > 3 * w && q < (h - 4) * w && [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1].every((d) => t.s.map.type[q + d] === 0 && !t.s.map.tags[q + d]))!;
    expect(parts(t.s, [open])).toBe(false);
    // No new marker on a square that an object already holds.
    const held = t.s.objs.filter((o) => o.sq >= 0).map((o) => o.sq);
    expect(held.length).toBeGreaterThan(0);
    const free = spots(t.s, {});
    expect(held.some((q) => free.includes(q))).toBe(false);
  });
});

describe('10.1.1 and the field reference', () => {
  it('rule.10-1-1 (11225): what the parties have not both agreed on is rolled, 1d6 for the Climate and 1d6 for the Core Scenario', () => {
    const asked: string[] = [];
    const g = chooseGround((d, why) => { asked.push(`${d}:${why}`); return 2; });
    expect(asked).toEqual(['6:Climate', '6:Core Scenario']);
    expect([g.climateRoll, g.roll]).toEqual([2, 2]);
    // An agreed Climate leaves only the Core Scenario to roll.
    asked.length = 0; chooseGround((d, why) => { asked.push(`${d}:${why}`); return 1; }, { climate: g.climate });
    expect(asked).toEqual(['6:Core Scenario']);
  });
  it('rule.10.scenario-scaling-field-reference (11170): "near" is within 3": Group 1 of the Gemstone Mine stands near one Gemstone Vein (13210)', () => {
    for (const size of [1, 2, 3, 4]) for (const mode of ['pve', 'pvpve'] as const) {
      const t = scene('scn.undermarches-3', { size, mode }) as Scene, w = t.s.map.w;
      const veins = t.s.objs.filter((o) => o.kind === 'vein' && o.sq >= 0).map((o) => o.sq);
      const l = t.s.groups[0].units.map((i) => t.s.units[i]).filter((u) => u.at === 'in');
      expect(l.length).toBeGreaterThan(0);
      for (const u of l) expect(Math.min(...veins.map((q) => distHalf(w, u.sq, u.sz, q, 1)))).toBeLessThanOrEqual(6);
    }
  });
});

describe('10: the general rules', () => {
  it('rule.10.contesting-objectives (11120): a Knocked Out Hero beside an objective neither controls nor contests it', () => {
    const t = scene('scn.ashlands-6', { lvl: 2, mode: 'pvpve', size: 2, variants: ['role:Sealers,Openers'] }).clear(true) as Scene;
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; for (const k of ['A2', 'B1', 'B2']) s.units[t.id(k)].at = 'reserve'; });
    t.put('A1', 'bp2');
    expect(controls(t.s, 'bp2', 1)).toBe(0);
    t.set((s) => { s.units[t.id('A1')].hp = 0; });
    expect(controls(t.s, 'bp2', 1)).toBe(-1);
  });
  it('rule.10.defeated-heroes (11112): the end is judged after the Injuries Roll, so a last Hero whom it returns to their feet keeps the party in', () => {
    // 1842: Injuries Roll 17 returns to 1 HP; 7 (Cracked Skull) leaves the Hero Knocked Out.
    const up = scene('scn.greenmark-1', { mode: 'pve', size: 1 }).clear(true) as Scene;
    up.dice([20, 17]).hurt('A1', '', 999);
    expect([up.u('A1').hp, !!up.s.over]).toEqual([1, false]);
    const down = scene('scn.greenmark-1', { mode: 'pve', size: 1 }).clear(true) as Scene;
    down.dice([20, 7]).hurt('A1', '', 999).judge();
    expect([down.u('A1').hp, !!down.s.over]).toEqual([0, true]);
  });
  it('rule.10.escorted-npcs (11126): an area that affects each enemy leaves the Lost Child alone, and one that affects each combatant does not', () => {
    const t = scene('scn.greenmark-1', { size: 2, sec: 'sec.greenmark.lost-childs-trail' }).clear(true) as Scene;
    t.ops('', [{ op: 'custom', fn: 'child' } as Op]);
    const kid = () => t.s.units.find((u) => u.x?.key === 'child')!;
    t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sq = kid().sq + 1; });
    t.ops('boar', [{ op: 'area', at: '$x', shape: { burst: 1 }, hits: 'enemy' }, { op: 'damage', to: 'area', roll: '2', type: 'fire' }] as never, { x: kid().id });
    expect(kid().hp).toBe(3);
    // A Hero's area that affects each enemy leaves the Child alone too. The engine counts a scenario NPC as an enemy for `hits: 'enemy'` (relation in target.ts and lands.ts).
    t.ops('A1', [{ op: 'area', at: '$x', shape: { burst: 1 }, hits: 'enemy' }, { op: 'damage', to: 'area', roll: '2', type: 'fire' }] as never, { x: kid().id });
    expect(kid().hp).toBe(3);
    t.ops('boar', [{ op: 'area', at: '$x', shape: { burst: 1 }, hits: 'any' }, { op: 'damage', to: 'area', roll: '2', type: 'fire' }] as never, { x: kid().id });
    expect(kid().hp).toBe(1);
  });
  it('rule.10.escorted-npcs (11126): the area rule leaves ordinary targeting alone, so a Hero may still choose the Child as the target of an attack', () => {
    const t = scene('scn.greenmark-1', { size: 2, sec: 'sec.greenmark.lost-childs-trail' }).clear(true) as Scene;
    t.ops('', [{ op: 'custom', fn: 'child' } as Op]);
    const kid = t.s.units.find((u) => u.x?.key === 'child')!;
    t.set((s) => { const u = s.units[t.id('A1')]; u.sq = kid.sq + 1; u.at = 'in'; u.ap = u.apMax; u.acted = false; }).start('A1');
    expect(t.no('attack:0', kid.id as never)).toBeNull();
  });
  it('rule.10 (11122): any combatant may attack a scenario object with HP: a Sealer may attack a Binding Point, whose heading names the Openers', () => {
    const t = scene('scn.ashlands-6', { lvl: 2, mode: 'pvpve', size: 2, variants: ['role:Sealers,Openers'] }).clear() as Scene;
    t.put('A1', 'bp1').set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).start('A1');
    const body = t.obj('bp1').body![0];
    expect(t.no('attack:0', body as never)).toBeNull();
  });
  it('rule.10.scenario-reward-items (11130): a reward stays with the Hero who gained it, even when they are Knocked Out, and is no object to drop or pass', () => {
    const r = 'fx.rc531-01.token';
    if (!C.rules.has(r)) C.addRule(r, r, { name: 'Token', mods: [{ q: 'av', v: 1 }] });
    const t = scene('scn.greenmark-1', { mode: 'pve', size: 2 }).clear(true) as Scene, objs = t.s.objs.length;
    t.ops('A1', [{ op: 'grant', to: 'self', rule: r, until: 'adventure' }]);
    t.dice([20, 7]).hurt('A1', '', 999);
    expect([t.u('A1').hp, t.u('A1').rules.some((x) => x.r === r), t.u('A2').rules.some((x) => x.r === r), t.s.objs.length]).toEqual([0, true, false, objs]);
  });
});

describe('Monsters', () => {
  it('mon.deep-elf-priest.umbral-veil (8952): a Light Source in the Veil ends its LOS block where it removes the Darkness (RC532 8951)', () => {
    const LAMP = 'fx.rc531-01.lamp';
    if (!C.rules.has(LAMP)) C.addRule(LAMP, LAMP, { name: 'Lamp', mods: [{ q: 'light', v: 6 }] });
    // As the closer's test: the Priest lays the Veil round A, and B looks at the Priest across it. A carries a light.
    const t = table({ rows: ['', '', '', '', 'B.....A..........P'], who: { B: { plain: [0, 0, 0, 0], hp: 60 }, A: { plain: [0, 0, 0, 0], hp: 60, rules: [LAMP] }, P: { m: 'mon.deep-elf-priest' } }, seed: 2 }).start('P');
    // RC532 8951: "A Light Source ends this wherever it removes the Darkness", and this one reaches all of it.
    expect([t.evs('zone').map((e) => e.name), t.s.zones.length]).toEqual([['Umbral Veil'], 0]);
    expect(view(t.s, t.u('B'), t.u('P'), 999, true).ok).toBe(true);
  });
});

describe('Talents', () => {
  const pc = (talents: string[], items = ['wpn.shortbow']): Who => ({ plain: [0, 2, 0, 0], ap: 9, hp: 60, luck: 0, rec: { items: items.map((e) => ({ e, q: 1 })), talents } as never });
  it('tal.ranger.monster-hunter (2982): only a Beast of the Group ends the indifference: a shot at the Goblin beside the Wolf does not', () => {
    const t = table({ rows: ['A...W', '....G'], who: { A: pc(['tal.ranger.monster-hunter']), W: { m: 'mon.dire-wolf' }, G: { m: 'mon.basic.goblin' } } }).start('A');
    expect(t.u('W').group).toBe(t.u('G').group);
    expect([sees(t.s, t.u('W'), t.u('A')), sees(t.s, t.u('G'), t.u('A'))]).toEqual([false, true]);
    t.free().dice([6, 4], [6, 4]).act('attack:0', 'G');
    expect(sees(t.s, t.u('W'), t.u('A'))).toBe(false);
    t.free().dice([6, 4], [6, 4]).act('attack:0', 'W');
    expect(sees(t.s, t.u('W'), t.u('A'))).toBe(true);
  });
  it("tal.ranger.predators-patience (2995): \"each of your activations\": a ranged attack that another's activation grants gets no 1d8", () => {
    const t = table({ rows: ['A...B', 'C....'], who: { A: pc(['tal.ranger.predators-patience']), B: { plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0 }, C: { plain: [0, 0, 0, 0], hp: 20, luck: 0 } } }).start('C');
    // Shortbow 1d6 + DEX 2: 4 + 2 = 6, without the 1d8.
    t.dice([6, 4]);
    run(t, 'A', [{ op: 'attack', who: 'self', at: '$b', how: 'ranged', free: true } as Op], { b: t.id('B') });
    expect([60 - t.u('B').hp, t.left]).toEqual([6, 0]);
    // In A's own activation it does: 4 + 2 + 5.
    t.end().start('A').free().dice([6, 4], [8, 5]).act('attack:0', 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([6 + 11, 0]);
  });
  it('tal.cleric.miracle-worker (3031): "each of your activations": a Prayer cast in an ally\'s activation costs its printed 2 AP', () => {
    // 6095: Purify [2 AP, 1 NRG]. A casts it when C's activation makes them; in A's own activation it costs 1.
    const cleric: Who = { plain: [0, 0, 0, 2], ap: 9, nrg: 9, hp: 60, luck: 0, rec: { talents: ['tal.cleric.miracle-worker'], powers: ['pow.divine.purify'] } as never };
    const t = table({ rows: ['A.C', '...'], who: { A: cleric, C: { plain: [0, 0, 0, 0], hp: 20, luck: 0 } } }).start('C');
    const ap = t.u('A').ap;
    t.say('C').dice([20, 15]);
    run(t, 'A', [{ op: 'cast', p: "'pow.divine.purify'" } as Op]);
    expect([ap - t.u('A').ap, t.left]).toEqual([2, 0]);
    t.end().start('A');
    const own = t.u('A').ap;
    t.dice([20, 15]).act('power:pow.divine.purify', 'C');
    expect(own - t.u('A').ap).toBe(1);
  });
});

describe('Powers', () => {
  it('pow.divine.sanctuary (6071): a failed SPI Check drops only the warded ally from a Sweep, and the other target is still hit', () => {
    const priest: Who = { plain: [0, 0, 0, 2], ap: 9, nrg: 9, hp: 40, luck: 0, rec: { powers: ['pow.divine.sanctuary'] } as never };
    const flail: Who = { plain: [3, 0, 0, 0], ap: 9, hp: 40, luck: 0, side: 1, rec: { items: [{ e: 'wpn.flail', q: 1 }] } as never };
    const pal: Who = { plain: [0, 0, 0, 0], hp: 40, luck: 0 };
    const t = table({ rows: ['.BCD..', '......', 'A.....'], who: { A: priest, B: pal, C: flail, D: pal } }).start('A').dice([20, 15]).act('power:pow.divine.sanctuary', 'B').end().start('C');
    // SPI 0 and 11 fails; the Sweep has Disadvantage (7.7): 5 and 2 keep 2, + STR 3 = 5 for D.
    t.dice([20, 11], [8, 5], [8, 2]).act('attack:0', { opts: ['sweep'] } as never);
    expect([40 - t.u('B').hp, 40 - t.u('D').hp, t.left]).toEqual([0, 5, 0]);
  });
});

describe('Weather', () => {
  it('wea.pale-city.biting-wind-chill (12082): a Push onto Slippery Terrain that is wet stone, not ice, snow, or frost, gets no 1" more', () => {
    const SHOVE = 'fx.rc531-01.shove';
    if (!C.rules.has(SHOVE)) C.addRule(SHOVE, SHOVE, { name: 'Shove', acts: [{ id: 'shove', name: 'Shove', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'push', to: 'tgt', d: 1 }, { op: 'cond', to: 'tgt', c: 'prone' }] }] });
    const go = (add: string[]): number => {
      const t = table({ rows: ['BA......'], who: { A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 0, 0], side: 1, rules: [SHOVE] } } });
      t.set((s) => { for (const r of SCN.weathers.get('wea.pale-city.biting-wind-chill')!.rules ?? []) s.global.push({ r, id: 900 + s.global.length, own: -1, wx: 1 } as never); });
      t.run((g) => g.fire('battleStart', { u: -1 }));
      run(t, 'B', [{ op: 'terrain', at: 'map', add } as Op]);
      t.say('East').start('B').act(`ability:${SHOVE}#act.shove`, 'A');
      return t.u('A').sq;
    };
    // 881, 882: natural Slippery Terrain is ice; wet stone is Slippery Terrain alone. 1" of Push, then 2" of the Slippery Slide (2.9.5), and on ice 1" of the wind.
    expect([go(['natural', 'slippery']), go(['slippery'])]).toEqual([5, 4]);
  });
});

