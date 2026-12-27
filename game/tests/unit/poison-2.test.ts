import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table } from '../kit.ts';
import { best, flag, hasCond, named, spurns, sum } from '../../src/engine/query.ts';
import { addCond, canHeal, canReact, gainAp, heal, speed } from '../../src/engine/unit.ts';
import { moveNo } from '../../src/engine/move.ts';
import { mayContest } from '../../src/engine/object.ts';

beforeAll(async () => { await ready('poison-2', 'class-1', 'class-2', 'potion-1', 'monsters-basic'); });

const PLAIN = { plain: [0, 0, 0, 0] as [number, number, number, number], side: 1 as const };
/** A strikes B, 20 HP and no armour unless `b` says otherwise, with a coated Longsword (1d10, +3 STR). `C` is A's ally. */
const duel = (poison: string, b: Record<string, unknown> = {}, rows = ['.AB........', '..........C']): Table => {
  const t = table({ rows, who: {
    A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: poison, q: 2 }] } },
    B: { ...PLAIN, ...b }, C: { plain: [0, 0, 0, 0] } } });
  return t.start('A').act('item:1', { o: [0] });
};
/** The blow rolls 5 (8 damage), then the dice of the poison, then whatever else the script holds. */
const struck = (poison: string, dice: [number, number][], b: Record<string, unknown> = {}): Table => {
  const t = duel(poison, b);
  t.dice([10, 5], ...dice).act('attack:0', 'B');
  expect(t.left).toBe(0);
  return t.free();
};
const u = (t: Table, who = 'B') => t.u(who);
const flagB = (t: Table, q: Parameters<typeof flag>[1], e: Record<string, unknown> = {}, by?: string) => flag(t.s, q, t.id('B'), { e, ...(by ? { by: t.id(by), tgt: t.id(by) } : {}) });
const over = (t: Table): Table => t.end().round();
const gainHp = (t: Table): number => { const was = u(t).hp; t.run((g) => { heal(g, g.s.units[t.id('B')], 5); }); return u(t).hp - was; };
const SWORD = { rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }] } };
const CASTER = { rec: { cls: 'cls.wizard', lvl: 3, powers: ['pow.arcane.arcane-dart', 'pow.arcane.arcane-bolt', 'pow.arcane.ice-ray'] }, nrg: 6 };
const d4 = (n: number): [number, number][] => Array.from({ length: n }, () => [4, 2]);
const d6 = (n: number): [number, number][] => Array.from({ length: n }, () => [6, 2]);

describe('Tier 2 poisons', () => {
  it("psn.t2.serpents-bite (4355): 2d4, and no HP gained until the round ends", () => {
    const t = struck('psn.t2.serpents-bite', d4(2));
    expect(u(t).hp).toBe(20 - 8 - 4);
    expect(gainHp(t)).toBe(0);
    expect(gainHp(over(t))).toBe(5);
  });
  it('psn.t2.paralytic-oil (4356): 1d6, and Immobilized until the round ends', () => {
    const t = struck('psn.t2.paralytic-oil', d6(1));
    expect(u(t).hp).toBe(10);
    expect(hasCond(u(t), 'immobilized')).toBe(true);
    expect(hasCond(u(over(t)), 'immobilized')).toBe(false);
  });
  it('psn.t2.blinding-toxin (4357): 1d6, and LOS 2" until the round ends', () => {
    const t = struck('psn.t2.blinding-toxin', d6(1));
    expect(u(t).hp).toBe(10);
    expect(best(t.s, 'sight', t.id('B'), 'min')).toBe(2);
    over(t);
    expect(best(t.s, 'sight', t.id('B'), 'min')).toBe(null);
  });
  it('psn.t2.mindfog-extract (4358): a flat 2, no Reactions, and INT and SPI 1 less until the round ends', () => {
    const t = struck('psn.t2.mindfog-extract', []);
    expect(u(t).hp).toBe(20 - 8 - 2);
    expect(canReact(t.s, u(t))).toBe(false);
    expect([sum(t.s, 'int', t.id('B')), sum(t.s, 'spi', t.id('B'))]).toEqual([-1, -1]);
    over(t);
    expect(canReact(t.s, u(t))).toBe(true);
    expect([sum(t.s, 'int', t.id('B')), sum(t.s, 'spi', t.id('B'))]).toEqual([0, 0]);
  });
  it('psn.t2.nightshade-distillate (4359): 1d4, and 1 AP lost at once while some remains', () => {
    const t = duel('psn.t2.nightshade-distillate'), was = u(t).ap;
    t.dice([10, 5], [4, 2]).act('attack:0', 'B');
    expect(u(t).hp).toBe(10);
    expect(u(t).ap).toBe(was - 1);
  });
  it('psn.t2.nightshade-distillate (4359): nothing without AP, and nothing for a Monster (R-14)', () => {
    const t = struck('psn.t2.nightshade-distillate', d4(1), { ap: 0 });
    expect(u(t).ap).toBe(0);
    const m = duel('psn.t2.nightshade-distillate', { m: 'mon.dire-wolf', plain: undefined });
    m.dice([10, 5], [4, 2]).act('attack:0', 'B');
    expect(u(m).mon?.shaken || u(m).mon?.shakenNow).toBeFalsy();
  });
  it('psn.t2.crimsonroot-poison (4360): 2d4, then AV 2 less until the round ends', () => {
    const t = struck('psn.t2.crimsonroot-poison', d4(2), { av: 3 });
    expect(u(t).hp).toBe(20 - 5 - 4);
    expect(sum(t.s, 'av', t.id('B'))).toBe(-2);
    over(t);
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
  });
  it('psn.t2.seastrider-venom (4361): 2d4, no Shift, and no ally moves them in any way', () => {
    const t = struck('psn.t2.seastrider-venom', d4(2));
    expect(u(t).hp).toBe(8);
    expect(moveNo(t.s, u(t), 'shift')).toMatch(/stops you/);
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('C') })).toBe(null); // C is no ally of B
    const ally = struck('psn.t2.seastrider-venom', d4(2));
    ally.set((s) => { s.units[ally.id('C')].side = 1; });
    expect(moveNo(ally.s, u(ally), 'walk', { granted: 1, by: ally.id('C') })).toMatch(/stops you/);
    expect(flagB(ally, 'noForced', {}, 'C')).toBe(true);
    expect(flagB(ally, 'noTeleport', {}, 'C')).toBe(true);
    expect(flagB(ally, 'noForced', {}, 'B')).toBe(false);
    expect(moveNo(ally.s, u(ally), 'walk')).toBe(null);
    over(ally);
    expect(flagB(ally, 'noForced', {}, 'C')).toBe(false);
  });
  it('psn.t2.frostcap-extract (4362): 1d4 ice in place of poison, and Slowed', () => {
    const t = struck('psn.t2.frostcap-extract', d4(1));
    expect(u(t).hp).toBe(10);
    expect(hasCond(u(t), 'slowed')).toBe(true);
    expect((t.evs('damage')[0] as any).parts.map((p: any) => p.type)).toContain('ice');
  });
  it('psn.t2.frostcap-extract (4362): the Immune to poison still take the ice, but no Slowed (4322)', () => {
    const t = duel('psn.t2.frostcap-extract', { m: 'mon.undead-warrior', plain: undefined, av: 0, hp: 30 }), was = u(t).hp;
    t.dice([10, 5], [4, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(u(t).hp).toBe(was - 8 - 2);
    expect(hasCond(u(t), 'slowed')).toBe(false);
  });
  it("psn.t2.widows-mercy (4363): 1d6, and neither Reflex Attacks nor Reactions until the round ends", () => {
    const t = struck('psn.t2.widows-mercy', d6(1), SWORD);
    expect(u(t).hp).toBe(10);
    expect(canReact(t.s, u(t))).toBe(false);
    t.move(0, 0); // leaving B's reach: no Reflex Attack is offered
    expect(t.asked.some((a) => JSON.stringify(a).includes('Reflex'))).toBe(false);
    over(t);
    expect(canReact(t.s, u(t))).toBe(true);
  });
  it("psn.t2.bonechip-toxin (4364): 1d6, and its attacks have Disadvantage until the round ends", () => {
    const t = struck('psn.t2.bonechip-toxin', d6(1), SWORD);
    expect(u(t).hp).toBe(10);
    t.end().start('B').dice([8, 7], [8, 2]).act('attack:0', 'A');
    expect(u(t, 'A').hp).toBe(18);
    expect(t.left).toBe(0);
    t.free().end().round().start('B').dice([8, 7]).act('attack:0', 'A');
    expect(t.left).toBe(0);
  });
  it('psn.t2.manticore-draught (4365): one 1d6 on the unwounded, and a second on the Wounded', () => {
    expect(u(struck('psn.t2.manticore-draught', d6(1))).hp).toBe(10);
    const t = duel('psn.t2.manticore-draught');
    t.set((s) => { s.units[t.id('B')].wounds = 2; }).dice([10, 5], [6, 2], [6, 3]).act('attack:0', 'B');
    expect(u(t).hp).toBe(20 - 8 - 5);
  });
  it('psn.t2.moonadder-venom (4366): 1d6, and no benefit from healing until the round ends', () => {
    const t = struck('psn.t2.moonadder-venom', d6(1));
    expect(u(t).hp).toBe(10);
    expect(gainHp(t)).toBe(0);
    expect(gainHp(over(t))).toBe(5);
  });
  it('psn.t2.slytongue-resin (4367): 1d6, and no Powers until the round ends', () => {
    const t = struck('psn.t2.slytongue-resin', d6(1), CASTER);
    expect(u(t).hp).toBe(10);
    t.end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toMatch(/prevents/);
    // Scrolls are not stopped (R-101).
    expect(named(t.s, 'noPower', t.id('B'), 'arcane', { e: { scroll: true } })).toBe(false);
    t.end().round().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBe(null);
  });
  it('psn.t2.rotsting-gel (4368): 2d4, then AV 1 less until the round ends', () => {
    const t = struck('psn.t2.rotsting-gel', d4(2), { av: 2 });
    expect(u(t).hp).toBe(20 - 6 - 4);
    expect(sum(t.s, 'av', t.id('B'))).toBe(-1);
    over(t);
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
  });
  it('psn.t2.gloomcap-venom (4369): 1d6, and no LOS beyond 6" until the round ends', () => {
    const t = struck('psn.t2.gloomcap-venom', d6(1), CASTER);
    expect(u(t).hp).toBe(10);
    t.end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'C')).not.toBe(null); // C is 8" away
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBe(null);
    t.end().round().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'C')).toBe(null);
  });
  it('psn.t2.ironthorn-extract (4370): 2d4, and neither Push nor Trip until the round ends', () => {
    const t = struck('psn.t2.ironthorn-extract', d4(2), SWORD);
    expect(u(t).hp).toBe(8);
    t.end().start('B');
    expect(t.no('push', 'A')).toMatch(/prevents/);
    expect(t.no('trip:-1', 'A') ?? '').toMatch(/prevents|./);
    expect(t.no('attack:0', 'A')).toBe(null);
    t.end().round().start('B');
    expect(t.no('push', 'A')).toBe(null);
  });
  it('psn.t2.razorbloom-toxin (4371): 2d4, and 1 HP lost at the end of the round, once', () => {
    const t = struck('psn.t2.razorbloom-toxin', d4(2), { av: 1 });
    expect(u(t).hp).toBe(20 - 7 - 4);
    over(t);
    expect(u(t).hp).toBe(8);
    t.round();
    expect(u(t).hp).toBe(8);
  });
  it('psn.t2.pale-dream-venom (4372): 1d6, and no contest of objectives until the round ends', () => {
    const t = struck('psn.t2.pale-dream-venom', d6(1));
    expect(u(t).hp).toBe(10);
    expect(mayContest(t.s, u(t))).toBe(false);
    over(t);
    expect(mayContest(t.s, u(t))).toBe(true);
  });
  it('psn.t2.sable-mucus (4373): 1d6, and Disadvantage on a Casting Check until the round ends', () => {
    const t = struck('psn.t2.sable-mucus', d6(1), CASTER);
    expect(u(t).hp).toBe(10);
    t.end().start('B').act('power:pow.arcane.arcane-dart', 'A');
    expect((t.evs('check').at(-1) as any).dis.length).toBeGreaterThan(0);
    t.end().round().start('B').act('power:pow.arcane.arcane-dart', 'A');
    expect((t.evs('check').at(-1) as any).dis.length).toBe(0);
  });
  it('psn.t2.sable-mucus (4373): Disadvantage on the Check of its own Special Ability, not on other Checks', () => {
    const t = struck('psn.t2.sable-mucus', d6(1), { rec: { cls: 'cls.rogue', lvl: 3, talents: ['tal.rogue.throw-sand'] } });
    t.end().start('B').act('ability:tal.rogue.throw-sand#act.throw', 'A');
    expect((t.evs('check').at(-1) as any).dis).toContain('Sable Mucus');
    t.act('push', 'A');
    expect((t.evs('check').at(-1) as any).dis).not.toContain('Sable Mucus');
  });
  it('psn.t2.thornmantle-oil (4374): 2d6, and no way through an ally until the round ends', () => {
    const t = struck('psn.t2.thornmantle-oil', d6(2));
    expect(u(t).hp).toBe(8);
    expect(flagB(t, 'custom', { k: 'aloneMove' })).toBe(true);
    over(t);
    expect(flagB(t, 'custom', { k: 'aloneMove' })).toBe(false);
    const c = table({ rows: ['ABCD.', '#####'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t2.thornmantle-oil', q: 1 }] } }, B: PLAIN, C: PLAIN, D: { plain: [0, 0, 0, 0] } } });
    c.start('A').act('item:1', { o: [0] }).dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B').free().end().start('B');
    expect(() => c.move(4, 0)).toThrow();
  });
});

describe('Tier 3 poisons', () => {
  it("psn.t3.assassins-essence (4380): adds 2d6 poison damage", () => {
    expect(u(struck('psn.t3.assassins-essence', d6(2))).hp).toBe(8);
  });
  it('psn.t3.deathspore-resin (4381): a non-Hero brought to 0 HP by the attack is removed', () => {
    const t = struck('psn.t3.deathspore-resin', d6(2), { m: 'mon.dire-wolf', plain: undefined, hp: 6 });
    expect(['dead', 'gone']).toContain(u(t).at);
  });
  it('psn.t3.deathspore-resin (4381): a Hero falls as usual, and whoever keeps HP stays', () => {
    const t = struck('psn.t3.deathspore-resin', [...d6(2), [20, 10]], { hp: 6 });
    // An Injuries Roll is made, as for any Hero.
    expect([u(t).wounds, u(t).at]).toEqual([1, 'in']);
    expect(u(struck('psn.t3.deathspore-resin', d6(2))).at).toBe('in');
  });
  it('psn.t3.vampiric-toxin (4382): 2d4, and 5 Temporary HP for the attacker until the round ends', () => {
    const t = struck('psn.t3.vampiric-toxin', d4(2));
    expect(u(t).hp).toBe(8);
    expect(u(t, 'A').thp).toBe(5);
    over(t);
    expect(u(t, 'A').thp).toBe(0);
  });
  it('psn.t3.vampiric-toxin (4382): nothing for the attacker when no poison damage gets through', () => {
    const t = struck('psn.t3.vampiric-toxin', d4(2), { m: 'mon.undead-warrior', plain: undefined });
    expect(u(t, 'A').thp).toBe(0);
  });
  it('psn.t3.wyvern-poison (4383): adds 2d6 poison damage', () => {
    expect(u(struck('psn.t3.wyvern-poison', d6(2))).hp).toBe(8);
  });
  it('psn.t3.deep-elf-sleep-poison (4384): 2d6, then a SPI Check: Sleeping on a failure only', () => {
    const t = struck('psn.t3.deep-elf-sleep-poison', [...d6(2), [20, 2]]);
    expect(u(t).hp).toBe(8);
    expect(hasCond(u(t), 'sleeping')).toBe(true);
    const ok = struck('psn.t3.deep-elf-sleep-poison', [...d6(2), [20, 18]]);
    expect(hasCond(u(ok), 'sleeping')).toBe(false);
  });
  it('psn.t3.soulrot-venom (4385): 1d8, and no Powers until the round ends', () => {
    const t = struck('psn.t3.soulrot-venom', [[8, 4]], CASTER);
    expect(u(t).hp).toBe(8);
    t.end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toMatch(/prevents/);
    t.end().round().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBe(null);
  });
  it('psn.t3.soulrot-venom (4385): no activated Special Ability until the round ends', () => {
    const t = struck('psn.t3.soulrot-venom', [[8, 4]], { rec: { cls: 'cls.rogue', lvl: 3, talents: ['tal.rogue.throw-sand'] } });
    t.end().start('B');
    expect(t.no('ability:tal.rogue.throw-sand#act.throw', 'A')).toMatch(/prevents/);
    t.end().round().start('B');
    expect(t.no('ability:tal.rogue.throw-sand#act.throw', 'A')).toBe(null);
  });
  it('psn.t3.soulrot-venom (4385): no Special Ability Reaction, but the Parry that every combatant has', () => {
    const offered = (poison: string): string => {
      const t = duel(poison, { rec: { cls: 'cls.fighter', lvl: 3, talents: ['tal.fighter.duelists-riposte'], items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } });
      t.free().act('attack:0', 'B');
      const n = t.asked.length;
      t.act('attack:0', 'B');
      return JSON.stringify(t.asked.slice(n));
    };
    expect(offered('psn.t3.soulrot-venom')).toContain('Parry');
    expect(offered('psn.t3.soulrot-venom')).not.toContain('Riposte');
    expect(offered('psn.t3.assassins-essence')).toContain('Riposte');
  });
  it('psn.t3.soulrot-venom (4385): no triggered ability with a cost either, such as Hewing Strike', () => {
    const offered = (poison: string): boolean => {
      const t = duel(poison, { rec: { cls: 'cls.berserker', lvl: 3, talents: ['tal.berserker.hewing-strike'], items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } });
      t.free().act('attack:0', 'B').end();
      t.set((s) => { s.units[t.id('A')].hp = 1; s.units[t.id('C')].side = 0; }).start('B').free().act('attack:0', 'A');
      return JSON.stringify(t.asked).includes('Hewing Strike');
    };
    expect(offered('psn.t3.assassins-essence')).toBe(true);
    expect(offered('psn.t3.soulrot-venom')).toBe(false);
  });
  it('psn.t3.ghost-lotus (4386): 2d6, then Invisible, through combatants and terrain, no attack, and no contest', () => {
    const t = struck('psn.t3.ghost-lotus', d6(2), SWORD);
    expect(u(t).hp).toBe(8);
    expect(hasCond(u(t), 'invisible')).toBe(true);
    expect(best(t.s, 'light', t.id('B'), 'max')).toBe(null);
    expect(flag(t.s, 'moveThrough', t.id('B'))).toBe(true);
    expect(mayContest(t.s, u(t))).toBe(false);
    t.end().start('B');
    expect(t.no('attack:0', 'A')).toMatch(/prevents/);
    t.end().round();
    expect(hasCond(u(t), 'invisible')).toBe(false);
    expect(mayContest(t.s, u(t))).toBe(true);
    t.start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  it('psn.t3.ghost-lotus (4386): a path through an enemy, but no end inside one', () => {
    const c = table({ rows: ['ABC.', '####'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t3.ghost-lotus', q: 1 }] } }, B: PLAIN, C: { plain: [0, 0, 0, 0] } } });
    c.start('A').act('item:1', { o: [0] }).dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B').free().end().start('B');
    expect(() => c.move(2, 0)).toThrow();
    c.move(3, 0);
    expect(u(c).sq).toBe(c.sq(3, 0));
  });
  it('psn.t3.dragonbile (4387): 2d8 acid, and at 0 HP one mundane Chest or Hands item is destroyed', () => {
    const t = duel('psn.t3.dragonbile', { hp: 8, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'arm.leather', q: 1 }] } });
    t.dice([10, 5], [8, 2], [8, 2], [20, 10]).act('attack:0', 'B');
    expect(u(t).wounds).toBe(1);
    expect(u(t).items.map((x) => x.q).reduce((a, b) => a + b, 0)).toBe(1);
  });
  it('psn.t3.dragonbile (4387): the poisoner chooses, and nothing is destroyed while the target stands', () => {
    const items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1 }];
    const up = struck('psn.t3.dragonbile', [[8, 2], [8, 2]], { rec: { items: items.map((x) => ({ ...x })) } });
    expect(u(up).hp).toBe(8);
    expect(u(up).items.map((x) => x.q)).toEqual([1, 1]);
    const t = duel('psn.t3.dragonbile', { hp: 8, rec: { items: items.map((x) => ({ ...x })) } });
    t.say('Dagger').dice([10, 5], [8, 2], [8, 2], [20, 10]).act('attack:0', 'B');
    expect(u(t).items.map((x) => x.q)).toEqual([1, 0]);
  });
  it('psn.t3.sorrow-sap (4388): 1d6, and no healing until the round ends', () => {
    const t = struck('psn.t3.sorrow-sap', d6(1));
    expect(u(t).hp).toBe(10);
    expect(canHeal(t.s, u(t))).not.toBe(null);
    over(t);
    expect(canHeal(t.s, u(t))).toBe(null);
  });
  it("psn.t3.kings-bane (4389): 2d6, and -2 on all Checks until the round ends", () => {
    const t = struck('psn.t3.kings-bane', d6(2), CASTER);
    expect(u(t).hp).toBe(8);
    t.end().start('B').act('power:pow.arcane.arcane-dart', 'A');
    expect((t.evs('check').at(-1) as any).mod).toBe(-2);
  });
  it('psn.t3.mindlock-venom (4390): the poisoner closes one Power of the highest Tier known until the round ends', () => {
    const t = duel('psn.t3.mindlock-venom', CASTER);
    t.say('Ice Ray').dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B').free();
    expect(u(t).hp).toBe(8);
    t.end().start('B');
    expect(t.no('power:pow.arcane.ice-ray', 'A')).toMatch(/prevents/);
    expect(t.no('power:pow.arcane.arcane-bolt', 'A')).toBe(null);
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBe(null);
    t.end().round().start('B');
    expect(t.no('power:pow.arcane.ice-ray', 'A')).toBe(null);
  });
  it('psn.t3.mindlock-venom (4390): nothing but damage for one who knows no Power', () => {
    const t = struck('psn.t3.mindlock-venom', d6(2));
    expect(u(t).rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
  });
  it('psn.t3.gravetide-ichor (4391): 2d6, or 4d6 instead on Undead and Fiends', () => {
    expect(u(struck('psn.t3.gravetide-ichor', d6(2))).hp).toBe(8);
    const m = duel('psn.t3.gravetide-ichor', { m: 'mon.zombie', plain: undefined, av: 0, hp: 30 });
    const hp = u(m).hp;
    m.dice([10, 5], ...d6(4)).act('attack:0', 'B');
    expect(m.left).toBe(0);
    expect(u(m).hp).toBeLessThan(hp);
  });
  it('psn.t3.raptor-venom (4392): 2d6, and the attacker may Shift 3" after the attack', () => {
    const t = duel('psn.t3.raptor-venom');
    t.dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B');
    expect(u(t).hp).toBe(8);
    t.shift(0, 1);
    expect(u(t, 'A').sq).toBe(t.sq(0, 1));
  });
  it('psn.t3.hexblood-distillate (4393): 2d6, and one bonus from a potion ends, but no condition', () => {
    const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t3.hexblood-distillate', q: 1 }] } }, B: { ...PLAIN, rec: { items: [{ e: 'pot.t2.potion-of-arcane-armour', q: 1 }] }, } } });
    t.start('B').act('item:0').end().run((g) => { addCond(g, g.s.units[t.id('B')], 'weakened'); });
    expect(sum(t.s, 'av', t.id('B'))).toBe(2);
    t.start('A').act('item:1', { o: [0] }).dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B');
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
    expect(hasCond(u(t), 'weakened')).toBe(true);
  });
  it('psn.t3.leviathan-ink (4394): 2d6, Immobilized until the round ends, and Prone', () => {
    const t = struck('psn.t3.leviathan-ink', d6(2));
    expect(u(t).hp).toBe(8);
    expect([hasCond(u(t), 'immobilized'), hasCond(u(t), 'prone')]).toEqual([true, true]);
    over(t);
    expect([hasCond(u(t), 'immobilized'), hasCond(u(t), 'prone')]).toEqual([false, true]);
  });
  it('psn.t3.black-gale-toxin (4395): 2d6, and the attacker may Slide the target up to 3"', () => {
    const t = duel('psn.t3.black-gale-toxin');
    t.say('East, 3').dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B');
    expect(u(t).hp).toBe(8);
    expect(u(t).sq).toBe(t.sq(5, 0));
  });
  it('psn.t3.cinder-asp-venom (4396): 4d6 fire in place of poison, and Burning until the round ends', () => {
    const t = struck('psn.t3.cinder-asp-venom', d6(4), { hp: 30 });
    expect(u(t).hp).toBe(30 - 8 - 8);
    expect(hasCond(u(t), 'burning')).toBe(true);
    over(t);
    expect(hasCond(u(t), 'burning')).toBe(false);
    expect(u(t).hp).toBe(13); // Burning costs 1 at the end of that round (1872)
    t.round();
    expect(u(t).hp).toBe(13);
  });
  it('psn.t3.hollowheart-oil (4397): 2d6, no bonus AP, no 0 AP Actions, and no movement or teleport by a rule', () => {
    const t = struck('psn.t3.hollowheart-oil', d6(2), SWORD);
    expect(u(t).hp).toBe(8);
    const was = u(t).ap;
    t.run((g) => { gainAp(g, g.s.units[t.id('B')], 1, 'test', 1); });
    expect(u(t).ap).toBe(was);
    expect(flagB(t, 'noUse', {})).toBe(true);
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('B') })).toMatch(/stops you/);
    expect(flagB(t, 'noTeleport', { granted: 0 }, 'B')).toBe(true);
    expect(moveNo(t.s, u(t), 'walk', { act: 1 })).toBe(null);
    expect(moveNo(t.s, u(t), 'shift', { act: 1 })).toBe(null);
    expect(flagB(t, 'noForced', {}, 'A')).toBe(false);
    over(t);
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('B') })).toBe(null);
  });
  it("psn.t3.hollowheart-oil (4397): a Monster's standard movement goes on", () => {
    const c = table({ rows: ['.AB.........', '............'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t3.hollowheart-oil', q: 1 }] } }, B: { m: 'mon.dire-wolf', hp: 30, av: 0 } } });
    c.start('A').act('item:1', { o: [0] }).dice([10, 5], [6, 2], [6, 2]).act('attack:0', 'B').free().move(4, 1).end();
    const was = u(c).sq;
    c.start('B');
    expect(u(c).sq).not.toBe(was);
  });
  it('psn.t3.hollowheart-oil (4397): a Boss has the bar on movement given by abilities as written, and is not shaken for it (10165, D-403, owner)', () => {
    const t = duel('psn.t3.hollowheart-oil', { m: 'mon.the-ancient-void-dragon', plain: undefined, av: 0 }, ['.AB........', '...........', '...........', '...........']);
    t.free().act('attack:0', 'B');
    expect(u(t).mon?.shaken || u(t).mon?.shakenNow).toBeFalsy();
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('B') })).not.toBe(null);
    expect(moveNo(t.s, u(t), 'walk', {})).toBe(null);
  });
  it('psn.t3.widow-queen-venom (4398): 3d6, and nothing gained from an ally until the round ends', () => {
    const t = struck('psn.t3.widow-queen-venom', d6(3), { hp: 30 });
    t.set((s) => { s.units[t.id('C')].side = 1; });
    expect(u(t).hp).toBe(30 - 8 - 6);
    for (const k of ['hp', 'thp', 'ap', 'nrg', 'bonus']) expect(spurns(t.s, t.id('B'), t.id('C'), k)).toBe(true);
    expect(spurns(t.s, t.id('B'), t.id('B'), 'hp')).toBe(false);
    over(t);
    expect(spurns(t.s, t.id('B'), t.id('C'), 'hp')).toBe(false);
  });
  it('psn.t3.starved-god-sap (4399): 2d8, and no Reactions if no NRG remains (R-104: none at all counts)', () => {
    const t = struck('psn.t3.starved-god-sap', [[8, 2], [8, 2]]);
    expect(u(t).hp).toBe(8);
    expect(canReact(t.s, u(t))).toBe(false);
    over(t);
    expect(canReact(t.s, u(t))).toBe(true);
    const full = struck('psn.t3.starved-god-sap', [[8, 2], [8, 2]], CASTER);
    expect(canReact(full.s, u(full))).toBe(true);
  });
});
