// Independent audit of the casting rules and backlash (8.1 to 8.7). Every expected number is worked out from the printed text.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type On, type Table, type TableOpts, type Who } from '../kit.ts';
import { isEnemy } from '../../src/engine/unit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { tier0 } from '../../src/setup/heroes.ts';
import { check } from '../../src/setup/create.ts';
import { gainAsks } from '../../src/setup/advance.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

let db: Db;
const ID = 'fx.auditcasting.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const mods = (name: string, ...m: Mod[]): string => rule(name, { mods: m });
type Printed = Omit<PowerSpec, 'id'>;
const power = (id: string, spec: Printed): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const at = (who: TargetSpec['who'], range: number | 'global' = 24, x: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who, range, ...x } as TargetSpec];
const FOE = at('enemy'), ANY = at('any'), MATE = at('allyOrSelf');
const mage = (powers: string[], x: Partial<Who> = {}, lvl = 1): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ap: 9, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const result = (t: Table): { ok: boolean; checked: boolean; crit: boolean; nat: number; total: number } => t.evs('cast.result').at(-1) as never;
const conds = (t: Table, who = 'A'): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Table, who: string, name: string): boolean => t.u(who).rules.some((x) => C.rules.get(x.r)?.name === name);
const speed = (t: Table, who: string): number => speedOf(t.s, t.u(who), 'walk') / 2;
const next = (t: Table, who = 'A'): Table => { t.free().end().round(); return t.start(who); };
const d = (die: number, ...faces: number[]): [number, number][] => faces.map((f) => [die, f]);
const cast = (t: Table, p: string, ...on: (On | { opts: string[] })[]): Table => t.act(`power:${p}`, ...on);
const hit = (roll: string, type: string, target = FOE): Printed => ({ target, do: [{ op: 'damage', to: 'tgt', roll, type }] as Op[] });
const self = (...ops: unknown[]): Printed => ({ target: [{ t: 'self' }], do: ops as Op[] });

const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', FIRE = 'pow.arcane.fireball', WARD = 'pow.arcane.arcane-ward';
const SMITE = 'pow.divine.sacred-flame', CHAOS = 'pow.sorcery.chaos-bolt', EMBER = 'pow.sorcery.ember-pulse', VFIRE = 'pow.sorcery.volatile-fireball';
const SPIKE = 'pow.psychic.mind-spike', NEEDLE = 'pow.psychic.mind-needle', THORN = 'pow.druidic.thorn-dart';
const SBOLT = 'scr.arcane.t1.scroll-of-arcane-bolt', S2 = 'scr.arcane.t2.scroll-of-fireball', SHEAL = 'scr.divine.t1.scroll-of-cure-wounds';
const plain = (): void => {
  for (const [p, r, y] of [[BOLT, '1d6', 'arcane'], [DART, '1d4', 'arcane'], [SMITE, '1d6', 'holy'], [CHAOS, '1d6', 'fire'], [EMBER, '1d4', 'fire'], [VFIRE, '1d6', 'fire'], [SPIKE, '1d6', 'psychic'], [NEEDLE, '1d4', 'psychic'], [THORN, '1d6', 'piercing'], [FIRE, '1d6', 'fire'], [SBOLT, '1d6', 'arcane'], [S2, '1d6', 'fire']]) power(p, hit(r, y));
  power(SHEAL, self({ op: 'heal', to: 'self', roll: '1' })); power(WARD, { target: MATE, do: [{ op: 'thp', to: 'tgt', n: 4 }] });
};
beforeAll(async () => { db = await ready(); mods('full', { q: 'nrgMax', v: 9 }); });
beforeEach(plain);
const duel = (powers: string[], x: Partial<Who> = {}, y: Partial<Who> = {}, lvl = 1): Table => put(['A..B....'], { A: mage(powers, x, lvl), B: foe(y) }).start('A');
const reader = (e: string, x: Partial<Who> = {}, lvl = 1): Table => put(['A..B....'], { A: mage([], { ...x, rec: { cls: 'cls.wizard', lvl, items: [{ e, q: 2 }] } }, lvl), B: foe() }).start('A');

describe('8.1', () => {
  it('rule.8-1 (5222): every printed Power belongs to one tradition, and the caster needs both the AP and the NRG', () => {
    const l = db.powers.all;
    expect(l.every((p) => ['arcane', 'divine', 'druidic', 'sorcery', 'psychic'].includes(p.trad))).toBe(true);
    for (const x of [{ ap: 1 }, { nrg: 0 }]) expect(duel([BOLT], x).no(`power:${BOLT}`, 'B')).toMatch(/Needs/);
  });
  it('rule.8-1.tradition-summary (5236): a natural 1 fails with a bonus of 20, and brings the backlash of its own tradition', () => {
    for (const [p, trad] of [[BOLT, 'arcane'], [SMITE, 'divine'], [THORN, 'druidic'], [SPIKE, 'psychic'], [CHAOS, 'sorcery']]) {
      const t = duel([p], { plain: [0, 0, 20, 20], hp: 20 }).dice(...d(20, 1), ...d(6, 3), ...(p === CHAOS ? d(6, 2, 3) : []));
      cast(t, p, 'B');
      // Every table's 3 leaves the target alone. A Sorcery still resolves for 3.
      expect([p, result(t).checked, t.evs('backlash').map((e) => e.trad), 60 - t.u('B').hp, t.left]).toEqual([p, false, [trad], p === CHAOS ? 3 : 0, 0]);
    }
  });
  it('rule.8-1.power-navigation (5248): Tier 0 costs 1 AP and 0 NRG, so it can be cast with an empty pool', () => {
    const t = duel([DART], { nrg: 0 }).dice(...d(20, 12), ...d(4, 2));
    cast(t, DART, 'B');
    expect([t.u('A').ap, t.u('A').nrg, t.u('B').hp]).toEqual([8, 0, 58]);
  });
  it('rule.8-1.random-power-selection (5263): 1d20 finds exactly one Power in each of the 15 lists', () => {
    const seen = new Map<string, number>();
    for (const p of db.powers.all) if (p.tier > 0) { const k = `${p.trad}${p.tier}:${p.n}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
    expect([seen.size, [...seen.values()].every((n) => n === 1)]).toEqual([300, true]);
  });
});

describe('8.2 general', () => {
  it('rule.8-2 (5267): a specific rule beats the general one: a Power with Range: Global that ignores LOS', () => {
    power(BOLT, hit('1d6', 'arcane', at('enemy', 'global', { los: false } as never)));
    expect(put(['A..#....................................B'], { A: mage([BOLT]), B: foe() }).start('A').no(`power:${BOLT}`, 'B')).toBeNull();
  });
  it('rule.8-2.metal-equipment-and-traditions (5271): a metal weapon that is not equipped does not matter, and a Silvered staff is metal (3395)', () => {
    const make = (it_: Record<string, unknown>): Table => put(['A..B'], { A: mage([BOLT, THORN, CHAOS], { plain: [6, 6, 0, 0], rec: { powers: [BOLT, THORN, CHAOS], items: [{ q: 1, ...it_ } as never] } }), B: foe() }).start('A');
    const t = make({ e: 'wpn.longsword', slot: 'main' });
    expect(t.no(`power:${BOLT}`, 'B')).toMatch(/Metal/);
    t.set((s) => { s.units[0].weapons = []; });
    expect([t.no(`power:${BOLT}`, 'B'), t.no(`power:${THORN}`, 'B')]).toEqual([null, null]);
    const u = make({ e: 'wpn.quarterstaff', qual: ['qual.w.silvered'], slot: 'both' });
    expect([u.no(`power:${BOLT}`, 'B'), u.no(`power:${THORN}`, 'B'), u.no(`power:${CHAOS}`, 'B')]).toEqual(['Metal equipment prevents it.', 'Metal equipment prevents it.', null]);
  });
  it('rule.8-2.power-entry-format (5279): the Range is measured to the nearest square of a Large target', () => {
    power(BOLT, hit('1d6', 'arcane', at('enemy', 4)));
    const far = (rows: string[]): string | null => put(rows, { A: mage([BOLT]), W: { m: 'mon.ogre' } }).start('A').no(`power:${BOLT}`, 'W');
    expect([far(['A...W..', '.......']), far(['A....W.', '.......']) !== null]).toEqual([null, true]);
  });
  it('rule.8-2.powers-and-monsters (5288): one Monster of a higher Level in the area is enough, and a Hero of a higher Level is none', () => {
    power(FIRE, { target: [{ t: 'area', shape: { burst: 2 }, range: 12, hits: 'any' }], do: [{ op: 'check', who: 'area', ab: 'DEX', fail: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] }] });
    const two = put(['A...GW..'], { A: mage([FIRE]), G: { m: 'mon.goblin' }, W: { m: 'mon.dire-wolf' } }).start('A').dice(...d(20, 15, 12));
    const g = two.u('G').hp, w = two.u('W').hp;
    cast(two, FIRE, { at: [4, 0] });
    expect([result(two).nat, g - two.u('G').hp, w - two.u('W').hp, two.left]).toEqual([12, 1, 1, 0]);
    const h = put(['A...B...'], { A: mage([FIRE]), B: foe({ lvl: 9 }) }).start('A').dice(...d(20, 12, 5));
    cast(h, FIRE, { at: [4, 0] });
    expect([result(h).ok, h.u('B').hp, h.left]).toEqual([true, 59, 0]);
  });
  it('5288: a Power that asks no Check has no Disadvantage against a higher Level', () => {
    const t = put(['A..W'], { A: mage([BOLT]), W: { m: 'mon.dire-wolf' } }).start('A').dice(...d(20, 12), ...d(6, 2));
    cast(t, BOLT, 'W');
    expect([result(t).ok, t.left]).toEqual([true, 0]);
  });
  it('rule.8-2.universal-casting-sequence (5294): a Reaction that cancels a Power leaves its AP and NRG spent, with no Casting Check', () => {
    const stop = rule('stop', { reacts: [{ id: 'r', name: 'Stop', on: 'cast', cost: { ap: 1 }, protects: 'none', effect: { k: 'cancel' } }] });
    const t = duel([BOLT], {}, { ap: 3, rules: [stop] }).say('Stop').dice();
    cast(t, BOLT, 'B');
    expect([t.u('A').ap, t.u('A').nrg, t.u('B').hp, t.left]).toEqual([7, 8, 60, 0]);
  });
  it('5302: the ability score counts toward 12, and a total of 12 after a penalty of 1 needs a 13', () => {
    const slip = mods('slip', { q: 'cast', v: -1 });
    for (const [n, ok] of [[12, false], [13, true]] as const) { const t = duel([BOLT], { rules: [slip] }).free().dice(...d(20, n), ...(ok ? d(6, 2) : [])); cast(t, BOLT, 'B'); expect([n, result(t).ok]).toEqual([n, ok]); }
  });
  it('rule.8-2.power-durations (5313): an effect cast in the activation of an ally later in the round still ends with this round', () => {
    power(WARD, { target: MATE, do: [{ op: 'grant', to: 'tgt', rule: { name: 'Haste', mods: [{ q: 'speed', v: 2 }] } }] });
    const t = put(['AC..B'], { A: mage([WARD]), C: hero(), B: foe() }).start('A').dice(...d(20, 12));
    const was = speed(t, 'C');
    cast(t, WARD, 'C');
    t.end().start('C');
    expect(speed(t, 'C')).toBe(was + 2);
    t.free().end().round();
    expect(speed(t, 'C')).toBe(was);
  });
  it('rule.8-2.weather-shifts (5315): two casters: the later one counts alone, and the Weather returns only once both are over', () => {
    const wea = 'wea.auditcasting.wind';
    if (!C.rules.has(wea)) C.addRule(wea, wea, { name: wea, mods: [{ q: 'speed', v: -3 }] });
    power(THORN, self({ op: 'weather', rule: { name: 'Weather Shift: A', mods: [{ q: 'speed', v: -1 }] } }));
    const t = put(['A.C....B'], { A: mage([THORN]), C: mage([THORN]), B: foe() });
    const base = speed(t, 'B');
    t.set((s) => { s.global.push({ r: wea, id: 901, own: -1, wx: 1 } as never); }).start('A').dice(...d(20, 12));
    cast(t, THORN); t.end().start('C').dice(...d(20, 12)); cast(t, THORN);
    expect(speed(t, 'B')).toBe(base - 1);
    t.free().end().round();
    expect(speed(t, 'B')).toBe(base - 3);
  });
});

describe('Critical Casts and Critical Hits', () => {
  it('rule.8-2.critical-casts (5319): the extra die is added once to a roll that several targets share', () => {
    power(FIRE, { target: [{ t: 'area', shape: { burst: 2 }, range: 12, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] });
    const t = put(['A...BC..'], { A: mage([FIRE]), B: foe(), C: foe() }).start('A').dice(...d(20, 20), ...d(6, 2, 3));
    cast(t, FIRE, { at: [4, 0] });
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([55, 55, 0]);
  });
  it('5324: a Speed bonus and a Check bonus are raised by 1', () => {
    for (const q of ['speed', 'check'] as const) {
      power(WARD, { target: MATE, do: [{ op: 'grant', to: 'tgt', rule: { name: 'Boon', mods: [{ q, v: 2 }] } }] });
      const t = duel([WARD]).say('critPlus').dice(...d(20, 20)), was = speed(t, 'A');
      cast(t, WARD, 'A');
      if (q === 'speed') expect(speed(t, 'A')).toBe(was + 3);
      else { t.dice(...d(20, 10)); cast(t, WARD, 'A'); expect(result(t).total).toBe(13); }
    }
  });
  it('5326: the additional target must be a legal one within the Range', () => {
    power(BOLT, { target: at('enemy', 4), do: [{ op: 'push', to: 't0', d: 1 }] });
    const t = put(['A..B....', '........', '.....C..'], { A: mage([BOLT]), B: foe(), C: foe() }).start('A').dice(...d(20, 20));
    cast(t, BOLT, 'B');
    expect(t.asked.flatMap((q) => q.options.map((o) => o.id))).not.toContain('target');
  });
  it('rule.8-2.powers-and-critical-hits (5332): the extra die of a Critical Cast is a base die, so its maximum is a Critical Hit', () => {
    power(BOLT, hit('1d6', 'slashing'));
    const t = duel([BOLT]).dice(...d(20, 20), ...d(6, 2, 6, 1));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, conds(t, 'B'), t.left]).toEqual([9, ['bleeding'], 0]);
  });
  it('rule.8-2.bonus-ap-effect-limit (5336): two casters, one beneficiary, one round: one AP', () => {
    power(BOLT, { target: MATE, do: [{ op: 'ap', to: 'tgt', n: 1 }] });
    const t = put(['ACD.B'], { A: mage([BOLT]), D: mage([BOLT]), C: hero({ ap: 1 }), B: foe() }).start('A').dice(...d(20, 12));
    cast(t, BOLT, 'C'); t.end().start('D').dice(...d(20, 12)); cast(t, BOLT, 'C');
    expect(t.u('C').ap).toBe(2);
  });
});

describe('Empower, tiers, and known Powers', () => {
  const emp = (p: string, x: Partial<PowerSpec> = {}): string => power(p, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: "(n('dice', 1))d6", type: 'arcane' }], emp: [{ nrg: 2, set: { dice: 2 } }], ...x });
  it('rule.8-2.empower (5348): a failure loses the NRG of the option too, and Feedback goes by the Tier alone', () => {
    emp(BOLT);
    const t = duel([BOLT]).dice(...d(20, 1), ...d(6, 1), ...d(4, 3));
    cast(t, BOLT, 'B', { opts: ['emp:0'] });
    expect([t.u('A').nrg, t.u('A').hp, t.left]).toEqual([6, 17, 0]);
  });
  it('5360: a rule that casts a Power for 0 NRG allows no Empower option', () => {
    emp(BOLT);
    const free = rule('free-cast', { acts: [{ id: 'cast', name: 'Free Cast', cost: { ap: 1 }, power: { p: `'${BOLT}'` }, do: [] }] });
    const t = put(['A..B'], { A: mage([], { rules: [free] }), B: foe() }).start('A');
    expect(t.no(`power:${BOLT}@${free}#act.cast`, 'B', { opts: ['emp:0'] })).not.toBeNull();
  });
  it('rule.8-2.tier-0-powers (5366): a Tier 0 Power can be cast again and again while AP lasts', () => {
    const t = duel([DART], { ap: 3 }).free();
    for (let i = 0; i < 3; i++) cast(t, DART, 'B');
    expect([t.u('A').ap, t.u('A').nrg, t.evs('cast').length]).toEqual([0, 9, 3]);
  });
  const rec = (lvl: number, powers: string[]): HeroRecord => ({ id: 'x', name: 'Xan', anc: 'anc.human', bg: db.backgrounds.all[0].id, cls: 'cls.cleric', lvl, ab: [0, 0, 0, 3], hpMax: 10, luckMax: 1, nrgMax: 0, wounds: 0, injuries: [], talents: [], items: [], powers: [...tier0(db, 'cls.cleric'), ...powers] });
  it('rule.8-2.known-powers (5376): a Cleric learns no Arcane Spell and swaps no Prayer for one', () => {
    const own = db.powers.all.filter((p) => p.trad === 'divine' && p.tier === 1).slice(0, 3).map((p) => p.id);
    for (const a of [...gainAsks(db, rec(4, own)), ...gainAsks(db, rec(4, own), { 'swap.out': [own[0]] })].filter((x) => x.id === 'learn' || x.id === 'swap.in')) expect(a.options.filter((o) => !o.no).every((o) => db.powers.get(o.id).trad === 'divine')).toBe(true);
    expect(check(db, rec(1, [own[0], own[1], BOLT])).some((f) => f.code.startsWith('power'))).toBe(true);
  });
  it('rule.8-2.tradition-access-by-class (5390): the damage roll does not add the Casting Score, and a scroll is read once a round', () => {
    const t = reader(SBOLT, { plain: [0, 0, 5, 5] }).dice(...d(20, 7), ...d(6, 2));
    t.act('item:0', 'B');
    expect([result(t).total, 60 - t.u('B').hp, t.no('item:0', 'B')]).toEqual([12, 2, 'One scroll each round.']);
    expect(next(t).no('item:0', 'B')).toBeNull();
  });
});

describe('Arcane Mishaps', () => {
  const slip = (n: number, more: [number, number][] = [], x: Partial<Who> = {}, p = BOLT): Table => cast(duel([p], x, {}, 9).dice(...d(20, 1), ...d(6, n), ...more), p, 'B');
  it('rule.8-2.arcane-mishaps (5404): each natural 1 rolls once, and a total of 11 or a natural 2 rolls none', () => {
    const t = duel([BOLT]).dice(...d(20, 2));
    cast(t, BOLT, 'B');
    expect([t.evs('backlash').length, t.left]).toEqual([0, 0]);
    t.dice(...d(20, 1), ...d(6, 5), ...d(20, 1), ...d(6, 3));
    cast(t, BOLT, 'B'); cast(t, BOLT, 'B');
    expect([t.evs('backlash').length, t.left]).toEqual([2, 0]);
  });
  it('rule.8-2.arcane-mishaps.feedback (5406): a scroll of Tier 2 deals 2d4, a 4 does not explode, and AV does not stop arcane', () => {
    const t = reader(S2, { av: 5 }, 9).dice(...d(20, 1), ...d(6, 1), ...d(4, 4, 1));
    t.act('item:0', 'B');
    expect([20 - t.u('A').hp, t.u('A').items[0].q, t.left]).toEqual([5, 1, 0]);
  });
  it('5406: a caster who is Immune to arcane damage suffers none', () => {
    expect(slip(1, d(4, 3), { rules: [mods('null-arcane', { q: 'immune', v: 'arcane' })] }).u('A').hp).toBe(20);
  });
  it('rule.8-2.arcane-mishaps.energy-drain (5407): a scroll costs no NRG, but its Mishap drains it', () => {
    const t = reader(SBOLT).dice(...d(20, 1), ...d(6, 2), ...d(4, 4));
    t.act('item:0', 'B');
    expect(t.u('A').nrg).toBe(5);
  });
  it('rule.8-2.arcane-mishaps.wild-spark (5408): it wakes nobody and harms nobody within 3"', () => {
    const t = put(['A.W..B'], { A: mage([BOLT]), W: { m: 'mon.goblin', asleep: true }, B: foe() }).start('A').dice(...d(20, 1), ...d(6, 3));
    const w = t.u('W').hp;
    cast(t, BOLT, 'B');
    expect([t.u('W').hp, conds(t, 'W'), t.u('A').hp, t.left]).toEqual([w, [], 20, 0]);
  });
  it('rule.8-2.arcane-mishaps.mental-scramble (5409): Stunned stops everything now and through the next activation (5.9)', () => {
    const t = slip(4);
    // With 7 AP left there is nothing that they could do: the activation is over.
    expect(t.u('A').acting ?? false).toBe(false);
    t.free().end().round();
    expect(conds(t)).toEqual(['stunned']);
    t.start('A').end();
    expect(conds(t)).toEqual([]);
  });
  it('rule.8-2.arcane-mishaps.spell-collapse (5410): the caster may go on casting with what is left', () => {
    const t = slip(5).dice(...d(20, 12), ...d(6, 2));
    cast(t, BOLT, 'B');
    expect([t.u('A').ap, t.u('A').nrg, t.u('B').hp]).toEqual([5, 7, 58]);
  });
  it('rule.8-2.arcane-mishaps.arcane-rebound (5411): the caster makes the Check that the effect asks for, a scroll rebounds too, and so does one whose target line excludes them (R-186)', () => {
    power(BOLT, { target: ANY, do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] });
    expect(conds(slip(6, d(20, 11)))).toEqual(['frightened']);
    expect(conds(slip(6, d(20, 12)))).toEqual([]);
    power(BOLT, { target: at('any', 24, { if: 'tgt.undead' } as never), do: [{ op: 'damage', to: 'tgt', roll: '5', type: 'holy' }] });
    const t = put(['A..W'], { A: mage([BOLT]), W: { m: 'mon.zombie' } }).start('A').dice(...d(20, 1), ...d(6, 6));
    cast(t, BOLT, 'W');
    expect([t.u('A').hp, t.left]).toEqual([15, 0]);
    power(SBOLT, hit('1d6', 'arcane', ANY));
    const s = reader(SBOLT).dice(...d(20, 1), ...d(6, 6, 4));
    s.act('item:0', 'B');
    expect([s.u('A').hp, s.u('B').hp]).toEqual([16, 60]);
  });
});

describe('Divine Rebuke', () => {
  const slip = (n: number, more: [number, number][] = [], x: Partial<Who> = {}, y: Partial<Who> = {}): Table => cast(duel([SMITE, BOLT, SPIKE], x, y).dice(...d(20, 1), ...d(6, n), ...more), SMITE, 'B');
  it('rule.8-2.divine-rebuke (5415): the AP and NRG of the Prayer are gone', () => {
    expect([slip(3).u('A').ap, slip(3).u('A').nrg]).toEqual([9 - db.powers.get(SMITE).ap, 9 - db.powers.get(SMITE).nrg]);
  });
  it('rule.8-2.divine-rebuke.silence-of-faith (5417): a rule that casts a Prayer cannot either, and another Cleric can', () => {
    const gift = kit('gift', undefined, { op: 'cast', p: `'${SMITE}'` });
    const t = put(['A...B', '.....', '..C..'], { A: mage([SMITE], { rules: [gift] }), C: mage([SMITE]), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 1));
    cast(t, SMITE, 'B');
    const n = t.evs('cast').length;
    t.act(go('gift'));
    expect(t.evs('cast').length).toBe(n);
    expect(t.end().start('C').no(`power:${SMITE}`, 'B')).toBeNull();
  });
  it('rule.8-2.divine-rebuke.scourging-light (5418): HP loss, so an Immunity to holy damage does not help', () => {
    expect(slip(2, d(4, 4), { av: 9, rules: [mods('null-holy', { q: 'immune', v: 'all' })] }).u('A').hp).toBe(16);
  });
  it('rule.8-2.divine-rebuke.burden-of-doubt (5419): Weakened lasts through the next activation', () => {
    const t = next(slip(3));
    expect(conds(t)).toEqual(['weakened']);
    expect(conds(t.end())).toEqual([]);
  });
  it('rule.8-2.divine-rebuke.spent-devotion (5420): a Divine scroll loses 1 NRG and no more', () => {
    const t = put(['A..B'], { A: mage([], { rec: { cls: 'cls.cleric', items: [{ e: SHEAL, q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 4));
    t.act('item:0');
    expect(t.u('A').nrg).toBe(8);
  });
  it('rule.8-2.divine-rebuke.faltering-voice (5421): Silenced stops every tradition, through the next activation', () => {
    const t = slip(5);
    expect([t.no(`power:${BOLT}`, 'B'), t.no(`power:${SPIKE}`, 'B')]).toEqual(['Silenced.', 'Silenced.']);
    next(t);
    expect(t.no(`power:${BOLT}`, 'B')).toBe('Silenced.');
    expect(conds(t.end())).toEqual([]);
  });
  it('rule.8-2.divine-rebuke.harsh-omen (5422): 3" exactly is in range, 4" is not, and a Dodge is a Check too', () => {
    const t = put(['D...A..C', '.......B'], { A: mage([SMITE]), B: foe({ nrg: 9, rec: { powers: [NEEDLE] }, rules: [`${ID}full`] }), C: hero({ ap: 3 }), D: hero() }).start('A').dice(...d(20, 1), ...d(6, 6));
    cast(t, SMITE, 'B');
    expect([has(t, 'C', 'Harsh Omen'), has(t, 'D', 'Harsh Omen'), t.asked.length]).toEqual([true, false, 0]);
    // The Dodge of 12 is an 11 and fails.
    t.end().start('B').say('react.dodge').dice(...d(20, 12), ...d(4, 3), ...d(20, 12));
    cast(t, NEEDLE, 'C');
    expect([t.evs('check').at(-1)!.total, has(t, 'C', 'Harsh Omen')]).toEqual([11, false]);
  });
  // An ally at 0 HP may be healed and make a Check this round.
  it('5422: a Knocked Out ally within 3" can be the one who is chosen', () => {
    const t = put(['C..A..B'], { A: mage([SMITE]), B: foe(), C: hero() }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').dice(...d(20, 1), ...d(6, 6));
    cast(t, SMITE, 'B');
    expect(has(t, 'C', 'Harsh Omen')).toBe(true);
  });
});

describe('Primal Backlash', () => {
  const slip = (n: number, more: [number, number][] = [], x: Partial<Who> = {}): Table => cast(duel([THORN], x).dice(...d(20, 1), ...d(6, n), ...more), THORN, 'B');
  it('rule.8-2.primal-backlash (5426): a fumble with Disadvantage counts the die that is kept', () => {
    const dull = mods('dull', { q: 'castDis' });
    const t = duel([THORN], { rules: [dull] }).dice(...d(20, 15, 1), ...d(6, 3));
    cast(t, THORN, 'B');
    expect([t.evs('backlash').length, t.left]).toEqual([1, 0]);
  });
  it('rule.8-2.primal-backlash.thornlash (5428): it is piercing damage, so AV counts', () => {
    expect(slip(1, d(4, 3), { av: 2 }).u('A').hp).toBe(19);
  });
  it('rule.8-2.primal-backlash.mudbound (5429): Speed is halved until the end of the next activation', () => {
    const base = speed(duel([THORN]), 'A'), t = slip(2);
    expect(speed(t, 'A')).toBe(Math.floor(base / 2));
    next(t);
    expect(speed(t, 'A')).toBe(Math.floor(base / 2));
    expect(speed(t.end(), 'A')).toBe(base);
  });
  it('rule.8-2.primal-backlash.nature-rejects-the-plea (5430): an empowered Ritual loses the NRG of its option too', () => {
    power(THORN, { ...hit('1d6', 'piercing'), emp: [{ nrg: 2 }] });
    const t = duel([THORN]).dice(...d(20, 1), ...d(6, 3));
    cast(t, THORN, 'B', { opts: ['emp:0'] });
    expect([t.u('A').nrg, t.u('B').hp]).toEqual([9 - db.powers.get(THORN).nrg - 2, 60]);
  });
  it('rule.8-2.primal-backlash.wild-cry (5431): the distance is that of the Beast, the whole Group wakes, and each Group counts for itself', () => {
    power(THORN, self({ op: 'thp', to: 'self', n: 1 }));
    const t = put(['A.G...W..............', '.....................', '.......V.H...........'], { A: mage([THORN]), G: { m: 'mon.goblin', group: 2, asleep: true }, V: { m: 'mon.dire-wolf', group: 2, asleep: true }, W: { m: 'mon.dire-wolf', group: 1, asleep: true }, H: { m: 'mon.goblin', group: 1, asleep: true } }).start('A').dice(...d(20, 1), ...d(6, 4));
    cast(t, THORN);
    // The wolf W is 6" away, and the goblin H of its Group wakes with it. V is more than 6" away, though its goblin is at 2".
    const awake = (n: string): boolean => t.s.groups.find((g) => g.units.includes(t.id(n)))!.awake;
    expect([awake('W'), awake('H'), awake('V'), awake('G')]).toEqual([true, true, false, false]);
  });
  it('rule.8-2.primal-backlash.sapping-chill (5432): an AP pool of 0 stays 0, and two in one activation have one name and count once (500)', () => {
    const t = duel([THORN]).dice(...d(20, 1), ...d(6, 5), ...d(20, 1), ...d(6, 5));
    cast(t, THORN, 'B'); cast(t, THORN, 'B');
    expect(next(t).u('A').ap).toBe(2);
    const u = slip(5);
    u.free().end().round().set((s) => { s.units[0].ap = 0; }).start('A');
    expect(u.u('A').ap).toBe(0);
  });
  it('rule.8-2.primal-backlash.elemental-spill (5433): the marker is adjacent, its hazard is over with the round, and allies suffer it too', () => {
    const t = put(['.A.....C', '........'], { A: mage([THORN]), C: hero({ hp: 20 }) }).start('A');
    power(THORN, self({ op: 'thp', to: 'self', n: 1 }));
    t.stop = true;
    t.dice(...d(20, 1), ...d(6, 6));
    cast(t, THORN);
    expect(t.ask!.options.map((o) => Number(o.id)).sort((a, b) => a - b)).toEqual([[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]].map(([x, y]) => t.sq(x, y)).sort((a, b) => a - b));
    t.answer(String(t.sq(2, 0)));
    t.stop = false;
    // No damage type in the Ritual: 1d4 piercing to whoever enters.
    t.end().start('C').dice(...d(4, 2)).move(3, 0);
    expect([t.u('C').hp, t.left]).toEqual([18, 0]);
  });
});

describe('Sorcerous Backlash', () => {
  const surge = (n: number, more: [number, number][], p = CHAOS, x: Partial<Who> = {}): Table => cast(duel([p], x, {}, 9).dice(...d(20, 1), ...d(6, n), ...more), p, 'B');
  it('rule.8-2.sorcerous-backlash (5437): a failed Sorcery with a target Check still asks for it, and a natural 1 costs its Blood as well', () => {
    const t = surge(3, d(6, 2, 3));
    expect([t.u('A').hp, 60 - t.u('B').hp, t.u('A').nrg, t.left]).toEqual([19, 3, 6, 0]);
  });
  it('rule.8-2.sorcerous-backlash.uncontrolled-surge (5439): Weakened comes after the Sorcery, and lasts through the next activation', () => {
    const t = surge(1, d(6, 5));
    const i = (k: string): number => t.ev.findIndex((e) => e.t === k);
    expect(i('damage.roll')).toBeLessThan(i('cond'));
    next(t);
    expect(conds(t)).toEqual(['weakened']);
  });
  it('rule.8-2.sorcerous-backlash.physical-toll (5440): the toll is HP loss, so AV and Immunity do not stop it, and it can knock the caster out with one Wound', () => {
    const t = duel([CHAOS], { hp: 4, av: 9, rules: [mods('null-all', { q: 'immune', v: 'all' })] }, {}, 9).free();
    t.dice(...d(20, 1), ...d(6, 2), ...d(4, 3), ...d(20, 5), ...d(6, 3));
    cast(t, CHAOS, 'B');
    // Blood 1 and 3 more are one loss of 4: one Wound, not two.
    expect([t.u('A').hp, t.u('A').wounds, t.u('B').hp]).toEqual([0, 1, 57]);
  });
  it('rule.8-2.sorcerous-backlash.energy-overload (5441): never below 0', () => {
    expect(surge(3, d(6, 6, 2), CHAOS, { nrg: 2 }).u('A').nrg).toBe(0);
  });
  const field = (): Table => put(['S....B...................................T..', '............................................', 'M.......................................N...'], { S: mage([CHAOS]), T: mage([CHAOS]), M: mage([BOLT], { plain: [0, 0, 20, 0] }), N: mage([BOLT], { plain: [0, 0, 20, 0] }), B: foe() });
  const echo = (t: Table, who: string): Table => { power(CHAOS, hit('1d6', 'fire', at('enemy', 'global'))); t.start(who).dice(...d(20, 1), ...d(6, 4, 2)); cast(t, CHAOS, 'B'); return t.end(); };
  it('rule.8-2.sorcerous-backlash.chaotic-echo (5442): a Sorcery on a natural 2 resolves and pays its Blood Price, without a Backlash, and a scroll fails', () => {
    const t = duel([CHAOS], { plain: [0, 0, 0, 20] }).dice(...d(20, 1), ...d(6, 4, 2), ...d(20, 2), ...d(6, 3));
    cast(t, CHAOS, 'B'); cast(t, CHAOS, 'B');
    expect([t.u('A').hp, 60 - t.u('B').hp, t.evs('backlash').length, t.left]).toEqual([18, 5, 1, 0]);
    const s = put(['A....B', '......', '...C..'], { A: mage([CHAOS]), C: mage([], { plain: [0, 0, 20, 0], rec: { cls: 'cls.wizard', items: [{ e: SBOLT, q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 4, 2));
    cast(s, CHAOS, 'B');
    s.end().start('C').dice(...d(20, 2)).act('item:0', 'B');
    expect([result(s).ok, s.left]).toEqual([false, 0]);
  });
  it('5442: a natural 2 that the echo turns into a failure is no Critical Cast', () => {
    const sure = mods('sure-hand', { q: 'critCast', v: 20 });
    const t = duel([CHAOS], { plain: [0, 0, 0, 20], rules: [sure] }).free().dice(...d(20, 1), ...d(6, 4, 2)); cast(t, CHAOS, 'B');
    t.free(); t.dice(...d(20, 2), ...d(6, 3, 4)); cast(t, CHAOS, 'B');
    expect([result(t).checked, 60 - t.u('B').hp]).toEqual([false, 5]);
  });
  it('5439: the caster becomes Weakened although a Reaction has moved the target out of Range before the effect', () => {
    const flee = rule('flee', { reacts: [{ id: 'r', name: 'Flee', on: 'resolve', cost: { ap: 1 }, protects: 'self', do: [{ op: 'push', to: 'self', d: 4, from: 'by' }] }] });
    power(CHAOS, hit('1d6', 'fire', at('enemy', 4)));
    const t = duel([CHAOS], {}, { ap: 3, rules: [flee] }).say('Flee').dice(...d(20, 1), ...d(6, 1));
    cast(t, CHAOS, 'B');
    expect([t.u('B').hp, conds(t), t.left]).toEqual([60, ['weakened'], 0]);
  });
  it('5442: the echoes of two Sorcerers far apart both wait for the next Power near them', () => {
    const t = echo(echo(field(), 'S'), 'T');
    t.start('N').dice(...d(20, 2)); power(BOLT, hit('1d6', 'arcane', at('enemy', 'global')));
    cast(t, BOLT, 'B');
    expect(result(t).ok).toBe(false);
    t.end().start('M').free().dice(...d(20, 2), ...d(6, 3));
    cast(t, BOLT, 'B');
    expect(result(t).ok).toBe(false);
  });
  it('rule.8-2.sorcerous-backlash.warped-step (5443): walls stop the Slide, and a random Slide provokes nothing', () => {
    const t = put(['.#......', '#S#..B..', '.#......'], { S: mage([CHAOS]), B: foe() }).start('S');
    power(CHAOS, hit('1d6', 'fire', at('enemy', 24, { los: false } as never)));
    t.dice(...d(20, 1), ...d(6, 5, 3), ...d(4, 4), ...d(8, 3));
    cast(t, CHAOS, 'B');
    expect([t.u('S').sq, 60 - t.u('B').hp]).toEqual([t.sq(1, 1), 3]);
  });
  it('rule.8-2.sorcerous-backlash.mark-of-chaos (5444): it touches no other Check, and any next Power, not only a Sorcery', () => {
    const t = duel([CHAOS, BOLT], {}, {}, 9).dice(...d(20, 1), ...d(6, 6, 2));
    cast(t, CHAOS, 'B');
    const test_ = kit('try', undefined, { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 1 }] });
    t.set((s) => { s.units[0].rules.push({ r: test_, id: 950, own: 0 } as never); }).dice(...d(20, 15)).act(go('try'));
    expect(t.u('A').thp).toBe(1);
    t.dice(...d(20, 18, 4));
    cast(t, BOLT, 'B');
    expect([result(t).nat, t.left]).toEqual([4, 0]);
  });
});

describe('Psychic Feedback', () => {
  const slip = (n: number, more: [number, number][] = [], x: Partial<Who> = {}, who: Record<string, Who> = {}, rows = ['A..B....']): Table => cast(put(rows, { A: mage([SPIKE, NEEDLE], x), B: foe(), ...who }).start('A').dice(...d(20, 1), ...d(6, n), ...more), SPIKE, 'B');
  it('rule.8-2.psychic-feedback (5448): the table belongs to the ability, Tier 0 included', () => {
    const t = duel([NEEDLE], { nrg: 3 }).dice(...d(20, 1), ...d(6, 2));
    cast(t, NEEDLE, 'B');
    expect([t.u('A').nrg, t.u('B').hp]).toEqual([2, 60]);
  });
  it('rule.8-2.psychic-feedback.migrainic-shock (5450): 1d4 whatever the Tier, AV does not stop it, and it can knock the caster out', () => {
    expect(slip(1, d(4, 4), { av: 5 }).u('A').hp).toBe(16);
    const t = put(['A..B'], { A: mage([SPIKE], { hp: 1 }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 1), ...d(4, 2), ...d(20, 5));
    cast(t, SPIKE, 'B');
    expect([t.u('A').hp, t.u('A').wounds]).toEqual([0, 1]);
  });
  it('rule.8-2.psychic-feedback.nosebleed-focus-loss (5451): with nothing left it loses nothing', () => {
    expect(slip(2, [], { nrg: 1 }).u('A').nrg).toBe(0);
  });
  it('rule.8-2.psychic-feedback.mental-static (5452): whoever is Immune to Stunned goes on', () => {
    const t = slip(3, [], { rules: [mods('clear-mind', { q: 'condImmune', v: 'stunned' })] });
    expect([conds(t), t.no(`power:${NEEDLE}`, 'B')]).toEqual([[], null]);
  });
  it('rule.8-2.psychic-feedback.thought-slip (5453): it binds the caster alone', () => {
    const t = slip(4, [], {}, { C: mage([SPIKE]) }, ['A..B....', '........', '..C.....']);
    expect(t.end().start('C').no(`power:${SPIKE}`, 'B')).toBeNull();
  });
  it('rule.8-2.psychic-feedback.backwash (5454): a caster in Cover cannot Hide this round', () => {
    const t = put(['A...', 'cc..', '....', '...B'], { A: mage([SPIKE]), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 5));
    power(SPIKE, hit('1d6', 'psychic', at('enemy', 24, { los: false } as never)));
    cast(t, SPIKE, 'B');
    expect(t.no('hide')).toBe('You were revealed this round.');
  });
  it('rule.8-2.psychic-feedback.psychic-whiplash (5455): the caster chooses among two, and AV does not stop it', () => {
    const t = put(['C.A..B', 'D.....'], { A: mage([SPIKE]), B: foe(), C: hero({ av: 5 }), D: hero({ av: 5 }) }).start('A').say('D').dice(...d(20, 1), ...d(6, 6));
    cast(t, SPIKE, 'B');
    expect([t.u('C').hp, t.u('D').hp, t.u('B').hp]).toEqual([20, 19, 60]);
  });
  it('5455: with one ally at 0 HP and one on their feet, both can be chosen', () => {
    const t = put(['C.A..B', 'D.....'], { A: mage([SPIKE]), B: foe(), C: hero(), D: hero() }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').say('C').dice(...d(20, 1), ...d(6, 6));
    cast(t, SPIKE, 'B');
    expect([t.u('C').wounds, t.u('D').hp]).toEqual([1, 20]);
  });
});

describe('8.3 to 8.7', () => {
  it('rule.8-3 (5461): an option needs the NRG of the Power and of the option together', () => {
    power(BOLT, { ...hit('1d6', 'arcane'), emp: [{ nrg: 1 }] });
    expect(duel([BOLT], { nrg: 1 }).no(`power:${BOLT}`, 'B', { opts: ['emp:0'] })).toBe('Needs 2 NRG.');
    expect(duel([BOLT], { nrg: 2 }).no(`power:${BOLT}`, 'B', { opts: ['emp:0'] })).toBeNull();
  });
  it('rule.8-4 (5913): healing brings a Knocked Out ally back, and never above Max HP', () => {
    power(SMITE, { target: MATE, do: [{ op: 'heal', to: 'tgt', roll: '1d8' }] });
    const t = put(['AC.B'], { A: mage([SMITE], { hp: 18 }), C: hero(), B: foe() }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').dice(...d(20, 12), ...d(8, 5), ...d(20, 12), ...d(8, 7));
    cast(t, SMITE, 'C'); cast(t, SMITE, 'A');
    expect([t.u('C').hp, t.u('A').hp]).toEqual([5, 20]);
  });
  it('rule.8-5 (6330): the Blood Price is paid before the Sorcery resolves, and a success costs none', () => {
    const t = duel([CHAOS]).dice(...d(20, 11), ...d(6, 3));
    cast(t, CHAOS, 'B');
    const i = (k: string): number => t.ev.findIndex((e) => e.t === k);
    expect([i('blood') < i('damage.roll'), t.u('A').hp]).toEqual([true, 19]);
  });
  it('rule.8-6 (6731): a Ritual adds SPI, not INT, and costs what it prints', () => {
    const t = duel([THORN], { plain: [0, 0, 9, 1] }).dice(...d(20, 10));
    cast(t, THORN, 'B');
    expect([result(t).total, result(t).ok, 9 - t.u('A').nrg]).toEqual([11, false, db.powers.get(THORN).nrg]);
  });
  it('rule.8-7 (7156): a Psion casts in metal armour with a metal weapon in hand', () => {
    const t = put(['A..B'], { A: mage([SPIKE], { plain: [9, 9, 0, 0], rec: { powers: [SPIKE], items: [{ e: 'arm.full-plate', q: 1 }, { e: 'wpn.longsword', q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 12), ...d(6, 2));
    cast(t, SPIKE, 'B');
    expect(60 - t.u('B').hp).toBe(2);
  });
});

/* The closer's tests: every correction of the engine once more, from the text. */
describe('closing', () => {
  const slip = (p: string, die: number, more: [number, number][] = [], x: Partial<Who> = {}, ...on: On[]): Table => cast(duel([p], x, {}, 9).dice(...d(20, 1), ...d(6, die), ...more), p, ...on);
  const emp = (p: string, x: Partial<Printed> = {}): string => power(p, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: "(n('dice', 1))d6", type: 'arcane' }] as Op[], emp: [{ nrg: 2, set: { dice: 2 } }], ...x });
  const act = (name: string, cost: Record<string, number>, x: Record<string, unknown> = {}): string => rule(name, { acts: [{ id: 'cast', name, cost, power: { p: `'${BOLT}'`, ...x }, do: [] } as never] });
  const with_ = (r: string): Table => put(['A..B'], { A: mage([], { rules: [r] }), B: foe() }).start('A');
  it('5360: a rule that costs NRG allows Empower and takes both prices, and one that says so allows it for 0 NRG', () => {
    emp(BOLT);
    const own = act('own-price', { ap: 1, nrg: 3 }), t = with_(own).dice(...d(20, 12), ...d(6, 2, 3));
    t.act(`power:${BOLT}@${own}#act.cast`, 'B', { opts: ['emp:0'] });
    expect([t.u('A').nrg, 60 - t.u('B').hp, t.left]).toEqual([4, 5, 0]);
    const says = act('says-so', { ap: 1 }, { empower: true }), u = with_(says).dice(...d(20, 12), ...d(6, 2, 3));
    u.act(`power:${BOLT}@${says}#act.cast`, 'B', { opts: ['emp:0'] });
    expect([u.u('A').nrg, 60 - u.u('B').hp, u.left]).toEqual([7, 5, 0]);
  });
  it('5360: a rule for 0 NRG still casts the Power without an option, and takes no NRG', () => {
    emp(BOLT);
    const r = act('plain-gift', { ap: 1 }), t = with_(r).dice(...d(20, 12), ...d(6, 2));
    t.act(`power:${BOLT}@${r}#act.cast`, 'B');
    expect([t.u('A').nrg, 60 - t.u('B').hp, t.left]).toEqual([9, 2, 0]);
  });
  it('5360: a Reaction Power that a rule grants for 0 NRG is offered without its option, and one that is known with it', () => {
    const S = power('pow.arcane.spell-shield', { react: { on: 'resolve', protects: 'self', if: 'atk.power && in(atk.tg, self)', effect: { k: 'reduce', roll: '3' } }, do: [], emp: [{ nrg: 1, label: 'Stronger' }] } as never);
    const gift = rule('ward-gift', { acts: [{ id: 'cast', name: 'Ward Gift', cost: { ap: 1 }, power: { p: `'${S}'` }, do: [] } as never] });
    const offers = (b: Partial<Who>): string[] => { const t = put(['A..B'], { A: mage([BOLT]), B: { ...mage([], b), side: 1 } }).start('A').dice(...d(20, 12), ...d(6, 2)); cast(t, BOLT, 'B'); return t.asked.flatMap((q) => q.options.map((o) => `${o.id} ${o.label}`)).filter((x) => /shield/i.test(x)); };
    const known = offers({ rec: { powers: [S] } }), free = offers({ rules: [gift] });
    expect([known.length, known.some((x) => x.includes('Stronger')), free.length, free.some((x) => x.includes('Stronger'))]).toEqual([2, true, 1, false]);
  });
  it('5360: an op that casts at the printed NRG keeps the option', () => {
    emp(BOLT);
    const r = kit('paid-gift', undefined, { op: 'cast', p: `'${BOLT}'`, ap: 0, may: true });
    const t = with_(r).say('no').act(go('paid-gift'));
    expect(t.asked[0].options.map((o) => o.id)).toContain(`${BOLT}|0`);
  });
  it('5411 (R-186): a helpful Target: Self Power has no further effect, with one die of the Mishap and no second Casting Check', () => {
    power(WARD, { ...self({ op: 'thp', to: 'self', n: "n('x', 4)" }), emp: [{ nrg: 2, set: { x: 8 } }] });
    const t = duel([WARD]).dice(...d(20, 1), ...d(6, 6));
    cast(t, WARD, { opts: ['emp:0'] });
    expect([t.u('A').thp, t.evs('cast.result').length, t.left]).toEqual([0, 1, 0]);
  });
  it('5411 (R-186): a helpful Power gives nothing on a Rebound, neither to the ally who was the target nor to the caster', () => {
    for (const [who, thp] of [['allyOrSelf', 0], ['ally', 0]] as const) {
      power(WARD, { target: at(who), do: [{ op: 'thp', to: 'tgt', n: 4 }] });
      const t = put(['AC.B'], { A: mage([WARD]), C: hero(), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 6));
      cast(t, WARD, 'C');
      expect([who, t.u('A').thp, t.u('C').thp]).toEqual([who, thp, 0]);
    }
  });
  // 5516 to 5517: 1 to 3 combatants, three instances of 1d4 + 2. All of them may be assigned to one combatant, here the caster.
  it('5411: Arcane Salvo rebounds with all three of its damage instances', () => {
    const p = 'pow.arcane.arcane-salvo', t = duel([p]).dice(...d(20, 1), ...d(6, 6), ...d(4, 1, 2, 3));
    cast(t, p, 'B', 'B', 'B');
    expect([20 - t.u('A').hp, t.u('B').hp, t.left]).toEqual([12, 60, 0]);
  });
  it('5422: with one ally at 0 HP and one on their feet the caster chooses, an enemy is never offered, and the next Check alone suffers', () => {
    const t = put(['C.A..D', '...B..'], { A: mage([SMITE]), B: foe(), C: hero(), D: hero() }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').say('D').dice(...d(20, 1), ...d(6, 6));
    cast(t, SMITE, 'B');
    expect(t.asked.at(-1)!.options.map((o) => o.u)).toEqual([t.id('C'), t.id('D')]);
    expect([has(t, 'C', 'Harsh Omen'), has(t, 'D', 'Harsh Omen')]).toEqual([false, true]);
    const try_ = kit('strain', undefined, { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 1 }] });
    t.set((s) => { s.units[t.id('D')].rules.push({ r: try_, id: 960, own: t.id('D') } as never); }).end().start('D').dice(...d(20, 12, 12));
    t.act(go('strain')); const first = t.u('D').thp; t.act(go('strain'));
    expect([first, t.u('D').thp]).toEqual([0, 1]);
  });
  const pack = (rows: string[], who: Record<string, Who>): Table => { power(THORN, self({ op: 'thp', to: 'self', n: 1 })); return put(rows, { A: mage([THORN], { hp: 20 }), ...who }).start('A').set((s) => { for (const g of s.groups) g.mild = ['all', 'all']; }).dice(...d(20, 1), ...d(6, 4)); };
  it('5431: a mixed Group at peace with a Beast within 6" wakes, and nobody in it becomes hostile', () => {
    const t = pack(['A.W.G...V..'], { W: { m: 'mon.dire-wolf', asleep: true }, G: { m: 'mon.goblin', asleep: true }, V: { m: 'mon.dire-wolf', asleep: true } });
    const foes = (): boolean[] => ['W', 'G', 'V'].map((n) => isEnemy(t.s, t.u('A'), t.u(n)));
    expect(foes()).toEqual([false, false, false]);
    cast(t, THORN);
    // RC532 5505: "Each Resting Monster Group that has a Beast within 6" immediately becomes Awake." It no longer makes anyone hostile.
    expect([t.s.groups[0].awake, foes(), t.left]).toEqual([true, [false, false, false], 0]);
    t.free().end().start('W');
    expect(t.last.filter((e) => e.t === 'attack').map((e) => (e as never as { tg: number[] }).tg)).toEqual([]);
  });
  it('5431: a Group at peace that is out of reach or already Awake stays at peace', () => {
    const t = pack(['A......W...', '...........', '..V........'], { W: { m: 'mon.dire-wolf', group: 1, asleep: true }, V: { m: 'mon.dire-wolf', group: 2 } });
    cast(t, THORN);
    expect([t.s.groups[0].awake, isEnemy(t.s, t.u('A'), t.u('W')), isEnemy(t.s, t.u('A'), t.u('V'))]).toEqual([false, false, false]);
  });
  it('5439: a surge whose Sorcery affects someone makes the caster Weakened once, after a Blood Price of 1', () => {
    const t = slip(CHAOS, 1, d(6, 5), {}, 'B');
    expect([conds(t), t.u('A').hp, t.evs('cond').length]).toEqual([['weakened'], 19, 1]);
  });
  const ECHO = (x: Partial<Who> = {}): Table => duel([CHAOS, BOLT], { plain: [0, 0, 20, 20], ...x }, {}, 9).dice(...d(20, 1), ...d(6, 4, 2));
  it('5442: the first Power uses the echo up whatever it rolls', () => {
    const t = ECHO(); cast(t, CHAOS, 'B');
    t.dice(...d(20, 9), ...d(6, 2), ...d(20, 2), ...d(6, 2)); cast(t, BOLT, 'B'); cast(t, BOLT, 'B');
    expect([result(t).ok, t.left]).toEqual([true, 0]);
  });
  // D stands 8" from A and from C, who stand 16" apart: one Power is the next one for both echoes.
  it('5442: a Power within 10" of two echoes uses both up', () => {
    power(CHAOS, hit('1d6', 'fire', at('enemy', 'global'))); power(BOLT, hit('1d6', 'arcane', at('enemy', 'global')));
    const t = put([`A.......D.......C`, '.................', '......B..........'], { A: mage([CHAOS]), C: mage([CHAOS]), D: mage([BOLT], { plain: [0, 0, 20, 0] }), B: foe() });
    for (const who of ['A', 'C']) { t.start(who).dice(...d(20, 1), ...d(6, 4, 2)); cast(t, CHAOS, 'B'); t.end(); }
    t.start('D').dice(...d(20, 2)); cast(t, BOLT, 'B');
    expect(result(t).ok).toBe(false);
    t.dice(...d(20, 2), ...d(6, 2)); cast(t, BOLT, 'B');
    expect([result(t).ok, t.left]).toEqual([true, 0]);
  });
  it('5442: 10" from the echo is near enough, and 11" is not', () => {
    for (const [n, ok] of [[10, false], [11, true]] as const) {
      const t = put([`A${'.'.repeat(n - 1)}D`, '.'.repeat(n + 1), `.....B${'.'.repeat(n - 5)}`], { A: mage([CHAOS]), D: mage([BOLT], { plain: [0, 0, 20, 0] }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 4, 2));
      cast(t, CHAOS, 'B');
      t.end().start('D').dice(...d(20, 2), ...(ok ? d(6, 2) : [])); cast(t, BOLT, 'B');
      expect([n, result(t).ok, t.left]).toEqual([n, ok, 0]);
    }
  });
  // Perfect Formula (3041) answers an Arcane Casting Check that fails. A Check that the echo fails is one.
  it('5442: Perfect Formula answers an ordinary failed Check (the control of the next test)', () => {
    const PF = [...C.rules.keys()].find((k) => k.endsWith('perfect-formula'))!;
    const t = duel([BOLT], { rules: [PF] }, {}, 9).say('Perfect Formula').dice(...d(20, 2, 9, 12), ...d(6, 2)); cast(t, BOLT, 'B');
    expect([result(t).ok, t.u('B').hp, t.left]).toEqual([true, 58, 0]);
  });
  it('5442: the Reaction Perfect Formula is offered when the echo fails the Check', () => {
    const PF = [...C.rules.keys()].find((k) => k.endsWith('perfect-formula'))!;
    const t = ECHO({ rules: [PF] }); cast(t, CHAOS, 'B');
    t.say('Perfect Formula').dice(...d(20, 2, 9, 12), ...d(6, 2)); cast(t, BOLT, 'B');
    expect([result(t).ok, t.u('B').hp, t.left]).toEqual([true, 56, 0]);
  });
  it('5442: what answers a failed Check answers the natural 2 that the echo fails, and what answers a success does not', () => {
    const l = rule('listener', { on: [{ at: 'checkFailed', if: "e('nat') == 2", do: [{ op: 'thp', to: 'self', n: 3 }] }, { at: 'checkPassed', if: "e('nat') == 2", do: [{ op: 'thp', to: 'self', n: 7 }] }] });
    const t = ECHO({ rules: [l] }); cast(t, CHAOS, 'B');
    t.dice(...d(20, 2)); cast(t, BOLT, 'B');
    expect([result(t).ok, t.u('A').thp]).toEqual([false, 3]);
  });
  it('5455: the 1 damage is psychic, so whoever is Immune suffers none, a lone ally is not asked about, and an enemy or an ally at 4" is safe', () => {
    const t = put(['C..A..B', '.......', '......D'], { A: mage([SPIKE]), B: foe(), C: hero({ rules: [mods('null-psychic', { q: 'immune', v: 'psychic' })] }), D: hero() }).start('A').say('C').dice(...d(20, 1), ...d(6, 6));
    cast(t, SPIKE, 'B');
    expect([t.u('C').hp, t.u('D').hp, t.u('B').hp]).toEqual([20, 20, 60]);
    const far = put(['D...A..B'], { A: mage([SPIKE]), B: foe(), D: hero() }).start('A').dice(...d(20, 1), ...d(6, 6));
    cast(far, SPIKE, 'B');
    expect([far.u('D').hp, far.u('B').hp, far.left]).toEqual([20, 60, 0]);
  });
});

describe('8.2: the second look at the Mishap, the Backlash, and what stands on their tables', () => {
  it('audit rule.8-2.arcane-mishaps (5404): a 1 that Advantage throws away brings no Mishap, and one that Disadvantage keeps does', () => {
    for (const [v, dice, n] of [[1, [1, 15], 0], [-1, [15, 1], 1]] as const) {
      const t = duel([BOLT], { rules: [mods(`edge${n}`, { q: v > 0 ? 'castAdv' : 'castDis', v: 1 })] }).dice(...d(20, ...dice), ...d(6, n ? 3 : 2)); cast(t, BOLT, 'B');
      expect([v, t.evs('backlash').length, t.left]).toEqual([v, n, 0]);
    }
  });
  it('audit rule.8-2.arcane-mishaps.arcane-rebound (5411): an effect that lasts comes to the caster and not to the ally who was chosen, for the AP and NRG of one casting', () => {
    // 5611: Arcane Ward costs 1 AP and 1 NRG.
    power(WARD, { target: MATE, do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] as Op[] });
    const t = put(['A.C...B'], { A: mage([WARD]), C: hero(), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 6)); cast(t, WARD, 'C');
    expect([conds(t), conds(t, 'C'), conds(t, 'B'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([['slowed'], [], [], 8, 8, 0]);
  });
  it('audit rule.8-2.sorcerous-backlash (5437): a natural 1 costs Blood and rolls once although the bonus reaches 12, and a success costs none', () => {
    const t = duel([CHAOS], { plain: [0, 0, 0, 20] }, {}, 9).dice(...d(20, 1), ...d(6, 3), ...d(6, 1, 4)); cast(t, CHAOS, 'B');
    expect([t.u('A').hp, t.evs('backlash').length, 60 - t.u('B').hp, t.left]).toEqual([19, 1, 4, 0]);
    t.dice(...d(20, 2), ...d(6, 2)); cast(t, CHAOS, 'B');
    expect([t.u('A').hp, t.evs('backlash').length, t.left]).toEqual([19, 1, 0]);
  });
  it('audit rule.8-2.sorcerous-backlash.chaotic-echo (5442): the Prayer of an enemy fails on the 2 as well, by the normal failure of its own tradition, without a Rebuke', () => {
    const t = put(['A....', '.....', '..C.B'], { A: mage([CHAOS]), B: foe(), C: mage([SMITE], { side: 1, plain: [0, 0, 20, 20] }) }).start('A').dice(...d(20, 1), ...d(6, 4, 2)); cast(t, CHAOS, 'B');
    // 5961: Sacred Flame costs 2 NRG, and they are spent.
    t.end().start('C').dice(...d(20, 2)); const hp = t.u('A').hp; cast(t, SMITE, 'A');
    expect([result(t).ok, t.u('A').hp, t.evs('backlash').length, t.u('C').nrg, t.left]).toEqual([false, hp, 1, 7, 0]);
  });
});
