// Chapter 1 as far as a computer game must keep it, and 2.1 to 2.7: written from the manuscript, lines 405 to 766, before the engine was read.
// Each number is worked out by hand beside its test. Numbers in brackets are lines of source/Heraldry_RC529.md.
//
// The people. A `plain` Hero has 20 HP, no armour, and 3 AP. A longsword held alone is used in two hands (3598): 1d10 slashing + STR.
// The Dire Wolf (7930): 15 HP, AV 1, Speed 8", LVL 2, 1d8 + 2 piercing. The Goblin (7849): Small, 6 HP, AV 0, LVL 1. The Ogre (8111): Large, 46 HP, AV 3.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapSpec } from '../../src/data/gen.ts';
import { actor, enlist } from '../../src/engine/actors.ts';
import { takeObj } from '../../src/engine/battle.ts';
import { D } from '../../src/engine/data.ts';
import { buildOcc, cellsOf, grid, nearestPlaces, resizePlaces } from '../../src/engine/geom.ts';
import { engine, SETUP } from '../../src/engine/index.ts';
import { rdDie } from '../../src/engine/rng.ts';
import { group, stand } from '../../src/engine/setup.ts';
import { view } from '../../src/engine/space.ts';
import type { EffectFile, Ev, Expiry, Op, PathStep, State, TargetSpec } from '../../src/engine/types.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { generate } from '../../src/setup/mapgen.ts';
import { board, C, invariants, ready, table, type On, type Table, type TableOpts, type Who } from '../kit.ts';

/* ---------------------------------------------------------------- fixtures */

const F = 'fx.rules-1.';
/** The button of an ability of the rule `kit`. */
const ab = (id: string, rule = 'kit'): string => `ability:${F}${rule}#act.${id}`;
const unit = (range: number, more: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who: 'any', range, ...more }];
const areaOf = (shape: TargetSpec['shape'], range?: number, hits: TargetSpec['hits'] = 'any'): TargetSpec[] => [{ t: 'area', shape, hits, ...(range ? { range } : {}) }];
const burn: Op[] = [{ op: 'damage', to: 'area', roll: '1d8', type: 'fire' }];
const act = (id: string, target: TargetSpec[] | undefined, ...ops: Op[]) => ({ id, name: id, cost: { ap: 1 }, ...(target ? { target } : {}), do: ops });
/** Passing gives 5 Temporary HP and failing 2, so that the result can be read from the state. */
const pass: Op[] = [{ op: 'thp', to: 'self', n: 5 }], fail: Op[] = [{ op: 'thp', to: 'self', n: 2 }];

const SLEEP = 'scr.arcane.t1.scroll-of-sleep';
const FIXTURE: EffectFile = {
  batch: 'rules-1.fixture', source: '405-766',
  rules: {
    [`${F}kit`]: {
      name: 'Test Kit',
      acts: [
        act('str', undefined, { op: 'check', who: 'self', ab: 'STR', pass, fail }),
        act('fumble', undefined, { op: 'check', who: 'self', ab: 'STR', pass, fail, fumble: [{ op: 'cond', to: 'self', c: 'prone' }] }),
        act('dex', undefined, { op: 'check', who: 'self', ab: 'DEX', pass, fail }),
        // A Check that the target makes: 7 Temporary HP on a success, Weakened on a failure, Prone on a Critical Failure.
        act('force', unit(12), { op: 'check', who: 't0', ab: 'DEX', pass: [{ op: 'thp', to: 't0', n: 7 }], fail: [{ op: 'cond', to: 't0', c: 'weakened' }], fumble: [{ op: 'cond', to: 't0', c: 'prone' }] }),
        act('terrain', unit(12), { op: 'check', who: 't0', ab: 'DEX', terrain: true, pass: [{ op: 'thp', to: 't0', n: 7 }], fail: [{ op: 'cond', to: 't0', c: 'weakened' }] }),
        // An effect that makes terrain and calls for a Check itself (529).
        act('quake', unit(12), { op: 'zone', at: 't0', shape: { burst: 1 }, rule: { name: 'Test Rubble' }, terrain: { tags: ['difficult'] } }, { op: 'check', who: 't0', ab: 'DEX', pass: [{ op: 'thp', to: 't0', n: 7 }], fail: [{ op: 'cond', to: 't0', c: 'weakened' }] }),
        act('burst1', areaOf({ burst: 1 }, 12), ...burn), act('burst2', areaOf({ burst: 2 }, 12), ...burn),
        act('rect2', areaOf({ rect: [2, 2] }, 12), ...burn), act('rect3', areaOf({ rect: [3, 3] }, 12), ...burn), act('rect4', areaOf({ rect: [4, 4] }, 12), ...burn), act('rect31', areaOf({ rect: [3, 1] }, 12), ...burn),
        act('cone4', areaOf({ cone: 4 }), ...burn), act('cone3', areaOf({ cone: 3 }), ...burn), act('line4', areaOf({ line: [4, 1] }), ...burn), act('line42', areaOf({ line: [4, 2] }), ...burn),
        act('aura1', areaOf({ aura: 1 }, undefined, 'other'), ...burn), act('aura2', areaOf({ aura: 2 }, undefined, 'other'), ...burn), act('aura3', areaOf({ aura: 3 }, undefined, 'other'), ...burn),
        act('cut2', areaOf({ burst: 2 }, 12), { op: 'damage', to: 'area', roll: '1d8', type: 'slashing' }),
        act('two', unit(12, { who: 'enemy', n: 2 }), { op: 'damage', to: 't0', roll: '1d8', type: 'fire' }),
        act('bolt', unit(12, { who: 'enemy' }), { op: 'damage', to: 't0', roll: '1d8', type: 'fire' }),
        act('d20', unit(12, { who: 'enemy' }), { op: 'damage', to: 't0', roll: '1d20', type: 'fire' }),
        act('mend', unit(12, { who: 'allyOrSelf' }), { op: 'heal', to: 't0', roll: '3' }),
        act('ally', unit(12, { who: 'ally' }), { op: 'thp', to: 't0', n: 3 }), act('allyOrSelf', unit(12, { who: 'allyOrSelf' }), { op: 'thp', to: 't0', n: 3 }), act('enemy', unit(12, { who: 'enemy' }), { op: 'lose', to: 't0', roll: '1' }),
        act('allies', undefined, { op: 'thp', to: 'allies(self, 6)', n: 3 }), act('near', undefined, { op: 'lose', to: 'enemies(self, 4)', roll: '1' }),
        ...(['living', 'undead', 'construct', 'fiend', 'celestial', 'hero', 'hireling', 'summon', 'monster'] as const).map((k) => act(`is-${k}`, unit(99, { los: false, if: `tgt.${k}` }), { op: 'note', text: k })),
        act('adjacent', unit(12, { los: false, if: 'adj(self, tgt)' }), { op: 'note', text: 'adjacent' }),
        act('push', unit(12), { op: 'push', to: 't0', d: 2 }),
        act('provoke', unit(24, { who: 'enemy', los: false }), { op: 'attack', who: 't0', at: 'self' }), act('provokeAdv', unit(24, { who: 'enemy', los: false }), { op: 'attack', who: 't0', at: 'self', adv: true }),
        act('sic', [{ t: 'unit', who: 'enemy', range: 24, los: false }, { t: 'unit', who: 'allyOrSelf', range: 24, los: false }], { op: 'attack', who: 't0', at: 't1' }),
        act('half', undefined, { op: 'thp', to: 'self', n: '(self.lvl / 2) * 3' }),
        act('wolf', undefined, { op: 'summon', key: 'mon.summon.dire-wolf', at: 'near' }), act('goblin', undefined, { op: 'summon', key: 'mon.goblin', at: 'near', monster: true }),
        act('grow', undefined, { op: 'grant', to: 'self', rule: { name: 'Test Growth', mods: [{ q: 'size', v: 1 }] }, until: 'roundEnd' }),
        act('dwindle', unit(12), { op: 'grant', to: 't0', rule: { name: 'Test Shrinking', mods: [{ q: 'size', v: -1 }] }, until: 'roundEnd' }),
        act('huge', undefined, { op: 'grant', to: 'self', rule: { name: 'Test Growth', mods: [{ q: 'size', v: 2 }] }, until: 'roundEnd' }),
        act('shrink', undefined, { op: 'grant', to: 'self', rule: { name: 'Test Shrinking', mods: [{ q: 'size', v: -1 }] }, until: 'roundEnd' }),
        act('reach6', unit(6, { los: false }), { op: 'note', text: 'in range' }), act('reach4', unit(4, { los: false }), { op: 'note', text: 'in range' }),
        act('drain', unit(12), { op: 'ap', to: 't0', n: -9 }), act('reroot', undefined, { op: 'thp', to: 'self', n: '(self.lvl / 2) + (self.lvl / 2)' }),
        { ...act('dear', undefined, { op: 'thp', to: 'self', n: 1 }), cost: { ap: 2 } },
      ],
    },
    // Damage bonuses that share a name, and one that does not.
    [`${F}bless1`]: { name: 'Test Blessing', mods: [{ q: 'dmg', v: 1 }] }, [`${F}bless3`]: { name: 'Test Blessing', mods: [{ q: 'dmg', v: 3 }] }, [`${F}other3`]: { name: 'Test Fury', mods: [{ q: 'dmg', v: 3 }] },
    [`${F}bless1b`]: { name: 'Test Blessing', mods: [{ q: 'dmg', v: 1 }] }, [`${F}blessStack`]: { name: 'Test Hymn', stack: true, mods: [{ q: 'dmg', v: 2 }] },
    [`${F}rust1`]: { name: 'Test Rust', mods: [{ q: 'av', v: -1 }] }, [`${F}rust3`]: { name: 'Test Rust', mods: [{ q: 'av', v: -3 }] }, [`${F}rust9`]: { name: 'Test Ruin', mods: [{ q: 'av', v: -9 }] }, [`${F}plate3`]: { name: 'Test Plate', mods: [{ q: 'av', v: 3 }] },
    [`${F}skinFire`]: { name: 'Test Skin', mods: [{ q: 'resist', v: 'fire' }] }, [`${F}skinIce`]: { name: 'Test Skin', mods: [{ q: 'resist', v: 'ice' }] }, [`${F}fireproof`]: { name: 'Test Ward', mods: [{ q: 'resist', v: 'fire' }] },
    [`${F}banner`]: { name: 'Test Banner', aura: [{ r: 3, who: 'ally', mods: [{ q: 'dmg', v: 1 }] }] }, [`${F}ground`]: { name: 'Test Ground', mods: [{ q: 'dmg', v: 2 }] },
    // Effects that do something at the end of each round. `strength` says how to compare copies that have no plain numeric modifier.
    [`${F}thorn2`]: { name: 'Test Thorn', strength: 2, on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '2' }] }] }, [`${F}thorn2b`]: { name: 'Test Thorn', strength: 2, on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '2' }] }] }, [`${F}thorn3`]: { name: 'Test Thorn', strength: 3, on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '3' }] }] }, [`${F}briar4`]: { name: 'Test Briar', on: [{ at: 'roundEnd', do: [{ op: 'lose', to: 'self', roll: '4' }] }] },
    // Advantage and Disadvantage from rules with different names.
    [`${F}adv`]: { name: 'Test Favour', mods: [{ q: 'dmgAdv' }, { q: 'checkAdv' }] }, [`${F}adv2`]: { name: 'Test Fortune', mods: [{ q: 'dmgAdv' }, { q: 'checkAdv' }] },
    [`${F}dis`]: { name: 'Test Malice', mods: [{ q: 'dmgDis' }, { q: 'checkDis' }] }, [`${F}dis2`]: { name: 'Test Misery', mods: [{ q: 'dmgDis' }, { q: 'checkDis' }] },
    [`${F}die`]: { name: 'Test Supremacy', mods: [{ q: 'baseDice', v: 1 }] }, [`${F}ember`]: { name: 'Test Ember', strength: 3, mods: [{ q: 'bonusDice', v: '1d6', type: 'fire' }] }, [`${F}ember4`]: { name: 'Test Ember', strength: 2, mods: [{ q: 'bonusDice', v: '1d4', type: 'fire' }] },
    [`${F}keen`]: { name: 'Test Sight', mods: [{ q: 'seeInvisible' }] }, [`${F}dim3`]: { name: 'Test Haze', mods: [{ q: 'sight', v: 3 }] }, [`${F}firm`]: { name: 'Test Resolve', mods: [{ q: 'condImmune', v: 'weakened' }] },
    [`${F}slow4`]: { name: 'Test Chains', mods: [{ q: 'speedMax', v: 4 }] }, [`${F}slow3`]: { name: 'Test Mud', mods: [{ q: 'speedMax', v: 3 }] }, [`${F}lame`]: { name: 'Test Lameness', mods: [{ q: 'speed', v: -9 }] }, [`${F}feeble`]: { name: 'Test Feebleness', mods: [{ q: 'dmg', v: -9 }] },
    [`${F}reacts`]: { name: 'Test Drill', mods: [{ q: 'canReact' }] }, [`${F}noProvoke`]: { name: 'Test Fog', mods: [{ q: 'noProvoke' }] },
    // Something that happens when any combatant is summoned, and a lever that anyone beside it can pull.
    [`${F}greeting`]: { name: 'Test Greeting', on: [{ at: 'summoned', who: 'any', do: [{ op: 'thp', to: 'self', n: 5 }] }] }, [`${F}lever`]: { name: 'Test Lever', acts: [act('pull', undefined, { op: 'thp', to: 'self', n: 1 })] },
    // What a Reaction's attack does to a mover.
    [`${F}snare`]: { name: 'Test Snare', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] }, [`${F}shove`]: { name: 'Test Shove', on: [{ at: 'attackDone', do: [{ op: 'push', to: 'tgt', d: 1 }] }] },
  },
  powers: {
    [`${F}hex`]: { id: `${F}hex`, target: unit(12, { who: 'enemy' }), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 't0', c: 'weakened' }] }] },
    [`${F}dart`]: { id: `${F}dart`, target: unit(12, { who: 'enemy' }), do: [{ op: 'damage', to: 't0', roll: '1d8', type: 'fire' }] },
    [`${F}quell`]: { id: `${F}quell`, target: areaOf({ burst: 1 }, 12), do: [{ op: 'check', who: 'area', ab: 'SPI', as: 'bent' }, { op: 'cond', to: '$bentFailed', c: 'weakened' }] },
    [`${F}blast`]: { id: `${F}blast`, target: areaOf({ burst: 1 }, 12), do: burn },
  },
} as unknown as EffectFile;

beforeAll(async () => {
  await ready();
  if (!C.rules.has(`${F}kit`)) {
    const was = C.problems.length;
    C.load(FIXTURE);
    expect(C.problems.slice(was)).toEqual([]);
    // A real scroll (4495): the batch of the scrolls brings the same effect. Until it is there, this one stands in.
    if (!C.powers.has(SLEEP)) C.load({ batch: 'rules-1.fixture', source: '4495', powers: { [SLEEP]: { id: SLEEP, target: unit(12, { who: 'enemy' }), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 't0', c: 'sleeping' }] }] } } } as unknown as EffectFile);
    // The Powers of the fixture: Arcane, Tier 1, 1 AP, and 1 NRG.
    const printed = D.power;
    D.power = (id) => (id.startsWith(F) ? { id, name: id, trad: 'arcane', tier: 1, ap: 1, nrg: 1, blood: 0, reaction: false } : printed(id));
  }
});

const sword = [{ e: 'wpn.longsword', q: 1 }], bow = [{ e: 'wpn.shortbow', q: 1 }], knives = [{ e: 'wpn.throwing-knives', q: 3 }], glaive = [{ e: 'wpn.glaive', q: 1 }];
/** A Hero with STR 3, DEX 2, INT 0, and SPI 0, the fixture's abilities, these items, and these rules of the fixture. */
const H = (items: { e: string; q: number }[] = sword, rules: string[] = [], more: Partial<Who> = {}): Who => ({ plain: [3, 2, 0, 0], ...more, rec: { items, ...more.rec }, rules: [`${F}kit`, ...rules.map((r) => F + r)] });
const wolf = (more: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', ...more });
const gob = (more: Partial<Who> = {}): Who => ({ m: 'mon.goblin', ...more });
const T = (rows: string[], who: Record<string, Who>, more: Partial<TableOpts> = {}): Table => table({ rows, who, ...more });
/** Puts someone on any square before the action starts: the letters of a board always stand on open ground. */
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
/** The last damage roll: how many dice, which were kept, and the names of what gave Advantage or Disadvantage. */
const lastRoll = (t: Table): Ev => t.evs('damage.roll').at(-1)!;
const mode = (e: Ev): string => (e.adv.length && !e.dis.length ? 'adv' : e.dis.length && !e.adv.length ? 'dis' : 'normal');
/** Squares that the last area covered, as sorted "column,row" strings. */
const covered = (t: Table): string[] => { const c = t.evs('action').at(-1)!.cells as number[], w = t.s.map.w; return c.map((q) => `${q % w},${Math.floor(q / w)}`).sort(); };
const squares = (...rows: [y: number, from: number, to: number][]): string[] => rows.flatMap(([y, a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `${a + i},${y}`)).sort();
const expiry = (t: 'roundEnd', r: number): Expiry => ({ t, r });

/* ------------------------------------------------------------- chapter 1 */

describe('What you need, goals, and precedence (405 to 439)', () => {
  const SPECS = JSON.parse(readFileSync(new URL('../../data/generated/maps.json', import.meta.url), 'utf8')) as MapSpec[];
  it('rule.1-4 (407): the battlefield is a map of 36 by 36 squares of 1"', () => {
    // 36"x36" in 1" squares (412): 1,296 squares.
    const g = generate(SPECS[0], 1);
    expect([g.map.w, g.map.h, g.map.type.length]).toEqual([36, 36, 1296]);
  });
  it('rule.1-4 (407): the game keeps AP, Activated, Resting, HP, NRG, conditions, and Luck for everyone (416)', () => {
    const t = T(['A..W'], { A: H(sword, [], { nrg: 2, luck: 1, cond: { bleeding: true } }), W: wolf({ asleep: true }) });
    expect(t.u('A')).toMatchObject({ ap: 3, acted: false, hp: 20, nrg: 2, luck: 1, cond: [{ c: 'bleeding' }] });
    expect(t.s.groups[0].awake).toBe(false);
    t.start('A').act('wait').end();
    expect(t.u('A').acted).toBe(true);
  });
  it('rule.1-4 (407): 4d4, 4d6, 4d8, 4d10, 2d12, and 2d20 can be rolled at once (417)', () => {
    const t = T(['A..'], { A: H() }), got: number[][] = [];
    t.run((g) => { for (const [n, d] of [[4, 4], [4, 6], [4, 8], [4, 10], [2, 12], [2, 20]]) got.push(Array.from({ length: n }, () => g.roll(d, 'supply'))); });
    expect(got.map((x) => x.length)).toEqual([4, 4, 4, 4, 2, 2]);
    [4, 6, 8, 10, 12, 20].forEach((d, i) => { for (const r of got[i]) { expect(r).toBeGreaterThanOrEqual(1); expect(r).toBeLessThanOrEqual(d); } });
  });
  it('rule.1-5 (421): a party earns coins by defeating Monsters', () => {
    // Whoever reduces a Monster to 0 HP collects its CV (7564). The Goblin is worth 1c (7855) and has 6 HP: 1d10 (5) + 3 = 8.
    const t = T(['AG..'], { A: H(), G: gob() }).start('A').dice([10, 5]).act('attack:0', 'G');
    expect(t.u('G').at).not.toBe('in');
    expect(t.s.parties[0]!.coins.reduce((n, c) => n + c.n, 0)).toBe(1);
  });
  it('rule.1-5-1 (425): a Hero who dies is removed from play', () => {
    // Two Wounds, then 0 HP: the third Wound is death (1778), without a roll on the Injuries Table.
    const t = T(['AB..'], { A: H(), B: H(sword, [], { side: 1, hp: 1 }) }).set((s) => { s.units[1].wounds = 2; }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(t.u('B')).toMatchObject({ at: 'dead', wounds: 3 });
  });
  it('rule.1-6 (437): the more specific rule wins: a rule that lets one Summon take Reactions beats the general ban', () => {
    const who = (rules: string[]): Record<string, Who> => ({ A: H(), S: { m: 'mon.summon.dire-wolf', side: 0, rules }, W: wolf() });
    const asked = (rules: string[]): number => { const t = T(['A.SW'], who(rules)).start('A'); t.free().act(ab('sic'), 'W', 'S'); return t.asked.filter((q) => q.point === 'react' && q.options.some((o) => o.u === t.id('S'))).length; };
    expect(asked([])).toBe(0);
    expect(asked([`${F}reacts`])).toBe(1);
  });
  it('rule.1-6 (437): of two equally specific rules, the more restrictive one is used', () => {
    // Speed at most 4" and Speed at most 3": 3".
    const t = T(['A.......'], { A: H(sword, ['slow4', 'slow3']) }).start('A');
    expect(() => t.move(4, 0)).toThrow();
    expect(xy(t.move(3, 0), 'A')).toEqual([3, 0]);
  });
  it('rule.1-6 (437): a scenario rule overrides the core rules', () => {
    // The scenario caps every Speed at 3": the Hero's Speed is 5".
    const t = T(['A.......'], { A: H() }).set((s) => { s.global.push({ r: `${F}slow3`, id: s.nextId++, own: -1 }); }).start('A');
    expect(() => t.move(4, 0)).toThrow();
    expect(xy(t.move(3, 0), 'A')).toEqual([3, 0]);
  });
});

/* -------------------------------------------------- 2 and 2.1: core terms */

describe('Core terms (443 to 502)', () => {
  it.each(['pve', 'pvpve'] as const)('rule.2 (443): an uncertain action is a Check against 12, in every mode of play: %s', (m) => {
    // STR 3: a 9 makes 12 and passes, an 8 makes 11 and fails.
    const roll = (r: number): number => T(['A...'], { A: H() }, { mode: m }).start('A').dice([20, r]).act(ab('str')).u('A').thp;
    expect([roll(9), roll(8)]).toEqual([5, 2]);
  });
  it('rule.2-1 (447): a Monster that a rule places stays a Monster, and does not count as a Summon', () => {
    // Two Summons are the limit (578). The Goblin that is placed next is the third arrival, and nobody is dispelled for it.
    const t = T(['A..S.Z'], { A: H(), S: { m: 'mon.summon.dire-wolf', side: 0 }, Z: { m: 'mon.summon.dire-wolf', side: 0 } }).start('A').act(ab('goblin'));
    expect(t.s.units.filter((u) => u.at === 'in').map((u) => u.kind).sort()).toEqual(['hero', 'monster', 'summon', 'summon']);
    const g = t.s.units.findIndex((u) => u.key === 'mon.goblin');
    expect(t.no(ab('is-summon'), g)).not.toBeNull();
    expect(t.no(ab('is-monster'), g)).toBeNull();
  });
  it('rule.2-1 (447): living is every combatant without Undead or Construct', () => {
    const t = T(['A.G.U.C.S.K.'], { A: H(), G: gob(), U: { m: 'mon.undead-warrior' }, C: { m: 'mon.stone-sentinel' }, S: { m: 'mon.summon.dire-wolf', side: 0 }, K: { hire: 'hire.sellsword' } }).start('A');
    const living = (k: string): boolean => t.no(ab('is-living'), k) === null;
    expect(['A', 'G', 'S', 'K', 'U', 'C'].map(living)).toEqual([true, true, true, true, false, false]);
    expect([t.no(ab('is-undead'), 'U'), t.no(ab('is-construct'), 'C')]).toEqual([null, null]);
  });
  it('rule.2-1 (447): Fiend and Celestial are tags, which have no effect by themselves', () => {
    const t = T(['AI.G..B'], { A: H(), I: { m: 'mon.imp' }, G: gob(), B: H() }).set((s) => { s.units[3].tags.push('celestial'); }).start('A');
    expect([t.no(ab('is-fiend'), 'I'), t.no(ab('is-celestial'), 'B')]).toEqual([null, null]);
    expect([t.no(ab('is-fiend'), 'G'), t.no(ab('is-celestial'), 'I')]).not.toContain(null);
    // The Imp has 9 HP and AV 0: 1d10 (5) + 3 = 8, as against anyone.
    expect(t.dice([10, 5]).act('attack:0', 'I').u('I').hp).toBe(1);
  });
  it('rule.2-1 (447): you are not your own ally: "ally" leaves you out, and "you or an ally" does not', () => {
    const t = T(['A.B.W'], { A: H(), B: H(), W: wolf() }).start('A');
    expect(t.no(ab('ally'), 'A')).not.toBeNull();
    expect([t.no(ab('ally'), 'B'), t.no(ab('allyOrSelf'), 'A'), t.no(ab('allyOrSelf'), 'B')]).toEqual([null, null, null]);
    expect(t.no(ab('ally'), 'W')).not.toBeNull();
    t.act(ab('allies'));
    expect([t.u('A').thp, t.u('B').thp]).toEqual([0, 3]);
  });
  it('rule.2-1 (447): an enemy is anyone not on your side: the opposing party as well as Monsters', () => {
    const t = T(['A.B.R.W'], { A: H(), B: H(), R: H(sword, [], { side: 1 }), W: wolf() }).start('A');
    expect([t.no(ab('enemy'), 'R'), t.no(ab('enemy'), 'W')]).toEqual([null, null]);
    expect([t.no(ab('enemy'), 'A'), t.no(ab('enemy'), 'B')]).not.toContain(null);
  });
  it('rule.2-1 (447): a Summon is neither a Hero nor a Hireling, and a Hireling is not a Hero', () => {
    const t = T(['A.S.K'], { A: H(), S: { m: 'mon.summon.dire-wolf', side: 0 }, K: { hire: 'hire.sellsword' } }).start('A');
    const is = (k: string, who: string): boolean => t.no(ab(`is-${k}`), who) === null;
    expect([is('hero', 'A'), is('hero', 'S'), is('hero', 'K')]).toEqual([true, false, false]);
    expect([is('hireling', 'S'), is('hireling', 'K'), is('summon', 'S')]).toEqual([false, true, true]);
  });
  it('rule.2-1 (447): a party keeps its Party Leader when that Hero falls', () => {
    const t = T(['AB..C'], { A: H(), B: H(sword, [], { side: 1, hp: 1 }), C: H(sword, [], { side: 1 }) }).set((s) => { s.parties[1]!.leader = 1; s.units[1].leader = true; s.units[1].wounds = 2; }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(t.u('B').at).toBe('dead');
    expect(t.s.parties[1]!.leader).toBe(1);
  });
  it('rule.2-1 (447): adjacent squares touch orthogonally or diagonally, on every side, because nobody has a facing', () => {
    const t = T(['.....', '.....', '..A..'], { A: H(), W: wolf() }), got: string[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (x !== 2 || y !== 2) { const q = put(t, 'W', x, y); const s = q.start('A'); if (s.no('attack:0', 'W') === null) got.push(`${x},${y}`); s.act('wait').end(); s.set((z) => { z.units[0].ap = 3; z.units[0].acted = false; }); }
    expect(got.sort()).toEqual(['1,1', '1,2', '1,3', '2,1', '2,3', '3,1', '3,2', '3,3']);
  });
  it('rule.2-1 (447): adjacent also means a vertical separation of 1" or less', () => {
    const at = (rows: string[], x: number): string | null => { const t = put(T(rows, { A: H(), W: wolf() }), 'W', x, 0).start('A'); return t.no(ab('adjacent'), 'W') ?? t.no('attack:0', 'W'); };
    expect(at(['A1'], 1)).toBeNull();
    expect(at(['A2'], 1)).not.toBeNull();
  });
  it('rule.2-1 (447): a space is the whole footprint: an Ogre fills 4 squares, and is adjacent from each', () => {
    const t = T(['.O....', '......', '...A..'], { O: { m: 'mon.ogre' }, A: H() }).start('A');
    // The Ogre stands on (1, 0) to (2, 1). The Hero at (3, 2) touches the corner of (2, 1).
    expect(cellsOf(t.s.map.w, t.u('O').sq, t.u('O').sz)).toEqual([t.sq(1, 0), t.sq(2, 0), t.sq(1, 1), t.sq(2, 1)]);
    expect(t.no('attack:0', 'O')).toBeNull();
    expect(() => t.move(2, 1)).toThrow();
  });
  it('rule.2-1 (447): what is Hidden from you is not visible, although you have LOS to it', () => {
    const t = T(['A...W'], { A: H(bow), W: wolf({ hidden: true }) }).start('A');
    expect(view(t.s, t.u('A'), t.u('W')).ok).toBe(true);
    expect(t.no('attack:0', 'W')).not.toBeNull();
    expect(T(['A...W'], { A: H(bow), W: wolf() }).start('A').no('attack:0', 'W')).toBeNull();
  });
  it('rule.2-1-1 (483): one listed HP value is both current and maximum HP, and Speed is the distance of one Move', () => {
    const t = T(['A......W'], { A: H(), W: wolf() }).start('A');
    expect(t.u('W')).toMatchObject({ hp: 15, hpMax: 15, lvl: 2, av: 1, spd: 16 });
    // Speed 5": 5 squares, and a 6th needs another Move.
    expect(() => t.move(6, 0)).toThrow();
    t.move(5, 0);
    expect(t.u('A').ap).toBe(2);
    expect(xy(t.move(5, 5), 'A')).toEqual([5, 5]);
    expect(t.u('A').ap).toBe(1);
  });
});

describe('Same-named effects (500 to 502)', () => {
  /** HP of a Dire Wolf (15 HP, AV 1) after one longsword attack that rolls a 5: 5 + STR 3 - 1 = 7, less any bonus. */
  const hit = (rules: string[], w: Partial<Who> = {}): number => T(['AW..'], { A: H(sword, rules), W: wolf(w) }).start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp;
  it('rule.2-1-2 (500): two effects with the same name do not stack: only the strongest applies, in either order', () => {
    // +3 and not +4: 5 + 3 + 3 - 1 = 10.
    expect([hit(['bless1', 'bless3']), hit(['bless3', 'bless1'])]).toEqual([5, 5]);
  });
  it('rule.2-1-2 (500): effects with different names add up', () => {
    // 5 + 3 + 1 + 3 - 1 = 11.
    expect(hit(['bless1', 'other3'])).toBe(4);
  });
  it('rule.2-1-2 (500): of two penalties with one name, the strongest is the larger one', () => {
    // AV 6 - 3 = 3, neither 6 - 1 nor 6 - 4: 8 - 3 = 5.
    expect(hit([], { av: 6, rules: [`${F}rust1`, `${F}rust3`] })).toBe(10);
    expect(hit([], { av: 6, rules: [`${F}rust3`, `${F}rust1`] })).toBe(10);
  });
  it('rule.2-1-2 (500): a rule can say that its copies stack', () => {
    // +2 twice: 5 + 3 + 4 - 1 = 11.
    expect(hit(['blessStack', 'blessStack'])).toBe(4);
  });
  const later = (vals: [rule: string, long: boolean][]): number[] => {
    // A attacks the wolf, then A's activation ends, then B attacks it. Both roll a 5: 8 damage before AV.
    const t = T(['AWB.'], { A: H(), W: wolf({ hp: 30 }), B: H() }).run((g) => { for (const [r, long] of vals) attach(g, g.s.units[1], F + r, 0, long ? expiry('roundEnd', 1) : { t: 'actEnd', u: 0, n: 1 }); });
    const a = t.start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp;
    t.end();
    const b = t.start('B').dice([10, 5]).act('attack:0', 'W').u('W').hp;
    return [30 - a, a - b];
  };
  it('rule.2-1-2 (500): when two are equal, the one with the longest remaining duration applies', () => {
    // AV 1 + 3 = 4 for both attacks: 8 - 4 = 4, whichever copy came first.
    expect(later([['plate3', false], ['plate3', true]])).toEqual([4, 4]);
    expect(later([['plate3', true], ['plate3', false]])).toEqual([4, 4]);
  });
  it('rule.2-1-2 (500): when the applied instance ends, a weaker one goes on', () => {
    // +3 until the end of A's activation: 8 - 4 = 4. Then +1: 8 - 2 = 6.
    if (!C.rules.has(`${F}plate1`)) C.load({ batch: 'rules-1.fixture', source: '500', rules: { [`${F}plate1`]: { name: 'Test Plate', mods: [{ q: 'av', v: 1 }] } } });
    expect(later([['plate3', false], ['plate1', true]])).toEqual([4, 6]);
  });
  it('rule.2-1-2 (500): when they cannot be compared numerically, the most recent one applies', () => {
    // Both are called Test Skin: Resistant to fire, or to ice. Fire damage of 6 is 3 only while the fire copy is the newer one.
    const burnt = (rules: string[]): number => 15 - T(['A..W'], { A: H(), W: wolf({ rules: rules.map((r) => F + r) }) }).start('A').dice([8, 6]).act(ab('bolt'), 'W').u('W').hp;
    expect([burnt(['skinFire', 'skinIce']), burnt(['skinIce', 'skinFire'])]).toEqual([6, 3]);
  });
  it('rule.2-1-2 (500): two areas with the same name affect a combatant once', () => {
    // +2 and not +4: 5 + 3 + 2 - 1 = 9.
    const t = T(['AW..'], { A: H(), W: wolf() }).set((s) => { for (let i = 0; i < 2; i++) s.zones.push({ id: s.nextId++, r: `${F}ground`, own: 0, side: 0, name: 'Test Ground', cells: [0, 24], until: expiry('roundEnd', 1) }); });
    expect(t.start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp).toBe(6);
  });
  it('rule.2-1-2 (500): two Auras with the same name affect a combatant once', () => {
    // +1 and not +2: 5 + 3 + 1 - 1 = 8.
    const t = T(['AW..', 'BC..'], { A: H(), W: wolf(), B: H(sword, ['banner']), C: H(sword, ['banner']) });
    expect(t.start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp).toBe(7);
  });
  it('rule.2-1-2 (500): of two bonus dice with one name, the larger one is rolled, in either order', () => {
    // 5 + 3 - 1 = 7, and one 1d6 fire (4): 11.
    for (const rules of [['ember', 'ember4'], ['ember4', 'ember']]) { const t = T(['AW'], { A: H(sword, rules), W: wolf() }).start('A').dice([10, 5], [6, 4]).act('attack:0', 'W'); expect([t.left, t.u('W').hp]).toEqual([0, 4]); }
  });
  const lost = (rules: string[]): number => 20 - T(['A'], { A: H(sword, rules) }).round().u('A').hp;
  it('rule.2-1-2 (500): of two ongoing effects with one name that do something each round, only one does it', () => {
    // 2 HP at the end of the round, twice under the name Test Thorn: 2, not 4. With different names: 2 + 4.
    expect([lost(['thorn2']), lost(['thorn2', 'thorn2b']), lost(['thorn2', 'briar4'])]).toEqual([2, 2, 6]);
  });
  it('rule.2-1-2 (500): of two such effects, the one with the stronger number does it, whichever came last', () => {
    // 2 HP and 3 HP, both called Test Thorn: 3.
    expect([lost(['thorn2', 'thorn3']), lost(['thorn3', 'thorn2'])]).toEqual([3, 3]);
  });
  it('rule.2-1-2 (500): instantaneous effects with one name resolve normally, each time', () => {
    // 3 HP twice.
    const t = T(['AB..'], { A: H(), B: H(sword, [], { hp: 10 }) }).start('A').act(ab('mend'), 'B').act(ab('mend'), 'B');
    expect(t.u('B').hp).toBe(16);
  });
  it('rule.2-1-2 (500): conditions follow 5.9 instead: a second Poisoned keeps the larger die', () => {
    const t = T(['A...'], { A: H(sword, [], { cond: { poisoned: 4 } }) }).run((g) => { addCond(g, g.s.units[0], 'poisoned', { d: 6 }); });
    expect(t.u('A').cond.filter((c) => c.c === 'poisoned').map((c) => c.d)).toEqual([6]);
  });
  it('rule.2-1-2.bookkeeping-aid (502): the game notes who made an ongoing effect and when it ends, and ends it then', () => {
    const t = T(['AB..'], { A: H(), B: H() }).run((g) => { attach(g, g.s.units[0], `${F}bless3`, 1, expiry('roundEnd', 1)); });
    const mine = (): { own: number; until?: Expiry }[] => t.u('A').rules.filter((r) => r.r === `${F}bless3`).map(({ own, until }) => ({ own, until }));
    expect(mine()).toEqual([{ own: 1, until: { t: 'roundEnd', r: 1 } }]);
    t.round();
    expect(mine()).toEqual([]);
  });
});

/* ------------------------------------------------- 2.2 and 2.3: Checks */

describe('Ability scores and Checks (506 to 529)', () => {
  const thp = (score: number, die: number, more: Partial<Who> = {}): number => T(['A...'], { A: { ...H(), plain: [score, 0, 0, 0], ...more } }).start('A').dice([20, die]).act(ab('str')).u('A').thp;
  it('rule.2-2 (506): scores can be negative', () => {
    // STR -1: a 13 makes 12 and passes, a 12 makes 11 and fails.
    expect([thp(-1, 13), thp(-1, 12)]).toEqual([5, 2]);
  });
  it('rule.2-2 (506): scores have no maximum, and STR adds to melee damage', () => {
    // STR 12: a 2 makes 14 and passes. A longsword attack of 2 + 12 - 1 = 13.
    expect(thp(12, 2)).toBe(5);
    const t = T(['AW..'], { A: { ...H(), plain: [12, 0, 0, 0] }, W: wolf() }).start('A').dice([10, 2]).act('attack:0', 'W');
    expect(t.u('W').hp).toBe(2);
  });
  it('rule.2-2 (506): DEX is for ranged accuracy: it adds to a bow, and STR does not', () => {
    // STR 3 and DEX 2: 4 + 2 - 1 = 5.
    expect(T(['A..W'], { A: H(bow), W: wolf() }).start('A').dice([6, 4]).act('attack:0', 'W').u('W').hp).toBe(10);
  });
  it('rule.2-2 (506): Monsters never have or use ability scores', () => {
    const t = T(['AW..'], { A: H(), W: wolf() }).start('A');
    expect(t.u('W').ab).toBeNull();
    // Bite: 1d8 (5) + 2 = 7, and nothing else.
    expect(t.dice([8, 5]).act(ab('provoke'), 'W').u('A').hp).toBe(13);
  });
  it('rule.2-2 (506): a Summon without the listed score makes the Check with +0', () => {
    // 12 passes (7 Temporary HP), 11 fails (Weakened). A Monster would fail without a roll.
    const roll = (die: number): [number, boolean] => { const t = T(['A..S'], { A: H(), S: { m: 'mon.summon.dire-wolf', side: 0 } }).start('A').dice([20, die]).act(ab('force'), 'S'); expect(t.left).toBe(0); return [t.u('S').thp, t.u('S').cond.some((c) => c.c === 'weakened')]; };
    expect([roll(12), roll(11)]).toEqual([[7, false], [0, true]]);
  });
  it('rule.2-2 (506): a Hireling rolls Checks, with +0 for scores that its profile omits', () => {
    const roll = (die: number): number => T(['A..K'], { A: H(), K: { hire: 'hire.sellsword' } }).start('A').dice([20, die]).act(ab('force'), 'K').u('K').thp;
    expect([roll(12), roll(11)]).toEqual([7, 0]);
  });
  it('rule.2-3 (519): 12 or higher succeeds, and 11 or lower fails', () => {
    // STR 3: 9 + 3 = 12, and 8 + 3 = 11.
    expect([thp(3, 9), thp(3, 8)]).toEqual([5, 2]);
  });
  it('rule.2-3 (519): the rule names the ability: a better score in another one does not help', () => {
    // The Check is STR (-1), not DEX (5): 12 - 1 = 11.
    expect(thp(-1, 12, { plain: [-1, 5, 5, 5] })).toBe(2);
  });
  it('rule.2-3 (519): a natural 1 always fails and is a Critical Failure', () => {
    // STR 11 would make 12.
    const t = T(['A...'], { A: { ...H(), plain: [11, 0, 0, 0] } }).start('A').dice([20, 1]).act(ab('fumble'));
    expect(t.u('A').cond.map((c) => c.c)).toContain('prone');
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 1, total: 12, ok: false, fumble: true });
    // An ordinary failure is not a Critical Failure.
    const u = T(['A...'], { A: H() }).start('A').dice([20, 2]).act(ab('fumble'));
    expect(u.u('A').cond).toEqual([]);
    expect(u.u('A').thp).toBe(2);
  });
  it('rule.2-3 (519): a natural 20 always succeeds and is a Critical Success', () => {
    // STR -9: 20 - 9 = 11.
    const t = T(['A...'], { A: { ...H(), plain: [-9, 0, 0, 0] } }).start('A').dice([20, 20]).act(ab('str'));
    expect(t.u('A').thp).toBe(5);
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 20, total: 11, ok: true, crit: true });
  });
  it('rule.2-3 (519): a d20 that is not a Check has no natural 1: 1d20 damage of 1 deals 1', () => {
    expect(T(['A..W'], { A: H(), W: wolf() }).start('A').dice([20, 1]).act(ab('d20'), 'W').u('W').hp).toBe(14);
  });
  it('rule.2-3 (519): a Monster does not roll: the normal failure applies, never the Critical Failure', () => {
    const t = T(['A..W'], { A: H(), W: wolf() }).start('A').dice().act(ab('force'), 'W');
    expect(t.u('W').cond.map((c) => c.c)).toEqual(['weakened']);
    expect([t.u('W').thp, t.evs('roll').length]).toEqual([0, 0]);
  });
  it('rule.2-3 (519): a Monster that is Immune to the effect does not suffer it', () => {
    expect(T(['A..W'], { A: H(), W: wolf({ rules: [`${F}firm`] }) }).start('A').dice().act(ab('force'), 'W').u('W').cond).toEqual([]);
  });
  it('rule.2-3 (519): a Power that forces a Check on a Monster of higher LVL than the caster has Disadvantage on its Casting Check', () => {
    // INT 3, Level 1. LVL 2 is higher: 2d20, keep the lower: 9 + 3 = 12.
    const cast = (p: string, w: Who, ...r: [number, number][]): Table => T(['A..W'], { A: H(sword, [], { plain: [0, 0, 3, 0], nrg: 3, rec: { powers: [F + p] } }), W: w }).start('A').dice(...r).act(`power:${F}${p}`, 'W');
    const t = cast('hex', wolf(), [20, 15], [20, 9]);
    expect([t.left, t.evs('check')[0].total, t.u('W').cond.map((c) => c.c)]).toEqual([0, 12, ['weakened']]);
    const no = cast('hex', wolf(), [20, 15], [20, 8]);
    expect([no.left, no.u('W').cond]).toEqual([0, []]);
    // LVL 1 is not higher than Level 1: one die.
    const same = cast('hex', gob(), [20, 9]);
    expect([same.left, same.u('W').cond.map((c) => c.c)]).toEqual([0, ['weakened']]);
    // A Power without a Check for the target: one die, whatever the LVL.
    const dart = cast('dart', wolf(), [20, 9], [8, 4]);
    expect([dart.left, dart.u('W').hp]).toEqual([0, 11]);
  });
  it('rule.2-3 (519): one Monster of higher LVL among those in the area is enough for the Disadvantage', () => {
    const cast = (w: Who, ...r: [number, number][]): number => { const t = T(['A..GW'], { A: H(sword, [], { plain: [0, 0, 3, 0], nrg: 3, rec: { powers: [`${F}quell`] } }), G: gob(), W: w }).start('A').dice(...r).act(`power:${F}quell`, { at: [3, 0] }); expect(t.left).toBe(0); return t.s.units.filter((u) => u.cond.some((c) => c.c === 'weakened')).length; };
    expect(cast(wolf(), [20, 9], [20, 15])).toBe(2);
    expect(cast(gob(), [20, 9])).toBe(2);
  });
  it('rule.2-3 (519): the same holds for a scroll', () => {
    // A Wizard may use the Scroll of Sleep without Disadvantage. INT 3: 9 + 3 = 12, and 8 + 3 = 11.
    const read = (w: Who, ...r: [number, number][]): string[] => { const t = T(['A..W'], { A: H([{ e: SLEEP, q: 1 }], [], { plain: [0, 0, 3, 0], rec: { cls: 'cls.wizard' } }), W: w }).start('A').dice(...r).act('item:0', 'W'); expect(t.left).toBe(0); return t.u('W').cond.map((c) => c.c); };
    expect(read(gob(), [20, 9])).toContain('sleeping');
    expect(read(wolf(), [20, 15], [20, 9])).toContain('sleeping');
    expect(read(wolf(), [20, 9], [20, 8])).toEqual([]);
  });
  it('rule.2-3 (519): a Monster passes every Terrain Check without a roll, and a Hero or Summon rolls it', () => {
    const go = (who: Who, ...r: [number, number][]): number => T(['A..X'], { A: H(), X: who }).start('A').dice(...r).act(ab('terrain'), 'X').u('X').thp;
    expect(go(wolf())).toBe(7);
    // DEX 2: 9 + 2 = 11 fails. A Summon has +0: 12 passes.
    expect(go(H(), [20, 9])).toBe(0);
    expect(go({ m: 'mon.summon.dire-wolf', side: 0 }, [20, 12])).toBe(7);
  });
  it('rule.2-3 (519): a Check that an ability calls for is not a Terrain Check, even when the ability makes terrain', () => {
    const t = T(['A..W'], { A: H(), W: wolf() }).start('A').dice().act(ab('quake'), 'W');
    expect([t.u('W').thp, t.u('W').cond.map((c) => c.c)]).toEqual([0, ['weakened']]);
  });
});

/* ------------------------------------------------ 2.4: Advantage and Disadvantage */

describe('Advantage and Disadvantage (533 to 543)', () => {
  /** A's longsword (1d10 + 3) against a Dire Wolf (15 HP, AV 1). Returns the table after the scripted dice, all of which must be used. */
  const swing = (rules: string[], ...r: [number, number][]): Table => { const t = T(['AW..'], { A: H(sword, rules), W: wolf() }).start('A').dice(...r).act('attack:0', 'W'); expect(t.left).toBe(0); return t; };
  it('rule.2-4 (533): Advantage adds one die and ignores the lowest', () => {
    // 3 and 8: 8 + 3 - 1 = 10.
    expect(swing(['adv'], [10, 3], [10, 8]).u('W').hp).toBe(5);
  });
  it('rule.2-4 (533): Disadvantage adds one die and ignores the highest', () => {
    // 3 and 8: 3 + 3 - 1 = 5.
    expect(swing(['dis'], [10, 3], [10, 8]).u('W').hp).toBe(10);
  });
  it('rule.2-4 (533): with 2 base dice only one die is added, and only the single lowest or highest is ignored', () => {
    // 2, 5, and 7. Advantage keeps 5 and 7: 12 + 3 - 1 = 14. Disadvantage keeps 2 and 5: 7 + 3 - 1 = 9.
    expect(swing(['die', 'adv'], [10, 2], [10, 5], [10, 7]).u('W').hp).toBe(1);
    expect(swing(['die', 'dis'], [10, 2], [10, 5], [10, 7]).u('W').hp).toBe(6);
  });
  it('rule.2-4 (533): only base damage dice are affected: a bonus die is rolled once', () => {
    // 3 and 8 on the d10, then 1d6 fire (4): 8 + 3 - 1 + 4 = 14. AV does not touch the fire.
    expect(swing(['ember', 'adv'], [10, 3], [10, 8], [6, 4]).u('W').hp).toBe(1);
  });
  it('rule.2-4 (533): a Total Miss is read from the retained dice', () => {
    // Disadvantage with 1 and 9 retains the 1, and 1, 1, and 9 retains both 1s. Advantage with 1 and 4 retains the 4: 4 + 3 - 1 = 6.
    expect(swing(['dis'], [10, 1], [10, 9]).u('W').hp).toBe(15);
    expect(swing(['die', 'dis'], [10, 1], [10, 9], [10, 1]).u('W').hp).toBe(15);
    expect(swing(['adv'], [10, 1], [10, 1]).u('W').hp).toBe(15);
    expect(swing(['adv'], [10, 1], [10, 4]).u('W').hp).toBe(9);
  });
  it('rule.2-4 (533): a Critical Hit and exploding dice are read from the retained dice', () => {
    // Disadvantage with 10 and 4 retains the 4: 4 + 3 - 1 = 6, no explosion, and no Bleeding.
    const no = swing(['dis'], [10, 10], [10, 4]);
    expect([no.u('W').hp, no.u('W').cond]).toEqual([9, []]);
    // Advantage with 10 and 10 retains one 10, so one die explodes, and that die has no Advantage: 10 + 2 + 3 - 1 = 14.
    const yes = swing(['adv'], [10, 10], [10, 10], [10, 2]);
    expect([yes.u('W').hp, yes.u('W').cond.map((c) => c.c)]).toEqual([1, ['bleeding']]);
  });
  it('rule.2-4 (533): Advantage and Disadvantage cancel, however many there are of either', () => {
    // One die: 5 + 3 - 1 = 7.
    for (const rules of [['adv', 'dis'], ['adv', 'adv2', 'dis'], ['adv', 'dis', 'dis2']]) expect(swing(rules, [10, 5]).u('W').hp).toBe(8);
  });
  it('rule.2-4 (533): several Advantages, or several Disadvantages, count as one', () => {
    // Two dice and not three.
    expect(swing(['adv', 'adv2'], [10, 3], [10, 8]).u('W').hp).toBe(5);
    expect(swing(['dis', 'dis2'], [10, 3], [10, 8]).u('W').hp).toBe(10);
  });
  it('rule.2-4 (533): for a Check the affected type is the d20', () => {
    const check = (rules: string[], ...r: [number, number][]): number => { const t = T(['A...'], { A: H(sword, rules) }).start('A').dice(...r).act(ab('str')); expect(t.left).toBe(0); return t.u('A').thp; };
    // STR 3. 2 and 9: Advantage makes 12, and Disadvantage 5.
    expect([check(['adv'], [20, 2], [20, 9]), check(['dis'], [20, 2], [20, 9]), check(['adv', 'dis', 'dis2'], [20, 9])]).toEqual([5, 2, 5]);
    // A natural 20 that is ignored is no success: 5 + 3 = 8. A natural 1 that is ignored is no failure: 9 + 3 = 12.
    expect([check(['dis'], [20, 20], [20, 5]), check(['adv'], [20, 1], [20, 9])]).toEqual([2, 5]);
  });
  it('rule.2-4 (533): a roll with more than one die type affects the type with the most sides', () => {
    // The Frost Giant's Greataxe is 2d8 slashing + 1d6 ice (9336): Advantage rolls 3d8, keeps the best two, and rolls 1d6 once.
    const t = T(['AFFF', '.FFF', '.FFF'].map((r) => r.replace(/F/g, '.')), { A: H(sword, [], { hp: 40 }), F: { m: 'mon.frost-giant' } });
    put(t, 'F', 1, 0).start('A').dice([2, 1], [8, 2], [8, 5], [6, 3], [8, 6]).act(ab('provokeAdv'), 'F');
    // The d2 chooses between its two attacks, and the added die is rolled last. 5 + 6 + 3 = 14.
    expect([t.left, t.u('A').hp]).toEqual([0, 26]);
  });
});

describe('The table of attack modifiers (547 to 566)', () => {
  const of = (t: Table, b = 'attack:0', who = 'W'): string => mode(lastRoll(t.start('A').act(b, who)));
  it('rule.2-4-1 (547): higher elevation, by 2" or more: Advantage. Lower elevation: nothing', () => {
    const shot = (rows: string[], a: [number, number], w: [number, number]): string => of(put(put(T(rows, { A: H(bow), W: wolf() }), 'A', ...a), 'W', ...w));
    expect([shot(['2....'], [0, 0], [4, 0]), shot(['1....'], [0, 0], [4, 0]), shot(['2....'], [4, 0], [0, 0])]).toEqual(['adv', 'normal', 'normal']);
    // Reach works with 2" of vertical separation (961).
    expect(of(put(T(['2....'], { A: H(glaive), W: wolf() }), 'A', 0, 0).set((s) => { stand(s, s.units[1], 1); }))).toBe('adv');
  });
  it('rule.2-4-1 (547): a damaging Power from higher ground is not an attack, and has no Advantage', () => {
    // 953 speaks of attacks, and a Power is not one unless a rule says so (1896, ruling R-04). One d20, and one d8.
    const t = put(T(['2....'], { A: H(sword, [], { plain: [0, 0, 3, 0], nrg: 3, rec: { powers: [`${F}dart`] } }), W: wolf() }), 'A', 0, 0);
    stand(t.s, t.u('W'), 4);
    expect(t.start('A').dice([20, 12], [8, 4]).act(`power:${F}dart`, 'W').u('W').hp).toBe(11);
  });
  it('rule.2-4-1 (547): the first attack while Hidden: Advantage, and only the first', () => {
    // A stands in Cover Terrain, 5" away, and is Hidden. The first shot has Advantage and ends Hidden. The second has only the Disadvantage of 5.7.
    const t = put(T(['c.....'], { A: H(bow, [], { hidden: true }), W: wolf() }), 'A', 0, 0);
    stand(t.s, t.u('W'), 5);
    expect(of(t)).toBe('adv');
    expect(t.u('A').cond.some((c) => c.c === 'hidden')).toBe(false);
    expect(mode(lastRoll(t.act('attack:0', 'W')))).toBe('dis');
  });
  it('rule.2-4-1 (547): a Prone target: Advantage for melee, Disadvantage for ranged from more than 2" away', () => {
    const vs = (rows: string[], items: { e: string; q: number }[], b = 'attack:0'): string => of(T(rows, { A: H(items), W: wolf({ cond: { prone: true } }) }), b);
    expect(vs(['AW'], sword)).toBe('adv');
    // 2" is not more than 2". Two diagonal squares are 3".
    expect([vs(['A.W'], bow), vs(['A..W'], bow), vs(['A..', '...', '..W'], bow), vs(['A.W'], knives, 'attack:0:thrown'), vs(['A..W'], knives, 'attack:0:thrown')]).toEqual(['normal', 'dis', 'dis', 'normal', 'dis']);
  });
  it('rule.2-4-1 (547): an attacker who swims in Deep Water: Disadvantage', () => {
    const t = put(T(['=....'], { A: H(), W: wolf() }), 'A', 0, 0);
    stand(t.s, t.u('W'), 1);
    expect(of(t)).toBe('dis');
    // Shallow Water does not.
    const s = put(T(['~....'], { A: H(), W: wolf() }), 'A', 0, 0);
    stand(s.s, s.u('W'), 1);
    expect(of(s)).toBe('normal');
  });
  it('rule.2-4-1 (547): an attacker who is Blinded or Weakened: Disadvantage', () => {
    for (const c of ['blinded', 'weakened'] as const) expect(of(T(['AW'], { A: H(sword, [], { cond: { [c]: true } }), W: wolf() }))).toBe('dis');
  });
  it('rule.2-4-1 (547): an attacker who is Frightened by the target: Disadvantage, but not against another target', () => {
    const t = (who: string): string => of(T(['XAW'], { A: H(), W: wolf(), X: wolf() }).run((g) => { addCond(g, g.s.units[0], 'frightened', { by: 1, of: 1 }); }), 'attack:0', who);
    expect([t('W'), t('X')]).toEqual(['dis', 'normal']);
  });
  it('rule.2-4-1 (547): a target with Cover: Disadvantage for a ranged and for a thrown weapon attack, and never for melee', () => {
    // Impassable Terrain gives Cover and does not block LOS (844).
    expect(of(T(['A.i.W'], { A: H(bow), W: wolf() }))).toBe('dis');
    expect(of(T(['A.i.W'], { A: H(knives), W: wolf() }), 'attack:0:thrown')).toBe('dis');
    expect(of(T(['A...W'], { A: H(bow), W: wolf() }))).toBe('normal');
    // A glaive has Reach: 2 squares, across the same obstacle.
    expect(of(T(['AiW'], { A: H(glaive), W: wolf() }))).toBe('normal');
  });
  it('rule.2-4-1 (547): a target with Cover: Disadvantage for a non-area damaging Power, and none for an area', () => {
    const cast = (p: string, target: On, ...r: [number, number][]): number => { const t = T(['A.i.W'], { A: H(sword, [], { plain: [0, 0, 3, 0], nrg: 3, rec: { powers: [F + p] } }), W: wolf() }).start('A').dice(...r).act(`power:${F}${p}`, target); expect(t.left).toBe(0); return t.u('W').hp; };
    // The dart keeps the lower of 6 and 4, and its Casting Check, which is made against a covered target, has Disadvantage too (816).
    // The blast rolls one die for each: 6. Fire ignores AV.
    expect(cast('dart', 'W', [20, 12], [20, 13], [8, 6], [8, 4])).toBe(11);
    expect(cast('blast', { at: [4, 0] }, [20, 12], [8, 6])).toBe(9);
  });
  it('rule.2-4-1 (547): Cover does nothing to a damaging ability that is neither a weapon attack nor a Power', () => {
    // The row of 558, and 816, name weapon attacks and Powers only: one die.
    expect(mode(lastRoll(T(['A.i.W'], { A: H(), W: wolf() }).start('A').act(ab('bolt'), 'W')))).toBe('normal');
  });
  it('rule.2-4-1 (547): an Invisible target: Disadvantage when adjacent, no target when not, and nothing for an attacker who ignores it', () => {
    const inv = { cond: { invisible: true } } as const;
    expect(of(T(['AW'], { A: H(), W: wolf(inv) }))).toBe('dis');
    expect(T(['A.W'], { A: H(glaive), W: wolf(inv) }).start('A').no('attack:0', 'W')).not.toBeNull();
    expect(T(['A.W'], { A: H(bow), W: wolf(inv) }).start('A').no('attack:0', 'W')).not.toBeNull();
    expect(of(T(['AW'], { A: H(sword, ['keen']), W: wolf(inv) }))).toBe('normal');
  });
  it('rule.2-4-1 (547): a Reflex Attack: Disadvantage', () => {
    const t = T(['AB...'], { A: H(), B: H(sword, [], { side: 1 }) }).start('A').say('react.reflex');
    // The lower of 4 and 9: 4 + 3 = 7.
    t.dice([10, 4], [10, 9]).move(0, 2);
    expect([t.left, t.u('A').hp, t.u('B').ap]).toEqual([0, 13, 2]);
  });
  it('rule.2-4-1 (547): the second and later weapon attack of a Hero in one activation: Disadvantage, and a new activation starts again', () => {
    const t = T(['AW'], { A: H(), W: wolf({ hp: 90 }) }).start('A'), m: string[] = [];
    for (let i = 0; i < 3; i++) m.push(mode(lastRoll(t.act('attack:0', 'W'))));
    expect(m).toEqual(['normal', 'dis', 'dis']);
    t.end();
    expect(mode(lastRoll(t.round().start('A').act('attack:0', 'W')))).toBe('normal');
  });
  it('rule.2-4-1 (547): the second attack: Disadvantage for a Hireling, and not for a Summon', () => {
    const two = (who: Who): string[] => { const t = T(['AW'], { A: who, W: wolf({ hp: 90 }) }).start('A'), id = `nat:${t.u('A').nat[0]}`; return [0, 1].map(() => mode(lastRoll(t.act(id, 'W')))); };
    expect(two({ hire: 'hire.sellsword' })).toEqual(['normal', 'dis']);
    expect(two({ m: 'mon.summon.dire-wolf', side: 0 })).toEqual(['normal', 'normal']);
  });
  it('rule.2-4-1 (547): nothing else in the core rules modifies an attack: no flanking, and no penalty for shooting at an adjacent enemy', () => {
    // An ally on the far side of the target.
    expect(of(T(['AWB'], { A: H(), W: wolf(), B: H() }))).toBe('normal');
    expect(of(T(['AW'], { A: H(bow), W: wolf() }))).toBe('normal');
    // Conditions of the target that are not in the table.
    for (const c of ['blinded', 'weakened', 'slowed', 'immobilized', 'bleeding', 'burning'] as const) expect(of(T(['AW'], { A: H(), W: wolf({ cond: { [c]: true } }) })), c).toBe('normal');
  });
  it('rule.2-4-1 (547): an extra base die is not Advantage: it does not cancel Disadvantage', () => {
    // Weakened with one extra die: 3 dice, and the highest is ignored: 2 + 5 + 3 - 1 = 9.
    const t = T(['AW'], { A: H(sword, ['die'], { cond: { weakened: true } }), W: wolf() }).start('A').dice([10, 7], [10, 2], [10, 5]).act('attack:0', 'W');
    expect([t.left, t.u('W').hp]).toEqual([0, 6]);
  });
  it('rule.2-4-1 (547): the modifiers of attacks do not touch other rolls: a Weakened Hero makes Checks normally', () => {
    const t = T(['A...'], { A: H(sword, [], { cond: { weakened: true } }) }).start('A').dice([20, 9]).act(ab('str'));
    expect([t.left, t.u('A').thp]).toEqual([0, 5]);
  });
  it('rule.2-4-1 (547): an Off-Hand Weapon always rolls exactly 1 base damage die, whatever adds dice', () => {
    // Mace (primary) and club (off-hand), with one extra base die from a general rule. The mace rolls 2d6, and the club 1d4 (2724).
    const pair = [{ e: 'wpn.mace', q: 1 }, { e: 'wpn.club', q: 1 }], who = { A: H(pair, ['die']), W: wolf() };
    const t = T(['AW'], who).start('A').dice([6, 2], [6, 3]).act('attack:0', 'W');
    expect([t.left, t.u('W').hp]).toEqual([0, 15 - (2 + 3 + 3 - 1)]);
    const o = T(['AW'], who).start('A').dice([4, 2]).act('attack:1', 'W');
    expect([o.left, o.u('W').hp]).toEqual([0, 15 - (2 + 3 - 1)]);
    // As the second weapon attack it has Disadvantage: one die is added to that one, and the higher is ignored. 2 + 3 - 1 = 4 again.
    const d = T(['AW'], { ...who, W: wolf({ hp: 30 }) }).start('A').dice([6, 2], [6, 3], [4, 3], [4, 2]).act('attack:0', 'W').act('attack:1', 'W');
    expect([d.left, d.u('W').hp]).toEqual([0, 30 - 7 - 4]);
  });
});

/* ------------------------------------------- 2.5: Action Points and Summons */

const SW = 'mon.summon.dire-wolf';
/** A real battle, on open ground: Hero A with a Summon S against Hero B, all of them bare. Returns every question of the first round, and the final state. */
const battle = (seed = 1): { asks: { side: number; point: string; title: string; units: number[] }[]; s: State } => {
  const was = SETUP.build, asks: { side: number; point: string; title: string; units: number[] }[] = [];
  const rec = (name: string) => ({ id: name, name, anc: '', bg: '', cls: '', lvl: 1, ab: [3, 0, 0, 0] as [number, number, number, number], hpMax: 20, luckMax: 0, nrgMax: 0, wounds: 0, injuries: [], talents: [], powers: [], items: [], fixed: { spd: 5 } });
  try {
    SETUP.build = (s) => { group(s, 'Group 1', 0, true); stand(s, s.units[0], 0); stand(s, s.units[1], 100); stand(s, enlist(s, actor(s, D.profile(SW), { side: 0, name: 'S' })), 50); };
    let r = engine.newGame({ seed, mode: 'pvpve', profile: 'core', scenario: 'test', size: 1 }, { map: board(['A...'], {}), parties: [{ side: 0, name: 'Party', heroes: [rec('A')], leader: 0 }, { side: 1, name: 'Rivals', heroes: [rec('B')], leader: 0 }] });
    while (r.state.ask && r.state.round === 1) { const q = r.state.ask; asks.push({ side: q.side, point: q.point, title: q.title, units: q.options.map((o) => o.u ?? -1) }); r = engine.step(r.state, engine.fallback(r.state, q)); }
    return { asks, s: r.state };
  } finally { SETUP.build = was; }
};

describe('Action Points and Summon limits (570 to 592)', () => {
  it('rule.2-5 (570): Heroes begin each round with 3 AP, Hirelings with 2, and Summons with 2, and nothing is saved up', () => {
    const t = T(['A.B.K.S.W'], { A: H(sword, [], { ap: 1 }), B: H(), K: { hire: 'hire.sellsword', ap: 0 }, S: { m: SW, side: 0 }, W: wolf() }).round();
    expect(['A', 'B', 'K', 'S'].map((w) => t.u(w).ap)).toEqual([3, 3, 2, 2]);
    // Monsters do not use AP.
    expect(t.u('W').ap).toBe(0);
  });
  it('rule.2-5 (570): nobody can take an action that costs more AP than they have', () => {
    const t = T(['A...'], { A: H(sword, [], { ap: 2 }) }).start('A');
    expect(t.no(ab('dear'))).toBeNull();
    expect(t.move(1, 0).no(ab('dear'))).not.toBeNull();
    expect(() => t.act(ab('dear'))).toThrow();
    expect(t.u('A')).toMatchObject({ ap: 1, thp: 0 });
  });
  it('rule.2-5 (570): a Summon created during a round has its full 2 AP at once, and can use them in the same round', () => {
    const t = T(['A...W'], { A: H(), W: wolf() }).start('A').act(ab('wolf')), id = t.s.units.length - 1;
    expect(t.u(id)).toMatchObject({ kind: 'summon', ap: 2, side: 0 });
    t.end();
    if (t.ask?.title === 'idle') t.start(id);
    expect(t.act('wait').act('wait').u(id).ap).toBe(0);
  });
  const three = (more: Record<string, Who> = {}, pick?: string): Table => { const t = T(['A..S.Z', '......', '.M.N..'], { A: H(), S: { m: SW, side: 0 }, Z: { m: SW, side: 0 }, ...more }).start('A'); if (pick) t.say(pick); return t.act(ab('wolf')); };
  const summons = (t: Table): number[] => t.s.units.filter((u) => u.at === 'in' && u.kind === 'summon' && u.side === 0).map((u) => u.id);
  it('rule.2-5-1 (578): with a third allied Summon, the player chooses which of the three is dispelled: here an old one', () => {
    const t = three({}, 'Z'), q = t.asked.find((x) => x.options.length === 3 && x.options.every((o) => o.u !== undefined))!;
    // A is 0, S is 1, Z is 2, and the new wolf is 3.
    expect([q.side, q.options.map((o) => o.u)]).toEqual([0, [1, 2, 3]]);
    expect(summons(t)).toEqual([1, 3]);
    expect(t.u('Z').at).toBe('gone');
  });
  it('rule.2-5-1 (578): the new Summon can be the one that is dispelled', () => {
    // The kit answers with the option id, and 3 is the new wolf.
    const t = T(['A..S.Z'], { A: H(), S: { m: SW, side: 0 }, Z: { m: SW, side: 0 } }).start('A').say('24', '3').act(ab('wolf'));
    expect(summons(t)).toEqual([1, 2]);
  });
  it('rule.2-5-1 (578): "when summoned" effects happen only if the new Summon stays', () => {
    const go = (pick: string): number => T(['A..S.Z'], { A: H(sword, ['greeting']), S: { m: SW, side: 0 }, Z: { m: SW, side: 0 } }).start('A').say('24', pick).act(ab('wolf')).u('A').thp;
    expect([go('3'), go('1')]).toEqual([0, 5]);
  });
  it('rule.2-5-1 (578): the Summons of a rival party, and those of Monsters, do not count', () => {
    // One Summon of ours, two of the rivals, and two on the Monsters' side: the second of ours stays without a question.
    const t = T(['A..S...', '.......', '.M.N.P.Q'], { A: H(), S: { m: SW, side: 0 }, M: { m: SW, side: 1 }, N: { m: SW, side: 1 }, P: { m: SW }, Q: { m: SW } }).start('A').act(ab('wolf'));
    expect(t.asked.some((q) => q.options.some((o) => o.u !== undefined))).toBe(false);
    expect(t.s.units.filter((u) => u.at === 'in' && u.kind === 'summon').length).toBe(6);
  });
  it('rule.2-5-1 (578): a Summon stays from round to round, until its HP reach 0', () => {
    const t = T(['A..S', '...W'], { A: H(), S: { m: SW, side: 0 }, W: wolf() }).round().round();
    expect(t.u('S').at).toBe('in');
    // 7 HP, AV 0, and a bite of 1d8 (5) + 2.
    t.start('A').dice([8, 5]).act(ab('sic'), 'W', 'S');
    expect([t.u('S').hp, t.u('S').at === 'in']).toEqual([0, false]);
    // It is worth no coins (590).
    expect(t.evs('defeat').at(-1)?.cv ?? 0).toBe(0);
  });
  it('rule.2-5-1 (578): a Summon activates as a combatant of its party in the Party Phase', () => {
    const { asks } = battle(), first = asks.find((q) => q.point === 'activate')!;
    // A is 0, B is 1, and the Summon is 2.
    expect([first.side, first.units]).toEqual([0, [0, 2]]);
    // Each of the three acts once in the round, and the parties alternate: A, B, and S.
    expect([...new Set(asks.filter((q) => q.point === 'act').map((q) => q.title))]).toEqual(['A', 'B', 'S']);
  });
  it('rule.2-5-1 (578): a Summon cannot take Reactions, although it has AP', () => {
    // B leaves the reach of the Summon and of the Hero K. Only K is asked.
    const t = T(['SB...', 'K....'], { S: { m: SW, side: 0 }, K: H(), B: H(sword, [], { side: 1 }) }).start('B').say('react.reflex').free().move(4, 0);
    const who = t.evs('react').map((e) => e.u);
    expect([who, t.u('S').ap]).toEqual([[t.id('K')], 2]);
    expect(t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options.map((o) => o.u))).not.toContain(t.id('S'));
  });
  it('rule.2-5-1 (578): a Summon cannot Interact, Spot, or Hide where a Hero can', () => {
    const at = (who: Who): (string | null)[] => {
      // X stands in Cover from a goblin, which is Hidden 3" away in Cover Terrain, and beside a lever. Not from a Dire Wolf, because of its
      // Keen Senses (9") (7945): "A combatant within 9" of this Monster and in their LOS cannot become Hidden" (7746).
      const t = T(['Xi....', '......'], { X: who, W: { m: 'mon.goblin', hidden: true } }).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: `${F}lever`, name: 'Test Lever', sq: 24, held: -1, acts: [`${F}lever#act.pull`] }); });
      put(t, 'W', 3, 0).start('X');
      const o = t.s.objs[0].id;
      return [t.no(`interact:${o}:${F}lever#act.pull`), t.no('spot', 'W'), t.no('hide')];
    };
    expect(at(H())).toEqual([null, null, null]);
    const no = at({ m: SW, side: 0 });
    expect(no.map((x) => x === null)).toEqual([false, false, false]);
  });
  it('rule.2-5-1 (578): a Summon that carries an objective marker drops it at once in its space', () => {
    const t = T(['A.S'], { A: H(), S: { m: SW, side: 0 } }).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'marker', name: 'Test Marker', sq: 2, held: -1 }); }).run((g) => { takeObj(g, g.s.units[1], g.s.objs[0]); });
    expect(t.s.objs[0]).toMatchObject({ held: -1, sq: 2 });
    expect(t.u('S').carry).toEqual([]);
  });
  it('rule.2-5-1 (578): the printed attack damage of a Summon is complete', () => {
    // 1d8 (5), with no modifier: 5 - AV 1 = 4.
    const t = T(['SW'], { S: { m: SW, side: 0 }, W: wolf() }).start('S').dice([8, 5]).act('nat:mon.summon.dire-wolf.bite', 'W');
    expect([t.left, t.u('W').hp]).toEqual([0, 11]);
  });
});

/* ------------------------------------------------------- 2.6: measurement */

describe('Distances (596 to 610)', () => {
  const javelin = [{ e: 'wpn.javelin', q: 3 }];
  /** Can A at (0, 0) attack a wolf at (x, y) with this button? */
  const hits = (items: { e: string; q: number }[], x: number, y: number, b = 'attack:0', rows = ['A']): boolean => { const t = put(T(rows, { A: H(items), W: wolf() }), 'W', x, y); return t.start('A').no(b, 'W') === null; };
  it('rule.2-6 (596): an orthogonal square counts 1" and a diagonal square 1.5"', () => {
    // A shortbow reaches 12": 8 diagonal squares are 12", 9 are 13.5", and 8 diagonal and 1 orthogonal are 13".
    expect([hits(bow, 12, 0), hits(bow, 13, 0), hits(bow, 8, 8), hits(bow, 9, 9), hits(bow, 9, 8)]).toEqual([true, false, true, false, false]);
    // A javelin reaches 6": 4 diagonal squares are 6", and 4 diagonal and 1 orthogonal are 7".
    expect([hits(javelin, 6, 0, 'attack:0:thrown'), hits(javelin, 7, 0, 'attack:0:thrown'), hits(javelin, 4, 4, 'attack:0:thrown'), hits(javelin, 5, 4, 'attack:0:thrown')]).toEqual([true, false, true, false]);
  });
  it('rule.2-6 (596): half inches are not rounded: 4.5" is not within 4"', () => {
    // 3 diagonal squares are 4.5". 2 diagonal and 1 orthogonal are 4".
    const near = (x: number, y: number): boolean => put(T(['A'], { A: H(), W: wolf() }), 'W', x, y).start('A').no(ab('reach4'), 'W') === null;
    expect([near(3, 3), near(3, 2), near(4, 0), near(4, 1)]).toEqual([false, true, true, false]);
  });
  it('rule.2-6 (596): movement counts in the same way, and what is left of a diagonal is not rounded', () => {
    // Speed 5": 2 diagonal and 2 orthogonal are 5". 3 diagonal are 4.5", and the 0.5" left buys nothing.
    const go = (x: number, y: number, spd?: number): boolean => { const t = T(['A'], { A: H(sword, [], spd ? { spd } : {}) }).start('A'); return engine.path(t.s, 0, 'walk', t.sq(x, y)) !== null; };
    expect([go(5, 0), go(4, 2), go(3, 3), go(4, 3), go(5, 1), go(4, 4)]).toEqual([true, true, true, false, false, false]);
    // Speed 6": 4 diagonal squares are 6".
    expect([go(4, 4, 6), go(5, 4, 6), go(5, 2, 6)]).toEqual([true, false, true]);
  });
  it('rule.2-6 (596): obstacles do not change a distance', () => {
    // 12" across Impassable Terrain, which does not block LOS (844), and 4" straight through a wall where LOS is not asked for.
    expect([hits(bow, 12, 0, 'attack:0', ['A....i']), hits(bow, 13, 0, 'attack:0', ['A....i'])]).toEqual([true, false]);
    expect(put(T(['A.#'], { A: H(), W: wolf() }), 'W', 4, 0).start('A').no(ab('reach4'), 'W')).toBeNull();
  });
  it('rule.2-6 (596): with a target of several squares, one pair must satisfy both range and LOS', () => {
    // The Ogre fills (6, 0) to (7, 1), and a wall stands at (5, 0). The pair to (6, 0) is 6" and blocked. The pair to (6, 1) is 5 + 1.5 = 6.5" and clear.
    const at = (items: { e: string; q: number }[], b: string): boolean => put(T(['A....#'], { A: H(items), O: { m: 'mon.ogre' } }), 'O', 6, 0).start('A').no(b, 'O') === null;
    expect([at(javelin, 'attack:0:thrown'), at(bow, 'attack:0')]).toEqual([false, true]);
    // For a distance alone, the closest squares count: 6".
    expect(put(T(['A....#'], { A: H(), O: { m: 'mon.ogre' } }), 'O', 6, 0).start('A').no(ab('reach6'), 'O')).toBeNull();
  });
  it('rule.2-6 (596): of the legal pairs, the one with the least Cover counts', () => {
    // The Ogre fills (4, 0) to (5, 1). With one obstacle at (3, 0), the line to (4, 1) is clear: y is 1.125 at x = 3. A second one at (3, 1) covers every pair.
    const shot = (rows: string[]): string => mode(lastRoll(put(T(rows, { A: H(bow), O: { m: 'mon.ogre' } }), 'O', 4, 0).start('A').act('attack:0', 'O')));
    expect([shot(['A..i']), shot(['A..i', '...i'])]).toEqual(['normal', 'dis']);
  });
  it('rule.2-6 (596): a distance to a marker is measured to the square that holds it', () => {
    // A lever on (2, 2) can be pulled from the diagonal square (1, 1), and not from (0, 0) or (0, 2).
    const pull = (x: number, y: number): boolean => { const t = put(T(['A'], { A: H() }), 'A', x, y).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: `${F}lever`, name: 'Test Lever', sq: 2 * 24 + 2, held: -1, acts: [`${F}lever#act.pull`] }); }); const b = `interact:${t.s.objs[0].id}:${F}lever#act.pull`; t.start('A'); return engine.actions(t.s, 0).some((a) => a.id === b && !a.no); };
    expect([pull(1, 1), pull(2, 1), pull(0, 0), pull(0, 2)]).toEqual([true, true, false, false]);
  });
  it('rule.2-6 (596): with Cover tied, the shortest range counts', () => {
    // A Prone Ogre whose nearest square is 2" away is not more than 2" away (560), although its other squares are 3" away.
    const shot = (x: number): string => mode(lastRoll(put(T(['A'], { A: H(bow), O: { m: 'mon.ogre', cond: { prone: true } } }), 'O', x, 0).start('A').act('attack:0', 'O')));
    expect([shot(2), shot(3)]).toEqual(['normal', 'dis']);
  });
  it('rule.2-6 (596): anyone may measure and check LOS at any time: looking changes nothing', () => {
    const t = T(['A.i.W'], { A: H(bow), W: wolf() }).start('A'), was = JSON.stringify(t.s);
    engine.actions(t.s, 0); engine.targets(t.s, 0, 'attack:0', []); engine.moves(t.s, 0, 'walk'); engine.path(t.s, 0, 'walk', t.sq(1, 1)); view(t.s, t.u('A'), t.u('W'));
    expect(JSON.stringify(t.s)).toBe(was);
  });
});

describe('Rounding, minimum values, and sizes (612 to 633)', () => {
  it('rule.2-6.universal-rounding (612): fractions are rounded down at once, after each calculation', () => {
    // Level 3. (3 / 2) * 3 is 1 * 3 = 3, and not 4. 3 / 2 + 3 / 2 is 1 + 1 = 2, and not 3.
    const t = (id: string): number => T(['A...'], { A: H(sword, [], { lvl: 3 }) }).start('A').act(ab(id)).u('A').thp;
    expect([t('half'), t('reroot')]).toEqual([3, 2]);
  });
  it('rule.2-6.universal-rounding (612): half damage from Resistant is rounded down', () => {
    // 7 is 3, and 1 is 0.
    const burnt = (r: number): number => 15 - T(['A..W'], { A: H(), W: wolf({ rules: [`${F}fireproof`] }) }).start('A').dice([8, r]).act(ab('bolt'), 'W').u('W').hp;
    expect([burnt(7), burnt(1)]).toEqual([3, 0]);
  });
  it('rule.2-6.universal-rounding (612): distances are not rounded', () => {
    // 1 orthogonal and 1 diagonal square are 2.5". The step costs are kept in half inches: 2 and 3.
    const t = T(['A...'], { A: H() }).start('A'), p = engine.path(t.s, 0, 'walk', t.sq(2, 1))!;
    expect(p.cost).toBe(5);
  });
  it('rule.2-6.minimum-values (614): AV, damage, Speed, AP, and HP do not fall below 0', () => {
    // AV 1 - 9 is 0: 5 + 3 = 8, and not more.
    expect(T(['AW'], { A: H(), W: wolf({ rules: [`${F}rust9`] }) }).start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp).toBe(7);
    // 5 + 3 - 9 is 0 damage, which heals nobody.
    expect(T(['AW'], { A: H(sword, ['feeble']), W: wolf({ hp: 10 }) }).start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp).toBe(10);
    // Speed 5 - 9 is 0.
    const slow = T(['A..'], { A: H(sword, ['lame']) }).start('A');
    expect(engine.path(slow.s, 0, 'walk', 1)).toBeNull();
    // 2 AP - 9 is 0.
    expect(T(['AB'], { A: H(), B: H(sword, [], { ap: 2 }) }).start('A').act(ab('drain'), 'B').u('B').ap).toBe(0);
    // 6 HP - 13 is 0.
    expect(T(['AG'], { A: H(), G: gob() }).start('A').dice([10, 9]).act('attack:0', 'G').u('G').hp).toBe(0);
  });
  it('rule.2-6.minimum-values (614): ability scores are the exception', () => {
    // STR -2 stays -2: a 13 makes 11 and fails, and a longsword does 5 - 2 - 1 = 2.
    const t = T(['AW'], { A: { ...H(), plain: [-2, 0, 0, 0] }, W: wolf() }).start('A').dice([20, 13]).act(ab('str'));
    expect([t.u('A').ab![0], t.u('A').thp]).toEqual([-2, 2]);
  });
  it('rule.2-6.size-and-footprints (618): the footprints are 1, 1, 4, and 9 squares, and Medium is the default', () => {
    const t = T(['G.A.O..F..K'], { G: gob(), A: H(), O: { m: 'mon.ogre' }, F: { m: 'mon.frost-giant' }, K: { hire: 'hire.sellsword' } });
    expect(['G', 'A', 'O', 'F'].map((w) => [t.u(w).sz, cellsOf(t.s.map.w, t.u(w).sq, t.u(w).sz).length])).toEqual([[0, 1], [1, 1], [2, 4], [3, 9]]);
    // The plain Hero and the Sellsword list no Size.
    expect(t.u('K').sz).toBe(1);
  });
  it('rule.2-6.size-and-footprints (618): the whole footprint must fit in the final position', () => {
    // Rows 0 and 1 are open as far as column 3, and then only row 0. A Large Hero at (0, 0) can go to column 2 and no further.
    const t = T(['A.......', '....#' + '#'.repeat(19), '#'.repeat(24)], { A: H() }).set((s) => { s.units[0].sz = 2; }).start('A');
    expect([1, 2, 3, 4].map((x) => engine.path(t.s, 0, 'walk', t.sq(x, 0)) !== null)).toEqual([true, true, false, false]);
  });
  it('rule.2-6.size-and-footprints (618): Size gives no reach, no damage, and no resistance to forced movement', () => {
    // A Large Hero on (0, 0) to (1, 1) reaches column 2, and not column 3.
    const at = (x: number): string | null => put(T(['A'], { A: H(), W: wolf() }), 'W', x, 0).set((s) => { s.units[0].sz = 2; }).start('A').no('attack:0', 'W');
    expect([at(2) === null, at(3) === null]).toEqual([true, false]);
    // 5 + 3 - 1 = 7, as for anyone.
    expect(put(T(['A'], { A: H(), W: wolf() }), 'W', 2, 0).set((s) => { s.units[0].sz = 2; }).start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp).toBe(8);
    // A push of 2" moves a Large Gloom Hulk 2". An Ogre stays where it is by its own ability, and not by its Size: "Heavy: Immune to forced movement" (8124).
    const push = (m: string): number[] => xy(put(T(['A'], { A: H(), O: { m } }), 'O', 1, 0).start('A').act(ab('push'), 'O'), 'O');
    expect([push('mon.gloom-hulk'), push('mon.ogre')]).toEqual([[3, 0], [1, 0]]);
  });
  /** A corridor two squares high, filled by R at columns 2 and 3 when R is Large. */
  const tunnel = (sz: number, r: { sz: number; side?: 0 | 1 }, spd = 5): Table => T(['.A......', '........', '#'.repeat(24)], { A: H(sword, [], { spd }), R: H(sword, [], { side: r.side ?? 1 }) }).set((s) => { s.units[0].sz = sz as 0; const u = s.units[1]; u.sz = r.sz as 0; stand(s, u, 2); }).start('A');
  const goes = (t: Table, x: number, y = 0): boolean => engine.path(t.s, 0, 'walk', t.sq(x, y)) !== null;
  it('rule.2-6.small (631): a Small combatant moves through a Large or Huge one, even an enemy, and cannot end there', () => {
    // From (1, 0) through (2, 0) and (3, 0) to (4, 0): 3".
    const s = tunnel(0, { sz: 2 });
    expect([goes(s, 4), goes(s, 2), goes(s, 3, 1)]).toEqual([true, false, false]);
    expect(goes(tunnel(1, { sz: 2 }), 4)).toBe(false);
    // Huge needs three rows: rows 0 to 2, columns 2 to 4, so that (5, 0) is 4" away.
    const h = T(['.A......', '........', '........', '#'.repeat(24)], { A: H(), F: { m: 'mon.frost-giant' } }).set((z) => { z.units[0].sz = 0; stand(z, z.units[1], 2); }).start('A');
    expect([goes(h, 5), goes(h, 4)]).toEqual([true, false]);
  });
  it('rule.2-6.small (631): a Small combatant does not move through a Medium enemy', () => {
    const t = T(['.AW.....', '#'.repeat(24)], { A: H(), W: wolf() }).set((s) => { s.units[0].sz = 0; }).start('A');
    expect(goes(t, 3)).toBe(false);
  });
  it('rule.2-6.small (631): moving through does not avoid a Reflex Attack', () => {
    // R fills columns 2 and 3 and reaches column 4. A leaves that reach between (4, 0) and (5, 0).
    const t = tunnel(0, { sz: 2 }).say('react.reflex').dice([10, 4], [10, 9]).move(5, 0);
    expect([t.left, t.u('A').hp, xy(t, 'A')]).toEqual([0, 13, [5, 0]]);
  });
  it('rule.2-6.small (631): a Small combatant cannot equip Heavy equipment, and a Medium one can', () => {
    // The War Maul is Heavy and needs STR 4 (3643).
    const wield = (sz: number): boolean => { const t = T(['A'], { A: H([{ e: 'wpn.dagger', q: 1 }, { e: 'wpn.war-maul', q: 1 }], [], { plain: [5, 2, 0, 0] }) }).set((s) => { s.units[0].sz = sz as 0; }).start('A'); return engine.check(t.s, { n: t.ask!.n, act: { k: 'gear', both: 1 } }) === null; };
    expect([wield(1), wield(0)]).toEqual([true, false]);
  });
  it('rule.2-6.changing-size (633): from Medium to Large, the nearest footprints are the four that hold the old square, and the controller chooses', () => {
    const t = T(['', '', '...A'], { A: H() }), g = grid(t.s), o = buildOcc(t.s);
    // The Hero at (3, 2): top left corners (2, 1), (3, 1), (2, 2), and (3, 2).
    const all = [t.sq(2, 1), t.sq(3, 1), t.sq(2, 2), t.sq(3, 2)];
    expect(resizePlaces(g, o, t.sq(3, 2), 1, 2, 0)).toEqual({ ideal: all, legal: all });
  });
  it('rule.2-6.changing-size (633): from Medium to Huge, only the footprint with the same centre is nearest, and nothing else is tried', () => {
    const open = T(['', '', '...A'], { A: H() });
    expect(resizePlaces(grid(open.s), buildOcc(open.s), open.sq(3, 2), 1, 3, 0)).toEqual({ ideal: [open.sq(2, 1)], legal: [open.sq(2, 1)] });
    // A wolf at (4, 3) stands in it, so that no placement is legal. It is not displaced.
    const full = T(['', '', '...A', '....W'], { A: H(), W: wolf() });
    expect(resizePlaces(grid(full.s), buildOcc(full.s), full.sq(3, 2), 1, 3, 0).legal).toEqual([]);
  });
  it('rule.2-6.changing-size (633): only the legal ones among the nearest placements can be chosen', () => {
    // A wall at (4, 1) rules out the footprint with its corner at (3, 1).
    const t = T(['', '....#', '...A'], { A: H() });
    expect(resizePlaces(grid(t.s), buildOcc(t.s), t.sq(3, 2), 1, 2, 0).legal).toEqual([t.sq(2, 1), t.sq(2, 2), t.sq(3, 2)]);
  });
  it('rule.2-6.changing-size (633): from Large to Medium, the four squares of the old footprint tie', () => {
    const t = T(['.A'], { A: H() }).set((s) => { s.units[0].sz = 2; });
    expect(resizePlaces(grid(t.s), buildOcc(t.s), 1, 2, 1, 0).legal).toEqual([t.sq(1, 0), t.sq(2, 0), t.sq(1, 1), t.sq(2, 1)]);
  });
  it('rule.2-6.changing-size (633): a change of Size that no moment begins is refused when the rules are read: on a Monster, an item, an Aura, a zone, or with an "if"', () => {
    // "When an effect changes a combatant's Sz" a place is found for them. Nothing would do that for a rule that is simply there.
    const size = [{ q: 'size', v: 1 }], no = (r: unknown, id = `${F}no-size`): boolean => { const l = C.problems.length; C.load({ batch: 'rules-1.size', source: '633', rules: { [id]: r } } as unknown as EffectFile); const bad = C.problems.splice(l); C.rules.delete(id); return bad.some((x) => x.includes('size')); };
    expect([no({ mods: size }, 'sa.test-size'), no({ mods: size }, 'itm.test-size'), no({ aura: [{ r: 2, who: 'ally', mods: size }] }), no({ mods: [{ ...size[0], if: 'self.hero' }] })]).toEqual([true, true, true, true]);
    expect(no({ on: [{ at: 'roundEnd', do: [{ op: 'zone', at: 'self', shape: { aura: 2 }, rule: { mods: size } }] }] })).toBe(true);
    expect(no({ on: [{ at: 'roundEnd', do: [{ op: 'grant', to: 'self', rule: { mods: size }, until: 'roundEnd' }] }] })).toBe(false);
  });
  it('rule.2-6.changing-size (633): an effect that adds a Size makes a Medium Hero Large, on a footprint that holds the old square', () => {
    const t = T(['', '', '...A'], { A: H() }).start('A').act(ab('grow'));
    expect(t.u('A').sz).toBe(2);
    expect(cellsOf(t.s.map.w, t.u('A').sq, 2)).toContain(t.sq(3, 2));
    // The controller was asked which of the four.
    expect(t.asked.some((q) => q.side === 0 && q.options.length === 4)).toBe(true);
  });
  it('rule.2-6.changing-size (633): when no nearest placement is legal, the effect does not resolve, and nobody is displaced', () => {
    const go = (rows: string[], who: Record<string, Who>): Table => T(rows, { A: H(), ...who }).start('A').act(ab('huge'));
    const free = go(['', '', '...A'], {}), full = go(['', '', '...A', '....W'], { W: wolf() });
    expect([free.u('A').sz, xy(free, 'A')]).toEqual([3, [2, 1]]);
    expect([full.u('A').sz, xy(full, 'A'), xy(full, 'W')]).toEqual([1, [3, 2], [4, 3]]);
  });
  it('rule.2-6.changing-size (633): when the effect ends, the old Size returns around the same centre', () => {
    const t = T(['', '', '...A'], { A: H() }).start('A').act(ab('huge'));
    expect(t.u('A').sz).toBe(3);
    t.act('wait').end().round();
    expect([t.u('A').sz, xy(t, 'A')]).toEqual([1, [3, 2]]);
  });
  it('rule.2-6.changing-size (633): a return without a legal nearest placement uses the nearest legal one, by Random Determination', () => {
    // Someone Large returns to Large around (3, 2) while walls stand on three sides: the search takes the nearest free footprints.
    const t = T(['', '..###', '..#A#', '..###'], { A: H() }), near = nearestPlaces(grid(t.s), buildOcc(t.s), 2, { sq: t.sq(3, 2), sz: 1 }, { u: 0 });
    expect(near.length).toBeGreaterThan(0);
    for (const q of near) for (const c of cellsOf(t.s.map.w, q, 2)) expect(['2,1', '3,1', '4,1', '2,2', '4,2', '2,3', '3,3', '4,3']).not.toContain(`${c % 24},${Math.floor(c / 24)}`);
  });
  it('rule.2-6.changing-size (633): an Ogre that was made Medium grows back beside those who took its space, and displaces nobody', () => {
    // The Ogre shrinks to one square (x, y). Heroes on (x - 1, y) and (x + 1, y) rule out all four footprints that hold it. The nearest free ones have
    // their centres 1.5" up or down and 0.5" to a side: corners (x - 1, y - 2), (x, y - 2), (x - 1, y + 1), and (x, y + 1), which tie: 1d4.
    const t = T(['A', '', '', '', '....O'], { A: H(), O: { m: 'mon.ogre' }, B: H(), C: H() }).start('A').act(ab('dwindle'), 'O');
    expect(t.u('O').sz).toBe(1);
    const [x, y] = xy(t, 'O');
    put(put(t, 'B', x - 1, y), 'C', x + 1, y).act('wait').end().round();
    expect(t.u('O').sz).toBe(2);
    expect([[x - 1, y - 2], [x, y - 2], [x - 1, y + 1], [x, y + 1]]).toContainEqual(xy(t, 'O'));
    expect(t.evs('rd').some((e) => e.n === 4)).toBe(true);
    expect([xy(t, 'B'), xy(t, 'C')]).toEqual([[x - 1, y], [x + 1, y]]);
  });
  it('rule.2-6.small (631): Small follows the current Size: someone who shrinks to Small gains it', () => {
    const t = tunnel(1, { sz: 2 });
    expect(goes(t, 4)).toBe(false);
    t.act(ab('shrink'));
    expect([t.u('A').sz, goes(t, 4)]).toEqual([0, true]);
  });
});

describe('Declared movement, dice, and Random Determination (637 to 664)', () => {
  it('rule.2-6-1 (637): an illegal path is refused, and costs no AP', () => {
    // (1, 0) to (3, 0) skips a square, and (0, 1) is a wall.
    const t = T(['A...', '#...'], { A: H() }).start('A'), path = (...q: number[]): PathStep[] => q.map((x) => [x, 'w']);
    for (const p of [path(1, 3), path(24), path(1, 2, 3, 4, 5, 6)]) expect(() => t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: p } })).toThrow();
    expect([t.u('A').ap, xy(t, 'A')]).toEqual([3, [0, 0]]);
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: path(1, 2, 3) } });
    expect([t.u('A').ap, xy(t, 'A')]).toEqual([2, [3, 0]]);
  });
  /** A walks along row 0 from column 0. B at (1, 1) has them in reach until column 2, and C at (5, 1) until column 6. */
  const run = (more: string[] = [], c: string[] = []): Table => T(['A.......', '.B...C..'], { A: H(sword, [], { spd: 8, hp: 60 }), B: H(sword, more, { side: 1 }), C: H(sword, c, { side: 1 }) }).start('A');
  it('rule.2-6-1 (637): a Reaction to movement resolves at the point of its trigger, before the mover goes further', () => {
    const t = run().say('react.reflex').free().move(4, 0), ev = t.last.map((e) => (e.t === 'step' ? `step ${e.sq}` : e.t === 'attack' ? `attack by ${e.u}` : '')).filter(Boolean);
    expect(ev).toEqual(['step 1', 'step 2', 'attack by 1', 'step 3', 'step 4']);
  });
  it('rule.2-6-1 (637): Reactions that trigger at different points resolve in the order of the path', () => {
    const t = run().say('react.reflex', 'react.reflex').free().move(8, 0), ev = t.last.map((e) => (e.t === 'step' ? `step ${e.sq}` : e.t === 'attack' ? `attack by ${e.u}` : '')).filter(Boolean);
    expect(ev).toEqual(['step 1', 'step 2', 'attack by 1', 'step 3', 'step 4', 'step 5', 'step 6', 'attack by 2', 'step 7', 'step 8']);
    expect(xy(t, 'A')).toEqual([8, 0]);
  });
  it('rule.2-6-1 (637): a mover who can no longer move stops there, and gets no AP back', () => {
    // B's hit makes A Immobilized at column 2.
    const t = run(['snare']).say('react.reflex').free().move(8, 0);
    expect([xy(t, 'A'), t.u('A').ap, t.evs('attack').length]).toEqual([[2, 0], 2, 1]);
  });
  it('rule.2-6-1 (637): a mover who is moved by the Reaction stops where that leaves them', () => {
    // B at (1, 1) pushes A from (2, 0) by 1", away from B: to (3, 0) or further from it, and never on along the path to (8, 0).
    const t = run(['shove']).say('react.reflex').free().move(8, 0);
    expect(t.evs('forced').length + t.evs('push').length).toBeGreaterThan(0);
    expect([xy(t, 'A')[0] <= 3, t.u('A').ap]).toEqual([true, 2]);
    expect(t.evs('attack').length).toBe(1);
  });
  it('rule.2-6-1 (637): a mover whose HP reach 0 stops at the point of the trigger', () => {
    // 3 HP and two Wounds. The lower of 4 and 9 is 4: 4 + 3 = 7, and the third Wound is death (1778).
    const t = run().set((s) => { s.units[0].hp = 3; s.units[0].wounds = 2; }).say('react.reflex').dice([10, 4], [10, 9]).move(8, 0);
    expect([t.u('A').hp, t.u('A').at, t.last.filter((e) => e.t === 'step').map((e) => e.sq)]).toEqual([0, 'dead', [1, 2]]);
  });
  it('rule.2-6-1 (637): two Reactions at one point of the path both resolve there', () => {
    // B above the path and D below it, both in column 1: A leaves the reach of both between columns 2 and 3.
    const t = T(['.B......', 'A.......', '.D......'], { A: H(sword, [], { spd: 8, hp: 60 }), B: H(sword, [], { side: 1 }), D: H(sword, [], { side: 1 }) }).start('A').say('react.reflex', 'react.reflex').free().move(5, 1);
    const w = t.s.map.w, ev = t.last.map((e) => (e.t === 'step' ? `step ${e.sq - w}` : e.t === 'attack' ? 'attack' : '')).filter(Boolean);
    expect(ev).toEqual(['step 1', 'step 2', 'attack', 'attack', 'step 3', 'step 4', 'step 5']);
  });
  it('rule.2-6-2 (656): d2, d3, and d100 give 1 to 2, 1 to 3, and 1 to 100, each result as often as the others', () => {
    const got: Record<number, number[]> = { 2: [], 3: [], 100: [] };
    T(['A'], { A: H() }).run((g) => { for (const d of [2, 3, 100]) for (let i = 0; i < 6000; i++) got[d].push(g.roll(d, 'supply')); });
    for (const d of [2, 3, 100]) {
      const n = Array.from({ length: d }, (_, i) => got[d].filter((x) => x === i + 1).length);
      expect(n.reduce((a, b) => a + b, 0)).toBe(6000);
      // Expected 3000, 2000, and 60 of each. The bounds are more than five standard deviations wide.
      for (const x of n) expect(Math.abs(x - 6000 / d)).toBeLessThan(d === 100 ? 45 : 220);
    }
  });
  it('rule.2-6-3 (664): a single option is used without a roll', () => {
    const t = T(['A'], { A: H() }).dice(), got: number[] = [];
    t.run((g) => { got.push(g.rd(1, 'choice')); });
    expect([got, t.evs('rd').length]).toEqual([[0], 0]);
  });
  it('rule.2-6-3 (664): the die is the smallest listed one that holds every option', () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 20, 21, 100].map(rdDie)).toEqual([2, 3, 4, 6, 6, 8, 8, 10, 10, 12, 12, 20, 20, 100, 100]);
  });
  it('rule.2-6-3 (664): a result above the number of options is rolled again', () => {
    // 5 options on a d6: 6 is rolled again, and the 2 is the second option.
    const t = T(['A'], { A: H() }).dice([6, 6], [6, 2]), got: number[] = [];
    t.run((g) => { got.push(g.rd(5, 'choice')); });
    expect([got, t.left]).toEqual([[1], 0]);
  });
  it('rule.2-6-3 (664): every option has the same chance', () => {
    const n = [0, 0, 0, 0, 0];
    T(['A'], { A: H() }).run((g) => { for (let i = 0; i < 5000; i++) n[g.rd(5, 'choice')]++; });
    for (const x of n) expect(Math.abs(x - 1000)).toBeLessThan(150);
  });
  it('rule.2-6-3 (664): with more than 100 options, each of them can still be chosen', () => {
    // 150 options and 6000 draws: 40 of each on average. The chance that any one is missing is below one in a trillion.
    const seen = new Set<number>();
    T(['A'], { A: H() }).run((g) => { for (let i = 0; i < 6000; i++) seen.add(g.rd(150, 'choice')); });
    expect([seen.size, Math.max(...seen)]).toEqual([150, 149]);
  });
});

/* ------------------------------------------------------ 2.7: Line of Sight */

describe('Line of Sight (668 to 702)', () => {
  /** Can A at (ax, ay) shoot a wolf at (x, y)? */
  const shoots = (rows: string[], a: [number, number], w: [number, number], more: Partial<TableOpts> = {}): boolean => put(put(T(rows, { A: H(bow), W: wolf() }, more), 'A', ...a), 'W', ...w).start('A').no('attack:0', 'W') === null;
  /** The same shot, and whether the target has Cover. */
  const shot = (rows: string[], a: [number, number], w: [number, number]): string => mode(lastRoll(put(put(T(rows, { A: H(bow), W: wolf() }), 'A', ...a), 'W', ...w).start('A').act('attack:0', 'W')));

  it('rule.2-7 (668): ranged attacks, Powers, and abilities need LOS unless they say otherwise', () => {
    const at = (rows: string[]): (string | null)[] => { const t = T(rows, { A: H(bow, [], { plain: [0, 2, 3, 0], nrg: 3, rec: { powers: [`${F}dart`] } }), W: wolf() }).start('A'); return [t.no('attack:0', 'W'), t.no(`power:${F}dart`, 'W'), t.no(ab('bolt'), 'W'), t.no(ab('reach6'), 'W')]; };
    // The fourth is the ability that says it needs none.
    expect(at(['A...W']).map((x) => x === null)).toEqual([true, true, true, true]);
    expect(at(['A.#.W']).map((x) => x === null)).toEqual([false, false, false, true]);
  });
  it('rule.2-7-1 (672): one line from centre to centre decides both LOS and Cover', () => {
    // From (0, 0) to (4, 2) the line passes (2, 1). It touches neither (2, 0) nor (2, 2).
    expect(shoots(['', '..#'], [0, 0], [4, 2])).toBe(false);
    expect(shot(['..#', '', '..#'], [0, 0], [4, 2])).toBe('normal');
    expect(shot(['', '..i'], [0, 0], [4, 2])).toBe('dis');
  });
  it('rule.2-7-1 (672): sight is mutual: whoever can see can be seen', () => {
    // 400 boards of walls, thickets, obstacles, and raised ground, made by a small generator with a fixed seed.
    let n = 12345, both = 0;
    const next = (k: number): number => { n = (n * 1103515245 + 12345) % 2147483648; return Math.floor(n / 65536) % k; };
    for (let i = 0; i < 400; i++) {
      const rows = Array.from({ length: 7 }, () => Array.from({ length: 7 }, () => '....##ci12'[next(10)]).join(''));
      const t = T(rows, { A: H(), W: wolf() }), at = (): [number, number] => { for (;;) { const x = next(7), y = next(7); if (rows[y][x] !== '#' && rows[y][x] !== 'i') return [x, y]; } };
      const a = at(); let w = at();
      while (w[0] === a[0] && w[1] === a[1]) w = at();
      put(put(t, 'A', ...a), 'W', ...w);
      const ab1 = view(t.s, t.u('A'), t.u('W')).ok, ba = view(t.s, t.u('W'), t.u('A')).ok;
      expect(ab1, `${rows.join('/')} ${a} ${w}`).toBe(ba);
      if (ab1) both++;
    }
    // The boards are neither all open nor all shut.
    expect(both).toBeGreaterThan(50);
    expect(both).toBeLessThan(350);
  });
  it('rule.2-7-1 (672): a rule about the senses of one observer changes only what they see', () => {
    // A sees 3", and B, 5" away, sees normally.
    const t = T(['A....B'], { A: H(bow, ['dim3']), B: H(bow, [], { side: 1 }) });
    expect(t.start('A').no('attack:0', 'B')).not.toBeNull();
    t.act('wait').end();
    expect(t.start('B').no('attack:0', 'A')).toBeNull();
  });
  it('rule.2-7-1 (672): with several squares, one clear pair is enough for LOS', () => {
    // A wall at (2, 0). The Ogre on (4, 0) to (5, 1) is behind it with every square. On (4, 1) to (5, 2) its square (4, 2) is in sight.
    const at = (y: number): boolean => put(T(['A.#'], { A: H(bow), O: { m: 'mon.ogre' } }), 'O', 4, y).start('A').no('attack:0', 'O') === null;
    expect([at(0), at(1)]).toEqual([false, true]);
  });
  it('rule.2-7-1 (672): from a stable upper surface, only the part under the feet is ignored', () => {
    // A Blocking platform, 2" high, on (2, 0) and (3, 0), and a wolf on the ground at (0, 0).
    const o: Partial<TableOpts> = { feature: { 2: { type: 3 } } } as Partial<TableOpts>, rows = ['..22..'];
    // From the edge above the wolf the line leaves the platform at once, in both directions.
    expect([shoots(rows, [2, 0], [0, 0], o), shoots(rows, [0, 0], [2, 0], o)]).toEqual([true, true]);
    // From the far square the line passes through (2, 0), which is another part of the platform.
    expect([shoots(rows, [3, 0], [0, 0], o), shoots(rows, [0, 0], [3, 0], o)]).toEqual([false, false]);
    expect(shoots(rows, [3, 0], [5, 0], o)).toBe(true);
  });
  it('rule.2-7-1 (672): Hidden and Invisible do not block LOS: they only limit targeting', () => {
    const t = T(['A...W'], { A: H(bow), W: wolf({ hidden: true, cond: { invisible: true } }) }).start('A');
    expect(view(t.s, t.u('A'), t.u('W')).ok).toBe(true);
    expect(t.no('attack:0', 'W')).not.toBeNull();
  });
  it('rule.2-7-2 (690): Blocking Terrain on the line blocks LOS, and Impassable Terrain does not', () => {
    expect([shoots(['..#'], [0, 0], [4, 0]), shoots(['..i'], [0, 0], [4, 0])]).toEqual([false, true]);
  });
  it('rule.2-7-2 (690): a corner that 2 Blocking squares share blocks the line, and the corner of one only gives Cover', () => {
    // From (0, 0) to (2, 2) the line passes the corner between (1, 0) and (0, 1).
    expect(shoots(['.#', '#.'], [0, 0], [2, 2])).toBe(false);
    expect(shot(['.#', '..'], [0, 0], [2, 2])).toBe('dis');
    expect(shot(['..', '..'], [0, 0], [2, 2])).toBe('normal');
  });
  it('rule.2-7-2 (690): one sees into and out of the edge of Cover Terrain, and not across it', () => {
    // Squares that the source or the target occupies do not count. Any other square on the line blocks it.
    expect(shot(['....c'], [0, 0], [4, 0])).toBe('dis');
    expect(shot(['c'], [0, 0], [4, 0])).toBe('normal');
    expect([shoots(['..c'], [0, 0], [4, 0]), shoots(['...cc'], [0, 0], [4, 0]), shoots(['cc'], [0, 0], [4, 0])]).toEqual([false, false, false]);
  });
  it('rule.2-7-2 (690): a line that only touches the corner of Cover Terrain passes, and gives Cover', () => {
    expect(shot(['.c'], [0, 0], [2, 2])).toBe('dis');
    // Two such squares share the corner. Only Blocking squares would block it.
    expect(shot(['.c', 'c.'], [0, 0], [2, 2])).toBe('dis');
  });
  it('rule.2-7-2 (690): a limit on LOS is a maximum distance, and does not block LOS within it', () => {
    const at = (x: number): boolean => put(T(['A'], { A: H(bow, ['dim3']), W: wolf() }), 'W', x, 0).start('A').no('attack:0', 'W') === null;
    expect([at(3), at(4)]).toEqual([true, false]);
  });
});

/* ---------------------------------------------------- 2.7.3: Areas of Effect */

describe('Areas of Effect (706 to 752)', () => {
  /** Squares that an ability covers when A stands at (5, 5). The origin itself is left out for cones and lines. */
  const from = (id: string, sel: Exclude<On, string>, rows: string[] = []): string[] => covered(put(T(rows.length ? rows : ['A'], { A: H() }), 'A', 5, 5).start('A').act(ab(id), sel)).filter((c) => c !== '5,5' || !/cone|line/.test(id));
  const east = { dir: 5 * 24 + 9 }, southEast = { dir: 9 * 24 + 9 };

  it('rule.2-7-3 (706): a cone is as wide as it is long: 1, 3, 3, and 5 squares for a 4" cone', () => {
    // At distance d the half width is d / 2: 0.5, 1, 1.5, and 2. Ties count.
    expect(from('cone4', east)).toEqual(squares([5, 6, 9], [4, 7, 9], [6, 7, 9], [3, 9, 9], [7, 9, 9]));
  });
  it('rule.2-7-3 (706): a cone along a diagonal is measured in straight lines', () => {
    // 3" along the diagonal reaches (a, b) with a + b up to 4.24, where |a - b| is at most (a + b) / 2: (1, 1), (2, 1), (1, 2), (2, 2), (3, 1), and (1, 3).
    expect(from('cone3', southEast)).toEqual(['6,6', '7,6', '6,7', '7,7', '8,6', '6,8'].sort());
  });
  it('rule.2-7-3 (706): a line is 1" wide by default: 4 squares for a 4" line, and 2 along a diagonal', () => {
    expect(from('line4', east)).toEqual(squares([5, 6, 9]));
    // The centres lie 1.41" apart: 1.41, 2.83, and 4.24, which is too far.
    expect(from('line4', southEast)).toEqual(['6,6', '7,7']);
  });
  it('rule.2-7-3 (706): a line 2" wide reaches 1" to each side, ties outward, from the start of the line', () => {
    // Rows 4 to 6 in columns 5 to 9: the centres of (5, 4) and (5, 6) lie on its corners.
    expect(from('line42', east)).toEqual([...squares([4, 5, 9], [5, 6, 9], [6, 5, 9])].sort());
  });
  it('rule.2-7-3 (706): a cone or a line does not affect the combatant it comes from, and a placed area does', () => {
    const go = (id: string, sel: Exclude<On, string>): number => put(T(['A'], { A: H() }), 'A', 5, 5).start('A').free().act(ab(id), sel).u('A').hp;
    expect([go('cone4', east), go('line4', east)]).toEqual([20, 20]);
    expect(go('burst1', { at: [6, 5] })).toBeLessThan(20);
  });
  it('rule.2-7-3 (706): an Aura covers the squares within a straight-line distance of its source: 5, 13, and 29 squares', () => {
    // a * a + b * b up to 1, 4, and 9. A diagonal neighbour is 1.41" away, outside an Aura of 1".
    const rows = [1, 2, 3].map((r) => Array.from({ length: 2 * r + 1 }, (_, i) => i - r).map((y): [number, number, number] => { const k = Math.floor(Math.sqrt(r * r - y * y)); return [5 + y, 5 - k, 5 + k]; }));
    expect(rows.map((x) => squares(...x).length)).toEqual([5, 13, 29]);
    ['aura1', 'aura2', 'aura3'].forEach((id, i) => { const t = put(T(['A'], { A: H() }), 'A', 5, 5).start('A').act(ab(id)); expect(covered(t)).toEqual(squares(...rows[i])); });
    const hit = (x: number, y: number): number => put(put(T(['A'], { A: H(), W: wolf() }), 'A', 5, 5), 'W', x, y).start('A').free().act(ab('aura1')).u('W').hp;
    expect(hit(6, 6)).toBe(15);
    expect(hit(6, 5)).toBeLessThan(15);
  });
  it('rule.2-7-3 (706): an Aura of a Large combatant is measured from each of its squares', () => {
    // Aura 1" around (5, 5) to (6, 6): 4 squares, and 2 on each side: 12. Aura 2": 4 + 4 * 4 + the 4 diagonal neighbours: 24.
    const t = (id: string): string[] => covered(put(T(['A'], { A: H() }), 'A', 5, 5).set((s) => { s.units[0].sz = 2; }).start('A').act(ab(id)));
    expect(t('aura1')).toEqual(squares([4, 5, 6], [5, 4, 7], [6, 4, 7], [7, 5, 6]));
    expect(t('aura2')).toEqual(squares([3, 5, 6], [4, 4, 7], [5, 3, 8], [6, 3, 8], [7, 4, 7], [8, 5, 6]));
  });
  it('rule.2-7-3 (706): an Aura moves with its source, and ends when the source leaves play', () => {
    // B carries the Test Banner: +1 damage for allies within 3". A attacks for 5 + 3 - 1 = 7, or 8 near the banner.
    const at = (f: (t: Table) => void): number => { const t = put(T(['AW'], { A: H(), W: wolf(), B: H(sword, ['banner']) }), 'B', 0, 6); f(t); return 15 - t.start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp; };
    expect([at(() => {}), at((t) => { put(t, 'B', 0, 2); }), at((t) => { put(t, 'B', 0, 2).set((s) => { s.units[2].at = 'dead'; }); })]).toEqual([7, 8, 7]);
  });
  it('rule.2-7-3 (706): a cone from a Large combatant starts from one of its squares, which the player chooses', () => {
    // The Hero fills (5, 5) to (6, 6). East from (6, 5): 1, 3, and 3 squares. From (5, 5), the first square is their own.
    const t = put(T(['A'], { A: H() }), 'A', 5, 5).set((s) => { s.units[0].sz = 2; }).start('A');
    const own = new Set(['5,5', '6,5', '5,6', '6,6']), go = (x: number): string[] => covered(put(T(['A'], { A: H() }), 'A', 5, 5).set((s) => { s.units[0].sz = 2; }).start('A').act(ab('cone3'), { at: [x, 5], dir: 5 * 24 + 12 })).filter((c) => !own.has(c));
    expect(go(6)).toEqual(squares([5, 7, 9], [4, 8, 9], [6, 8, 9]));
    expect(go(5)).toEqual(squares([5, 7, 8], [4, 7, 8], [6, 7, 8]));
    expect(t.no(ab('cone3'), { at: [8, 5], dir: 5 * 24 + 12 })).not.toBeNull();
  });
  it('rule.2-7-3 (706): a square or rectangle covers exactly its listed squares', () => {
    expect(from('rect3', { at: [8, 5] })).toEqual(squares([4, 7, 9], [5, 7, 9], [6, 7, 9]));
    expect(from('rect31', { at: [8, 5] })).toEqual(squares([5, 7, 9]));
    // Turned by a quarter: 1 by 3.
    expect(from('rect31', { at: [8, 5], rot: 4 })).toEqual(squares([4, 8, 8], [5, 8, 8], [6, 8, 8]));
  });
  it('rule.2-7-3 (706): with an even side, the player chooses which central square the origin is', () => {
    // 2 by 2 around (8, 5): the origin can be any of the four squares.
    const two = [0, 1, 2, 3].map((rot) => from('rect2', { at: [8, 5], rot }).join(' ')).sort();
    expect(two).toEqual([[4, 7], [4, 8], [5, 7], [5, 8]].map(([y, x]) => squares([y, x, x + 1], [y + 1, x, x + 1]).join(' ')).sort());
    // 4 by 4: the origin is one of the four in the middle.
    const four = [0, 1, 2, 3].map((rot) => from('rect4', { at: [8, 5], rot }).join(' ')).sort();
    expect(four).toEqual([[3, 6], [3, 7], [4, 6], [4, 7]].map(([y, x]) => squares([y, x, x + 3], [y + 1, x, x + 3], [y + 2, x, x + 3], [y + 3, x, x + 3]).join(' ')).sort());
  });
  it('rule.2-7-3 (706): a circle placed on a square covers the centres within its radius', () => {
    expect(from('burst2', { at: [8, 5] })).toEqual(squares([3, 8, 8], [4, 7, 9], [5, 6, 10], [6, 7, 9], [7, 8, 8]));
  });
  const blast = (rows: string[], at: [number, number], w: [number, number], more: Partial<Who> = {}, o: Partial<TableOpts> = {}): number => put(T(rows, { A: H(), W: wolf(more) }, o), 'W', ...w).start('A').dice([8, 5]).act(ab('burst2'), { at }).u('W').hp;
  it('rule.2-7-3 (706): Blocking Terrain between the origin and a square stops the area, and Cover Terrain and Impassable Terrain do not', () => {
    // Origin (3, 0), wolf at (5, 0), and something at (4, 0). 1d8 (5) fire: 15 to 10.
    expect([blast(['A...#'], [3, 0], [5, 0]), blast(['A...c'], [3, 0], [5, 0]), blast(['A...i'], [3, 0], [5, 0]), blast(['A'], [3, 0], [5, 0])]).toEqual([15, 10, 10, 10]);
    // A corner that two walls share stops it as well: origin (3, 0), and the wolf at (4, 1).
    expect(blast(['A...#', '...#.'], [3, 0], [4, 1])).toBe(15);
    expect(blast(['A...#', '.....'], [3, 0], [4, 1])).toBe(10);
  });
  it('rule.2-7-3 (706): Cover, Hidden, and Invisible do not protect from an area that has no target', () => {
    // One die, although the wolf has Cover from A, or cannot be targeted by A.
    expect([blast(['A.i....'], [4, 0], [5, 0]), blast(['A....c.'], [4, 0], [5, 0], { hidden: true }), blast(['A'], [4, 0], [5, 0], { cond: { invisible: true } })]).toEqual([10, 10, 10]);
  });
  it('rule.2-7-3 (706): a difference in elevation neither adds distance nor protects', () => {
    // The wolf stands 4" up, 2" away on the map.
    expect(blast(['A....4'], [3, 0], [5, 0])).toBe(10);
    // On the edge of a Blocking platform the line only touches the part beneath it. One square further in, the platform lies between.
    const o = { feature: { 2: { type: 3 } } } as Partial<TableOpts>;
    expect([blast(['A...22'], [3, 0], [4, 0], {}, o), blast(['A...22'], [3, 0], [5, 0], {}, o)]).toEqual([10, 15]);
  });
  it('rule.2-7-3 (706): a combatant on several squares of the area is affected once', () => {
    // An Ogre with 46 HP stands with all four squares inside. 1d8 (5) once.
    const t = put(T(['A'], { A: H(), O: { m: 'mon.ogre' } }), 'O', 4, 0).start('A').dice([8, 5]).act(ab('burst2'), { at: [4, 0] });
    expect([t.u('O').hp, t.evs('damage').length]).toEqual([41, 1]);
    // One square inside is enough: origin (2, 0), and the Ogre from (4, 0).
    expect(put(T(['A'], { A: H(), O: { m: 'mon.ogre' } }), 'O', 4, 0).start('A').dice([8, 5]).act(ab('burst2'), { at: [2, 0] }).u('O').hp).toBe(41);
  });
  it('rule.2-7-3 (706): the damage of an area is rolled once, and everyone mitigates it separately', () => {
    // 1d8 (6) slashing: the wolf has AV 1, B has AV 3, and C has none: 5, 3, and 6.
    const t = T(['A...W', '...B.', '.....C'.slice(0, 5)], { A: H(), W: wolf(), B: H(sword, [], { side: 1, av: 3 }), C: H(sword, [], { side: 1 }) });
    put(t, 'C', 4, 1).start('A').dice([8, 6]).act(ab('cut2'), { at: [4, 0] });
    expect([t.left, t.u('W').hp, t.u('B').hp, t.u('C').hp]).toEqual([0, 10, 17, 14]);
    // Resistant applies to one of two: 7 and 7 / 2 = 3.
    const r = T(['A...WX'], { A: H(), W: wolf(), X: wolf({ rules: [`${F}fireproof`] }) }).start('A').dice([8, 7]).act(ab('burst1'), { at: [4, 0] });
    expect([r.u('W').hp, r.u('X').hp]).toEqual([8, 12]);
  });
  it('rule.2-7-3 (706): every Reaction is declared before the roll, and nobody is asked again after it', () => {
    const t = T(['A...B', '....C'], { A: H(), B: H(sword, [], { side: 1 }), C: H(sword, [], { side: 1 }) }).start('A').say('react.dodge').dice([8, 6], [20, 2]).act(ab('burst1'), { at: [4, 0] });
    const kinds = t.last.map((e) => e.t), roll = kinds.indexOf('damage.roll');
    expect(kinds.indexOf('react')).toBeLessThan(roll);
    expect([kinds.indexOf('react') >= 0, kinds.slice(roll).includes('react.window'), t.asked.filter((q) => q.point === 'react').map((q) => q.u)]).toEqual([true, false, [1, 2]]);
    // The AP for the Dodge is spent, and the Dodge fails with 2 + 2 = 4: 6 damage each.
    expect([t.u('B').ap, t.u('B').hp, t.u('C').hp]).toEqual([2, 14, 14]);
  });
  it('rule.2-7-3 (706): Luck rerolls the shared damage before any defence, and the new total counts for everyone', () => {
    // 3 becomes 6. Then B's Dodge fails with 2 + 2.
    const t = T(['A...BW'], { A: H(sword, [], { luck: 1 }), B: H(sword, [], { side: 1 }), W: wolf() }).start('A').say('luck', 'react.dodge', 'reroll').dice([8, 3], [8, 6], [20, 2]).act(ab('burst1'), { at: [4, 0] });
    expect([t.left, t.u('A').luck, t.u('B').hp, t.u('W').hp]).toEqual([0, 0, 14, 9]);
  });
  it('rule.2-7-3 (706): an effect with several targets that is no area rolls for each of them', () => {
    // 1d8 for each: 3 and 6. The wolves stand 90 degrees apart, so that neither covers the other.
    const t = T(['A..W', '', '', 'X'], { A: H(), W: wolf(), X: wolf() }).start('A').dice([8, 3], [8, 6]).act(ab('two'), ['W', 'X']);
    expect([t.left, [t.u('W').hp, t.u('X').hp].sort()]).toEqual([0, [12, 9]]);
  });
});

/* --------------------------------------------------------- 2.8: the ladder */

describe('Cover, light, Hidden, and visibility (756 to 766)', () => {
  const dart = { plain: [0, 2, 3, 0] as [number, number, number, number], nrg: 3, rec: { powers: [`${F}dart`] } };
  it('rule.2-8 (756): Exposed: targeted normally. Cover: targeted with Disadvantage. Hidden: no target for anything that needs LOS', () => {
    const at = (rows: string[], more: Partial<Who> = {}): Table => T(rows, { A: H(bow, [], dart), W: wolf(more) }).start('A');
    expect(mode(lastRoll(at(['A...W']).act('attack:0', 'W')))).toBe('normal');
    expect(mode(lastRoll(at(['A.i.W']).act('attack:0', 'W')))).toBe('dis');
    const h = at(['A.i.W'], { hidden: true });
    expect([h.no('attack:0', 'W'), h.no(`power:${F}dart`, 'W'), h.no(ab('bolt'), 'W')]).not.toContain(null);
    const c = at(['A.i.W']);
    expect([c.no('attack:0', 'W'), c.no(`power:${F}dart`, 'W'), c.no(ab('bolt'), 'W')]).toEqual([null, null, null]);
  });
  it('rule.2-8 (756): Hidden needs Cover from every enemy with LOS, or no LOS at all', () => {
    const goblin: Who = { m: 'mon.goblin' };
    const hide = (rows: string[], who: Record<string, Who> = {}): boolean => T(rows, { A: H(), W: goblin, ...who }).start('A').no('hide') === null;
    expect([hide(['A...W']), hide(['A.i.W']), hide(['A.#.W'])]).toEqual([false, true, true]);
    // X at (0, 4) sees A without Cover.
    expect(hide(['A.i.W', '', '', '', 'X'], { X: goblin })).toBe(false);
    // A Dire Wolf at the same place has Keen Senses (9") (7945): "A combatant within 9" of this Monster and in their LOS cannot become Hidden" (7746).
    expect([hide(['A.i.W'], { W: wolf() }), hide(['A.#.W'], { W: wolf() })]).toEqual([false, true]);
  });
  /** A is Hidden behind an obstacle at (1, 0), and the rival R, 6" away in the same row, activates. */
  const hunt = (): Table => { const t = T(['Ai....R'], { A: H(sword, [], { hidden: true }), R: H(bow, [], { side: 1 }) }); return t.start('R'); };
  const hidden = (t: Table): boolean => t.u('A').cond.some((c) => c.c === 'hidden');
  it('rule.2-8 (756): a combatant who loses Cover loses Hidden with it', () => {
    // From (5, 0) the obstacle still lies between.
    const kept = hunt().move(5, 0);
    expect(hidden(kept)).toBe(true);
    // From (3, 4) it does not: at x = 1 the line is at y = 0.5 + 0.5 * 4 / 3 = 1.17, below the obstacle. The distance is 5.5", beyond the Hide distance of 2" (1904).
    const seen = put(hunt(), 'R', 3, 5).move(3, 4);
    expect(hidden(seen)).toBe(false);
  });
  it('rule.2-8 (756): the three answers to a concealed enemy: the Hide distance, Spot, and a new angle', () => {
    // 2" away with the obstacle still between: Hidden ends.
    expect(hidden(hunt().move(2, 0))).toBe(false);
    // Spot with a natural 20.
    expect(hidden(hunt().dice([20, 20]).act('spot', 'A'))).toBe(false);
    // The third is the test above. At 3", in Cover, Hidden stays.
    expect(hidden(hunt().move(3, 0))).toBe(true);
  });
  it('rule.2-8 (756): an area affects a combatant at every step', () => {
    const at = (rows: string[], more: Partial<Who> = {}): number => T(rows, { A: H(), W: wolf(more) }).start('A').dice([8, 5]).act(ab('burst1'), { at: [4, 0] }).u('W').hp;
    expect([at(['A...W']), at(['A.i.W']), at(['A.i.W'], { hidden: true })]).toEqual([10, 10, 10]);
  });
  it('rule.2-8 (756): a battle with a Summon, Reactions, and Hidden combatants stays in a legal state', () => {
    expect(invariants(hunt().move(3, 0).s)).toEqual([]);
    expect(invariants(battle(2).s)).toEqual([]);
  });
});
