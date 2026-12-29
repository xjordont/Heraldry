// RC531 follow-ups (lane fol2): places where the game must change to match the final text of source/Heraldry_RC531.md.
// Every expected result is worked out by hand from that text. Numbers in names are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import { load, scene } from '../scenario/kit.ts';
import { G2 } from '../../src/engine/space.ts';
import { setDb as setCampDb } from '../../src/campaign/core.ts';
import { isConsumable, isMundane } from '../../src/campaign/outcomes.ts';
import { losToSq } from '../../src/engine/space.ts';
import { ctx } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import type { NatAttack, Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const rule = (id: string, r: RuleSpec): void => { C.rules.delete(id); C.addRule(id, id, r); };
let db: Db;
beforeAll(async () => {
  await load('scn-ashlands-1', 'scn-greenmark-1', 'scn-greenmark-2', 'scn-greenmark-3', 'scn-mire-1', 'scn-mire-3');
  db = await ready('gear', 'scroll-1', 'scroll-2', 'monsters-basic', 'class-6', 'sorcery-1');
  const was = D;
  NAT['fx.bite'] = { id: 'fx.bite', name: 'Bite', kind: 'melee', reach: 1, dmg: [{ roll: '1d8', type: 'blunt' }] } as NatAttack;
  rule('fx.decree', { name: 'Decree', acts: [{ id: 'step', cost: {}, do: [{ op: 'damage', to: 'enemies(self, 12)', roll: '1', type: 'psychic' }] }] });
  // A Boss with one AI Step that deals 1 psychic damage to every enemy within 12", and a 1d8 Bite (the Boss rules of 10258 to 10272).
  MON['fx.lord'] = { id: 'fx.lord', name: 'Lord', kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 1, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.bite'], boss: true, ai: [{ id: 'fx.decree', n: 1, name: 'Decree', ends: false }] } as unknown as ActorProfile;
  // Whoever carries it holds every enemy within 3" in place: an Aura with an unconditional noMove, a restriction that a Boss is spared.
  rule('fx.hold', { name: 'Holding Aura', aura: [{ r: 3, who: 'enemy', mods: [{ q: 'noMove' }] }] });
  // The same reach, with only a penalty to AV: no restriction.
  rule('fx.weak', { name: 'Weakening Aura', aura: [{ r: 3, who: 'enemy', mods: [{ q: 'av', v: -1 }] }] });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

describe('j. A scroll that teleports another combatant (1391, 4551, R-198)', () => {
  it('1391 with 4551: a scroll that sends somebody else keeps the place within its own printed Range of the reader, and in the reader\'s LOS', () => {
    // A made-up scroll: "Range 6\": teleport the target up to 10\"." The Range is measured from the reader A, the 10\" from B.
    const S = 'scr.fx.fol2-fling';
    C.uses.delete(S); C.uses.set(S, C.addAct(`${S}#use`, S, { id: 'use', cost: {}, target: [{ t: 'unit', who: 'any', range: 6 }], do: [{ op: 'teleport', who: 't0', d: 10, los: false }] } as never));
    const t = table({ rows: ['A..B' + '.'.repeat(20), '.'.repeat(24), '.'.repeat(24)], who: { A: { plain: [0, 0, 0, 0], ap: 3 }, B: { plain: [0, 0, 0, 0], side: 1, hp: 20 } } } as never).start('A');
    t.run((g) => { g.push('prog', { c: ctx({ self: t.id('A'), tgt: t.id('B'), by: t.id('A'), own: t.id('A'), ent: S, sel: [{ u: [t.id('B')] }] } as never), ps: [{ p: `${S}#use.do`, i: 0 }] }); });
    const ask = t.asked.find((q) => /teleport B/i.test(q.title)), xs = (ask?.options ?? []).filter((o) => o.sq !== undefined).map((o) => o.sq! % t.s.map.w);
    // B could go 10" to column 13, but 6" from A is column 6.
    expect([xs.length > 0, Math.max(...xs)]).toEqual([true, 6]);
  });
  const OK: [number, number][] = [[20, 15], [20, 15]];
  const hero = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: items.map((e) => ({ e, q: 1 })) }, ...x });
  // A reads the Scroll of Teleport, goes to (20, 2), and brings C. Walls at (20, 1) and (21, 2) close off the corner square (21, 1).
  const rows = ['AC' + '.'.repeat(26), '.'.repeat(20) + '#' + '.'.repeat(7), '.'.repeat(21) + '#' + '.'.repeat(6), '.'.repeat(28)];
  const go = (): Table => table({ rows, who: { A: hero(['scr.arcane.t3.scroll-of-teleport'], { ap: 9 }), C: hero([]), B: { plain: [0, 0, 0, 0], side: 1, hp: 20 } } } as never).start('A');
  it('scr.arcane.t3.scroll-of-teleport (4615, 1391): the ally lands only on a square beside the destination that the reader sees', () => {
    const t = go().dice(...OK).act('item:0', [20, 2], 'C');
    const a = t.u('A'), ask = t.asked.find((q) => /teleport C/i.test(q.title));
    expect(a.sq).toBe(t.sq(20, 2));
    const offered = (ask?.options ?? []).filter((o) => o.sq !== undefined).map((o) => o.sq!);
    // The corner square (21, 1) touches the destination, but the reader has no LOS to it; it is the trap a careless reading falls into.
    expect([losToSq(t.s, a, t.sq(21, 1), 999), offered.includes(t.sq(21, 1)), offered.length > 0, offered.every((q) => losToSq(t.s, a, q, 999))]).toEqual([false, false, true, true]);
    expect(t.u('C').sq).not.toBe(t.sq(21, 1));
  });
});

describe('k. A Boss that an enemy zone or Aura would restrict pays the penalty instead (10258, D-718)', () => {
  const field = (rows: string[], o: Partial<TableOpts> = {}): Table => table({ rows, who: { A: { plain: [0, 0, 0, 0], hp: 20 }, B: { plain: [0, 0, 0, 0], hp: 20 }, W: { m: 'fx.lord' } }, ...o });
  const aura = (t: Table, r: string, who = 'A'): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(who), { t: 'adventure' }); });
  it('10258: inside an enemy Aura that would keep them from moving, the Boss moves, uses no AI Step, and rolls their first damage with Disadvantage', () => {
    // W stands 3" from A, inside the Aura. Bite: 1d8 with Disadvantage keeps the 3 of 7 and 3.
    const t = aura(field(['A..W']), 'fx.hold').dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W');
    expect([t.u('A').hp, t.u('W').sq !== t.sq(3, 0), t.left]).toEqual([17, true, 0]);
  });
  it('10258: an enemy Aura that restricts nothing gives no penalty: the AI Step and a plain Bite', () => {
    const t = aura(field(['A..W']), 'fx.weak').dice([8, 5, 'Bite']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([20 - 1 - 5, 0]);
  });
  it('10258: out of the Aura\'s reach the Boss pays nothing', () => {
    // B carries the Aura 6" behind W; W bites A and never comes within 3" of B.
    const t = aura(field(['A..W......B']), 'fx.hold', 'B').dice([8, 5, 'Bite']).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([20 - 1 - 5, 20 - 1, 0]);
  });
  it('10258: an enemy zone that would keep them from moving gives the same penalty', () => {
    rule('fx.mire', { name: 'Holding Mire', mods: [{ q: 'noMove' }] });
    const t = field(['A..W']);
    t.set((s) => { s.zones.push({ id: s.nextId++, r: 'fx.mire', own: t.id('A'), side: 0, name: 'Holding Mire', cells: [t.sq(2, 0), t.sq(3, 0)], until: { t: 'never' } } as never); });
    t.dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([17, 0]);
  });
  it('10258: a Boss that walks into an enemy zone during its activation keeps the AI Step it already used, and rolls its first damage with Disadvantage', () => {
    rule('fx.mire', { name: 'Holding Mire', mods: [{ q: 'noMove' }] });
    // W starts 5" away, outside the Mire, which covers the squares beside A: the Decree (1) comes first, then the Bite with Disadvantage.
    const t = field(['A....W']);
    t.set((s) => { s.zones.push({ id: s.nextId++, r: 'fx.mire', own: t.id('A'), side: 0, name: 'Holding Mire', cells: [t.sq(1, 0), t.sq(2, 0)], until: { t: 'never' } } as never); });
    t.dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([20 - 1 - 3, 0]);
  });
});

describe('l. Gear that its use leaves behind is a consumable (3467)', () => {
  it('3467: hung, placed, thrown, or driven in is expended, in battle and in the campaign alike; a set holds that many uses', () => {
    setCampDb(db);
    const gone = ['gear.bell', 'gear.caltrops', 'gear.candles', 'gear.holy-water', 'gear.snare', 'gear.oil', 'gear.spikes-iron', 'gear.bandages', 'gear.waterskin'];
    expect(gone.map((e) => [e, isConsumable(e), D.usesOf(e) > 0])).toEqual(gone.map((e) => [e, true, true]));
    // Candles (5) and Spikes, Iron (10) are sold as sets.
    expect([D.usesOf('gear.candles'), D.usesOf('gear.spikes-iron'), D.usesOf('gear.bell')]).toEqual([5, 10, 1]);
    // What is only held, carried, or worn stays: a Lantern that is set down is picked up again (D-454), and the Healer's Kit is kept.
    const kept = ['gear.lantern', 'gear.torch', 'gear.healers-kit', 'gear.crowbar', 'gear.chalk', 'gear.manacles'];
    expect(kept.map((e) => [e, isConsumable(e), D.usesOf(e)])).toEqual(kept.map((e) => [e, false, 0]));
    // A consumable is no mundane item for the outcomes that take one (15151).
    expect(isMundane({ e: 'gear.caltrops' } as never)).toBe(false);
  });
});

describe('i. The Sealed Gateway (12666)', () => {
  it('scn.ashlands-2 (12666): nobody can stand in the archway while it is Blocking Terrain; once the Gateway opens it is Open Terrain', () => {
    const t = scene('scn.ashlands-2', { size: 1 }).clear(true), arch = t.s.map.marks.arch;
    expect([arch.length > 0, arch.every((q) => G2(t.s).type[q] === 3)]).toEqual([true, true]);
    t.put('A1', arch[0]);
    expect(arch.includes(t.u('A1').sq)).toBe(false);
    t.ops('A1', [{ op: 'custom', fn: 'openGate' } as never]);
    expect(arch.every((q) => G2(t.s).type[q] === 0)).toBe(true);
    t.put('A1', arch[0]);
    expect(t.u('A1').sq).toBe(arch[0]);
  });
});

describe('m. Creature types (RC531 7844, 12517)', () => {
  const types = { 'mon.great-forest-boar': 'beast', 'mon.broodmother-spider': 'beast', 'mon.great-swamp-serpent': 'beast', 'mon.giant-leech-swarm': 'beast', 'mon.old-growth-treant': 'plant' };
  it('the Great Forest Boar, Broodmother Spider, Great Swamp Serpent, and Giant Leech Swarm are Beasts, and the Old Growth Treant is a Plant', () => {
    const t = table({ rows: ['A.......', '.B.C.D.E.F'], who: { A: { plain: [0, 0, 0, 0] }, B: { m: 'mon.great-forest-boar' }, C: { m: 'mon.broodmother-spider' }, D: { m: 'mon.great-swamp-serpent' }, E: { m: 'mon.giant-leech-swarm' }, F: { m: 'mon.old-growth-treant' } } } as never);
    expect(Object.keys(types).map((m, i) => [m, t.u('BCDEF'[i]).tags.includes(Object.values(types)[i] as never)])).toEqual(Object.keys(types).map((m) => [m, true]));
  });
  it('7844: the Plant Treant is never Poisoned or Bleeding, and a Beast is', () => {
    const t = table({ rows: ['A.......', '...B......F'], who: { A: { plain: [0, 0, 0, 0] }, B: { m: 'mon.great-forest-boar' }, F: { m: 'mon.old-growth-treant' } } } as never);
    t.run((g) => { for (const k of ['B', 'F']) { addCond(g, g.s.units[t.id(k)], 'poisoned', { by: t.id('A'), x: 4 } as never); addCond(g, g.s.units[t.id(k)], 'bleeding', { by: t.id('A') } as never); } });
    expect([t.u('F').cond.map((c) => c.c), t.u('B').cond.map((c) => c.c).sort()]).toEqual([[], ['bleeding', 'poisoned']]);
  });
});

describe('n. Searing Blood when its caster falls (1839, 3224)', () => {
  const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }];
  const fire = (): Op => ({ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' } as Op);
  // A Tier 1 and a Tier 0 Sorcery of 1d6 fire each; a failed Casting Check costs each 1 HP of Blood Price.
  const BOLT = 'pow.sorcery.chaos-bolt', EMBER = 'pow.sorcery.ember-pulse';
  const mage = (hp: number, talents: string[]): Table => {
    for (const p of [BOLT, EMBER]) { C.powers.delete(p); C.addPower(p, { id: p, target: FOE, do: [fire()] } as never); }
    if (!C.rules.has('fx.fol2.full')) C.addRule('fx.fol2.full', 'fx.fol2.full', { name: 'full' });
    const who = { A: { plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl: 9, hp, rules: ['fx.fol2.full'], rec: { talents, powers: [BOLT, EMBER] } }, B: { plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0 } };
    return table({ rows: ['A...B...'], who } as never).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
  };
  it('1839 with 3224: the Blood Price of the Sorcery cast through Searing Blood fells the caster; that Sorcery still resolves (6408), and so does the outer one', () => {
    // Chaos Bolt fails (A 2 to 1 HP), Searing Blood casts Ember Pulse, which fails too (A 1 to 0 HP). The Injuries Roll is 18, Slashed Wrist:
    // back to 1 HP and on their feet, and the activation still ends. RC532 1835: "An attack or Power already being resolved still finishes". Ember Pulse deals 2 + 3, and Chaos Bolt 4.
    const t = mage(2, ['tal.sorcerer.searing-blood']).say('Searing Blood', 'Ember Pulse').dice([20, 5], [20, 5], [20, 18], [6, 2], [6, 4]);
    t.act(`power:${BOLT}`, 'B');
    expect([t.u('A').hp, 60 - t.u('B').hp, t.evs('damage').length, t.left, t.u('A').acting]).toEqual([1, 9, 2, 0, false]);
  });
  it('6408: one Sorcery whose own Blood Price fells the caster still resolves; with HP to spare it resolves as well', () => {
    const t = mage(1, []).dice([20, 5], [20, 18], [6, 4]);
    t.act(`power:${BOLT}`, 'B');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([1, 56, 0]);
    const ok = mage(2, []).dice([20, 5], [6, 4]);
    ok.act(`power:${BOLT}`, 'B');
    expect([ok.u('A').hp, ok.u('B').hp, ok.left]).toEqual([1, 56, 0]);
  });
});
