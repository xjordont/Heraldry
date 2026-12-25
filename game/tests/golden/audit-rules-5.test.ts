// The audit of 5 to 5.7 of the rulebook, lines 1471 to 1766: what an ordinary test of combat misses. Several targets, large combatants, Summons,
// Hirelings, Monsters, Knocked Out Heroes, nested Reactions, and numbers at their limits.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { attackNo } from '../../src/engine/attack.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged } from '../../src/engine/space.ts';
import { heal } from '../../src/engine/unit.ts';
import type { DmgType, ItemInst, Mod, Op, RuleSpec } from '../../src/engine/types.ts';
import { C, invariants, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => {
  await ready();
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
    const t = table({ rows: ['HB', 'S.', '.W', '..'], who: { H: { hire: 'hire.sellsword' }, S: { m: 'mon.summon.dire-wolf', side: 0 }, W: { m: 'mon.bandit', hp: 40 }, B: foe({ hp: 40 }) } });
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
  it('rule.5-1-1 (1509): AV is spent on the primary type first, also when Advantage drops the first die', () => {
    // Frost Wyvern, 1d8 + 1 piercing and 1d6 ice, against a Prone target: 2 dropped for 7. Piercing 7 + 1 = 8, ice 3, and a reduction of 4 that fits both.
    // The source lists piercing first: 8 - 4 = 4 and 3. If ice went first, Resistant to piercing would halve 7 and leave 3 instead of 2 + 3 = 5.
    const t = acting(table({ rows: ['W..B'], who: { W: { m: 'mon.brass-golem' }, B: foe({ hp: 40, cond: { prone: true }, rules: [M('any-4', { q: 'reduce', v: 4 }), resist('blunt')] }) } }), 'W');
    place(t, 'B', 1, 0).dice([10, 2], [6, 3], [10, 8]);
    strike(t, 'W', 'mon.brass-golem.scorching-fist', 'B');
    // Brass Golem 1d10 blunt and 1d6 fire: 8 - 4 = 4, halved = 2, and 3 fire: 5.
    expect([t.left, hurt(t, 'B')]).toEqual([0, 5]);
  });
  it('rule.5-1-1 (1517): damage that Temporary HP absorbs completely still counts as damage by that enemy', () => {
    // B gets back at whoever has damaged them: the rule reads who did.
    const spite = R('spite', { acts: [{ id: 'go', name: 'Spite', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 8, if: 'damagedBy(self, tgt) > 0' }], do: [{ op: 'cond', to: 't0', c: 'slowed' }] }] });
    const t = table({ rows: ['AB'], who: { A: SWORDSMAN, B: foe({ thp: 10, rules: [spite, mark('hurt-2', 'damaged', 'self')] }) } }).start('A').dice([10, 5]).act('attack:0', 'B').end();
    expect([hurt(t, 'B'), t.u('B').thp, has(t, 'B', 'slowed')]).toEqual([0, 2, true]);
    t.start('B');
    expect(t.no(press('spite'), 'A')).toBe(null);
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
  it('rule.5-1-2 (1523): AP that is committed to one Reaction cannot pay for another', () => {
    // B has 1 AP and commits it to a Reaction that waits for damage. Before the dice, C's Reaction to the same attack strikes B: no AP is free for a Dodge against that.
    const wait = R('wait', { reacts: [{ id: 'wait', name: 'Grit', on: 'declare', cost: { ap: 1 }, if: 'same(tgt, self)', protects: 'self', commit: 'damaged', do: [{ op: 'thp', to: 'self', n: 3 }] }] });
    const jab = R('jab', { reacts: [{ id: 'jab', name: 'Jab', on: 'declare', cost: { ap: 1 }, if: 'atk.attack && ally(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee' }] }] });
    const t = table({ rows: ['ABC'], who: { A: SWORDSMAN, B: foe({ ap: 1, rules: [wait] }), C: { plain: [0, 0, 0, 0], ...gear(CLUB), rules: [jab] } } }).set((s) => { s.first = 1; }).start('A');
    t.stop = true;
    t.act('attack:0', 'B');
    const q = (): string[] => t.ask!.options.map((o) => o.id);
    while (t.ask?.point === 'react' && !q().some((x) => x.includes('a5.wait'))) t.answer('no');
    t.answer(q().find((x) => x.includes('a5.wait'))!);
    console.log(t.ask?.title, q(), JSON.stringify(t.ev.map((e) => [e.t, e.u, e.ap, e.now, e.name, e.why])));
    expect([t.u('B').ap, t.u('B').apHeld]).toEqual([1, 1]);
    while (t.ask?.point === 'react' && !q().some((x) => x.includes('a5.jab'))) t.answer('no');
    const jabs = q().find((x) => x.includes('a5.jab'));
    if (jabs) t.answer(jabs);
    expect(t.ask?.options.some((o) => o.u === t.id('B'))).toBe(false);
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
