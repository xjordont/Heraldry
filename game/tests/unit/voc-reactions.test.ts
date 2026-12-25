// Reaction windows, commitments, Reactions to Powers and abilities, triggers that wait for the end of a Source, and secret choices.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { openSrc } from '../../src/engine/flow.ts';
import type { Op, PowerSpec, ReactSpec, RuleSpec, TargetSpec, Trigger } from '../../src/engine/types.ts';

const ID = 'fx.voc-reactions.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
/** A Reaction called `name`: `say(name)` takes it. */
const react = (name: string, spec: Omit<ReactSpec, 'id' | 'cost'> & { cost?: ReactSpec['cost'] }, more: RuleSpec = {}): string => rule(name, { ...more, reacts: [{ id: 'r', name, cost: { ap: 1 }, ...spec }] });
const when = (name: string, ...on: Trigger[]): string => rule(name, { on });
/** A printed Power, for its costs and its tradition, with the program of a test. */
type Printed = Omit<PowerSpec, 'id'>;
const power = (id: string, spec: Printed): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: Op[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], ANY: TargetSpec[] = [{ t: 'unit', who: 'any', range: 24 }];
type Ab = [number, number, number, number];
const hero = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [3, 0, 0, 0]): Who => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
/** 9 AP, 9 NRG, and the abilities you give. */
const mage = (powers: string[], x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0], lvl = 9): Who => ({ plain: ab, ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const foe = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [0, 0, 0, 0]): Who => hero({ side: 1, hp: 60, luck: 0, ...x }, items, ab);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; u.luck = 0; } });
const lost = (t: Table, who: string): number => t.evs('hploss').filter((e) => e.u === t.id(who)).reduce((n, e) => n + Number(e.n), 0);
const has = (t: Table, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r.startsWith(r));
const cond = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const took = (t: Table, name: string): number => t.evs('react').filter((e) => e.name === name).length;
/** How often a question offered that Reaction. */
const offered = (t: Table, name: string): number => t.asked.filter((x) => x.options.some((o) => o.label === name)).length;
/** Every Reaction offered to somebody in the open question. */
const list = (t: Table): string[] => (t.ask?.point === 'react' ? t.ask.options.map((o) => o.label) : []);
const bad = (spec: object): (() => unknown) => () => C.addRule(`${ID}bad${Math.random()}`, 'x', { reacts: [{ id: 'r', cost: { ap: 1 }, ...spec } as ReactSpec] });
const badOp = (op: object, at: Trigger['at'] = 'actStart'): (() => unknown) => () => C.addRule(`${ID}bad${Math.random()}`, 'x', { on: [{ at, do: [op as Op] }] });

const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', BALL2 = 'pow.arcane.fireball', PULSE = 'pow.arcane.shield-pulse', AEGIS = 'pow.arcane.arcane-aegis', SHELTER = 'pow.druidic.storm-shelter', REVERSAL = 'pow.psychic.psychic-reversal', LASH = 'pow.sorcery.gravity-lash', BALL = 'pow.arcane.arcane-salvo', GUARD = 'pow.divine.divine-guard', BREAK = 'pow.arcane.absolute-spellbreak', NOVA = 'pow.arcane.chain-lightning', CENSURE = 'pow.divine.censure', MIRACLE = 'pow.divine.miraculous-intercession';

beforeAll(async () => {
  await ready();
  rule('full', { mods: [{ q: 'nrgMax', v: 9 }] });
  power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
  for (const p of [BALL, BALL2]) power(p, { target: [{ t: 'area', shape: { burst: 2 }, range: 24 }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] });
});

describe('what a Reaction does to its Source', () => {
  it('gen.intercessor (2665, heroes.36): the Power strikes whoever took its target\'s place, for 2 less', () => {
    const r = react('Intercessor', { on: 'redirect', protects: 'choose', who: 'ally', if: 'dist(self, tgt) <= 2', effect: { k: 'redirect', to: 'self', legal: true }, do: [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'reduce', v: 2 }] }, until: 'source' }] });
    const t = put(['A...B', '....C'], { A: mage([BOLT]), B: foe(), C: foe({ rules: [r] }) }).start('A').say('Intercessor').dice([20, 15], [6, 5]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'B'), lost(t, 'C'), t.u('C').ap, has(t, 'C', r)]).toEqual([0, 3, 8, true]);
    expect(t.u('C').rules.some((x) => x.r !== r)).toBe(false);
    // An ability, too.
    const jab = kit('Jab', FOE, { op: 'damage', to: 'tgt', roll: '5', type: 'fire' });
    const j = put(['A...B', '....C'], { A: hero({ rules: [jab] }), B: foe(), C: foe({ rules: [r] }) }).start('A').say('Intercessor').act(go('Jab'), 'B');
    expect([lost(j, 'B'), lost(j, 'C')]).toEqual([0, 3]);
  });
  it('gen.intercessor (2665, heroes.36): never for an Area of Effect, nor out of reach, nor for somebody who is a target already', () => {
    const r = `${ID}Intercessor`;
    const area = put(['A...B', '....C'], { A: mage([BALL]), B: foe(), C: foe({ rules: [r] }) }).start('A').dice([20, 15], [6, 4]).act(`power:${BALL}`, { at: [4, 0] });
    expect([lost(area, 'B') > 0, took(area, 'Intercessor')]).toEqual([true, 0]);
    // C stands two squares from A, out of the reach of a Longsword.
    const far = put(['ABC'], { A: hero(), B: foe(), C: foe({ rules: [r] }) }).start('A').say('Intercessor').dice([10, 5]).act('attack:0', 'B');
    expect([lost(far, 'B'), lost(far, 'C'), took(far, 'Intercessor')]).toEqual([8, 0, 0]);
  });
  it('scr.arcane.t2.scroll-of-misty-step (4527, consumables.39): a target that a Reaction took out of range is not affected, and the cost is spent', () => {
    const step = react('Misty Step', { on: 'declare', protects: 'self', do: [{ op: 'teleport', who: 'self', d: 8 }] });
    power(DART, { target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const cast = (to: number): Table => { const t = put(['A....B..............'], { A: mage([DART]), B: foe({ rules: [step] }) }).start('A').say('Misty Step', String(to)); return t.dice([20, 15], ...(to > 6 ? [] : [[6, 5] as [number, number]])).act(`power:${DART}`, 'B'); };
    const t = cast(13), near = cast(6);
    expect([t.u('B').sq, lost(t, 'B'), t.u('A').ap]).toEqual([13, 0, 8]);
    expect([near.u('B').sq, lost(near, 'B')]).toEqual([6, 5]);
  });
  it('pow.arcane.shield-pulse (5593, powers-1.8, 2.14): less damage first, and +1 AV once, after that', () => {
    power(PULSE, { react: { on: 'declare', protects: 'self', if: 'atk.damaging', effect: { k: 'reduce', roll: '1d6 + INT' }, do: [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'av', v: 1 }] }, until: 'roundEnd' }] }, do: [] });
    const t = put(['AB'], { A: hero(), B: { ...mage([PULSE], { side: 1, hp: 60 }, [0, 0, 2, 0]), luck: 0 } }).start('A').say('Shield Pulse');
    // 5 + 3 slashing, less 4 + 2. The AV that it brings has no part in that.
    t.dice([20, 12], [10, 5], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('B').rules.filter((x) => x.r.includes('shield-pulse')).length]).toEqual([2, 1]);
    // The next attack meets the 1 AV.
    t.dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(2 + 7);
  });
  it('pow.psychic.psychic-reversal (7491, powers-2.14): the attacker suffers what was stopped, at most 12, and nothing after a Total Miss', () => {
    power(REVERSAL, { react: { on: 'declare', protects: 'choose', who: 'allyOrSelf', if: 'atk.damaging && dist(self, tgt) <= 12', effect: { k: 'reduce', roll: '3d6 + INT' }, do: [{ op: 'damage', to: 'by', roll: 'min(amount, 12)', type: 'psychic', if: 'amount > 0' }] }, do: [] });
    const go2 = (roll: number, ...rest: [number, number][]): Table => put(['AB...C'], { A: hero(), B: foe(), C: mage([REVERSAL], { side: 1 }) }).start('A').say('Psychic Reversal').dice([20, 12], [10, roll], ...rest).act('attack:0', 'B');
    const t = go2(5, [6, 1], [6, 2], [6, 1]);
    expect([lost(t, 'B'), lost(t, 'A')]).toEqual([4, 4]);
    // 9 + 3 = 12 against 18: all of it, and no more comes back than was stopped.
    const all = go2(9, [6, 6], [6, 6], [6, 6]);
    expect([lost(all, 'B'), lost(all, 'A')]).toEqual([0, 12]);
    const miss = go2(1);
    expect([lost(miss, 'B'), lost(miss, 'A')]).toEqual([0, 0]);
  });
  it('pow.druidic.storm-shelter (7078, powers-2.15): every ally near the point gets the whole of one roll, and nobody else', () => {
    power(SHELTER, { react: { on: 'resolve', if: 'atk.area && atk.damaging', protects: 'none', target: [{ t: 'point', range: 12 }], effect: { k: 'reduce', roll: '2d8 + SPI', for: 'area', who: 'allies(point, 6)' } }, do: [] });
    const t = put(['A........B...........', '.........C..D........', 'M....................'], { A: mage([BALL2]), B: foe(), C: foe(), D: foe(), M: { ...mage([SHELTER], { side: 1 }), luck: 0 } }).start('A').say('Storm Shelter').dice([20, 15], [20, 12], [6, 5], [8, 2], [8, 1]);
    // The point is chosen with the Reaction: C is 6" from it, and D is not.
    t.stop = true;
    t.act(`power:${BALL2}`, { at: [10, 1] });
    t.answer(t.ask!.options.find((o) => o.label === 'Storm Shelter')!.id);
    expect(t.ask!.domain).toBe('sel');
    t.decide({ n: t.ask!.n, act: { k: 'sel', sel: [{ sq: [t.sq(4, 0)] }] } as never });
    while (t.ask?.point === 'react') t.answer('no');
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([2, 2, 5]);
  });
  it('8.2 (5319, 5327; powers-1.9): a Critical Cast adds 1 to the reduction', () => {
    const t = put(['AB'], { A: hero(), B: { ...mage([PULSE], { side: 1, hp: 60 }, [0, 0, 2, 0]), luck: 0 } }).start('A').say('Shield Pulse');
    t.dice([20, 20], [10, 9], [6, 4]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9 + 3 - 4 - 2 - 1);
  });
  it('pow.sorcery.gravity-lash (6568, powers-2.6): somebody whom nobody chose reacts before the dice, and whoever was asked is not asked again', () => {
    power(LASH, { target: ANY, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }, { op: 'damage', to: "allies(tgt, 'adj')", roll: '1d6', type: 'arcane' }] });
    const t = put(['A...B', '....C'], { A: mage([LASH]), B: foe(), C: foe() }).start('A');
    t.stop = true;
    t.dice([20, 15]).act(`power:${LASH}`, 'B');
    expect([t.ask!.point, t.ask!.u]).toEqual(['react', t.id('B')]);
    t.dice([6, 2]).answer('no');
    expect([t.ask!.point, t.ask!.u, list(t)]).toEqual(['react', t.id('C'), ['Dodge', 'No Reaction']]);
    t.dice([6, 3], [20, 18]).answer(t.ask!.options[0].id);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([2, 0]);
  });
});

describe('windows', () => {
  it('tal.fighter.no-escape (2765, classes.9): only for an enemy whose Shift leaves the reach of the one who reacts', () => {
    const r = react('No Escape', { on: 'shift', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', dis: true, noAbility: true, chain: false }] });
    const t = put(['..B..', '..A.C', '.....'], { A: hero(), B: foe({ rules: [r] }, ['wpn.longsword'], [3, 0, 0, 0]), C: foe({ rules: [r] }) }).start('A').say('No Escape').dice([10, 5], [10, 4]).shift(1, 2);
    expect([took(t, 'No Escape'), t.evs('react').map((e) => e.u), lost(t, 'A')]).toEqual([1, [t.id('B')], 4]);
  });
  it('tal.fighter.iron-discipline (2772, classes.22): a Check after a damage roll is answered by whoever has committed before it', () => {
    const r = react('Iron Discipline', { on: ['check', 'declare'], commit: { at: 'check', if: "!e('r') && !e('rx') && same(it, self)" }, effect: { k: 'reroll' } });
    const venom = when('sting', { at: 'attackDamaged', do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] });
    const duel = (): Table => put(['AB'], { A: hero({ rules: [venom] }), B: foe({ rules: [r] }) }).start('A');
    // Committed: the failed Check is rolled again, and the AP is spent only then.
    const t = duel().say('Iron Discipline').dice([10, 5], [20, 4], [20, 15]).act('attack:0', 'B');
    expect([cond(t, 'B', 'slowed'), t.u('B').ap, t.u('B').apHeld]).toEqual([false, 8, 0]);
    // It passes at once: the AP comes back.
    const free = duel().say('Iron Discipline').dice([10, 5], [20, 14]).act('attack:0', 'B');
    expect([cond(free, 'B', 'slowed'), free.u('B').ap, free.u('B').apHeld]).toEqual([false, 9, 0]);
    // Declined before the dice: nothing is offered once the Check has failed.
    const no = duel();
    no.stop = true;
    no.dice([10, 5], [20, 4]).act('attack:0', 'B');
    expect(list(no)).toContain('Iron Discipline');
    no.answer('no');
    expect([no.ask?.point, cond(no, 'B', 'slowed'), no.u('B').ap]).toEqual(['act', true, 9]);
    // A Check without a damaging Source opens its own window, and one that passes offers nothing.
    const dust = kit('Dust', FOE, { op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    const calm = (...d: [number, number][]): Table => put(['A.B'], { A: hero({ rules: [dust] }), B: foe({ rules: [r] }) }).start('A').say('Iron Discipline').dice(...d).act(go('Dust'), 'B');
    const c = calm([20, 4], [20, 15]);
    expect([cond(c, 'B', 'slowed'), took(c, 'Iron Discipline'), c.u('B').ap]).toEqual([false, 1, 8]);
    expect(took(calm([20, 14]), 'Iron Discipline')).toBe(0);
  });
});

describe('commitments (1433, 1435)', () => {
  const OPP: Omit<ReactSpec, 'id' | 'cost'> = { on: 'declare', limit: 'round', commit: { at: 'condGained', who: 'enemy', within: 1, if: "cname == 'poisoned' || cname == 'prone' || cname == 'slowed'" }, do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', adv: true }] };
  it('tal.rogue.opportunist (2846, classes.7): committed before the dice of a damaging Source, and offered at the moment otherwise', () => {
    const r = react('Opportunist', OPP), sting = when('slow', { at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    const strong: Ab = [3, 0, 0, 0];
    // C, an ally of A, stands beside B. The attack slows B: the AP is held, then spent.
    const t = put(['AB', '.C'], { A: hero({ rules: [sting] }), B: foe(), C: hero({ rules: [r] }, ['wpn.longsword'], strong) }).start('A').say('Opportunist').dice([10, 5], [10, 2], [10, 7]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('C').ap, t.u('C').apHeld, t.evs('react')[0].held]).toEqual([8 + 10, 8, 0, true]);
    // No condition: the commitment is released.
    const none = put(['AB', '.C'], { A: hero(), B: foe(), C: hero({ rules: [r] }) }).start('A').say('Opportunist').dice([10, 5]).act('attack:0', 'B');
    expect([none.u('C').ap, none.u('C').apHeld, none.u('C').used[`round:${ID}Opportunist#react.r`] ?? 0]).toEqual([9, 0, 0]);
    // Throw Sand and the like deal no damage: nobody commits, and it is offered once the condition is there, for that enemy alone.
    const sand = kit('Sand', FOE, { op: 'cond', to: 'tgt', c: 'slowed' }), dirt = kit('Dirt', FOE, { op: 'cond', to: 'tgt', c: 'weakened' });
    const at = (name: string, rows = ['AB', '.C']): Table => put(rows, { A: hero({ rules: [sand, dirt] }), B: foe(), C: hero({ rules: [r] }, ['wpn.longsword'], strong) }).start('A').say('Opportunist').dice([10, 2], [10, 7]).act(go(name), 'B');
    const calm = at('Sand');
    expect([lost(calm, 'B'), calm.u('C').ap, took(calm, 'Opportunist'), calm.evs('react')[0].held]).toEqual([10, 8, 1, false]);
    // Another condition, or an enemy who is not adjacent: no offer.
    expect([took(at('Dirt'), 'Opportunist'), took(at('Sand', ['AB..', '...C']), 'Opportunist')]).toEqual([0, 0]);
  });
  it('tal.rogue.opportunist (2846, classes.7): a condition that comes from no Source, once per round', () => {
    const r = `${ID}Opportunist`;
    const t = put(['.B', '.C'], { B: foe(), C: hero({ rules: [r] }) }).say('Opportunist', 'Opportunist').dice([10, 2], [10, 7]);
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed'); }).run((g) => { addCond(g, g.s.units[t.id('B')], 'poisoned'); });
    expect([lost(t, 'B'), took(t, 'Opportunist'), t.s.srcs.length]).toEqual([10, 1, 0]);
  });
  it('tal.cleric.radiant-rebuke (2960, classes.7): an enemy who damages an ally suffers, and one who misses does not', () => {
    const r = react('Radiant Rebuke', { on: 'declare', cost: { ap: 1, nrg: 1 }, commit: { at: 'damaged', who: 'ally', if: 'enemy(self, by) && dist(self, by) <= 6' }, do: [{ op: 'damage', to: 'by', roll: '1d8 + SPI', type: 'holy' }] });
    const hit = (die: number, ...x: [number, number][]): Table => put(['AB...C'], { A: hero(), B: foe(), C: { ...mage([], { side: 1, rules: [r] }, [0, 0, 0, 2]) } }).start('A').say('Radiant Rebuke').dice([10, die], ...x).act('attack:0', 'B');
    const t = hit(5, [8, 4]), miss = hit(1);
    expect([lost(t, 'B'), lost(t, 'A'), t.u('C').ap, t.u('C').nrg]).toEqual([8, 6, 8, 8]);
    expect([lost(miss, 'A'), miss.u('C').ap, miss.u('C').nrg]).toEqual([0, 9, 9]);
    // Nobody is their own ally: C answers no attack upon C.
    const own = put(['AC'], { A: hero(), C: { ...mage([], { side: 1, rules: [r] }), luck: 0 } }).start('A').say('Radiant Rebuke').dice([10, 5]).act('attack:0', 'C');
    expect(took(own, 'Radiant Rebuke')).toBe(0);
  });
  it('tal.paladin.avenging-step (3004, classes.7): the hit that brings an ally to half their Max HP', () => {
    const r = react('Avenging Step', { on: 'declare', limit: 'round', commit: { at: 'damaged', who: 'ally', if: 'tgt.hp * 2 <= tgt.maxHp && (tgt.hp + amount) * 2 > tgt.maxHp' }, do: [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'bonusDice', v: '1d4' }] }, until: 'roundEnd' }] });
    const hit = (hp: number): Table => { const t = put(['AB...C'], { A: hero(), B: foe({ hp: 20 }), C: hero({ side: 1, rules: [r] }) }); t.set((s) => { s.units[t.id('B')].hp = hp; }); return t.start('A').say('Avenging Step').dice([10, 5]).act('attack:0', 'B'); };
    // 8 damage: 16 of 20 becomes 8, and 20 of 20 becomes 12.
    expect([hit(16).u('C').ap, hit(20).u('C').ap, hit(9).u('C').ap]).toEqual([8, 9, 9]);
  });
  it('refuses a commitment to nothing, and words that do not exist', () => {
    expect(bad({ on: 'declare', commit: 'damagd' })).toThrow(/commit/);
    expect(bad({ on: 'declare', commit: { at: 'damaged', who: 'friend' } })).toThrow(/commit.who/);
    expect(bad({ on: 'declare', commit: { at: 'damaged', withn: 3 } })).toThrow(/withn/);
    expect(bad({ on: 'declare', commit: { at: 'damaged', within: 3 } })).toThrow(/within needs who/);
    expect(bad({ on: 'declare', commit: { at: [] } })).toThrow(/waits for nothing/);
    expect(bad({ on: 'declared' })).toThrow(/on/);
    expect(bad({ on: ['declare', 'declare'] })).toThrow(/once/);
    expect(bad({})).toThrow(/window/);
    expect(bad({ on: 'declare', protect: 'self' })).toThrow(/protect/);
  });
});

describe('additions to a core Reaction (2839, 2766; classes.6)', () => {
  it('tal.rogue.evasion (2839): the Dodge for 2 AP is rolled once more when it fails, and the new result holds', () => {
    const r = rule('Evasion', { reacts: [{ id: 'r', name: 'Evasion', with: 'dodge', cost: { ap: 1 }, effect: { k: 'reroll' } }] });
    const go2 = (say: string, ...d: [number, number][]): Table => put(['AB'], { A: hero(), B: foe({ rules: [r] }) }).start('A').say(say).dice([10, 4], ...d).act('attack:0', 'B');
    const t = go2('Dodge, Evasion', [20, 5], [20, 15]);
    expect([t.u('B').ap, lost(t, 'B'), t.evs('check').length]).toEqual([7, 0, 2]);
    // One that succeeds is not rolled again, and a second failure stands.
    expect(go2('Dodge, Evasion', [20, 15]).evs('check').length).toBe(1);
    expect(lost(go2('Dodge, Evasion', [20, 5], [20, 6]), 'B')).toBeGreaterThan(0);
    // The plain Dodge costs 1 AP and is rolled once.
    const plain = go2('react.dodge', [20, 5]);
    expect([plain.u('B').ap, plain.evs('check').length]).toEqual([8, 1]);
  });
  it("tal.fighter.duelists-riposte (2766): an attack after a Parry that succeeded, and none after one that failed", () => {
    const r = rule("Duelist's Riposte", { reacts: [{ id: 'r', name: "Duelist's Riposte", with: 'parry', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', chain: false }] }] });
    const go2 = (...d: [number, number][]): Table => put(['AB'], { A: hero({ hp: 60 }), B: foe({ rules: [r] }, ['wpn.longsword'], [3, 0, 0, 0]) }).start('A').say("Duelist's Riposte").dice([10, 2], ...d).act('attack:0', 'B');
    // 2 + 3 = 5 against 6 + 3: the Parry holds, without a Riposte, and then B attacks for 4 + 3.
    const t = go2([10, 6], [10, 4]);
    expect([t.u('B').ap, lost(t, 'B'), lost(t, 'A'), t.evs('riposte').length]).toEqual([7, 0, 7, 0]);
    // The highest number explodes and brings the Riposte first, for 10 + 4 + 3.
    const rip = go2([10, 10], [10, 4], [10, 3]);
    expect([rip.evs('riposte').length, lost(rip, 'A')]).toEqual([1, 17 + 6]);
    const fail = go2([10, 1]);
    expect([fail.u('B').ap, lost(fail, 'A')]).toEqual([7, 0]);
  });
  it('refuses what a core Reaction cannot carry', () => {
    expect(bad({ with: 'dodge', on: 'declare' })).toThrow(/with/);
    expect(bad({ with: 'parry', effect: { k: 'reroll' } })).toThrow(/only a Dodge/);
    expect(bad({ with: 'reflex' })).toThrow(/with/);
  });
});

describe('what waits until the Source has resolved', () => {
  it('tal.trickster.false-double (3112, classes.16): no damage from the attack, and the Shift comes after it', () => {
    const r = react('False Double', { on: 'declare', cost: { ap: 1 }, limit: 'round', protects: 'self', if: '(atk.weapon || atk.power && atk.harmful) && atk.at(self)', effect: { k: 'reduce', roll: 'all' }, do: [{ op: 'later', do: [{ op: 'note', text: 'later' }, { op: 'shift', who: 'self', d: 2 }] }] });
    const t = put(['AB....'], { A: hero({ rules: [when('done', { at: 'attackDone', do: [{ op: 'note', text: 'done' }] })] }), B: foe({ rules: [r] }) }).start('A').say('False Double').dice([10, 9]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.evs('note').filter((e) => e.k === 'text').map((e) => e.text), t.asked.at(-1)!.domain]).toEqual([0, ['done', 'later'], 'path']);
  });
  it('tal.cleric.final-benediction (2965, classes.16, classes.18): the ally takes no other Reaction, stays at 1 HP, and the Cleric is Stunned afterwards', () => {
    const r = react('Final Benediction', { on: 'declare', cost: { ap: 1, nrg: 5 }, protects: 'choose', who: 'ally', if: 'dist(self, tgt) <= 1', bars: 'tgt', do: [{ op: 'grant', to: 'tgt', rule: { on: [{ at: 'zeroBefore', once: 'source', do: [{ op: 'survive', to: 'self', hp: 1 }] }] }, until: 'source' }, { op: 'later', do: [{ op: 'cond', to: 'self', c: 'stunned' }] }] });
    const start = (): Table => { const t = put(['AB', '.C'], { A: hero(), B: foe({ hp: 20 }), C: { ...mage([], { side: 1, rules: [r] }), luck: 0 } }); t.set((s) => { s.units[t.id('B')].hp = 5; }); return t.start('A'); };
    const t = start();
    t.stop = true;
    t.dice([10, 9]).act('attack:0', 'B');
    const both = list(t);
    expect(both.some((x) => x.includes('Dodge')) && both.some((x) => x.includes('Final Benediction'))).toBe(true);
    t.answer(t.ask!.options.find((o) => o.label === 'Final Benediction')!.id);
    // Nobody else in the party can react to it any more: B may not.
    expect(t.ask?.point).toBe('act');
    expect([t.u('B').hp, cond(t, 'C', 'stunned'), t.u('B').ap]).toEqual([1, true, 9]);
    // Once B has reacted, it is not offered (R-79).
    const no = start();
    no.stop = true;
    no.act('attack:0', 'B');
    no.answer(no.ask!.options.find((o) => o.label === 'Dodge')!.id);
    expect(list(no)).not.toContain('Final Benediction');
  });
  it('trait.goblin.nimble-escape (2305) and tal.rogue.dodge-roll (2640; heroes.34, monsters.29): a trigger with `after`', () => {
    const r = when('Nimble Escape', { at: 'damaged', if: 'atk.attack', once: 'round', after: true, do: [{ op: 'note', text: 'escape' }, { op: 'shift', who: 'self', d: 1, away: 'by' }] }), done = when('mark', { at: 'attackDone', do: [{ op: 'note', text: 'done' }] });
    const t = put(['AB....'], { A: hero({ rules: [done] }), B: foe({ rules: [r] }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect([t.evs('note').filter((e) => e.k === 'text').map((e) => e.text), t.asked.at(-1)!.domain]).toEqual([['done', 'escape'], 'path']);
    // A miss damages nobody.
    expect(put(['AB....'], { A: hero(), B: foe({ rules: [r] }) }).start('A').dice([10, 1]).act('attack:0', 'B').evs('note').some((e) => e.text === 'escape')).toBe(false);
    // Without a Source it runs at once.
    const w = when('soon', { at: 'condGained', after: true, do: [{ op: 'thp', to: 'self', n: 3 }] });
    const c = put(['B'], { B: foe({ rules: [w] }) });
    c.run((g) => { addCond(g, g.s.units[c.id('B')], 'slowed'); });
    expect(c.u('B').thp).toBe(3);
  });
  it('mon.acid-blood (7721, monsters.29): its damage is a Source of its own once the attack has resolved', () => {
    const r = when('Acid Blood', { at: 'damaged', if: 'atk.melee && atk.weapon', after: true, do: [{ op: 'damage', to: 'by', roll: '1d4', type: 'acid' }] });
    const t = put(['AB'], { A: hero(), B: foe({ rules: [r] }) }).start('A').dice([10, 5], [4, 3]).act('attack:0', 'B');
    const ids = t.evs('damage').map((e) => e.src);
    expect([lost(t, 'A'), lost(t, 'B'), ids[0] === ids[1]]).toEqual([3, 8, false]);
    expect(t.ev.findIndex((e) => e.t === 'src.end' && e.src === ids[0])).toBeGreaterThan(-1);
  });
  it('pow.druidic.natures-intercept (6979, powers-2.13) and pow.divine.divine-guard (6014, powers-1.6): +2 AV against that attack alone, then the Push', () => {
    power(GUARD, { react: { on: 'declare', protects: 'choose', who: 'ally', if: 'atk.attack && dist(self, tgt) <= 6' }, do: [{ op: 'grant', to: 'tgt', rule: { mods: [{ q: 'av', v: 2 }] }, until: 'source' }, { op: 'later', do: [{ op: 'push', to: 'by', d: 2, from: 'tgt' }] }] });
    const t = put(['....AB.', '......C'], { A: hero(), B: foe(), C: { ...mage([GUARD], { side: 1 }), luck: 0 } }).start('A').say('Divine Guard').dice([20, 15], [10, 5]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('A').sq, t.u('B').rules.length]).toEqual([5 + 3 - 2, 2, 0]);
  });
  it('refuses `after` for what is answered at once', () => {
    expect(() => when('bad1', { at: 'zeroBefore', after: true, do: [{ op: 'survive', to: 'self', hp: 1 }] })).toThrow(/after/);
    expect(badOp({ op: 'later', do: [], when: 'now' })).toThrow(/when/);
    expect(bad({ on: 'declare', effect: { k: 'reduce', roll: '1d6', who: 'allies' } })).toThrow(/who belongs to/);
    expect(bad({ on: 'declare', bars: 'tgt' })).toThrow(/bars/);
  });
});

describe('Reactions to a Power, and Reactions that are Powers', () => {
  const COUNTER: Omit<ReactSpec, 'id' | 'cost'> = { on: 'cast', limit: 'source', if: 'enemy(self, by) && dist(self, by) <= 18', do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'cancel' }] }] };
  it('tal.wizard.counterspell (3028, classes.19): a Check decides, and nobody else tries another against the same Power', () => {
    const r = react('Counterspell', { ...COUNTER }, {});
    const go2 = (...d: [number, number][]): Table => put(['A...B', '...C.', '...D.'], { A: mage([BOLT]), B: foe(), C: foe({ rules: [r] }), D: foe({ rules: [r] }) }).start('A').say('Counterspell', 'Counterspell').dice(...d).act(`power:${BOLT}`, 'B');
    const t = go2([20, 15]);
    expect([lost(t, 'B'), took(t, 'Counterspell'), t.u('A').ap, t.u('A').nrg]).toEqual([0, 1, 7, 8]);
    // It fails: the Power goes on, and D, who holds the same talent, is not asked.
    const no = go2([20, 5], [20, 15], [6, 4]);
    expect([lost(no, 'B'), took(no, 'Counterspell'), offered(no, 'Counterspell')]).toEqual([4, 1, 1]);
    // The next Power is another Source.
    const two = no.free().dice([20, 15]).say('Counterspell').act(`power:${BOLT}`, 'B');
    expect(took(two, 'Counterspell')).toBe(2);
  });
  it('pow.arcane.absolute-spellbreak (5835, powers-1.11): what the cancelled Power has really cost', () => {
    power(BREAK, { react: { on: 'cast', if: 'dist(self, by) <= 24' }, do: [{ op: 'cancel' }, { op: 'nrg', to: 'by', n: 'trig.nrg - 1', if: 'trig.tier == 3' }] });
    power(NOVA, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const go2 = (id: string): Table => put(['A...B', '...C.'], { A: mage([id]), B: foe(), C: { ...mage([BREAK], { side: 1 }), luck: 0 } }).start('A').say('Absolute Spellbreak').dice([20, 15]).act(`power:${id}`, 'B');
    const t = go2(NOVA), paid = t.evs('cast').find((e) => e.ent === NOVA)!;
    expect([C.name(NOVA).length > 0, Number(paid.tier), t.u('A').nrg, lost(t, 'B')]).toEqual([true, 3, 9 - 1, 0]);
    expect(Number(paid.nrg)).toBeGreaterThan(1);
    // Tier 1 gives nothing back: 1 NRG.
    expect(go2(BOLT).u('A').nrg).toBe(8);
  });
  it('pow.divine.censure (6008, powers-1.6): -3 on the Casting Check of that Power alone', () => {
    power(CENSURE, { react: { on: 'cast', if: 'enemy(self, by) && dist(self, by) <= 12' }, do: [{ op: 'grant', to: 'by', rule: { mods: [{ q: 'cast', v: -3 }] }, until: 'source' }] });
    const t = put(['A...B', '...C.'], { A: mage([BOLT]), B: foe(), C: { ...mage([CENSURE], { side: 1 }), luck: 0 } }).start('A').say('Censure').dice([20, 15], [20, 14]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'B'), t.evs('check').at(-1)!.total, t.u('A').rules.some((x) => x.r.includes('censure'))]).toEqual([0, 11, false]);
  });
  it('pow.arcane.arcane-aegis (5720, powers-1.5): the Empower is chosen with the Reaction and comes after the reduction', () => {
    power(AEGIS, { react: { on: 'declare', protects: 'self', if: 'atk.damaging', effect: { k: 'reduce', roll: '1d8 + INT' } }, do: [], emp: [{ nrg: 1, label: 'Empower: +1 AV', do: [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'av', v: 1 }] }, until: 'roundEnd' }] }] });
    const go2 = (say: string, nrg = 9): Table => { const t = put(['AB'], { A: hero(), B: { ...mage([AEGIS], { side: 1, hp: 60 }), luck: 0 } }); t.set((s) => { s.units[t.id('B')].nrg = nrg; }); return t.start('A').say(say).dice([20, 15], [10, 5], [8, 3]).act('attack:0', 'B'); };
    const t = go2('Empower: +1 AV'), plain = go2('Arcane Aegis');
    expect([t.u('B').nrg, t.u('B').rules.some((x) => x.r.includes('arcane-aegis')), plain.u('B').nrg, plain.u('B').rules.some((x) => x.r.includes('arcane-aegis'))]).toEqual([5, true, 6, false]);
    // With 3 NRG the Empower is not offered.
    const poor = put(['AB'], { A: hero(), B: { ...mage([AEGIS], { side: 1, hp: 60 }), luck: 0 } });
    poor.set((s) => { s.units[poor.id('B')].nrg = 3; });
    poor.start('A').stop = true;
    poor.act('attack:0', 'B');
    expect(list(poor)).toEqual(['Dodge', 'Arcane Aegis', 'No Reaction']);
  });
  it('pow.divine.miraculous-intercession (6257), pow.arcane.chrono-reversal (5904), and pow.sorcery.final-reprisal (6668; powers-1.7): on 1 HP first, then the rest', () => {
    power(MIRACLE, { react: { on: 'declare', protects: 'choose', who: 'ally', if: 'atk.damaging && dist(self, tgt) <= 12', commit: 'zeroBefore' }, do: [{ op: 'survive', to: 'tgt', hp: 1, then: [{ op: 'thp', to: 'tgt', n: 12 }, { op: 'teleport', who: 'tgt', d: 3 }, { op: 'cond', to: 'tgt', c: 'slowed' }] }] });
    const go2 = (hp: number): Table => { const t = put(['AB...', '.C...'], { A: hero(), B: foe({ hp: 20 }), C: { ...mage([MIRACLE], { side: 1 }), luck: 0 } }); t.set((s) => { s.units[t.id('B')].hp = hp; }); return t.start('A').say('Miraculous Intercession', '3'); };
    // The temporary HP comes after the damage: it does not soak it.
    const t = go2(5).dice([10, 6], [20, 15]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('B').sq !== 1, cond(t, 'B', 'slowed'), t.u('C').ap, t.u('C').nrg]).toEqual([1, 12, true, true, 7, 3]);
    const fine = go2(20).dice([10, 6]).act('attack:0', 'B');
    expect([fine.u('B').hp, fine.u('B').thp, fine.u('C').ap, fine.u('C').nrg]).toEqual([11, 0, 9, 9]);
    // A Casting Check that fails has spent it all, and B falls (1435).
    const late = go2(5).dice([10, 6], [20, 5], [20, 20]).act('attack:0', 'B');
    expect([late.evs('ko').length, late.u('C').ap, t.evs('ko').length]).toEqual([1, 7, 0]);
  });
  it('scr.divine.t1.scroll-of-healing-word (4569, consumables.37): the Hero whom it watches keeps their own Reaction', () => {
    const r = react('Healing Word', { on: 'declare', protects: 'watch', who: 'allyOrSelf', if: 'atk.damaging && dist(self, tgt) <= 10', commit: 'damaged', after: true, do: [{ op: 'heal', to: 'tgt', roll: '1d4' }] });
    const start = (): Table => put(['AB...', '.C...'], { A: hero(), B: foe({ hp: 20 }, ['wpn.longsword'], [3, 0, 0, 0]), C: hero({ side: 1, rules: [r] }) }).start('A');
    const t = start();
    t.stop = true;
    t.act('attack:0', 'B');
    t.answer(t.ask!.options.find((o) => o.label === 'Healing Word')!.id);
    expect(list(t)).toEqual(['Dodge', 'Parry', 'No Reaction']);
    t.dice([10, 5], [4, 2]).answer('no');
    expect([t.u('B').hp, t.u('C').ap]).toEqual([20 - 8 + 2, 8]);
    // Nobody is hurt: nothing is spent.
    const miss = start().say('Healing Word').dice([10, 1]).act('attack:0', 'B');
    expect([miss.u('B').hp, miss.u('C').ap, miss.u('C').apHeld]).toEqual([20, 9, 0]);
  });
});

describe('Reactions that nobody may use (classes.18, consumables.11, heroes.30, powers-2.38)', () => {
  const shield = ['wpn.longsword', 'shd.wooden-shield'];
  const asked = (a: Partial<Who>, b: Partial<Who>, items = shield): string[] => { const t = put(['AB'], { A: hero(a), B: foe({ ...b }, items, [3, 0, 0, 0]) }).start('A'); t.stop = true; t.act('attack:0', 'B'); return list(t); };
  it('tal.fighter.counter-attack (2624) and tal.trickster.phantom (3119): `barRx` closes them for the enemy of this attack', () => {
    expect(asked({}, {})).toEqual(['Block', 'Dodge', 'Parry', 'No Reaction']);
    expect(asked({ rules: [rule('noBlock', { mods: [{ q: 'barRx', v: 'block', if: 'atk.weapon' }] })] }, {})).toEqual(['Dodge', 'Parry', 'No Reaction']);
    const phantom = rule('phantom', { mods: [{ q: 'barRx', v: 'all', if: "cond(self, 'hidden') && atk.weapon" }] });
    expect(asked({ rules: [phantom] }, {})).toEqual(['Block', 'Dodge', 'Parry', 'No Reaction']);
    const t = put(['AB'], { A: hero({ rules: [phantom] }), B: foe({}, shield, [3, 0, 0, 0]) });
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden'); }).start('A').stop = true;
    t.act('attack:0', 'B');
    expect([list(t), lost(t, 'B') > 0 || t.evs('totalmiss').length > 0]).toEqual([[], true]);
  });
  it('tal.trickster.dazzle-strike (3111): nothing that would keep damage from anybody, and what answers afterwards stays', () => {
    const cut = react('Soak', { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '3' } }), later = react('Counter Attack', { on: 'declare', protects: 'none', after: true, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] });
    const dazzle = rule('dazzle', { mods: [{ q: 'barRx', v: 'damage', if: 'atk.weapon' }] });
    expect(asked({}, { rules: [cut, later] })).toEqual(['Block', 'Dodge', 'Parry', 'Soak', 'Counter Attack', 'No Reaction']);
    expect(asked({ rules: [dazzle] }, { rules: [cut, later] })).toEqual(['Counter Attack', 'No Reaction']);
  });
  it('con.flash-pellet (4192) and pot.gaseous-form (4250): `noUse` names single Reactions', () => {
    const flash = rule('flash', { mods: [{ q: 'noUse', v: 'block', if: 'atk.ranged && atk.weapon' }] }), gas = rule('gas', { mods: [{ q: 'noUse', v: 'block parry' }] });
    expect(asked({}, { rules: [flash] })).toEqual(['Block', 'Dodge', 'Parry', 'No Reaction']);
    expect(asked({}, { rules: [gas] })).toEqual(['Dodge', 'No Reaction']);
    const bow = put(['A...B'], { A: hero({}, ['wpn.shortbow'], [0, 2, 0, 0]), B: foe({ rules: [flash] }, shield, [3, 0, 0, 0]) }).start('A');
    bow.stop = true;
    bow.act('attack:0', 'B');
    expect(list(bow)).toEqual(['Dodge', 'No Reaction']);
  });
  it('refuses other words', () => {
    expect(() => rule('badbar', { mods: [{ q: 'barRx', v: 'dodging' }] })).toThrow(/dodging/);
  });
});
