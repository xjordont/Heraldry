import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Op } from '../../src/engine/types.ts';
import { best, flag, hasCond, spurns, sum, unwarded } from '../../src/engine/query.ts';
import { addCond, canHeal, canReact, gear, heal } from '../../src/engine/unit.ts';
import { moveNo } from '../../src/engine/move.ts';
import { mayContest } from '../../src/engine/object.ts';

beforeAll(async () => { await ready('poison-3', 'poison-2', 'class-1', 'potion-1', 'monsters-basic'); });

const PLAIN = { plain: [0, 0, 0, 0] as [number, number, number, number], side: 1 as const };
const SWORD = { e: 'wpn.longsword', q: 1, slot: 'main' as const };
/** A strikes B, 20 HP and no armour unless `b` says otherwise, with a coated Longsword (1d10, +3 STR). `C` is A's ally. */
const duel = (poison: string, b: Record<string, unknown> = {}, rows = ['.AB........', '..........C'], extra: Record<string, any> = {}, a: Record<string, unknown> = {}): Table => {
  const t = table({ rows, who: {
    A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: poison, q: 2 }] }, ...a },
    B: { ...PLAIN, ...b }, C: { plain: [0, 0, 0, 0] }, ...extra } });
  return t.start('A').act('item:1', { o: [0] });
};
type D = [number, number][];
const dn = (d: number, n: number, face = 2): D => Array.from({ length: n }, () => [d, face]);
const d6 = (n: number, f = 2) => dn(6, n, f), d8 = (n: number, f = 2) => dn(8, n, f);
/** The blow rolls 5 (8 damage), then the dice of the poison, then whatever else the script holds. */
const hit = (t: Table, dice: D, who = 'B'): Table => { t.dice([10, 5], ...dice).act('attack:0', who); expect(t.left).toBe(0); return t.free(); };
const struck = (poison: string, dice: D, b: Record<string, unknown> = {}): Table => hit(duel(poison, b), dice);
const u = (t: Table, who = 'B') => t.u(who);
const flagB = (t: Table, q: Parameters<typeof flag>[1], e: Record<string, unknown> = {}, by?: string) => flag(t.s, q, t.id('B'), { e, ...(by ? { by: t.id(by), tgt: t.id(by) } : {}) });
const over = (t: Table): Table => t.end().round();
const gainHp = (t: Table): number => { const was = u(t).hp; t.run((g) => { heal(g, g.s.units[t.id('B')], 5); }); return u(t).hp - was; };
const los = (t: Table) => best(t.s, 'sight', t.id('B'), 'min');
const CASTER = { rec: { cls: 'cls.wizard', lvl: 3, powers: ['pow.arcane.arcane-dart'] }, nrg: 6 };

let n = 0;
/** Runs ops as an effect of `who` that comes from the entry `ent`. */
const run = (t: Table, who: string, ops: unknown[], ent: string): void => {
  const p = `${ent}.p${n++}`;
  C.addProg(`${p}#do`, ent, ops as Op[]);
  t.run((g) => g.push('prog', { c: ctx({ self: t.id(who), tgt: t.id(who), by: t.id(who), own: t.id(who), ent }), ps: [{ p: `${p}#do`, i: 0 }] }));
};

describe('Tier 4 poisons', () => {
  it('psn.t4.basilisk-gall (4405): 1d6, Stunned, +4 AV and no forced movement until the round ends', () => {
    const t = struck('psn.t4.basilisk-gall', d6(1));
    expect(u(t).hp).toBe(20 - 8 - 2);
    expect(hasCond(u(t), 'stunned')).toBe(true);
    expect(sum(t.s, 'av', t.id('B'))).toBe(4);
    expect(flagB(t, 'noForced', { kind: 'push' }, 'A')).toBe(true);
    over(t);
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
    expect(flagB(t, 'noForced', { kind: 'push' }, 'A')).toBe(false);
  });
  it('psn.t4.chimera-venom (4406): 2d6 poison and 2d6 fire, and the Immune to poison still take the fire', () => {
    expect(u(struck('psn.t4.chimera-venom', d6(4))).hp).toBe(20 - 8 - 8);
    const t = duel('psn.t4.chimera-venom', { rules: [] , m: 'mon.undead-warrior', plain: undefined }), av = u(t).av;
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 60; });
    hit(t, d6(4));
    expect(u(t).hp).toBe(60 - (8 - av) - 4);
  });
  it("psn.t4.medusas-breath (4407): 2d8, LOS 2\" and Immobilized until the round ends", () => {
    const t = struck('psn.t4.medusas-breath', d8(2));
    expect(u(t).hp).toBe(8);
    expect([los(t), hasCond(u(t), 'immobilized')]).toEqual([2, true]);
    over(t);
    expect([los(t), hasCond(u(t), 'immobilized')]).toEqual([null, false]);
  });
  it('psn.t4.drakescour-acid (4408): 3d6 acid and no poison, so the Immune to poison take it too', () => {
    const t = duel('psn.t4.drakescour-acid', { m: 'mon.undead-warrior', plain: undefined }), av = u(t).av;
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 60; });
    hit(t, d6(3));
    expect(u(t).hp).toBe(60 - (8 - av) - 6);
  });
  it('psn.t4.nightmare-extract (4409): 3d6, no Advantage and no allied bonus until the round ends, but healing', () => {
    const t = struck('psn.t4.nightmare-extract', d6(3), { side: 1 });
    expect(u(t).hp).toBe(6);
    expect(flagB(t, 'noAdv')).toBe(true);
    t.set((s) => { s.units[t.id('C')].side = 1; });
    const sp = (k: string) => spurns(t.s, t.id('B'), t.id('C'), k);
    expect([sp('bonus'), sp('thp'), sp('ap'), sp('hp')]).toEqual([true, true, true, false]);
    over(t);
    expect([flagB(t, 'noAdv'), sp('bonus')]).toEqual([false, false]);
  });
  it('psn.t4.corpsefire-ichor (4410): 3d6, and 3d6 more on Undead alone', () => {
    expect(u(struck('psn.t4.corpsefire-ichor', d6(3))).hp).toBe(6);
    const t = duel('psn.t4.corpsefire-ichor', { m: 'mon.goblin', plain: undefined });
    t.set((s) => { const g = s.units[t.id('B')]; g.hp = g.hpMax = 60; });
    const av = u(t).av;
    hit(t, d6(3));
    expect(u(t).hp).toBe(60 - (8 - av) - 6);
  });
  it('psn.t4.mournblade-distillate (4411): 3d6, then 5 Temporary HP until the round ends and 1 NRG', () => {
    const t = duel('psn.t4.mournblade-distillate', {}, undefined, {}, { ...{ nrg: 0 }, rec: { cls: 'cls.wizard', lvl: 3, items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t4.mournblade-distillate', q: 2 }] } });
    t.set((s) => { s.units[t.id('A')].nrg = 0; });
    hit(t, d6(3));
    expect([u(t, 'A').thp, u(t, 'A').nrg]).toEqual([5, 1]);
    over(t);
    expect(u(t, 'A').thp).toBe(0);
  });
  it('psn.t4.mournblade-distillate (4411): nothing for the attacker when no poison damage is dealt', () => {
    const t = duel('psn.t4.mournblade-distillate', { m: 'mon.undead-warrior', plain: undefined });
    hit(t, d6(3));
    expect([u(t, 'A').thp, u(t).hp < 20]).toEqual([0, true]);
  });
  it('psn.t4.gorgon-resin (4412): 3d6, then AV is 0 until the round ends, not for this blow', () => {
    const t = struck('psn.t4.gorgon-resin', d6(3), { av: 2 });
    expect(u(t).hp).toBe(20 - 6 - 6);
    t.dice([10, 2], [10, 2]).act('attack:0', 'B');
    expect(u(t).hp).toBe(8 - 5);
    const v = struck('psn.t4.gorgon-resin', d6(3), { av: 2 });
    over(v).start('A').dice([10, 3]).act('attack:0', 'B');
    expect(u(v).hp).toBe(8 - 4);
  });
  it('psn.t4.kraken-venom (4413): 3d6, pulled 4" toward the attacker, and no willing step away until the round ends', () => {
    const t = table({ rows: ['.A.....B...'], who: { A: { plain: [0, 3, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1 }, { e: 'psn.t4.kraken-venom', q: 1 }] } }, B: { ...PLAIN, hp: 80 } } });
    t.set((s) => { s.units[t.id('B')].hpMax = s.units[t.id('B')].hp = 80; }).start('A').act('item:1', { o: [0] }).act('attack:0', 'B');
    expect(u(t).hp).toBeLessThan(80);
    expect(u(t).sq).toBe(t.sq(3, 0));
    t.end().start('B');
    const can = (x: number) => !!legal.path(t.s, t.id('B'), 'walk', t.sq(x, 0), []);
    expect([can(2), can(4)]).toEqual([true, false]);
    t.end().round().start('B');
    expect(can(4)).toBe(true);
  });
  it('psn.t4.dire-widow-ichor (4414): the already Wounded lose all AP and are Immobilized', () => {
    const t = struck('psn.t4.dire-widow-ichor', d6(3), { rec: { wounds: 1 } });
    expect([u(t).ap, hasCond(u(t), 'immobilized')]).toEqual([0, true]);
    over(t);
    expect(hasCond(u(t), 'immobilized')).toBe(false);
  });
  it('psn.t4.dire-widow-ichor (4414): neither for the unwounded, nor for a Wound that this blow gives', () => {
    const t = struck('psn.t4.dire-widow-ichor', d6(3));
    expect([u(t).ap > 0, hasCond(u(t), 'immobilized')]).toEqual([true, false]);
    const k = duel('psn.t4.dire-widow-ichor', { hp: 5 });
    k.dice([10, 5], ...d6(3), [20, 10]).act('attack:0', 'B');
    expect([u(k).wounds, hasCond(u(k), 'immobilized')]).toEqual([1, false]);
  });
  it('psn.t4.hollow-moon-toxin (4415): no Powers from them, and no beneficial ones on them, until the round ends (R-105)', () => {
    const t = struck('psn.t4.hollow-moon-toxin', d6(3));
    expect(u(t).hp).toBe(6);
    const no = (h: boolean) => flagB(t, 'noPower', { harmful: h, scroll: false, ent: 'pow.arcane.arcane-dart' });
    expect([no(false), no(true), flagB(t, 'noPower', { harmful: false, scroll: true })]).toEqual([true, true, false]);
    const tg = (h: boolean) => flagB(t, 'untargetable', { what: 'power', harmful: h, kind: 'ally' }, 'C');
    expect([tg(false), tg(true)]).toEqual([true, false]);
    over(t);
    expect([no(false), tg(false)]).toEqual([false, false]);
  });
  it('psn.t4.emperor-scorpion-venom (4416): 4d6 and nothing else', () => {
    const t = struck('psn.t4.emperor-scorpion-venom', d6(4));
    expect(u(t).hp).toBe(4);
    expect(u(t).rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
  });
  it('psn.t4.void-leech-sap (4417): the target loses 1d4 NRG and the attacker gains what was lost', () => {
    const go = (had: number, face: number) => {
      const t = duel('psn.t4.void-leech-sap', CASTER, undefined, {}, { rec: { cls: 'cls.wizard', lvl: 5, items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t4.void-leech-sap', q: 2 }] } });
      t.set((s) => { s.units[t.id('A')].nrg = 0; s.units[t.id('B')].nrg = had; });
      hit(t, [...d6(3), [4, face]]);
      return [u(t).nrg, u(t, 'A').nrg];
    };
    expect(go(6, 3)).toEqual([3, 3]);
    expect(go(1, 4)).toEqual([0, 1]);
  });
  it('psn.t4.pale-queens-kiss (4418): a Wounded Hero takes 1 more Wound, an unwounded one none', () => {
    expect(u(struck('psn.t4.pale-queens-kiss', d6(2), { rec: { wounds: 1 } })).wounds).toBe(2);
    expect(u(struck('psn.t4.pale-queens-kiss', d6(2))).wounds).toBe(0);
    const k = duel('psn.t4.pale-queens-kiss', { hp: 5 });
    k.dice([10, 5], ...d6(2), [20, 10]).act('attack:0', 'B');
    expect(u(k).wounds).toBe(1);
  });
  it('psn.t4.grave-orchid-distillate (4419): at 0 HP, one chosen enemy within 3" of them takes 1d6', () => {
    const t = duel('psn.t4.grave-orchid-distillate', { hp: 5 }, ['.AB..D.....', '..........C'], { D: { ...PLAIN } });
    hit(t, [...d6(3), [20, 10], [6, 4]]);
    expect(u(t, 'D').hp).toBe(16);
    expect(u(t, 'A').hp).toBe(20);
  });
  it('psn.t4.grave-orchid-distillate (4419): nobody 4" away, and nothing while the target stands', () => {
    const t = duel('psn.t4.grave-orchid-distillate', { hp: 5 }, ['.AB...D....', '..........C'], { D: { ...PLAIN } });
    hit(t, [...d6(3), [20, 10]]);
    expect(u(t, 'D').hp).toBe(20);
    const v = duel('psn.t4.grave-orchid-distillate', {}, ['.AB..D.....', '..........C'], { D: { ...PLAIN } });
    hit(v, d6(3));
    expect(u(v, 'D').hp).toBe(20);
  });
  it('psn.t4.grave-orchid-distillate (4419): also from where a defeated Monster fell', () => {
    const t = duel('psn.t4.grave-orchid-distillate', { m: 'mon.goblin', plain: undefined, hp: 2 }, ['.AB..D.....', '..........C'], { D: { ...PLAIN } });
    hit(t, [...d6(3), [6, 4]]);
    expect(u(t, 'D').hp).toBe(16);
  });
  it('psn.t4.corpsefire-ichor (4410): the second 3d6 on a Summon too', () => {
    const t = duel('psn.t4.corpsefire-ichor');
    run(t, 'B', [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 'near', act: false }], 'pow.fx.imp');
    const imp = t.s.units.find((x) => x.kind === 'summon')!;
    t.set((s) => { const x = s.units[imp.id]; x.hp = x.hpMax = 60; x.sq = t.sq(1, 1); });
    const av = t.s.units[imp.id].av;
    t.dice([10, 5], ...d6(6)).act('attack:0', imp.id);
    expect([t.left, t.s.units[imp.id].hp]).toEqual([0, 60 - (8 - av) - 12]);
  });
  // Corrected by the auditor. 1497: "Monsters do not add ability score modifiers to weapon attack damage unless a rule says otherwise." 1766: "A Summon may make
  // each weapon attack their AP allows". So the attacks of Monsters are weapon attacks (R-69, R-131).
  it('psn.t4.hellmantis-toxin (4420): the attacks of a Monster are weapon attacks, so it makes none', () => {
    const t = duel('psn.t4.hellmantis-toxin', { m: 'mon.dire-wolf', plain: undefined });
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 60; });
    hit(t, d6(4));
    expect(flagB(t, 'noAttack', { how: 'melee' })).toBe(true);
  });
  it('psn.t4.hellmantis-toxin (4420): 4d6, then no Hands items and no weapon attacks until the round ends', () => {
    const t = struck('psn.t4.hellmantis-toxin', d6(4), { rec: { items: [SWORD, { e: 'shd.targe', q: 1, slot: 'off' }] } });
    expect(u(t).hp).toBe(4);
    t.end().start('B');
    expect(t.no('attack:0', 'A')).not.toBe(null);
    expect(gear(t.s, u(t)).shield).toBe(null);
    t.end().round().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  it('psn.t4.moonwell-corruption (4421): 3d6, ends a bonus that a Power gives the target, and leaves conditions', () => {
    const t = duel('psn.t4.moonwell-corruption');
    run(t, 'B', [{ op: 'grant', to: 'self', rule: { name: 'Blessing', mods: [{ q: 'check', v: 2 }] }, until: 'adventure' }], 'pow.fx.blessing');
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed'); });
    expect(sum(t.s, 'check', t.id('B'))).toBe(2);
    hit(t, d6(3));
    expect([u(t).hp, sum(t.s, 'check', t.id('B')), hasCond(u(t), 'slowed')]).toEqual([6, 0, true]);
  });
  it('psn.t4.crownbreaker-venom (4422): 4d6, and no contesting until the round ends', () => {
    const t = struck('psn.t4.crownbreaker-venom', d6(4));
    expect(mayContest(t.s, u(t))).toBe(false);
    expect(mayContest(over(t).s, u(t))).toBe(true);
  });
  it('psn.t4.leviathan-black (4423): 4d6, in full against Resistance to poison, which halves another coating', () => {
    const id = 'fx.poison-3.hardy';
    if (!C.rules.has(id)) C.addRule(id, id, { name: 'Hardy', mods: [{ q: 'resist', v: 'poison' }] });
    expect(u(struck('psn.t4.emperor-scorpion-venom', d6(4), { rules: [id] })).hp).toBe(20 - 8 - 4);
    expect(u(struck('psn.t4.leviathan-black', d6(4), { rules: [id] })).hp).toBe(20 - 8 - 8);
  });
  it('psn.t4.saintkiller-toxin (4424): 3d8, and on who knows a Prayer 1d8 more and no Powers', () => {
    const plain = struck('psn.t4.saintkiller-toxin', d8(3));
    expect(u(plain).hp).toBe(6);
    expect(flagB(plain, 'noPower', { scroll: false })).toBe(false);
    const t = struck('psn.t4.saintkiller-toxin', d8(4, 1), { rec: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.healing-touch'] } });
    expect(u(t).hp).toBe(20 - 8 - 4);
    expect([flagB(t, 'noPower', { scroll: false }), flagB(t, 'noPower', { scroll: true })]).toEqual([true, false]);
    expect(flagB(over(t), 'noPower', { scroll: false })).toBe(false);
  });
});

describe('Bosses, Large bodies, and limits', () => {
  it('psn.t4.basilisk-gall (4405): a Boss is not Stunned (10165)', () => {
    const t = duel('psn.t4.basilisk-gall', { m: 'mon.the-last-colossus', plain: undefined }, ['.AB.........', '............', '..........C.']);
    t.dice([10, 10], [10, 9], ...d6(1, 6)).act('attack:0', 'B');
    expect(hasCond(u(t), 'stunned')).toBe(false);
  });
  it('psn.t4.pale-queens-kiss (4418): no Wound when the Immune to poison take none of it, nor for a Monster', () => {
    const t = duel('psn.t4.pale-queens-kiss', { m: 'mon.goblin', plain: undefined });
    t.set((s) => { const g = s.units[t.id('B')]; g.hp = g.hpMax = 60; });
    hit(t, d6(2));
    expect(u(t).wounds).toBe(0);
  });
  it('psn.t5.widowmaker-supreme (4446): the two extra dice are poison, so the Immune to poison take neither', () => {
    const t = duel('psn.t5.widowmaker-supreme', { m: 'mon.undead-warrior', plain: undefined });
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 60; });
    const av = u(t).av;
    t.dice([10, 10], [10, 1], ...d6(7, 6)).act('attack:0', 'B');
    expect(u(t).hp).toBe(60 - (14 - av));
  });
});

describe('Tier 5 poisons', () => {
  it('psn.t5.ichor-of-the-abyss (4430): 5d6', () => {
    expect(u(struck('psn.t5.ichor-of-the-abyss', d6(5))).hp).toBe(2);
  });
  it('psn.t5.black-lotus (4431): 3d8, and +1 AP to the attacker only on a fall to 0 HP', () => {
    const t = duel('psn.t5.black-lotus'), was = u(t, 'A').ap;
    hit(t, d8(3));
    expect(u(t, 'A').ap).toBe(was - 1);
    const k = duel('psn.t5.black-lotus', { hp: 5 });
    hit(k, [...d8(3), [20, 10]]);
    expect(u(k, 'A').ap).toBe(was);
  });
  it('psn.t5.world-serpent-venom (4432): no moving, healing, or Reactions until the round ends', () => {
    const t = struck('psn.t5.world-serpent-venom', d6(4));
    expect(u(t).hp).toBe(4);
    expect([moveNo(t.s, u(t), 'walk') !== null, moveNo(t.s, u(t), 'shift') !== null, gainHp(t), canReact(t.s, u(t))]).toEqual([true, true, 0, false]);
    over(t);
    expect([moveNo(t.s, u(t), 'walk'), gainHp(t), canReact(t.s, u(t))]).toEqual([null, 5, true]);
  });
  it('psn.t5.moonless-kiss (4433): all remaining AP is lost, and a Monster takes the substitute (7582)', () => {
    const t = struck('psn.t5.moonless-kiss', d6(4));
    expect([u(t).hp, u(t).ap]).toEqual([4, 0]);
    const d = duel('psn.t5.moonless-kiss');
    run(d, 'B', [{ op: 'grant', to: 'self', rule: { name: 'Blessing', mods: [{ q: 'check', v: 2 }] }, until: 'adventure' }], 'pow.fx.blessing');
    hit(d, d6(4));
    expect(sum(d.s, 'check', d.id('B'))).toBe(0);
    const m = duel('psn.t5.moonless-kiss', { m: 'mon.dire-wolf', plain: undefined });
    m.set((s) => { const w = s.units[m.id('B')]; w.hp = w.hpMax = 60; });
    hit(m, d6(4));
    expect(Boolean(u(m).mon?.shaken || u(m).mon?.shakenNow)).toBe(true);
  });
  it('psn.t5.death-angel-ichor (4434): a Hero brought to 0 HP can still be healed, as only a return from death is blocked (R-106)', () => {
    const t = struck('psn.t5.death-angel-ichor', [...d6(4), [20, 5]], { hp: 10 });
    expect(u(t).hp).toBe(0);
    expect([gainHp(t), flagB(t, 'noRise')]).toEqual([5, false]);
    const v = struck('psn.t5.death-angel-ichor', d6(4));
    expect(flagB(v, 'noRise')).toBe(false);
  });
  it('psn.t5.eclipse-extract (4435): LOS 0" and no allied ability may choose them until the round ends', () => {
    const t = struck('psn.t5.eclipse-extract', d6(4));
    expect(los(t)).toBe(0);
    const tg = (what: string, kind: string) => flagB(t, 'untargetable', { what, kind, harmful: false }, 'C');
    expect([tg('power', 'ally'), tg('ability', 'ally'), tg('power', 'enemy'), tg('item', 'ally')]).toEqual([true, true, false, true]);
    // D-412, owner: scrolls, items, and Talents of allies too.
    expect([tg('scroll', 'ally'), tg('talent', 'ally')]).toEqual([true, true]);
    over(t);
    expect([los(t), tg('power', 'ally')]).toEqual([null, false]);
  });
  it('psn.t5.void-widow-venom (4436): no benefit from armour or shield until the round ends', () => {
    const t = struck('psn.t5.void-widow-venom', [[8, 1], ...d6(5, 1)], { rec: { items: [{ e: 'arm.brigandine', q: 1, slot: 'chest' }, { e: 'shd.targe', q: 1, slot: 'off' }] } });
    expect([gear(t.s, u(t)).chest, gear(t.s, u(t)).shield, unwarded(t.s, u(t))]).toEqual([null, null, true]);
    over(t);
    expect([!!gear(t.s, u(t)).chest, !!gear(t.s, u(t)).shield]).toEqual([true, true]);
  });
  it('psn.t5.godsbane-distillate (4437): all NRG is lost by who knows a Power, and by no other', () => {
    const t = struck('psn.t5.godsbane-distillate', d8(4, 1), CASTER);
    expect(u(t).nrg).toBe(0);
    const v = duel('psn.t5.godsbane-distillate', { nrg: 3 });
    v.set((s) => { s.units[v.id('B')].nrg = 3; });
    hit(v, d8(4));
    expect([u(v).hp, u(v).nrg]).toEqual([4, 3]);
  });
  it('psn.t5.grave-kings-bile (4438): every enemy within 2" of the target takes 1d6, not the target again', () => {
    const t = duel('psn.t5.grave-kings-bile', {}, ['.AB.D.E....', '..........C'], { D: { ...PLAIN }, E: { ...PLAIN } });
    hit(t, [...d6(5), [6, 3]]);
    expect([u(t).hp, u(t, 'D').hp, u(t, 'E').hp, u(t, 'A').hp]).toEqual([2, 17, 20, 20]);
  });
  it('psn.t5.dream-eater-venom (4439): 4d6, and no Powers or Special Abilities until the round ends', () => {
    const t = struck('psn.t5.dream-eater-venom', d6(4));
    expect(u(t).hp).toBe(4);
    expect([flagB(t, 'noPower', { scroll: false }), flagB(t, 'noPower', { scroll: true }), flagB(t, 'noAiSteps')]).toEqual([true, false, true]);
    expect(sum(t.s, 'costAp', t.id('B'), { e: { kind: 'react', ent: 'tal.fighter.counter-attack' } })).toBe(99);
    expect(sum(t.s, 'costAp', t.id('B'), { e: { kind: 'react', ent: 'react.dodge' } })).toBe(0);
    expect(flagB(over(t), 'noPower', { scroll: false })).toBe(false);
  });
  it('psn.t5.dream-eater-venom (4439): Advantage on the dice against a Sleeping target', () => {
    const t = duel('psn.t5.dream-eater-venom');
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'sleeping'); });
    t.dice([10, 3], [10, 3], [10, 3], ...d6(5, 2)).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('psn.t5.phoenix-eater-toxin (4440): no healing and no return until the round ends', () => {
    const t = struck('psn.t5.phoenix-eater-toxin', d6(4));
    expect([gainHp(t), flagB(t, 'noRise')]).toEqual([0, true]);
    over(t);
    expect([gainHp(t), flagB(t, 'noRise')]).toEqual([5, false]);
  });
  it('psn.t5.crown-of-flies-resin (4441): with AP left, 1 AP is lost and Checks are at -2', () => {
    const t = duel('psn.t5.crown-of-flies-resin'), was = u(t).ap;
    hit(t, d6(4));
    expect([u(t).ap, sum(t.s, 'check', t.id('B'))]).toEqual([was - 1, -2]);
    expect(sum(over(t).s, 'check', t.id('B'))).toBe(0);
    const one = struck('psn.t5.crown-of-flies-resin', d6(4), { ap: 1 });
    expect([u(one).ap, sum(one.s, 'check', one.id('B'))]).toEqual([0, -2]);
    const none = struck('psn.t5.crown-of-flies-resin', d6(4), { ap: 0 });
    expect(sum(none.s, 'check', none.id('B'))).toBe(0);
  });
  it('psn.t5.starless-ichor (4442): the attacker may teleport up to 6" after the attack', () => {
    const t = duel('psn.t5.starless-ichor');
    const was = u(t, 'A').sq;
    t.say('D1');
    t.dice([10, 5], ...d6(5)).act('attack:0', 'B');
    expect(u(t).hp).toBe(2);
    expect([was, u(t, 'A').sq]).toEqual([t.sq(1, 0), t.sq(3, 0)]);
  });
  it('psn.t5.krakenheart-venom (4443): slid up to 6" as the attacker chooses, and no willing movement', () => {
    const t = struck('psn.t5.krakenheart-venom', d6(5));
    expect(u(t).hp).toBe(2);
    expect([moveNo(t.s, u(t), 'walk') !== null, moveNo(t.s, u(t), 'shift') !== null]).toEqual([true, true]);
    expect(t.asked.some((q) => /slide/i.test(q.title ?? ''))).toBe(true);
    expect(moveNo(over(t).s, u(t), 'walk')).toBe(null);
  });
  it('psn.t5.krakenheart-venom (4443): the attacker may take them 6" away in one straight run', () => {
    const t = duel('psn.t5.krakenheart-venom');
    t.say('East, 6');
    hit(t, d6(5));
    expect(u(t).sq).toBe(t.sq(8, 0));
  });
  it('psn.t5.false-mercy (4444): nothing from an ally within 6", everything from one farther off', () => {
    const t = duel('psn.t5.false-mercy', {}, ['.AB.....DE', '..........C'], { D: { ...PLAIN }, E: { ...PLAIN } } );
    hit(t, d6(4));
    expect([spurns(t.s, t.id('B'), t.id('D'), 'bonus'), spurns(t.s, t.id('B'), t.id('E'), 'hp')]).toEqual([true, false]);
    over(t);
    expect(spurns(t.s, t.id('B'), t.id('D'), 'bonus')).toBe(false);
  });
  it('psn.t5.tomb-sun-elixir (4445): 4d6 poison, and 4d6 holy on Undead, who take no poison', () => {
    expect(u(struck('psn.t5.tomb-sun-elixir', d6(4))).hp).toBe(4);
    const t = duel('psn.t5.tomb-sun-elixir', { m: 'mon.undead-warrior', plain: undefined });
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 60; });
    const av = u(t).av;
    hit(t, d6(8));
    expect(u(t).hp).toBe(60 - (8 - av) - 8);
  });
  it('psn.t5.widowmaker-supreme (4446): 2d6 more on a Critical Hit, and no die explodes', () => {
    expect(u(struck('psn.t5.widowmaker-supreme', d6(5, 1))).hp).toBe(20 - 8 - 5);
    const t = duel('psn.t5.widowmaker-supreme');
    t.set((s) => { const w = s.units[t.id('B')]; w.hp = w.hpMax = 80; });
    t.dice([10, 10], [10, 1], ...d6(7, 6)).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(u(t).hp).toBe(80 - (10 + 1 + 3) - 42);
  });
  it('psn.t5.oblivion-sap (4447): 5d6, and ends a form of the target, but no other bonus', () => {
    const t = duel('psn.t5.oblivion-sap');
    run(t, 'B', [{ op: 'grant', to: 'self', rule: { name: 'Beast Shape', tags: ['form'], mods: [{ q: 'av', v: 1 }] }, until: 'adventure' }], 'pow.fx.shape');
    run(t, 'B', [{ op: 'grant', to: 'self', rule: { name: 'Blessing', mods: [{ q: 'check', v: 2 }] }, until: 'adventure' }], 'pow.fx.blessing');
    hit(t, d6(5));
    expect([sum(t.s, 'av', t.id('B')), sum(t.s, 'check', t.id('B'))]).toEqual([0, 2]);
  });
  it('psn.t5.oblivion-sap (4447): ends the summon that is the target', () => {
    const t = duel('psn.t5.oblivion-sap');
    run(t, 'B', [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 'near', act: false }], 'pow.fx.call');
    const imp = t.s.units.find((x) => x.kind === 'summon')!;
    t.set((s) => { const x = s.units[imp.id]; x.hp = x.hpMax = 60; x.sq = t.sq(1, 1); });
    t.free().act('attack:0', imp.id);
    expect(t.s.units[imp.id].at).not.toBe('board');
  });
  it('psn.t5.neverwake-venom (4448): 4d8, all AP lost, and no Reactions until the round ends', () => {
    const t = struck('psn.t5.neverwake-venom', d8(4));
    expect([u(t).hp, u(t).ap, canReact(t.s, u(t))]).toEqual([4, 0, false]);
    expect(canReact(over(t).s, u(t))).toBe(true);
  });
  it("psn.t5.enders-draught (4449): 6d6, no healing, and 1 Wound more for a Hero brought to 0 HP", () => {
    const t = struck('psn.t5.enders-draught', d6(6, 1));
    expect([u(t).hp, gainHp(t), u(t).wounds]).toEqual([6, 0, 0]);
    const k = struck('psn.t5.enders-draught', [...d6(6, 1), [20, 5]], { hp: 10 });
    expect([u(k).hp, u(k).wounds]).toEqual([0, 2]);
  });
});
