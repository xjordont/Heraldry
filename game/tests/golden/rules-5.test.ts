// Golden tests for 5.1 to 5.7 of the manuscript (source/Heraldry_RC529.md, lines 1471 to 1766): combat basics, mitigation, the attack
// sequence, Critical Hits, HP loss, Temporary HP, damage types, Block, Dodge, Parry, Reflex Attack, Push, Trip, and Multiple Attacks.
// Every number is worked out by hand from the text, with the line that gives it.
//
// The usual duel: A has STR +3 and a Longsword in two hands (1d10 slashing, Versatile), so a die that shows 5 is 5 + 3 = 8 slashing (1493).
// B is a bare Hero with 20 HP, no AV, and scores of 0.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { G } from '../../src/engine/core.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged } from '../../src/engine/space.ts';
import { addCond, attach, giveThp, heal } from '../../src/engine/unit.ts';
import type { DmgType, ItemInst, Mod, Op, RuleSpec } from '../../src/engine/types.ts';
import { C, DATA, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const BOLT = 'scr.arcane.t1.scroll-of-arcane-bolt';
beforeAll(async () => {
  await ready();
  // Three Powers with no text beyond their damage, a scroll, and Martial Supremacy (2732). If their own batch is loaded, that version is used.
  if (!C.powers.has('pow.arcane.arcane-dart')) C.addPower('pow.arcane.arcane-dart', { id: 'pow.arcane.arcane-dart', target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
  if (!C.powers.has(BOLT)) C.addPower(BOLT, { id: BOLT, target: [{ t: 'unit', who: 'any', range: 20 }], do: [{ op: 'damage', to: 't0', roll: '1d8', type: 'lightning' }] });
  if (!C.powers.has('pow.sorcery.ember-pulse')) C.addPower('pow.sorcery.ember-pulse', { id: 'pow.sorcery.ember-pulse', target: [{ t: 'unit', who: 'any', range: 8 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'fire' }] });
  if (!C.rules.has('cls.martial.martial-supremacy')) C.addRule('cls.martial.martial-supremacy', 'cls.martial.martial-supremacy', { name: 'Martial Supremacy', mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon' }] });
  if (!C.powers.has('pow.sorcery.inferno-flicker')) C.addPower('pow.sorcery.inferno-flicker', { id: 'pow.sorcery.inferno-flicker', target: [{ t: 'unit', who: 'any', range: 18 }], do: [{ op: 'damage', to: 't0', roll: '1d4 + SPI', type: 'fire' }] });
});

/* ----------------------------------------------------------------- helpers */

/** A small rule made for one test, loaded once under r5.<id>. */
const R = (id: string, spec: RuleSpec): string => { const p = `r5.${id}`; if (!C.rules.has(p)) C.addRule(p, 'rule.5', { name: p, ...spec }); return p; };
const M = (id: string, ...mods: Mod[]): string => R(id, { mods });
/** Additional flat damage of a named type on every attack. */
const plus = (n: number, type: DmgType): string => M(`plus-${type}-${n}`, { q: 'dmg', v: n, type });
/** Changes the primary damage type of the holder's attacks. */
const typed = (type: DmgType): string => M(`typed-${type}`, { q: 'dmgType', v: type });
const resist = (v: string): string => M(`resist-${v}`, { q: 'resist', v });
const immune = (v: string): string => M(`immune-${v}`, { q: 'immune', v });
const vulnerable = (v: string): string => M(`vulnerable-${v}`, { q: 'vulnerable', v });
/** Slowed shows that a trigger ran. */
const mark = (id: string, at: 'damaged' | 'lostHp' | 'attackDamaged', to: string): string => R(id, { on: [{ at, do: [{ op: 'cond', to, c: 'slowed' }] }] });
/** An activated ability that does this to one combatant. It is a harmful effect and not an attack. */
const zap = (id: string, dos: Op[], who: 'any' | 'enemy' = 'any'): string => R(id, { acts: [{ id: 'go', name: 'Zap', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who, range: 8 }], do: dos }] });
const press = (id: string): string => `ability:r5.${id}#act.go`;

const it1 = (e: string, x: Partial<ItemInst> = {}): ItemInst => ({ e, q: 1, ...x });
const LONG = it1('wpn.longsword'), CLUB = it1('wpn.club'), DAGGER = it1('wpn.dagger'), BOW = it1('wpn.shortbow'), STAFF = it1('wpn.quarterstaff'), MACE = it1('wpn.mace');
const CHEST = it1('arm.breastplate'), SHIELD = it1('shd.wooden-shield');
const gear = (...items: ItemInst[]): Partial<Who> => ({ rec: { items } });
/** The armoured B of several examples: Chest AD d6 (STR 3), and a shield with AD d4. */
const KNIGHT: Who = { plain: [3, 0, 0, 0], ...gear(CHEST, SHIELD) };

const SWORDSMAN: Who = { plain: [3, 0, 0, 0], ...gear(LONG) };
const foe = (b: Who): Who => ({ ...(b.m || b.hire || b.plain ? {} : { plain: [0, 0, 0, 0] as [number, number, number, number] }), ...(b.m ? {} : { side: 1 as const }), ...b });
/** A and B side by side, with A's activation begun. */
const duel = (a: Partial<Who> = {}, b: Who = {}, o: Partial<TableOpts> = {}): Table => table({ rows: ['AB......'], ...o, who: { A: { ...SWORDSMAN, ...a }, B: foe(b), ...o.who } }).start('A');

/** Everything offered to a combatant in Reaction questions so far: 'react.dodge', 'react.block', and so on. */
const offers = (t: Table, who: string): string[] => t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options).filter((o) => !o.no && o.u === t.id(who)).map((o) => o.id.split('|')[1]);
const offered = (t: Table, who: string, what: string): boolean => offers(t, who).some((p) => p.startsWith(what));
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
/** Damage done to a combatant so far, and the number of separate damage events. */
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const hits = (t: Table, who: string): number => t.evs('damage').filter((e) => e.u === t.id(who)).length;
const place = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
/** One printed attack of a combatant that has no action bar. */
const strike = (t: Table, who: string, nat: string, at: string, how: 'melee' | 'ranged' = 'melee'): Table => { const u = t.id(who), v = t.id(at); return t.run((g: G) => { g.push('attack', { u, w: -1, nat, how, t: [v] }); }); };
/** Rows with A at 5, 5 and B at an offset. */
const around = (dx: number, dy: number): string[] => Array.from({ length: 12 }, (_, y) => Array.from({ length: 24 }, (_x, x) => (x === 5 && y === 5 ? 'A' : x === 5 + dx && y === 5 + dy ? 'B' : '.')).join(''));

/* ------------------------------------------------------------------ 5, 5.1 */

describe('rule.5: Combat', () => {
  it('rule.5 (1471): a legal weapon attack rolls its damage at once, with no d20 and no Check', () => {
    // 5 + STR 3 = 8 (1493). The only die is the d10 of the weapon.
    const t = duel().dice([10, 5]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(hurt(t, 'B')).toBe(8);
    expect(t.evs('check')).toEqual([]);
  });
});

describe('rule.5-1: Combat Basics', () => {
  it('rule.5-1 (1475): a combatant is Engaged while adjacent, diagonals included, to an enemy that is not Knocked Out', () => {
    for (const [dx, dy] of [[1, 0], [1, 1], [-1, 1], [0, -1]]) {
      const t = table({ rows: around(dx, dy), who: { A: SWORDSMAN, B: foe({}) } });
      expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([true, true]);
    }
    const far = table({ rows: around(2, 0), who: { A: SWORDSMAN, B: foe({}) } });
    expect(engaged(far.s, far.u('A'))).toBe(false);
  });
  it('rule.5-1 (1475): a Knocked Out combatant is never Engaged, and does not make an enemy Engaged', () => {
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: foe({ hp: 0, cond: { knockedOut: true, prone: true } }) } });
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([false, false]);
  });
  it('rule.5-1 (1475): an adjacent ally does not make a combatant Engaged', () => {
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: { plain: [0, 0, 0, 0] } } });
    expect(engaged(t.s, t.u('A'))).toBe(false);
  });
  it('rule.5-1 (1477): a normal melee attack reaches the eight surrounding squares, diagonals included, and nothing beyond', () => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) {
      const t = table({ rows: around(dx, dy), who: { A: SWORDSMAN, B: foe({}) } }).start('A');
      expect([dx, dy, t.no('attack:0', 'B') === null]).toEqual([dx, dy, Math.max(Math.abs(dx), Math.abs(dy)) === 1]);
    }
  });
  it('rule.5-1 (1477): a melee attack targets an enemy, never an ally', () => {
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: { plain: [0, 0, 0, 0] } } }).start('A');
    expect(t.no('attack:0', 'B')).not.toBe(null);
  });
  it('rule.5-1 (1479): Reach attacks within 2 squares, diagonals included, instead of the 1.5" diagonal count', () => {
    // 1481: two diagonal squares are 3" of range, but they are inside the square band of Reach.
    for (const [dx, dy, ok] of [[1, 1, true], [2, 0, true], [2, 1, true], [2, 2, true], [-2, 2, true], [3, 0, false], [3, 3, false], [0, 3, false]] as [number, number, boolean][]) {
      const t = table({ rows: around(dx, dy), who: { A: { plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }, B: foe({}) } }).start('A');
      expect([dx, dy, t.no('attack:0', 'B') === null]).toEqual([dx, dy, ok]);
    }
  });
  it('rule.5-1 (1479): a rule that grants a longer melee distance reaches exactly the distance that it states', () => {
    const long = M('reach-3', { q: 'reach', v: 3 });
    for (const [d, ok] of [[3, true], [4, false]] as [number, boolean][]) {
      const t = table({ rows: around(d, 0), who: { A: { ...SWORDSMAN, rules: [long] }, B: foe({}) } }).start('A');
      expect(t.no('attack:0', 'B') === null).toBe(ok);
    }
  });
  it('rule.5-1 (1483): melee distance also limits the difference in elevation, 1" for a normal attack and 2" with Reach', () => {
    // 2.9.9: horizontal squares and vertical separation are compared separately. Adjacency needs 1" or less of each.
    for (const [w, h, ok] of [['wpn.longsword', 1, true], ['wpn.longsword', 2, false], ['wpn.partisan', 2, true], ['wpn.partisan', 3, false]] as [string, number, boolean][]) {
      const t = table({ rows: [`.${h}`], who: { A: { plain: [3, 0, 0, 0], ...gear(it1(w)) }, B: foe({}) } });
      place(place(t, 'A', 0, 0), 'B', 1, 0).start('A');
      expect(t.u('B').z).toBe(h);
      expect([w, h, t.no('attack:0', 'B') === null]).toEqual([w, h, ok]);
      expect(engaged(t.s, t.u('A'))).toBe(h === 1);
    }
  });
  it('rule.5-1 (1485): Reach does not change Engagement', () => {
    const t = table({ rows: ['A.B'], who: { A: { plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }, B: foe({}) } }).start('A');
    expect(t.no('attack:0', 'B')).toBe(null);
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([false, false]);
  });
  it('rule.5-1 (1487): a ranged attack needs range and LOS', () => {
    // Shortbow: 12" (3692). Each diagonal square is 1.5" of range (2.6), so 8 diagonals are 12" and 9 are 13.5".
    const at = (x: number, y: number, rows: string[] = ['']): boolean => {
      const t = table({ rows, who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe({}) } });
      return place(place(t, 'A', 0, 0), 'B', x, y).start('A').no('attack:0', 'B') === null;
    };
    expect([at(12, 0), at(13, 0), at(8, 8), at(9, 9)]).toEqual([true, false, true, false]);
    expect(at(5, 0, ['..#...'])).toBe(false);
  });
  it('rule.5-1 (1487): a ranged attack is legal beside an enemy, and each enemy whose melee attack could target the shooter may answer with Reflex Attack', () => {
    // B and C hold Clubs beside A. D is beside A with only a bow, and E is two squares away with a Club: neither can target A in melee.
    const t = table({
      rows: ['BAC.', '.D..', '...E'].map((r) => r.padEnd(8, '.')),
      who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe(gear(CLUB)), C: foe(gear(CLUB)), D: foe({ plain: [0, 2, 0, 0], ...gear(BOW) }), E: foe(gear(CLUB)) },
    }).start('A').say('react.reflex', 'react.reflex');
    // Arrow 4 + DEX 2 = 6. Each Reflex Attack rolls two d4 and keeps the lower (1709): 2, then 3, with STR 0.
    t.dice([6, 4], [4, 3], [4, 2], [4, 3], [4, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(hurt(t, 'B')).toBe(6);
    expect(hurt(t, 'A')).toBe(5);
    expect(['B', 'C', 'D', 'E'].map((k) => offered(t, k, 'react.reflex'))).toEqual([true, true, false, false]);
  });
  it('rule.5-1 (1491): melee and ranged weapon attacks cost 1 AP', () => {
    expect(duel().dice([10, 5]).act('attack:0', 'B').u('A').ap).toBe(2);
    const t = table({ rows: ['A...B'], who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe({}) } }).start('A').dice([6, 3]).act('attack:0', 'B');
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.5-1 (1492): a Finesse weapon adds DEX instead of STR, even when STR is higher', () => {
    // 2 + DEX 1 = 3.
    expect(hurt(duel({ plain: [3, 1, 0, 0], ...gear(DAGGER) }).dice([4, 2]).act('attack:0', 'B'), 'B')).toBe(3);
  });
  it('rule.5-1 (1493): any other melee weapon adds STR, even when DEX is higher or STR is negative', () => {
    // Mace: 2 + STR 1 = 3. Club: 3 + STR -1 = 2.
    expect(hurt(duel({ plain: [1, 3, 0, 0], ...gear(MACE) }).dice([6, 2]).act('attack:0', 'B'), 'B')).toBe(3);
    expect(hurt(duel({ plain: [-1, 3, 0, 0], ...gear(CLUB) }).dice([4, 3]).act('attack:0', 'B'), 'B')).toBe(2);
  });
  it('rule.5-1 (1494): a Thrown weapon without Finesse adds the higher of STR or DEX at range, and STR in melee', () => {
    const toss = (ab: [number, number, number, number]): number => hurt(table({ rows: ['A..B'], who: { A: { plain: ab, ...gear(it1('wpn.handaxe')) }, B: foe({}) } }).start('A').dice([6, 2]).act('attack:0:thrown', 'B'), 'B');
    expect([toss([1, 3, 0, 0]), toss([3, 1, 0, 0])]).toEqual([5, 5]);
    expect(hurt(duel({ plain: [1, 3, 0, 0], ...gear(it1('wpn.handaxe')) }).dice([6, 2]).act('attack:0', 'B'), 'B')).toBe(3);
  });
  it('rule.5-1 (1495): other ranged weapon attacks add DEX, even when STR is higher', () => {
    const t = table({ rows: ['A...B'], who: { A: { plain: [5, 2, 0, 0], ...gear(BOW) }, B: foe({}) } }).start('A').dice([6, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(4);
  });
  it('rule.5-1 (1497): a Monster adds no ability score to its printed damage', () => {
    // Dire Wolf, Bite: 1d8 + 2 piercing.
    const t = strike(table({ rows: ['WB'], who: { W: { m: 'mon.dire-wolf' }, B: { plain: [0, 0, 0, 0] } } }).dice([8, 5]), 'W', 'mon.dire-wolf.bite', 'B');
    expect(t.left).toBe(0);
    expect(hurt(t, 'B')).toBe(7);
  });
  it('rule.5-1 (1501): additional base dice are base dice, and the ability modifier is added once', () => {
    const two = M('base-1', { q: 'baseDice', v: 1 });
    // Two base dice: 4 + 5 + STR 3 = 12.
    expect(hurt(duel({ rules: [two] }).dice([10, 4], [10, 5]).act('attack:0', 'B'), 'B')).toBe(12);
    // Disadvantage adds one die and drops the single highest (2.4): 9 is dropped, 4 + 5 + 3 = 12.
    expect(hurt(duel({ rules: [two], cond: { weakened: true } }).dice([10, 9], [10, 4], [10, 5]).act('attack:0', 'B'), 'B')).toBe(12);
    // Advantage against a Prone target drops the single lowest: 2 is dropped, 4 + 5 + 3 = 12.
    expect(hurt(duel({ rules: [two] }, { cond: { prone: true } }).dice([10, 2], [10, 4], [10, 5]).act('attack:0', 'B'), 'B')).toBe(12);
  });
  it('rule.5-1 (1503): different sources of additional damage all count', () => {
    // An extra base die, a bonus d6 of fire, and +2: 4 + 5 + 3 + 2 = 14 slashing, and 3 fire. Together 17.
    const t = duel({ rules: [M('base-1', { q: 'baseDice', v: 1 }), M('bonus-d6-fire', { q: 'bonusDice', v: '1d6', type: 'fire' }), M('dmg-2', { q: 'dmg', v: 2 })] });
    t.dice([10, 4], [10, 5], [6, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(hurt(t, 'B')).toBe(17);
  });
  it('rule.5-1 (1503): two ongoing effects with the same name do not add up, and the strongest counts', () => {
    // 2.1.2: +2 and +3 from two effects called Blessing give +3. 5 + 3 + 3 = 11.
    const a = R('blessing-a', { name: 'Blessing', mods: [{ q: 'dmg', v: 2 }] }), b = R('blessing-b', { name: 'Blessing', mods: [{ q: 'dmg', v: 3 }] });
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: foe({}) } });
    t.run((g) => { for (const r of [a, b]) attach(g, g.s.units[t.id('A')], r, t.id('A'), { t: 'roundEnd', r: 1 }); });
    expect(hurt(t.start('A').dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(11);
  });
});

/* -------------------------------------------------------------- 5.1.1, 5.1.2 */

const reduce = (id: string, v: number, type?: string): string => M(`reduce-${id}`, { q: 'reduce', v, ...(type ? { type } : {}) });

describe('rule.5-1-1: Mitigation Order', () => {
  it('rule.5-1-1 (1509): AV is applied first, then other flat mitigation, each type to a minimum of 0', () => {
    // 2 + 3 = 5 slashing and 4 fire, against 6 AV and a reduction of 3 to any damage. AV first: slashing 0 (the last point of AV is lost, because
    // AV never reduces fire). Then the reduction: fire 4 - 3 = 1. Reduction first would leave 4 fire.
    const t = duel({ rules: [plus(4, 'fire')] }, { av: 6, rules: [reduce('any-3', 3)] }).dice([10, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(1);
  });
  it('rule.5-1-1 (1509): AV is one value that is spent across the physical types in the order listed', () => {
    // 2 + 3 = 5 slashing, then 4 blunt, against 6 AV: 0 slashing, and 4 - 1 = 3 blunt. Applying AV to each type in full would leave 0.
    const t = duel({ rules: [plus(4, 'blunt')] }, { av: 6 }).dice([10, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(3);
  });
  it('rule.5-1-1 (1509): one reduction that fits several types reduces them in the order the source lists them', () => {
    // 5 slashing, then 4 fire; reduce 5; Resistant to fire. Slashing first: 0 slashing, 4 fire halved to 2. Fire first would leave 4 slashing.
    expect(hurt(duel({ rules: [plus(4, 'fire')] }, { rules: [reduce('any-5', 5), resist('fire')] }).dice([10, 2]).act('attack:0', 'B'), 'B')).toBe(2);
    // The primary type is listed first: a fire sword deals 5 fire, then 4 slashing. Reduce 5: 0 fire and 4 slashing, doubled by Vulnerable to 8.
    expect(hurt(duel({ rules: [typed('fire'), plus(4, 'slashing')] }, { rules: [reduce('any-5', 5), vulnerable('slashing')] }).dice([10, 2]).act('attack:0', 'B'), 'B')).toBe(8);
  });
  it("rule.5-1-1 (1509): the affected combatant's controller chooses the order of other flat mitigation", () => {
    // 5 slashing and 3 fire, against "reduce any damage by 3" and "reduce physical damage by 5". Physical first: 0 slashing, then 3 - 3 = 0 fire.
    // The other order leaves 3 fire, so whoever controls B takes 0.
    const t = duel({ rules: [plus(3, 'fire')] }, { rules: [reduce('any-3', 3), reduce('physical-5', 5, 'physical')] }).dice([10, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(0);
  });
  it('rule.5-1-1 (1509): the order is free among a passive reduction and the reduction of a Reaction too', () => {
    // The same 5 slashing and 3 fire. "Any damage by 3" is passive, and "physical damage by 5" comes from a Reaction. The controller applies the Reaction first: 0.
    const brace = R('brace', { reacts: [{ id: 'brace', name: 'Brace', on: 'declare', cost: { ap: 1 }, protects: 'self', if: 'same(tgt, self)', effect: { k: 'reduce', roll: '5', types: ['physical'] } }] });
    const only = duel({ rules: [plus(3, 'fire')] }, { rules: [brace] }).say('brace').dice([10, 2]).act('attack:0', 'B');
    expect([hurt(only, 'B'), only.u('B').ap]).toEqual([3, 2]);
    const t = duel({ rules: [plus(3, 'fire')] }, { rules: [reduce('any-3', 3), brace] }).say('brace').dice([10, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([0, 2]);
  });
  it('rule.5-1-1 (1510): Resistant and Vulnerable apply to what is left after AV', () => {
    // 6 + 3 = 9 slashing, less 2 AV = 7, halved = 3 (rounded down, 2.6). Halving first would leave 2.
    expect(hurt(duel({}, { av: 2, rules: [resist('slashing')] }).dice([10, 6]).act('attack:0', 'B'), 'B')).toBe(3);
    // 2 + 3 = 5, less 2 = 3, doubled = 6. Doubling first would leave 8.
    expect(hurt(duel({}, { av: 2, rules: [vulnerable('slashing')] }).dice([10, 2]).act('attack:0', 'B'), 'B')).toBe(6);
  });
  it('rule.5-1-1 (1510): each type is halved and rounded separately', () => {
    // 5 slashing and 5 fire, Resistant to both: 2 + 2 = 4. Halving the total would give 5.
    expect(hurt(duel({ rules: [plus(5, 'fire')] }, { rules: [resist('slashing'), resist('fire')] }).dice([10, 2]).act('attack:0', 'B'), 'B')).toBe(4);
  });
  it('rule.5-1-1 (1510): Immune to one type leaves the others', () => {
    expect(hurt(duel({ rules: [plus(4, 'fire')] }, { rules: [immune('slashing')] }).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(4);
  });
  it('rule.5-1-1 (1515): the example: 6 slashing and 4 fire against 5 AV from a Block give 1 + 4 = 5 damage', () => {
    // 3 + STR 3 = 6 slashing. Chest AD 3 and shield AD 2 make 5 AV. The Fighter pays 1 AP before the dice.
    const t = duel({ rules: [plus(4, 'fire')] }, KNIGHT).say('react.block');
    t.dice([10, 3], [6, 3], [4, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(hurt(t, 'B')).toBe(5);
    expect(t.u('B').ap).toBe(2);
    expect(hits(t, 'B')).toBe(1);
  });
  it('rule.5-1-1 (1517): a final total of 0 does not damage, so nothing that waits for damage happens', () => {
    const run = (av: number): Table => duel({ rules: [mark('mark-tgt', 'attackDamaged', 'tgt')] }, { av, rules: [R('weak-when-hurt', { on: [{ at: 'damaged', do: [{ op: 'cond', to: 'self', c: 'weakened' }] }] })] }).dice([10, 5]).act('attack:0', 'B');
    // 8 slashing against 8 AV is 0, and against 7 AV it is 1.
    const none = run(8), some = run(7);
    expect([hurt(none, 'B'), has(none, 'B', 'slowed'), has(none, 'B', 'weakened')]).toEqual([0, false, false]);
    expect([hurt(some, 'B'), has(some, 'B', 'slowed'), has(some, 'B', 'weakened')]).toEqual([1, true, true]);
  });
  it('rule.5-1-1 (1519): Dodge may be declared against damage of any type, and reductions apply to any type', () => {
    for (const type of ['psychic', 'acid', 'necrotic', 'slashing'] as DmgType[]) {
      // 5 + 3 = 8, reduced by 3.
      const t = duel({ rules: [typed(type)] }, { rules: [reduce('any-3', 3)] }).dice([10, 5]).act('attack:0', 'B');
      expect([type, offered(t, 'B', 'react.dodge'), hurt(t, 'B')]).toEqual([type, true, 5]);
    }
  });
});

describe('rule.5-1-2: Combat Reaction Guide', () => {
  it('rule.5-1-2 (1525): Block costs 1 AP', () => {
    const t = duel({}, KNIGHT).say('react.block').dice([10, 5], [6, 1], [4, 1]).act('attack:0', 'B');
    expect(t.u('B').ap).toBe(2);
  });
  it('rule.5-1-2 (1526): Dodge costs 1 AP', () => {
    const t = duel().say('react.dodge').dice([10, 5], [20, 5]).act('attack:0', 'B');
    expect(t.u('B').ap).toBe(2);
  });
  it('rule.5-1-2 (1527): Parry costs 1 AP', () => {
    const t = duel({}, { plain: [1, 0, 0, 0], ...gear(MACE) }).say('react.parry').dice([10, 5], [6, 2]).act('attack:0', 'B');
    expect(t.u('B').ap).toBe(2);
  });
  it('rule.5-1-2 (1528): Reflex Attack costs 1 AP, and answers a Move out of melee distance or a ranged attack within it', () => {
    const t = duel({}, gear(CLUB)).say('react.reflex').dice([4, 3], [4, 3]).move(0, 3);
    expect([t.u('B').ap, hurt(t, 'A')]).toEqual([2, 3]);
    const r = duel({ plain: [0, 2, 0, 0], ...gear(BOW) }, gear(CLUB)).say('react.reflex').dice([6, 1], [4, 3], [4, 3]).act('attack:0', 'B');
    expect([r.u('B').ap, hurt(r, 'A')]).toEqual([2, 3]);
  });
});

/* --------------------------------------------------------------------- 5.2 */

describe('rule.5-2: The Attack Sequence', () => {
  it('rule.5-2 (1534): an attack whose target is not legal cannot be declared, and costs nothing', () => {
    const t = table({ rows: ['A.B'], who: { A: SWORDSMAN, B: foe({}) } }).start('A');
    expect(t.no('attack:0', 'B')).not.toBe(null);
    expect(() => t.act('attack:0', 'B')).toThrow();
    expect(t.u('A').ap).toBe(3);
  });
  it('rule.5-2 (1534): visibility and Cover are settled at declaration', () => {
    // A Hidden enemy cannot be targeted (5.9). Cover gives a ranged weapon attack Disadvantage (2.8.4): 5 and 2 keep 2, + DEX 2 = 4.
    const set = (b: Who): Table => { const t = table({ rows: ['.....c'], who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe(b) } }); return place(place(t, 'A', 0, 0), 'B', 5, 0).start('A'); };
    expect(set({ hidden: true }).no('attack:0', 'B')).not.toBe(null);
    const t = set({}).dice([6, 5], [6, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(4);
  });
  const guard = (): string => R('guard', { reacts: [{ id: 'guard', name: 'Guard', on: 'redirect', cost: { ap: 1 }, protects: 'tgt', if: 'ally(self, tgt) && dist(self, tgt) <= 2', effect: { k: 'redirect', to: 'self' } }] });
  it('rule.5-2 (1535): redirection comes first, and the attack then goes against the new target', () => {
    // C stands beside both A and B and takes the attack: 5 + 3 = 8 to C. C has used their Reaction to this attack, so only B's side is done.
    const t = table({ rows: ['AB', '.C'], who: { A: SWORDSMAN, B: foe({}), C: foe({ rules: [guard()] }) } }).start('A').say('guard').dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), hurt(t, 'C'), t.u('C').ap]).toEqual([0, 8, 2]);
    expect(offered(t, 'C', 'react.dodge')).toBe(false);
  });
  it('rule.5-2 (1535): an attack that is no longer legal after redirection fails, and its AP stays spent', () => {
    // C is two squares from A, out of melee distance (1477). The attack fails under 4.6 with no damage dice.
    const t = table({ rows: ['ABC'], who: { A: SWORDSMAN, B: foe({}), C: foe({ rules: [guard()] }) } }).start('A').say('guard').dice().act('attack:0', 'B');
    expect([hurt(t, 'B'), hurt(t, 'C'), t.u('A').ap, t.u('C').ap]).toEqual([0, 0, 2, 2]);
  });
  it('rule.5-2 (1535): every Reaction is declared before any damage die, and none after', () => {
    const t = duel({}, { ...KNIGHT, luck: 0 });
    t.stop = true;
    t.dice([10, 5], [6, 1]).act('attack:0', 'B');
    let asks = 0;
    while (t.ask?.point === 'react') { asks++; expect(t.left).toBe(2); expect(t.evs('damage.roll')).toEqual([]); t.decide(legal.fallback(t.s, t.ask)); }
    expect(asks).toBeGreaterThan(0);
    expect(t.left).toBe(0);
    expect(t.ask?.point).toBe('act');
    expect(hurt(t, 'B')).toBe(7);
  });
  it('rule.5-2 (1535): the AP of a Block, Dodge, or Parry stays spent when the attack is a Total Miss', () => {
    // 1536: a Total Miss ends the attack before step 4, so no DEX Check is rolled.
    const t = duel().say('react.dodge').dice([10, 1]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 0, 2]);
  });
  const insist = (): string => R('insist', { reacts: [{ id: 'insist', name: 'Insist', on: 'declare', cost: { ap: 1 }, if: 'same(by, self)', protects: 'none', commit: 'baseOne', effect: { k: 'reroll' } }] });
  it('rule.5-2 (1535): a result-dependent Reaction commits its cost, and gets it back when the result does not come', () => {
    const t = duel({ rules: [insist()] }).say('insist').dice([10, 5]).act('attack:0', 'B');
    expect([t.u('A').ap, t.u('A').apHeld, hurt(t, 'B')]).toEqual([2, 0, 8]);
  });
  it('rule.5-2 (1536): a retained base die is rerolled before Total Miss is determined', () => {
    // 1 becomes 6 through the committed Reaction: 6 + 3 = 9, and the second AP is spent.
    const t = duel({ rules: [insist()] }).say('insist').dice([10, 1], [10, 6]).act('attack:0', 'B');
    expect([t.u('A').ap, t.u('A').apHeld, hurt(t, 'B')]).toEqual([1, 0, 9]);
  });
  it('rule.5-2 (1536): a reroll of a retained die can make a Critical Hit', () => {
    // 1 becomes 10, which explodes for 2: 10 + 2 + 3 = 15.
    const t = duel({ rules: [M('reroll-1', { q: 'rerollOnes' })] }).dice([10, 1], [10, 10], [10, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([15, true]);
  });
  it('rule.5-2 (1536): Luck rebuilds the whole roll, so that a Total Miss can become a success', () => {
    const t = duel({ luck: 1 });
    t.stop = true;
    t.dice([10, 1], [10, 7]).act('attack:0', 'B');
    while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
    expect(t.ask?.point).toBe('luck');
    t.answer(t.ask!.options.find((o) => !o.no && o.u === t.id('A'))?.id ?? t.ask!.options.find((o) => /luck|yes|spend/i.test(`${o.id} ${o.label}`))!.id);
    // 7 + 3 = 10.
    expect([t.left, hurt(t, 'B'), t.u('A').luck]).toEqual([0, 10, 0]);
  });
  it('rule.5-2 (1536): after a Luck reroll only the new result counts: no Critical Hit is left from the old one', () => {
    // The first roll is 10, exploding for 4. B spends Luck: 5 + 3 = 8 with no Bleeding.
    const t = duel({}, { luck: 1 });
    t.stop = true;
    t.dice([10, 10], [10, 4], [10, 5]).act('attack:0', 'B');
    while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
    expect(t.ask?.point).toBe('luck');
    t.answer(t.ask!.options.find((o) => !o.no && o.u === t.id('B'))?.id ?? t.ask!.options.find((o) => /luck|yes|spend/i.test(`${o.id} ${o.label}`))!.id);
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding'), t.u('B').luck]).toEqual([0, 8, false, 0]);
  });
  it('rule.5-2 (1536): the total of each damage type is announced', () => {
    const t = duel({ rules: [plus(4, 'fire')] }).dice([10, 5]).act('attack:0', 'B');
    const e = t.evs('damage.roll');
    expect(e).toHaveLength(1);
    expect([e[0].by, e[0].total]).toEqual([[['slashing', 8], ['fire', 4]], 12]);
  });
  it('rule.5-2 (1537): the defensive Reaction resolves before armour: a Dodge that succeeds rolls no AD', () => {
    const t = duel({}, { ...KNIGHT, plain: [3, 3, 0, 0] }).say('react.dodge').dice([10, 5], [20, 15]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('rule.5-2 (1538): damage comes off HP before Critical Hit effects that depend on it', () => {
    // 10, exploding for 1, + 3 = 14 slashing against 14 AV is 0 and does not cause Bleeding (1560). Against 13 AV it is 1, and it does.
    const run = (av: number): Table => duel({}, { av }).dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([hurt(run(14), 'B'), has(run(14), 'B', 'bleeding'), hurt(run(13), 'B'), has(run(13), 'B', 'bleeding')]).toEqual([0, false, 1, true]);
  });
  it('rule.5-2 (1540): flat damage without base dice is never a Total Miss or a Critical Hit', () => {
    // Unarmed Combat: 1 blunt + STR (3638). With STR 0 that is 1, and the blunt rider (1559) does not follow.
    const bare = duel({ plain: [0, 0, 0, 0], rec: {} }).dice().act('nat:wpn.unarmed-combat', 'B');
    expect([hurt(bare, 'B'), bare.u('B').ap, bare.evs('crit').length, bare.evs('totalmiss').length]).toEqual([1, 3, 0, 0]);
    expect(hurt(duel({ plain: [3, 0, 0, 0], rec: {} }).dice().act('nat:wpn.unarmed-combat', 'B'), 'B')).toBe(4);
  });
});

/* --------------------------------------------------------------------- 5.3 */

describe('rule.5-3: Critical Hits and Exploding Damage Dice', () => {
  const two = (): string => M('base-1', { q: 'baseDice', v: 1 });
  it('rule.5-3 (1547): a maximum base die is a Critical Hit, and each maximum bonus die explodes again', () => {
    // 10 + 10 + 3 + STR 3 = 26.
    const t = duel({}, { hp: 60 }).dice([10, 10], [10, 10], [10, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 26, true]);
  });
  it('rule.5-3 (1546): any one retained die at its maximum is enough, and only that die explodes', () => {
    // 10 + 2, one bonus die of 4, + 3 = 19.
    const t = duel({ rules: [two()] }, { hp: 60 }).dice([10, 10], [10, 2], [10, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 19, true]);
  });
  it('rule.5-3 (1547): every retained maximum die rolls its own bonus die', () => {
    // 10 + 10 + 4 + 2 + 3 = 29.
    const t = duel({ rules: [two()] }, { hp: 60 }).dice([10, 10], [10, 10], [10, 4], [10, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 29]);
  });
  it('rule.5-3 (1548): a Total Miss deals no damage at all and ends the attack', () => {
    // 1 + 3 + 2 slashing and 4 fire would be 10. The knight's AD is not rolled.
    const t = duel({ rules: [M('dmg-2', { q: 'dmg', v: 2 }), plus(4, 'fire')] }, KNIGHT).dice([10, 1]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('A').ap]).toEqual([0, 0, 2]);
    expect(t.evs('totalmiss')).toHaveLength(1);
  });
  it('rule.5-3 (1548): only all retained base dice at 1 make a Total Miss', () => {
    // 1 + 2 + 3 = 6, but 1 and 1 miss.
    expect(hurt(duel({ rules: [two()] }).dice([10, 1], [10, 2]).act('attack:0', 'B'), 'B')).toBe(6);
    expect(hurt(duel({ rules: [two()] }).dice([10, 1], [10, 1]).act('attack:0', 'B'), 'B')).toBe(0);
  });
  it('rule.5-3 (1550): a die that Disadvantage drops cannot score a Critical Hit, and the die that is kept can be a Total Miss', () => {
    // 10 and 4 keep 4: 4 + 3 = 7. 1 and 6 keep 1: a Total Miss.
    const t = duel({ cond: { weakened: true } }).dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 7, false]);
    expect(hurt(duel({ cond: { weakened: true } }).dice([10, 1], [10, 6]).act('attack:0', 'B'), 'B')).toBe(0);
  });
  it('rule.5-3 (1550): Advantage drops a 1 before Total Miss, and keeps a maximum die', () => {
    // Against a Prone target, 10 and 1 keep 10, which explodes for 2: 10 + 2 + 3 = 15.
    const t = duel({}, { cond: { prone: true } }).dice([10, 1], [10, 10], [10, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 15, true]);
    expect(hurt(duel({}, { cond: { prone: true } }).dice([10, 1], [10, 2]).act('attack:0', 'B'), 'B')).toBe(5);
  });
  it('rule.5-3 (1550): bonus damage dice do not score a Critical Hit, and do not explode', () => {
    // 5 + 3 slashing and a 6 on the d6 of fire: 14.
    const t = duel({ rules: [M('bonus-d6-fire', { q: 'bonusDice', v: '1d6', type: 'fire' })] }).dice([10, 5], [6, 6]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 14, false]);
  });
  it('rule.5-3 (1552): only the rider of the primary damage type applies', () => {
    // A Club (blunt) with 4 slashing: 4, exploding for 2, + 4 = 10. B loses 1 AP and does not Bleed.
    const t = duel({ plain: [0, 0, 0, 0], ...gear(CLUB), rules: [plus(4, 'slashing')] }).dice([4, 4], [4, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap, has(t, 'B', 'bleeding')]).toEqual([10, 2, false]);
    // A Longsword (slashing) with 4 piercing: 10 + 2 + 3 = 15 slashing and 4 piercing, less 3 AV = 16. AV is not ignored.
    const u = duel({ rules: [plus(4, 'piercing')] }, { hp: 60, av: 3 }).dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([hurt(u, 'B'), has(u, 'B', 'bleeding')]).toEqual([16, true]);
  });
  const SPEAR: Partial<Who> = { plain: [1, 1, 0, 0], ...gear(it1('wpn.spear')) };
  it('rule.5-3 (1558): a piercing Critical Hit ignores AV, for every type of that attack', () => {
    // Spear in two hands, 1d8 + STR 1: 5 + 1 - 3 AV = 3 normally. On 8, exploding for 2: 11, and AV counts for nothing.
    expect(hurt(duel(SPEAR, { av: 3 }).dice([8, 5]).act('attack:0', 'B'), 'B')).toBe(3);
    expect(hurt(duel(SPEAR, { av: 3 }).dice([8, 8], [8, 2]).act('attack:0', 'B'), 'B')).toBe(11);
    // With 2 slashing more, the attack still ignores AV: 13.
    expect(hurt(duel({ ...SPEAR, rules: [plus(2, 'slashing')] }, { av: 3 }).dice([8, 8], [8, 2]).act('attack:0', 'B'), 'B')).toBe(13);
  });
  it('rule.5-3 (1558): a piercing Critical Hit also ignores AV from Chest AD and from a Block', () => {
    // 8 + 2 + 1 = 11. Dice for AD may or may not be rolled, and they change nothing. The last two are there in case they are.
    const t = duel(SPEAR, KNIGHT).say('react.block').dice([8, 8], [8, 2], [6, 6], [4, 4]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([11, 2]);
  });
  const CLUBBER: Partial<Who> = { plain: [0, 0, 0, 0], ...gear(CLUB) };
  it('rule.5-3 (1559): a blunt Critical Hit halves AV, rounded down, and takes 1 AP', () => {
    // 4 + 3 = 7 blunt. 5 AV becomes 2: 5 damage.
    const t = duel(CLUBBER, { av: 5 }).dice([4, 4], [4, 3]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap, has(t, 'B', 'prone')]).toEqual([5, 2, false]);
  });
  it('rule.5-3 (1559): it is the total AV that is halved, with Chest AD, shield AD, and flat AV together', () => {
    // AD 3 + AD 3 + 1 AV = 7, halved to 3: 7 - 3 = 4. Halving each part would leave 1 + 1 + 0 = 2 AV.
    const t = duel(CLUBBER, { ...KNIGHT, av: 1 }).say('react.block').dice([4, 4], [4, 3], [6, 3], [4, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 4]);
  });
  it('rule.5-3 (1559): a target with no AP becomes Prone instead', () => {
    const t = duel(CLUBBER, { ap: 0 }).dice([4, 4], [4, 3]).act('attack:0', 'B');
    expect([t.u('B').ap, has(t, 'B', 'prone')]).toEqual([0, true]);
  });
  it('rule.5-3 (1559): AP is counted after the attack: a last AP spent on Block leaves the target Prone', () => {
    const t = duel(CLUBBER, { ...KNIGHT, ap: 1 }).say('react.block').dice([4, 4], [4, 3], [6, 1], [4, 1]).act('attack:0', 'B');
    expect([t.u('B').ap, has(t, 'B', 'prone')]).toEqual([0, true]);
  });
  it('rule.5-3 (1559): a Monster becomes Prone, and the substitute for AP loss in 9.1 does not apply', () => {
    // Bandit: 16 HP, 1 AV, halved to 0. 4 + 3 = 7. 7582: the blunt rider is the different specific result.
    const t = duel(CLUBBER, { m: 'mon.bandit' }).dice([4, 4], [4, 3]).act('attack:0', 'B');
    expect([t.u('B').hp, has(t, 'B', 'prone'), !!t.u('B').mon?.shaken]).toEqual([9, true, false]);
  });
  it('rule.5-3 (1559): the blunt rider needs no damage', () => {
    // 4 + 1 = 5 against 30 AV halved to 15.
    const t = duel(CLUBBER, { av: 30 }).dice([4, 4], [4, 1]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([0, 2]);
  });
  it('rule.5-3 (1560): a slashing Critical Hit causes Bleeding only if the target suffers at least 1 damage of any type', () => {
    // 10 + 2 + 3 = 15 against 20 AV is 0. With 4 fire, the attack still deals 4 damage, and the target Bleeds.
    expect(has(duel({}, { av: 20 }).dice([10, 10], [10, 2]).act('attack:0', 'B'), 'B', 'bleeding')).toBe(false);
    const t = duel({ rules: [plus(4, 'fire')] }, { av: 20 }).dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([4, true]);
    expect(has(duel().dice([10, 9]).act('attack:0', 'B'), 'B', 'bleeding')).toBe(false);
  });
  it('rule.5-3 (1562): other damage types explode but have no universal rider', () => {
    // A fire sword: 10 + 2 + 3 = 15.
    const t = duel({ rules: [typed('fire')] }).dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').cond, t.u('B').ap]).toEqual([15, [], 3]);
  });
  it('rule.5-3 (1562): a wider critical range is followed, but only a die at its maximum explodes', () => {
    // Critical Hits on 9 and 10: a 9 is a Critical Hit (Bleeding), and 1547 gives a bonus die only for the maximum. 9 + 3 = 12.
    const t = duel({ rules: [M('crit-on-1', { q: 'critOn', v: 1 })] }).dice([10, 9]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 12, true]);
  });
  it('rule.5-3 (1564): a Critical Hit that deals normal damage neither explodes nor applies its rider', () => {
    // 10 + 3 = 13.
    const t = duel({}, { rules: [M('no-crit', { q: 'defNoCrit' })] }).dice([10, 10]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 13, false]);
  });
});

/* ------------------------------------------------------------- 5.4.1, 5.4.2 */

describe('rule.5-4-1: HP Loss and Untyped Harm', () => {
  it('rule.5-4-1 (1570): HP loss ignores AV, AD, reductions, Resistant, and Immune, and is not damage', () => {
    const id = zap('drain-4', [{ op: 'lose', to: 't0', roll: '4' }]);
    const t = duel({ rules: [id] }, { ...KNIGHT, av: 5, rules: [resist('all'), immune('all'), mark('mark-damaged', 'damaged', 'self'), R('weak-when-lost', { on: [{ at: 'lostHp', do: [{ op: 'cond', to: 'self', c: 'weakened' }] }] })] });
    t.dice().act(press('drain-4'), 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'slowed'), has(t, 'B', 'weakened')]).toEqual([4, false, true]);
  });
  it('rule.5-4-1 (1572): HP cannot rise above Max HP, and the excess is lost', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], hp: 18 } } });
    t.run((g) => { heal(g, g.s.units[t.id('A')], 5); });
    expect([t.u('A').hp, t.u('A').hpMax]).toEqual([20, 20]);
  });
  it('rule.5-4-1 (1572): current HP drops with a lowered Max HP', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0] } } });
    t.run((g) => { attach(g, g.s.units[t.id('A')], M('frail', { q: 'hpMax', v: -4 }), -1, { t: 'roundEnd', r: 1 }); });
    expect(t.u('A').hp).toBe(16);
  });
  it('rule.5-4-1 (1574): a modifier that names no type joins the primary type', () => {
    // +2 on a fire sword is fire and ignores 3 AV: 5 + 3 + 2 = 10. On a slashing sword it is slashing: 10 - 3 = 7.
    const two = M('dmg-2', { q: 'dmg', v: 2 });
    expect(hurt(duel({ rules: [two, typed('fire')] }, { av: 3 }).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(10);
    expect(hurt(duel({ rules: [two] }, { av: 3 }).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(7);
  });
  it('rule.5-4-1 (1576): additional damage joins the triggering source before mitigation', () => {
    // 5 + 3 + 4 = 12 slashing, less 3 AV once = 9, in one amount.
    const t = duel({ rules: [R('extra-4', { on: [{ at: 'attackRolled', do: [{ op: 'extra', to: 'tgt', roll: '4', type: 'slashing' }] }] })] }, { av: 3 }).dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), hits(t, 'B')]).toEqual([9, 1]);
  });
  it('rule.5-4-1 (1576): damage after the attack resolves is a separate source, with its own mitigation and Reactions', () => {
    // (8 - 3) + (4 - 3) = 6. B may answer each source.
    const late = R('after-4', { on: [{ at: 'attackDone', do: [{ op: 'damage', to: 'tgt', roll: '4', type: 'slashing' }] }] });
    const t = duel({ rules: [late] }, { ...gear(SHIELD), av: 3 }).dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), hits(t, 'B')]).toEqual([6, 2]);
    // The second source deals slashing damage of its own, so B may declare Block against it as well (1645).
    expect(offers(t, 'B').filter((x) => x === 'react.block')).toHaveLength(2);
  });
});

describe('rule.5-4-2: Temporary HP', () => {
  const pay = (n: number): string => R(`pay-${n}`, { acts: [{ id: 'go', name: 'Pay', cost: { ap: 1, hp: n }, do: [{ op: 'note', text: 'paid' }] }] });
  it('rule.5-4-2 (1580): Temporary HP is not healing and raises neither HP nor Max HP', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], cond: { bleeding: true } } } });
    t.set((s) => { s.units[t.id('A')].hp = 12; }).run((g) => giveThp(g, g.s.units[t.id('A')], 5));
    expect([t.u('A').hp, t.u('A').hpMax, t.u('A').thp, has(t, 'A', 'bleeding')]).toEqual([12, 20, 5, true]);
  });
  it('rule.5-4-2 (1582): an HP cost is paid from HP, never from Temporary HP', () => {
    const t = duel({ thp: 5, rules: [pay(3)] }).act(press('pay-3'));
    expect([t.u('A').hp, t.u('A').thp]).toEqual([17, 5]);
  });
  it('rule.5-4-2 (1582): an HP cost above current HP cannot be paid, whatever the Temporary HP', () => {
    const t = duel({ thp: 5, rules: [pay(3)] }).set((s) => { s.units[0].hp = 2; });
    expect(t.no(press('pay-3'))).not.toBe(null);
  });
  it('rule.5-4-2 (1582): a combatant with exactly the HP of the cost has enough to pay it, and 0 HP ends all Temporary HP', () => {
    // The text asks only for enough current HP. Paying the last 3 HP Knocks the Hero Out, and 1588 then takes the Temporary HP. Injuries Roll: 4, still Knocked Out.
    const t = duel({ thp: 5, rules: [pay(3)] }).set((s) => { s.units[0].hp = 3; });
    expect(t.no(press('pay-3'))).toBe(null);
    t.dice([20, 4]).act(press('pay-3'));
    expect([t.u('A').hp, t.u('A').thp]).toEqual([0, 0]);
  });
  it('rule.5-4-2 (1582): an amount that a combatant chooses to lose is not absorbed either', () => {
    const cut = R('cut-3', { acts: [{ id: 'go', name: 'Cut', cost: { ap: 1 }, do: [{ op: 'lose', to: 'self', roll: '3' }] }] });
    const t = duel({ thp: 5, rules: [cut] }).act(press('cut-3'));
    expect([t.u('A').hp, t.u('A').thp]).toEqual([17, 5]);
    // 1588: at 0 HP, the 5 Temporary HP are lost. Injuries Roll 4: still Knocked Out.
    const u = duel({ thp: 5, rules: [cut] }).set((s) => { s.units[0].hp = 3; }).dice([20, 4]).act(press('cut-3'));
    expect([u.u('A').hp, u.u('A').thp, has(u, 'A', 'knockedOut')]).toEqual([0, 0, true]);
  });
  it('rule.5-4-2 (1584): the HP loss of a condition comes off Temporary HP too', () => {
    // Bleeding: 2 HP at the end of the activation (5.9). 5 - 2 = 3, whether an enemy caused it, nobody (as by the Injuries Table), or the holder.
    const bleed = (by: string): number[] => {
      const t = table({ rows: ['AB'], who: { A: { plain: [0, 0, 0, 0], thp: 5 }, B: foe({}) } });
      t.run((g) => { addCond(g, g.s.units[t.id('A')], 'bleeding', { by: by ? t.id(by) : -1 }); }).start('A').end();
      return [t.u('A').hp, t.u('A').thp];
    };
    expect([bleed('B'), bleed(''), bleed('A')]).toEqual([[20, 3], [20, 3], [20, 3]]);
  });
  it('rule.5-4-2 (1584): damage and HP loss come off Temporary HP first, and the excess off HP', () => {
    // 8 damage against 5: 3 to HP. 4 HP loss against 5: none to HP, and 1 left.
    const hit = duel({}, { thp: 5 }).dice([10, 5]).act('attack:0', 'B');
    expect([hurt(hit, 'B'), hit.u('B').thp]).toEqual([3, 0]);
    const lost = duel({ rules: [zap('drain-4', [{ op: 'lose', to: 't0', roll: '4' }])] }, { thp: 5 }).act(press('drain-4'), 'B');
    expect([hurt(lost, 'B'), lost.u('B').thp]).toEqual([0, 1]);
  });
  it('rule.5-4-2 (1584): damage that Temporary HP absorbs was still suffered', () => {
    // 1517 and 1560 ask for the final damage total, which is 10 + 1 + 3 = 14 here.
    const t = duel({}, { thp: 20, rules: [mark('mark-damaged', 'damaged', 'self')] }).dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').thp, has(t, 'B', 'slowed'), has(t, 'B', 'bleeding')]).toEqual([0, 6, true, true]);
  });
  it('rule.5-4-2 (1586): Temporary HP does not stack, and the higher value stays', () => {
    const gain = (was: number, n: number): number => { const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], thp: was } } }); return t.run((g) => giveThp(g, g.s.units[t.id('A')], n)).u('A').thp; };
    expect([gain(4, 3), gain(4, 6), gain(4, 4)]).toEqual([4, 6, 4]);
  });
  it('rule.5-4-2 (1588): Temporary HP lasts through step 1 of the End of Round and expires in step 2', () => {
    // Burning deals 1 fire damage in step 1 (3.5). Temporary HP absorbs it, and the rest is gone afterward.
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], thp: 3, cond: { burning: true } } } }).round();
    expect([t.u('A').hp, t.u('A').thp]).toEqual([20, 0]);
  });
  it('rule.5-4-2 (1588): leaving the battlefield ends Temporary HP', () => {
    const id = zap('banish', [{ op: 'remove', who: 't0', how: 'banished', until: 'roundEnd' }]);
    const t = duel({ rules: [id] }, { thp: 5 }).act(press('banish'), 'B');
    expect([t.u('B').at === 'in', t.u('B').thp]).toEqual([false, 0]);
  });
  it('rule.5-4-2 (1590): the example: 5, then 4 left, a new 3 is ignored, and 6 damage takes 2 HP', () => {
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: foe({}) } });
    const gain = (n: number): void => { t.run((g) => giveThp(g, g.s.units[t.id('B')], n)); };
    gain(5);
    t.set((s) => { s.units[t.id('B')].thp = 4; });
    gain(3);
    expect(t.u('B').thp).toBe(4);
    // 3 + STR 3 = 6 damage.
    t.start('A').dice([10, 3]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').thp]).toEqual([2, 0]);
    t.end();
    gain(5);
    expect(t.round().u('B').thp).toBe(0);
  });
});

/* ------------------------------------------------------------- 5.4.3, 5.4.4 */

const TYPES: DmgType[] = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];
describe('rule.5-4-3: Damage Types', () => {
  it('rule.5-4-3 (1596): every printed attack uses only the twelve damage types', () => {
    const seen = new Set<string>();
    for (const a of DATA.attacks.values()) for (const d of a.dmg) seen.add(d.type);
    expect(seen.size).toBeGreaterThan(8);
    expect([...seen].filter((x) => !TYPES.includes(x as DmgType))).toEqual([]);
  });
  it('rule.5-4-3 (1598): the letters in the weapon tables stand for the printed damage types', () => {
    const NAMES: Record<string, string> = { Ac: 'acid', Ar: 'arcane', B: 'blunt', F: 'fire', H: 'holy', I: 'ice', L: 'lightning', N: 'necrotic', P: 'piercing', Po: 'poison', Ps: 'psychic', S: 'slashing' };
    const all = JSON.parse(readFileSync(new URL('../../data/generated/weapons.json', import.meta.url), 'utf8')) as { id: string; text: string; dmg: { type: string }[] }[];
    let n = 0;
    for (const w of all) {
      const letters = [...w.text.matchAll(/\d \((Ac|Ar|Po|Ps|[BFHILNPS])\)/g)].map((m) => NAMES[m[1]]);
      if (!letters.length) continue;
      n++;
      expect([w.id, [...new Set(w.dmg.map((d) => d.type))].sort()]).toEqual([w.id, [...new Set(letters)].sort()]);
    }
    expect(n).toBeGreaterThan(30);
  });
  it('rule.5-4-3 (1615): AV reduces blunt, piercing, and slashing damage, and no other type', () => {
    // 5 + 3 = 8, less 3 AV for the three physical types.
    const got = TYPES.map((type) => [type, hurt(duel({ rules: [typed(type)] }, { av: 3 }).dice([10, 5]).act('attack:0', 'B'), 'B')]);
    expect(got).toEqual(TYPES.map((type) => [type, ['blunt', 'piercing', 'slashing'].includes(type) ? 5 : 8]));
  });
  it('rule.5-4-3 (1615): AV works against physical damage that is no attack: an ability, and Dangerous Terrain', () => {
    // 8 slashing from an ability, less 3 AV = 5.
    const t = duel({ rules: [zap('shards-8', [{ op: 'damage', to: 't0', roll: '8', type: 'slashing' }])] }, { av: 3 }).dice().act(press('shards-8'), 'B');
    expect(hurt(t, 'B')).toBe(5);
    // Spikes: 1d4 piercing. 4 less 1 AV = 3.
    const u = table({ rows: ['A.x'], who: { A: { plain: [0, 0, 0, 0], av: 1 } }, feature: { x: { name: 'Spikes', hazard: { roll: '1d4', type: 'piercing', name: 'Spikes' } } } }).start('A').dice([4, 4]).move(2, 0);
    expect(hurt(u, 'A')).toBe(3);
  });
  it('rule.5-4-3 (1622): Chest AD and every flat AV add up', () => {
    // 8 slashing. AD 4 + 2 AV = 6: 2 damage.
    const t = duel({}, { plain: [3, 0, 0, 0], ...gear(CHEST), av: 2 }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 2]);
  });
  it('rule.5-4-3 (1622): an enchantment that adds to an AD roll is counted once', () => {
    // Enchanted +1 Breastplate: +1 to AD rolls (3775). 8 slashing less 4 + 1 = 3 damage.
    const t = duel({}, { plain: [3, 0, 0, 0], ...gear(it1('arm.breastplate', { qual: ['qual.a.enchanted-1'] })) }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 3]);
  });
  it('rule.5-4-3 (1622): AD is automatic: no AP, no Reaction, and it works while Stunned', () => {
    const t = duel({}, { plain: [3, 0, 0, 0], ...gear(CHEST), ap: 0, cond: { stunned: true } }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 4, 0]);
    expect(offers(t, 'B')).toEqual([]);
  });
  it('rule.5-4-3 (1622): AD is rolled only against physical damage, and once for each source', () => {
    // A fire sword rolls no AD. Slashing with blunt rolls it once: 8 + 4 = 12, less 4 = 8.
    const f = duel({ rules: [typed('fire')] }, { plain: [3, 0, 0, 0], ...gear(CHEST) }).dice([10, 5]).act('attack:0', 'B');
    expect([f.left, hurt(f, 'B')]).toEqual([0, 8]);
    const t = duel({ rules: [plus(4, 'blunt')] }, { plain: [3, 0, 0, 0], ...gear(CHEST) }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8]);
  });
  it('rule.5-4-3 (1624): a shield gives nothing without Block', () => {
    // The Aegis: d4 AD and +1 AV (4725). Without Block neither counts: 8 damage. With Block: 3 + 1 = 4 AV, so 4 damage.
    const b: Who = { plain: [1, 0, 0, 0], ...gear(it1('itm.the-aegis')) };
    const t = duel({}, b).dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8]);
    const u = duel({}, b).say('react.block').dice([10, 5], [4, 3]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B')]).toEqual([0, 4]);
  });
  it('rule.5-4-3 (1624): a Monster, a Hireling, and a Summon apply their listed AV without a die', () => {
    // 2 + 3 = 5 slashing. Bandit 1 AV: 4. Guard 2 AV: 3. Thornwight 1 AV: 4.
    for (const [b, n] of [[{ m: 'mon.bandit' }, 4], [{ hire: 'hire.guard' }, 3], [{ m: 'mon.summon.thornwight', side: 1 }, 4]] as [Who, number][]) {
      const t = duel({}, b).dice([10, 2]).act('attack:0', 'B');
      expect([b, t.left, hurt(t, 'B')]).toEqual([b, 0, n]);
    }
  });
  it('rule.5-4-3 (1626): a rule that ignores part of AV takes it from the total', () => {
    // AD 1 + 3 AV = 4, ignore 2: 8 - 2 = 6.
    const t = duel({ rules: [M('ignore-2', { q: 'ignoreAv', v: 2 })] }, { plain: [3, 0, 0, 0], ...gear(CHEST), av: 3 }).dice([10, 5], [6, 1]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(6);
  });
  it('rule.5-4-3 (1628): the example: 9 slashing, AD 3: 6 damage, or 4 with a Block worth +2 AV, or 9 if AV is ignored', () => {
    // 6 + STR 3 = 9.
    const t = duel({}, KNIGHT).dice([10, 6], [6, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 6, 3]);
    const u = duel({}, KNIGHT).say('react.block').dice([10, 6], [6, 3], [4, 2]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), u.u('B').ap]).toEqual([0, 4, 2]);
    const v = duel({ rules: [M('ignore-all', { q: 'ignoreAv' })] }, KNIGHT).say('react.block').dice([10, 6], [6, 3], [4, 2]).act('attack:0', 'B');
    expect([hurt(v, 'B'), v.u('B').ap]).toEqual([9, 2]);
  });
});

describe('rule.5-4-4: Immune, Resistant, and Vulnerable', () => {
  /** 5 + 3 = 8 slashing against B with these rules. */
  const take = (rules: string[], a: string[] = [], die = 5): number => hurt(duel({ rules: a }, { hp: 60, rules }).dice([10, die]).act('attack:0', 'B'), 'B');
  it('rule.5-4-4 (1632): Immune takes 0 damage', () => { expect(take([immune('slashing')])).toBe(0); });
  it('rule.5-4-4 (1633): Resistant takes half, rounded down, which can be 0', () => {
    // 6 + 3 = 9: 4. A Club with STR -1 that rolls 2 deals 1: 0.
    expect(take([resist('slashing')], [], 6)).toBe(4);
    expect(hurt(duel({ plain: [-1, 0, 0, 0], ...gear(CLUB) }, { rules: [resist('blunt')] }).dice([4, 2]).act('attack:0', 'B'), 'B')).toBe(0);
  });
  it('rule.5-4-4 (1634): a rule that ignores Resistance ignores Resistant, and not Immune', () => {
    const through = M('ignore-resist', { q: 'ignoreResist' });
    expect([take([resist('slashing')], [through]), take([immune('slashing')], [through])]).toEqual([8, 0]);
  });
  it('rule.5-4-4 (1635): Vulnerable takes double', () => { expect(take([vulnerable('slashing')])).toBe(16); });
  it('rule.5-4-4 (1636): Resistant and Vulnerable to the same damage cancel, however many there are of each', () => {
    expect(take([resist('slashing'), vulnerable('slashing')], [], 6)).toBe(9);
    expect(take([resist('slashing'), resist('all'), vulnerable('slashing')], [], 6)).toBe(9);
  });
  it('rule.5-4-4 (1637): several instances do not stack', () => {
    expect(take([resist('slashing'), resist('all')])).toBe(4);
    expect(take([vulnerable('slashing'), vulnerable('all')])).toBe(16);
  });
});

/* -------------------------------------------------------- 5.5, 5.5.1, 5.5.2 */

describe('rule.5-5: Reactions in Combat', () => {
  /** Stops at the first Reaction question and picks one. */
  const declare = (t: Table, what: string): Table => { const o = t.ask!.options.find((x) => x.id.includes(what))!; return t.answer(o.id); };
  it('rule.5-5 (1641): the cost is paid when the Reaction is declared, before the dice', () => {
    const t = duel({}, { ...KNIGHT });
    t.stop = true;
    t.dice([10, 5], [6, 1], [4, 1]).act('attack:0', 'B');
    expect([t.ask?.point, t.u('B').ap, t.left]).toEqual(['react', 3, 3]);
    declare(t, 'react.block');
    const paid = t.ev.findIndex((e) => e.t === 'ap' && e.u === t.id('B') && e.now === 2), rolled = t.ev.findIndex((e) => e.t === 'damage.roll');
    expect(paid).toBeGreaterThanOrEqual(0);
    expect(rolled).toBeGreaterThan(paid);
  });
  /** An ability that harms two enemies, B and then C. */
  const both = (id: string, roll: string): string => R(id, { acts: [{ id: 'go', name: 'Both', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8, n: 2 }], do: [{ op: 'damage', to: 't0', roll, type: 'fire', sep: false }] }] });
  it('rule.5-5 (1641): a Dodge against a source without damage dice resolves when declared', () => {
    // B Dodges first: the d20 falls before C is asked. 12 + 0 passes.
    const t = table({ rows: ['A.B.C'], who: { A: { ...SWORDSMAN, rules: [both('both-flat', '3')] }, B: foe({}), C: foe({}) } }).start('A');
    t.stop = true;
    t.dice([20, 12]).act(press('both-flat'), ['B', 'C']);
    expect([t.ask?.point, t.left]).toEqual(['react', 1]);
    t.answer(t.ask!.options.find((x) => x.u === t.id('B') && x.id.includes('react.dodge'))!.id);
    expect([t.ask?.point, t.left]).toEqual(['react', 0]);
    t.decide(legal.fallback(t.s, t.ask!));
    expect([hurt(t, 'B'), hurt(t, 'C')]).toEqual([0, 3]);
  });
  it('rule.5-5 (1641): with damage dice, the Dodge waits for the defence step', () => {
    // C is asked before the d20. Then the damage die (3), and only then B's Check.
    const t = table({ rows: ['A.B.C'], who: { A: { ...SWORDSMAN, rules: [both('both-dice', '1d6')] }, B: foe({}), C: foe({}) } }).start('A');
    t.stop = true;
    t.dice([6, 3], [20, 12]).act(press('both-dice'), ['B', 'C']);
    t.answer(t.ask!.options.find((x) => x.u === t.id('B') && x.id.includes('react.dodge'))!.id);
    expect([t.ask?.point, t.left]).toEqual(['react', 2]);
    t.decide(legal.fallback(t.s, t.ask!));
    expect([t.left, hurt(t, 'B'), hurt(t, 'C')]).toEqual([0, 0, 3]);
  });
  it('rule.5-5 (1641): the example: Block with Adamantine Wall prevents the bonus damage and the effects of a Critical Hit', () => {
    // Adamantine Wall: STR 8, +6 AV (4819). With Block the 10 does not explode: 10 + 3 = 13, less 6 = 7, and no Bleeding.
    // Without Block it does: 10 + 4 + 3 = 17, and the shield gives nothing.
    const b: Who = { plain: [8, 0, 0, 0], ...gear(it1('itm.adamantine-wall')) };
    const rule = C.rules.has('itm.adamantine-wall') ? [] : [M('wall', { q: 'defNoCrit', if: 'atk.blocked' })];
    const t = duel({}, { ...b, rules: rule }).say('react.block').dice([10, 10]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 7, false]);
    const u = duel({}, { ...b, rules: rule }).dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), has(u, 'B', 'bleeding')]).toEqual([0, 17, true]);
  });
});

describe('react.block: Block', () => {
  const SHIELDED: Who = gear(SHIELD);
  it('react.block (1645): needs physical damage, an equipped shield, and AP', () => {
    const may = (a: Partial<Who>, b: Who): boolean => offered(duel(a, b).dice([10, 5]).act('attack:0', 'B'), 'B', 'react.block');
    expect(may({}, SHIELDED)).toBe(true);
    expect(may({ rules: [typed('fire')] }, SHIELDED)).toBe(false);
    expect(may({ rules: [typed('fire'), plus(1, 'blunt')] }, SHIELDED)).toBe(true);
    expect(may({}, {})).toBe(false);
    expect(may({}, { ...SHIELDED, ap: 0 })).toBe(false);
  });
  it('react.block (1645): answers a physical effect that is no attack, and a ranged attack', () => {
    const id = zap('shards-8', [{ op: 'damage', to: 't0', roll: '8', type: 'slashing' }]);
    // 8 less AD 3 = 5.
    const t = duel({ rules: [id] }, SHIELDED).say('react.block').dice([4, 3]).act(press('shards-8'), 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 5, 2]);
    // Shortbow 4 + 2 = 6, less 3 = 3.
    const u = table({ rows: ['A...B'], who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe(SHIELDED) } }).start('A').say('react.block').dice([6, 4], [4, 3]).act('attack:0', 'B');
    expect(hurt(u, 'B')).toBe(3);
  });
  it('react.block (1645): not while Reactions are impossible, nor while Prone (5.9)', () => {
    for (const cond of ['stunned', 'prone'] as const) {
      const t = duel({}, { ...SHIELDED, cond: { [cond]: true } }).dice([10, 5], ...(cond === 'prone' ? [[10, 5] as [number, number]] : [])).act('attack:0', 'B');
      expect([cond, offered(t, 'B', 'react.block')]).toEqual([cond, false]);
    }
  });
  it('react.block (1647): works against one source only, and the next needs another AP', () => {
    // First 8 less 3 = 5. The second attack has Disadvantage (5.7): 5 and 5, 8 damage without a second Block.
    const t = duel({}, SHIELDED).say('react.block').dice([10, 5], [4, 3]).act('attack:0', 'B');
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([13, 2]);
    const u = duel({}, SHIELDED).say('react.block', 'react.block').dice([10, 5], [4, 3]).act('attack:0', 'B').dice([10, 5], [10, 5], [4, 2]).act('attack:0', 'B');
    expect([hurt(u, 'B'), u.u('B').ap]).toEqual([5 + 6, 1]);
  });
  it('react.block (1649): shield AD and flat AV join the AV that already applies', () => {
    // 7 + 3 = 10. Chest AD 2, 1 AV, The Aegis d4 3 and +1 (4725): 7 AV, so 3 damage.
    const t = duel({}, { plain: [3, 0, 0, 0], ...gear(CHEST, it1('itm.the-aegis')), av: 1 }).say('react.block').dice([10, 7], [6, 2], [4, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 3]);
  });
  it('react.block (1651): a rule that ignores part of AV applies to the combined total', () => {
    // AD 1 + shield AD 3 = 4, ignore 2: 8 - 2 = 6.
    const t = duel({ rules: [M('ignore-2', { q: 'ignoreAv', v: 2 })] }, KNIGHT).say('react.block').dice([10, 5], [6, 1], [4, 3]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(6);
  });
  it('react.block (1645): a combatant declares one Reaction to one attack', () => {
    // 1449: after Block, no Dodge.
    const t = duel({}, KNIGHT).say('react.block', 'react.dodge').dice([10, 5], [6, 1], [4, 1]).act('attack:0', 'B');
    expect([t.left, t.u('B').ap, hurt(t, 'B')]).toEqual([0, 2, 6]);
  });
});

describe('react.dodge: Dodge', () => {
  /** A Dodge with this DEX against 8 slashing. */
  const dodge = (dex: number, face: number, b: Who = {}, a: Partial<Who> = {}): Table => duel(a, { plain: [0, dex, 0, 0], ...b }).say('react.dodge').dice([10, 5], [20, face]).act('attack:0', 'B');
  it('react.dodge (1657): a DEX Check of 12 or more avoids all of it', () => {
    const t = dodge(3, 9);
    expect([t.left, hurt(t, 'B'), t.u('B').ap, has(t, 'B', 'prone')]).toEqual([0, 0, 2, false]);
  });
  it('react.dodge (1660): on a failure the source resolves normally, and the Hero stays on their feet', () => {
    const t = dodge(3, 8);
    expect([hurt(t, 'B'), t.u('B').ap, has(t, 'B', 'prone')]).toEqual([8, 2, false]);
  });
  it('react.dodge (1661): a natural 1 resolves the source normally, and then the Hero is Prone', () => {
    const t = dodge(5, 1);
    expect([hurt(t, 'B'), has(t, 'B', 'prone')]).toEqual([8, true]);
    const order = t.ev.filter((e) => (e.t === 'damage' && e.u === t.id('B')) || (e.t === 'cond' && e.c === 'prone')).map((e) => e.t);
    expect(order).toEqual(['damage', 'cond']);
  });
  it("react.dodge (1657): at most +5 of the Hero's own DEX counts", () => {
    // DEX 8: 6 + 5 = 11 fails, and 7 + 5 = 12 passes.
    expect([hurt(dodge(8, 6), 'B'), hurt(dodge(8, 7), 'B')]).toEqual([8, 0]);
  });
  it('react.dodge (1657): other modifiers count in full, on top of the +5', () => {
    // +1 from a rule: 6 + 5 + 1 = 12.
    expect(hurt(dodge(8, 6, { rules: [M('check-1', { q: 'check', v: 1 })] }), 'B')).toBe(0);
    // DEX Pen of armour applies to the result of the Check (3713), after the maximum: Hide Cuirass -2, so 8 + 5 - 2 = 11 fails, and 9 passes.
    const hide: Who = { plain: [1, 8, 0, 0], ...gear(it1('arm.hide-cuirass')) };
    const fail = duel({}, hide).say('react.dodge').dice([10, 5], [20, 8], [4, 1]).act('attack:0', 'B');
    expect([fail.left, hurt(fail, 'B')]).toEqual([0, 7]);
    expect(hurt(duel({}, hide).say('react.dodge').dice([10, 5], [20, 9]).act('attack:0', 'B'), 'B')).toBe(0);
  });
  it('react.dodge (1657): Advantage and Disadvantage apply normally', () => {
    const go = (q: 'checkAdv' | 'checkDis'): number => hurt(duel({}, { plain: [0, 3, 0, 0], rules: [M(q, { q })] }).say('react.dodge').dice([10, 5], [20, 9], [20, 2]).act('attack:0', 'B'), 'B');
    expect([go('checkAdv'), go('checkDis')]).toEqual([0, 8]);
  });
  it('react.dodge (1659): a success also avoids conditions, HP loss, forced movement, and Critical Hit effects', () => {
    // A Club's Critical Hit would take 1 AP (1559). B has spent 1 on the Dodge and keeps the other two.
    const t = duel({ plain: [0, 0, 0, 0], ...gear(CLUB) }).say('react.dodge').dice([4, 4], [4, 2], [20, 12]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap, has(t, 'B', 'prone')]).toEqual([0, 2, false]);
    const id = zap('batter', [{ op: 'damage', to: 't0', roll: '1d6', type: 'blunt' }, { op: 'cond', to: 't0', c: 'slowed' }, { op: 'lose', to: 't0', roll: '2' }, { op: 'push', to: 't0', d: 2 }]);
    const u = duel({ rules: [id] }).say('react.dodge').dice([6, 3], [20, 12]).act(press('batter'), 'B');
    expect([hurt(u, 'B'), has(u, 'B', 'slowed'), u.u('B').sq]).toEqual([0, false, u.sq(1, 0)]);
    // The same ability without a Dodge: 3 damage, Slowed, 2 HP lost, and Pushed 2".
    const v = duel({ rules: [id] }).dice([6, 3]).act(press('batter'), 'B');
    expect([hurt(v, 'B'), has(v, 'B', 'slowed'), v.u('B').sq]).toEqual([5, true, v.sq(3, 0)]);
  });
  const CASTER = (trad: 'arcane' | 'sorcery'): Who => ({ plain: [0, 0, 3, 3], nrg: 5, rec: { powers: trad === 'arcane' ? ['pow.arcane.arcane-dart'] : ['pow.sorcery.ember-pulse'] } });
  const cast = (trad: 'arcane' | 'sorcery'): Table => table({ rows: ['A...B'], who: { A: CASTER(trad), B: foe({}) } }).start('A');
  it('react.dodge (1655): against a Power it is declared after the Casting Check succeeds and before the damage dice', () => {
    // 9 + INT 3 = 12 passes.
    const t = cast('arcane');
    t.stop = true;
    t.dice([20, 9], [4, 3], [20, 12]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.ask?.point, t.left]).toEqual(['react', 2]);
    t.answer(t.ask!.options.find((x) => x.id.includes('react.dodge'))!.id);
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('react.dodge (1655): a Power that fails leaves nothing to Dodge, but a Sorcery resolves and can be Dodged', () => {
    // 8 + 3 = 11 fails.
    const t = cast('arcane').dice([20, 8]).act('power:pow.arcane.arcane-dart', 'B');
    expect([offered(t, 'B', 'react.dodge'), hurt(t, 'B')]).toEqual([false, 0]);
    const u = cast('sorcery').dice([20, 8], [4, 3]).act('power:pow.sorcery.ember-pulse', 'B');
    expect([offered(u, 'B', 'react.dodge'), hurt(u, 'B')]).toEqual([true, 3]);
  });
  it('react.dodge (1655): against a scroll it is declared after the Casting Check succeeds, too', () => {
    // Scroll of Arcane Bolt (4490): 1d8 lightning. 9 + INT 3 = 12 succeeds, and 8 + 3 = 11 fails.
    const read = (): Table => table({ rows: ['A...B'], who: { A: { plain: [0, 0, 3, 0], rec: { items: [it1(BOLT)], cls: 'cls.wizard' } }, B: foe({}) } }).start('A');
    const t = read();
    t.stop = true;
    t.dice([20, 9], [8, 3], [20, 12]).act('item:0', 'B');
    expect([t.ask?.point, t.left]).toEqual(['react', 2]);
    t.answer(t.ask!.options.find((x) => x.id.includes('react.dodge'))!.id);
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
    const u = read().dice([20, 8]).act('item:0', 'B');
    expect([offered(u, 'B', 'react.dodge'), hurt(u, 'B')]).toEqual([false, 0]);
  });
  it('react.dodge (1655): the source must come from another combatant, who may be an ally', () => {
    // An ability that harms everyone within 2": the enemy, the ally, and the user, who cannot Dodge it.
    const burst = R('burst', { acts: [{ id: 'go', name: 'Burst', cost: { ap: 1 }, harmful: true, target: [{ t: 'area', shape: { aura: 2 }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] }] });
    const t = table({ rows: ['BAC'], who: { A: { ...SWORDSMAN, rules: [burst] }, B: foe({}), C: { plain: [0, 0, 0, 0] } } }).start('A').dice([6, 3]).act(press('burst'));
    expect(['A', 'B', 'C'].map((k) => offered(t, k, 'react.dodge'))).toEqual([false, true, true]);
    expect(['A', 'B', 'C'].map((k) => hurt(t, k))).toEqual([3, 3, 3]);
  });
  it('react.dodge (1663): a delayed part of the source still resolves after a successful Dodge', () => {
    // As Alchemist's Fire (4188): 1d4 fire now and 1d4 at the end of the round. The Dodge covers only the first part.
    const id = zap('sticky', [{ op: 'damage', to: 't0', roll: '1d4', type: 'fire' }, { op: 'grant', to: 't0', until: 'roundEnd', rule: { name: 'Sticky fire', on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'fire', noDodge: true }] }] } }]);
    // Without a Dodge both parts count: 3 + 2 = 5.
    const all = duel({ rules: [id] }).dice([4, 3]).act(press('sticky'), 'B').end().dice([4, 2]).round();
    expect(hurt(all, 'B')).toBe(5);
    const t = duel({ rules: [id] }).say('react.dodge').dice([4, 3], [20, 12]).act(press('sticky'), 'B');
    expect(hurt(t, 'B')).toBe(0);
    t.end().dice([4, 2]).round();
    expect(hurt(t, 'B')).toBe(2);
  });
  it('react.dodge (1667): not against a source whose Check covers every part of its effect, but against one whose Check covers a part', () => {
    const all = zap('hex-all', [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }]);
    const t = duel({ rules: [all] }).dice([20, 5]).act(press('hex-all'), 'B');
    expect([offered(t, 'B', 'react.dodge'), has(t, 'B', 'slowed')]).toEqual([false, true]);
    const part = zap('hex-part', [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }, { op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }]);
    const u = duel({ rules: [part] }).dice([6, 2], [20, 5]).act(press('hex-part'), 'B');
    expect([offered(u, 'B', 'react.dodge'), hurt(u, 'B')]).toEqual([true, 2]);
  });
  it('react.dodge (1668): not against the recurring effect of an Aura or a condition', () => {
    const aura = R('heat', { aura: [{ r: 2, who: 'enemy', area: true, on: [{ at: 'actStart', do: [{ op: 'damage', to: 'it', roll: '1d4', type: 'fire' }] }] }] });
    // B begins an activation in A's Aura: 1d4 fire, with no Dodge.
    const t = table({ rows: ['AB'], who: { A: { ...SWORDSMAN, rules: [aura] }, B: foe({}) } }).dice([4, 3]).start('B');
    expect([hurt(t, 'B'), offers(t, 'B')]).toEqual([3, []]);
    // Burning, put on B by A: 1 fire at the end of the round.
    const u = table({ rows: ['A.B'], who: { A: SWORDSMAN, B: foe({}) } });
    u.run((g) => { addCond(g, g.s.units[u.id('B')], 'burning', { by: u.id('A') }); }).round();
    expect([hurt(u, 'B'), offers(u, 'B')]).toEqual([1, []]);
  });
  it('react.dodge (1669): not against Dangerous Terrain or Falling', () => {
    const t = table({ rows: ['A.x'], who: { A: { plain: [0, 0, 0, 0] } }, feature: { x: { name: 'Coals', hazard: { roll: '1d4', type: 'fire', name: 'Coals' } } } }).start('A').dice([4, 4]).move(2, 0);
    expect([hurt(t, 'A'), offers(t, 'A')]).toEqual([4, []]);
    // Pushed by A over the edge of a pit 4" deep: 3 HP (4.4.10), and nothing to Dodge.
    const u = duel({ rules: [zap('shove', [{ op: 'push', to: 't0', d: 2 }])] }, {}, { rows: ['AB.oo'] });
    u.dice().act(press('shove'), 'B');
    expect([hurt(u, 'B'), offers(u, 'B').length]).toEqual([3, 1]);
  });
  it('react.dodge (1670): not against HP loss that you inflict on yourself', () => {
    const t = duel({ rules: [R('bleed-self', { acts: [{ id: 'go', name: 'Cut', cost: { ap: 1 }, do: [{ op: 'lose', to: 'self', roll: '2' }] }] })] }).act(press('bleed-self'));
    expect([hurt(t, 'A'), offers(t, 'A')]).toEqual([2, []]);
  });
  it('react.dodge (1671): not against a source that says it cannot be Dodged', () => {
    const t = duel({ rules: [zap('sure', [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire', noDodge: true }])] }).dice([6, 3]).act(press('sure'), 'B');
    expect([hurt(t, 'B'), offered(t, 'B', 'react.dodge')]).toEqual([3, false]);
  });
  it('react.dodge (1655): not without AP or while Stunned, but Prone does not prevent it', () => {
    const may = (b: Who, n = 1): boolean => offered(duel({}, b).dice(...Array.from({ length: n }, (): [number, number] => [10, 5])).act('attack:0', 'B'), 'B', 'react.dodge');
    expect([may({ ap: 0 }), may({ cond: { stunned: true } }), may({ cond: { prone: true } }, 2)]).toEqual([false, false, true]);
  });
  it('react.dodge (1673): the example: 7 fire damage from a Power, a failed Dodge, and no help from armour', () => {
    // Inferno Flicker, 1d4 + SPI 4: 3 + 4 = 7. Casting Check 10 + 4. The Rogue pays 1 AP and rolls 5 + DEX 3 = 8.
    const t = table({ rows: ['A...B'], who: { A: { plain: [0, 0, 0, 4], nrg: 5, rec: { powers: ['pow.sorcery.inferno-flicker'] } }, B: foe({ plain: [3, 3, 0, 0], ...gear(CHEST), av: 2 }) } }).start('A');
    t.say('react.dodge').dice([20, 10], [4, 3], [20, 5]).act('power:pow.sorcery.inferno-flicker', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 7, 2]);
  });
});

/* ------------------------------------------------------------------- 5.5.3 */

describe('react.parry: Parry', () => {
  /** STR 1 and a Mace: 1d6 + 1 blunt, Parrying. */
  const MACER: Who = { plain: [1, 0, 0, 0], ...gear(MACE) };
  const parry = (die: number, own: [number, number][], a: Partial<Who> = {}, b: Who = MACER): Table => duel(a, b).say('react.parry').dice([10, die], ...own).act('attack:0', 'B');
  it('react.parry (1677): needs a melee attack with physical damage and a Parrying weapon', () => {
    const may = (a: Partial<Who>, b: Who): boolean => offered(duel(a, b).dice([10, 5]).act('attack:0', 'B'), 'B', 'react.parry');
    expect(may({}, MACER)).toBe(true);
    expect(may({}, gear(CLUB))).toBe(false);
    expect(may({ rules: [typed('fire')] }, MACER)).toBe(false);
    expect(may({ rules: [typed('fire'), plus(1, 'blunt')] }, MACER)).toBe(true);
    expect(may({}, { ...MACER, ap: 0 })).toBe(false);
  });
  it('react.parry (1677): a rule may allow another weapon to Parry', () => {
    const t = duel({}, { ...gear(CLUB), rules: [M('can-parry', { q: 'canParry' })] }).dice([10, 5]).act('attack:0', 'B');
    expect(offered(t, 'B', 'react.parry')).toBe(true);
  });
  it('react.parry (1677): not against a ranged attack or an effect that is no attack', () => {
    const t = duel({ plain: [0, 2, 0, 0], ...gear(BOW) }, MACER).dice([6, 4]).act('attack:0', 'B');
    expect([offered(t, 'B', 'react.dodge'), offered(t, 'B', 'react.parry')]).toEqual([true, false]);
    const u = duel({ rules: [zap('shards-8', [{ op: 'damage', to: 't0', roll: '8', type: 'slashing' }])] }, MACER).act(press('shards-8'), 'B');
    expect([offered(u, 'B', 'react.dodge'), offered(u, 'B', 'react.parry')]).toEqual([true, false]);
  });
  it('react.parry (1677): not while Reactions are impossible, nor while Prone (5.9)', () => {
    for (const cond of ['stunned', 'prone'] as const) {
      const t = duel({}, { ...MACER, cond: { [cond]: true } }).dice([10, 5], ...(cond === 'prone' ? [[10, 5] as [number, number]] : [])).act('attack:0', 'B');
      expect([cond, offered(t, 'B', 'react.parry')]).toEqual([cond, false]);
    }
  });
  it("react.parry (1681): the total is the weapon's dice with STR or DEX, and listed damage, and no temporary bonus", () => {
    // Incoming 3 + 3 = 6.
    const at6 = (own: [number, number][], b: Who): number => hurt(parry(3, own, {}, b), 'B');
    // Mace 5 + STR 1 = 6 meets it. 4 + 1 = 5 does not, and a temporary +3 to damage does not help.
    expect([at6([[6, 5]], MACER), at6([[6, 4]], { ...MACER, rules: [M('dmg-3', { q: 'dmg', v: 3 })] })]).toEqual([0, 6]);
    // Rapier (Finesse): 3 + DEX 3 = 6, with STR 0. 2 + 3 = 5 fails.
    const rapier: Who = { plain: [0, 3, 0, 0], ...gear(it1('wpn.rapier')) };
    expect([at6([[8, 3]], rapier), at6([[8, 2]], rapier)]).toEqual([0, 6]);
    // Flamberge, 1d12 + 1 with STR 5 (listed flat damage): incoming 7 + 3 = 10. 4 + 1 + 5 = 10 meets it.
    expect(hurt(parry(7, [[12, 4]], {}, { plain: [5, 0, 0, 0], ...gear(it1('wpn.flamberge')) }), 'B')).toBe(0);
  });
  it('react.parry (1681): Enchanted +X counts toward the parry total', () => {
    // Incoming 3 + 3 = 6. An Enchanted +1 Mace: 4 + STR 1 + 1 = 6 meets it. Without the enchantment, 5 does not.
    const swing = (x: Partial<ItemInst>): number => hurt(parry(3, [[6, 4]], {}, { plain: [1, 0, 0, 0], ...gear(it1('wpn.mace', x)) }), 'B');
    expect([swing({ qual: ['qual.w.enchanted-1'] }), swing({})]).toEqual([0, 6]);
  });
  it('react.parry (1683): additional base dice count only from Martial Supremacy', () => {
    // A general rule for one more base die gives the Parry nothing: one d6 is rolled. 5 + 1 = 6 against 6.
    const t = parry(3, [[6, 5]], {}, { ...MACER, rules: [M('base-1', { q: 'baseDice', v: 1 })] });
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('react.parry (1683): Martial Supremacy adds a base die to the Parry', () => {
    // A Fighter of Level 4 (2726, 2732): 3 + 2 + STR 1 = 6 against 6.
    const t = duel({}, { plain: [1, 0, 0, 0], rec: { items: [MACE], cls: 'cls.fighter', lvl: 4 }, rules: ['cls.martial.martial-supremacy'] }).say('react.parry').dice([10, 3], [6, 3], [6, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('react.parry (1685): incoming damage is the total of every type before any mitigation', () => {
    // 5 + 3 = 8 slashing and 2 fire: 10. The Parry of 5 + 1 = 6 fails, although 5 AV would have left 3 + 2 = 5 damage.
    const t = parry(5, [[6, 5]], { rules: [plus(2, 'fire')] }, { ...MACER, av: 5 });
    expect(hurt(t, 'B')).toBe(5);
    // Resistant does not lower it either: 8 against 6 fails, and 4 damage gets through.
    expect(hurt(parry(5, [[6, 5]], {}, { ...MACER, rules: [resist('slashing')] }), 'B')).toBe(4);
  });
  it('react.parry (1689): all retained dice at 1 are a Critical Failure, and the attack ignores all of your AV', () => {
    // 2 + 3 = 5 against 3 AV. A Parry of 1 fails, and all 5 get through. It does not knock the Hero Prone.
    const t = parry(2, [[6, 1]], {}, { ...MACER, av: 3 });
    expect([hurt(t, 'B'), has(t, 'B', 'prone')]).toEqual([5, false]);
  });
  it('react.parry (1690): a maximum base die explodes', () => {
    // Incoming 9 + 3 = 12. 6 + 6 + 2 + 1 = 15 succeeds.
    const t = parry(9, [[6, 6], [6, 6], [6, 2]]);
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('react.parry (1691): a lower total fails and the attack resolves normally, and an equal total succeeds', () => {
    // Incoming 2 + 3 = 5. 3 + 1 = 4 fails: 5 less 2 AV = 3. 4 + 1 = 5 succeeds.
    expect(hurt(parry(2, [[6, 3]], {}, { ...MACER, av: 2 }), 'B')).toBe(3);
    const t = parry(2, [[6, 4]], {}, { ...MACER, av: 2 });
    expect([hurt(t, 'B'), hurt(t, 'A'), t.u('B').ap]).toEqual([0, 0, 2]);
  });
  it('react.parry (1691): after a success, effects that need no damage still resolve', () => {
    // A's Club scores a Critical Hit: 4 + 1 = 5 blunt. B parries with 5 + 1 = 6, and still loses 1 AP to the blunt rider (1559): 3 - 1 - 1 = 1.
    const t = duel({ plain: [0, 0, 0, 0], ...gear(CLUB) }, MACER).say('react.parry').dice([4, 4], [4, 1], [6, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([0, 1]);
    // Bleeding needs 1 damage (1560): 10 + 1 + 3 = 14, parried with 6 + 6 + 2 + 1 = 15.
    expect(has(parry(10, [[10, 1], [6, 6], [6, 6], [6, 2]]), 'B', 'bleeding')).toBe(false);
  });
  it('react.parry (1692): a success with a maximum die is a Riposte equal to the parry total', () => {
    // Incoming 5 + 3 = 8. 6 + 2 + 1 = 9 succeeds, and A suffers 9 blunt, less 2 AV = 7 (1694).
    const t = parry(5, [[6, 6], [6, 2]], { av: 2 });
    expect([t.left, hurt(t, 'B'), hurt(t, 'A')]).toEqual([0, 0, 7]);
  });
  it('react.parry (1692): no Riposte after a Parry that fails, even with a maximum die', () => {
    // Incoming 9 + 3 = 12. 6 + 1 + 1 = 8 fails.
    const t = parry(9, [[6, 6], [6, 1]]);
    expect([hurt(t, 'B'), hurt(t, 'A')]).toEqual([12, 0]);
  });
  it("react.parry (1694): a Riposte has the weapon's damage type, no Critical Hit rider, and allows no Reaction", () => {
    // A is Resistant to blunt: 9 halved = 4. The Mace's rider would take 1 AP: A has spent 1 on the attack and keeps 2. A is asked nothing.
    const t = parry(5, [[6, 6], [6, 2]], { rules: [resist('blunt')] });
    expect([hurt(t, 'A'), t.u('A').ap, has(t, 'A', 'prone'), offers(t, 'A')]).toEqual([4, 2, false, []]);
  });
  it('react.parry (1694): a Riposte is not an attack', () => {
    // B's rule for attacks that damage does not run.
    const t = parry(5, [[6, 6], [6, 2]], {}, { ...MACER, rules: [mark('mark-tgt', 'attackDamaged', 'tgt')] });
    expect([hurt(t, 'A'), has(t, 'A', 'slowed')]).toEqual([9, false]);
  });
  it('react.parry (1703): the example: 5 slashing and 2 fire, parried with a Shortsword for 10, and a Riposte of 10', () => {
    // 2 + 3 = 5 slashing and 2 fire. The Fighter rolls 6, exploding for 2, + STR 2 = 10. A has 1 AV: 9 damage.
    const t = parry(2, [[6, 6], [6, 2]], { av: 1, rules: [plus(2, 'fire')] }, { plain: [2, 0, 0, 0], ...gear(it1('wpn.shortsword')) });
    expect([t.left, hurt(t, 'B'), t.u('B').ap, hurt(t, 'A')]).toEqual([0, 0, 2, 9]);
  });
});

/* ------------------------------------------------------------------- 5.5.4 */

describe('react.reflex-attack: Reflex Attack', () => {
  it('react.reflex-attack (1709): a Move out of melee distance is answered before the enemy leaves, with Disadvantage', () => {
    // B's Longsword: 5 and 2 keep 2, + 3 = 5. The damage comes before A's first step.
    const t = duel({}, SWORDSMAN).say('react.reflex').dice([10, 5], [10, 2]).move(0, 3);
    expect([t.left, hurt(t, 'A'), t.u('B').ap, t.u('A').sq]).toEqual([0, 5, 2, t.sq(0, 3)]);
    const hit = t.ev.findIndex((e) => e.t === 'damage' && e.u === t.id('A')), gone = t.ev.findIndex((e) => e.t === 'step' && e.u === t.id('A') && (e.to === t.sq(0, 2) || e.sq === t.sq(0, 2)));
    expect(hit).toBeGreaterThanOrEqual(0);
    if (gone >= 0) expect(gone).toBeGreaterThan(hit);
  });
  it('react.reflex-attack (1707): movement that stays within melee distance does not trigger it', () => {
    const t = duel({}, SWORDSMAN).move(0, 1);
    expect(offers(t, 'B')).toEqual([]);
  });
  it('react.reflex-attack (1707): with Reach the distance is 2", so leaving means a third square', () => {
    const near = table({ rows: ['BA'], who: { A: SWORDSMAN, B: foe({ plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }) } }).start('A').move(2, 0);
    expect(offers(near, 'B')).toEqual([]);
    const far = table({ rows: ['B.A'], who: { A: SWORDSMAN, B: foe({ plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }) } }).start('A').say('react.reflex').dice([8, 5], [8, 4]).move(4, 0);
    // 4 + 3 = 7.
    expect([hurt(far, 'A'), far.u('A').sq]).toEqual([7, far.sq(4, 0)]);
    // A rule that gives the attack 3": two squares away may still move to three, and leaves at the fourth.
    const long = M('reach-3', { q: 'reach', v: 3 }), out = (x: number): boolean => offered(table({ rows: ['B.A'], who: { A: SWORDSMAN, B: foe({ ...SWORDSMAN, rules: [long] }) } }).start('A').move(x, 0), 'B', 'react.reflex');
    expect([out(3), out(4)]).toEqual([false, true]);
  });
  it('react.reflex-attack (1707): Shift, forced movement, and movement that says so do not trigger it', () => {
    expect(offers(duel({}, SWORDSMAN).shift(0, 1).shift(0, 2), 'B')).toEqual([]);
    expect(offers(duel({ rules: [M('no-provoke', { q: 'noProvoke' })] }, SWORDSMAN).move(0, 3), 'B')).toEqual([]);
    // C pushes A, C's own ally, away from B.
    const t = table({ rows: ['CA', '.B'], who: { A: SWORDSMAN, B: foe(SWORDSMAN), C: { plain: [3, 0, 0, 0] } } }).start('C').dice([20, 15], [20, 15]).act('push', 'A');
    expect([t.u('A').sq, offers(t, 'B')]).toEqual([t.sq(3, 0), []]);
  });
  it('react.reflex-attack (1709): a ranged attack within melee distance is answered after it resolves and before anything else', () => {
    // A shoots C: 4 + 2 = 6. Then B: 5 and 3 keep 3, + 3 = 6. B declared before the d6.
    const t = table({ rows: ['BA...C'], who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe(SWORDSMAN), C: foe({}) } }).start('A').say('react.reflex');
    t.dice([6, 4], [10, 5], [10, 3]).act('attack:0', 'C');
    expect([t.left, hurt(t, 'C'), hurt(t, 'A'), t.u('B').ap, t.ask?.point]).toEqual([0, 6, 6, 2, 'act']);
    expect(t.evs('damage').map((e) => e.u)).toEqual([t.id('C'), t.id('A')]);
    const paid = t.ev.findIndex((e) => e.t === 'ap' && e.u === t.id('B')), shot = t.ev.findIndex((e) => e.t === 'damage.roll');
    expect(paid).toBeGreaterThanOrEqual(0);
    expect(shot).toBeGreaterThan(paid);
  });
  it('react.reflex-attack (1707): a ranged attack made two squares from a Reach weapon triggers it, and three squares away it does not', () => {
    const may = (rows: string[]): boolean => offered(table({ rows, who: { A: { plain: [0, 2, 0, 0], ...gear(BOW) }, B: foe({ plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }) } }).start('A').dice([6, 2]).act('attack:0', 'B'), 'B', 'react.reflex');
    expect([may(['B.A']), may(['B..A'])]).toEqual([true, false]);
  });
  it('react.reflex-attack (1707): at different elevations melee distance follows 2.9.9', () => {
    // B stands 2" higher beside A. A Longsword cannot target A, so A may leave.
    const t = table({ rows: ['.2'], who: { A: SWORDSMAN, B: foe(SWORDSMAN) } });
    place(place(t, 'A', 0, 0), 'B', 1, 0).start('A').move(0, 3);
    expect(offers(t, 'B')).toEqual([]);
  });
  it('react.reflex-attack (1707): a ranged attack made as a Reaction does not trigger it', () => {
    // B's Snap Shot answers A's Reflex Attack during B's own activation. C stands beside B with a Club: B's first shot lets C react, the Snap Shot does not.
    const snap = R('snap', { reacts: [{ id: 'snap', name: 'Snap Shot', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && atk.melee && enemy(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'by', how: 'ranged' }] }] });
    const t = table({ rows: ['CBA'], who: { B: { plain: [0, 2, 0, 0], ...gear(BOW), rules: [snap] }, A: foe({ ...gear(CLUB), hp: 40 }), C: foe({ ...gear(CLUB), ap: 1 }) } }).start('B');
    // First shot: 4 + 2 = 6. Snap Shot, a separate attack outside the chain (1758) with one die: 3 + 2 = 5. A's Reflex Attack: 3 of 3 and 3.
    t.say(`${t.id('A')}|react.reflex`, 'snap').dice([6, 4], [6, 3], [4, 3], [4, 3]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), t.u('B').ap]).toEqual([0, 11, 3, 1]);
    // Everyone who was offered a Reflex Attack was offered it against the first shot. A still had 2 AP when the Snap Shot was declared, and C had 1.
    const first = t.evs('attack')[0].src, about = t.asked.filter((q) => q.options.some((o) => o.id.includes('react.reflex'))).map((q) => q.ctx?.sid);
    expect(t.evs('attack')).toHaveLength(3);
    expect([...new Set(about)]).toEqual([first]);
  });
  it('react.reflex-attack (1713): needs 1 AP, and Reactions must be possible', () => {
    expect(offers(duel({}, { ...SWORDSMAN, ap: 0 }).move(0, 3), 'B')).toEqual([]);
    expect(offers(duel({}, { ...SWORDSMAN, cond: { stunned: true } }).move(0, 3), 'B')).toEqual([]);
  });
  it("react.reflex-attack (1707): a Move outside the enemy's own activation does not trigger it", () => {
    // A leaves B's melee distance by the same path twice: outside any activation of A, and during it.
    const go = (own: boolean): Table => {
      const t = table({ rows: ['BA'], who: { A: SWORDSMAN, B: foe(SWORDSMAN) } });
      if (own) t.set((s) => { s.active = t.id('A'); s.units[t.id('A')].acting = true; });
      return t.free().run((g) => { g.push('move', { u: t.id('A'), mode: 'walk', path: [2, 3].map((x) => [t.sq(x, 0), 'w']), max: 8, move: 1 }); });
    };
    expect([offered(go(false), 'B', 'react.reflex'), offered(go(true), 'B', 'react.reflex')]).toEqual([false, true]);
  });
  it('react.reflex-attack (1707): the Move of a Monster triggers it, and a Monster makes none', () => {
    // Ruling R-01: voluntary movement up to Speed is a Move (1301).
    const t = table({ rows: ['BW'], who: { W: { m: 'mon.bandit' }, B: SWORDSMAN } });
    t.set((s) => { s.active = t.id('W'); s.units[t.id('W')].acting = true; }).say('react.reflex').dice([10, 5], [10, 2]);
    t.run((g) => { g.push('move', { u: t.id('W'), mode: 'walk', path: [2, 3, 4].map((x) => [t.sq(x, 0), 'w']), max: 12, move: 1 }); });
    // 2 + 3 = 5, less 1 AV = 4.
    expect([hurt(t, 'W'), t.u('B').ap, t.u('W').sq]).toEqual([4, 2, t.sq(4, 0)]);
    const u = table({ rows: ['AW'], who: { A: SWORDSMAN, W: { m: 'mon.dire-wolf' } } }).start('A').dice().move(0, 3);
    expect([hurt(u, 'A'), u.u('A').sq]).toEqual([0, u.sq(0, 3)]);
  });
  it('react.reflex-attack (1709): Advantage cancels its Disadvantage', () => {
    // A is Prone and may still Move (4.4.2). Melee attacks against a Prone target have Advantage, so one die: 5 + 3 = 8.
    const t = duel({ cond: { prone: true } }, SWORDSMAN).say('react.reflex').dice([10, 5]).move(0, 2);
    expect([t.left, hurt(t, 'A')]).toEqual([0, 8]);
  });
  it('react.reflex-attack (1709): it is a separate attack that the mover may answer, and it can stop the mover on the spot', () => {
    const t = duel({}, SWORDSMAN).say('react.reflex', 'react.dodge').dice([10, 5], [10, 2], [20, 12]).move(0, 3);
    expect([t.left, hurt(t, 'A'), t.u('A').ap, t.u('A').sq]).toEqual([0, 0, 1, t.sq(0, 3)]);
    // 2.6.1: Knocked Out at the trigger point. The first step, to 0, 1, is still diagonally beside B, and A never takes the second. Injuries Roll 4: still Knocked Out.
    const u = duel({ hp: 5 }, SWORDSMAN).say('react.reflex').dice([10, 5], [10, 2], [20, 4]).move(0, 3);
    expect([u.u('A').hp, u.u('A').sq]).toEqual([0, u.sq(0, 1)]);
  });
  it('react.reflex-attack (1709): a reactor that the ranged attack removes makes no attack', () => {
    // A Sellsword with 3 HP and 1 AV: 4 + 2 - 1 = 5, and a Hireling at 0 HP leaves play (5.8). An attack from nobody is not made (4.6).
    const t = duel({ plain: [0, 2, 0, 0], ...gear(BOW) }, { hire: 'hire.sellsword', hp: 3 }).say('react.reflex').dice([6, 4]).act('attack:0', 'B');
    expect([t.left, t.u('B').at === 'in', hurt(t, 'A')]).toEqual([0, false, 0]);
  });
  it('react.reflex-attack (1711): a combatant may make several in one round, for 1 AP each', () => {
    // A shoots twice; the second shot has Disadvantage (5.7). B answers both: 3 + 3 = 6 each.
    const t = duel({ plain: [0, 2, 0, 0], ...gear(BOW), hp: 40 }, SWORDSMAN).say('react.reflex', 'react.reflex');
    t.dice([6, 2], [10, 3], [10, 3]).act('attack:0', 'B');
    t.dice([6, 2], [6, 2], [10, 3], [10, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'A'), t.u('B').ap]).toEqual([0, 12, 1]);
  });
  it('react.reflex-attack (1713): it is a Reaction: whoever answers a ranged attack with it cannot also Dodge that attack', () => {
    const t = duel({ plain: [0, 2, 0, 0], ...gear(BOW) }, SWORDSMAN);
    // The Dodge that A could make against the Reflex Attack is not meant, so the answer names B.
    t.say('react.reflex', `${t.id('B')}|react.dodge`).dice([6, 4], [10, 5], [10, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), hurt(t, 'A'), t.u('B').ap]).toEqual([0, 6, 5, 2]);
  });
  it('react.reflex-attack (1715): the example: a Ranger shoots beside a Fighter, who pays 1 AP first and strikes back afterward with Disadvantage', () => {
    // Arrow 3 + 2 = 5. Fighter: 9 and 4 keep 4, + 3 = 7, before the Ranger acts again with 2 AP left.
    const t = duel({ plain: [0, 2, 0, 0], ...gear(BOW) }, SWORDSMAN).say('react.reflex').dice([6, 3], [10, 9], [10, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), hurt(t, 'A'), t.u('A').ap, t.u('B').ap, t.ask?.point]).toEqual([0, 5, 7, 2, 2, 'act']);
    expect(t.evs('damage').map((e) => e.u)).toEqual([t.id('B'), t.id('A')]);
  });
});

/* --------------------------------------------------------------------- 5.6 */

const PIT: string[] = ['AB.oo'];
describe('rule.5-6: Push and Trip', () => {
  const ids = (t: Table, who = 'A'): string[] => legal.actions(t.s, t.id(who)).filter((b) => !b.no).map((b) => b.id);
  it('rule.5-6 (1719): Push needs no weapon, and Trip needs a weapon with the Trip trait', () => {
    expect(ids(duel()).includes('push')).toBe(true);
    expect(ids(duel()).some((x) => x.startsWith('trip'))).toBe(false);
    expect(ids(duel(gear(STAFF))).some((x) => x.startsWith('trip'))).toBe(true);
  });
  it('rule.5-6 (1719): Unarmed Combat has the Trip trait, so bare hands can Trip', () => {
    // 3638: Unarmed Combat, 1 (B), Trip.
    const t = duel({ rec: {} }), id = ids(t).find((x) => x.startsWith('trip'));
    expect(id).toBeDefined();
    t.dice([20, 9], [20, 9]).act(id!, 'B');
    expect(has(t, 'B', 'prone')).toBe(true);
  });
  it('rule.5-6 (1719): neither rolls damage nor counts toward the Disadvantage of Multiple Attacks', () => {
    // After a Push and a Trip, the first attack rolls one d6: 4 + STR 3 = 7. B stands two squares off after the Push, so A follows with a Pike's Reach.
    const t = duel({ plain: [4, 0, 0, 0], ...gear(it1('wpn.pike')), ap: 4 });
    t.dice([20, 15], [20, 15]).act('push', 'B');
    expect([t.u('B').sq, hurt(t, 'B')]).toEqual([t.sq(3, 0), 0]);
    t.dice().move(1, 0);
    // The Trip fails, so B is not Prone: 7 + 4 = 11.
    t.dice([20, 7], [20, 7]).act('trip:0', 'B');
    t.dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 9]);
  });
  it('rule.5-6 (1719): they do not reset the chain either', () => {
    // Attack, Push, attack: the second attack still has Disadvantage. 9 and 2 keep 2: 2 + 3 = 5.
    const t = duel({ ...gear(it1('wpn.partisan')) }).dice([8, 4]).act('attack:0', 'B').dice([20, 1], [20, 9]).act('push', 'B');
    t.dice([8, 7], [8, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7 + 5]);
  });
  it('rule.5-6 (1721): a Monster has no Push or Trip of its own', () => {
    const t = table({ rows: ['WB'], who: { W: { m: 'mon.bandit' }, B: { plain: [0, 0, 0, 0] } } });
    expect(ids(t, 'W').filter((x) => x === 'push' || x.startsWith('trip'))).toEqual([]);
  });
  it('rule.5-6 (1723): they do not trigger Block, Dodge, Parry, or rules about being attacked', () => {
    const wary = R('wary', { on: [{ at: 'attackDeclared', who: 'enemy', do: [{ op: 'cond', to: 'self', c: 'slowed' }] }] });
    const t = duel({ plain: [3, 0, 0, 0], ...gear(STAFF) }, { plain: [3, 3, 0, 0], ...gear(it1('wpn.shortsword'), SHIELD), rules: [wary] });
    t.dice([20, 1], [20, 1]).act('push', 'B').dice([20, 15], [20, 15]).act('trip:0', 'B');
    expect([offers(t, 'B'), t.u('B').ap, has(t, 'B', 'slowed'), has(t, 'B', 'prone')]).toEqual([[], 3, false, true]);
  });
  it("rule.5-6 (1723): each costs 1 AP during the combatant's own activation", () => {
    const t = duel(gear(STAFF)).dice([20, 1], [20, 1]).act('push', 'B');
    expect(t.u('A').ap).toBe(2);
    expect(t.dice([20, 1], [20, 1]).act('trip:0', 'B').u('A').ap).toBe(1);
  });
  it('rule.5-6 (1725): a Hidden combatant loses Hidden after the action, even when it fails', () => {
    // A stands in Cover Terrain 5" from B with a Lasso (Trip, 6", STR 1, DEX 4). Waiting there keeps Hidden.
    const set = (): Table => { const t = table({ rows: ['c'], who: { A: { plain: [1, 4, 0, 0], ...gear(it1('wpn.lasso')) }, B: foe({}) } }); place(place(t, 'A', 0, 0), 'B', 5, 0); t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden'); }); return t.start('A'); };
    expect(has(set().act('wait'), 'A', 'hidden')).toBe(true);
    const t = set().dice([20, 2], [20, 2]).act('trip:0', 'B');
    expect([has(t, 'B', 'prone'), has(t, 'A', 'hidden')]).toEqual([false, false]);
  });
  it('rule.5-6 (1727): a Push target is adjacent, and a Trip target is within the Range or melee distance of the weapon', () => {
    const at = (w: string, ab: [number, number, number, number], d: number, act: string): boolean => table({ rows: around(d, 0), who: { A: { plain: ab, ...gear(it1(w)) }, B: foe({}) } }).start('A').no(act, 'B') === null;
    // Halberd: Reach and Trip. Push stays at 1 square even with it.
    expect([at('wpn.halberd', [4, 1, 0, 0], 1, 'push'), at('wpn.halberd', [4, 1, 0, 0], 2, 'push')]).toEqual([true, false]);
    expect([at('wpn.halberd', [4, 1, 0, 0], 2, 'trip:0'), at('wpn.halberd', [4, 1, 0, 0], 3, 'trip:0')]).toEqual([true, false]);
    expect([at('wpn.quarterstaff', [0, 0, 0, 0], 1, 'trip:0'), at('wpn.quarterstaff', [0, 0, 0, 0], 2, 'trip:0')]).toEqual([true, false]);
    // Lasso: Range 6" (3691).
    expect([at('wpn.lasso', [1, 4, 0, 0], 6, 'trip:0'), at('wpn.lasso', [1, 4, 0, 0], 7, 'trip:0')]).toEqual([true, false]);
  });
});

describe('act.push: Push', () => {
  it('act.push (1731): a STR Check with Disadvantage moves the target 2" directly away', () => {
    // 15 and 9 keep 9: 9 + 3 = 12 passes.
    const t = duel().dice([20, 15], [20, 9]).act('push', 'B');
    expect([t.left, t.u('B').sq, hurt(t, 'B'), t.u('A').ap]).toEqual([0, t.sq(3, 0), 0, 2]);
  });
  it('act.push (1731): on a failure nothing happens', () => {
    // 20 and 8 keep 8: 8 + 3 = 11.
    const t = duel().dice([20, 20], [20, 8]).act('push', 'B');
    expect([t.u('B').sq, has(t, 'B', 'prone'), t.u('A').ap]).toEqual([t.sq(1, 0), false, 2]);
  });
  it('act.push (1731): the target may be any legal combatant, an ally or a Monster too', () => {
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: { plain: [0, 0, 0, 0] } } }).start('A');
    expect(t.no('push', 'B')).toBe(null);
    const u = duel({}, { m: 'mon.bandit' }).dice([20, 9], [20, 9]).act('push', 'B');
    expect(u.u('B').sq).toBe(u.sq(3, 0));
  });
  it('act.push (1733): over an edge, Falling resolves after the forced movement', () => {
    // One square to the edge, then into a pit 4" deep: 3 HP for the inches beyond the first (4.4.10), and Prone.
    const t = duel({}, {}, { rows: PIT }).dice([20, 9], [20, 9]).act('push', 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'prone'), t.u('B').z]).toEqual([3, true, -4]);
  });
  it('act.push (1733): hazardous terrain resolves after the forced movement', () => {
    const t = duel({}, {}, { rows: ['AB.x'], feature: { x: { name: 'Coals', hazard: { roll: '1d4', type: 'fire', name: 'Coals' } } } }).dice([20, 9], [20, 9], [4, 3]).act('push', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').sq]).toEqual([0, 3, t.sq(3, 0)]);
  });
  it('act.push (1735): never triggers Reflex Attack', () => {
    // B leaves the melee distance of C, an ally of A.
    const t = table({ rows: ['AB', '.C'], who: { A: SWORDSMAN, B: foe({}), C: SWORDSMAN } }).start('A').dice([20, 9], [20, 9]).act('push', 'B');
    expect([t.u('B').sq, offers(t, 'C')]).toEqual([t.sq(3, 0), []]);
  });
});

describe('act.trip: Trip', () => {
  const TRIPPER: Partial<Who> = { plain: [3, 0, 0, 0], ...gear(STAFF) };
  it('act.trip (1739): the target is of your Size or smaller', () => {
    // A Hero is Medium. Bandit: Medium. Goblin: Small. Dire Bear: Large.
    const may = (m: string): boolean => duel(TRIPPER, { m }).no('trip:0', 'B') === null;
    expect([may('mon.bandit'), may('mon.goblin'), may('mon.dire-bear')]).toEqual([true, true, false]);
  });
  it('act.trip (1741): a STR or DEX Check with Disadvantage makes the target Prone', () => {
    const t = duel(TRIPPER).dice([20, 15], [20, 9]).act('trip:0', 'B');
    expect([t.left, has(t, 'B', 'prone'), hurt(t, 'B'), t.u('A').ap]).toEqual([0, true, 0, 2]);
    // DEX 4 with STR 0: 8 + 4 = 12.
    expect(has(duel({ plain: [0, 4, 0, 0], ...gear(STAFF) }).dice([20, 8], [20, 8]).act('trip:0', 'B'), 'B', 'prone')).toBe(true);
    // The player may still choose STR: 8 + 0 = 8 fails.
    const s = duel({ plain: [0, 4, 0, 0], ...gear(STAFF) }).dice([20, 8], [20, 8]);
    s.decide({ n: s.ask!.n, act: { k: 'trip', w: 0, t: s.id('B'), ab: 'STR' } });
    expect(has(s, 'B', 'prone')).toBe(false);
  });
  it('act.trip (1741): on a failure nothing happens, and a Monster rolls nothing', () => {
    expect(has(duel(TRIPPER).dice([20, 20], [20, 8]).act('trip:0', 'B'), 'B', 'prone')).toBe(false);
    const t = duel(TRIPPER, { m: 'mon.bandit' }).dice([20, 9], [20, 9]).act('trip:0', 'B');
    expect([t.left, has(t, 'B', 'prone')]).toEqual([0, true]);
  });
  it('act.trip (1743): no additional effect on a target that is already Prone', () => {
    const t = duel(TRIPPER, { cond: { prone: true } }).dice([20, 9], [20, 9]).act('trip:0', 'B');
    expect([hurt(t, 'B'), t.u('B').cond.map((x) => x.c), t.u('B').ap]).toEqual([0, ['prone'], 3]);
  });
  it('act.trip (1745): a rule may make a target immune', () => {
    // The text does not say whether the action may still be declared. Either way the target stays on its feet.
    const t = duel(TRIPPER, { rules: [M('fixed', { q: 'noProne' })] });
    if (t.no('trip:0', 'B') === null) t.dice([20, 15], [20, 15]).act('trip:0', 'B');
    expect(has(t, 'B', 'prone')).toBe(false);
  });
});

/* --------------------------------------------------------------------- 5.7 */

describe('rule.5-7: Multiple Attacks', () => {
  const TOUGH: Who = { hp: 90 };
  /** The die that a single attack roll of A keeps, seen through B's HP: attacks with one die, or two when it has Disadvantage. */
  it('rule.5-7 (1751): the second and each later weapon attack of a Hero has Disadvantage, and each costs 1 AP', () => {
    // 5 + 3 = 8. 9 and 4 keep 4: 7. 8 and 2 keep 2: 5.
    const t = duel({}, TOUGH).dice([10, 5]).act('attack:0', 'B').dice([10, 9], [10, 4]).act('attack:0', 'B').dice([10, 8], [10, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('A').ap]).toEqual([0, 20, 0]);
  });
  it('rule.5-7 (1751): the rule applies to Hirelings', () => {
    // Sellsword, Shortsword 1d6: 3, then 5 and 2 keep 2.
    const t = table({ rows: ['HB'], who: { H: { hire: 'hire.sellsword' }, B: foe(TOUGH) } }).start('H');
    const id = legal.actions(t.s, t.id('H')).find((b) => /^(nat|attack):/.test(b.id))!.id;
    t.dice([6, 3]).act(id, 'B').dice([6, 5], [6, 2]).act(id, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 5]);
  });
  it('rule.5-7 (1753): the chain starts again with each activation', () => {
    const t = duel({}, TOUGH).dice([10, 5]).act('attack:0', 'B').dice([10, 5], [10, 5]).act('attack:0', 'B').end();
    t.start('A').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 24]);
  });
  it('rule.5-7 (1757): Push and Trip do not count', () => {
    // A failed Trip, then the first attack with one die. 1 on both d20 fails.
    const t = duel({ ...gear(STAFF) }, TOUGH).dice([20, 2], [20, 2]).act('trip:0', 'B').dice([20, 2], [20, 2]).act('push', 'B').dice([6, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7]);
  });
  it("rule.5-7 (1758): an attack granted by a Reaction does not count, even in the middle of one's own activation", () => {
    // A Moves away from B, who makes a Reflex Attack. A answers with Counter, an attack by a Reaction. A's own first attack still rolls one die.
    const counter = R('counter', { reacts: [{ id: 'counter', name: 'Counter', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && atk.melee && enemy(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] }] });
    const t = table({ rows: ['BA.C'], who: { A: { ...SWORDSMAN, hp: 60, rules: [counter] }, B: foe({ ...SWORDSMAN, hp: 60 }), C: foe({ hp: 60 }) } }).start('A').say('react.reflex', 'counter');
    // Counter: 5 + 3 = 8 to B. Reflex Attack: 4 and 4: 7 to A.
    t.dice([10, 5], [10, 4], [10, 4]).move(2, 0);
    expect([t.left, hurt(t, 'B'), hurt(t, 'A'), t.u('A').ap]).toEqual([0, 8, 7, 1]);
    t.dice([10, 5]).act('attack:0', 'C');
    expect([t.left, hurt(t, 'C')]).toEqual([0, 8]);
  });
  it('rule.5-7 (1759): a Riposte does not count', () => {
    // A Moves away from B, who makes a Reflex Attack: 2 and 2, + 3 = 5. A parries with a Mace: 6, exploding for 2, + 1 = 9, and B suffers the Riposte. A's first attack then rolls one die: 4 + 1 = 5.
    const t = table({ rows: ['BA.C'], who: { A: { plain: [1, 0, 0, 0], ...gear(MACE) }, B: foe(SWORDSMAN), C: foe({}) } }).start('A').say('react.reflex', 'react.parry');
    t.dice([10, 2], [10, 2], [6, 6], [6, 2]).move(2, 0);
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), t.u('A').ap]).toEqual([0, 0, 9, 1]);
    t.dice([6, 4]).act('attack:0', 'C');
    expect([t.left, hurt(t, 'C')]).toEqual([0, 5]);
  });
  it('rule.5-7 (1760): an attack whose own rule keeps it out of the chain does not count', () => {
    const free = R('outside', { acts: [{ id: 'go', name: 'Aside', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', chain: false }] }] });
    const t = duel({ rules: [free] }, TOUGH).dice([10, 5]).act(press('outside'), 'B').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 16]);
  });
  it('rule.5-7 (1755): any other granted attack counts', () => {
    const more = R('inside', { acts: [{ id: 'go', name: 'Again', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee' }] }] });
    const t = duel({ rules: [more] }, TOUGH).dice([10, 5]).act(press('inside'), 'B').dice([10, 9], [10, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 13]);
  });
  it('rule.5-7 (1762): two Light weapons make one attack', () => {
    // Two Baselards (Agile, Light): 5 or 2, + STR 2. A keeps 7. The next attack is the second of the chain, which Agile exempts. If the pair counted as two, it would be the third.
    const t = duel({ plain: [2, 2, 0, 0], ...gear(it1('wpn.baselard'), it1('wpn.baselard')), ap: 4 }, TOUGH);
    t.dice([6, 5], [6, 2]).say('5', '7').act('attack:0+1', 'B');
    expect([t.left, t.u('A').ap, t.u('A').chain]).toEqual([0, 3, 1]);
    const was = hurt(t, 'B');
    t.dice([6, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B') - was]).toEqual([0, 5]);
    // The next one is the third, with Disadvantage.
    t.dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B') - was]).toEqual([0, 10]);
  });
  it('rule.5-7 (1762): two Light weapons make one attack, also when a rule grants "one melee weapon attack"', () => {
    // 3590: "To attack with two Light weapons, declare both weapons, their damage types, and one target ... This is one attack". Two Baselards: 5 or 2, + STR 2. A keeps 7.
    const more = R('inside', { acts: [{ id: 'go', name: 'Again', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee' }] }] });
    const t = duel({ plain: [2, 2, 0, 0], ...gear(it1('wpn.baselard'), it1('wpn.baselard')), rules: [more] }, TOUGH);
    t.dice([6, 5], [6, 2]).say('0+1|', '7').act(press('inside'), 'B');
    expect([t.left, hurt(t, 'B'), t.u('A').ap, t.u('A').chain]).toEqual([0, 7, 2, 1]);
    // One of them alone could make it as well.
    const q = t.asked.find((x) => x.options.some((o) => o.id.startsWith('0+1|')))!;
    expect(q.options.map((o) => o.id.split('|')[0])).toEqual(['0', '1', '0+1']);
    // A club is not Light, so that there is no pair.
    const u = duel({ plain: [2, 2, 0, 0], ...gear(it1('wpn.baselard'), CLUB), rules: [more] }, TOUGH).say('0|').dice([6, 5]).act(press('inside'), 'B');
    expect([u.left, hurt(u, 'B'), u.asked.some((x) => x.options.some((o) => o.id.startsWith('0+1|')))]).toEqual([0, 7, false]);
  });
  it("rule.5-7 (1762): and in a Reaction's attack, where each roll has what the rule gives it", () => {
    // No Escape (2765): one attack before the enemy moves, with Disadvantage: 5 and 3 keep 3, and 6 and 4 keep 4, each + STR 2.
    const stay = R('stay', { reacts: [{ id: 'stay', name: 'Stay', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && enemy(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', dis: true, chain: false }] }] });
    const t = table({ rows: ['AB..'], who: { A: { plain: [2, 2, 0, 0], ...gear(it1('wpn.baselard'), it1('wpn.baselard')), rules: [stay] }, B: foe({ ...SWORDSMAN, hp: 60 }) } }).say('stay', '0+1|', '6').start('B').dice([6, 5], [6, 3], [6, 6], [6, 4], [10, 1]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'B'), t.u('A').ap]).toEqual([0, 6, 2]);
  });
  it('rule.5-7 (1762): a Sweep is one attack, however many it targets', () => {
    // Scourge (Agile, Finesse, Sweep; STR 2, DEX 3). Sweep: one die with Disadvantage, 6 and 4 keep 4: 4 + 3 = 7 to each. Then an Agile second attack with one die.
    const t = table({ rows: ['BAC'], who: { A: { plain: [2, 3, 0, 0], ...gear(it1('wpn.scourge')) }, B: foe(TOUGH), C: foe(TOUGH) } }).start('A');
    t.dice([8, 6], [8, 4]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, hurt(t, 'B'), hurt(t, 'C'), t.u('A').ap]).toEqual([0, 7, 7, 2]);
    t.dice([8, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 15]);
    t.dice([8, 5], [8, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 20]);
  });
  it('rule.5-7 (1764): a rule may exempt an attack from the Disadvantage without taking it out of the chain', () => {
    // As Combat Mastery (2763): the second weapon attack is exempt, and the third is not. 5 + 3, 5 + 3, and 4 of 9 and 4, + 3 = 23.
    const t = duel({ rules: [M('second', { q: 'noChain', if: 'atk.nth == 2' })] }, TOUGH).dice([10, 5]).act('attack:0', 'B').dice([10, 5]).act('attack:0', 'B').dice([10, 9], [10, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 23]);
  });
  it('rule.5-7 (1764): Agile exempts the second attack from Disadvantage, but leaves it in the chain', () => {
    // Dagger, DEX 0: 3, then 3 with one die, then 4... the third with two dice: 3 and 2 keep 2.
    const t = duel(gear(DAGGER), TOUGH).dice([4, 3]).act('attack:0', 'B').dice([4, 3]).act('attack:0', 'B').dice([4, 3], [4, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8]);
  });
  it('rule.5-7 (1751): Advantage cancels the Disadvantage of the chain', () => {
    // B is Prone. First attack: 5 and 2 keep 5: 8. Second: one die, 5 + 3 = 8.
    const t = duel({}, { ...TOUGH, cond: { prone: true } }).dice([10, 5], [10, 2]).act('attack:0', 'B').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 16]);
  });
  it('rule.5-7 (1766): a Summon makes each attack that its AP allows, without Disadvantage', () => {
    // Summoned Dire Wolf, Bite 1d8 piercing, 2 AP (2.5).
    const t = table({ rows: ['SB'], who: { S: { m: 'mon.summon.dire-wolf', side: 0 }, B: foe(TOUGH) } }).start('S');
    const id = legal.actions(t.s, t.id('S')).find((b) => /^nat:/.test(b.id))!.id;
    t.dice([8, 5]).act(id, 'B').dice([8, 4]).act(id, 'B');
    expect([t.left, hurt(t, 'B'), t.u('S').ap]).toEqual([0, 9, 0]);
  });
  it('rule.5-7 (1766): a Monster that makes several attacks has no Disadvantage', () => {
    // Bandit, Shortsword 1d6 + 3: 4 + 3 = 7, twice.
    const t = table({ rows: ['WB'], who: { W: { m: 'mon.bandit' }, B: { plain: [0, 0, 0, 0] } } }).set((s) => { s.active = 0; s.units[0].acting = true; });
    const n = t.u('W').nat[0];
    strike(strike(t.dice([6, 4], [6, 4]), 'W', n, 'B'), 'W', n, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 14]);
  });
});
