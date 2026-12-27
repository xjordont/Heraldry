// Limits of modifiers and costs: once, next, per Source, floors, facts of a cost, the Bonus AP Effect Limit, Blood Price, and Higher-Level Powers.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { SCAN } from '../../src/engine/flow.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import type { CondName, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const ID = 'fx.voc-limits.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const mods = (name: string, ...m: Mod[]): string => rule(name, { mods: m });
/** A printed Power, for its costs and its tradition, with the program of a test. */
type Printed = Omit<PowerSpec, 'id'>;
const power = (id: string, spec: Printed): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], ANY: TargetSpec[] = [{ t: 'unit', who: 'any', range: 24 }];
type Ab = [number, number, number, number];
const hero = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [3, 0, 0, 0]): Who => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
/** 9 AP, 9 NRG, and no bonus of any kind. */
const mage = (powers: string[], x: Partial<Who> = {}, lvl = 9): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const give = (t: Table, who: string, r: string, until: Parameters<typeof attach>[4] = { t: 'roundEnd', r: t.s.round }, own = who, fx?: number): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(own), until, undefined, undefined, fx); });
const has = (t: Table, who: string, r: string): number => t.u(who).rules.filter((x) => x.r.startsWith(r)).length;
const hurt = (t: Table, who: string): number => { const n = t.evs('hploss').filter((e) => e.u === t.id(who)); return Number(n.at(-1)?.n ?? 0); };
const check = (t: Table): { mod: number; adv: string[]; dis: string[]; total: number; ok: boolean; nat: number } => t.evs('check').at(-1) as never;
const cost = (t: Table, id: string): [number, number] => { const e = t.evs('cast').filter((x) => x.ent === id).at(-1)!; return [Number(e.ap), Number(e.nrg)]; };

const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', SALVO = 'pow.arcane.arcane-salvo', MARK = 'pow.arcane.arcane-mark', HEAL = 'pow.divine.guiding-light', PURIFY = 'pow.divine.purify', SMITE = 'pow.divine.smite';
const CHAOS = 'pow.sorcery.chaos-bolt', SPARK = 'pow.sorcery.bloodspark', WILD = 'pow.sorcery.wild-cast', VITAL = 'pow.sorcery.vital-surge', EMBER = 'pow.sorcery.ember-net', RIVER = 'pow.druidic.river-surge';

beforeAll(async () => {
  await ready();
  mods('full', { q: 'nrgMax', v: 9 });
  const hit = (type: string, target = FOE): Printed => ({ target, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type }] as Op[] });
  power(BOLT, hit('arcane')); power(DART, hit('arcane')); power(MARK, { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 1 }] }); power(SALVO, hit('arcane'));
  power(HEAL, { target: ANY, do: [{ op: 'heal', to: 'tgt', roll: '3' }] }); power(PURIFY, { target: ANY, do: [{ op: 'uncond', to: 'tgt', c: 'negative' }] }); power(SMITE, hit('holy'));
  power(CHAOS, hit('fire')); power(RIVER, hit('cold')); power(EMBER, hit('fire'));
});

describe('once: used up by whatever asks', () => {
  it('tal.trickster.sleight-of-spell (3104): only the first Tier 0 Cantrip of each activation costs 0 AP', () => {
    const r = mods('sleight', { q: 'costAp', v: -1, once: 'act', if: "e('kind') == 'power' && e('tier') == 0" });
    const t = put(['A...B'], { A: mage([DART, BOLT], { rules: [r] }), B: foe() }).start('A').free();
    // Another Power in between does not use it.
    t.act(`power:${BOLT}`, 'B').act(`power:${DART}`, 'B');
    expect([cost(t, BOLT), cost(t, DART)]).toEqual([[2, 1], [0, 0]]);
    t.act(`power:${DART}`, 'B');
    expect(cost(t, DART)).toEqual([1, 0]);
    t.end().start('A').act(`power:${DART}`, 'B');
    expect(cost(t, DART)).toEqual([0, 0]);
  });
  it('tal.sorcerer.infernal-grace (3143): 2 less Blood Price once per round, when a Casting Check failed', () => {
    const r = mods('grace', { q: 'costBlood', v: -2, once: 'round', if: "!e('ok')" });
    const t = put(['A...B'], { A: mage([CHAOS], { rules: [r] }), B: foe() }).start('A');
    // The Blood Price is 1: none is left the first time, and the second failure costs 1 HP.
    t.dice([20, 5], [6, 2]).act(`power:${CHAOS}`, 'B');
    expect(t.u('A').hp).toBe(20);
    t.dice([20, 5], [6, 2]).act(`power:${CHAOS}`, 'B');
    expect(t.u('A').hp).toBe(19);
  });
  it('tal.trickster.fatal-misdirection (3118): the first attack of each activation ignores AV, and the second does not', () => {
    const r = mods('misdirect', { q: 'ignoreAv', once: 'act', if: 'atk.weapon' });
    const t = put(['AB'], { A: hero({ rules: [r] }), B: foe({ av: 2 }) }).start('A');
    t.dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(8);
    t.dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(5 + 3 - 2);
  });
  it('tal.trickster.ascendant-deception (3117): one Power is one use for its cost, its Casting Check, and Hidden', () => {
    const when = "e('ent') == 'pow.arcane.arcane-bolt'";
    const r = rule('ascendant', { mods: [{ q: 'costAp', v: -1, min: 1, once: 'next', if: when }, { q: 'castAdv', once: 'next', if: when }] });
    const t = give(put(['A...B'], { A: mage([BOLT]), B: foe() }), 'A', r).start('A');
    t.dice([20, 3], [20, 15], [6, 2]).act(`power:${BOLT}`, 'B');
    expect([cost(t, BOLT)[0], check(t).adv]).toEqual([1, ['ascendant']]);
    expect(has(t, 'A', r)).toBe(0);
    t.dice([20, 15], [6, 2]).act(`power:${BOLT}`, 'B');
    expect([cost(t, BOLT)[0], check(t).adv]).toEqual([2, []]);
  });
  it('tal.assassin.death-mark (2888): a retained die at its maximum and no AV, for one attack', () => {
    const r = rule('mark', { mods: [{ q: 'ignoreAv', once: 'act' }, { q: 'maxDie', v: 1, once: 'act' }] });
    const t = put(['AB'], { A: hero({ rules: [r] }), B: foe({ av: 4 }) }).start('A');
    t.dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(10 + 2 + 3);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(5 + 3 - 4);
  });
  it('refuses a limit where nothing would use it up, and words that do not exist', () => {
    const bad = (m: object): (() => unknown) => () => C.addRule(`${ID}bad${Math.random()}`, 'x', { mods: [m as Mod] });
    expect(bad({ q: 'hpMax', v: 1, once: 'round' })).toThrow();
    expect(bad({ q: 'dmg', v: 1, once: 'soon' })).toThrow();
    expect(bad({ q: 'dmg', v: 1, min: 1 })).toThrow();
    expect(bad({ q: 'speed', v: 1, may: 'Run?' })).toThrow();
    expect(bad({ q: 'dmg', v: 1, uses: 2 })).toThrow();
    expect(bad({ q: 'noDis', v: 'covers' })).toThrow();
  });
});

describe("once: 'source'", () => {
  it('tal.druid.stormcaller (3203): a Power that rolls twice adds its die once, and the next Power adds it again', () => {
    const r = mods('storm', { q: 'dmg', v: 5, once: 'source', if: "atk.power" });
    power(SALVO, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d4', type: 'arcane' }, { op: 'damage', to: 'tgt', roll: '1d4', type: 'arcane' }] });
    const t = put(['A...B'], { A: mage([SALVO], { rules: [r] }), B: foe() }).start('A');
    t.dice([20, 15], [4, 2], [4, 1]).act(`power:${SALVO}`, 'B');
    expect(60 - t.u('B').hp).toBe(2 + 1 + 5);
    t.dice([20, 15], [4, 2], [4, 1]).act(`power:${SALVO}`, 'B');
    expect(60 - t.u('B').hp).toBe(2 * (2 + 1 + 5));
  });
  it('tal.sorcerer.volatile-gift (3149): a trigger once for each Source', () => {
    const k = rule('gift', { on: [{ at: 'attackRolled', once: 'source', do: [{ op: 'nrg', to: 'self', n: -1 }] }] });
    const t = put(['A...B'], { A: mage([SALVO], { rules: [k] }), B: foe() }).start('A');
    t.dice([20, 15], [4, 2], [4, 1]).act(`power:${SALVO}`, 'B');
    // 2 NRG for the Power, and 1 for the first of its two damage rolls.
    expect(t.u('A').nrg).toBe(9 - 2 - 1);
    t.dice([20, 15], [4, 2], [4, 1]).act(`power:${SALVO}`, 'B');
    expect(t.u('A').nrg).toBe(9 - 2 * 3);
  });
});

describe('what a cost is about, and its floor', () => {
  it('tal.cleric.miracle-worker (2964): a Prayer that restores HP or removes a condition costs 1 less AP, no lower than 1', () => {
    const r = mods('miracle', { q: 'costAp', v: -1, min: 1, once: 'act', if: "e('kind') == 'power' && e('trad') == 'divine' && (e('heals') || e('cures'))" });
    const t = put(['AB'], { A: mage([HEAL, PURIFY, SMITE], { rules: [r] }), B: foe() }).free().start('A');
    t.act(`power:${SMITE}`, 'B');
    expect(cost(t, SMITE)[0]).toBe(1);
    t.act(`power:${HEAL}`, 'A');
    expect(cost(t, HEAL)[0]).toBe(1);
    t.act(`power:${PURIFY}`, 'A');
    expect(cost(t, PURIFY)[0]).toBe(2);
    t.end().start('A').act(`power:${PURIFY}`, 'A');
    expect(cost(t, PURIFY)[0]).toBe(1);
  });
  it('tal.druid.wrath-of-the-wild (3211): 1 less NRG for a Ritual that deals damage, to a minimum of 1', () => {
    const r = mods('wild', { q: 'costNrg', v: -1, min: 1, if: "e('kind') == 'power' && e('tier') >= 1 && e('trad') == 'druidic' && e('damaging')" }, { q: 'dmg', v: 3, once: 'source', if: "atk.trad == 'druidic' && atk.tier >= 1" });
    const cheap = 'pow.druidic.weather-shift-galefront';
    power(cheap, { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 1 }] });
    const t = put(['A...B'], { A: mage([RIVER, cheap], { rules: [r] }), B: foe() }).free().start('A');
    t.act(`power:${RIVER}`, 'B').act(`power:${cheap}`);
    // River Surge prints 1 NRG, and stays there. Galefront deals no damage and costs its 5.
    expect([cost(t, RIVER), cost(t, cheap)]).toEqual([[2, 1], [2, 5]]);
  });
  it('pow.arcane.arcane-momentum (5774): 1 less AP to a minimum of 1 AP leaves a Power of 1 AP and one of 0 AP alone', () => {
    const r = mods('momentum', { q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power'" });
    power('pow.arcane.arcane-momentum', { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 1 }] });
    const t = put(['A...B'], { A: mage([BOLT, MARK, 'pow.arcane.arcane-momentum'], { rules: [r] }), B: foe() }).free().start('A');
    t.act(`power:${BOLT}`, 'B').act(`power:${MARK}`).act('power:pow.arcane.arcane-momentum');
    expect([cost(t, BOLT)[0], cost(t, MARK)[0], cost(t, 'pow.arcane.arcane-momentum')[0]]).toEqual([1, 1, 0]);
  });
  it('8.2 (5309): a reduction without a printed minimum leaves 1 NRG, one that says 0 does not, and an increase comes first', () => {
    const at = (...m: Mod[]): number => { const r = mods(`nrg${Math.random()}`, ...m); const t = put(['A...B'], { A: mage([BOLT], { rules: [r] }), B: foe() }).free().start('A').act(`power:${BOLT}`, 'B'); return cost(t, BOLT)[1]; };
    // Arcane Bolt prints 1 NRG.
    expect(at({ q: 'costNrg', v: -2 })).toBe(1);
    expect(at({ q: 'costNrg', v: -1, min: 0 })).toBe(0);
    expect(at({ q: 'costNrg', v: 1 }, { q: 'costNrg', v: -1, min: 0 })).toBe(1);
    // The one with the higher minimum goes first: 1 + 2, to 1, then to 0.
    expect(at({ q: 'costNrg', v: 2 }, { q: 'costNrg', v: -1, min: 0 }, { q: 'costNrg', v: -5, min: 1 })).toBe(0);
  });
  it('tal.fighter (2653): the next Power of this activation costs 1 less AP, minimum 1, also when it costs 1 anyway', () => {
    const when = "e('kind') == 'power'", r = mods('sharp', { q: 'costAp', v: -1, min: 1, once: 'next', if: when });
    const t = give(put(['A...B'], { A: mage([BOLT, DART]), B: foe() }), 'A', r).free().start('A');
    t.act(`power:${DART}`, 'B').act(`power:${BOLT}`, 'B');
    expect([cost(t, DART)[0], cost(t, BOLT)[0]]).toEqual([1, 2]);
  });
  it('a button shows what will be paid, and looking at it uses nothing', () => {
    const r = mods('look', { q: 'costAp', v: -1, min: 1, once: 'next', if: "e('kind') == 'power'" });
    const t = give(put(['A...B'], { A: mage([BOLT]), B: foe() }), 'A', r).free().start('A');
    for (let i = 0; i < 3; i++) expect(legal.actions(t.s, t.id('A')).find((b) => b.id === `power:${BOLT}`)!.cost.ap).toBe(1);
    expect(has(t, 'A', r)).toBe(1);
  });
  it('an ability, a Reaction, and an action know what they cost and what they do', () => {
    const r = mods('all', { q: 'costAp', v: -1, min: 1, once: 'next', if: "e('kind') == 'ability' && e('damaging') && e('ap') >= 2" }, { q: 'costAp', v: -1, once: 'next', if: "e('kind') == 'react.dodge'" });
    const acts = rule('acts', { acts: [{ id: 'zap', cost: { ap: 2 }, target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'fire' }] as Op[] }, { id: 'calm', cost: { ap: 2 }, do: [{ op: 'thp', to: 'self', n: 1 }] as Op[] }] });
    const t = give(put(['AB'], { A: hero({ rules: [acts] }), B: foe({ hp: 60 }) }), 'A', r).free().start('A');
    t.act(`ability:${acts}#act.calm`);
    expect(t.u('A').ap).toBe(7);
    t.act(`ability:${acts}#act.zap`, 'B');
    expect(t.u('A').ap).toBe(6);
    t.act(`ability:${acts}#act.zap`, 'B');
    expect(t.u('A').ap).toBe(4);
  });
});

describe('the Bonus AP Effect Limit (8.2, 5338)', () => {
  const free = (name: string, m: Mod, id = 'pow.arcane.arcane-momentum'): string => { C.addRule(`${id}#${ID}${name}`, id, { name, mods: [m] }); return `${id}#${ID}${name}`; };
  it('a Power that saved AP keeps a second one from granting any, and the round after it does not', () => {
    const r = free('saver', { q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power'" });
    power(VITAL, { target: [{ t: 'self' }], do: [{ op: 'ap', to: 'self', n: 2 }] });
    const t = give(put(['A...B'], { A: mage([BOLT, VITAL]), B: foe() }), 'A', r, { t: 'roundEnd', r: 9 }, 'A', 901).free().start('A');
    t.act(`power:${BOLT}`, 'B');
    expect([cost(t, BOLT)[0], t.u('A').ap]).toEqual([1, 8]);
    // Vital Surge (6524) gives +2 AP: ignored, and its 1 AP is spent.
    t.act(`power:${VITAL}`);
    expect(t.u('A').ap).toBe(7);
    expect(t.evs('note').some((e) => e.k === 'apBonus')).toBe(true);
  });
  it('a Power that granted AP leaves nothing for a second Power to save, and the first goes on saving', () => {
    const a = free('first', { q: 'costAp', v: -1, min: 1, if: "e('ent') == 'pow.arcane.arcane-bolt'" }), b = free('second', { q: 'costAp', v: -1, min: 1, if: "e('ent') == 'pow.arcane.arcane-salvo'" }, 'pow.divine.vow-of-focus');
    let t = give(put(['A...B'], { A: mage([BOLT, SALVO]), B: foe() }), 'A', a, undefined, 'A', 901);
    t = give(t, 'A', b, undefined, 'A', 902).free().start('A');
    t.act(`power:${BOLT}`, 'B').act(`power:${SALVO}`, 'B').act(`power:${BOLT}`, 'B');
    expect([t.evs('cast').map((e) => e.ap)]).toEqual([[1, 2, 1]]);
  });
  it('a class ability, an item, and a potion are no Power effect: they add up', () => {
    const r = mods('talent', { q: 'costAp', v: -1, if: "e('ent') == 'pow.arcane.arcane-bolt'" }), s = free('spell', { q: 'costAp', v: -1, if: "e('ent') == 'pow.arcane.arcane-bolt'" });
    const t = give(put(['A...B'], { A: mage([BOLT], { rules: [r] }), B: foe() }), 'A', s, undefined, 'A', 901).free().start('A').act(`power:${BOLT}`, 'B');
    expect(cost(t, BOLT)[0]).toBe(0);
  });
  it('pow.sorcery.warp-communion (6666): one Power may save AP and grant it, because it is one effect', () => {
    const id = 'pow.sorcery.warp-communion';
    power(id, { target: [{ t: 'self' }], do: [{ op: 'grant', to: 'self', rule: { name: 'Warp Communion', mods: [{ q: 'costAp', v: -1, min: 1, if: "e('kind') == 'power'" }], on: [{ at: 'castDone', once: 'round', if: "atk.ent != 'pow.sorcery.warp-communion'", do: [{ op: 'ap', to: 'self', n: 1 }] }] } }] as Op[] });
    const t = put(['A...B'], { A: mage([id, BOLT]), B: foe() }).free().start('A').act(`power:${id}`);
    t.dice([20, 15], [6, 2]).act(`power:${BOLT}`, 'B');
    // 9 - 1 for Warp Communion, - 1 for the cheaper Bolt, + 1.
    expect(t.u('A').ap).toBe(8);
    t.dice([20, 15], [6, 2]).act(`power:${BOLT}`, 'B');
    expect(t.u('A').ap).toBe(7);
  });
});

describe("once: 'next'", () => {
  it('pow.arcane.shield-pulse (5487): +3 AV the next time AV is applied, and the effect is gone', () => {
    const r = mods('pulse', { q: 'av', v: 3, once: 'next' });
    const t = give(put(['AB'], { A: hero(), B: foe({ av: 1 }) }), 'B', r).start('A');
    t.dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'B', r)]).toEqual([8 - 4, 0]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(8 - 1);
  });
  it('AV that is not applied is not used: fire damage passes it by', () => {
    const r = mods('pulse2', { q: 'av', v: 3, once: 'next' }), burn = kit('burn2', FOE, { op: 'damage', to: 't0', roll: '2', type: 'fire' });
    const t = give(put(['AB'], { A: hero({ rules: [burn] }), B: foe() }), 'B', r).start('A').act(go('burn2'), 'B');
    expect([hurt(t, 'B'), has(t, 'B', r)]).toEqual([2, 1]);
  });
  it('pot (4279): the next two weapon attacks deal arcane damage, each with 5 more, and the third does not', () => {
    const r = mods('strikes', { q: 'dmgType', v: 'arcane', once: 'next', uses: 2 }, { q: 'dmg', v: 5, type: 'arcane', once: 'next', uses: 2 });
    const t = give(put(['AB'], { A: hero(), B: foe() }), 'A', r).start('A');
    const swing = (...d: [number, number][]): unknown[] => { t.dice(...d).act('attack:0', 'B'); return [hurt(t, 'B'), (t.evs('damage').at(-1) as unknown as { type: string }).type, has(t, 'A', r)]; };
    expect(swing([10, 5])).toEqual([13, 'arcane', 1]);
    expect(swing([10, 5], [10, 5])).toEqual([13, 'arcane', 0]);
    expect(swing([10, 5], [10, 5])).toEqual([8, 'slashing', 0]);
  });
  it('of two doses of the same potion one is used by an attack, and the other waits for the next (R-271)', () => {
    const r = mods('dose', { q: 'dmg', v: 4, once: 'next' });
    const t = give(give(put(['AB'], { A: hero(), B: foe() }), 'A', r), 'A', r).start('A');
    t.dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'A', r)]).toEqual([12, 1]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'A', r)]).toEqual([12, 0]);
    // One that comes later works again.
    give(t.end(), 'A', r).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(12);
  });
  it('itm.sirrachs-tooth (4792): Advantage on the next attack damage roll or Check, whichever comes first', () => {
    const r = mods('tooth', { q: 'dmgAdv', once: 'next', if: 'atk.attack' }, { q: 'checkAdv', once: 'next' }), k = kit('try', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const t = give(put(['AB'], { A: hero({ rules: [k] }), B: foe() }), 'A', r).start('A');
    t.dice([20, 3], [20, 9]).act(go('try'));
    expect([check(t).adv, has(t, 'A', r)]).toEqual([['tooth'], 0]);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('mon.alpha-crystal-lurker.resonating-hum (12966): one instance for the damage roll and one for the Casting Check are two grants', () => {
    const a = mods('humRoll', { q: 'dmgDis', once: 'next' }), b = mods('humCast', { q: 'castDis', once: 'next' });
    const t = give(give(put(['A...B'], { A: mage([BOLT]), B: foe() }), 'A', a), 'A', b).start('A');
    t.dice([20, 15], [20, 13], [6, 2], [6, 5]).act(`power:${BOLT}`, 'B');
    expect([hurt(t, 'B'), check(t).dis, has(t, 'A', a), has(t, 'A', b)]).toEqual([2, ['humCast'], 0, 0]);
  });
  it('pow.druidic (6846): the next ranged attack against the target has Disadvantage, and a melee attack does not use it', () => {
    const r = mods('mist', { q: 'defDis', once: 'next', if: 'atk.attack && atk.ranged' });
    const t = give(put(['AB..C'], { A: hero(), B: foe(), C: hero({ side: 0 }, ['wpn.shortbow'], [0, 2, 0, 0]) }), 'B', r).start('A');
    t.dice([10, 5]).act('attack:0', 'B');
    expect(has(t, 'B', r)).toBe(1);
    t.end().start('C').dice([6, 5], [6, 2]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'B', r)]).toEqual([2 + 2, 0]);
  });
  it('wpn.guardian-mace (4734): +1 to the next AD roll, and AV without a die does not use it', () => {
    const r = mods('guard', { q: 'ad', v: 1, once: 'next' });
    const t = give(give(put(['BAC'], { A: hero(), B: hero({ side: 1, hp: 60 }, ['arm.breastplate']), C: foe({ av: 2 }) }), 'B', r), 'C', r).start('A').dice([10, 5], [6, 2]).act('attack:0', 'B');
    expect([(t.evs('av').at(-1) as unknown as { full: number }).full - 2, has(t, 'B', r)]).toEqual([1, 0]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'C');
    expect([(t.evs('av').at(-1) as unknown as { full: number }).full, has(t, 'C', r)]).toEqual([2, 1]);
  });
  it('a trigger with a limit of `next` answers once, and `uses` counts further', () => {
    const k = rule('bleed', { on: [{ at: 'attackDamaged', once: 'next', uses: 2, do: [{ op: 'nrg', to: 'self', n: -1 }] }] });
    const t = give(put(['AB'], { A: hero({ rules: [`${ID}full`], nrg: 9 }), B: foe() }), 'A', k).free().start('A');
    t.act('attack:0', 'B').act('attack:0', 'B').act('attack:0', 'B');
    expect([t.u('A').nrg, has(t, 'A', k)]).toEqual([7, 0]);
  });
  it('sec.ashlands (11582): Speed halved during the next Move, and normal after it', () => {
    const r = mods('sand', { q: 'speedHalve', once: 'next' });
    const t = give(put(['A.....'], { A: hero({ spd: 6 }) }), 'A', r).start('A');
    expect(() => t.move(4, 0)).toThrow();
    t.move(3, 0);
    expect([t.u('A').sq, has(t, 'A', r)]).toEqual([3, 0]);
    t.move(9, 0);
    expect(t.u('A').sq).toBe(9);
  });
  it('for a whole party or a place: an Aura or a zone counts for everyone together', () => {
    const r = rule('hymn', { aura: [{ who: 'allyOrSelf', r: 9, mods: [{ q: 'dmg', v: 2, once: 'next' }] }] });
    const t = give(put(['ABC'], { A: hero(), B: foe(), C: hero({ side: 0 }) }), 'A', r).start('C').dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'A', r)]).toEqual([10, 0]);
    t.end().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(8);
  });
});

describe('rerolls keep what the first roll had (973)', () => {
  it('pow.divine.blessing (5983): +1 to the next Check also counts for the reroll of Luck, and is gone after it', () => {
    const r = mods('bless', { q: 'check', v: 1, once: 'next' }, { q: 'checkAdv', once: 'next' }), k = kit('try2', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const t = give(put(['A'], { A: hero({ rules: [k], luck: 1 }) }, { size: 1 }), 'A', r).set((s) => { s.rules.luck = true; s.units[0].luckMax = 1; s.units[0].luck = 1; }).start('A');
    t.say('reroll').dice([20, 2], [20, 3], [20, 4], [20, 8]).act(go('try2'));
    const l = t.evs('check') as unknown as { mod: number; adv: string[]; total: number }[];
    expect(l.map((e) => [e.mod, e.adv.length, e.total])).toEqual([[4, 1, 7], [4, 1, 12]]);
    expect(has(t, 'A', r)).toBe(0);
  });
  it('pow.divine (5845): a rule that has a d20 rolled again keeps -2 on their next Check', () => {
    const r = mods('curse', { q: 'check', v: -2, once: 'next' }), k = kit('try3', undefined, { op: 'check', who: 'self', ab: 'STR' }), again = rule('again', { on: [{ at: 'checkRolled', once: 'round', do: [{ op: 'reroll' }] }] });
    const t = give(put(['A'], { A: hero({ rules: [k, again] }) }), 'A', r).start('A').dice([20, 15], [20, 6]).act(go('try3'));
    expect((t.evs('check') as unknown as { total: number }[]).map((e) => e.total)).toEqual([15 + 3 - 2, 6 + 3 - 2]);
    t.dice([20, 6]).act(go('try3'));
    expect(check(t).total).toBe(9);
  });
  it('itm.charm-of-epic-luck (4861): a reroll paid with Luck has Advantage, and no Disadvantage', () => {
    const charm = mods('charm', { q: 'custom', v: 1, if: "e('k') == 'luckAdv'" }), dim = mods('dim', { q: 'checkDis' }, { q: 'dmgDis' }), k = kit('try4', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const lucky = (rules: string[]): Table => put(['AB'], { A: hero({ rules: [k, dim, ...rules] }), B: foe() }).set((s) => { s.rules.luck = true; s.units[0].luckMax = 2; s.units[0].luck = 2; }).start('A');
    const t = lucky([charm]).say('reroll').dice([20, 9], [20, 4], [20, 5], [20, 14]).act(go('try4'));
    expect([check(t).adv, check(t).dis, check(t).nat]).toEqual([['charm'], [], 14]);
    t.say('reroll').dice([10, 5], [10, 3], [10, 2], [10, 8]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(8 + 3);
    // Without the Charm the reroll has the Disadvantage of the first roll.
    const u = lucky([]).say('reroll').dice([20, 9], [20, 4], [20, 5], [20, 14]).act(go('try4'));
    expect([check(u).dis, check(u).nat]).toEqual([['dim'], 5]);
  });
});

describe('who gets Disadvantage for a Power (5288, 5299)', () => {
  const cast = (id: string, lvl: number, opts: string[] = []): string[] => { const t = put(['A...W'], { A: mage([id], {}, 1), W: { m: 'mon.goblin', lvl, hp: 60 } }).free().start('A').act(`power:${id}`, 'W', ...(opts.length ? [{ opts }] : [])); return check(t).dis; };
  const DIS = 'pow.arcane.disintegrate';
  it('pow.arcane.disintegrate (5797, 5802): the Check of the Empower option counts when that option is chosen', () => {
    power(DIS, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }], emp: [{ nrg: 1, do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'ap', to: 'tgt', n: -2 }] }] }] } as unknown as Printed);
    expect([cast(DIS, 5).length, cast(DIS, 5, ['emp:0']).length, cast(DIS, 1, ['emp:0']).length]).toEqual([0, 1, 0]);
  });
  it('pow.arcane.disrupt-focus (5622): a Check that only others make gives none, and `monsterCheck` settles what a program cannot show', () => {
    const id = 'pow.arcane.disrupt-focus', ops = (x: object): object[] => [{ op: 'shake', to: 'tgt' }, { op: 'check', who: 'tgt', ab: 'INT', ...x, fail: [{ op: 'ap', to: 'tgt', n: -1 }] }];
    const at = (x: object, y: Partial<Printed> = {}): number => { power(id, { target: FOE, do: ops(x), ...y } as unknown as Printed); return cast(id, 5).length; };
    expect([at({}), at({ if: '!tgt.monster' }), at({}, { monsterCheck: false }), at({ if: '!tgt.monster' }, { monsterCheck: true })]).toEqual([1, 0, 0, 1]);
  });
});

describe('Blood Price printed on the Power', () => {
  const run = (id: string, spec: Printed, d: [number, number][], opts: string[] = [], x: Partial<Who> = {}): Table => { power(id, spec); return put(['A...B'], { A: mage([id], x), B: foe() }).start('A').dice(...d).act(`power:${id}`, ...(spec.target?.[0].t === 'self' ? [] : ['B']), ...(opts.length ? [{ opts }] : [])); };
  const SELF: TargetSpec[] = [{ t: 'self' }];
  it('pow.sorcery.bloodspark (6389): 1 HP more when the Casting Check fails, and nothing when it succeeds', () => {
    const spec: Printed = { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d10', type: 'lightning' }], blood: { add: 1 } };
    expect([run(SPARK, spec, [[20, 5], [10, 4]]).u('A').hp, run(SPARK, spec, [[20, 15], [10, 4]]).u('A').hp]).toEqual([18, 20]);
  });
  it('pow.sorcery.wild-cast (6457): 1 HP whatever the Check says, once and not twice, and the next Sorcery costs 1 less NRG, down to 0', () => {
    const spec: Printed = { target: SELF, blood: { always: true }, do: [{ op: 'grant', to: 'self', rule: { name: 'Wild Cast', mods: [{ q: 'costNrg', v: -1, min: 0, once: 'next', if: "e('kind') == 'power' && e('trad') == 'sorcery'" }] } }] as Op[] };
    expect([run(WILD, spec, [[20, 15]]).u('A').hp, run(WILD, spec, [[20, 5]]).u('A').hp]).toEqual([19, 19]);
    const t = put(['A...B'], { A: mage([WILD, CHAOS]), B: foe() }).start('A').dice([20, 15], [20, 15], [6, 1], [20, 15], [6, 1]).act(`power:${WILD}`).act(`power:${CHAOS}`, 'B').act(`power:${CHAOS}`, 'B');
    expect(t.evs('cast').map((e) => e.nrg)).toEqual([0, 0, 1]);
  });
  it('pow.sorcery.vital-surge (6521): 2 HP on a success too, and Empower takes 1 of it away', () => {
    const spec: Printed = { target: SELF, blood: { always: true }, do: [{ op: 'ap', to: 'self', n: 2 }], emp: [{ nrg: 1, set: { blood: -1 } }] };
    const t = run(VITAL, spec, [[20, 15]]);
    expect([t.u('A').hp, t.u('A').ap, t.evs('blood').length]).toEqual([18, 10, 1]);
    expect(run(VITAL, spec, [[20, 15]], ['emp:0']).u('A').hp).toBe(19);
  });
});

describe('what a Monster meets for lost AP (9.1, 7582)', () => {
  it('the substitute gives Disadvantage on the first attack damage roll, and leaves out the AI Steps of one activation', () => {
    const k = kit('drain', FOE, { op: 'ap', to: 't0', n: -1 }), sh = kit('daze', ANY, { op: 'shake', to: 't0' });
    const t = put(['A.W'], { A: hero({ rules: [k, sh], hp: 60 }), W: { m: 'mon.goblin', hp: 60 } }).free().start('A');
    expect(t.u('W').mon!.shaken).toBeFalsy();
    t.act(go('drain'), 'W');
    const one = JSON.stringify(t.u('W').mon);
    const u = put(['A.W'], { A: hero({ rules: [k, sh], hp: 60 }), W: { m: 'mon.goblin', hp: 60 } }).free().start('A').act(go('daze'), 'W');
    // The op does the same without any AP, and does nothing to a Hero.
    expect(JSON.stringify(u.u('W').mon)).toBe(one);
    u.act(go('daze'), 'A');
    expect(u.u('A').ap).toBe(9);
    u.end().start('W');
    const rolls = u.evs('damage.roll').filter((e) => e.u === u.id('W')) as unknown as { dis: string[] }[];
    expect(rolls[0]?.dis).toContain('Shaken');
    expect(rolls[1]?.dis ?? []).not.toContain('Shaken');
  });
});

describe('what counts as harm (5.5.2)', () => {
  const of = (name: string, ...ops: unknown[]): boolean => { kit(name, FOE, ...ops); return SCAN.of(C.acts.get(`${ID}${name}#act.go`)!.prog).harmful; };
  it('less AP or NRG, a lost activation, removal, and a rule that only holds back are harm, and gifts are not', () => {
    expect([
      of('h1', { op: 'ap', to: 't0', n: -1 }), of('h2', { op: 'nrg', to: 't0', n: -2 }), of('h3', { op: 'endAct', who: 't0' }), of('h4', { op: 'shake', to: 't0' }),
      of('h5', { op: 'grant', to: 't0', rule: { name: 'Bane', mods: [{ q: 'check', v: -1 }, { q: 'dmgDis' }] } }),
    ]).toEqual([true, true, true, true, true]);
    expect([
      of('g1', { op: 'ap', to: 't0', n: 1 }), of('g2', { op: 'grant', to: 't0', rule: { name: 'Boon', mods: [{ q: 'check', v: 1 }] } }), of('g3', { op: 'grant', to: 'self', rule: { name: 'Toll', mods: [{ q: 'check', v: -1 }] } }), of('g4', { op: 'grant', to: 't0', rule: { name: 'Mixed', mods: [{ q: 'dmg', v: 2 }, { q: 'av', v: -2 }] } }),
    ]).toEqual([false, false, false, false]);
  });
  it('a target may Dodge it, and may not when a Check of its own covers all of it (1657)', () => {
    const a = kit('slow', FOE, { op: 'endAct', who: 't0', skip: true }), b = kit('slow2', FOE, { op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'endAct', who: 't0', skip: true }] });
    const offered = (r: string, n: string): boolean => { const t = put(['A..B'], { A: hero({ rules: [r] }), B: foe({ ap: 3 }) }).free().start('A').act(go(n), 'B'); return t.asked.some((q) => q.point === 'react' && q.options.some((o) => o.id.includes('react.dodge'))); };
    expect([offered(a, 'slow'), offered(b, 'slow2')]).toEqual([true, false]);
  });
});

describe('potions and items', () => {
  const pot = (id: string, spec: RuleSpec): string => { C.addRule(`${id}#${ID}x`, id, { name: id, ...spec }); return `${id}#${ID}x`; };
  it('4177: of two potions that add damage of one type, only the higher counts, and other bonuses add to it', () => {
    // Potion of Recklessness (4229): +2. Potion of Storm Giant's Strength (4298): +4 with melee attacks.
    const a = pot('pot.t1.recklessness', { mods: [{ q: 'dmg', v: 2, if: 'atk.attack' }, { q: 'av', v: -2 }] }), b = pot('pot.t3.storm', { mods: [{ q: 'dmg', v: 4, if: 'atk.melee && atk.attack' }] }), c = mods('song', { q: 'dmg', v: 1 });
    const t = give(give(give(put(['AB'], { A: hero(), B: foe() }), 'A', a), 'A', b), 'A', c).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(5 + 3 + 4 + 1);
  });
  it('4177: a bonus to damage is one value, whatever its type (D-359, owner)', () => {
    const a = pot('pot.t1.fire', { mods: [{ q: 'dmg', v: 2, type: 'fire' }] }), b = pot('pot.t1.might', { mods: [{ q: 'dmg', v: 3 }] }), c = pot('pot.t1.steel', { mods: [{ q: 'dmg', v: 1, type: 'slashing' }] });
    const t = give(give(give(put(['AB'], { A: hero(), B: foe() }), 'A', a), 'A', b), 'A', c).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(5 + 3 + 3);
  });
  it('4177: the lower one of two limited potions is used up beside the higher', () => {
    const a = pot('pot.t1.one', { mods: [{ q: 'dmg', v: 2, once: 'next' }] }), b = pot('pot.t1.two', { mods: [{ q: 'dmg', v: 3, once: 'next' }] });
    const t = give(give(put(['AB'], { A: hero(), B: foe() }), 'A', a), 'A', b).start('A').dice([10, 5]).act('attack:0', 'B');
    expect([hurt(t, 'B'), has(t, 'A', a), has(t, 'A', b)]).toEqual([11, 0, 0]);
  });
  it('7.4 (3421): items that help one Casting Check do not add up, whichever words they use', () => {
    // Archsage Vestments (4812) +2 to Casting Checks, Sash of Ultimate Mastery (4863) +1, Amulet of Transcendence (4849) +2 to SPI Checks.
    const it2 = (id: string, m: Mod): string => { C.addRule(`${id}#${ID}y`, id, { name: id, mods: [m] }); return `${id}#${ID}y`; };
    const a = it2('itm.archsage-vestments', { q: 'cast', v: 2 }), b = it2('itm.sash-of-ultimate-mastery', { q: 'cast', v: 1 }), c = it2('itm.amulet-of-transcendence', { q: 'check', v: 2, type: 'SPI' }), d = it2('itm.cursed', { q: 'check', v: -1 }), talent = mods('adept', { q: 'cast', v: 1 });
    const t = put(['A...B'], { A: mage([CHAOS], { rules: [a, b, c, talent] }), B: foe() }).free().start('A').act(`power:${CHAOS}`, 'B');
    expect(check(t).mod).toBe(2 + 1);
    const u = put(['A...B'], { A: mage([CHAOS], { rules: [a, b, c, d] }), B: foe() }).free().start('A').act(`power:${CHAOS}`, 'B');
    expect(check(u).mod).toBe(2 - 1);
  });
});

describe('once for each combatant in a place', () => {
  it('scr (4588): the first time each enemy enters the area, over several rounds, and a second area counts by itself', () => {
    const r = rule('guardians', { on: [{ at: 'enters', who: 'enemy', once: 'adventure', do: [{ op: 'damage', to: 'it', roll: '2', type: 'holy' }] }] });
    const lay = (t: Table, id: number, x: number): Table => t.set((s) => { s.zones.push({ id, r, own: 0, side: 0, name: 'Spirits', cells: [t.sq(x, 0)], until: { t: 'roundEnd', r: 9 } }); });
    const t = lay(put(['A.......', 'B.......', 'C.......'], { A: hero(), B: foe({ spd: 9, ap: 9 }), C: foe({ spd: 9, ap: 9 }) }), 901, 4).free();
    const walk = (who: string, x: number, y: number): void => { t.start(who).move(x, y).end(); };
    walk('B', 4, 0); walk('B', 4, 1); walk('B', 4, 0);
    expect(t.u('B').hp).toBe(58);
    t.round();
    walk('B', 4, 1); walk('C', 4, 0);
    expect([t.u('B').hp, t.u('C').hp]).toEqual([58, 58]);
    lay(t, 902, 6);
    walk('B', 6, 0);
    expect(t.u('B').hp).toBe(56);
  });
});

describe('Advantage and Disadvantage that somebody does not get', () => {
  it('psn.t4.nightmare-extract (4409): no Advantage on Checks either, and Disadvantage stays', () => {
    const r = mods('mare', { q: 'noAdv' }), k = kit('try5', undefined, { op: 'check', who: 'self', ab: 'STR' }), up = mods('up', { q: 'checkAdv' }), down = mods('down', { q: 'checkDis' });
    const t = put(['A'], { A: hero({ rules: [k, up, r] }) }).start('A').dice([20, 9]).act(go('try5'));
    expect([check(t).adv, check(t).nat, t.left]).toEqual([[], 9, 0]);
    const u = put(['A'], { A: hero({ rules: [k, up, down, r] }) }).start('A').dice([20, 9], [20, 4]).act(go('try5'));
    expect(check(u).nat).toBe(4);
  });
  it('gen.marksman (2639): no Disadvantage from Cover within 12", and every other cause still counts', () => {
    const r = mods('marksman', { q: 'noDis', v: 'cover', if: 'atk.ranged && atk.weapon && dist(self, tgt) <= 12' }), hid = mods('thicket', { q: 'cover' });
    const at = (row: string, x: Partial<Who> = {}): string[] => { const t = put([row], { A: hero({ rules: [r], ...x }, ['wpn.longbow'], [2, 3, 0, 0]), B: foe({ rules: [hid] }) }).free().start('A').act('attack:0', 'B'); return (t.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis; };
    expect([at('A....B'), at('A............B'), at('A....B', { cond: { weakened: true } })]).toEqual([[], ['Cover'], ['Weakened']]);
  });
  it('gen.tactician (2648): +1 on Initiative once for a party, however many have it', () => {
    const r = mods('tactician', { q: 'custom', v: 1, if: "e('k') == 'init'" });
    const n = (a: string[], b: string[]): number => initBonus(put(['AC..B'], { A: hero({ rules: a }), C: hero({ side: 0, rules: b }), B: foe() }).s, 0).reduce((m, p) => m + p.n, 0);
    expect([n([], []), n([r], []), n([r], [r])]).toEqual([0, 1, 1]);
  });
});

describe('condWard', () => {
  const will = (): string => rule('will', { mods: [{ q: 'condWard', once: 'round' }] });
  it('mon.the-ancient-void-dragon (10203): every condition of the first enemy effect of a round, and nothing of the second', () => {
    const r = will(), two = kit('hex', FOE, { op: 'cond', to: 't0', c: 'slowed' }, { op: 'cond', to: 't0', c: 'weakened' });
    const t = put(['A..W'], { A: hero({ rules: [two] }), W: { m: 'mon.goblin', hp: 60, rules: [r] } }).free().start('A').act(go('hex'), 'W');
    expect(t.u('W').cond.map((x) => x.c)).toEqual([]);
    t.act(go('hex'), 'W');
    expect(t.u('W').cond.map((x) => x.c).sort()).toEqual(['slowed', 'weakened']);
    // The next round it stands ready again.
    t.set((s) => { s.units[t.id('W')].cond = []; s.units[t.id('W')].lock = []; }).end().round().start('A').act(go('hex'), 'W');
    expect(t.u('W').cond).toEqual([]);
  });
  it('mon.visath (10486, R-179): a condition that it is Immune to uses the ward as well, and one of an ally does not', () => {
    const r = will(), safe = mods('safe', { q: 'condImmune', v: 'slowed' }), slow = kit('slow3', FOE, { op: 'cond', to: 't0', c: 'slowed' }), weak = kit('weak3', FOE, { op: 'cond', to: 't0', c: 'weakened' });
    const t = put(['A..W'], { A: hero({ rules: [slow, weak] }), W: { m: 'mon.goblin', hp: 60, rules: [r, safe] } }).free().run((g) => { addCond(g, g.s.units[1], 'burning', { by: 1 }); }).start('A').act(go('slow3'), 'W').act(go('weak3'), 'W');
    expect(t.u('W').cond.map((x) => x.c)).toEqual(['burning', 'weakened']);
  });
});

describe('min of a Range', () => {
  it('pow.druidic.weather-shift-galefront (7112): 2" less, to a minimum of 6", and a Range of 6" or less keeps it', () => {
    const r = mods('gale', { q: 'range', v: -2, min: 6, if: 'atk.ranged && atk.weapon' });
    const far = (e: string, n: number, rules: string[]): boolean => put([`A${'.'.repeat(n - 1)}B`], { A: hero({ rules }, [e], [2, 2, 0, 0]), B: foe() }).start('A').no('attack:0', 'B') === null;
    // Shortbow 12".
    expect([far('wpn.shortbow', 12, []), far('wpn.shortbow', 11, [r]), far('wpn.shortbow', 10, [r])]).toEqual([true, false, true]);
    const short = mods('short', { q: 'range', v: -7 }), shorter = mods('shorter', { q: 'range', v: -5 });
    expect([far('wpn.shortbow', 7, [shorter, r]), far('wpn.shortbow', 6, [shorter, r]), far('wpn.shortbow', 6, [short, r]), far('wpn.shortbow', 5, [short, r])]).toEqual([false, true, false, true]);
  });
});

describe('may: what its holder decides to use', () => {
  it('sec.greenmark.altar-of-the-antlered-path (11200): one Check with Advantage, or +2 to one AD, and one token pays for either', () => {
    const r = rule('warding', { mods: [{ q: 'checkAdv', once: 'next', may: 'Use the Warding Charm: Advantage', if: "e('kind') == 'dodge'" }, { q: 'ad', v: 2, once: 'next', may: 'Use the Warding Charm: +2 AD' }] });
    const start = (): Table => put(['AB'], { A: hero(), B: hero({ side: 1, hp: 60, rules: [r] }, ['arm.breastplate']) }).free().start('A');
    const parts = (t: Table): string[] => (t.evs('av').at(-1) as unknown as { parts: { why: string }[] }).parts.map((x) => x.why);
    let t = start().act('attack:0', 'B');
    expect([t.asked.filter((q) => q.ctx.k === 'may').length, parts(t).includes('warding')]).toEqual([1, false]);
    // Declined, it is offered again. Accepted, it is gone.
    t.say('yes').act('attack:0', 'B');
    expect([t.asked.filter((q) => q.ctx.k === 'may').length, parts(t).includes('warding')]).toEqual([2, true]);
    t.act('attack:0', 'B');
    expect([t.asked.filter((q) => q.ctx.k === 'may').length, parts(t).includes('warding')]).toEqual([2, false]);
    // Nobody is asked about an AD that they do not have.
    expect(put(['AB'], { A: hero(), B: foe({ rules: [r] }) }).free().start('A').act('attack:0', 'B').asked.filter((q) => q.ctx.k === 'may')).toEqual([]);
    t = start().say('react.dodge', 'yes').act('attack:0', 'B');
    expect(check(t).adv).toEqual(['warding']);
    t.act('attack:0', 'B');
    expect(t.asked.filter((q) => q.ctx.k === 'may').length).toBe(1);
  });
  it('sec.undermarches (11468): +1d4 to one d20 roll, rolled once, and the preview does not count on it', () => {
    const r = rule('attuned', { mods: [{ q: 'check', v: '1d4', once: 'adventure', may: 'Add 1d4' }] }), k = kit('try6', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const t = put(['A'], { A: hero({ rules: [r, k] }) }).start('A').say('yes').dice([20, 7], [4, 3]).act(go('try6'));
    expect([check(t).total, t.left]).toEqual([7 + 3 + 3, 0]);
    t.dice([20, 7]).act(go('try6'));
    expect(check(t).total).toBe(10);
  });
  it('scn.sun-drowned-6 (14228): a d20 that counts as a natural 20 is not rolled, and it is a Critical Cast', () => {
    const r = rule('boon', { mods: [{ q: 'checkNat', v: 20, once: 'adventure', may: "Spend the Cinder Lord's Boon" }] });
    const t = put(['A...B'], { A: mage([BOLT], { rules: [r] }), B: foe() }).start('A').say('yes').free().act(`power:${BOLT}`, 'B');
    expect([check(t).nat, t.evs('cast.result').at(-1)!.crit]).toEqual([20, true]);
    t.dice([20, 13], [6, 2]).act(`power:${BOLT}`, 'B');
    expect(check(t).nat).toBe(13);
  });
  it('sec.ashlands (11370): a die off the damage of a Power, and a Monster uses what it has at once', () => {
    const r = rule('gem', { mods: [{ q: 'reduce', v: '1d6', once: 'adventure', may: 'Use the Warding Gem', if: 'atk.power' }] });
    const t = put(['A...B'], { A: mage([CHAOS]), B: foe({ rules: [r] }) }).start('A').say('yes').dice([20, 15], [6, 5], [6, 4]).act(`power:${CHAOS}`, 'B');
    expect(hurt(t, 'B')).toBe(1);
    t.dice([20, 15], [6, 5]).act(`power:${CHAOS}`, 'B');
    expect(hurt(t, 'B')).toBe(5);
    const u = put(['A...W'], { A: mage([CHAOS]), W: { m: 'mon.goblin', hp: 60, av: 0, rules: [r] } }).start('A').dice([20, 15], [6, 5], [6, 4]).act(`power:${CHAOS}`, 'W');
    expect([hurt(u, 'W'), u.asked.filter((q) => q.ctx.k === 'may').length]).toEqual([1, 0]);
  });
  it("sec.greenmark (11221): a token with an act of its own: `limit: 'next'` and `once: 'next'` spend the same one", () => {
    const r = rule('token', { acts: [{ id: 'eat', cost: {}, limit: 'next', do: [{ op: 'thp', to: 'self', n: 4 }] as Op[] }], mods: [{ q: 'check', v: 2, once: 'next', may: 'Use the token' }] }), k = kit('try7', undefined, { op: 'check', who: 'self', ab: 'STR' });
    let t = give(put(['A'], { A: hero({ rules: [k] }) }), 'A', r).free().start('A').act(`ability:${r}#act.eat`);
    expect([t.u('A').thp, has(t, 'A', r)]).toEqual([4, 0]);
    t = give(put(['A'], { A: hero({ rules: [k] }) }), 'A', r).free().start('A').say('yes').act(go('try7'));
    expect([check(t).mod, has(t, 'A', r)]).toEqual([5, 0]);
    expect(t.no(`ability:${r}#act.eat`)).not.toBeNull();
  });
  it('an attacker decides before the dice of the damage roll', () => {
    const r = rule('fury', { mods: [{ q: 'dmg', v: 6, once: 'round', may: 'Strike with fury' }] });
    const t = put(['AB'], { A: hero({ rules: [r] }), B: foe() }).start('A').say('yes').dice([10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(14);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(hurt(t, 'B')).toBe(8);
  });
});

describe('Monsters: Recharge, and activations that are not those of 9.5', () => {
  it("mon.alpha-crystal-lurker.resonating-hum (12966): `once: 'recharge'` on a trigger is spent when it answers, and rolls 5 or 6 to come back", () => {
    const id = 'mon.alpha-crystal-lurker.resonating-hum';
    C.rules.delete(id);
    C.addRule(id, id, { name: 'Resonating Hum', on: [{ at: 'actStart', once: 'recharge', if: "count('enemies', self, 4) > 0", do: [{ op: 'thp', to: 'enemies(self, 4)', n: 1 }] as Op[] }] });
    let t = put(['W..A'], { W: { m: 'mon.alpha-crystal-lurker', hp: 500 }, A: hero({ hp: 500 }) }).free();
    const seen: boolean[] = [];
    for (let i = 0; i < 24; i++) {
      t = t.start('W');
      const l = t.last, back = l.find((e) => e.t === 'note' && e.k === 'recharge') as unknown as { r: number; ok: boolean } | undefined, hum = l.some((e) => e.t === 'thp');
      // The first time it is there. After that only a 5 or 6 brings it back, and it answers at once.
      if (i === 0) expect([back, hum]).toEqual([undefined, true]); else expect([back!.ok, hum]).toEqual([back!.r >= 5, back!.r >= 5]);
      seen.push(hum);
      t = t.round();
    }
    expect([...new Set(seen)].length).toBe(2);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): no AI Steps during the first activation, and all of them later', () => {
    const r = rule('sun', { on: [{ at: 'actStart', once: 'adventure', do: [{ op: 'grant', to: 'self', rule: { name: 'Sun', mods: [{ q: 'noAiSteps' }] }, until: 'actEnd' }] as Op[] }] });
    let t = put(['W......', '.......', '......A'], { W: { m: 'mon.gorebeak-bear', hp: 60, rules: [r] }, A: hero({ hp: 60 }) }).free().start('W');
    const none = (): unknown => (t.last.find((e) => e.t === 'ai') as unknown as { skip?: unknown; none?: string } | undefined);
    expect(JSON.stringify(none())).toContain('"rule"');
    t = t.round().start('W');
    expect(JSON.stringify(none())).not.toContain('"rule"');
  });
  it('mon.old-growth-treant.performing-ritual (12429): a program that ends the activation stands in place of the script, while its condition holds', () => {
    const r = rule('ritual', { on: [{ at: 'actStart', if: 'self.hp > 30', do: [{ op: 'endAct', who: 'self' }] }] });
    let t = put(['W.A'], { W: { m: 'mon.goblin', hp: 60, rules: [r] }, A: hero({ hp: 60 }) }).free().start('W');
    expect([t.evs('damage.roll').length, t.u('W').sq, t.evs('ai').length]).toEqual([0, t.sq(0, 0), 0]);
    t = t.set((s) => { s.units[0].hp = 20; }).round().start('W');
    expect([t.evs('ai').length, t.evs('damage.roll').length]).toEqual([1, 1]);
  });
  it('sec.undermarches.kobold-scavenger-warren-exit (11484): the program moves them, and the script does nothing after it', () => {
    const r = rule('scavenger', { on: [{ at: 'actStart', if: '!self.engaged', do: [{ op: 'approach', to: 'edge' }, { op: 'endAct', who: 'self' }] as Op[] }] });
    const t = put(['.........', '..W...A..', '.........'], { W: { m: 'mon.kobold', hp: 60, rules: [r] }, A: hero({ hp: 60 }) }).free().start('W');
    expect([t.u('W').sq === t.sq(2, 1), t.evs('damage.roll').length]).toEqual([false, 0]);
    // The nearest edge is one square away, above or below.
    expect([t.sq(2, 0), t.sq(2, 2)]).toContain(t.u('W').sq);
  });
});
