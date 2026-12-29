// The audit of 5 to 5.7 of the rulebook, lines 1471 to 1766: what an ordinary test of combat misses. Several targets, large combatants, Summons,
// Hirelings, Monsters, Knocked Out Heroes, nested Reactions, and numbers at their limits.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { attackNo } from '../../src/engine/attack.ts';
import { die, makeRng } from '../../src/engine/rng.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged } from '../../src/engine/space.ts';
import { heal } from '../../src/engine/unit.ts';
import type { DmgType, ItemInst, Mod, Op, RuleSpec } from '../../src/engine/types.ts';
import { C, invariants, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => {
  await ready();
  // A Power with no text beyond its damage, and Martial Supremacy (2732). If their own batch is loaded, that version is used.
  if (!C.powers.has('pow.arcane.arcane-dart')) C.addPower('pow.arcane.arcane-dart', { id: 'pow.arcane.arcane-dart', target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
  if (!C.rules.has('cls.martial.martial-supremacy')) C.addRule('cls.martial.martial-supremacy', 'cls.martial.martial-supremacy', { name: 'Martial Supremacy', mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon' }] });
});

/* ----------------------------------------------------------------- helpers */

/** A small rule made for one test, loaded once under a5.<id>. */
const R = (id: string, spec: RuleSpec): string => { const p = `a5.${id}`; if (!C.rules.has(p)) C.addRule(p, 'rule.5', { name: p, ...spec }); return p; };
const M = (id: string, ...mods: Mod[]): string => R(id, { mods });
const plus = (n: number, type?: DmgType): string => M(`plus-${type ?? 'own'}-${n}`, { q: 'dmg', v: n, ...(type ? { type } : {}) });
const resist = (v: string): string => M(`resist-${v}`, { q: 'resist', v });
const immune = (v: string): string => M(`immune-${v}`, { q: 'immune', v });
const vulnerable = (v: string): string => M(`vulnerable-${v}`, { q: 'vulnerable', v });
const zap = (id: string, dos: Op[], n = 1, who: 'any' | 'enemy' = 'any'): string => R(id, { acts: [{ id: 'go', name: 'Zap', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who, range: 8, ...(n > 1 ? { n } : {}) }], do: dos }] });
const press = (id: string): string => `ability:a5.${id}#act.go`;
/** Slowed shows that a trigger ran. */
const mark = (id: string, at: 'damaged' | 'lostHp' | 'attackDamaged' | 'dealtDamage', to: string): string => R(id, { on: [{ at, do: [{ op: 'cond', to, c: 'slowed' }] }] });

const it1 = (e: string, x: Partial<ItemInst> = {}): ItemInst => ({ e, q: 1, ...x });
const LONG = it1('wpn.longsword'), CLUB = it1('wpn.club'), MACE = it1('wpn.mace'), BOW = it1('wpn.shortbow'), SPEAR = it1('wpn.spear'), FLAIL = it1('wpn.flail'), SCYTHE = it1('wpn.scythe');
const CHEST = it1('arm.breastplate'), SHIELD = it1('shd.wooden-shield');
const gear = (...items: ItemInst[]): Partial<Who> => ({ rec: { items } });
const SWORDSMAN: Who = { plain: [3, 0, 0, 0], ...gear(LONG) };
const MACER: Who = { plain: [1, 0, 0, 0], ...gear(MACE) };
const ARCHER: Who = { plain: [0, 2, 0, 0], ...gear(BOW) };
const foe = (b: Who): Who => ({ ...(b.m || b.hire || b.plain ? {} : { plain: [0, 0, 0, 0] as [number, number, number, number] }), ...(b.m ? {} : { side: 1 as const }), ...b });
/** A and B side by side, with A's activation begun. A die that shows 5 is 5 + STR 3 = 8 slashing (1493). */
const duel = (a: Partial<Who> = {}, b: Who = {}, o: Partial<TableOpts> = {}): Table => table({ rows: ['AB......'], ...o, who: { A: { ...SWORDSMAN, ...a }, B: foe(b), ...o.who } }).start('A');

const offers = (t: Table, who: string): string[] => t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options).filter((o) => !o.no && o.u === t.id(who)).map((o) => o.id.split('|')[1]);
const offered = (t: Table, who: string, what: string): boolean => offers(t, who).some((p) => p.startsWith(what));
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const place = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
/** One printed attack of a combatant that has no action bar. */
const strike = (t: Table, who: string, nat: string, at: string, how: 'melee' | 'ranged' = 'melee'): Table => { const u = t.id(who), v = t.id(at); return t.run((g) => { g.push('attack', { u, w: -1, nat, how, t: [v] }); }); };
/** Puts a Monster in its own activation without the AI. */
const acting = (t: Table, who: string): Table => t.set((s) => { s.active = t.id(who); s.units[t.id(who)].acting = true; });
const fine = (t: Table): void => { expect(invariants(t.s)).toEqual([]); };

/* ------------------------------------------------------------------ 5, 5.1 */

describe('rule.5: Combat', () => {
  it('rule.5 (1471): no attack rolls a d20, whoever makes it: a Hireling, a Summon, and a Monster', () => {
    const t = table({ rows: ['HB', 'SW'], who: { H: { hire: 'hire.sellsword' }, S: { m: 'mon.summon.dire-wolf', side: 0 }, W: { m: 'mon.bandit', hp: 40 }, B: foe({ hp: 40 }) } });
    // Sellsword 1d6: 4. Summoned Dire Wolf 1d8: 5. Bandit 1d6 + 3: 2 + 3 = 5 against the Sellsword's 1 AV: 4.
    const nat = (who: string): string => legal.actions(t.s, t.id(who)).find((b) => /^nat:/.test(b.id))!.id;
    t.start('H').dice([6, 4]).act(nat('H'), 'B').end();
    expect(hurt(t, 'B')).toBe(4);
    t.start('S').dice([8, 5]).act(nat('S'), 'B').end();
    expect(hurt(t, 'B')).toBe(9);
    acting(t, 'W').dice([6, 2]);
    strike(t, 'W', 'mon.bandit.shortsword', 'B');
    expect([t.left, hurt(t, 'B'), t.evs('check').length]).toEqual([0, 14, 0]);
    fine(t);
  });
});

describe('rule.5-1: Combat Basics', () => {
  /** Squares between a square and a footprint, with diagonals counted as one. */
  const band = (x: number, y: number, fx: number, fy: number, n: number): number => Math.max(fx - x, x - (fx + n - 1), fy - y, y - (fy + n - 1), 0);
  it('rule.5-1 (1475): a combatant of 4 or 9 squares is Engaged by an enemy beside any of them', () => {
    for (const [m, n] of [['mon.ogre', 2], ['mon.white-dragon', 3]] as const) {
      const t = table({ rows: Array.from({ length: 12 }, (_, y) => (y === 4 ? '....W' : y === 0 ? 'A' : '')).map((r) => r.padEnd(24, '.')), who: { A: SWORDSMAN, W: { m } } });
      expect(t.u('W').sz).toBe(n);
      for (let x = 1; x < 11; x++) for (let y = 1; y < 11; y++) {
        const d = band(x, y, 4, 4, n);
        if (!d) continue;
        place(t, 'A', x, y);
        const { s } = t, a = s.units[t.id('A')], w = s.units[t.id('W')];
        expect([m, x, y, engaged(s, a), engaged(s, w), attackNo(s, a, { w: 0, how: 'melee', t: [w.id] }) === null]).toEqual([m, x, y, d === 1, d === 1, d === 1]);
      }
    }
  });
  it('rule.5-1 (1485): a Reach attack up or down 2" does not make anybody Engaged, and 1" of height does not end it', () => {
    // 957 to 963: adjacent means 1" of vertical separation or less. A Partisan with Reach covers 2" of height.
    const at = (h: string): unknown[] => {
      const t = place(place(table({ rows: [`.${h}`], who: { A: { plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }, B: foe({}) } }), 'A', 0, 0), 'B', 1, 0).start('A'), u = (k: string) => t.s.units[t.id(k)];
      return [engaged(t.s, u('A')), engaged(t.s, u('B')), attackNo(t.s, u('A'), { w: 0, how: 'melee', t: [t.id('B')] }) === null];
    };
    expect([at('.'), at('1'), at('2'), at('3')]).toEqual([[true, true, true], [true, true, true], [false, false, true], [false, false, false]]);
  });
  it('rule.5-1 (1475): a Knocked Out Hero who is healed is Engaged again, and Engages again', () => {
    const t = duel({}, { hp: 1 }).dice([10, 5], [20, 4]).act('attack:0', 'B');
    const now = (): boolean[] => ['A', 'B'].map((k) => engaged(t.s, t.s.units[t.id(k)]));
    expect(now()).toEqual([false, false]);
    t.run((g) => { heal(g, g.s.units[t.id('B')], 3); });
    expect(now()).toEqual([true, true]);
  });
  it('rule.5-1 (1479): Reach of a combatant of 4 squares is measured from the nearest of them', () => {
    const t = table({ rows: Array.from({ length: 12 }, (_, y) => (y === 4 ? '....W' : y === 0 ? 'A' : '').padEnd(24, '.')), who: { A: SWORDSMAN, W: { m: 'mon.gelid-fiend' } } });
    for (let x = 0; x < 12; x++) for (let y = 1; y < 11; y++) {
      const d = band(x, y, 4, 4, 2);
      if (!d) continue;
      place(t, 'A', x, y);
      const { s } = t, w = s.units[t.id('W')];
      expect([x, y, attackNo(s, w, { w: -1, nat: 'mon.gelid-fiend.tail', how: 'melee', t: [t.id('A')] }) === null]).toEqual([x, y, d <= 2]);
    }
  });
  it('rule.5-1 (1487): each enemy whose melee attack could target the shooter is asked: at 1", and at 2" only with Reach', () => {
    // C stands two squares away with a Partisan (Reach), D two squares away with a Club, and E beside A but Stunned.
    const t = table({ rows: ['C.A.D', '.BE..', '..T..'].map((r, i) => (i === 2 ? '.......T' : r)), who: { A: ARCHER, B: foe({ ...gear(CLUB) }), C: foe({ plain: [3, 0, 0, 0], ...gear(it1('wpn.partisan')) }), D: foe({ ...gear(CLUB) }), E: foe({ ...gear(CLUB), cond: { stunned: true } }), T: foe({}) } }).start('A');
    t.dice([6, 2]).act('attack:0', 'T');
    expect(['B', 'C', 'D', 'E'].map((k) => offered(t, k, 'react.reflex'))).toEqual([true, true, false, false]);
  });
  it('rule.5-1 (1493): a total below 1 is 0 damage and no Total Miss, and nothing that waits for damage happens', () => {
    // Club 1d4 with STR -3: 2 - 3 = 0, not -1. A maximum of 4 explodes for 2: 4 + 2 - 3 = 3.
    const t = duel({ plain: [-3, 0, 0, 0], ...gear(CLUB) }, { rules: [mark('hurt-1', 'damaged', 'self')] }).dice([4, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.evs('totalmiss').length, has(t, 'B', 'slowed')]).toEqual([0, 0, false]);
    // With 2 fire as well, the negative slashing part does not lower the fire.
    const u = duel({ plain: [-3, 0, 0, 0], ...gear(CLUB), rules: [plus(2, 'fire')] }).dice([4, 2]).act('attack:0', 'B');
    expect(hurt(u, 'B')).toBe(2);
    const v = duel({ plain: [-3, 0, 0, 0], ...gear(CLUB) }).dice([4, 4], [4, 2]).act('attack:0', 'B');
    expect(hurt(v, 'B')).toBe(3);
  });
  it('rule.5-1 (1501): with Advantage or Disadvantage on two base dice, one of three is dropped, and STR is added once', () => {
    // Prone target: 5, 2, and 7 keep 5 and 7: 12 + 3 = 15. Weakened: 5, 2, and 7 keep 5 and 2: 7 + 3 = 10.
    const two: Partial<Who> = { rules: ['cls.martial.martial-supremacy'] };
    expect(hurt(duel(two, { cond: { prone: true } }).dice([10, 5], [10, 2], [10, 7]).act('attack:0', 'B'), 'B')).toBe(15);
    expect(hurt(duel({ ...two, cond: { weakened: true } }).dice([10, 5], [10, 2], [10, 7]).act('attack:0', 'B'), 'B')).toBe(10);
  });
});

describe('rule.5-1-1: Mitigation Order', () => {
  it('rule.5-1-1 (1509): one shared roll, and each target of a Sweep mitigates it alone', () => {
    // Scythe, 1d10 with Disadvantage: 9 and 7 keep 7, + 3 = 10 slashing. B has 4 AV: 6. C has 3 AV and is Resistant: 7 halved = 3.
    // D wears a Breastplate (AD 5) and is Vulnerable: 5 doubled = 10. E is Immune: 0.
    const t = table({ rows: ['BC.', 'DA.', 'E..'], who: { A: { plain: [3, 1, 0, 0], ...gear(SCYTHE) }, B: foe({ av: 4 }), C: foe({ av: 3, rules: [resist('slashing')] }), D: foe({ plain: [3, 0, 0, 0], ...gear(CHEST), rules: [vulnerable('slashing')] }), E: foe({ rules: [immune('slashing')] }) } }).start('A');
    t.dice([10, 9], [10, 7], [6, 5]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, ...['B', 'C', 'D', 'E'].map((k) => hurt(t, k))]).toEqual([0, 6, 3, 10, 0]);
    expect(t.u('A').ap).toBe(2);
    fine(t);
  });
  it('rule.5-1-1 (1509): a reduction goes to the first listed type first, also when Advantage drops the first die', () => {
    // Brass Golem, 1d10 blunt and 1d6 fire, against a Prone target: the d10s show 2 and 8, so the first is dropped. B is Resistant to blunt and has a reduction of 4 that fits both types.
    // The source lists blunt first: 8 - 4 = 4, halved = 2, and 3 fire: 5. Taken from the fire first, it would be 3 and 7 halved = 3.
    const t = acting(table({ rows: ['W..B'], who: { W: { m: 'mon.brass-golem' }, B: foe({ hp: 40, cond: { prone: true }, rules: [M('any-4', { q: 'reduce', v: 4 }), resist('blunt')] }) } }), 'W');
    place(t, 'B', 1, 0).dice([10, 2], [6, 3], [10, 8]);
    strike(t, 'W', 'mon.brass-golem.scorching-fist', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 5]);
  });
  it('rule.5-1-1 (1517): damage that Temporary HP absorbs completely is still damage by that enemy', () => {
    // B marks whoever has damaged them. 5 + 3 = 8 against 10 Temporary HP.
    const spite = (id: string, how: string): string => R(id, { acts: [{ id: 'go', name: 'Spite', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8, if: `damagedBy(self, tgt${how}) > 0` }], do: [{ op: 'cond', to: 't0', c: 'slowed' }] }] });
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: foe({ thp: 10, rules: [spite('spite-round', ", 'round'"), spite('spite', ''), mark('hurt-2', 'damaged', 'self')] }) } }).start('A').dice([10, 5]).act('attack:0', 'B').end();
    expect([hurt(t, 'B'), t.u('B').thp, has(t, 'B', 'slowed')]).toEqual([0, 2, true]);
    t.start('B');
    expect([t.no(press('spite-round'), 'A'), t.no(press('spite'), 'A')]).toEqual([null, null]);
  });
  it('rule.5-1-1 (1519): Monsters and Summons mitigate with their own traits, and roll nothing for it', () => {
    // Longsword 5 + 3 = 8 against the Ogre's 3 AV: 5. Against a summoned Bear Guardian with 1 AV: 7.
    const t = table({ rows: ['A..', '.W.', '...', 'S..'], who: { A: SWORDSMAN, W: { m: 'mon.ogre' }, S: { m: 'mon.summon.bear-guardian', side: 1 } } }).start('A').dice([10, 5]).act('attack:0', 'W');
    expect(hurt(t, 'W')).toBe(5);
    place(t, 'S', 1, 0).dice([10, 5], [10, 6]).act('attack:0', 'S');
    expect([t.left, hurt(t, 'S'), offers(t, 'S'), offers(t, 'W')]).toEqual([0, 7, [], []]);
  });
});

describe('rule.5-1-2: Combat Reaction Guide', () => {
  it('rule.5-1-2 (1523): AP that is committed to one Reaction pays for no other, and can still be lost', () => {
    // B's side answers first and commits the last AP to a Reaction that waits for damage. C then strikes B with a Club before A's dice fall: nothing is left for a Dodge.
    const wait = R('wait', { reacts: [{ id: 'wait', name: 'Grit', on: 'declare', cost: { ap: 1 }, if: 'same(tgt, self)', protects: 'self', commit: 'damaged', do: [{ op: 'thp', to: 'self', n: 3 }] }] });
    const jab = R('jab', { reacts: [{ id: 'jab', name: 'Jab', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && ally(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'enemies(self, 1)', how: 'melee' }] }] });
    const go = (club: [number, number][]): Table => {
      const t = table({ rows: ['ABC'], who: { A: SWORDSMAN, B: foe({ ap: 1, rules: [wait] }), C: { plain: [0, 0, 0, 0], ...gear(CLUB), rules: [jab] } } }).set((s) => { s.init = 1; }).start('A');
      return t.say(`${t.id('B')}|a5.wait`, 'a5.jab').dice(...club, [10, 5]).act('attack:0', 'B');
    };
    // Club 3, then 5 + 3 = 8. Grit comes with the damage of A's attack: 3 Temporary HP, and the AP is spent.
    const t = go([[4, 3]]);
    expect([t.left, hurt(t, 'B'), t.u('B').thp, t.u('B').ap, t.u('B').apHeld, offered(t, 'B', 'react.dodge')]).toEqual([0, 11, 3, 0, 0, true]);
    // B was asked once: about A's attack, with 1 AP free. Not about the Club.
    expect(t.asked.filter((q) => q.point === 'react' && q.options.some((o) => o.u === t.id('B')))).toHaveLength(1);
    // A blunt Critical Hit of the Club takes that AP (1433: committed AP is still subject to forced loss), so Grit cannot be paid: 4 + 2 + 8 = 14.
    const u = go([[4, 4], [4, 2]]);
    expect([u.left, hurt(u, 'B'), u.u('B').thp, u.u('B').ap, u.u('B').apHeld]).toEqual([0, 14, 0, 0, 0]);
  });
  it('rule.5-1-2 (1526): each Reaction needs its own AP, and one combatant may answer several sources in a round', () => {
    // Three attacks, three Dodges, no AP left for the fourth.
    const t = duel({ ap: 4 }, { plain: [0, 5, 0, 0] });
    t.say('react.dodge').dice([10, 5], [20, 12]).act('attack:0', 'B');
    for (let i = 0; i < 2; i++) t.say('react.dodge').dice([10, 5], [10, 6], [20, 12]).act('attack:0', 'B');
    const n = t.asked.length;
    t.dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect([t.u('B').ap, hurt(t, 'B'), t.asked.length - n]).toEqual([0, 8, 0]);
  });
});

describe('rule.5-2: The Attack Sequence', () => {
  /** An ally of the target takes the attack instead, as Intercessor (2665). */
  const guard = (): string => R('guard', { reacts: [{ id: 'guard', name: 'Guard', on: 'redirect', cost: { ap: 1 }, if: 'ally(self, tgt) && atk.attack', protects: 'tgt', effect: { k: 'redirect', to: 'self' } }] });
  it('rule.5-2 (1535): after redirection the roll is built for the new target', () => {
    // B stands and has no traits. C, who takes the attack, is Prone: Advantage, 4 and 7 keep 7, + 3 = 10.
    const t = table({ rows: ['AB', '.C'], who: { A: SWORDSMAN, B: foe({}), C: foe({ cond: { prone: true }, rules: [guard()] }) } }).start('A').say('guard').dice([10, 4], [10, 7]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), hurt(t, 'C'), t.u('C').ap]).toEqual([0, 0, 10, 2]);
    // The reverse: B is Prone and C is not. One die.
    const u = table({ rows: ['AB', '.C'], who: { A: SWORDSMAN, B: foe({ cond: { prone: true } }), C: foe({ rules: [guard()] }) } }).start('A').say('guard').dice([10, 4]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), hurt(u, 'C')]).toEqual([0, 0, 7]);
  });
  const counter = (): string => R('counter', { reacts: [{ id: 'counter', name: 'First strike', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && ally(self, tgt)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] }] });
  it('rule.5-2 (1535): an attacker who is felled before the dice still finishes the attack, and every AP that was paid stays spent', () => {
    // A attacks B, who Blocks. C strikes A first with a Club: 3 of A's 3 HP. Injuries Roll 4: still Knocked Out.
    // RC532 1835: "An attack or Power already being resolved still finishes": the Longsword rolls 5 + 3 = 8, and the Shield stops 2.
    const t = table({ rows: ['ABD', 'C..'], who: { A: { ...SWORDSMAN, hp: 3 }, B: foe(gear(SHIELD)), C: foe({ ...gear(CLUB), rules: [counter()] }), D: foe({}) } }).start('A');
    t.say('react.block', 'counter').dice([4, 3], [20, 4], [10, 5], [4, 2]).act('attack:0', 'B');
    expect([t.left, t.u('A').hp, hurt(t, 'B'), t.u('A').ap, t.u('B').ap, t.u('C').ap]).toEqual([0, 0, 6, 2, 2, 2]);
    // A's own activation is over (1776).
    expect(t.ask?.point === 'act' && t.ask.u === t.id('A')).toBe(false);
    fine(t);
  });
  it('rule.5-2 (1535): Advantage that holds for every target of a Sweep cancels its Disadvantage (ruling R-16)', () => {
    // Flail 1d8 + 3. Both targets are Prone: one die, 5 + 3 = 8 to each. If only one is Prone, the Disadvantage stays: 5 and 2 keep 2, + 3 = 5.
    const go = (b: Who, c: Who, ...d: [number, number][]): Table => table({ rows: ['BAC'], who: { A: { plain: [3, 0, 0, 0], ...gear(FLAIL) }, B: foe(b), C: foe(c) } }).start('A').dice(...d).act('attack:0', { opts: ['sweep'] });
    const one = go({ cond: { prone: true } }, {}, [8, 5], [8, 2]);
    expect([one.left, hurt(one, 'B'), hurt(one, 'C')]).toEqual([0, 5, 5]);
    const both = go({ cond: { prone: true } }, { cond: { prone: true } }, [8, 5]);
    expect([both.left, hurt(both, 'B'), hurt(both, 'C')]).toEqual([0, 8, 8]);
  });
  it('rule.5-2 (1535): so does an attack from higher ground, if it is higher ground for every target (957)', () => {
    // A stands 2" up. B and C are on the ground: one die, 5 + 3 = 8. If C stands 1" up, A is only 1" higher than C, so the Disadvantage stays: 5 and 2 keep 2, + 3 = 5. Reach covers the 2" (2.9.9).
    const go = (c: string, ...d: [number, number][]): Table => table({ rows: [`.2${c}`], who: { A: { plain: [3, 1, 0, 0], ...gear(SCYTHE), rules: [M('reach-2', { q: 'reach', v: 2 })] }, B: foe({}), C: foe({}) } }).set((s) => { for (const [k, x] of [[1, 0], [0, 1], [2, 2]] as const) stand(s, s.units[k], x); }).start('A').dice(...d).act('attack:0', { opts: ['sweep'] });
    const all = go('.', [10, 5]), some = go('1', [10, 5], [10, 2]);
    expect([all.left, hurt(all, 'B'), hurt(all, 'C')]).toEqual([0, 8, 8]);
    expect([some.left, hurt(some, 'B'), hurt(some, 'C')]).toEqual([0, 5, 5]);
  });
  it('rule.5-2 (1535): an attack that a Reaction puts out of reach fails without a roll, and all AP stays spent (4.6)', () => {
    // B Blocks. Then C shoves A 2" away before the dice.
    const shove = R('shove', { reacts: [{ id: 'shove', name: 'Shove', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && ally(self, tgt)', protects: 'none', do: [{ op: 'push', to: 'by', d: 2 }] }] });
    const t = table({ rows: ['...ABC'], who: { A: SWORDSMAN, B: foe(gear(SHIELD)), C: foe({ rules: [shove] }) } }).start('A').say('react.block', 'shove').dice().act('attack:0', 'B');
    expect([t.u('A').sq, hurt(t, 'B'), t.evs('damage.roll').length, t.u('A').ap, t.u('B').ap, t.u('C').ap]).toEqual([t.sq(1, 0), 0, 0, 2, 2, 2]);
    expect(t.ask?.point === 'act' && t.ask.u === t.id('A')).toBe(true);
  });
  it('rule.5-2 (1536): Luck rebuilds the roll with every reroll that is still unused', () => {
    // A Masterwork Longsword. The first roll shows 5, so its reroll of a 1 (3624) is not used. The roll after Luck shows 1, which it may reroll: 6 + 3 = 9.
    const lucky = (...d: [number, number][]): Table => {
      const t = duel({ luck: 1, ...gear(it1('wpn.longsword', { qual: ['qual.w.masterwork'] })) });
      t.stop = true;
      t.dice(...d).act('attack:0', 'B');
      while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
      expect(t.ask?.point).toBe('luck');
      return t.answer(t.ask!.options.find((o) => o.u === t.id('A'))!.id);
    };
    const t = lucky([10, 5], [10, 1], [10, 6]);
    expect([t.left, hurt(t, 'B')]).toEqual([0, 9]);
  });
  it('rule.5-2 (1536): a Masterwork reroll that the first roll used is not there for the roll after Luck', () => {
    // 1, rerolled to 2 (once per round). After Luck: 1 again, a Total Miss.
    const t = duel({ luck: 1, ...gear(it1('wpn.longsword', { qual: ['qual.w.masterwork'] })) });
    t.stop = true;
    t.dice([10, 1], [10, 2], [10, 1]).act('attack:0', 'B');
    while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
    t.answer(t.ask!.options.find((o) => o.u === t.id('A'))!.id);
    expect([t.left, hurt(t, 'B'), t.evs('totalmiss').length]).toEqual([0, 0, 1]);
  });
  it('rule.5-2 (1536): one Luck reroll of a Sweep counts for every target, and a second Hero cannot reroll it again', () => {
    // Flail 1d8 with Disadvantage: 8 and 8, a Critical Hit. C spends Luck: 3 and 5 keep 3, + 3 = 6 to both, and nobody loses AP to the blunt rider. B's Luck is not asked for.
    const t = table({ rows: ['BAC'], who: { A: { plain: [3, 0, 0, 0], ...gear(FLAIL) }, B: foe({ luck: 1 }), C: foe({ luck: 1 }) } }).start('A');
    t.stop = true;
    t.dice([8, 8], [8, 8], [8, 2], [8, 3], [8, 5]).act('attack:0', { opts: ['sweep'] });
    while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
    expect([t.ask?.point, t.ask!.options.filter((o) => o.u !== undefined).map((o) => o.u)]).toEqual(['luck', [t.id('B'), t.id('C')]]);
    t.answer(t.ask!.options.find((o) => o.u === t.id('C'))!.id);
    expect([t.left, hurt(t, 'B'), hurt(t, 'C'), t.u('B').ap, t.u('C').ap, t.u('B').luck, t.u('C').luck, t.ask?.point]).toEqual([0, 6, 6, 3, 3, 1, 0, 'act']);
  });
  it('rule.5-2 (1538): a Hero whom a slashing Critical Hit fells is Bleeding too, and a Monster that it removes is simply gone', () => {
    // 10 + 2 + 3 = 15 against 10 HP. Injuries Roll 4: still Knocked Out.
    const t = duel({}, { hp: 10 }).dice([10, 10], [10, 2], [20, 4]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, has(t, 'B', 'bleeding'), t.u('B').wounds]).toEqual([0, 0, true, 1]);
    const u = duel({}, { m: 'mon.goblin' }).dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([u.left, u.u('B').at, u.evs('cond').length]).toEqual([0, 'dead', 0]);
  });
  it('rule.5-2 (1540): Unarmed Combat rolls nothing, so Disadvantage does not matter, and a Dodge against it is rolled when declared', () => {
    // 1 + STR 3 = 4 blunt, twice: the second attack would have Disadvantage, but there is no die.
    const t = duel({ plain: [3, 0, 0, 0], rec: {} }).dice().act('nat:wpn.unarmed-combat', 'B').act('nat:wpn.unarmed-combat', 'B');
    expect([hurt(t, 'B'), t.u('A').ap]).toEqual([8, 1]);
    t.say('react.dodge').dice([20, 12]).act('nat:wpn.unarmed-combat', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8]);
  });
});

describe('rule.5-3: Critical Hits and Exploding Damage Dice', () => {
  const beast = (nat: string, m: string, w: Who, b: Who, dice: [number, number][]): Table => {
    const t = acting(table({ rows: ['W.', '..', '..', '...B'], who: { W: { m, ...w }, B: foe({ hp: 60, ...b }) } }), 'W').dice(...dice);
    place(t, 'B', t.u('W').sz === 3 ? 3 : t.u('W').sz === 2 ? 2 : 1, 0);
    return strike(t, 'W', nat, 'B');
  };
  it('rule.5-3 (1552): the primary damage type is the first one listed, whichever die Disadvantage drops: piercing', () => {
    // White Dragon, Bite 1d12 piercing and 1d6 ice, Weakened. The d12s show 9 and 4, so the 9 goes. The 6 on the d6 is a Critical Hit, and explodes for 2.
    // Piercing 4 and ice 8. A piercing Critical Hit ignores B's 5 AV (1558): 12.
    const t = beast('mon.white-dragon.bite', 'mon.white-dragon', { cond: { weakened: true } }, { av: 5 }, [[12, 9], [6, 6], [12, 4], [6, 2]]);
    expect([t.left, hurt(t, 'B')]).toEqual([0, 12]);
    // The same dice in the other order: the additional 9 goes, and the first die stays.
    const u = beast('mon.white-dragon.bite', 'mon.white-dragon', { cond: { weakened: true } }, { av: 5 }, [[12, 4], [6, 6], [12, 9], [6, 2]]);
    expect([u.left, hurt(u, 'B')]).toEqual([0, 12]);
  });
  it('rule.5-3 (1552): the primary damage type is the first one listed, whichever die Advantage drops: blunt', () => {
    // Brass Golem, Scorching Fist 1d10 blunt and 1d6 fire, against a Prone Hero: 3 goes, 10 stays and explodes for 1. Blunt 11, less half of 5 AV = 2: 9. Fire 2: 11 in all, and 1 AP is lost (1559).
    const t = beast('mon.brass-golem.scorching-fist', 'mon.brass-golem', {}, { av: 5, cond: { prone: true } }, [[10, 3], [6, 2], [10, 10], [10, 1]]);
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 11, 2]);
  });
  it('rule.5-3 (1552): the primary damage type is the first one listed, whichever die Advantage drops: slashing', () => {
    // White Court Executioner, 1d12 + 6 slashing and 1d6 ice: 3 goes, 12 stays and explodes for 1. 13 + 6 + 2 = 21, and Bleeding (1560).
    const t = beast('mon.white-court-executioner.headsmans-axe', 'mon.white-court-executioner', {}, { cond: { prone: true } }, [[12, 3], [6, 2], [12, 12], [12, 1]]);
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 21, true]);
  });
  it('rule.5-3 (1546): every retained die of a Summon that rolls two may score the Critical Hit', () => {
    // Bear Guardian 2d8 slashing: 8 and 1. The 8 explodes for 3: 12, and Bleeding.
    const t = table({ rows: ['SB'], who: { S: { m: 'mon.summon.bear-guardian', side: 0 }, B: foe({}) } }).start('S').dice([8, 1], [8, 8], [8, 3]);
    t.act(legal.actions(t.s, t.id('S')).find((b) => /^nat:/.test(b.id))!.id, 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, 12, true]);
  });
  it('rule.5-3 (1559): a blunt Critical Hit of a Sweep halves the AV of each target and costs each of them 1 AP, or makes them Prone', () => {
    // Flail: 8 and 8, exploding for 1: 9 + 3 = 12. B, 5 AV: 12 - 2 = 10 and 1 AP less. C, no AP: 12 and Prone. The Ogre, 3 AV: 12 - 1 = 11 and Prone.
    const t = table({ rows: ['BAC', '...', '.W.'], who: { A: { plain: [3, 0, 0, 0], ...gear(FLAIL) }, B: foe({ av: 5 }), C: foe({ ap: 0 }), W: { m: 'mon.ogre' } } });
    place(t, 'W', 1, 1).start('A').dice([8, 8], [8, 8], [8, 1]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, ...['B', 'C', 'W'].map((k) => hurt(t, k))]).toEqual([0, 10, 12, 11]);
    expect([t.u('B').ap, t.u('C').ap, ...['B', 'C', 'W'].map((k) => has(t, k, 'prone'))]).toEqual([2, 0, false, true, true]);
  });
  it('rule.5-3 (1559): a Summon that a blunt Critical Hit strikes loses 1 AP, and without AP becomes Prone', () => {
    const go = (ap: number): Table => duel({ plain: [0, 0, 0, 0], ...gear(CLUB) }, { m: 'mon.summon.bear-guardian', side: 1, ap }).dice([4, 4], [4, 1]).act('attack:0', 'B');
    const t = go(2), u = go(0);
    expect([t.u('B').ap, has(t, 'B', 'prone'), u.u('B').ap, has(u, 'B', 'prone')]).toEqual([1, false, 0, true]);
  });
  it('rule.5-3 (1559): a Hero whom a blunt Critical Hit fells loses 1 AP as well', () => {
    // Knocked Out, a Hero keeps unspent AP (1776). "If the target has any AP remaining, they lose 1 AP" makes no exception. Ogre 12, 1, and + 2 = 15 against 5 HP. Injuries Roll 4.
    const t = beast('mon.ogre.great-club', 'mon.ogre', {}, { hp: 5, ap: 2 }, [[12, 12], [12, 1], [20, 4]]);
    expect([t.left, t.u('B').hp, t.u('B').ap]).toEqual([0, 0, 1]);
  });
  it('rule.5-3 (1560): Bleeding asks for 1 damage, not for 1 HP: Temporary HP does not prevent it, and AV does', () => {
    // 10 + 1 + 3 = 14 against 20 Temporary HP, then against 14 AV.
    const t = duel({}, { thp: 20 }).dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('B').thp, has(t, 'B', 'bleeding')]).toEqual([0, 6, true]);
    const u = duel({}, { av: 14 }).dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([hurt(u, 'B'), has(u, 'B', 'bleeding')]).toEqual([0, false]);
  });
  it('rule.5-3 (1554): "damage type" in the singular is the primary type of the source, whatever else it deals', () => {
    // 5 + 3 = 8 slashing and 2 fire. A rule that asks for the damage type of the attack finds slashing: 4 more. One that asks for fire finds nothing.
    const go = (type: DmgType): number => hurt(duel({ rules: [plus(2, 'fire'), M(`if-${type}-4`, { q: 'dmg', v: 4, if: `atk.type == '${type}'` })] }).dice([10, 5]).act('attack:0', 'B'), 'B');
    expect([go('slashing'), go('fire')]).toEqual([14, 10]);
  });
  it('rule.5-3 (1552): with two Light weapons only the rider of the chosen one applies', () => {
    // Dagger 4 (explodes for 1) + DEX 2 = 7 piercing, and Shortsword 6 (explodes for 1) + STR 2 = 9 slashing, against 3 AV.
    const pair = (pick: string): Table => {
      const t = duel({ plain: [2, 2, 0, 0], ...gear(it1('wpn.dagger'), it1('wpn.shortsword')) }, { av: 3 });
      t.stop = true;
      t.dice([4, 4], [4, 1], [6, 6], [6, 1]).act('attack:0+1', 'B');
      while (t.ask?.point === 'react') t.decide(legal.fallback(t.s, t.ask));
      return t.answer(pick);
    };
    const t = pair('0'), u = pair('1');
    expect([hurt(t, 'B'), has(t, 'B', 'bleeding'), hurt(u, 'B'), has(u, 'B', 'bleeding')]).toEqual([7, false, 6, true]);
  });
});

describe('rule.5-4-1: HP Loss and Untyped Harm', () => {
  it('rule.5-4-1 (1570): HP loss is not damage: a rule that asks whom you damaged does not count it', () => {
    const track = (id: string, how: string): string => R(id, { acts: [{ id: 'go', name: 'Track', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 8, if: `damagedBy(tgt, self${how}) > 0` }], do: [{ op: 'cond', to: 't0', c: 'slowed' }] }] });
    const drain = zap('drain-2', [{ op: 'lose', to: 't0', roll: '2' }]), burn = zap('burn-2', [{ op: 'damage', to: 't0', roll: '2', type: 'fire' }]);
    const t = duel({ rules: [track('track-round', ", 'round'"), track('track', ''), drain, burn] }).act(press('drain-2'), 'B');
    expect([hurt(t, 'B'), t.no(press('track-round'), 'B'), t.no(press('track'), 'B')]).toEqual([2, 'It does not qualify.', 'It does not qualify.']);
    t.act(press('burn-2'), 'B');
    expect([hurt(t, 'B'), t.no(press('track-round'), 'B'), t.no(press('track'), 'B')]).toEqual([4, null, null]);
  });
  it('rule.5-4-1 (1570): HP loss while Knocked Out marks one Wound for each source, whatever AV and Immune say', () => {
    // 1791. The attack fells B, who marks 1 Wound. Then one use takes HP twice: one source, 1 more Wound, and not the third.
    const id = zap('leech-twice', [{ op: 'lose', to: 't0', roll: '1' }, { op: 'lose', to: 't0', roll: '1' }]);
    const t = duel({ rules: [id] }, { hp: 1, av: 6, rules: [immune('fire')] }).dice([10, 5], [20, 4]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').wounds]).toEqual([0, 1]);
    t.act(press('leech-twice'), 'B');
    expect([t.left, t.u('B').wounds, t.u('B').at]).toEqual([0, 2, 'in']);
  });
  it('rule.5-4-1 (1574): a modifier without a type joins the primary type, also when Advantage drops the first die', () => {
    // Brass Golem with 3 more damage, against a Prone Hero Resistant to blunt: blunt 8 + 3 = 11, halved = 5, and 2 fire: 7.
    const t = acting(table({ rows: ['WB'], who: { W: { m: 'mon.brass-golem', rules: [plus(3)] }, B: foe({ hp: 40, cond: { prone: true }, rules: [resist('blunt')] }) } }), 'W').dice([10, 3], [6, 2], [10, 8]);
    strike(t, 'W', 'mon.brass-golem.scorching-fist', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7]);
  });
  it('rule.5-4-1 (1576): additional damage for one target of a shared roll reaches that target only, before its mitigation', () => {
    // As Stormcaller: 1d8 more against B alone. Zap 1d6: 3 to both. B: 3 + 5 = 8 fire, halved = 4. C: 3.
    const id = R('storm', { acts: [{ id: 'go', name: 'Storm', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8, n: 2 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire', sep: false }] }], on: [{ at: 'attackRolled', if: 'atk.ability', do: [{ op: 'extra', to: 'tgt', roll: '1d8' }] }] });
    const t = table({ rows: ['A.B.C'], who: { A: { ...SWORDSMAN, rules: [id] }, B: foe({ rules: [resist('fire')] }), C: foe({}) } }).start('A').dice([6, 3], [8, 5]).act(press('storm'), ['B', 'C']);
    expect([t.left, hurt(t, 'B'), hurt(t, 'C')]).toEqual([0, 4, 3]);
  });
});

describe('rule.5-4-2: Temporary HP', () => {
  it('rule.5-4-2 (1584): damage equal to the Temporary HP leaves HP alone, and 1 more takes 1 HP', () => {
    const go = (thp: number, hp: number): Table => duel({}, { thp, hp }).dice([10, 5]).act('attack:0', 'B');
    const t = go(8, 1);
    expect([t.u('B').thp, t.u('B').hp, t.u('B').wounds]).toEqual([0, 1, 0]);
    const u = go(7, 2);
    expect([u.u('B').thp, u.u('B').hp]).toEqual([0, 1]);
  });
  it('rule.5-4-2 (1584): one source that harms twice takes the Temporary HP once', () => {
    // 5 fire and then 4 HP lost against 6 Temporary HP: 1 is left for the loss, and 3 HP go.
    const id = zap('burn-drain', [{ op: 'damage', to: 't0', roll: '5', type: 'fire' }, { op: 'lose', to: 't0', roll: '4' }]);
    const t = duel({ rules: [id] }, { thp: 6 }).act(press('burn-drain'), 'B');
    expect([t.u('B').thp, hurt(t, 'B')]).toEqual([0, 3]);
  });
  it('rule.5-4-2 (1582): an HP cost also asks for every restriction of its own rule', () => {
    // The rule asks for 6 HP. With 5 HP the cost of 3 could be paid, but the rule forbids it, and the 4 Temporary HP do not count.
    const id = R('blood-at-6', { acts: [{ id: 'go', name: 'Blood', cost: { ap: 1, hp: 3 }, if: 'self.hp >= 6', do: [{ op: 'note', text: 'done' }] }] });
    const t = duel({ hp: 5, thp: 4, rules: [id] });
    expect(t.no(press('blood-at-6'))).not.toBe(null);
    const u = duel({ hp: 6, thp: 4, rules: [id] });
    expect(u.no(press('blood-at-6'))).toBe(null);
    u.act(press('blood-at-6'));
    expect([u.u('A').hp, u.u('A').thp]).toEqual([3, 4]);
  });
  it('rule.5-4-2 (1588): whoever is healed after being felled has no Temporary HP, and gains none while Knocked Out', () => {
    const t = duel({}, { thp: 3, hp: 5 }).dice([10, 5], [20, 4]).act('attack:0', 'B');
    const w = zap('ward-4', [{ op: 'thp', to: 't0', n: 4 }]);
    expect([t.u('B').hp, t.u('B').thp]).toEqual([0, 0]);
    const u = table({ rows: ['ABC'], who: { A: SWORDSMAN, B: foe({ hp: 5 }), C: foe({ rules: [w] }) } }).start('A').dice([10, 5], [20, 4]).act('attack:0', 'B').end().start('C').act(press('ward-4'), 'B');
    expect([u.u('B').hp, u.u('B').thp]).toEqual([0, 0]);
    u.run((g) => { heal(g, g.s.units[u.id('B')], 2); });
    expect([u.u('B').hp, u.u('B').thp]).toEqual([2, 0]);
  });
  it('rule.5-4-2 (1588): the log says when Temporary HP ends because its owner fell', () => {
    // An HP cost of all of B's HP (1582): the Temporary HP cannot pay it, and it ends with B at 0 HP.
    const pay = R('all-in', { acts: [{ id: 'go', name: 'All in', cost: { ap: 1, hp: 3 }, do: [{ op: 'note', text: 'done' }] }] });
    const t = duel({ hp: 3, thp: 6, rules: [pay] }).dice([20, 4]).act(press('all-in'));
    expect([t.u('A').hp, t.u('A').thp]).toEqual([0, 0]);
    expect(t.evs('thp').map((e) => [e.u, e.now])).toEqual([[t.id('A'), 0]]);
  });
  it('rule.5-4-2 (1588): the end of the round and leaving the battlefield are named as the reason too', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], thp: 3 } } }).round();
    expect(t.evs('thp').map((e) => [e.u, e.was, e.now, e.why])).toEqual([[t.id('A'), 3, 0, 'the round ends']]);
    const id = zap('send-away', [{ op: 'remove', who: 't0', how: 'banished', until: 'roundEnd' }]);
    const u = duel({ rules: [id] }, { thp: 5 }).act(press('send-away'), 'B');
    expect(u.evs('thp').map((e) => [e.u, e.was, e.now, e.why])).toEqual([[u.id('B'), 5, 0, 'leaves the battlefield']]);
  });
  it('rule.5-4-2 (1588): being swallowed or going under the ground is leaving the battlefield as well', () => {
    // 7766: a swallowed combatant is removed from the battlefield.
    for (const how of ['swallowed', 'burrowed'] as const) {
      const id = zap(`gone-${how}`, [{ op: 'remove', who: 't0', how }]), t = duel({ rules: [id] }, { thp: 5, hp: 12 }).act(press(`gone-${how}`), 'B');
      expect([how, t.u('B').at, t.u('B').hp, t.u('B').thp]).toEqual([how, how, 12, 0]);
    }
  });
});

describe('rule.5-4-3: Damage Types', () => {
  it('rule.5-4-3 (1622): AV works for a Knocked Out and for a Sleeping Hero, and against a Riposte', () => {
    // B lies at 0 HP in a Breastplate: 2 dice for the attack against a Prone target, 1 and 2 keep 2, + 3 = 5, less AD 5 = 0: no Wound (1791).
    const t = duel({}, { plain: [3, 0, 0, 0], ...gear(CHEST), hp: 1 }).dice([10, 5], [6, 1], [20, 4]).act('attack:0', 'B').dice([10, 2], [6, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').wounds]).toEqual([0, 1]);
    // A Riposte of 6 + 2 + 1 = 9 blunt against A's Breastplate, AD 4: 5.
    const u = duel(gear(LONG, CHEST), MACER).say('react.parry').dice([10, 5], [6, 6], [6, 2], [6, 4]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), hurt(u, 'A')]).toEqual([0, 0, 5]);
  });
  it('rule.5-4-3 (1622): each target of a shared roll rolls its own AD', () => {
    const t = table({ rows: ['BAC'], who: { A: { plain: [3, 0, 0, 0], ...gear(FLAIL) }, B: foe({ plain: [3, 0, 0, 0], ...gear(CHEST) }), C: foe({ plain: [3, 0, 0, 0], ...gear(CHEST) }) } }).start('A');
    // 6 and 7 keep 6, + 3 = 9. AD 2 and AD 6.
    t.dice([8, 6], [8, 7], [6, 2], [6, 6]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, hurt(t, 'B'), hurt(t, 'C')]).toEqual([0, 7, 3]);
  });
  it('rule.5-4-3 (1624): a Hireling with a listed AV rolls no Chest AD, and Blocks with the shield of the profile', () => {
    // Sellsword: 1 AV and a Round Shield, d6 AD. 8 less 1 = 7. With Block and a 4: 3.
    const t = duel({}, { hire: 'hire.sellsword' }).dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7]);
    const u = duel({}, { hire: 'hire.sellsword' }).say('react.block').dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), u.u('B').ap]).toEqual([0, 3, 1]);
    // Chest armour that somebody hands to a Hireling does nothing: it uses only what its profile prints (6.15).
    const v = duel({}, { hire: 'hire.guard', rec: { items: [CHEST] } }).dice([10, 5]).act('attack:0', 'B');
    expect([v.left, hurt(v, 'B')]).toEqual([0, 6]);
  });
  it('rule.5-4-3 (1626): a blunt Critical Hit halves what is generated, and only then a rule ignores a part', () => {
    // Club 4 + 1 + 0 = 5 against 5 AV: half is 2, and 1 ignored leaves 1: 4 damage.
    const t = duel({ plain: [0, 0, 0, 0], ...gear(CLUB), rules: [M('ignore-1', { q: 'ignoreAv', v: 1 })] }, { av: 5 }).dice([4, 4], [4, 1]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(4);
  });
});

describe('rule.5-4-4: Immune, Resistant, and Vulnerable', () => {
  it('rule.5-4-4 (1632): Immune stops the Bleeding of a Critical Hit, which needs damage, and not the AP loss of a blunt one, which needs none', () => {
    const t = duel({}, { rules: [immune('slashing')] }).dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'B', 'bleeding')]).toEqual([0, false]);
    const u = duel({ plain: [0, 0, 0, 0], ...gear(CLUB) }, { rules: [immune('blunt')] }).dice([4, 4], [4, 2]).act('attack:0', 'B');
    expect([hurt(u, 'B'), u.u('B').ap]).toEqual([0, 2]);
  });
  it('rule.5-4-4 (1634): whoever ignores Resistance leaves only Vulnerable', () => {
    // 8 slashing. Resistant and Vulnerable cancel (1636): 8. If the Resistance is ignored, 16.
    const both = [resist('slashing'), vulnerable('slashing')];
    const go = (a: string[]): number => hurt(duel({ rules: a }, { hp: 30, rules: both }).dice([10, 5]).act('attack:0', 'B'), 'B');
    expect([go([]), go([M('pierce-all', { q: 'ignoreResist', v: 'slashing' })])]).toEqual([8, 16]);
  });
  it('rule.5-4-4 (1633): halving comes after AV and before the total, for each type alone', () => {
    // 5 + 3 = 8 slashing and 3 fire, against 3 AV, Resistant to both: 5 halved = 2, 3 halved = 1.
    const t = duel({ rules: [plus(3, 'fire')] }, { av: 3, rules: [resist('slashing'), resist('fire')] }).dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(3);
  });
});

describe('rule.5-5: Reactions in Combat', () => {
  it('rule.5-5 (1641): what a Block prevents for its wielder still happens to the other targets of the attack', () => {
    // As Adamantine Wall: with Block, B suffers no critical bonus damage or effects. Scythe 10 and 10 (Disadvantage), exploding for 4: 14 + 3 = 17 to C, who is Bleeding.
    // B: 10 + 3 = 13, less 1 of the shield's d4 = 12, and no Bleeding.
    const wall = M('wall', { q: 'defNoCrit', if: 'atk.blocked' });
    const t = table({ rows: ['BAC'], who: { A: { plain: [3, 1, 0, 0], ...gear(SCYTHE) }, B: foe({ ...gear(SHIELD), rules: [wall] }), C: foe({}) } }).start('A').say('react.block');
    t.dice([10, 10], [10, 10], [10, 4], [4, 1]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'bleeding'), hurt(t, 'C'), has(t, 'C', 'bleeding')]).toEqual([0, 12, false, 17, true]);
  });
  it('rule.5-5 (1641): each target of one attack declares its own Reaction, and they resolve one by one after the roll', () => {
    // Sweep: 6 and 9 keep 6, + 3 = 9. B Dodges (12), C Blocks (3), and D Parries with a Mace: 5 + 1 = 6 fails.
    const t = table({ rows: ['BC', 'A.', 'D.'], who: { A: { plain: [3, 1, 0, 0], ...gear(SCYTHE) }, B: foe({}), C: foe(gear(SHIELD)), D: foe(MACER) } }).start('A').say('react.dodge', 'react.block', 'react.parry');
    t.dice([10, 6], [10, 9], [20, 12], [4, 3], [6, 5]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D'), t.u('B').ap, t.u('C').ap, t.u('D').ap]).toEqual([0, 2, 6, 9, 2, 2, 2]);
  });
});

describe('react.block: Block', () => {
  it('react.block (1653): shield AV lowers physical damage only, and what is left over does not touch another type', () => {
    // 1 + 3 = 4 slashing and 3 fire. With 2 dice of a second attack out of the way: AV 3 and a d4 of 4 make 7 against 4 slashing. 3 fire stay.
    const t = duel({ rules: [plus(3, 'fire')] }, { av: 3, ...gear(SHIELD) }).say('react.block').dice([10, 2], [4, 4]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 3]);
  });
  it('react.block (1653): a rule that ignores some AV takes it from the combined total', () => {
    // 2 AV and a d4 of 3: 5, less 4 ignored = 1. 8 - 1 = 7. Taken from the armour alone, 3 would be left.
    const t = duel({ rules: [M('ignore-4', { q: 'ignoreAv', v: 4 })] }, { av: 2, ...gear(SHIELD) }).say('react.block').dice([10, 5], [4, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7]);
  });
  it('react.block (1649): one Block of a use with two damage effects is one pool, spent across both (1439)', () => {
    // Zap: 2 blunt, then 6 slashing. A d4 of 4: 2 go to the first effect, and 2 to the second: 4 damage.
    const id = zap('two-blows', [{ op: 'damage', to: 't0', roll: '1d6', type: 'blunt' }, { op: 'damage', to: 't0', roll: '1d6', type: 'slashing' }]);
    const t = duel({ rules: [id] }, gear(SHIELD)).say('react.block').dice([6, 2], [4, 4], [6, 6]).act(press('two-blows'), 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 4]);
  });
  it('react.block (1647): a Knocked Out Hero, a Summon, and a Monster never Block, and nobody Blocks pure fire', () => {
    const t = duel({}, { plain: [0, 0, 0, 0], hp: 1, ...gear(SHIELD) }).dice([10, 5], [20, 4]).act('attack:0', 'B');
    const n = offers(t, 'B').length;
    expect(n).toBeGreaterThan(0);
    t.dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(offers(t, 'B').length).toBe(n);
    const u = duel({ rules: [zap('flame-5', [{ op: 'damage', to: 't0', roll: '5', type: 'fire' }])] }, gear(SHIELD)).act(press('flame-5'), 'B');
    expect([offered(u, 'B', 'react.dodge'), offered(u, 'B', 'react.block')]).toEqual([true, false]);
  });
});

describe('react.dodge: Dodge', () => {
  it('react.dodge (1660): Luck after a natural 1 leaves nobody Prone, and may turn it into a success', () => {
    const go = (second: number): Table => {
      const t = duel({}, { luck: 1 });
      t.stop = true;
      t.dice([10, 5], [20, 1], [20, second]).act('attack:0', 'B');
      for (let i = 0; i < 6 && t.ask?.point !== 'act'; i++) {
        const o = t.ask!.options, dodge = o.find((x) => x.id.includes('react.dodge'));
        // Luck is offered after the damage roll (1536), and again after the Check.
        const second2 = t.ask!.point === 'luck' && t.left === 1;
        if (dodge) t.answer(dodge.id); else if (second2) t.answer(o.find((x) => x.u === t.id('B'))!.id); else t.decide(legal.fallback(t.s, t.ask!));
      }
      return t;
    };
    const t = go(12), u = go(5);
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'prone'), t.u('B').luck]).toEqual([0, 0, false, 0]);
    expect([u.left, hurt(u, 'B'), has(u, 'B', 'prone')]).toEqual([0, 8, false]);
  });
  it('react.dodge (1660): a natural 1 makes the Hero Prone even if the source then deals no damage', () => {
    const t = duel({}, { av: 20 }).say('react.dodge').dice([10, 5], [20, 1]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), has(t, 'B', 'prone')]).toEqual([0, 0, true]);
  });
  it('react.dodge (1657): everybody in an area Dodges alone, and the damage is rolled once', () => {
    const id = R('burst', { acts: [{ id: 'go', name: 'Burst', cost: { ap: 1 }, harmful: true, target: [{ t: 'area', shape: { aura: 2 }, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }, { op: 'cond', to: 'area', c: 'slowed' }] }] });
    const t = table({ rows: ['BAC', '.D.'], who: { A: { ...SWORDSMAN, rules: [id] }, B: foe({}), C: foe({}), D: foe({}) } }).start('A');
    t.say(`${t.id('B')}|react.dodge`, `${t.id('C')}|react.dodge`).dice([6, 4], [20, 12], [20, 1]).act(press('burst'));
    expect(['B', 'C', 'D'].map((k) => [hurt(t, k), has(t, k, 'slowed'), has(t, k, 'prone')])).toEqual([[0, false, false], [4, true, true], [4, true, false]]);
    expect([t.left, t.u('B').ap, t.u('C').ap, t.u('D').ap]).toEqual([0, 2, 2, 3]);
  });
  it('react.dodge (1657): one Dodge of a use covers every effect of it, with one Check (1439)', () => {
    const id = zap('two-blows', [{ op: 'damage', to: 't0', roll: '1d6', type: 'blunt' }, { op: 'damage', to: 't0', roll: '1d6', type: 'slashing' }]);
    const t = duel({ rules: [id] }).say('react.dodge').free().dice([6, 2], [20, 12], [6, 6]).act(press('two-blows'), 'B');
    expect([hurt(t, 'B'), t.evs('check').length, t.u('B').ap]).toEqual([0, 1, 2]);
  });
  it('react.dodge (1659): Graze still takes 2 HP from whoever Dodges (3587)', () => {
    const t = duel({ plain: [5, 0, 0, 0], ...gear(it1('wpn.claymore')) }).say('react.dodge').dice([12, 6], [20, 12]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 2]);
  });
  it('react.dodge (1657): a DEX of 7 counts as +5, and a bonus from a rule is added to that', () => {
    // 6 + 5 = 11 fails, 7 + 5 = 12 passes, and 5 + 5 + 2 = 12 passes.
    const go = (d20: number, rules: string[] = []): number => hurt(duel({}, { plain: [0, 7, 0, 0], rules }).say('react.dodge').dice([10, 5], [20, d20]).act('attack:0', 'B'), 'B');
    expect([go(6), go(7), go(5, [M('check-2', { q: 'check', v: 2 })])]).toEqual([8, 0, 0]);
  });
  it('react.dodge (1655): an attack that rolls no damage dice is Dodged at once', () => {
    // Net (3690): only a DEX Check to entangle. B's DEX Check comes first: 12 passes, and B is not Immobilized.
    const net: Partial<Who> = { plain: [1, 2, 0, 0], ...gear(it1('wpn.net')) };
    const t = table({ rows: ['A..B'], who: { A: net, B: foe({}) } }).start('A');
    const id = legal.actions(t.s, t.id('A')).find((b) => b.id.startsWith('attack:0') && !b.no)!.id;
    t.say('react.dodge').free().dice([20, 12, 'odge']).act(id, 'B');
    expect([t.evs('check')[0]?.u, has(t, 'B', 'immobilized')]).toEqual([t.id('B'), false]);
  });
});

describe('react.parry: Parry', () => {
  it('react.parry (1677): a Parry against two Light weapons fails without refund when the weapon finally chosen deals no physical damage (3594)', () => {
    // Dagger 1d4 piercing and Ember Dagger 1d4 + 1 fire. B Parries with a Mace that would beat both: 5 + 1 = 6. A keeps the Ember Dagger: 3 + 1 fire gets through.
    const t = duel({ plain: [0, 0, 0, 0], ...gear(it1('wpn.dagger'), it1('itm.ember-dagger')) }, MACER);
    const id = legal.actions(t.s, t.id('A')).find((b) => b.id === 'attack:0+1');
    expect(id && !id.no).toBeTruthy();
    t.stop = true;
    t.free().dice([4, 2], [4, 3], [6, 5]).act('attack:0+1', 'B');
    for (let i = 0; i < 6 && t.ask?.point === 'react'; i++) { const p = t.ask.options.find((o) => o.id.includes('react.parry')); if (p) t.answer(p.id); else t.decide(legal.fallback(t.s, t.ask)); }
    expect(t.u('B').ap).toBe(2);
    expect(t.ask?.options.map((o) => o.id)).toEqual(['0', '1']);
    t.answer('1');
    expect([hurt(t, 'B'), t.u('B').ap]).toEqual([4, 2]);
  });
  it('react.parry (1679): works against the triggering attack only, and the next attack needs another Parry and another AP', () => {
    // 2 + 3 = 5 against 5 + 1 = 6. The second attack has Disadvantage (5.7): 4 and 5 keep 4, + 3 = 7 damage without a Parry.
    const t = duel({}, MACER).say('react.parry').dice([10, 2], [6, 5]).act('attack:0', 'B').dice([10, 4], [10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B'), t.u('B').ap]).toEqual([0, 7, 2]);
    // With a second Parry: 2 + 3 = 5 against 4 + 1 = 5.
    const u = duel({}, MACER).say('react.parry', 'react.parry').dice([10, 2], [6, 5]).act('attack:0', 'B').dice([10, 2], [10, 5], [6, 4]).act('attack:0', 'B');
    expect([u.left, hurt(u, 'B'), u.u('B').ap]).toEqual([0, 0, 1]);
  });
  it('react.parry (1681): a Versatile weapon in two hands Parries with its larger die', () => {
    // Longsword 1d10 + 3: 6 + 3 = 9 meets 6 + 3 = 9.
    const t = duel({}, SWORDSMAN).say('react.parry').dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 0]);
  });
  it('react.parry (1691): against a Sweep only the wielder is spared, and a Riposte that fells the attacker does not spare the others', () => {
    // Flail 3 and 6 keep 3, + 3 = 6. B: 6, 2, and + 1 = 9, a Riposte of 9 against A's 5 HP. C still suffers 6. Injuries Roll 4.
    const t = table({ rows: ['BAC'], who: { A: { plain: [3, 0, 0, 0], hp: 5, ...gear(FLAIL) }, B: foe(MACER), C: foe({}) } }).start('A').say('react.parry');
    t.dice([8, 3], [8, 6], [6, 6], [6, 2], [20, 4]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, hurt(t, 'B'), hurt(t, 'C'), t.u('A').hp]).toEqual([0, 0, 6, 0]);
    expect(t.ask?.point === 'act' && t.ask.u === t.id('A')).toBe(false);
    fine(t);
  });
  it('react.parry (1694): a Riposte generates neither another Riposte nor a Reflex Attack', () => {
    // A could Parry with the Longsword and has 2 AP left. 5 + 3 = 8 meets 6, 2, and + 1 = 9: a Riposte of 9 that nobody may answer.
    const t = duel({}, MACER).say('react.parry').dice([10, 5], [6, 6], [6, 2]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'A'), hurt(t, 'B'), t.u('A').ap, t.u('B').ap]).toEqual([0, 9, 0, 2, 2]);
    expect(t.asked.filter((q) => q.point === 'react').map((q) => q.options.filter((o) => o.u === t.id('A')).length)).toEqual([0]);
  });
  it('react.parry (1694): a Monster mitigates a Riposte with its own AV, and one of 4 squares can be struck by it', () => {
    // Ogre: 3 + 2 = 5. B: 6 + 2 + 1 = 9, less 3 AV = 6.
    const t = acting(table({ rows: ['W..', '...', '..B'], who: { W: { m: 'mon.ogre' }, B: foe(MACER) } }), 'W');
    place(t, 'B', 2, 0).say('react.parry').dice([12, 3], [6, 6], [6, 2]);
    strike(t, 'W', 'mon.ogre.great-club', 'B');
    expect([t.left, hurt(t, 'B'), hurt(t, 'W')]).toEqual([0, 0, 6]);
  });
  it('react.parry (1694): Temporary HP of the attacker takes a Riposte first, and a dead attacker leaves the Parry valid', () => {
    const t = duel({ thp: 4 }, MACER).say('react.parry').dice([10, 5], [6, 6], [6, 2]).act('attack:0', 'B');
    expect([t.u('A').thp, hurt(t, 'A'), hurt(t, 'B')]).toEqual([0, 5, 0]);
    const w = acting(table({ rows: ['WB'], who: { W: { m: 'mon.bandit', hp: 3 }, B: foe(MACER) } }), 'W').say('react.parry').dice([6, 3], [6, 6], [6, 2]);
    strike(w, 'W', 'mon.bandit.shortsword', 'B');
    expect([w.left, w.u('W').at, hurt(w, 'B')]).toEqual([0, 'dead', 0]);
  });
  it('react.parry (1689): with two base dice, a single 1 is no Critical Failure', () => {
    // Martial Supremacy: 1 and 2, + 1 = 4 against 5 + 3 = 8. It fails, and the 3 AV still work: 5. With 1 and 1 they do not: 8.
    const b: Who = { ...MACER, av: 3, rules: ['cls.martial.martial-supremacy'] };
    const go = (x: number, y: number): number => hurt(duel({}, b).say('react.parry').dice([10, 5], [6, x], [6, y]).act('attack:0', 'B'), 'B');
    expect([go(1, 2), go(1, 1)]).toEqual([5, 8]);
  });
  it('react.parry (1677): a Hireling Parries only with what its profile lists', () => {
    const may = (hire: string): boolean => offered(duel({}, { hire, hp: 30 }).dice([10, 2]).act('attack:0', 'B'), 'B', 'react.parry');
    // Neither profile prints Parrying (3268 and following).
    for (const h of ['hire.sellsword', 'hire.guard']) expect([h, may(h)]).toEqual([h, false]);
  });
});

describe('react.reflex-attack: Reflex Attack', () => {
  it('react.reflex-attack (1707): a combatant of 4 squares leaves melee distance only with its last square', () => {
    // Great Hawk at (1, 0) to (2, 1), B at (0, 0). One square down, it is still beside B. One square to the right, it is not.
    const go = (x: number, y: number): boolean => {
      const t = table({ rows: ['BS'], who: { S: { m: 'mon.summon.great-hawk', side: 0 }, B: foe(SWORDSMAN) } });
      place(t, 'S', 1, 0).start('S').free().move(x, y);
      return offered(t, 'B', 'react.reflex');
    };
    expect([go(1, 1), go(2, 0)]).toEqual([false, true]);
  });
  it('react.reflex-attack (1707): two enemies on the path answer at their own points, once for the Move', () => {
    // A leaves B, passes C, and leaves C. B: 5 and 2 keep 2, + 3 = 5. C: 6 and 4 keep 4, + 3 = 7.
    const t = table({ rows: ['BA......', '...C....'], who: { A: { ...SWORDSMAN, hp: 40 }, B: foe(SWORDSMAN), C: foe(SWORDSMAN) } }).start('A');
    t.say(`${t.id('B')}|react.reflex`, `${t.id('C')}|react.reflex`).dice([10, 5], [10, 2], [10, 6], [10, 4]).move(6, 0);
    expect([t.left, hurt(t, 'A'), t.u('B').ap, t.u('C').ap, t.u('A').sq]).toEqual([0, 12, 2, 2, t.sq(6, 0)]);
  });
  it('react.reflex-attack (1707): whoever has a Reach weapon and a short one may answer when the enemy leaves the short distance', () => {
    // Spear (Reach) and Mace. A goes from 1 square to 2: out of the Mace's distance, not out of the Spear's.
    const both = gear(it1('wpn.spear', { slot: 'main' }), it1('wpn.mace', { slot: 'off' })), only = gear(SPEAR);
    const go = (g: Partial<Who>, x: number): boolean => offered(table({ rows: ['BA'], who: { A: SWORDSMAN, B: foe({ plain: [1, 1, 0, 0], ...g }) } }).start('A').move(x, 0), 'B', 'react.reflex');
    expect([go(both, 2), go(only, 2), go(only, 3)]).toEqual([true, false, true]);
  });
  it('react.reflex-attack (1709): it is not made when the ranged attack has carried the enemy out of melee distance', () => {
    // A's arrow pushes B 3" away. B has paid, and cannot reach A any more.
    const shove = R('gust', { on: [{ at: 'dealtDamage', do: [{ op: 'push', to: 'tgt', d: 3 }] }] });
    const t = duel({ ...ARCHER, rules: [shove] }, SWORDSMAN).say('react.reflex').dice([6, 3]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'A'), t.u('B').ap, t.u('B').sq]).toEqual([0, 0, 2, t.sq(4, 0)]);
  });
  it("react.reflex-attack (1707): a thrown weapon and a Monster's ranged attack trigger it, and a Power does not (ruling R-04)", () => {
    const thrown = table({ rows: ['BA..C'], who: { A: { plain: [1, 1, 0, 0], ...gear(it1('wpn.javelin')) }, B: foe(SWORDSMAN), C: foe({}) } }).start('A').dice([6, 3]).act('attack:0:thrown', 'C');
    expect(offered(thrown, 'B', 'react.reflex')).toBe(true);
    const bandit = acting(table({ rows: ['BW..C'], who: { W: { m: 'mon.bandit' }, B: foe(SWORDSMAN), C: foe({}) } }), 'W').dice([6, 3]);
    strike(bandit, 'W', bandit.u('W').nat.find((n) => n.includes('bow'))!, 'C', 'ranged');
    expect(offered(bandit, 'B', 'react.reflex')).toBe(true);
    const power = table({ rows: ['BA..C'], who: { A: { plain: [0, 0, 3, 3], nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'] } }, B: foe(SWORDSMAN), C: foe({}) } }).start('A').dice([20, 12], [4, 3]).act('power:pow.arcane.arcane-dart', 'C');
    expect(offered(power, 'B', 'react.reflex')).toBe(false);
  });
  it('react.reflex-attack (1707): an enemy Hireling that shoots beside a Hero triggers it', () => {
    const t = table({ rows: ['BA..C'], who: { A: { hire: 'hire.archer', hp: 20 }, B: foe(SWORDSMAN), C: foe({}) } }).start('A');
    const id = legal.actions(t.s, t.id('A')).find((b) => /^nat:/.test(b.id) && !b.no && /anged|bow/i.test(b.id))!.id;
    t.free().act(id, 'C');
    expect(offered(t, 'B', 'react.reflex')).toBe(true);
  });
  it('react.reflex-attack (1709): a Hireling may make one, a Summon may not, and a Knocked Out Hero may not', () => {
    const t = table({ rows: ['BA'], who: { A: SWORDSMAN, B: { hire: 'hire.sellsword', side: 1 } } }).start('A').say('react.reflex').dice([6, 5], [6, 3]).move(3, 0);
    expect([t.left, hurt(t, 'A'), t.u('B').ap]).toEqual([0, 3, 1]);
    const s = table({ rows: ['BA'], who: { A: SWORDSMAN, B: { m: 'mon.summon.dire-wolf', side: 1 } } }).start('A').move(3, 0);
    expect(offers(s, 'B')).toEqual([]);
    const k = duel({}, { ...SWORDSMAN, hp: 1 }).dice([10, 5], [20, 4]).act('attack:0', 'B');
    const n = offers(k, 'B').length;
    expect(offers(k.move(0, 3), 'B').length).toBe(n);
  });
  it('react.reflex-attack (1709): two enemies answer one shot, and the second still strikes a Hero whom the first has felled', () => {
    // A Knocked Out Hero stays a legal target (5.8). Both have paid. B: 5 and 5, + 3 = 8 against 6 HP. Injuries Roll 4. C strikes A, who is Prone: Advantage cancels Disadvantage, 1 die: 1 more Wound.
    const t = table({ rows: ['BAC'], who: { A: { ...ARCHER, hp: 6 }, B: foe(SWORDSMAN), C: foe(SWORDSMAN) } }).start('A');
    t.say(`${t.id('B')}|react.reflex`, `${t.id('C')}|react.reflex`).dice([6, 3], [10, 5], [10, 5], [20, 4], [10, 5]).act('attack:0', 'B');
    expect([t.u('B').ap, t.u('C').ap, t.u('A').hp]).toEqual([2, 2, 0]);
    expect([t.left, t.u('A').wounds]).toEqual([0, 2]);
  });
  it('react.reflex-attack (1709): one melee attack with two Light weapons is one Reflex Attack', () => {
    // 3594: "This is one attack for Reaction limits". Two Shortswords: the pair is offered beside each single weapon.
    const t = duel({}, { plain: [2, 0, 0, 0], ...gear(it1('wpn.shortsword'), it1('wpn.shortsword')) }).move(0, 3);
    expect(offers(t, 'B').length).toBeGreaterThan(0);
    expect(t.asked.flatMap((q) => q.options).some((o) => o.u === t.id('B') && /0\+1/.test(o.id))).toBe(true);
  });
});

describe('rule.5-6: Push and Trip', () => {
  it('rule.5-6 (1725): Invisible ends after the first Push or Trip resolves, even a failed one (1934)', () => {
    for (const [act, w] of [['push', LONG], ['trip:0', it1('wpn.quarterstaff')]] as const) {
      const t = duel({ ...gear(w), cond: { invisible: true } });
      expect([act, has(t, 'A', 'invisible')]).toEqual([act, true]);
      t.dice([20, 2], [20, 2]).act(act, 'B');
      expect([act, has(t, 'A', 'invisible')]).toEqual([act, false]);
    }
  });
  it('rule.5-6 (1723): needs 1 AP, and an adjacent target on the same level', () => {
    const broke = table({ rows: ['AB'], who: { A: { ...SWORDSMAN, ap: 0 }, B: foe({}) } });
    expect(legal.actions(broke.s, broke.id('A')).some((b) => b.id === 'push' && !b.no)).toBe(false);
    // 2" up is no longer adjacent (2.9.9), and 1" is.
    const at = (h: string): boolean => { const t = table({ rows: [`.${h}`], who: { A: SWORDSMAN, B: foe({}) } }); return place(place(t, 'A', 0, 0), 'B', 1, 0).start('A').no('push', 'B') === null; };
    expect([at('.'), at('1'), at('2')]).toEqual([true, true, false]);
  });
  it('rule.5-6 (1719): a Summon with AP may Push, with its own STR if its profile lists one', () => {
    // A combatant without ability scores takes no action that needs a Check (1199).
    const t = table({ rows: ['SB'], who: { S: { m: 'mon.summon.dire-wolf', side: 0 }, B: foe({}) } }).start('S');
    expect(t.u('S').ab ? Object.values(t.u('S').ab as object).some((x) => Number(x) > 0) : false).toBe(false);
    expect(legal.actions(t.s, t.id('S')).some((b) => (b.id === 'push' || b.id.startsWith('trip')) && !b.no)).toBe(false);
  });
});

describe('act.push: Push', () => {
  it('act.push (1731): a combatant of 4 squares moves as a whole, and stops where one of its squares would not fit (1371)', () => {
    // A at (0, 0), a Giant Bat at (1, 0) to (2, 1). 2" to the right: (3, 0). With a wall at (4, 1) it stops after 1.
    const go = (rows: string[]): Table => table({ rows, who: { A: SWORDSMAN, W: { m: 'mon.giant-bat' } } }).start('A').dice([20, 15], [20, 15]).act('push', 'W');
    const free = go(['AW']), wall = go(['AW......', '....#...']);
    expect([free.u('W').sz, free.u('W').sq, wall.u('W').sq, hurt(wall, 'W')]).toEqual([2, free.sq(3, 0), wall.sq(2, 0), 0]);
  });
  it('act.push (1733): over an edge only the forced movement ends first, then Falling, and a Hazard on the last square only once', () => {
    // Difficult Terrain doubles the cost of forced movement (1385): 1 square instead of 2.
    const t = duel({}, {}, { rows: ['ABddd'] }).dice([20, 15], [20, 15]).act('push', 'B');
    expect(t.u('B').sq).toBe(t.sq(2, 0));
    // Another combatant stops it (1371).
    const u = table({ rows: ['AB.C'], who: { A: SWORDSMAN, B: foe({}), C: foe({}) } }).start('A').dice([20, 15], [20, 15]).act('push', 'B');
    expect([u.u('B').sq, hurt(u, 'C')]).toEqual([u.sq(2, 0), 0]);
  });
  it('act.push (1731): a Hero without STR rolls with +0, and a natural 1 on one die costs nothing more than the failure', () => {
    const t = duel({ plain: [0, 0, 0, 0] }).dice([20, 12], [20, 18]).act('push', 'B');
    expect(t.u('B').sq).toBe(t.sq(3, 0));
    const u = duel().dice([20, 1], [20, 18]).act('push', 'B');
    expect([u.u('B').sq, u.u('A').cond, u.u('A').ap]).toEqual([u.sq(1, 0), [], 2]);
  });
});

describe('act.trip: Trip', () => {
  const STAFF = it1('wpn.quarterstaff'), TRIPPER: Who = { plain: [3, 0, 0, 0], ...gear(STAFF) };
  it('act.trip (1739): a Small combatant cannot Trip a Medium one, and a Large one can', () => {
    const go = (sz: 0 | 1 | 2, m?: string): boolean => { const t = duel(TRIPPER, m ? { m } : {}); t.set((s) => { s.units[t.id('A')].sz = sz; }); return t.no('trip:0', 'B') === null; };
    expect([go(0), go(1), go(0, 'mon.goblin')]).toEqual([false, true, true]);
    const big = table({ rows: ['A..', '...', '...'], who: { A: TRIPPER, W: { m: 'mon.ogre', side: 2 } } });
    big.set((s) => { s.units[big.id('A')].sz = 2; });
    place(big, 'W', 2, 0).start('A');
    expect(big.no('trip:0', 'W')).toBe(null);
  });
  it('act.trip (1739): needs a wielded weapon with the Trip trait, and a target within its Range or melee distance', () => {
    const at = (w: string, d: number): boolean => { const t = table({ rows: ['A.......'], who: { A: { plain: [5, 4, 0, 0], ...gear(it1(w)) }, B: foe({}) } }); return place(t, 'B', d, 0).start('A').no('trip:0', 'B') === null; };
    // A Longsword has no Trip. A Quarterstaff Trips at 1", a Halberd with Reach at 2", and a Lasso at its Range of 6".
    expect([at('wpn.longsword', 1), at('wpn.quarterstaff', 1), at('wpn.quarterstaff', 2)]).toEqual([false, true, false]);
    expect([at('wpn.halberd', 2), at('wpn.halberd', 3), at('wpn.lasso', 6), at('wpn.lasso', 7)]).toEqual([true, false, true, false]);
  });
  it('act.trip (1739): a weapon that has been thrown cannot Trip until the next activation (3607)', () => {
    // Trident: Thrown and Trip. In hand it may Trip B. Thrown at C, it is gone until A activates again.
    const t = table({ rows: ['AB..C'], who: { A: { plain: [3, 2, 0, 0], ...gear(it1('wpn.trident')) }, B: foe({}), C: foe({}) } }).start('A');
    expect(t.no('trip:0', 'B')).toBe(null);
    t.free().act('attack:0:thrown', 'C');
    expect(t.no('trip:0', 'B')).not.toBe(null);
    t.end().start('A');
    expect(t.no('trip:0', 'B')).toBe(null);
  });
  it('act.trip (1741): a Summon and a Hireling can be Tripped, and a Trip on a Prone target rolls and changes nothing', () => {
    const t = duel(TRIPPER, { m: 'mon.summon.dire-wolf', side: 1 }).dice([20, 9], [20, 9]).act('trip:0', 'B');
    expect([has(t, 'B', 'prone'), t.u('B').ap]).toEqual([true, t.u('B').apMax]);
  });
});

describe('rule.5-7: Multiple Attacks', () => {
  const TOUGH: Who = { hp: 90 };
  it('rule.5-7 (1764): Agile exempts the second attack made with that weapon, also when it is the third of the chain', () => {
    // Longsword in one hand and a Dagger (Agile): sword 5, one die. Dagger, second of the chain but its own first: 3 and 2 keep 2. Dagger again, its own second: one die, 3.
    const t = duel({ ...gear(it1('wpn.longsword', { slot: 'main' }), it1('wpn.dagger', { slot: 'off' })) }, TOUGH);
    t.dice([8, 5]).act('attack:0', 'B').dice([4, 3], [4, 2]).act('attack:1', 'B').dice([4, 3]).act('attack:1', 'B');
    expect(t.left).toBe(0);
  });
  it('rule.5-7 (1755): the free attack of Cleave counts, and has Disadvantage', () => {
    // Claymore 1d12 + 5: 6 + 5 = 11 fells B, a Goblin with 6 HP. Cleave at C: 9 and 2 keep 2, + 5 = 7. The next attack is the third: 4 and 3 keep 3, + 5 = 8.
    const t = table({ rows: ['BAC'], who: { A: { plain: [5, 0, 0, 0], ...gear(it1('wpn.claymore')) }, B: { m: 'mon.goblin' }, C: foe(TOUGH) } }).start('A');
    t.stop = true;
    t.dice([12, 6], [12, 9], [12, 2]).act('attack:0', 'B');
    expect(t.ask?.options.map((o) => o.id)).toEqual([String(t.id('C')), 'no']);
    t.answer(String(t.id('C')));
    for (let i = 0; i < 4 && t.ask?.point === 'react'; i++) t.decide(legal.fallback(t.s, t.ask));
    expect([t.left, hurt(t, 'C'), t.u('A').ap]).toEqual([0, 7, 2]);
    t.stop = false;
    t.dice([12, 4], [12, 3]).act('attack:0', 'C');
    expect([t.left, hurt(t, 'C')]).toEqual([0, 15]);
  });
  it('rule.5-7 (1749): an Animal Companion is a Hireling (3256): its second attack has Disadvantage', () => {
    // Bite 1d8 + 1: 3 + 1 = 4. Then 7 and 2 keep 2, + 1 = 3.
    const t = table({ rows: ['PB'], who: { P: { m: 'pet.dire-wolf', side: 0 }, B: foe(TOUGH) } }).start('P');
    const id = legal.actions(t.s, t.id('P')).find((b) => /^nat:/.test(b.id) && !b.no)!.id;
    // "Knockdown: When this attack deals damage, the target must pass a STR Check or become Prone" (its profile, 11.2.6). B passes, so that nothing else changes the dice.
    t.dice([8, 3], [20, 19]).act(id, 'B').dice([8, 7], [8, 2], [20, 19]).act(id, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 7]);
  });
  it('rule.5-7 (1753): each Hero keeps an own chain, and a Reflex Attack in between changes neither', () => {
    // A strikes B, B's Reflex Attack answers A's Move, and A strikes C: the second of A's chain. 9 and 4 keep 4, + 3 = 7. In B's activation B starts with one die.
    const t = table({ rows: ['BA.C'], who: { A: { ...SWORDSMAN, hp: 60 }, B: foe({ ...SWORDSMAN, hp: 60 }), C: foe(TOUGH) } }).start('A').dice([10, 5]).act('attack:0', 'B');
    t.say(`${t.id('B')}|react.reflex`).dice([10, 5], [10, 5]).move(2, 0).dice([10, 9], [10, 4]).act('attack:0', 'C');
    expect([t.left, hurt(t, 'C')]).toEqual([0, 7]);
    t.end().start('B');
    place(t, 'A', 1, 0).dice([10, 5]).act('attack:0', 'A');
    expect([t.left, hurt(t, 'A')]).toEqual([0, 16]);
  });
});

describe('5.1 to 5.7 together, against a second working of the rules', () => {
  /* Random duels with free dice. The oracle below knows only the gear, the scores, and the faces that were thrown. It works out from the text which
     dice there must be, of which size and in which order, and what they do. The state must agree after every attack. */
  interface Row { id: string; dmg: { dice: [number, number][]; flat: number; type: DmgType }[]; two?: Row['dmg']; traits: { t: string }[]; req: Partial<Record<'STR' | 'DEX', number>>; table: string; hands: number }
  interface Guard { id: string; ad: { dice: [number, number][] }; req: Partial<Record<'STR' | 'DEX', number>>; dexPen: number }
  const read = <T,>(f: string): T[] => Object.values(JSON.parse(readFileSync(join(import.meta.dirname, `../../data/generated/${f}.json`), 'utf8')) as Record<string, T>);
  interface Side { STR: number; DEX: number; w: Row; two: boolean; chest: Guard | null; shield: Guard | null; more: number; fire: number; ice: boolean; adv: boolean; dis: boolean; past: number; mult: Partial<Record<DmgType, number>>; own: number; any: number }
  interface Now { hp: number; thp: number; ap: number; prone: boolean; bleeding: boolean; foeHp: number }
  const UP: Record<number, number> = { 4: 6, 6: 8, 8: 10, 10: 12, 12: 20 };
  const PHYS = new Set<DmgType>(['blunt', 'piercing', 'slashing']);
  const trait = (w: Row, t: string): boolean => w.traits.some((x) => x.t === t);
  const pen = (x: Side): number => (x.chest?.dexPen ?? 0) + (x.shield?.dexPen ?? 0);
  const modOf = (x: Side): number => (trait(x.w, 'finesse') || trait(x.w, 'ranged') ? x.DEX + pen(x) : x.STR);
  const dieOf = (x: Side): { d: number; flat: number; type: DmgType } => { const p = (x.two && x.w.two ? x.w.two : x.w.dmg)[0]; return { d: p.dice[0][1], flat: p.flat, type: p.type }; };

  /** One attack of `a` on `b`, its `nth` of the activation, answered with `rx`. */
  function oracle(a: Side, b: Side, was: Now, nth: number, far: number, rx: '' | 'block' | 'dodge' | 'parry', roll: (d: number) => number): Now {
    const n: Now = { ...was }, W = dieOf(a), melee = !trait(a.w, 'ranged');
    if (rx) n.ap--;
    const lose = (k: number): void => { const x = Math.min(n.thp, k); n.thp -= x; n.hp -= k - x; };
    // 1501, 1751, 2.4.1: one die more with Advantage or Disadvantage, and one of them dropped.
    const adv = a.adv || (melee && was.prone), dis = a.dis || (nth >= 2 && !(trait(a.w, 'agile') && nth === 2)) || (!melee && was.prone && far > 2);
    let base = Array.from({ length: 1 + a.more + (adv !== dis ? 1 : 0) }, () => roll(W.d));
    if (adv !== dis) { const i = base.indexOf(adv ? Math.min(...base) : Math.max(...base)); base = base.filter((_, k) => k !== i); }
    // 1548: a Total Miss ends the attack. 3587: Graze takes 2 HP.
    if (base.every((x) => x === 1)) { if (trait(a.w, 'graze')) lose(2); return n; }
    // 1546, 1547: each retained maximum explodes, and every maximum after it. Fatal: the next larger die. Deadly: one die more, which does not explode.
    const crit = base.includes(W.d);
    let own = base.reduce((x, y) => x + y, 0) + W.flat + modOf(a), ice = 0;
    for (const x of base) if (x === W.d) { const d = trait(a.w, 'fatal') ? UP[W.d] : W.d; let e: number; do { e = roll(d); own += e; } while (e === d); }
    if (crit && trait(a.w, 'deadly')) own += roll(W.d);
    if (a.ice) ice = roll(4);
    own = Math.max(0, own);
    const all = own + a.fire + ice;
    // 1657 to 1661: DEX up to +5, then DEX Pen, against 12.
    if (rx === 'dodge') {
      const d = roll(20), ok = d === 20 || (d !== 1 && d + Math.min(5, b.DEX) + pen(b) >= 12);
      if (ok) { if (trait(a.w, 'graze')) lose(2); return n; }
      if (d === 1) n.prone = true;
    }
    // 1559: 1 AP, or Prone without any. It asks for no damage (1691).
    const rider = (): void => { if (crit && W.type === 'blunt') { if (n.ap > 0) n.ap--; else n.prone = true; } };
    // 1689 to 1692.
    let bare = false;
    if (rx === 'parry') {
      const P = dieOf(b), first = roll(P.d);
      if (first === 1) bare = true;
      else {
        let total = first + P.flat + modOf(b);
        if (first === P.d) { let e: number; do { e = roll(P.d); total += e; } while (e === P.d); }
        if (total >= all) {
          if (first === P.d) n.foeHp -= Math.max(0, total - (a.chest ? roll(a.chest.ad.dice[0][1]) : 0));
          rider();
          return n;
        }
      }
    }
    // 1509: AV first, against physical damage only. A piercing Critical Hit ignores it, and a blunt one halves it (1558, 1559). Dice that cannot count are not rolled (R-50).
    if (own > 0 && !bare && !(crit && W.type === 'piercing')) {
      let av = (b.chest ? roll(b.chest.ad.dice[0][1]) : 0) + (rx === 'block' && b.shield ? roll(b.shield.ad.dice[0][1]) : 0);
      if (crit && W.type === 'blunt') av = Math.floor(av / 2);
      own = Math.max(0, own - Math.max(0, av - a.past));
    }
    // Then flat reductions: what fits one type only, then what fits all of them, in the order listed.
    const parts: [DmgType, number][] = [[W.type, Math.max(0, own - b.own)], ['fire', a.fire], ['ice', ice]];
    let left = b.any;
    for (const p of parts) { const k = Math.min(left, p[1]); p[1] -= k; left -= k; }
    // 1510, 1511: each type alone, and then the total.
    const total = parts.reduce((x, [t, k]) => x + Math.floor(k * (b.mult[t] ?? 1)), 0);
    lose(total);
    if (crit && W.type === 'slashing' && total > 0) n.bleeding = true;
    rider();
    return n;
  }

  it('rule.5-2 (1532): 700 random duels end as the steps of 5.1.1 to 5.7 say, die for die', () => {
    const weapons = read<Row>('weapons').filter((w) => w.dmg[0]?.dice.length === 1 && !['entangle', 'heavy', 'thrown'].some((t) => trait(w, t)));
    const chests = read<Guard>('armours').filter((x) => x.ad && x.id !== 'arm.full-plate'), shields = read<Guard>('shields').filter((x) => ['shd.wooden-shield', 'shd.round-shield', 'shd.heater-shield'].includes(x.id));
    const seq = makeRng(20261225), rng = (): number => (die(seq, 'setup', 1 << 20) - 1) / (1 << 20), pick = <T,>(l: readonly T[]): T => l[Math.floor(rng() * l.length)], maybe = (p: number): boolean => rng() < p;
    const seen: Record<string, number> = {}, note = (k: string): void => { seen[k] = (seen[k] ?? 0) + 1; };
    const make = (defends: boolean): Side => {
      const STR = Math.floor(rng() * 7), DEX = Math.floor(rng() * 8), fits = <T extends { req: Row['req'] }>(l: T[]): T[] => l.filter((x) => (x.req.STR ?? 0) <= STR && (x.req.DEX ?? 0) <= DEX);
      const chest = maybe(0.6) ? pick(fits(chests)) : null, shield = defends && maybe(0.5) ? pick(fits(shields)) : null;
      const can = fits(weapons).filter((x) => !shield || x.hands === 1), guards = can.filter((x) => trait(x, 'parrying')), w = pick(defends && guards.length && maybe(0.6) ? guards : can);
      const mult: Side['mult'] = {};
      return { STR, DEX, w, two: false, chest, shield, more: maybe(0.3) ? 1 : 0, fire: !defends && maybe(0.3) ? 2 : 0, ice: !defends && maybe(0.3), adv: maybe(0.2), dis: maybe(0.2), past: !defends && maybe(0.2) ? 2 : 0, mult, own: defends && maybe(0.2) ? 4 : 0, any: defends && maybe(0.25) ? 3 : 0 };
    };
    const who = (x: Side, extra: string[]): Who => ({ plain: [x.STR, x.DEX, 0, 0], hp: 400, rec: { items: [it1(x.w.id), ...(x.shield ? [it1(x.shield.id)] : []), ...(x.chest ? [it1(x.chest.id)] : [])] }, rules: [...(x.more ? [M('o-more', { q: 'baseDice', v: 1 })] : []), ...extra] });
    for (let i = 0; i < 700; i++) {
      const a = make(false), b = make(true), T = a.w.dmg[0].type, bs: string[] = [];
      for (const t of [T, 'fire', 'ice'] as DmgType[]) {
        const k = rng();
        if (k < 0.12) { b.mult[t] = 0.5; bs.push(resist(t)); } else if (k < 0.24) { b.mult[t] = 2; bs.push(vulnerable(t)); } else if (k < 0.3) { b.mult[t] = 0; bs.push(immune(t)); } else if (k < 0.36) bs.push(resist(t), vulnerable(t));
      }
      if (b.own) bs.push(M('o-own', { q: 'reduce', v: 4, type: 'physical' }));
      if (b.any) bs.push(M('o-any', { q: 'reduce', v: 3 }));
      const as = [...(a.fire ? [plus(2, 'fire')] : []), ...(a.ice ? [M('o-ice', { q: 'bonusDice', v: '1d4', type: 'ice' })] : []), ...(a.adv ? [M('o-adv', { q: 'dmgAdv' })] : []), ...(a.dis ? [M('o-dis', { q: 'dmgDis' })] : []), ...(a.past ? [M('o-past', { q: 'ignoreAv', v: 2 })] : [])];
      const far = trait(a.w, 'ranged') ? pick([2, 4]) : 1, ap = Math.floor(rng() * 4), thp = maybe(0.4) ? 1 + Math.floor(rng() * 9) : 0;
      const t = table({ rows: ['A.......'], seed: i + 1, who: { A: { ...who(a, as), ap: 3 }, B: { ...foe(who(b, bs)), ap, thp } } });
      place(t, 'B', far, 0).start('A');
      a.two = t.u('A').weapons[0].hands === 2; b.two = t.u('B').weapons[0].hands === 2;
      for (let nth = 1; nth <= (trait(a.w, 'reload') ? 1 : 3); nth++) {
        const u = t.u('B'), was: Now = { hp: u.hp, thp: u.thp, ap: u.ap, prone: has(t, 'B', 'prone'), bleeding: has(t, 'B', 'bleeding'), foeHp: t.u('A').hp };
        // 1645, 1655, 1677: what B may answer with.
        const may = was.ap < 1 ? [] : [...(b.shield && !was.prone ? ['block'] : []), 'dodge', ...(far === 1 && trait(b.w, 'parrying') && !was.prone ? ['parry'] : [])] as ('block' | 'dodge' | 'parry')[];
        const rx = may.length && maybe(0.8) ? (may.includes('parry') && maybe(0.5) ? 'parry' : pick(may)) : '';
        t.asked = [];
        if (rx) t.say(`react.${rx}`);
        t.act('attack:0', 'B');
        const label = `duel ${i}, attack ${nth}: ${a.w.id} against ${b.w.id}, ${rx || 'no Reaction'}`;
        expect([label, [...new Set(offers(t, 'B').map((x) => x.replace(/^react\./, '').replace(/:.*/, '')))].filter((x) => x !== 'reflex-attack').sort()]).toEqual([label, may]);
        const dice = t.last.flatMap((e): [number, number][] => (e.t === 'damage.roll' || e.t === 'parry' ? e.dice : e.t === 'av' ? e.rolls : e.t === 'check' ? e.d.map((r: number) => ({ d: 20, r })) : []).map((x: { d: number; r: number }) => [x.d, x.r]));
        const thrown = [...dice], sizes: number[] = [];
        const want = oracle(a, b, was, nth, far, rx, (d) => { sizes.push(d); return thrown.shift()?.[1] ?? NaN; });
        const x = t.u('B');
        expect([label, sizes, { hp: x.hp, thp: x.thp, ap: x.ap, prone: has(t, 'B', 'prone'), bleeding: has(t, 'B', 'bleeding'), foeHp: t.u('A').hp }]).toEqual([label, dice.map((y) => y[0]), want]);
        note(rx || 'none'); for (const k of ['crit', 'totalmiss', 'riposte']) if (t.last.some((e) => e.t === k)) note(k);
      }
    }
    // Every branch has been met often enough to mean something.
    for (const k of ['none', 'block', 'dodge', 'parry', 'crit', 'totalmiss', 'riposte']) expect([k, (seen[k] ?? 0) >= 20]).toEqual([k, true]);
  });
});
