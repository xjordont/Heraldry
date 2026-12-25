// Damage, HP loss, AV, resistance, Critical Hits, bonus dice, healing, and the Source that damage belongs to.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, attach, coat, heal } from '../../src/engine/unit.ts';
import { preview } from '../../src/engine/preview.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import type { ActSpec, Mod, Op, PowerSpec, RuleSpec, TargetSpec, Trigger } from '../../src/engine/types.ts';

const ID = 'fx.voc-damage.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const mods = (name: string, ...m: Mod[]): string => rule(name, { mods: m });
const on = (name: string, ...t: Trigger[]): string => rule(name, { on: t });
/** The rule of a printed entry, as this file has it. */
const own = (id: string, spec: RuleSpec): string => { C.addRule(id, id, spec); return id; };
const power = (id: string, spec: Omit<PowerSpec, 'id'>): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, x: Partial<ActSpec>, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...x, do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], ALLY: TargetSpec[] = [{ t: 'unit', who: 'allyOrSelf', range: 24, n: 3, upTo: true }];
type Ab = [number, number, number, number];
const hero = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [3, 0, 0, 0]): Who => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
const mage = (powers: string[], x: Partial<Who> = {}, lvl = 9): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const give = (t: Table, who: string, r: string, by = who): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(by), { t: 'roundEnd', r: t.s.round }); });
const hp = (t: Table, who: string): number => t.u(who).hp;
/** HP that the last blow took. */
const hurt = (t: Table, who: string): number => Number(t.evs('hploss').filter((e) => e.u === t.id(who)).at(-1)?.n ?? 0);
const cond = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const button = (t: Table, id: string) => legal.actions(t.s, t.s.ask!.u).find((x) => x.id === id);
/** Tells that a trigger ran: temporary HP for its holder. */
const flagged = (n = 5): Op[] => [{ op: 'thp', to: 'self', n }];

const BOLT = 'pow.arcane.arcane-bolt', SALVO = 'pow.arcane.arcane-salvo', PULSE = 'pow.psychic.telekinetic-push', CHAOS = 'pow.sorcery.chaos-bolt', RIVER = 'pow.druidic.river-surge', TOUCH = 'pow.druidic.verdant-touch', GROWTH = 'pow.druidic.spike-growth';

beforeAll(async () => {
  await ready('poison-1');
  mods('full', { q: 'nrgMax', v: 9 });
  power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '2d6', type: 'arcane' }] });
  power(SALVO, { target: [{ t: 'unit', who: 'enemy', range: 24, n: 2, upTo: true }], do: [{ op: 'damage', to: 'targets', roll: '1d6', type: 'arcane' }] });
  power(PULSE, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'psychic' }, { op: 'push', to: 'tgt', d: 1 }] });
  power(RIVER, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'ice' }] });
  power(CHAOS, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'fire' }] });
  power(TOUCH, { target: ALLY, do: [{ op: 'heal', to: 'targets', roll: '1d6' }] });
});

/** The dice of a Casting Check that succeeds. */
const CAST: [number, number] = [20, 15];

describe('what a Critical Hit brings', () => {
  const crit = (rules: string[], a: string[] = [], items?: string[]): Table => put(['AB......'], { A: hero({ rules: a }, items), B: foe({ rules }) }).start('A');
  it('sa.stalwart (7762) [monsters.6]: no Bleeding and nothing that waits for a melee Critical Hit, but the exploding die counts', () => {
    const stalwart = mods('stalwart', { q: 'defNoRider', v: 'all', if: 'atk.melee' }), when = on('whenCrit', { at: 'attackCrit', do: flagged() });
    const t = crit([stalwart], [when]).dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect([hurt(t, 'B'), cond(t, 'B', 'bleeding'), t.u('A').thp]).toEqual([17, false, 0]);
    // Without it, both happen.
    const x = crit([], [when]).dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect([hurt(x, 'B'), cond(x, 'B', 'bleeding'), x.u('A').thp]).toEqual([17, true, 5]);
  });
  it('sa.stalwart (7762): a ranged Critical Hit is none of its business', () => {
    const stalwart = mods('stalwart', { q: 'defNoRider', v: 'all', if: 'atk.melee' });
    const shot = (rules: string[], av: number): Table => put(['A...B...'], { A: hero({}, ['wpn.shortbow'], [0, 2, 0, 0]), B: foe({ rules, av }) }).start('A').dice([6, 6], [6, 2]).act('attack:0', 'B');
    // Piercing: the universal rider ignores the AV.
    expect(hurt(shot([stalwart], 5), 'B')).toBe(10);
    expect(hurt(shot([mods('stalwartAll', { q: 'defNoRider', v: 'all' })], 5), 'B')).toBe(5);
  });
  it('itm.gravebell-gorget (4834) [gear.24]: the first Critical Hit of an enemy each round has no universal rider, and its other effects apply', () => {
    const gorget = mods('gorget', { q: 'defNoRider', once: 'round', if: 'enemy(self, by)' }), when = on('whenCrit', { at: 'attackCrit', do: flagged() });
    const t = crit([gorget], [when]).dice([10, 3]).act('attack:0', 'B');
    // An ordinary hit does not use it.
    t.dice([10, 10], [10, 10], [10, 1]).act('attack:0', 'B');
    expect([cond(t, 'B', 'bleeding'), t.u('A').thp]).toEqual([false, 5]);
    t.dice([10, 10], [10, 10], [10, 1]).act('attack:0', 'B');
    expect(cond(t, 'B', 'bleeding')).toBe(true);
  });
  it('mon.orc.savage-critical (7965) [monsters.39]: one extra base damage die, on a melee Critical Hit only', () => {
    const savage = on('savage', { at: 'attackRolled', if: "atk.crit && atk.melee", do: [{ op: 'extra', to: 'targets', roll: 'baseDie' }] });
    const t = crit([], [savage]).dice([10, 10], [10, 4], [10, 6]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 10 + 4 + 3 + 6]);
    const x = crit([], [savage]).dice([10, 9]).act('attack:0', 'B');
    expect([x.left, hurt(x, 'B')]).toEqual([0, 12]);
  });
  it('mon.blood-ape.frenzy (8083) [monsters.39]: an additional base damage die at or below half HP is a mod of the attack', () => {
    const frenzy = mods('frenzy', { q: 'baseDice', v: 1, if: 'atk.attack && self.bloodied' });
    const t = put(['AB......'], { A: hero({ rules: [frenzy], hp: 10 }), B: foe() }).start('A').dice([10, 4], [10, 5]).act('attack:0', 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 12]);
    const x = put(['AB......'], { A: hero({ rules: [frenzy], hp: 11 }), B: foe() }).start('A').dice([10, 4]).act('attack:0', 'B');
    expect([x.left, hurt(x, 'B')]).toEqual([0, 7]);
  });
});

describe('dice of a damage roll', () => {
  it('tal.wizard.overchannel (3040) [classes.29]: each die that shows 1 or 2 is rolled again once', () => {
    const over = mods('overchannel', { q: 'rerollLow', v: 2, if: 'atk.power' });
    const t = put(['A...B...'], { A: mage([BOLT], { rules: [over] }), B: foe() }).start('A').dice(CAST, [6, 1], [6, 2], [6, 1], [6, 5]).act(`power:${BOLT}`, 'B');
    // The new results stay, a 1 as well.
    expect([t.left, hurt(t, 'B')]).toEqual([0, 6]);
    const x = put(['A...B...'], { A: mage([BOLT], { rules: [over] }), B: foe() }).start('A').dice(CAST, [6, 3], [6, 4]).act(`power:${BOLT}`, 'B');
    expect([x.left, hurt(x, 'B')]).toEqual([0, 7]);
  });
  it('tal.wizard.overchannel (3040): the bonus dice too, and not the dice of an attack', () => {
    const over = mods('overchannel', { q: 'rerollLow', v: 2, if: 'atk.power' }), more = mods('moreFire', { q: 'bonusDice', v: '1d4', type: 'fire' });
    const t = put(['A...B...'], { A: mage([BOLT], { rules: [over, more] }), B: foe() }).start('A').dice(CAST, [6, 3], [6, 4], [4, 2], [4, 4]).act(`power:${BOLT}`, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 11]);
    const x = put(['AB......'], { A: hero({ rules: [over] }), B: foe() }).start('A').dice([10, 2]).act('attack:0', 'B');
    expect([x.left, hurt(x, 'B')]).toEqual([0, 5]);
  });
  it('tal.psion.psychic-overload (3078), tal.sorcerer.volatile-gift (3149) [classes.31]: a die that matches the first listed base damage die of the Power', () => {
    const surge = on('overload', { at: 'attackRolled', if: 'atk.power', once: 'round', do: [{ op: 'extra', to: 'targets', roll: 'baseDie' }] });
    const t = put(['A...B...'], { A: mage([PULSE], { rules: [surge] }), B: foe() }).start('A').dice(CAST, [8, 3], [8, 5]).act(`power:${PULSE}`, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8]);
    t.dice(CAST, [8, 3]).act(`power:${PULSE}`, 'B');
    expect([t.left, hurt(t, 'B')]).toEqual([0, 3]);
  });
  it('pow.druidic.weather-shift-downpour (6963) [powers-2.17]: fire damage rolls are reduced by 1d6, to a minimum of 0', () => {
    const wet = mods('downpour', { q: 'dmg', v: '-1d6', type: 'fire', if: "atk.hasType('fire')" });
    const cast = (p: string, ...d: [number, number][]): Table => { const t = put(['A...B...'], { A: mage([CHAOS, BOLT], { rules: [wet] }), B: foe() }).start('A').dice(CAST, ...d).act(`power:${p}`, 'B'); expect(t.left).toBe(0); return t; };
    expect(hurt(cast(CHAOS, [8, 5], [6, 2]), 'B')).toBe(3);
    expect(hurt(cast(CHAOS, [8, 2], [6, 6]), 'B')).toBe(0);
    // Another type is untouched, and no die is rolled.
    expect(hurt(cast(BOLT, [6, 2], [6, 3]), 'B')).toBe(5);
  });
  it('tal.assassin.black-formula (2890) [classes.30]: a poison die at its maximum explodes, and a 1 may be rolled again', () => {
    const formula = mods('formula', { q: 'custom', if: "e('k') == 'poisonExplodes'" }, { q: 'custom', if: "e('k') == 'poisonOnes'" });
    const duel = (rules: string[]): Table => { const t = put(['AB......'], { A: hero({ rules }, ['wpn.longsword', 'psn.t1.basic-venom']), B: foe() }).start('A'); return t.act('item:1', { o: [0] }); };
    const t = duel([formula]).dice([10, 5], [4, 1], [4, 4], [4, 4], [4, 1]).act('attack:0', 'B');
    // 5 + 3, then 1 becomes 4, explodes into 4, and that into 1, which stays.
    expect([t.left, hurt(t, 'B')]).toEqual([0, 8 + 9]);
    const x = duel([]).dice([10, 5], [4, 4]).act('attack:0', 'B');
    expect([x.left, hurt(x, 'B')]).toEqual([0, 12]);
  });
  it('tal.assassin.black-formula (2890): so do the dice of a Poisoned condition that the Assassin caused, and those of no other', () => {
    const formula = mods('formula', { q: 'custom', if: "e('k') == 'poisonExplodes'" }, { q: 'custom', if: "e('k') == 'poisonOnes'" });
    const sick = (by: string): Table => put(['A.B...C.'], { A: hero({ rules: [formula] }), B: foe(), C: hero() }).run((g) => { addCond(g, g.s.units[1], 'poisoned', { by: by === 'A' ? 0 : 2, d: 4, until: { t: 'roundEnd', r: 9 } } as never); });
    const t = sick('A').dice([4, 4], [4, 2]).start('B').end();
    expect([t.left, 60 - hp(t, 'B')]).toEqual([0, 6]);
    const x = sick('C').dice([4, 4]).start('B').end();
    expect([x.left, 60 - hp(x, 'B')]).toEqual([0, 4]);
  });
});

describe('damage that another rule adds', () => {
  const bump = (): string => mods('bump', { q: 'dmg', v: 3 }, { q: 'bonusDice', v: '1d4', type: 'fire' });
  it('tal.psion.force-blast (3074) [classes.32]: 2 psychic damage for a Push of the Power, which is no damage roll of the Power', () => {
    const blast = on('blast', { at: 'forcedEnd', who: 'enemy', if: 'atk.power && same(by, self) && amount >= 1', do: [{ op: 'damage', to: 'it', roll: '2', type: 'psychic' }] });
    const t = put(['A...B...'], { A: mage([PULSE], { rules: [blast, bump()] }), B: foe() }).start('A').dice(CAST, [8, 3], [4, 1]).act(`power:${PULSE}`, 'B');
    // 3 + 3 + 1 of the Power itself, and exactly 2 more.
    expect([t.left, 60 - hp(t, 'B')]).toEqual([0, 9]);
    // Who cannot be moved suffers nothing more.
    const x = put(['A...B...'], { A: mage([PULSE], { rules: [blast] }), B: foe({ rules: [mods('rooted', { q: 'noForced' })] }) }).start('A').dice(CAST, [8, 3]).act(`power:${PULSE}`, 'B');
    expect(60 - hp(x, 'B')).toBe(3);
  });
  it('psn.t4.grave-orchid-distillate (4419) [consumables.47]: the damage of a trigger of the attack does not set that trigger off again', () => {
    const more = on('more', { at: 'attackDamaged', do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'poison' }] }), any = on('any', { at: 'dealtDamage', do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'holy' }] });
    const t = put(['AB......'], { A: hero({ rules: [more, any, bump()] }), B: foe() }).start('A').dice([10, 5], [4, 2], [6, 6]).act('attack:0', 'B');
    // 5 + 3 + 3 + 2 of the attack, 6 poison that neither explodes nor grows, and 1 holy for the attack and 1 for the poison.
    expect([t.left, 60 - hp(t, 'B')]).toEqual([0, 13 + 6 + 2]);
  });
  it('psn.t5.grave-kings-bile (4438) [consumables.47]: 1d6 to all enemies near the target, and the coating joins the attack alone', () => {
    const bile = own('psn.t5.grave-kings-bile', { name: "Grave King's Bile", mods: [{ q: 'venom', v: '5d6', type: 'poison' }], on: [{ at: 'venomed', do: [{ op: 'damage', to: 'any(tgt, 2)', if: 'enemy(self, tgt) && tgt != it', roll: '1d6', type: 'poison' }] }] });
    const t = put(['ABC....D'], { A: hero({}, ['wpn.longsword']), B: foe(), C: foe(), D: foe() }).run((g) => { coat(g, g.s.units[0], 0, bile, 0); }).start('A');
    t.dice([10, 5], [6, 1], [6, 2], [6, 1], [6, 2], [6, 1], [6, 4]).act('attack:0', 'B');
    expect([t.left, 60 - hp(t, 'B'), 60 - hp(t, 'C'), 60 - hp(t, 'D')]).toEqual([0, 8 + 7, 4, 0]);
  });
  it('tal.paladin.holy-retribution (2996) [classes.32]: two who hurt each other for being hurt come to an end', () => {
    const thorns = on('thorns', { at: 'damaged', if: 'enemy(self, by)', do: [{ op: 'damage', to: 'by', roll: '1', type: 'holy' }] });
    const t = put(['AB......'], { A: hero({ rules: [thorns] }), B: foe({ rules: [thorns] }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect([20 - hp(t, 'A'), 60 - hp(t, 'B')]).toEqual([1, 9]);
  });
  const patch = (roll = '1d6'): string => power(GROWTH, { target: [{ t: 'area', shape: { burst: 2 }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'roundEnd', name: 'Spike Growth', rule: { name: 'Spike Growth', on: [{ at: 'enters', who: 'enemy', do: [{ op: 'damage', to: 'it', roll, type: 'piercing' }] }] } }] } as never);
  const row = ['A........B', '..........'];
  const cast = (rules: string[]): Table => put(row, { A: mage([patch()], { rules }), B: foe({ ap: 3 }) }).start('A').dice(CAST).act(`power:${GROWTH}`, { at: [4, 0] }).end().start('B');
  it('tal.druid.wild-dominion (7025), pow.druidic.spike-growth (6921) [powers-2.5]: damage of the zone of a Power is damage of that Power', () => {
    const wild = mods('wild', { q: 'dmg', v: '1d6', if: "atk.of('power') && atk.trad == 'druidic'" });
    const t = cast([wild]).dice([6, 3], [6, 5]).move(6, 0);
    expect([t.left, 60 - hp(t, 'B')]).toEqual([0, 8]);
    // A bonus of another tradition has no part in it.
    const x = cast([mods('arcanist', { q: 'dmg', v: '1d6', if: "atk.trad == 'arcane'" })]).dice([6, 3]).move(6, 0);
    expect([x.left, 60 - hp(x, 'B')]).toEqual([0, 3]);
  });
  it('pow.druidic.spike-growth (6921, 1550) [powers-2.5]: its dice explode as those of the Power do', () => {
    const t = cast([]).dice([6, 6], [6, 2]).move(6, 0);
    expect([t.left, 60 - hp(t, 'B')]).toEqual([0, 8]);
  });
});

describe('what a combatant suffers', () => {
  it('scr.divine.t3.scroll-of-divine-retribution (4617) [consumables.17]: the damage becomes 0, and the source suffers 4d6 holy damage', () => {
    const back = on('retribution', { at: 'incoming', once: 'next', do: [{ op: 'mitigate', n: 'all' }, { op: 'damage', to: 'tgt', roll: '4d6', type: 'holy' }] });
    const t = give(put(['AB......'], { A: hero({ hp: 40 }), B: foe({ av: 2 }) }), 'B', back).start('A').dice([10, 5], [6, 1], [6, 2], [6, 3], [6, 4]).act('attack:0', 'B');
    expect([t.left, hp(t, 'B'), 40 - hp(t, 'A')]).toEqual([0, 60, 10]);
    // It was the next time only.
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(60 - hp(t, 'B')).toBe(6);
  });
  it('scr.divine.t3.scroll-of-divine-retribution (4617): what AV stops was never about to be suffered', () => {
    const back = on('retribution', { at: 'incoming', once: 'next', do: [{ op: 'mitigate', n: 'all' }, { op: 'damage', to: 'tgt', roll: '4d6', type: 'holy' }] });
    const t = give(put(['AB......'], { A: hero(), B: foe({ av: 30 }) }), 'B', back).start('A').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, hp(t, 'A'), t.u('B').rules.some((x) => x.r === back)]).toEqual([0, 20, true]);
  });
  it('op mitigate: a number takes away that much', () => {
    const t = put(['AB......'], { A: hero(), B: foe({ rules: [on('soft', { at: 'incoming', do: [{ op: 'mitigate', n: 3 }] })] }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(60 - hp(t, 'B')).toBe(5);
  });
  it('pot.t2.potion-of-resistance (4230) [consumables.48]: half of the weapon and half of its coating, once', () => {
    const half = mods('halfNext', { q: 'reduce', type: 'half', once: 'next' });
    const t = give(put(['AB......'], { A: hero({}, ['wpn.longsword', 'psn.t1.basic-venom']), B: foe() }), 'B', half).start('A').act('item:1', { o: [0] });
    t.dice([10, 6], [4, 3]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(4 + 1);
    t.dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(9);
  });
  it('pot.t2.potion-of-resistance (4230, R-96) [consumables.48]: and half of what another rule adds to the attack', () => {
    const half = mods('halfNext', { q: 'reduce', type: 'half', once: 'next' }), more = on('more', { at: 'attackDamaged', do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'poison' }] });
    const t = give(put(['AB......'], { A: hero({ rules: [more] }), B: foe() }), 'B', half).start('A').dice([10, 6], [6, 5]).act('attack:0', 'B');
    expect([60 - hp(t, 'B'), t.u('B').rules.some((x) => x.r === half)]).toEqual([4 + 2, false]);
  });
  it('itm.phasing-rapier (4750) [gear.22]: AV cannot stop the DEX part, and stops the rest', () => {
    const rapier = own('itm.phasing-rapier', { mods: [{ q: 'sureDmg', v: 'self.DEX' }] });
    const stab = (av: number, die: number): number => { const t = put(['AB......'], { A: hero({}, [rapier], [0, 4, 0, 0]), B: foe({ av }) }).start('A').dice([8, die]).act('attack:0', 'B'); return hurt(t, 'B'); };
    // 1d8 + 4 against AV 0, 2, 20, and an AV that is less than the die.
    expect([stab(0, 5), stab(2, 5), stab(20, 5), stab(5, 5)]).toEqual([9, 7, 4, 4]);
    // The other weapon in the bag gets nothing.
    const t = put(['AB......'], { A: hero({}, ['wpn.dagger', rapier], [0, 4, 0, 0]), B: foe({ av: 20 }) }).start('A').dice([4, 2]).act('attack:0', 'B');
    expect(hp(t, 'B')).toBe(60);
  });
  it('bg.nomad (2434) [heroes.18]: 1 less damage or HP loss from the weather once per round', () => {
    const when = "e('what') == 'weather' || e('what') == 'terrain' || e('what') == 'hazard'";
    const nomad = mods('nomad', { q: 'reduce', v: 1, once: 'round', if: when }, { q: 'reduceLoss', v: 1, once: 'round', if: when });
    const lose = (t: Table, n: number, ent: string): number => { t.run((g) => { g.push('lose', { u: 0, n, by: -1, sid: -1, ent, why: ent }); }); return hurt(t, 'A'); };
    const t = put(['A.......'], { A: hero({ rules: [nomad] }) });
    // Another cause does not use it.
    expect([lose(t, 3, 'cond.bleeding'), lose(t, 3, 'wea.x'), lose(t, 3, 'wea.x')]).toEqual([3, 2, 3]);
    t.round();
    expect([lose(t, 3, 'wea.x'), lose(t, 3, 'wea.x')]).toEqual([2, 3]);
  });
  it('bg.nomad (2434) [heroes.18]: damage and HP loss share the one use of a round', () => {
    const when = "e('what') == 'weather' || e('what') == 'terrain' || e('what') == 'hazard'";
    const nomad = mods('nomad', { q: 'reduce', v: 1, once: 'round', if: when }, { q: 'reduceLoss', v: 1, once: 'round', if: when });
    // A wind that hurts whoever ends an activation in it: 3 ice damage, and then 3 HP lost.
    const wind = own('wea.voc-damage', { name: 'Wind', on: [{ at: 'actEnd', do: [{ op: 'damage', to: 'it', roll: '3', type: 'ice' }, { op: 'lose', to: 'it', roll: '3' }] }] });
    const out = (rules: string[]): number => { const t = put(['A.......'], { A: hero({ rules }) }).run((g) => { attach(g, g.s.units[0], wind, -1, { t: 'adventure' }); }).start('A').end(); return 20 - hp(t, 'A'); };
    expect([out([nomad]), out([])]).toEqual([5, 6]);
  });
  it('bg.performer (2482) [heroes.21]: 1 less final damage to each target of the next attack, after AV, to a minimum of 0', () => {
    const taunt = on('taunt', { at: 'dealtDamage', once: 'round', if: 'enemy(self, tgt) && dist(self, tgt) <= 6', do: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Performer', mods: [{ q: 'finalDmg', v: -1, once: 'next', if: 'atk.attack' }] } }] });
    const t = put(['AB......'], { A: hero({ rules: [taunt], hp: 40, av: 2 }), B: hero({ side: 1, hp: 60 }) }).start('A').dice([10, 2]).act('attack:0', 'B').end().start('B');
    t.dice([10, 6]).act('attack:0', 'A');
    expect(hurt(t, 'A')).toBe(9 - 2 - 1);
    t.dice([10, 6], [10, 6]).act('attack:0', 'A');
    expect(hurt(t, 'A')).toBe(7);
  });
  it('bg.performer (2482) [heroes.21]: a Sweep is one attack, and each of its targets suffers 1 less', () => {
    const less = mods('less', { q: 'finalDmg', v: -1, once: 'next', if: 'atk.attack' });
    const t = give(put(['.B......', 'A.......', '.C......'], { A: hero({}, ['wpn.greatscythe'], [5, 2, 0, 0]), B: foe(), C: foe({ av: 3 }) }), 'A', less).start('A').dice([12, 4], [12, 4]).act('attack:0', ['B', 'C'], { opts: ['sweep'] });
    // 1d12 + 1 + 5 with the lower of two dice.
    expect([hurt(t, 'B'), hurt(t, 'C'), t.u('A').rules.some((x) => x.r === less)]).toEqual([9, 6, false]);
  });
  it('bg.performer (2482, R-147) [heroes.21]: an attack that misses uses it, and a Power does not', () => {
    const less = mods('less', { q: 'finalDmg', v: -1, once: 'next', if: 'atk.attack' });
    const t = give(put(['AB......'], { A: hero({ rules: [mods('full9', { q: 'nrgMax', v: 9 })], nrg: 9, rec: { powers: [CHAOS], items: [{ e: 'wpn.longsword', q: 1 }] } } as never), B: foe() }), 'A', less).start('A');
    t.dice(CAST, [8, 5]).act(`power:${CHAOS}`, 'B');
    expect([hurt(t, 'B'), t.u('A').rules.some((x) => x.r === less)]).toEqual([5, true]);
    t.dice([10, 1]).act('attack:0', 'B').dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect([hurt(t, 'B'), t.u('A').rules.some((x) => x.r === less)]).toEqual([9, false]);
  });
  it('mon.blackfire-hound.unholy-flame (9162) [monsters.18]: neither Resistance nor Immune stops its fire, and both stop another', () => {
    const flame = mods('flame', { q: 'ignoreResist', v: 'fire' }, { q: 'ignoreImmune', v: 'fire' });
    const burn = (rules: string[], q: 'immune' | 'resist'): number => { const t = put(['A...B...'], { A: mage([CHAOS], { rules }), B: foe({ rules: [mods(`b${q}`, { q, v: 'fire' })] }) }).start('A').dice(CAST, [8, 5]).act(`power:${CHAOS}`, 'B'); return 60 - hp(t, 'B'); };
    expect([burn([flame], 'immune'), burn([flame], 'resist'), burn([], 'immune'), burn([], 'resist')]).toEqual([5, 5, 0, 2]);
    // It speaks of fire alone.
    expect(burn([mods('frost', { q: 'ignoreImmune', v: 'ice' })], 'immune')).toBe(0);
  });
  it('pow.psychic.shared-reflex (7348) [powers-2.35]: +2 AV against ranged attacks', () => {
    const r = mods('sharedReflex', { q: 'defAv', v: 2, if: 'atk.ranged' });
    const shot = put(['A...B...'], { A: hero({}, ['wpn.shortbow'], [0, 2, 0, 0]), B: foe({ rules: [r], av: 1 }) }).start('A').dice([6, 5]).act('attack:0', 'B');
    expect(hurt(shot, 'B')).toBe(7 - 3);
    const blow = put(['AB......'], { A: hero(), B: foe({ rules: [r], av: 1 }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(blow, 'B')).toBe(8 - 1);
  });
  it('pow.arcane.arcane-mark (5548) [powers-1.36]: the mark counts for its bearer when one roll strikes several, and is gone', () => {
    const mark = mods('mark', { q: 'defDmg', v: 2, type: 'arcane', once: 'next' });
    const t = give(put(['A...B...', '....C...'], { A: mage([SALVO]), B: foe(), C: foe() }), 'B', mark, 'A').start('A').dice(CAST, [6, 3]).act(`power:${SALVO}`, ['B', 'C']);
    expect([60 - hp(t, 'B'), 60 - hp(t, 'C')]).toEqual([5, 3]);
    t.dice(CAST, [6, 3]).act(`power:${SALVO}`, ['B', 'C']);
    expect([60 - hp(t, 'B'), 60 - hp(t, 'C')]).toEqual([8, 6]);
  });
  it("tal.paladin.avenging-step (3004) [classes.42]: e('was') tells who has just fallen to half", () => {
    const seen = on('avenging', { at: 'damaged', who: 'ally', within: 24, if: "e('was') * 2 > it.maxHp && it.bloodied", do: flagged(1) });
    const t = put(['AB.....C'], { A: hero({ side: 1 }), B: hero({ hp: 20 }), C: hero({ rules: [seen] }) }).start('A');
    const seenAt = (): number => t.evs('thp').filter((e) => e.u === t.id('C')).length;
    t.dice([10, 5]).act('attack:0', 'B'); expect(seenAt()).toBe(0);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B'); expect(seenAt()).toBe(1);
    t.dice([10, 1], [10, 1]).act('attack:0', 'B'); expect(seenAt()).toBe(1);
  });
});

describe('the last blow', () => {
  const blood = (): string => on('acidBlood', { at: 'damaged', if: 'atk.attack && atk.melee', do: [{ op: 'damage', to: 'by', roll: '1d4', type: 'acid' }] });
  it('sa.acid-blood (7721) [monsters.30]: the blow that defeats the Monster costs the attacker as much', () => {
    const t = put(['AB......'], { A: hero(), B: { m: 'mon.bandit', rules: [blood()], hp: 1 } }).start('A').dice([10, 8], [4, 3]).act('attack:0', 'B');
    expect([t.left, t.u('B').at, 20 - hp(t, 'A')]).toEqual([0, 'dead', 3]);
  });
  it('sa.acid-blood (7721): a shot from afar costs nothing, and neither does one that is stopped', () => {
    const t = put(['A...B...'], { A: hero({}, ['wpn.shortbow'], [0, 2, 0, 0]), B: { m: 'mon.bandit', rules: [blood()], hp: 1 } }).start('A').dice([6, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').at, hp(t, 'A')]).toEqual([0, 'dead', 20]);
    const x = put(['AB......'], { A: hero(), B: { m: 'mon.bandit', rules: [blood()], hp: 1, av: 40 } }).start('A').dice([10, 8]).act('attack:0', 'B');
    expect([x.left, hp(x, 'A')]).toEqual([0, 20]);
  });
  it('sa.acid-blood (7721): what a fallen Monster gives to others is over', () => {
    const aid = on('avenge', { at: 'damaged', who: 'ally', do: [{ op: 'damage', to: 'by', roll: '5', type: 'holy' }] });
    const t = put(['ABC.....'], { A: hero(), B: { m: 'mon.bandit', rules: [aid], hp: 1 }, C: { m: 'mon.bandit', hp: 1 } }).start('A');
    t.dice([10, 8]).act('attack:0', 'B');
    t.move(1, 0).dice([10, 8], [10, 8]).act('attack:0', 'C');
    expect([t.u('C').at, hp(t, 'A')]).toEqual(['dead', 20]);
  });
});

describe('0 HP, and what keeps somebody from it or there', () => {
  const steady = (): string => on('steady', { at: 'zeroBefore', do: [{ op: 'survive', to: 'self', hp: 1 }] });
  it('scr.arcane.t3.scroll-of-power-word-kill (4547) [consumables.20]: a loss that cannot be prevented passes by whatever would leave 1 HP', () => {
    const word = kit('kill', { target: FOE }, { op: 'lose', to: 'tgt', roll: 'tgt.hp + tgt.thp', sure: true }), drain = kit('drain', { target: FOE }, { op: 'lose', to: 'tgt', roll: 'tgt.hp + tgt.thp' });
    const cast = (name: string): number => hp(put(['A...B...'], { A: hero({ rules: [word, drain] }), B: hero({ side: 1, rules: [steady()] }) }).start('A').dice([20, 7]).free().act(go(name), 'B'), 'B');
    expect(cast('drain')).toBe(1);
    const t = put(['A...B...'], { A: hero({ rules: [word, drain] }), B: { m: 'mon.bandit', rules: [steady()] } }).start('A').act(go('kill'), 'B');
    expect(t.u('B').at).toBe('dead');
  });
  it('scr.divine.t2.scroll-of-life-transference (4596) [consumables.20]: a loss that cannot be reduced is not', () => {
    const tough = mods('tough', { q: 'reduceLoss', v: 2 });
    const five = (sure: boolean): string => kit(sure ? 'sure5' : 'lose5', { target: FOE }, { op: 'lose', to: 'tgt', roll: '5', ...(sure ? { sure: true } : {}) });
    const t = put(['A...B...'], { A: hero({ rules: [five(true), five(false)] }), B: foe({ rules: [tough] }) }).start('A').act(go('sure5'), 'B');
    expect(hp(t, 'B')).toBe(55);
    expect(hp(t.act(go('lose5'), 'B'), 'B')).toBe(52);
  });
  it('bg.pauper (2570) [heroes.40]: Blood Price sets off what waits for a loss that would reduce to 0 HP', () => {
    const pauper = on('pauper', { at: 'zeroBefore', once: 'adventure', do: [{ op: 'set', key: 'd', v: '1d6' }, { op: 'survive', to: 'self', hp: 1, if: '$d >= 4' }] });
    const cast = (...d: [number, number][]): Table => put(['A...B...'], { A: mage([CHAOS], { rules: [pauper], hp: 1 }), B: foe() }).start('A').dice([20, 5], ...d).act(`power:${CHAOS}`, 'B');
    const t = cast([6, 4], [8, 3]);
    expect([t.left, hp(t, 'A'), cond(t, 'A', 'knockedOut')]).toEqual([0, 1, false]);
    const x = cast([6, 3], [20, 4], [8, 3]);
    expect([x.left, hp(x, 'A'), cond(x, 'A', 'knockedOut')]).toEqual([0, 0, true]);
  });
  it('pow.divine.purging-flame (6149) [powers-1.28]: the target loses all Temporary HP before the damage', () => {
    const purge = kit('purge', { target: FOE }, { op: 'thp', to: 'tgt', n: 0, set: true }, { op: 'damage', to: 'tgt', roll: '1d8', type: 'holy' }), plain = kit('noPurge', { target: FOE }, { op: 'thp', to: 'tgt', n: 0 }, { op: 'damage', to: 'tgt', roll: '1d8', type: 'holy' });
    const t = (): Table => put(['A...B...'], { A: hero({ rules: [purge, plain] }), B: foe({ thp: 6 } as never) }).set((s) => { s.units[1].thp = 6; }).start('A').dice([8, 5]);
    const x = t().act(go('purge'), 'B'), y = t().act(go('noPurge'), 'B');
    expect([x.u('B').thp, hp(x, 'B')]).toEqual([0, 55]);
    // Without `set` it is a gift, and one that is smaller than what they have changes nothing.
    expect([y.u('B').thp, hp(y, 'B')]).toEqual([1, 60]);
  });
  const doomed = (): string => mods('doomed', { q: 'noRise' });
  it('pow.arcane.disintegrate (5797) [powers-1.30]: neither healing nor the Injuries Table brings them back above 0 HP', () => {
    const t = put(['AB......'], { A: hero({ hp: 5 }), B: foe() });
    give(t, 'A', doomed()).run((g) => { g.push('lose', { u: 0, n: 9, by: 1, sid: -1, ent: 'x', why: 'x' }); });
    expect([hp(t, 'A'), cond(t, 'A', 'knockedOut')]).toEqual([0, true]);
    t.run((g) => { heal(g, g.s.units[0], 5, {}); });
    expect(hp(t, 'A')).toBe(0);
    // The round is over: it ends, and so does the ban.
    t.round().run((g) => { heal(g, g.s.units[0], 5, {}); });
    expect(hp(t, 'A')).toBe(5);
  });
  it('pow.arcane.disintegrate (5797) [powers-1.30]: granted before the damage, and taken back from whoever has HP left', () => {
    const ray = kit('ray', { target: FOE }, { op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Disintegrate', mods: [{ q: 'noRise' }] } }, { op: 'damage', to: 'tgt', roll: '1d8', type: 'arcane' }, { op: 'revoke', to: 'tgt', rule: `${ID}ray#act.go.do.0.rule`, if: 'tgt.hp > 0' });
    const zap = (left: number, ...d: [number, number][]): Table => put(['A...B...'], { A: hero({ rules: [ray] }), B: hero({ side: 1, hp: left }) }).start('A').dice([8, 5], ...d).act(go('ray'), 'B');
    // An Injuries Roll of 15 returns a Hero to 1 HP, and not this one.
    const t = zap(5, [20, 15]);
    expect([hp(t, 'B'), cond(t, 'B', 'knockedOut'), t.u('B').rules.length]).toEqual([0, true, 1]);
    const x = zap(6);
    expect([hp(x, 'B'), x.u('B').rules.length]).toEqual([1, 0]);
  });
  it('mon.*.vengeful-rise (8552) and itm.the-iron-knell-maul (5172) [gear.26]: the Critical Hit that defeats it forbids the rise as well', () => {
    const knell = on('knell', { at: 'attackCrit', if: 'tgt.undead', do: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Knell', mods: [{ q: 'noRise' }] } }] });
    const rise = on('vengeful', { at: 'zeroBefore', once: 'adventure', do: [{ op: 'survive', to: 'self', hp: 1 }] });
    const t = (...d: [number, number][]): string => { const x = put(['AB......'], { A: hero({ rules: [knell] }), B: { m: 'mon.undead-warrior', hp: 3, rules: [rise] } }).start('A').dice(...d).act('attack:0', 'B'); return `${x.u('B').at} ${x.u('B').hp}`; };
    expect([t([10, 10], [10, 2]), t([10, 9])]).toEqual(['dead 0', 'in 1']);
  });
  it('itm.the-iron-knell-maul (5164), itm.the-bells-tongue (5189) [gear.26]: no ability of the Undead leaves it on 1 HP', () => {
    const t = (rules: string[]): Table => { const x = put(['AB......'], { A: hero(), B: { m: 'mon.undead-warrior', hp: 3, rules: [steady()] } }); for (const r of rules) give(x, 'B', r, 'A'); return x.start('A').dice([10, 9]).act('attack:0', 'B'); };
    expect(t([]).u('B').hp).toBe(1);
    expect(t([doomed()]).u('B').at).toBe('dead');
    // What still has HP is not touched by it.
    expect(t([mods('other', { q: 'speed', v: -1 })]).u('B').hp).toBe(1);
  });
  it('itm.the-bells-tongue (5200) [gear.26]: an act and a trigger with the tag `undying` do not work', () => {
    const back = rule('rises', { tags: ['undying'], on: [{ at: 'actStart', do: flagged() }], acts: [{ id: 'go', name: 'rises', cost: {}, do: flagged(9) }] });
    const t = give(put(['AB......'], { A: hero({ rules: [back] }), B: foe() }), 'A', doomed()).start('A');
    expect([t.u('A').thp, button(t, go('rises'))?.no ?? 'gone']).toEqual([0, 'A rule prevents it.']);
    const x = put(['AB......'], { A: hero({ rules: [back] }), B: foe() }).start('A');
    expect([x.u('A').thp, button(x, go('rises'))?.no ?? 'free']).toEqual([5, 'free']);
  });
  it('itm.amulet-of-immortality (4854) [gear.33]: no effect takes them out of play above 0 HP', () => {
    const amulet = mods('amulet', { q: 'noRemove' });
    const send = kit('banish', { target: FOE }, { op: 'remove', who: 'tgt', how: 'banished', until: 'roundEnd' });
    const t = (rules: string[]): string => put(['A...B...'], { A: hero({ rules: [send] }), B: hero({ side: 1, rules }) }).start('A').act(go('banish'), 'B').u('B').at;
    expect([t([amulet]), t([])]).toEqual(['in', 'banished']);
  });
});

describe('healing', () => {
  it('tal.cleric.healing-hands (2950) [classes.26]: 2 more for each ally whom a Power heals', () => {
    const hands = mods('hands', { q: 'heal', v: 2, if: 'ally(self, tgt) && (atk.power || atk.item)' });
    const t = put(['AB..C...'], { A: mage([TOUCH], { rules: [hands], hp: 1 }), B: hero({ hp: 1 }), C: hero({ hp: 1 }) }).start('A').dice(CAST, [6, 3]).act(`power:${TOUCH}`, ['A', 'B', 'C']);
    // The caster is no ally of their own.
    expect([hp(t, 'A'), hp(t, 'B'), hp(t, 'C')]).toEqual([4, 6, 6]);
    // Healing by a rule that is neither a Power nor an item gets nothing.
    const rest = kit('rest', { target: ALLY }, { op: 'heal', to: 'targets', roll: '3' });
    const x = put(['AB......'], { A: hero({ rules: [hands, rest] }), B: hero({ hp: 1 }) }).start('A').act(go('rest'), 'B');
    expect(hp(x, 'B')).toBe(4);
  });
  it('tal.druid.wild-dominion (7025), tal.druid.verdant-dominion (7143) [powers-2.21]: 1d6 more on a healing roll, one die for all whom it heals', () => {
    const wild = mods('wildHeal', { q: 'heal', v: '1d6', if: "e('trad') == 'druidic'" });
    const t = put(['AB..C...'], { A: mage([TOUCH], { rules: [wild] }), B: hero({ hp: 1 }), C: hero({ hp: 1 }) }).start('A').dice(CAST, [6, 3], [6, 5]).act(`power:${TOUCH}`, ['B', 'C']);
    expect([t.left, hp(t, 'B'), hp(t, 'C')]).toEqual([0, 9, 9]);
    const x = put(['AB......'], { A: mage([TOUCH], { rules: [mods('divineHeal', { q: 'heal', v: '1d6', if: "e('trad') == 'divine'" })] }), B: hero({ hp: 1 }) }).start('A').dice(CAST, [6, 3]).act(`power:${TOUCH}`, ['B']);
    expect([x.left, hp(x, 'B')]).toEqual([0, 4]);
  });
});

describe('what is known when a Source is declared', () => {
  /** A Reaction of B that is offered only when this is true of the Source. */
  const watch = (name: string, when: string): string => rule(name, { reacts: [{ id: 'r', name, on: 'declare', cost: { ap: 1 }, protects: 'none', if: when, do: flagged(1) }] });
  const offered = (t: Table, ...names: string[]): boolean[] => names.map((n) => t.asked.some((q) => q.options.some((o) => o.id.includes(ID + n))));
  const wary = (): string[] => [watch('sawFire', "atk.hasType('fire')"), watch('sawIce', "atk.hasType('ice')"), watch('sawArcane', "atk.hasType('arcane')")];
  const sees = (t: Table): boolean[] => offered(t, 'sawFire', 'sawIce', 'sawArcane');
  const cast = (a: string[], p = CHAOS, ...o: { opts: string[] }[]): Table => put(['A...B...'], { A: mage([CHAOS, BOLT, PULSE], { rules: a }), B: foe({ ap: 3, rules: wary() }) }).start('A').act(`power:${p}`, 'B', ...o);
  /** The Casting Check succeeds: its die counts as a 15. */
  const sure = (): string => mods('sure', { q: 'checkNat', v: 15 });
  it('pow.sorcery.chaos-bolt (6361) [powers-2.36]: the type that the caster has chosen, and no other', () => {
    power(CHAOS, { target: FOE, opts: [{ id: 'fire', label: 'Fire' }, { id: 'ice', label: 'Ice' }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: "pick('fire') ? 'fire' : 'ice'" }] });
    expect(sees(cast([], CHAOS, { opts: ['fire'] }))).toEqual([true, false, false]);
    expect(sees(cast([], CHAOS, { opts: ['ice'] }))).toEqual([false, true, false]);
    // The preview knows it too: B is Immune to fire.
    const t = put(['A...B...'], { A: mage([CHAOS]), B: foe({ rules: [mods('noFire', { q: 'immune', v: 'fire' })] }) }).start('A');
    const avg = (opt: string): number => preview(t.s, 0, t.decl(`power:${CHAOS}`, ['B'], [opt])).odds[0].avg;
    expect([avg('fire'), avg('ice')]).toEqual([0, expect.closeTo(5, 0)]);
    power(CHAOS, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'fire' }] });
  });
  it('anc.drakeblood.breath-weapon (2389) [heroes.17]: an ability whose type follows from a choice made long before', () => {
    const breath = kit('breath', { target: FOE }, { op: 'damage', to: 'tgt', roll: '1d6', type: "has(self, 'fx.voc-damage.frostborn') ? 'ice' : 'fire'" }), frost = mods('frostborn', { q: 'speed', v: 0 });
    const t = (rules: string[]): Table => put(['A...B...'], { A: hero({ rules: [breath, ...rules] }), B: foe({ ap: 3, rules: wary() }) }).start('A').act(go('breath'), 'B');
    expect([sees(t([])), sees(t([frost]))]).toEqual([[true, false, false], [false, true, false]]);
  });
  it('pot.t3.potion-of-greater-arcane-strikes (4251) [consumables.58]: a rule that changes the type, or adds to it, is known at once', () => {
    const strikes = mods('strikes', { q: 'dmgType', v: 'arcane' }), more = mods('moreIce', { q: 'dmg', v: 3, type: 'ice' });
    expect(sees(cast([strikes]))).toEqual([false, false, true]);
    expect(sees(cast([more]))).toEqual([true, true, false]);
    expect(sees(cast([]))).toEqual([true, false, false]);
  });
  it('gen.resist-power (2663) [heroes.28]: atk.causes tells a Power that could impose a condition or forced movement', () => {
    const could = watch('could', "atk.power && (atk.causes('condition') || atk.causes('force'))"), dazed = watch('dazes', "atk.causes('stunned')");
    const at = (p: string): Table => put(['A...B...'], { A: mage([PULSE, BOLT, RIVER, CHAOS], { rules: [sure()] }), B: foe({ ap: 3, rules: [could, dazed] }) }).start('A').act(`power:${p}`, 'B');
    expect(offered(at(PULSE), 'could', 'dazes')).toEqual([true, false]);
    expect(offered(at(BOLT), 'could', 'dazes')).toEqual([false, false]);
    power(RIVER, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'ice' }, { op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }] });
    expect(offered(at(RIVER), 'could', 'dazes')).toEqual([true, true]);
    // What it does to its own caster is no threat to B.
    power(RIVER, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'ice' }, { op: 'cond', to: 'self', c: 'stunned' }] });
    expect(offered(at(RIVER), 'could', 'dazes')).toEqual([false, false]);
    power(RIVER, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'ice' }] });
  });
  it('gen.firm-stance (2621) [heroes.28]: atk.causes of an attack looks at its traits and at the rules of its user', () => {
    const prone = watch('prone', "atk.causes('prone')"), trip = on('sweepLeg', { at: 'attackDamaged', if: 'atk.melee', do: [{ op: 'cond', to: 'tgt', c: 'prone' }] });
    const at = (w: string, rules: string[]): boolean[] => offered(put(['AB......'], { A: hero({ rules }, [w], [5, 0, 0, 0]), B: foe({ ap: 3, rules: [prone] }) }).start('A').act('attack:0', 'B'), 'prone');
    expect([at('wpn.longsword', []), at('wpn.longsword', [trip]), at('wpn.war-maul', [])]).toEqual([[false], [true], [true]]);
  });
  it("gen.counter-attack (2624), gen.intercessor (2665) [heroes.28]: atk.at asks for one of several targets, and in(atk.aff, x) for whomever it reaches", () => {
    const mine = watch('mine', 'atk.at(self)'), not = watch('not', '!in(atk.aff, self)');
    const t = put(['A...B...', '....C...', '....D...'], { A: mage([SALVO], { rules: [sure()] }), B: foe(), C: foe({ ap: 3, rules: [mine, not] }), D: foe() }).start('A');
    expect(offered(t.act(`power:${SALVO}`, ['B', 'C']), 'mine', 'not')).toEqual([true, false]);
    const x = put(['A...B...', '....C...', '....D...'], { A: mage([SALVO], { rules: [sure()] }), B: foe(), C: foe({ ap: 3, rules: [mine, not] }), D: foe() }).start('A');
    expect(offered(x.act(`power:${SALVO}`, ['B', 'D']), 'mine', 'not')).toEqual([false, true]);
  });
  it('itm.seeker-longbow (4751) [gear.21]: attacks with this weapon ignore Cover, and those with another do not', () => {
    const bow = own('itm.seeker-longbow', { mods: [{ q: 'ignoreCover' }] });
    const dis = (w: string): string[] => (put(['A.i..B'], { A: hero({}, [w], [2, 3, 0, 0]), B: foe() }).start('A').act('attack:0', 'B').evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis;
    expect([dis(bow), dis('wpn.shortbow')]).toEqual([[], ['Cover']]);
  });
  it('sa.siege-monster (7760) [monsters.42]: double damage to an object that has HP, and to nobody else', () => {
    const siege = mods('siege', { q: 'custom', if: "e('k') == 'siege'" });
    const t = put(['A.B.....'], { A: hero({ rules: [siege], side: 1 }), B: foe({ side: 0 }) }).run((g) => { addObj(g, { at: 1, kind: 'effigy', name: 'Effigy', key: 'effigy', hp: 40 }); }).start('A');
    const body = t.s.units.find((u) => u.kind === 'thing')!.id;
    t.dice([10, 5]).act('attack:0', body);
    expect(40 - t.s.units[body].hp).toBe(16);
    const x = put(['AB......'], { A: hero({ rules: [siege] }), B: foe() }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(x, 'B')).toBe(8);
  });
});

describe('words that content may use', () => {
  const bad = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return String(e); } };
  it('refuses a misspelt one', () => {
    expect(bad(() => mods('w1', { q: 'defNoRider', v: 'every' }))).toContain('defNoRider');
    expect(bad(() => mods('w2', { q: 'ignoreImmune', v: 'frie' }))).toContain('frie');
    expect(bad(() => on('w4', { at: 'damaged', do: [{ op: 'mitigate', n: 1 }] }))).toContain('incoming');
    expect(bad(() => mods('w5', { q: 'dmg', v: 1, if: "atk.causes('stuned')" }))).toContain('stuned');
    expect(bad(() => rule('w6', { tags: ['undead' as never] }))).toContain('undead');
    expect(bad(() => kit('w7', {}, { op: 'extra', to: 'self', roll: 'baseDice' }))).not.toBe('');
    expect(bad(() => kit('w8', {}, { op: 'lose', to: 'self', roll: '1', sure: 'maybe' }))).not.toBe('');
  });
});
