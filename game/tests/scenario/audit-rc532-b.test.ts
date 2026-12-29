// The audit of RC532 for the scenarios, Secondary Objectives, campaign, and core rules 5. Every expected value is worked out by hand from the quoted sentence.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { openCampaign } from '../../src/campaign/index.ts';
import { EXITS } from '../../src/engine/move.ts';
import { stand } from '../../src/engine/setup.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { addCond } from '../../src/engine/unit.ts';
import type { RuleSpec, Unit } from '../../src/engine/types.ts';

beforeAll(async () => {
  await load('scn-mire-3', 'sec-undermarches', 'sec-pale-city', 'sec-sun-drowned', 'sec-ashlands', 'scn-greenmark-1', 'scn-ashlands-1', 'scn-undermarches-1', 'scn-undermarches-3', 'scn-pale-city-1', 'scn-sun-drowned-1', 'camp-crew', 'camp-journey-3', 'monsters-basic');
  openCampaign(await ready());
});
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);

describe('who can still revive (11111, 14935, 14939)', () => {
  const HEAL = 'ability:hire.acolyte#act.heal';
  const aco = (t: Scene): Unit => t.s.units.find((u) => u.key === 'hire.acolyte')!;
  /** A party with an Acolyte, who stands beside A2. No Monsters. */
  const crew = (o: SceneOpts = {}): Scene => {
    const t = scene('scn.greenmark-1', { size: 2, ...o }), m = t.s.units.find((u) => u.kind === 'monster')!.id;
    t.clear(true).put('A2', 'centre').set((s) => {
      for (const g of s.groups) g.units = g.units.filter((i) => i !== m);
      const u = s.units[m]; Object.assign(u, { kind: 'hireling', side: 0, key: 'hire.acolyte', name: 'Acolyte', mon: undefined, group: 0, sz: 1, hp: 10, hpMax: 10, ap: 2, apMax: 2, at: 'in', cond: [], items: [], x: {}, rules: [{ r: 'hire.acolyte', own: m }] });
      stand(s, u, s.units[t.id('A2')].sq + 1);
    });
    return t;
  };
  it('rule.10.defeated-heroes (11111): one Hero has escaped and the other is Knocked Out, but the Acolyte can revive them: the adventure goes on, and they do', () => {
    const t = crew(); t.leave('A1').end(); t.fell('A2');
    expect([t.end_, t.u('A2').hp, aco(t).at]).toEqual([null, 0, 'in']);
    t.free().set((s) => { const u = s.units[aco(t).id]; u.ap = 2; u.acted = false; stand(s, u, s.units[t.id('A2')].sq + 1); });
    t.start(aco(t).id).dice([6, 3]).act(HEAL, 'A2');
    expect(t.u('A2').hp).toBe(5);
  });
  it('rule.10-5-10 (14935): the Acolyte falls too, and the adventure is a Withdrawal, since one Hero has extracted', () => {
    const t = crew(); t.leave('A1').end(); t.fell('A2').hurt('Acolyte', '', 999).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
  });
  it('rule.10-5-10 (14939, 3334): both Heroes are Knocked Out: the Hireling flees, so nobody can revive them, and the adventure is lost', () => {
    const t = crew(); t.fell('A1').fell('A2').run((g) => g.push('fallen', {}));
    expect([aco(t).at === 'in', t.end_]).toMatchObject([false, { winner: -1, grade: 'catastrophe' }]);
  });
  it('rule.10-5-10 (14935, 1937): a Cursed Hero cannot regain HP, so the Acolyte cannot revive them', () => {
    const t = crew(); t.leave('A1').end(); t.run((g) => { addCond(g, g.s.units[t.id('A2')], 'cursed' as never, { until: { t: 'adventure' } } as never); }); t.fell('A2').judge();
    expect(t.end_).toMatchObject({ grade: 'withdrawal' });
  });
  it('rule.10-5-10 (14935): when the last round is over no ally can revive anybody any more, so it is a Withdrawal with or without the Acolyte', () => {
    const t = crew(); t.leave('A1').end(); t.fell('A2').free();
    t.set((s) => { s.round = 8; }).run((g) => verdict(g, true));
    expect(t.end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
  });
});

describe('Secondary Objectives', () => {
  const CHASM = 'sec.undermarches.chasm-echoes-of-warning';
  it('sec.undermarches.chasm-echoes-of-warning (11625): "Advantage on its next Initiative roll": the next roll has two dice, and the one after it has one, solo and in competitive play', () => {
    for (const [mode, two, one] of [['pve', 2, 1], ['pvpve', 3, 2]] as const) {
      const t = scene('scn.undermarches-1', { size: mode === 'pve' ? 1 : 2, mode, sec: CHASM }).clear(true);
      t.use('A1', 'echo', 'shout').end();
      const dice = (): number => { const n = t.evs('initiative').length; t.free().run((g) => g.push('initiative', {})); const l = t.evs('initiative').slice(n) as never as { d?: number[]; rolls?: { d: number[] }[] }[]; return l.reduce((k, e) => k + (e.d ?? e.rolls!.flatMap((x) => x.d)).length, 0); };
      expect([dice(), dice()], mode).toEqual([two, one]);
    }
  });
  it('sec.undermarches.chasm-echoes-of-warning (11625): RC532 has no sentence that wakes a Monster Group, so the call wakes none', () => {
    const t = scene('scn.undermarches-1', { size: 2, sec: CHASM }), was = JSON.stringify(t.s.groups.map((g) => g.awake));
    t.use('A1', 'echo', 'shout');
    expect(JSON.stringify(t.s.groups.map((g) => g.awake))).toBe(was);
  });
  it('sec.undermarches.subterranean-spring-of-vigour (11562): a Hero alone is the only drinker, so the first drink is the last one', () => {
    const id = 'sec.undermarches.subterranean-spring-of-vigour', t = scene('scn.undermarches-1', { size: 1, sec: id, lvl: 1 }).clear(true);
    t.put('A1', 'spring').start('A1').dice([6, 1]).act(t.way('spring', 'drink'));
    expect([paid(t, id), t.s.objs.some((o) => o.key === 'spring' && !o.gone)]).toEqual([12, false]);
  });
});

describe('Journey Events in the next adventure', () => {
  it('jny.mire.4 (15544): "the first DEX Check or STR Check they make to move through or over water": the STR Check of the flooded tunnel (11643) counts, and only the first', () => {
    const t = scene('scn.undermarches-1', { size: 2, sec: 'sec.undermarches.flooded-section-with-hidden-current' }).clear(true), w = t.s.map.w, l = t.s.scen.flood as unknown as number[], x = l[0] % w, y = Math.floor(l[0] / w);
    t.set((s) => { stand(s, s.units[t.id('A1')], y * w + x - 1); }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'jny.mire.4' }] as never);
    const adv = (): unknown[] => (t.evs('check') as never as { ab: string; adv?: string[] }[]).filter((e) => e.ab === 'STR').map((e) => e.adv ?? []);
    t.start('A1').dice([20, 19], [20, 2]).move(x + 1, y).free().end();
    expect(adv()).toEqual([['Salttide Tribute Coins']]);
    t.set((s) => { stand(s, s.units[t.id('A1')], y * w + x - 1); }).round().start('A1').dice([20, 19]).move(x + 1, y);
    expect(adv()).toEqual([['Salttide Tribute Coins'], []]);
  });
});

describe('Leaving where the Escape Conditions are None', () => {
  it('rule.10.carried-objectives (11117): "Heroes cannot leave in competitive play unless a Secondary Objective lets them": the Secret Exit lets the party that opened it, and nobody else', () => {
    const STONE = 'sec.ashlands.sand-covered-map-stone', t = scene('scn.ashlands-2', { size: 1, mode: 'pvpve', sec: STONE }).clear(true);
    expect([EXITS.of(t.s, t.u('A1')), EXITS.of(t.s, t.u('B1'))]).toEqual([null, null]);
    t.put('A1', 'stone').start('A1');
    for (let i = 0; i < 3; i++) t.act(t.way('stone', 'uncover'));
    t.end().put('A1', 'stone').set((s) => { s.units[t.id('A1')].ap = 4; s.units[t.id('A1')].acted = false; });
    t.say('Secret Exit').start('A1').act(t.way('stone', 'uncover'));
    expect(EXITS.of(t.s, t.u('B1'))).toBeNull();
    t.leave('A1');
    expect(t.u('A1').at).toBe('escaped');
  });
});

describe('The Shadowed Under Passage', () => {
  it('scn.undermarches-5.setup-variables (13363): the Heart is "no closer to Party A\'s battlefield edge than to Party B\'s", on every board', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene('scn.undermarches-5', { size: 2, mode: 'pvpve', seed }), h = t.s.map.h, y = Math.floor(t.obj('heart').sq / t.s.map.w);
      const a = (t.s.scen.roles as string[]).indexOf('Seekers of Darkness'), ys = t.s.parties[a]!.heroes.map((i) => Math.floor(t.s.units[i].sq / t.s.map.w));
      const south = ys.reduce((n, v) => n + v, 0) / ys.length > h / 2, toA = south ? h - 1 - y : y, toB = south ? y : h - 1 - y;
      expect(toA, `seed ${seed}`).toBeGreaterThanOrEqual(toB);
    }
  });
});

describe('Core rules', () => {
  const lost = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
  const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 3, luck: 0, ...x } as Who);
  const hero = (items: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ap: 9, luck: 0, ...x, rec: { items: items.map((e, i) => ({ e, q: 1, slot: i ? 'off' : 'main' })) } } as Who);
  const R = (name: string, spec: RuleSpec): string => { const id = `fx.audit-rc532-b.${name}`; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
  it('rule.5-7 (1823): "Agile exempts the second weapon attack made with that weapon or another of the same kind": two separate Daggers count together, and the third attack has the Disadvantage', () => {
    const t = table({ rows: ['AB'], who: { A: hero(['wpn.dagger', 'wpn.dagger']), B: foe() } }).start('A');
    t.dice([4, 2]).act('attack:0', 'B').dice([4, 3]).act('attack:1', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    t.dice([4, 3], [4, 2]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('rule.5-4-1 (1630): damage after the attack resolves "has its own Reaction window and can be Dodged"', () => {
    const late = R('late', { on: [{ at: 'attackDone', do: [{ op: 'damage', to: 'tgt', roll: '4', type: 'fire' }] }] });
    const t = table({ rows: ['AB'], who: { A: hero(['wpn.longsword'], { rules: [late] }), B: foe() } }).start('A');
    t.dice([8, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9);
    const d = table({ rows: ['AB'], who: { A: hero(['wpn.longsword'], { rules: [late] }), B: foe() } }).say('react.dodge', 'react.dodge').start('A');
    d.dice([8, 5], [20, 2], [20, 19]).act('attack:0', 'B');
    // The first Dodge fails (2) and the second succeeds: 5 of the sword, and none of the 4 fire.
    expect([lost(d, 'B'), d.left]).toEqual([5, 0]);
  });
  it('rule.5-1 (1557): a flat bonus "also applies if the source deals a fixed amount of damage", once for each combatant', () => {
    const more = R('more', { mods: [{ q: 'dmg', v: 3 }] });
    const t = table({ rows: ['AB'], who: { A: { plain: [0, 0, 0, 0], hp: 20, ap: 9, luck: 0, rules: [more] } as Who, B: foe() } }).start('A').act('nat:wpn.unarmed-combat', 'B');
    expect(lost(t, 'B')).toBe(1 + 3);
  });
  it('rule.b (16680): "At the start of the Monster Phase, also wake each Resting Group that has a visible enemy in its LOS within 12"": 12" wakes, 13" does not, nor does one behind a wall', () => {
    const go = (rows: string[], x: Partial<Who> = {}): boolean => { const t = table({ rows, profile: 'basic', who: { A: { hero: 'hero.basic.blackknife', ...x }, W: { m: 'mon.basic.goblin', asleep: true } } }); t.run((g) => g.push('phase.monster', {})); return t.s.groups[0].awake; };
    expect([go([`A${'.'.repeat(11)}W`]), go([`A${'.'.repeat(12)}W`]), go([`A${'.'.repeat(5)}#${'.'.repeat(5)}W`])]).toEqual([true, false, false]);
  });
});

describe('The campaign', () => {
  it('rule.11-1-3.starting-roster (15188): "If one party can field fewer Heroes than the other, both field the lower number", and "a competitive party that has no Heroes at the end of a Town Phase loses the campaign"', () => {
    const t = Camp.at('rival', [1, 1, 1, 1], (c) => { c.parties[1].heroes = c.parties[1].heroes.slice(0, 2); }, [6, 1], [6, 1], [10, 5], [10, 5]);
    t.to('party');
    expect([t.q.side, t.q.min, t.q.max]).toEqual([0, 2, 2]);
    const over = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 5], [10, 5]).free().to('town.act', 0);
    over.set((c) => { c.parties[1].heroes = []; }).say('end');
    for (let i = 0; i < 4 && !over.c.over; i++) over.say(over.q.options.some((o) => o.id === 'end') ? 'end' : over.q.options[0].id);
    expect(over.c.over).toMatchObject({ winners: [0] });
  });
});

describe('772: "Find who is affected as for an Aura of that size", so nobody behind Blocking Terrain (751)', () => {
  /** A lawn round `q`, a full wall two squares to its right, A1 beside it, and A2 on the far side of the wall, 3" away. */
  const fence = (t: Scene, q: number, wall: boolean): Scene => t.set((s) => {
    const w = s.map.w, row = [-3, -2, -1, 0, 1, 2, 3];
    s.patches.push({ id: 9996, cells: row.flatMap((y) => row.map((x) => q + x + y * w)), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never);
    if (wall) s.patches.push({ id: 9997, cells: row.map((y) => q + 2 + y * w), name: 'Wall', type: 3, clearTags: 0xffff, elev: 0 } as never);
    s.terrKey = `${s.terrKey}p` as never;
    stand(s, s.units[t.id('A1')], q - 1); stand(s, s.units[t.id('A2')], q + 3);
  });
  it('tal.sorcerer.cataclysmic-pulse (3218, 772): the fire round the enemy that was damaged does not go through a wall', () => {
    const BOLT = 'pow.sorcery.chaos-bolt', foe = (): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60 } as Who);
    const burnt = (mid: string): boolean => {
      const t = table({ rows: [`.....${mid}..`, `A...B${mid}C.`, `.....${mid}..`], who: { A: { plain: [0, 0, 3, 3], hp: 40, ap: 9, nrg: 20, luck: 0, rec: { cls: 'cls.sorcerer', lvl: 9, talents: ['tal.sorcerer.cataclysmic-pulse'], powers: [BOLT] } } as Who, B: foe(), C: foe() } });
      t.start('A').say('yes').dice([20, 15], [12, 5], [6, 4]).act(`power:${BOLT}`, 'B'); expect(t.u('B').hp).toBeLessThan(60);
      return t.u('C').hp < 60;
    };
    expect([burnt('.'), burnt('#')]).toEqual([true, false]);
  });
  it('rule.2-7-3 (772, 11513): the shriek of the crystal skull asks a Check of each Hero within 3", but not behind a wall', () => {
    const SKULL = 'sec.ashlands.resonant-crystal-skull';
    const heard = (wall: boolean): number[] => {
      const t = scene('scn.ashlands-1', { size: 2, sec: SKULL }).clear(true), o = t.s.objs.find((x) => x.x?.sec === SKULL)!;
      fence(t, o.sq, wall); const n = t.evs('check').length;
      t.dice([6, 1], [20, 15], [20, 15]).run((g) => g.fire('castDeclared', { u: t.id('A1'), e: {} } as never));
      return t.evs('check').slice(n).map((e) => (e as never as { u: number }).u);
    };
    const t = scene('scn.ashlands-1', { size: 2, sec: SKULL }), a = t.id('A1'), b = t.id('A2');
    expect([heard(false).sort(), heard(true)]).toEqual([[a, b].sort(), [a]]);
  });
  it('rule.2-7-3 (772, 14713): a Cursed Effigy curses every Hero within 6", but not behind a wall', () => {
    const cursed = (wall: boolean): boolean[] => {
      const t = scene('scn.mire-5', { size: 2 }).clear(true), [o, ...rest] = t.s.objs.filter((x) => x.kind === 'effigy');
      t.set(() => { for (const x of rest) x.gone = true; });
      fence(t, o.sq, wall).fire('roundStart');
      return ['A1', 'A2'].map((k) => t.u(k).cond.some((c) => c.c === 'cursed'));
    };
    expect([cursed(false), cursed(true)]).toEqual([[true, true], [true, false]]);
  });
});

describe('5406: "A rule that refers only to attacks does not apply to Powers"', () => {
  it('qual.a.adamantine (3848, 5406): "An attack modified by this Block" is no Power: a blocked Thorn Shot still explodes', () => {
    const SHOT = 'pow.druidic.thorn-shot', shield = (qual?: string) => ({ items: [{ e: 'shd.round-shield', q: 1, ...(qual ? { qual: [qual] } : {}) }] });
    const hurt = (qual?: string): number => {
      const t = table({ rows: ['A..B....'], who: { A: { plain: [0, 0, 5, 5], hp: 60, ap: 9, nrg: 20, luck: 0, rec: { cls: 'cls.ranger', lvl: 9, powers: [SHOT] } } as never as Who, B: { plain: [6, 0, 0, 0], side: 1, hp: 60, ap: 3, luck: 0, rec: shield(qual) } as never as Who } }).start('A').say('react.block');
      // The Casting Check, 1d8 with its explosion, and the STR Check. The rider of piercing damage ignores AV, so no AD is rolled.
      t.dice([20, 15], [8, 8], [8, 7], [20, 19]).act(`power:${SHOT}`, 'B');
      expect([t.left, t.u('B').ap]).toEqual([0, 2]); return 60 - t.u('B').hp;
    };
    // SPI is 5, and 1 more for the Ranger.
    expect([hurt(), hurt('qual.a.adamantine')]).toEqual([8 + 7 + 6, 8 + 7 + 6]);
  });
});
