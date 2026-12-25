import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Table } from '../kit.ts';
import { best, flag, hasCond, sum } from '../../src/engine/query.ts';
import { addCond, canReact, gainNrg, heal, speed } from '../../src/engine/unit.ts';
import { moveNo } from '../../src/engine/move.ts';

beforeAll(async () => { await ready('poison-1'); });
/** A strikes B, a bare Hero, with a coated Longsword (1d10, +3 STR). */
const duel = (poison: string, b: Record<string, unknown> = {}): Table => {
  const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: poison, q: 2 }] } }, B: { plain: [0, 0, 0, 0], side: 1, ...b } } });
  return t.start('A').act('item:1', { o: [0] });
};
describe('poison delivery (4316, 4324)', () => {
  it('joins the damage once at least 1 is left after mitigation, and is used up', () => {
    const t = duel('psn.t1.basic-venom');
    expect(t.u('A').ap).toBe(2);
    expect(t.u('A').items[1].q).toBe(1);
    t.dice([10, 5, 'Longsword'], [4, 3, 'Basic Venom']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 8 - 3);
    expect(t.evs('damage')).toHaveLength(1);
    t.dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('stays on the weapon when the attack deals nothing', () => {
    const t = duel('psn.t1.basic-venom', { av: 30 });
    t.dice([10, 5]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20);
    expect(t.u('A').weapons[0].coat).toBeTruthy();
  });
  it('expires at the end of the round', () => {
    const t = duel('psn.t1.basic-venom').end().round();
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
  it('is ignored whole by a target Immune to poison, but it is used up', () => {
    const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t1.nerve-oil', q: 1 }] } }, B: { m: 'mon.undead-warrior' } } });
    const hp = t.u('B').hp;
    t.start('A').act('item:1', { o: [0] }).dice([10, 2], [4, 4]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(hp - 5 + t.u('B').av);
    expect(t.u('B').rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
});

// One test or more for each entry. A rolls 5 on the Longsword (8 damage), and B then has 20 - 8 - the poison dice.
const PLAIN = { plain: [0, 0, 0, 0] as [number, number, number, number], side: 1 as const };
/** B also holds a Longsword, and may know a Power. */
const ARMED = { rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }], powers: ['pow.arcane.arcane-dart'] }, nrg: 4 };
/** A applies the poison and hits B with it: `die` and `face` of the poison, or none. */
const CASTER = { rec: { powers: ['pow.arcane.arcane-dart'] }, nrg: 4 };
const struck = (poison: string, die: number, face: number, b: Record<string, unknown> = {}): Table => {
  const t = duel(poison, { ...ARMED, ...b });
  t.dice([10, 5], [die, face]).act('attack:0', 'B');
  expect(t.left).toBe(0);
  return t.free();
};
const u = (t: Table, who = 'B') => t.u(who);
const has = (t: Table, q: Parameters<typeof flag>[1], e: Record<string, unknown> = {}) => flag(t.s, q, t.id('B'), { e });
/** After the end of the round the coating's effect is gone. */
const over = (t: Table): Table => t.end().round();

describe('Tier 1 poisons, entry by entry', () => {
  it('psn.t1.basic-venom (4330): adds 1d4 poison damage and nothing else', () => {
    const t = struck('psn.t1.basic-venom', 4, 3);
    expect(u(t).hp).toBe(9);
    expect(u(t).rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
  });
  it('psn.t1.bitterroot-sap (4331): 1d4, and no HP can be gained until the round ends', () => {
    const t = struck('psn.t1.bitterroot-sap', 4, 2);
    expect(u(t).hp).toBe(10);
    t.run((g) => { heal(g, g.s.units[t.id('B')], 5); });
    expect(u(t).hp).toBe(10);
    over(t).run((g) => { heal(g, g.s.units[t.id('B')], 5); });
    expect(u(t).hp).toBe(15);
  });
  it('psn.t1.nerve-oil (4332): 1d4, and no Reactions until the round ends', () => {
    const t = struck('psn.t1.nerve-oil', 4, 2);
    expect(u(t).hp).toBe(10);
    expect(canReact(t.s, u(t))).toBe(false);
    expect(canReact(over(t).s, u(t))).toBe(true);
  });
  it('psn.t1.spidermilk-venom (4333): 1d4, and Speed 2" less until the round ends', () => {
    const t = duel('psn.t1.spidermilk-venom'), was = speed(t.s, u(t));
    t.dice([10, 5], [4, 2]).act('attack:0', 'B');
    expect(u(t).hp).toBe(10);
    expect(speed(t.s, u(t))).toBe(was - 4);
    expect(speed(over(t).s, u(t))).toBe(was);
  });
  it('psn.t1.cloudcap-extract (4334): 1d4, and LOS 6" at most until the round ends', () => {
    const t = struck('psn.t1.cloudcap-extract', 4, 2);
    expect(u(t).hp).toBe(10);
    expect(best(t.s, 'sight', t.id('B'), 'min')).toBe(6);
    expect(best(over(t).s, 'sight', t.id('B'), 'min')).toBe(null);
  });
  it('psn.t1.sicklethorn-resin (4335): 1d4, then AV 1 less for later blows, not for this one', () => {
    const t = struck('psn.t1.sicklethorn-resin', 4, 2, { av: 2 });
    expect(u(t).hp).toBe(20 - 6 - 2);
    expect(sum(t.s, 'av', t.id('B'))).toBe(-1);
    expect(sum(over(t).s, 'av', t.id('B'))).toBe(0);
  });
  it('psn.t1.carrion-kiss (4336): 1d4, and -1 on Checks, a Casting Check too, until the round ends', () => {
    const t = struck('psn.t1.carrion-kiss', 4, 2, CASTER);
    expect(u(t).hp).toBe(10);
    t.end().start('B').act('power:pow.arcane.arcane-dart', 'A');
    expect((t.evs('check').at(-1) as any).mod).toBe(-1);
    t.end().round().start('B').act('power:pow.arcane.arcane-dart', 'A');
    expect((t.evs('check').at(-1) as any).mod).toBe(0);
  });
  it('psn.t1.crowshade-oil (4337): 1d4, and no Shift until the round ends, but a Move', () => {
    const t = struck('psn.t1.crowshade-oil', 4, 2);
    expect(u(t).hp).toBe(10);
    expect(moveNo(t.s, u(t), 'shift')).toMatch(/stops you/);
    expect(moveNo(t.s, u(t), 'walk')).toBe(null);
    expect(moveNo(over(t).s, u(t), 'shift')).toBe(null);
  });
  it('psn.t1.feverleaf-essence (4338): 1d4, and no Advantage until the round ends', () => {
    const t = struck('psn.t1.feverleaf-essence', 4, 2, { hidden: true });
    expect(u(t).hp).toBe(10);
    t.set((s) => { s.units[t.id('B')].cond.push({ c: 'hidden' } as any); }).end().start('B').dice([8, 5]).act('attack:0', 'A');
    expect((t.evs('damage').at(-1) as any).u).toBe(t.id('A'));
    expect(t.left).toBe(0);
  });
  it('psn.t1.mire-newt-venom (4339): 1d4, and a Push of 1" straight away from the attacker', () => {
    const t = struck('psn.t1.mire-newt-venom', 4, 2);
    expect(u(t).hp).toBe(10);
    expect(u(t).sq).toBe(t.sq(3, 0));
  });
  it('psn.t1.rotgut-toxin (4340): adds 1d6 poison damage', () => {
    expect(u(struck('psn.t1.rotgut-toxin', 6, 6)).hp).toBe(20 - 8 - 6);
  });
  it('psn.t1.salt-widow-venom (4341): 1d6, and neither Climb nor Jump until the round ends', () => {
    const t = struck('psn.t1.salt-widow-venom', 6, 4);
    expect(u(t).hp).toBe(8);
    expect([has(t, 'noClimb'), has(t, 'noJump')]).toEqual([true, true]);
    over(t);
    expect([has(t, 'noClimb'), has(t, 'noJump')]).toEqual([false, false]);
  });
  it('psn.t1.ashmoth-dust (4342): 1d6, a Light Source of 1", and neither Hidden nor Invisible until the round ends', () => {
    // Invisible: the blow is rolled with Disadvantage, two d10.
    const t = duel('psn.t1.ashmoth-dust', { ...ARMED, hidden: true, cond: { invisible: true } });
    t.dice([10, 5], [10, 5], [6, 4]).act('attack:0', 'B');
    t.free();
    expect(u(t).hp).toBe(8);
    expect([hasCond(u(t), 'hidden'), hasCond(u(t), 'invisible')]).toEqual([false, false]);
    expect(best(t.s, 'light', t.id('B'), 'max')).toBe(1);
    t.run((g) => { const b = g.s.units[t.id('B')]; addCond(g, b, 'hidden'); addCond(g, b, 'invisible'); });
    expect([hasCond(u(t), 'hidden'), hasCond(u(t), 'invisible')]).toEqual([false, false]);
    over(t).run((g) => { addCond(g, g.s.units[t.id('B')], 'invisible'); });
    expect(hasCond(u(t), 'invisible')).toBe(true);
    expect(best(t.s, 'light', t.id('B'), 'max')).toBe(null);
  });
  it('psn.t1.blackbriar-sap (4343): 1d6, and its melee attacks deal 2 less until the round ends', () => {
    const t = struck('psn.t1.blackbriar-sap', 6, 4);
    expect(u(t).hp).toBe(8);
    t.end().start('B').dice([8, 5]).act('attack:0', 'A');
    expect(u(t, 'A').hp).toBe(20 - 3);
  });
  it('psn.t1.toadspit-extract (4344): 1d6, and no Reactions until the round ends', () => {
    const t = struck('psn.t1.toadspit-extract', 6, 4);
    expect(u(t).hp).toBe(8);
    expect(canReact(t.s, u(t))).toBe(false);
    expect(canReact(over(t).s, u(t))).toBe(true);
  });
  it('psn.t1.hookvine-milk (4345): 1d6, and no movement that an ally grants, though its own', () => {
    const t = table({ rows: ['.AB....', '..C....'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t1.hookvine-milk', q: 1 }] } }, B: PLAIN, C: PLAIN } });
    t.start('A').act('item:1', { o: [0] }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect(u(t).hp).toBe(8);
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('C') })).toMatch(/stops you/);
    expect(moveNo(t.s, u(t), 'walk', { granted: 1, by: t.id('B') })).toBe(null);
    expect(moveNo(t.s, u(t), 'walk')).toBe(null);
    expect(moveNo(over(t).s, u(t), 'walk', { granted: 1, by: t.id('C') })).toBe(null);
  });
  it('psn.t1.pale-ichor (4346): 1d6, and Speed 1" less until the round ends', () => {
    const t = duel('psn.t1.pale-ichor'), was = speed(t.s, u(t));
    t.dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect(u(t).hp).toBe(8);
    expect(speed(t.s, u(t))).toBe(was - 2);
    expect(speed(over(t).s, u(t))).toBe(was);
  });
  it('psn.t1.grave-eel-slime (4347): 1d6, and no benefit from Cover until the round ends', () => {
    const t = struck('psn.t1.grave-eel-slime', 6, 4);
    expect(u(t).hp).toBe(8);
    expect(has(t, 'noCover', { from: 'terrain' })).toBe(true);
    over(t);
    expect(has(t, 'noCover', { from: 'terrain' })).toBe(false);
  });
  it('psn.t1.hagthorn-resin (4348): 1d6, and no NRG can be restored until the round ends', () => {
    const t = struck('psn.t1.hagthorn-resin', 6, 4, { rec: { cls: 'cls.wizard', lvl: 3 } });
    expect(u(t).hp).toBe(8);
    t.set((s) => { s.units[t.id('B')].nrg = 0; }).run((g) => { gainNrg(g, g.s.units[t.id('B')], 1, 'test'); });
    expect(u(t).nrg).toBe(0);
    over(t).set((s) => { s.units[t.id('B')].nrg = 0; }).run((g) => { gainNrg(g, g.s.units[t.id('B')], 1, 'test'); });
    expect(u(t).nrg).toBe(1);
  });
  it('psn.t1.greenadder-venom (4349): 1d6, and 1 more for each Wound of the target', () => {
    const t = duel('psn.t1.greenadder-venom', {});
    t.set((s) => { s.units[t.id('B')].wounds = 2; }).dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect(u(t).hp).toBe(20 - 8 - 4 - 2);
  });
});
