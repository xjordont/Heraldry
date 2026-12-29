// Casting, scroll rules, and backlash (7.15, 8.1, 8.2). The rules are the engine's (src/engine/cast.ts): these tests take their numbers from the printed text.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table, type On, type TableOpts, type Who } from '../kit.ts';
import { ability } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';
import { preview } from '../../src/engine/preview.ts';
import { record as makeRecord, tier0 } from '../../src/setup/heroes.ts';
import { check, powerNo } from '../../src/setup/create.ts';
import { gainAsks } from '../../src/setup/advance.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

let db: Db;
/** The Powers as printed, with their text. */
const PRINTED = JSON.parse(readFileSync(new URL('../../data/generated/powers.json', import.meta.url), 'utf8')) as { id: string; trad: string; text: string; empower: unknown[] }[];
beforeAll(async () => { db = await ready(); mods('full', { q: 'nrgMax', v: 9 }); });

const ID = 'fx.casting.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const mods = (name: string, ...m: Mod[]): string => rule(name, { mods: m });
/** A printed Power, for its costs, its Tier, and its tradition, with a program of the test. */
type Printed = Omit<PowerSpec, 'id'>;
const power = (id: string, spec: Printed): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], ANY: TargetSpec[] = [{ t: 'unit', who: 'any', range: 24 }], MATE: TargetSpec[] = [{ t: 'unit', who: 'allyOrSelf', range: 24 }], SELF: TargetSpec[] = [{ t: 'self' }];
/** 9 AP, 9 NRG, and no bonus of any kind. */
const mage = (powers: string[], x: Partial<Who> = {}, lvl = 1): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const hero = (x: Partial<Who> = {}, items: string[] = []): Who => ({ plain: [0, 0, 0, 0], ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const result = (t: Table): { ok: boolean; checked: boolean; crit: boolean; nat: number; total: number; illegal?: string } => t.evs('cast.result').at(-1) as never;
const paidFor = (t: Table, id: string): [number, number] => { const e = t.evs('cast').filter((x) => x.ent === id).at(-1)!; return [Number(e.ap), Number(e.nrg)]; };
const conds = (t: Table, who = 'A'): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Table, who: string, name: string): boolean => t.u(who).rules.some((x) => C.rules.get(x.r)?.name === name);
const speed = (t: Table, who: string): number => speedOf(t.s, t.u(who), 'walk') / 2;
/** The next round, with fresh AP and NRG kept, and A to act. */
const next = (t: Table, who = 'A'): Table => { t.free().end().round(); return t.start(who); };
/** d20 rolls and others, as [die, face]. */
const d = (die: number, ...faces: number[]): [number, number][] => faces.map((f) => [die, f]);

const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', FIRE = 'pow.arcane.fireball', WARD = 'pow.arcane.arcane-ward', SPARK = 'pow.arcane.spark-ward';
const SMITE = 'pow.divine.sacred-flame', CHAOS = 'pow.sorcery.chaos-bolt', EMBER = 'pow.sorcery.ember-pulse', VFIRE = 'pow.sorcery.volatile-fireball';
const SPIKE = 'pow.psychic.mind-spike', NEEDLE = 'pow.psychic.mind-needle', THORN = 'pow.druidic.thorn-dart', LASH = 'pow.druidic.vine-lash';
const SBOLT = 'scr.arcane.t1.scroll-of-arcane-bolt', SHEAL = 'scr.divine.t1.scroll-of-cure-wounds';
const hit = (roll: string, type: string, target = FOE): Printed => ({ target, do: [{ op: 'damage', to: 'tgt', roll, type }] as Op[] });
const ball = (roll: string, type: string, r = 2, range = 12): Printed => ({ target: [{ t: 'area', shape: { burst: r }, range, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll, type }] as Op[] });
const self = (...ops: unknown[]): Printed => ({ target: SELF, do: ops as Op[] });
/** Plain versions of the printed Powers that the tests cast. A test that needs another program sets its own. */
const plain = (): void => {
  power(BOLT, hit('1d6', 'arcane')); power(DART, hit('1d4', 'arcane')); power(SMITE, hit('1d6', 'holy')); power(CHAOS, hit('1d6', 'fire'));
  power(EMBER, hit('1d4', 'fire')); power(VFIRE, hit('1d6', 'fire')); power(SPIKE, hit('1d6', 'psychic')); power(NEEDLE, hit('1d4', 'psychic'));
  power(THORN, hit('1d6', 'piercing')); power(LASH, hit('1d4', 'blunt')); power(FIRE, hit('1d6', 'fire')); power(SBOLT, hit('1d6', 'arcane')); power(SHEAL, self({ op: 'heal', to: 'self', roll: '1' }));
  power(WARD, { target: MATE, do: [{ op: 'thp', to: 'tgt', n: 4 }] }); power(SPARK, self({ op: 'thp', to: 'self', n: 2 }));
};
/** One caster 3" from one foe. */
const duel = (powers: string[], x: Partial<Who> = {}, y: Partial<Who> = {}, lvl = 1): Table => put(['A..B....'], { A: mage(powers, x, lvl), B: foe(y) }).start('A');
const cast = (t: Table, p: string, ...on: (On | { opts: string[] })[]): Table => t.act(`power:${p}`, ...on);

/* ------------------------------------------------------------ 8.1 */

describe('Powers and traditions', () => {
  beforeAll(plain);
  it('rule.8-1 (5222): a Power costs AP and NRG, and a Hero makes a Casting Check with their score', () => {
    const t = duel([BOLT], { plain: [0, 0, 3, 0] }).dice(...d(20, 9), ...d(6, 4));
    cast(t, BOLT, 'B');
    // Arcane Bolt prints 2 AP and 1 NRG, and 9 + INT 3 = 12.
    expect([9 - t.u('A').ap, 9 - t.u('A').nrg, result(t).total, result(t).ok]).toEqual([2, 1, 12, true]);
    for (const trad of ['arcane', 'divine', 'druidic', 'sorcery', 'psychic']) expect(db.powers.all.some((p) => p.trad === trad)).toBe(true);
  });
  it('5222: Monsters, items, and hazards make no Casting Check', () => {
    const zap = kit('zap', FOE, { op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' });
    const t = put(['A..B'], { A: hero({ rules: [zap] }), B: foe() }).start('A').dice(...d(6, 5)).act(go('zap'), 'B');
    expect([t.evs('cast.result'), t.u('B').hp, t.left]).toEqual([[], 55, 0]);
    expect(db.monsters.all.filter((m) => (m as { powers?: unknown[] }).powers?.length)).toEqual([]);
  });
  it('5222: a Hireling who casts makes the Casting Check with their own score', () => {
    const t = put(['A..B'], { A: { hire: 'hire.acolyte' }, B: foe() }).set((s) => { s.units[0].powers.push(DART); }).start('A').dice(...d(20, 12), ...d(4, 2));
    cast(t, DART, 'B');
    expect(result(t).total).toBe(12 + ability(t.s, t.u('A'), 'INT'));
  });
  it('rule.8-1.tradition-summary (5236): Arcane and Psychic add INT, Divine, Druidic, and Sorceries add SPI', () => {
    for (const [p, total] of [[BOLT, 13], [SPIKE, 13], [SMITE, 15], [THORN, 15], [CHAOS, 15]] as const) {
      const t = duel([p], { plain: [0, 0, 3, 5] }).free();
      cast(t, p, 'B');
      expect([p, result(t).total - result(t).nat]).toEqual([p, total - 10]);
    }
  });
  it('5236: a total of 11 fails and 12 succeeds, except that a failed Sorcery still resolves', () => {
    for (const p of [BOLT, SMITE, THORN, SPIKE]) {
      const t = duel([p]).dice(...d(20, 11));
      cast(t, p, 'B');
      expect([p, result(t).ok, t.u('B').hp, t.left]).toEqual([p, false, 60, 0]);
      const u = duel([p]).free().dice(...d(20, 12), ...d(6, 3));
      cast(u, p, 'B');
      expect([p, result(u).ok, u.u('B').hp]).toEqual([p, true, 57]);
    }
    const s = duel([CHAOS]).dice(...d(20, 11), ...d(6, 3));
    cast(s, CHAOS, 'B');
    expect([result(s).ok, result(s).checked, s.u('B').hp, 20 - s.u('A').hp]).toEqual([true, false, 57, 1]);
  });
  it('rule.8-1.power-navigation (5248): the classes that reach each tradition, and the list of each tradition', () => {
    const who: Record<string, [string[], string]> = { arcane: [['wizard', 'trickster'], '8.3'], divine: [['cleric', 'paladin'], '8.4'], sorcery: [['sorcerer'], '8.5'], druidic: [['druid', 'ranger'], '8.6'], psychic: [['psion'], '8.7'] };
    for (const [trad, [classes, sec]] of Object.entries(who)) {
      expect([trad, db.classes.all.filter((k) => k.powers?.trad === trad).map((k) => k.id.slice(4)).sort()]).toEqual([trad, [...classes].sort()]);
      const head = db.rules.all.find((r) => r.id === `rule.${sec.replace('.', '-')}`)!;
      expect(head.name.length).toBeGreaterThan(0);
    }
    const starts = db.rules.all.filter((r) => /^rule\.8-[3-7]$/.test(r.id)).sort((a, b) => a.id.localeCompare(b.id)).map((r) => r.lines![0]);
    for (const p of db.powers.all) expect([p.id, ['arcane', 'divine', 'sorcery', 'druidic', 'psychic'][starts.filter((l) => l < p.lines![0]).length - 1]]).toEqual([p.id, p.trad]);
  });
  it('5261: a Tier 0 Power costs 1 AP and 0 NRG unless it says otherwise, and a higher one what it prints', () => {
    for (const p of PRINTED.map((x) => ({ ...db.powers.get(x.id), text: x.text }))) {
      const said = /^\d+\. [^\n]*?(\d+) AP(?: Reaction)?, (\d+) NRG/.exec(p.text);
      expect([p.id, p.ap, p.nrg]).toEqual([p.id, said ? Number(said[1]) : 1, said ? Number(said[2]) : 0]);
    }
    const t = duel([FIRE], {}, {}, 9).dice(...d(20, 12), ...d(6, 3));
    cast(t, FIRE, 'B');
    expect(paidFor(t, FIRE)).toEqual([2, 5]);
  });
  it('rule.8-1.random-power-selection (5263): every list of Tier 1 to 3 has the entries 1 to 20 of a d20, and a Tier 0 list does not', () => {
    for (const trad of ['arcane', 'divine', 'sorcery', 'druidic', 'psychic']) {
      for (const tier of [1, 2, 3]) expect([trad, tier, db.powers.all.filter((p) => p.trad === trad && p.tier === tier).map((p) => p.n).sort((a, b) => a - b)]).toEqual([trad, tier, Array.from({ length: 20 }, (_, i) => i + 1)]);
      expect(db.powers.all.filter((p) => p.trad === trad && p.tier === 0).length).toBeLessThan(20);
    }
  });
});

/* ------------------------------------------------------------ 8.2 */

describe('the general rules of 8.2', () => {
  beforeAll(plain);
  it('rule.8-2 (5267): the general rules hold for every Power unless the Power says otherwise', () => {
    // The default: a Casting Check of 11 fails. The more specific rule of a Power (its own limit) comes on top.
    power(BOLT, { ...hit('1d6', 'arcane'), limit: 'round' });
    const t = duel([BOLT, DART]).dice(...d(20, 11));
    cast(t, BOLT, 'B');
    expect([result(t).ok, t.no(`power:${BOLT}`, 'B'), t.no(`power:${DART}`, 'B')]).toEqual([false, 'Already used this round.', null]);
    plain();
  });
});

describe('metal equipment (5271)', () => {
  beforeAll(plain);
  const ALL = [BOLT, THORN, CHAOS, SMITE, SPIKE];
  // In hand by the player's own choice: by itself, a caster begins with metal carried (src/engine/build.ts).
  const HELD: Record<string, { slot: 'main' | 'off' | 'both' }> = { 'wpn.longsword': { slot: 'main' }, 'wpn.quarterstaff': { slot: 'both' }, 'shd.buckler': { slot: 'off' }, 'shd.wooden-shield': { slot: 'off' } };
  const why = (items: (string | { e: string; qual: string[] })[]): (boolean)[] => {
    const t = put(['A..B'], { A: mage(ALL, { plain: [6, 6, 0, 0], rec: { items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1, ...HELD[i] } : { ...i, q: 1 })) } }), B: foe() }).start('A');
    return ALL.map((p) => t.no(`power:${p}`, 'B') === null);
  };
  it('rule.8-2.metal-equipment-and-traditions (5271): metal Chest armour stops Arcane, Druidic, and Sorceries', () => {
    expect(why([])).toEqual([true, true, true, true, true]);
    expect(why(['arm.mail-shirt'])).toEqual([false, false, false, true, true]);
    expect(why(['arm.leather-coat'])).toEqual([true, true, true, true, true]);
  });
  it('5271: a metal weapon or shield stops Arcane and Druidic, and not a Sorcery', () => {
    expect(why(['wpn.longsword'])).toEqual([false, false, true, true, true]);
    expect(why(['shd.buckler'])).toEqual([false, false, true, true, true]);
    expect(why(['wpn.quarterstaff'])).toEqual([true, true, true, true, true]);
    expect(why(['shd.wooden-shield'])).toEqual([true, true, true, true, true]);
    expect(why(['arm.full-plate', 'wpn.longsword', 'shd.buckler'])).toEqual([false, false, false, true, true]);
  });
  it('5273: Elven Chest armour and Elven weapons do not count as metal', () => {
    expect(why([{ e: 'arm.mail-shirt', qual: ['qual.a.elven'] }, { e: 'wpn.longsword', qual: ['qual.w.elven'] }])).toEqual([true, true, true, true, true]);
  });
  it('5274: every method of casting: a scroll of that tradition, a rule that casts, and a Reaction', () => {
    const siphon = kit('siphon', undefined, { op: 'cast', p: `'${BOLT}'` });
    power(WARD, { react: { on: 'declare', effect: { k: 'reduce', roll: '4' }, protects: 'self' }, target: [], do: [] });
    const make = (items: string[]): Table => put(['A..B'], { A: mage([BOLT, WARD], { plain: [5, 0, 0, 0], rules: [siphon], rec: { powers: [BOLT, WARD], items: items.map((e) => ({ e, q: 1, ...HELD[e] })) } }), B: foe({ nrg: 9, rec: { powers: [SMITE] }, rules: [`${ID}full`] }) });
    const t = make(['wpn.longsword', SBOLT, SHEAL]).start('A');
    expect(t.no('item:1', 'B')).toBe('Metal equipment prevents it.');
    expect(t.no('item:2')).toBeNull();
    expect(t.act(go('siphon')).evs('cast')).toEqual([]);
    for (const [items, asked] of [[[], true], [['wpn.longsword'], false]] as const) {
      const u = make([...items]).start('B').dice(...d(20, 12), ...d(6, 3));
      cast(u, SMITE, 'A');
      expect(u.asked.some((q) => q.point === 'react' && q.options.some((o) => o.label.includes('Arcane Ward')))).toBe(asked);
    }
    plain();
  });
});

describe('the Power entry (5279)', () => {
  beforeAll(plain);
  const reach = (spec: TargetSpec, rows: string[]): string | null => { power(BOLT, hit('1d6', 'arcane', [spec])); return put(rows, { A: mage([BOLT]), B: foe() }).start('A').no(`power:${BOLT}`, 'B'); };
  it('rule.8-2.power-entry-format (5279): a target must be within Range and in LOS, unless the entry says Global or ignores LOS', () => {
    expect(reach({ t: 'unit', who: 'enemy', range: 4 }, ['A...B.'])).toBeNull();
    expect(reach({ t: 'unit', who: 'enemy', range: 4 }, ['A....B'])).not.toBeNull();
    expect(reach({ t: 'unit', who: 'enemy', range: 6 }, ['A.#.B.'])).not.toBeNull();
    expect(reach({ t: 'unit', who: 'enemy', range: 6, los: false }, ['A.#.B.'])).toBeNull();
    expect(reach({ t: 'unit', who: 'enemy', range: 'global', los: false }, ['A.....#................B'])).toBeNull();
    plain();
  });
  it('5282: an area may reach beyond the Range from an origin within it, and does not pass Blocking Terrain', () => {
    power(FIRE, ball('1d6', 'fire', 2, 4));
    const t = put(['A....B...', '.........', '.........'], { A: mage([FIRE]), B: foe() }).start('A').dice(...d(20, 12), ...d(6, 4));
    cast(t, FIRE, { at: [4, 0] });
    expect(t.u('B').hp).toBe(56);
    expect(t.no(`power:${FIRE}`, { at: [5, 0] })).not.toBeNull();
    const w = put(['A..B#C...', '....#....', '....#....'], { A: mage([FIRE]), B: foe(), C: foe() }).start('A').dice(...d(20, 12), ...d(6, 4));
    cast(w, FIRE, { at: [3, 0] });
    expect([w.u('B').hp, w.u('C').hp, w.left]).toEqual([56, 60, 0]);
    plain();
  });
  it('5282: one damage roll for all targets, and what hinders the roll against one of them hinders all of it (R-16)', () => {
    power(FIRE, ball('1d6', 'fire'));
    const slip = mods('slip', { q: 'defDis' });
    const t = put(['A...BC..'], { A: mage([FIRE]), B: foe({ rules: [slip] }), C: foe() }).start('A').dice(...d(20, 12), ...d(6, 5, 4));
    cast(t, FIRE, { at: [4, 0] });
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([56, 56, 0]);
    const one = put(['A...B...'], { A: mage([FIRE]), B: foe({ rules: [slip] }) }).start('A').dice(...d(20, 12), ...d(6, 5, 2));
    cast(one, FIRE, { at: [4, 0] });
    expect([one.u('B').hp, one.left]).toEqual([58, 0]);
    plain();
  });
  it('5282: one healing roll, applied to each, and a separate target Check for each', () => {
    power(WARD, { target: [{ t: 'unit', who: 'allyOrSelf', range: 6, n: 2 }], do: [{ op: 'heal', to: 't0', roll: '1d8' }] });
    const t = put(['ACD.B'], { A: mage([WARD]), C: hero({ hp: 5 }), D: hero({ hp: 9 }), B: foe() }).start('A').dice(...d(20, 12), ...d(8, 4));
    cast(t, WARD, ['C', 'D']);
    expect([t.u('C').hp, t.u('D').hp, t.left]).toEqual([9, 13, 0]);
    power(FIRE, { target: ball('1', 'fire').target, do: [{ op: 'check', who: 'area', ab: 'DEX', as: 'ok' }, { op: 'damage', to: '$okFailed', roll: '5', type: 'fire' }] });
    const u = put(['A...BC..'], { A: mage([FIRE]), B: foe(), C: foe() }).start('A').dice(...d(20, 12, 15, 2));
    cast(u, FIRE, { at: [4, 0] });
    expect([u.u('B').hp, u.u('C').hp, u.left]).toEqual([60, 55, 0]);
    plain();
  });
  it('5283: a Reaction to a Power resolves after its cost and before the Casting Check, and one to damage before the dice', () => {
    const watch = rule('watch', { reacts: [{ id: 'r', name: 'Watch', on: 'cast', cost: { ap: 1 }, protects: 'none', do: [{ op: 'thp', to: 'self', n: 1 }] }] });
    const t = duel([BOLT], {}, { ap: 3, rules: [watch] }).say('Watch').dice(...d(20, 12), ...d(6, 3));
    cast(t, BOLT, 'B');
    const at = (k: string): number => t.ev.findIndex((e) => e.t === k);
    expect(at('cast')).toBeLessThan(at('react'));
    expect(at('react')).toBeLessThan(at('cast.result'));
    expect(t.u('B').hp).toBe(58);
    const u = duel([BOLT], {}, { ap: 3 }).say('react.dodge').dice(...d(20, 12), ...d(6, 3), ...d(20, 2));
    cast(u, BOLT, 'B');
    const i = (k: string): number => u.ev.findIndex((e) => e.t === k);
    expect(i('react')).toBeLessThan(i('damage.roll'));
  });
});

describe('Monsters and Powers (5288)', () => {
  const HEX = 'pow.arcane.arcane-bolt';
  const hex = (): string => power(HEX, { target: FOE, do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] });
  const at = (m: string, lvl: number, x: Partial<Who> = {}): Table => { hex(); return put(['A..W'], { A: mage([HEX], {}, lvl), W: { m, ...x } }).start('A'); };
  it('rule.8-2.powers-and-monsters (5288): a Monster rolls nothing and the failed effect applies, unless it is Immune', () => {
    const t = at('mon.goblin', 1).dice(...d(20, 12));
    cast(t, HEX, 'W');
    expect([conds(t, 'W'), t.left]).toEqual([['frightened'], 0]);
    const u = at('mon.goblin', 1, { rules: [mods('bold', { q: 'condImmune', v: 'frightened' })] }).dice(...d(20, 12));
    cast(u, HEX, 'W');
    expect([conds(u, 'W'), u.left]).toEqual([[], 0]);
  });
  it('5288: Disadvantage on the Casting Check when the Level of the Monster is higher, and not when it is equal', () => {
    // A Dire Wolf is of Level 2.
    const t = at('mon.dire-wolf', 1).dice(...d(20, 15, 3));
    cast(t, HEX, 'W');
    expect([result(t).nat, result(t).ok, conds(t, 'W')]).toEqual([3, false, []]);
    const u = at('mon.dire-wolf', 2).dice(...d(20, 15));
    cast(u, HEX, 'W');
    expect([result(u).ok, u.left]).toEqual([true, 0]);
  });
  it('5290: a Monster that would lose or gain AP is shaken instead', () => {
    for (const n of [-1, 1]) {
      power(HEX, { target: FOE, do: [{ op: 'ap', to: 'tgt', n }] });
      const t = put(['A..W'], { A: mage([HEX]), W: { m: 'mon.goblin' } }).start('A').dice(...d(20, 12));
      const ap = t.u('W').ap;
      cast(t, HEX, 'W');
      expect([n, (t.u('W').mon as { shaken?: boolean }).shaken, t.u('W').ap]).toEqual([n, true, ap]);
    }
    plain();
  });
});

describe('the Universal Casting Sequence (5294)', () => {
  beforeAll(plain);
  it('rule.8-2.universal-casting-sequence (5294): no legal target means no declaration and no cost', () => {
    power(BOLT, hit('1d6', 'arcane', [{ t: 'unit', who: 'enemy', range: 2 }]));
    const t = duel([BOLT]);
    expect(t.no(`power:${BOLT}`, 'B')).not.toBeNull();
    expect(() => cast(t, BOLT, 'B')).toThrow();
    expect([t.u('A').ap, t.u('A').nrg, t.evs('cast')]).toEqual([9, 9, []]);
    plain();
  });
  it('5296: AP and NRG are paid before the Check, and a failure does not return them', () => {
    const t = duel([BOLT]).dice(...d(20, 5));
    cast(t, BOLT, 'B');
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 8]);
  });
  it('5296: legality is verified before the roll, and a target that has left is not rolled for', () => {
    power(BOLT, hit('1d6', 'arcane', [{ t: 'unit', who: 'enemy', range: 4 }]));
    const flee = rule('flee', { reacts: [{ id: 'r', name: 'Flee', on: 'cast', cost: { ap: 1 }, protects: 'self', do: [{ op: 'push', to: 'self', d: 4, from: 'by' }] }] });
    const t = duel([BOLT], {}, { ap: 3, rules: [flee] }).say('Flee').dice();
    cast(t, BOLT, 'B');
    expect([!!result(t).illegal, result(t).ok, t.u('A').ap, t.u('A').nrg, t.u('B').hp]).toEqual([true, false, 7, 8, 60]);
    plain();
  });
  it('5299: a natural 1 fails whatever the total, and a natural 20 succeeds whatever it is', () => {
    const t = duel([SMITE], { plain: [0, 0, 0, 20] }).dice(...d(20, 1), ...d(6, 4));
    cast(t, SMITE, 'B');
    // 6 on the Rebuke table is rolled at once: there is no ally, so nothing comes of it.
    expect([result(t).ok, t.u('B').hp]).toEqual([false, 60]);
    const u = duel([SMITE], { plain: [0, 0, 0, -10] }).dice(...d(20, 20), ...d(6, 3, 2));
    cast(u, SMITE, 'B');
    expect([result(u).ok, result(u).crit]).toEqual([true, true]);
  });
  it('5304: a target Check comes after a successful Casting Check and before what depends on it; a failed Spell has none', () => {
    const check_ = (p: string): void => { power(p, { target: FOE, do: [{ op: 'check', who: 'tgt', ab: 'DEX', fail: [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }] }] }); };
    check_(BOLT); check_(CHAOS);
    const t = duel([BOLT, CHAOS]).dice(...d(20, 12, 2));
    cast(t, BOLT, 'B');
    expect([t.u('B').hp, t.left]).toEqual([55, 0]);
    expect(t.ev.findIndex((e) => e.t === 'cast.result')).toBeLessThan(t.ev.map((e) => e.t).lastIndexOf('check'));
    t.dice(...d(20, 5));
    cast(t, BOLT, 'B');
    expect([t.u('B').hp, t.left]).toEqual([55, 0]);
    // A Sorcery resolves despite the failure, and so its Check is rolled.
    t.dice(...d(20, 5, 2));
    cast(t, CHAOS, 'B');
    expect([t.u('B').hp, t.left]).toEqual([50, 0]);
    plain();
  });
  it('5309: NRG is not reduced below 1, unless it was 0 or the reducing rule names a lower minimum', () => {
    const cheap = mods('cheap', { q: 'costNrg', v: -9 }), free = mods('freer', { q: 'costNrg', v: -9, min: 0 });
    const pay = (r: string, p: string): number => { const t = duel([p], { rules: [r] }, {}, 9).free(); cast(t, p, 'B'); return paidFor(t, p)[1]; };
    expect([pay(cheap, FIRE), pay(cheap, DART), pay(free, FIRE)]).toEqual([1, 0, 0]);
  });
  it('5311: a Sorcery makes one Casting Check, for the Critical Cast, the Blood Price, and the Backlash', () => {
    const t = duel([CHAOS]).dice(...d(20, 1), ...d(6, 3, 2, 4));
    cast(t, CHAOS, 'B');
    expect([t.ev.filter((e) => e.t === 'check').length, t.evs('blood').length, t.evs('backlash').length, t.u('B').hp, t.left]).toEqual([1, 1, 1, 56, 0]);
  });
  it('5301: a Sorcery on a natural 20 is a Critical Cast, with no Blood Price', () => {
    const t = duel([CHAOS]).dice(...d(20, 20), ...d(6, 3, 2));
    cast(t, CHAOS, 'B');
    expect([result(t).crit, t.u('A').hp, 60 - t.u('B').hp, t.left]).toEqual([true, 20, 5, 0]);
  });
});

describe('Power durations (5313)', () => {
  beforeAll(plain);
  it('rule.8-2.power-durations (5313): an ongoing effect without a duration ends at the end of the round, and damage stays', () => {
    power(BOLT, { target: FOE, do: [{ op: 'grant', to: 'tgt', rule: { name: 'Lull', mods: [{ q: 'speed', v: -2 }] } }, { op: 'damage', to: 'tgt', roll: '3', type: 'arcane' }] });
    const t = duel([BOLT]).dice(...d(20, 12));
    cast(t, BOLT, 'B');
    expect([has(t, 'B', 'Lull'), t.u('B').hp]).toEqual([true, 57]);
    t.free().end().round();
    expect([has(t, 'B', 'Lull'), t.u('B').hp]).toEqual([false, 57]);
    plain();
  });
  it('5313: a named condition keeps its own expiry', () => {
    power(BOLT, { target: FOE, do: [{ op: 'cond', to: 'tgt', c: 'stunned' }] });
    const t = duel([BOLT]).dice(...d(20, 12));
    cast(t, BOLT, 'B');
    t.free().end().round();
    // Stunned lasts until the end of their next activation (5.9).
    expect(conds(t, 'B')).toEqual(['stunned']);
    t.start('B').end();
    expect(conds(t, 'B')).toEqual([]);
    plain();
  });
  it('5313: a Summon is not removed at the end of the round', () => {
    power(THORN, { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.dire-wolf', at: 't0', range: 6 }] });
    const t = put(['A......B'], { A: mage([THORN]), B: foe() }).start('A').dice(...d(20, 12));
    cast(t, THORN, [2, 0]);
    t.free().end().round();
    expect(t.s.units.some((u) => u.kind === 'summon' && u.at === 'in')).toBe(true);
    plain();
  });
});

describe('Weather Shifts (5315)', () => {
  const RAIN = 'pow.druidic.thorn-dart', GALE = 'pow.druidic.vine-lash';
  const shift = (p: string, name: string, v: number): string => power(p, self({ op: 'weather', rule: { name, mods: [{ q: 'speed', v }] } }));
  const make = (): Table => {
    rule('haze', { mods: [{ q: 'speed', v: -1 }] });
    if (!C.rules.has('wea.casting.mire')) C.addRule('wea.casting.mire', 'wea.casting.mire', { name: 'wea.casting.mire', mods: [{ q: 'speed', v: -3 }] });
    shift(RAIN, 'Weather Shift: Calm', 0); shift(GALE, 'Weather Shift: Gale', -2);
    return put(['A......B'], { A: mage([RAIN, GALE]), B: foe() }).set((s) => { s.global.push({ r: 'wea.casting.mire', id: 900, own: -1, wx: 1 } as never); }).start('A');
  };
  it('rule.8-2.weather-shifts (5315): suppresses the persistent Weather until the end of the round, and it resumes', () => {
    const base = speed(put(['A......B'], { A: hero(), B: foe() }), 'A');
    const t = make();
    expect(speed(t, 'B')).toBe(base - 3);
    t.dice(...d(20, 12));
    cast(t, RAIN);
    expect(speed(t, 'B')).toBe(base);
    // A later one replaces an earlier one.
    t.dice(...d(20, 12));
    cast(t, GALE);
    expect(speed(t, 'B')).toBe(base - 2);
    t.free().end().round();
    expect(speed(t, 'B')).toBe(base - 3);
  });
  it('5315: a Critical Cast can extend it to the end of the following round', () => {
    const base = speed(put(['A......B'], { A: hero(), B: foe() }), 'A');
    const t = make().say('critExtend').dice(...d(20, 20));
    cast(t, RAIN);
    t.free().end().round();
    expect(speed(t, 'B')).toBe(base);
    t.round();
    expect(speed(t, 'B')).toBe(base - 3);
  });
  it('5315: it changes only the weather, so what a Power has laid stays', () => {
    const base = speed(put(['A......B'], { A: hero(), B: foe() }), 'A');
    const t = make();
    power(BOLT, { target: [{ t: 'area', shape: { burst: 1 }, range: 12 }], do: [{ op: 'zone', at: 'area', name: 'Haze', rule: `${ID}haze`, until: 'roundEnd' }] });
    t.set((s) => { s.units[0].powers.push(BOLT); }).dice(...d(20, 12, 12));
    cast(t, BOLT, { at: [7, 0] });
    cast(t, RAIN);
    expect([t.s.zones.length, speed(t, 'B')]).toEqual([1, base - 1]);
    plain();
  });
});

describe('Critical Casts (5319)', () => {
  beforeAll(plain);
  it('rule.8-2.critical-casts (5319): a damaging Power adds one die of its first base die to one damage roll', () => {
    power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d8 + 1', type: 'fire', also: [{ roll: '1d4', type: 'arcane' }] }, { op: 'damage', to: 'tgt', roll: '1d6', type: 'ice' }] });
    const t = duel([BOLT]).dice(...d(20, 20), ...d(8, 3, 5), ...d(4, 2), ...d(6, 4));
    cast(t, BOLT, 'B');
    expect([result(t).crit, 60 - t.u('B').hp, t.left]).toEqual([true, 3 + 5 + 1 + 2 + 4, 0]);
    plain();
  });
  it('5322: fixed damage gains 1d4 of its type', () => {
    power(BOLT, hit('3', 'holy'));
    const t = duel([BOLT], {}, { rules: [mods('unholy', { q: 'vulnerable', v: 'holy' })] }).dice(...d(20, 20), ...d(4, 2));
    cast(t, BOLT, 'B');
    expect(t.left).toBe(0);
    expect(t.evs('damage.roll')[0]).toBeTruthy();
    // 3 + 2, all of it holy, and so doubled.
    expect(60 - t.u('B').hp).toBe(10);
    plain();
  });
  it('5323: a healing Power restores 1d6 more to one of those affected', () => {
    power(WARD, { target: [{ t: 'unit', who: 'allyOrSelf', range: 6, n: 2 }], do: [{ op: 'heal', to: 't0', roll: '1d8' }] });
    const t = put(['ACD.B'], { A: mage([WARD]), C: hero({ hp: 5 }), D: hero({ hp: 5 }), B: foe() }).start('A').say('D').dice(...d(20, 20), ...d(6, 3), ...d(8, 4));
    cast(t, WARD, ['C', 'D']);
    expect([t.u('C').hp, t.u('D').hp, t.left]).toEqual([9, 12, 0]);
    plain();
  });
  const bulwark = (mod: Mod[]): void => { power(WARD, { target: MATE, do: [{ op: 'grant', to: 'tgt', rule: { name: 'Bulwark', mods: mod } }] }); };
  const poke = (): string => kit('poke', ANY, { op: 'damage', to: 'tgt', roll: '10', type: 'blunt' });
  const hurt = (pick: string): [Table, number] => {
    bulwark([{ q: 'av', v: 2 }]);
    const t = put(['AC..B'], { A: mage([WARD], { rules: [poke()] }), C: hero({ hp: 40 }), B: foe() }).start('A').say(pick).dice(...d(20, 20));
    cast(t, WARD, 'C');
    t.act(go('poke'), 'C');
    return [t, 40 - t.u('C').hp];
  };
  it('5324: a buff or ward raises one printed AV bonus by 1, or lasts one round longer, but not both', () => {
    const [t, plus] = hurt('critPlus');
    expect([t.asked[0].options.map((o) => o.id), plus]).toEqual([['critPlus', 'critExtend'], 10 - 3]);
    t.free().end().round();
    expect(has(t, 'C', 'Bulwark')).toBe(false);
    const [u, kept] = hurt('critExtend');
    expect(kept).toBe(10 - 2);
    u.free().end().round();
    expect(has(u, 'C', 'Bulwark')).toBe(true);
    u.round();
    expect(has(u, 'C', 'Bulwark')).toBe(false);
  });
  it('5324: the mitigation of a Reaction Power rises by 1', () => {
    power(WARD, { react: { on: 'declare', effect: { k: 'reduce', roll: '3' }, protects: 'self' }, target: [], do: [] });
    const t = put(['A..B'], { A: mage([WARD]), B: foe({ nrg: 9, rec: { powers: [BOLT] }, rules: [`${ID}full`] }) }).start('B').say('Arcane Ward').dice(...d(20, 12), ...d(20, 20), ...d(6, 5));
    cast(t, BOLT, 'A');
    expect([20 - t.u('A').hp, t.left]).toEqual([5 - 4, 0]);
    plain();
  });
  it('5324: Q19: one printed bonus is raised for everybody who receives it', () => {
    power(WARD, { target: [{ t: 'unit', who: 'allyOrSelf', range: 6, n: 2 }], do: [{ op: 'grant', to: 't0', rule: { name: 'Bulwark', mods: [{ q: 'av', v: 2 }] } }] });
    const t = put(['ACD.B'], { A: mage([WARD], { rules: [poke()] }), C: hero({ hp: 40 }), D: hero({ hp: 40 }), B: foe() }).start('A').say('critPlus').dice(...d(20, 20));
    cast(t, WARD, ['C', 'D']);
    t.act(go('poke'), 'C').act(go('poke'), 'D');
    expect([40 - t.u('C').hp, 40 - t.u('D').hp]).toEqual([7, 7]);
    plain();
  });
  it('5324: a damage bonus cannot be raised', () => {
    bulwark([{ q: 'dmg', v: 2 }]);
    const t = put(['AC..B'], { A: mage([WARD]), C: hero(), B: foe() }).start('A').dice(...d(20, 20));
    cast(t, WARD, 'C');
    expect(t.asked.flatMap((q) => q.options.map((o) => o.id))).not.toContain('critPlus');
    plain();
  });
  it('5324 (R-188): Temporary HP is neither raised nor extended', () => {
    const t = duel([SPARK]).dice(...d(20, 20));
    cast(t, SPARK);
    expect([result(t).crit, t.u('A').thp, t.asked.length]).toEqual([true, 2, 0]);
  });
  const shove = (pick: string[]): Table => {
    power(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'push', to: 't0', d: 2 }] });
    const t = put(['A.B.......', '..C.......', '..........'], { A: mage([BOLT]), B: foe(), C: foe() }).start('A').say(...pick).dice(...d(20, 20));
    return cast(t, BOLT, 'B');
  };
  const col = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
  it('5326: a control Power moves 2" farther, or affects one more legal target', () => {
    const t = shove(['critMove']);
    expect([col(t, 'B'), col(t, 'C')]).toEqual([6, 2]);
    expect(t.asked[0].options.map((o) => o.id)).toEqual(['critMove', 'target']);
    const u = shove(['target']);
    expect([col(u, 'B'), col(u, 'C') !== 2 || (u.u('C').sq / u.s.map.w | 0) !== 1]).toEqual([4, true]);
    plain();
  });
  it('5326: a control effect that ends with the round can be extended to the following round', () => {
    power(BOLT, { target: FOE, do: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'roundEnd' }] });
    const t = duel([BOLT]).say('critExtend').dice(...d(20, 20));
    cast(t, BOLT, 'B');
    t.free().end().round();
    expect(conds(t, 'B')).toEqual(['slowed']);
    t.round();
    expect(conds(t, 'B')).toEqual([]);
    plain();
  });
  it('5326: a summoning Power gets no second Summon, and with nothing that applies nothing happens', () => {
    power(THORN, { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.dire-wolf', at: 't0', range: 6 }] });
    const t = put(['A......B'], { A: mage([THORN]), B: foe() }).start('A').dice(...d(20, 20));
    cast(t, THORN, [2, 0]);
    expect([t.s.units.filter((u) => u.kind === 'summon').length, t.asked.length, t.left]).toEqual([1, 0, 0]);
    plain();
  });
  it('5328: one Casting Check grants one bonus only: a Power with its own rider takes no general one', () => {
    power(BOLT, { ...hit('1d6', 'arcane'), crit: [{ op: 'thp', to: 'self', n: 5 }] });
    const t = duel([BOLT]).dice(...d(20, 20), ...d(6, 3));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, t.u('A').thp, t.left]).toEqual([3, 5, 0]);
    plain();
    // Two sources of a Critical Cast are still one.
    const u = duel([BOLT], { rules: [mods('lucky', { q: 'critCast', v: 20 })] }).dice(...d(20, 20), ...d(6, 3, 2));
    cast(u, BOLT, 'B');
    expect([60 - u.u('B').hp, u.left]).toEqual([5, 0]);
  });
});

describe('Powers and Critical Hits (5332)', () => {
  beforeAll(plain);
  it('rule.8-2.powers-and-critical-hits (5332): a die at its maximum is a Critical Hit, explodes, and gives the rider of the first type', () => {
    power(BOLT, hit('1d6', 'slashing'));
    const t = duel([BOLT]).dice(...d(20, 12), ...d(6, 6, 2));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, conds(t, 'B'), t.left]).toEqual([8, ['bleeding'], 0]);
    plain();
  });
  it('5332: the rider of an additional damage type does not apply', () => {
    power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane', also: [{ roll: '1d6', type: 'slashing' }] }] });
    const t = duel([BOLT]).dice(...d(20, 12), ...d(6, 3, 6, 1));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, conds(t, 'B'), t.left]).toEqual([10, [], 0]);
    plain();
  });
  it('5332: the lowest damage dice are no Total Miss, and the Casting Check alone decides', () => {
    const t = duel([BOLT]).dice(...d(20, 12), ...d(6, 1));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, result(t).ok]).toEqual([1, true]);
  });
});

describe('the Bonus AP Effect Limit (5336)', () => {
  const rush = (p: string, ...ops: unknown[]): string => power(p, { target: MATE, do: ops as Op[] });
  const two = (first: unknown[], second: unknown[]): Table => {
    rush(BOLT, ...first); rush(WARD, ...second);
    const t = put(['AC..B'], { A: mage([BOLT, WARD]), C: hero({ ap: 3 }), B: foe() }).start('A').dice(...d(20, 12, 12));
    cast(t, BOLT, 'C'); cast(t, WARD, 'C');
    return t;
  };
  const GIVE = { op: 'ap', to: 'tgt', n: 1 };
  it('rule.8-2.bonus-ap-effect-limit (5336): the second Power that grants AP in a round grants none, and the rest of it resolves', () => {
    const t = two([GIVE], [GIVE, { op: 'thp', to: 'tgt', n: 3 }]);
    expect([t.u('C').ap, t.u('C').thp]).toEqual([4, 3]);
    plain();
  });
  it('5336: a cost reduction after a grant is ignored, and another combatant and the next round have their own', () => {
    const cheaper = { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Quickening', mods: [{ q: 'costAp', v: -1, once: 'next' }] } };
    const t = two([GIVE], [cheaper]);
    const k = t.u('C').ap;
    const cost = (): number => legal.actions(t.s, t.id('C')).find((b) => b.id === 'shift')!.cost.ap!;
    t.act('wait').end().start('C');
    expect(cost()).toBe(1);
    expect(k).toBe(4);
    // Each combatant for themselves: A may still benefit.
    rush(FIRE, GIVE);
    const u = put(['AC..B'], { A: mage([BOLT, FIRE]), C: hero({ ap: 3 }), B: foe() }).start('A').dice(...d(20, 12, 12, 12));
    rush(BOLT, GIVE);
    cast(u, BOLT, 'C'); cast(u, FIRE, 'A');
    expect([u.u('C').ap, u.u('A').ap]).toEqual([4, 9 - 2 - 2 + 1]);
    // The next round starts afresh.
    u.free().end().round().start('A').dice(...d(20, 12));
    cast(u, BOLT, 'C');
    expect(u.u('C').ap).toBe(4);
    plain();
  });
  it('5336: a grant after a reduction that was used is ignored, and a scroll counts as a Power does', () => {
    const cheaper = { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Quickening', mods: [{ q: 'costAp', v: -1, once: 'next' }] } };
    const t = two([cheaper], [{ op: 'thp', to: 'tgt', n: 1 }]);
    t.act('wait').end().start('C').act('shift', [2, 0]);
    expect(t.u('C').ap).toBe(3);
    rush(FIRE, GIVE);
    t.free().end().start('A').set((s) => { s.units[0].powers.push(FIRE); }).dice(...d(20, 12));
    // Whatever C has left, the later grant adds nothing to it.
    const left = t.u('C').ap;
    cast(t, FIRE, 'C');
    expect([t.u('C').ap, t.evs('note').some((e) => e.k === 'apBonus')]).toEqual([left, true]);
    rush(SBOLT, GIVE); rush(BOLT, GIVE);
    const u = put(['AC..B'], { A: mage([BOLT], { rec: { powers: [BOLT], cls: 'cls.wizard', items: [{ e: SBOLT, q: 1 }] } }), C: hero({ ap: 3 }), B: foe() }).start('A').dice(...d(20, 12, 12));
    u.act('item:0', 'C');
    cast(u, BOLT, 'C');
    expect(u.u('C').ap).toBe(4);
    plain();
  });
  it('5336: an effect that is no Power or scroll is not limited by it', () => {
    const rally = kit('rally', MATE, GIVE);
    rush(BOLT, GIVE);
    const t = put(['AC..B'], { A: mage([BOLT], { rules: [rally] }), C: hero({ ap: 3 }), B: foe() }).start('A').dice(...d(20, 12));
    cast(t, BOLT, 'C');
    t.act(go('rally'), 'C');
    expect(t.u('C').ap).toBe(5);
    plain();
  });
});

describe('Empower (5348)', () => {
  const emp = (p: string): string => power(p, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: "(n('dice', 1))d6", type: 'arcane' }], emp: [{ nrg: 2, set: { dice: 2 } }, { nrg: 3, set: { dice: 3 } }] });
  const at = (x: Partial<Who> = {}): Table => { emp(BOLT); return duel([BOLT], x); };
  it('rule.8-2.empower (5348): pays its NRG on top, takes its effect, and uses the same Casting Check', () => {
    const t = at().dice(...d(20, 12), ...d(6, 2, 3));
    cast(t, BOLT, 'B', { opts: ['emp:0'] });
    expect([paidFor(t, BOLT), t.u('A').nrg, 60 - t.u('B').hp, t.left]).toEqual([[2, 3], 6, 5, 0]);
  });
  it('5358: one option per cast, and not without the NRG for it', () => {
    const t = at().dice(...d(20, 12), ...d(6, 2, 3));
    cast(t, BOLT, 'B', { opts: ['emp:0', 'emp:1'] });
    expect([t.u('A').nrg, t.left]).toEqual([6, 0]);
    const u = at({ nrg: 2 });
    expect(u.no(`power:${BOLT}`, 'B')).toBeNull();
    expect(u.no(`power:${BOLT}`, 'B', { opts: ['emp:0'] })).toBe('Needs 3 NRG.');
  });
  it('5359: a Critical Cast adds its one die to an empowered Power, and a backlash applies as ever', () => {
    const t = at().dice(...d(20, 20), ...d(6, 2, 3, 4));
    cast(t, BOLT, 'B', { opts: ['emp:0'] });
    expect([60 - t.u('B').hp, t.left]).toEqual([9, 0]);
    const u = at().dice(...d(20, 1), ...d(6, 4));
    cast(u, BOLT, 'B', { opts: ['emp:0'] });
    expect([u.u('A').nrg, conds(u)]).toEqual([6, ['stunned']]);
  });
  it('5360: a scroll offers no Empower option, and one that is named changes nothing', () => {
    emp(SBOLT);
    const t = put(['A..B'], { A: mage([], { rec: { cls: 'cls.wizard', items: [{ e: SBOLT, q: 1 }] } }), B: foe() }).start('A');
    expect(legal.actions(t.s, 0).find((b) => b.id === 'item:0')!.opts ?? []).toEqual([]);
    t.dice(...d(20, 12), ...d(6, 4)).act('item:0', 'B', { opts: ['emp:0'] });
    // One d6, not the two of the option, and no NRG.
    expect([t.u('A').nrg, 60 - t.u('B').hp, t.left]).toEqual([9, 4, 0]);
  });
  it('5362: a Sorcery has an Empower option only if it prints one', () => {
    for (const p of PRINTED.filter((x) => x.trad === 'sorcery')) expect([p.id, p.empower.length > 0]).toEqual([p.id, p.text.includes('[Empower')]);
    plain();
    expect(duel([CHAOS]).no(`power:${CHAOS}`, 'B', { opts: ['emp:0'] })).toBe('No such Empower option.');
  });
  const magic = (): string => rule('deep-magic', { acts: [{ id: 'cast', name: 'Deep Magic', cost: { ap: 1, luck: 1 }, power: { p: `'${BOLT}'` }, do: [] }] });
  it('5360: a rule that grants a Power without spending NRG allows no Empower option', () => {
    emp(BOLT);
    const t = put(['A..B'], { A: mage([], { rules: [magic()], luck: 3, rec: { luckMax: 3 } }), B: foe() }).set((s) => { s.units[0].luck = 3; }).start('A');
    expect(t.no(`power:${BOLT}@${magic()}#act.cast`, 'B', { opts: ['emp:0'] })).not.toBeNull();
  });
  it('5360: an op that casts for 0 NRG offers no Empower option', () => {
    emp(BOLT);
    const gift = kit('gift', undefined, { op: 'cast', p: `'${BOLT}'`, nrg: 0, may: true });
    const t = put(['A..B'], { A: mage([], { rules: [gift] }), B: foe() }).start('A').say('no').act(go('gift'));
    expect(t.asked[0].options.map((o) => o.id)).toEqual([`${BOLT}|-1`, 'no']);
  });
});

describe('Tier 0 and known Powers', () => {
  beforeAll(plain);
  const CLASSES = ['cls.wizard', 'cls.trickster', 'cls.cleric', 'cls.paladin', 'cls.druid', 'cls.ranger', 'cls.sorcerer', 'cls.psion'];
  it('rule.8-2.tier-0-powers (5366): a class knows its three Tier 0 Powers, of its own tradition', () => {
    for (const cls of CLASSES) {
      const l = tier0(db, cls).map((id) => db.powers.get(id));
      expect([cls, l.length, l.every((p) => p.tier === 0 && p.trad === db.classes.get(cls).powers!.trad)]).toEqual([cls, 3, true]);
    }
    expect(tier0(db, 'cls.ranger')).not.toEqual(tier0(db, 'cls.druid'));
  });
  it('5370: a Tier 0 Power costs 1 AP and no NRG, and follows the damage rules of its tradition: AV stops blunt, not arcane', () => {
    for (const [p, type, lost] of [[DART, 'arcane', 3], [LASH, 'blunt', 1]] as const) {
      const t = duel([p], {}, { rules: [mods('hide2', { q: 'av', v: 2 })] }).dice(...d(20, 12), ...d(4, 3));
      cast(t, p, 'B');
      expect([type, paidFor(t, p), 60 - t.u('B').hp]).toEqual([type, [1, 0], lost]);
    }
  });
  it('5372: from Caster Supremacy on, a damaging Tier 0 Power rolls one more base die of its own kind, and no other Power does', () => {
    const wizard = (lvl: number, p: string, ...dice: [number, number][]): Table => {
      const t = put(['A..B'], { A: mage([p], { rec: { powers: [p], cls: 'cls.wizard', lvl } }, lvl), B: foe() }).start('A').dice(...d(20, 12), ...dice);
      return cast(t, p, 'B');
    };
    const four = wizard(4, DART, ...d(4, 2, 3));
    expect([60 - four.u('B').hp, four.left]).toEqual([5, 0]);
    const three = wizard(3, DART, ...d(4, 2));
    expect([60 - three.u('B').hp, three.left]).toEqual([2, 0]);
    const one = wizard(4, BOLT, ...d(6, 2));
    expect([60 - one.u('B').hp, one.left]).toEqual([2, 0]);
  });
  const rec = (over: Partial<HeroRecord> = {}): HeroRecord => ({ id: 'x', name: 'Xan', anc: 'anc.human', bg: db.backgrounds.all[0].id, cls: 'cls.wizard', lvl: 4, ab: [0, 0, 3, 0], hpMax: 10, luckMax: 1, nrgMax: 0, wounds: 0, injuries: [], talents: [], items: [], powers: [...tier0(db, 'cls.wizard'), BOLT, FIRE], ...over });
  const faults = (h: HeroRecord, code: string): number => check(db, h).filter((f) => f.code === code).length;
  it('5369: Tier 0 Powers do not count against the Powers that a Hero has learned', () => {
    const four = db.powers.all.filter((p) => p.trad === 'arcane' && p.tier === 1).slice(0, 5).map((p) => p.id);
    // A Level 3 Wizard starts with 4 and has learned 1 more.
    const h = rec({ lvl: 3, powers: [...tier0(db, 'cls.wizard'), ...four] });
    expect([faults(h, 'power.many'), faults(h, 'power.few'), faults(h, 'power.tier0')]).toEqual([0, 0, 0]);
    expect(faults(rec({ lvl: 3, powers: four }), 'power.tier0')).toBe(3);
  });
  it('rule.8-2.known-powers (5376): no preparation: every known Power is there, given the AP, the NRG, and a target', () => {
    const t = duel([BOLT, DART, FIRE, SPARK], {}, {}, 5);
    for (const p of [BOLT, DART, FIRE, SPARK]) expect(legal.actions(t.s, t.id('A')).some((b) => b.id === `power:${p}` && !b.no)).toBe(true);
    expect(t.no(`power:${SPIKE}`, 'B')).toBe('Power not known.');
    expect(duel([FIRE], { nrg: 4 }, {}, 5).no(`power:${FIRE}`, 'B')).toBe('Needs 5 NRG.');
    expect(duel([FIRE], { ap: 1 }, {}, 5).no(`power:${FIRE}`, 'B')).toBe('Needs 2 AP.');
  });
  it('5379: a Hero begins with the Tier 0 Powers of the class and the number that the Level 1 entry gives', () => {
    for (const [cls, n] of [['cls.wizard', 4], ['cls.cleric', 3], ['cls.sorcerer', 3], ['cls.psion', 3], ['cls.druid', 3]] as const) expect([cls, db.classes.get(cls).powers!.start]).toEqual([cls, n]);
    const h = makeRecord(db, { id: 'x', name: 'Xan', anc: 'anc.human', bg: db.backgrounds.all[0].id, cls: 'cls.wizard', powers: [BOLT], talents: [], items: [] } as never);
    expect(h.powers).toEqual([...tier0(db, 'cls.wizard'), BOLT]);
  });
  it('5382: one more Power at the Levels of the class, from a tier that is open, and never one already known', () => {
    const learn = (lvl: number): string[] => gainAsks(db, rec({ lvl })).find((a) => a.id === 'learn')?.options.filter((o) => !o.no).map((o) => o.id) ?? [];
    expect(learn(3)).toEqual([]);
    expect(learn(4).some((id) => db.powers.get(id).tier === 2)).toBe(true);
    // Level 5 opens Tier 2: lower tiers stay open, and Tier 3 is shut until Level 9.
    expect([...new Set(learn(4).map((id) => db.powers.get(id).tier))].sort()).toEqual([1, 2]);
    expect([learn(4).includes(BOLT), learn(4).every((id) => db.powers.get(id).trad === 'arcane')]).toEqual([false, true]);
    expect([...new Set(learn(8).map((id) => db.powers.get(id).tier))].sort()).toEqual([1, 2, 3]);
    expect(powerNo(db, 'cls.wizard', 4, FIRE, [])).toContain('Tier 2');
    expect(powerNo(db, 'cls.wizard', 5, BOLT, [BOLT])).toContain('already');
  });
  it('5384: at each Level one Power of Tier 1 to 3 may be replaced, never a Tier 0 one, by one of the same tradition', () => {
    const asks = gainAsks(db, rec(), {});
    expect(asks.find((a) => a.id === 'swap.out')!.options.map((o) => o.id).sort()).toEqual([BOLT, FIRE].sort());
    const into = gainAsks(db, rec(), { 'swap.out': [BOLT] }).find((a) => a.id === 'swap.in')!.options.filter((o) => !o.no).map((o) => db.powers.get(o.id));
    expect([into.length > 0, into.every((p) => p.trad === 'arcane' && p.tier >= 1 && p.tier <= 2)]).toEqual([true, true]);
  });
  it('5385: a Power is not known twice, and a rule may teach one beyond the class', () => {
    expect(faults(rec({ powers: [...tier0(db, 'cls.wizard'), BOLT, BOLT] }), 'power.twice')).toBe(1);
    const extra = db.powers.all.filter((p) => p.trad === 'arcane' && p.tier === 1).slice(0, 7).map((p) => p.id), h = rec({ lvl: 3, powers: [...tier0(db, 'cls.wizard'), ...extra] });
    expect(faults(h, 'power.many')).toBe(1);
    expect(check(db, h, { taught: extra.slice(0, 2) }).filter((f) => f.code.startsWith('power'))).toEqual([]);
  });
});

describe('tradition access by class (5390) and scrolls', () => {
  beforeAll(plain);
  it('rule.8-2.tradition-access-by-class (5390): a damage expression is complete, and adds a score only where it prints it, once', () => {
    const t = duel([BOLT], { plain: [3, 3, 3, 3] }).dice(...d(20, 12), ...d(6, 4));
    cast(t, BOLT, 'B');
    expect(60 - t.u('B').hp).toBe(4);
    power(BOLT, hit('1d6 + INT', 'arcane'));
    const u = duel([BOLT], { plain: [0, 0, 3, 0] }).dice(...d(20, 12), ...d(6, 4));
    cast(u, BOLT, 'B');
    expect(60 - u.u('B').hp).toBe(7);
    plain();
  });
  const read = (cls: string | undefined, lvl: number, ...dice: number[]): Table => {
    const t = put(['A..B'], { A: mage([], { rec: { ...(cls ? { cls } : {}), items: [{ e: SBOLT, q: 1 }] } }, lvl), B: foe() }).start('A').dice(...d(20, ...dice), ...d(6, 3));
    return t.act('item:0', 'B');
  };
  it('5400: a scroll is read for 1 AP and no NRG, and is used up', () => {
    const t = read('cls.wizard', 1, 12);
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').items[0].q, 60 - t.u('B').hp, t.left]).toEqual([8, 9, 0, 3, 0]);
  });
  it('5400: no class or Level is needed, but without access the Casting Check has Disadvantage', () => {
    for (const [cls, lvl] of [['cls.wizard', 1], ['cls.trickster', 1]] as const) expect(read(cls, lvl, 12).left).toBe(0);
    for (const [cls, lvl] of [[undefined, 9], ['cls.cleric', 9]] as const) {
      const t = put(['A..B'], { A: mage([], { rec: { ...(cls ? { cls } : {}), items: [{ e: SBOLT, q: 1 }] } }, lvl), B: foe() }).start('A').dice(...d(20, 15, 5));
      t.act('item:0', 'B');
      expect([cls, result(t).nat, result(t).ok, t.left]).toEqual([cls, 5, false, 0]);
    }
  });
  it('5400: a Level too low for the tier of the scroll is no access either', () => {
    const S2 = 'scr.arcane.t2.scroll-of-fireball';
    power(S2, hit('1d6', 'fire'));
    for (const [lvl, dice] of [[4, [15, 5]], [5, [15]]] as const) {
      const t = put(['A..B'], { A: mage([], { rec: { cls: 'cls.wizard', lvl, items: [{ e: S2, q: 1 }] } }, lvl), B: foe() }).start('A').dice(...d(20, ...dice), ...(lvl === 5 ? d(6, 3) : []));
      t.act('item:0', 'B');
      expect([lvl, result(t).ok, t.left]).toEqual([lvl, lvl === 5, 0]);
    }
  });
});

/* ------------------------------------------------------------ backlash */

describe('Arcane Mishaps (5404)', () => {
  beforeAll(plain);
  const mishap = (n: number, p = BOLT, x: Partial<Who> = {}, more: [number, number][] = [], lvl = 9): Table => {
    const t = duel([p], x, {}, lvl).dice(...d(20, 1), ...d(6, n), ...more);
    return cast(t, p, ...(p === SPARK || p === FIRE ? [] : ['B']));
  };
  it('rule.8-2.arcane-mishaps (5404): a natural 1 fails and rolls 1d6, also with a scroll', () => {
    const t = mishap(4);
    expect([result(t).ok, t.evs('backlash').length, t.u('B').hp, t.left]).toEqual([false, 1, 60, 0]);
    const s = put(['A..B'], { A: mage([], { rec: { items: [{ e: SBOLT, q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 1, 1), ...d(6, 4));
    s.act('item:0', 'B');
    expect([conds(s), s.u('B').hp, s.left]).toEqual([['stunned'], 60, 0]);
  });
  it('rule.8-2.arcane-mishaps.feedback (5406): 1d4 arcane damage for each Tier, and none for Tier 0', () => {
    expect(20 - mishap(1, BOLT, {}, d(4, 3)).u('A').hp).toBe(3);
    power(FIRE, hit('1d6', 'fire'));
    const t = duel([FIRE], {}, {}, 9).dice(...d(20, 1), ...d(6, 1), ...d(4, 3, 4));
    cast(t, FIRE, 'B');
    expect([20 - t.u('A').hp, t.left]).toEqual([7, 0]);
    const z = mishap(1, DART);
    expect([z.u('A').hp, z.left]).toEqual([20, 0]);
    plain();
  });
  it('rule.8-2.arcane-mishaps.energy-drain (5407): 1d4 NRG beyond the cost', () => {
    const t = mishap(2, BOLT, {}, d(4, 3));
    expect([t.u('A').nrg, t.u('A').hp]).toEqual([9 - 1 - 3, 20]);
    expect(mishap(2, BOLT, { nrg: 2 }, d(4, 4)).u('A').nrg).toBe(0);
  });
  it('rule.8-2.arcane-mishaps.wild-spark (5408): the display harms nobody', () => {
    const t = mishap(3);
    expect([t.u('A').hp, t.u('B').hp, conds(t), conds(t, 'B'), t.u('A').nrg, t.left]).toEqual([20, 60, [], [], 8, 0]);
  });
  it('rule.8-2.arcane-mishaps.mental-scramble (5409): the caster becomes Stunned', () => {
    expect(conds(mishap(4))).toEqual(['stunned']);
  });
  it('rule.8-2.arcane-mishaps.spell-collapse (5410): the AP and NRG are gone, and nothing else happens', () => {
    const t = mishap(5);
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').hp, t.u('B').hp, conds(t), t.left]).toEqual([7, 8, 20, 60, [], 0]);
  });
  it('rule.8-2.arcane-mishaps.arcane-rebound (5411): a harmful Power that chooses combatants resolves against the caster (R-186)', () => {
    const t = mishap(6, BOLT, {}, d(6, 4));
    // The Arcane Bolt of the test may target an enemy only, which does not matter here.
    expect([t.u('A').hp, t.u('B').hp]).toEqual([16, 60]);
    power(BOLT, hit('1d6', 'arcane', ANY));
    const u = mishap(6, BOLT, {}, d(6, 4));
    expect([20 - u.u('A').hp, u.u('B').hp, u.left]).toEqual([4, 60, 0]);
    const w = duel([WARD]).dice(...d(20, 1), ...d(6, 6));
    cast(w, WARD, 'A');
    expect(w.u('A').thp).toBe(0);
    plain();
  });
  it('5411: an area Power has no effect on a Rebound', () => {
    power(FIRE, ball('1d6', 'fire'));
    const t = duel([FIRE], {}, {}, 9).dice(...d(20, 1), ...d(6, 6));
    cast(t, FIRE, { at: [1, 0] });
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([20, 60, 0]);
    plain();
  });
  it('5411: the unempowered effect resolves', () => {
    power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: "n('x', 4)", type: 'arcane' }], emp: [{ nrg: 2, set: { x: 8 } }] });
    const t = duel([BOLT]).dice(...d(20, 1), ...d(6, 6));
    cast(t, BOLT, 'B', { opts: ['emp:0'] });
    expect([20 - t.u('A').hp, t.u('B').hp]).toEqual([4, 60]);
    plain();
  });
  // R-186: only a harmful Power that chooses combatants rebounds.
  it('5411 (R-186): Target: Self does not resolve on a Rebound', () => {
    expect(mishap(6, SPARK).u('A').thp).toBe(0);
  });
  // 5516 to 5518: three instances of 1d4 + 2, and the option adds a fourth. A Rebound resolves the unempowered effect.
  it('5411, 5516: Arcane Salvo rebounds with three instances, whether it was empowered or shared out, and nobody else is hit', () => {
    const p = 'pow.arcane.arcane-salvo';
    for (const opts of [undefined, ['emp:0']]) {
      const t = put(['A..B....', '........', '...C....'], { A: mage([p]), B: foe(), C: foe() }).start('A').dice(...d(20, 1), ...d(6, 6), ...d(4, 3, 2, 1));
      cast(t, p, 'B', 'C', 'C', ...(opts ? ['B', { opts }] : []) as On[]);
      expect([opts, 20 - t.u('A').hp, t.u('B').hp, t.u('C').hp, t.left]).toEqual([opts, 12, 60, 60, 0]);
    }
  });
  it('5411: a second choice that has to be somebody else stays empty, and one that only excludes the caster does not (R-186)', () => {
    for (const [second, n] of [[{ ...ANY[0], distinct: true }, 2], [FOE[0], 7]] as const) {
      power(BOLT, { target: [ANY[0], second], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }, { op: 'damage', to: 't1', roll: '5', type: 'arcane' }] as Op[] });
      const t = put(['A..B....', '........', '...C....'], { A: mage([BOLT]), B: foe(), C: foe() }).start('A').dice(...d(20, 1), ...d(6, 6, 2));
      cast(t, BOLT, 'B', 'C');
      expect([20 - t.u('A').hp, t.u('B').hp, t.u('C').hp, t.left]).toEqual([n, 60, 60, 0]);
    }
    plain();
  });
});

describe('Divine Rebuke (5415)', () => {
  beforeAll(plain);
  const rebuke = (n: number, more: [number, number][] = [], x: Partial<Who> = {}, who: Record<string, Who> = {}, rows = ['A..B....']): Table => {
    const t = put(rows, { A: mage([SMITE, BOLT], x), B: foe(), ...who }).start('A').dice(...d(20, 1), ...d(6, n), ...more);
    return cast(t, SMITE, 'B');
  };
  it('rule.8-2.divine-rebuke (5415): a natural 1 fails and rolls 1d6, also with a Divine scroll', () => {
    const t = rebuke(3);
    expect([result(t).ok, t.u('B').hp, t.evs('backlash').length, t.left]).toEqual([false, 60, 1, 0]);
    const s = put(['A..B'], { A: mage([], { rec: { items: [{ e: SHEAL, q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 1, 1), ...d(6, 5));
    s.act('item:0');
    expect([conds(s), s.left]).toEqual([['silenced'], 0]);
  });
  it('rule.8-2.divine-rebuke.silence-of-faith (5417): no more Divine Prayers this round, other Powers yes', () => {
    const t = rebuke(1);
    expect([t.no(`power:${SMITE}`, 'B'), t.no(`power:${BOLT}`, 'B')]).toEqual(['Not again this round.', null]);
    expect(next(t).no(`power:${SMITE}`, 'B')).toBeNull();
  });
  it('5417, D-533: a ban on casting does not stop a Divine scroll', () => {
    const t = put(['A..B'], { A: mage([SMITE], { rec: { powers: [SMITE], items: [{ e: SHEAL, q: 1 }] } }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 1));
    cast(t, SMITE, 'B');
    expect(t.no('item:0', 'A')).toBeNull();
  });
  it('rule.8-2.divine-rebuke.scourging-light (5418): 1d4 HP lost, which AV and AD do not reduce', () => {
    expect(20 - rebuke(2, d(4, 3), { av: 9 }).u('A').hp).toBe(3);
  });
  it('rule.8-2.divine-rebuke.burden-of-doubt (5419): the caster becomes Weakened', () => {
    expect(conds(rebuke(3))).toEqual(['weakened']);
  });
  it('rule.8-2.divine-rebuke.spent-devotion (5420): 1 NRG beyond the cost of the Prayer', () => {
    expect(rebuke(4).u('A').nrg).toBe(9 - 2 - 1);
    expect(rebuke(4, [], { nrg: 2 }).u('A').nrg).toBe(0);
  });
  it('rule.8-2.divine-rebuke.faltering-voice (5421): the caster becomes Silenced', () => {
    const t = rebuke(5);
    expect([conds(t), t.no(`power:${SMITE}`, 'B')]).toEqual([['silenced'], 'Silenced.']);
  });
  const omen = (): Table => rebuke(6, [], {}, { C: mage([SMITE]), D: hero() }, ['....A..B', '........', '........', '....C...', '....D...']);
  it('rule.8-2.divine-rebuke.harsh-omen (5422): an ally within 3" suffers -1 on their next Check this round, once', () => {
    const t = omen();
    expect([has(t, 'C', 'Harsh Omen'), has(t, 'D', 'Harsh Omen'), has(t, 'A', 'Harsh Omen')]).toEqual([true, false, false]);
    t.end().start('C').dice(...d(20, 12));
    cast(t, SMITE, 'B');
    expect([result(t).total, result(t).ok]).toEqual([11, false]);
    t.dice(...d(20, 12), ...d(6, 2));
    cast(t, SMITE, 'B');
    expect([result(t).total, result(t).ok]).toEqual([12, true]);
  });
  it('5422: the omen is gone with the round', () => {
    const t = omen();
    t.free().end().round();
    expect(has(t, 'C', 'Harsh Omen')).toBe(false);
  });
  it('5422: with no ally within 3" there is no further effect, and with two the caster chooses', () => {
    const none = rebuke(6, [], {}, { D: hero() }, ['....A..B', '........', '........', '........', '....D...']);
    expect([has(none, 'D', 'Harsh Omen'), has(none, 'A', 'Harsh Omen'), none.left]).toEqual([false, false, 0]);
    const t = put(['..D.A..B', '........', '........', '....C...'], { A: mage([SMITE]), B: foe(), C: hero(), D: hero() }).start('A').say('D').dice(...d(20, 1), ...d(6, 6));
    cast(t, SMITE, 'B');
    expect([has(t, 'C', 'Harsh Omen'), has(t, 'D', 'Harsh Omen')]).toEqual([false, true]);
  });
});

describe('Primal Backlash (5426)', () => {
  beforeAll(plain);
  const back = (n: number, more: [number, number][] = [], p = THORN, x: Partial<Who> = {}): Table => {
    const t = duel([p], x).dice(...d(20, 1), ...d(6, n), ...more);
    return cast(t, p, ...(p === THORN || p === LASH ? ['B'] : []));
  };
  it('rule.8-2.primal-backlash (5426): a natural 1 fails a Ritual and rolls 1d6', () => {
    const t = back(2);
    expect([result(t).ok, t.u('B').hp, t.evs('backlash').length]).toEqual([false, 60, 1]);
  });
  it('rule.8-2.primal-backlash.thornlash (5428): 1d4 piercing damage', () => {
    const t = back(1, d(4, 3));
    expect([20 - t.u('A').hp, t.left]).toEqual([3, 0]);
  });
  it('rule.8-2.primal-backlash.mudbound (5429): the caster becomes Slowed', () => {
    expect(conds(back(2))).toEqual(['slowed']);
  });
  it('rule.8-2.primal-backlash.nature-rejects-the-plea (5430): the Ritual fails and its NRG is lost, with no more', () => {
    const t = back(3);
    expect([t.u('A').nrg, t.u('A').hp, t.u('B').hp, conds(t), t.left]).toEqual([7, 20, 60, [], 0]);
  });
  const cry = (at: number, m = 'mon.dire-wolf', calm = false): Table => {
    const row = `A${'.'.repeat(at - 1)}W....`;
    power(THORN, self({ op: 'thp', to: 'self', n: 1 }));
    const t = put([row], { A: mage([THORN]), W: { m, asleep: true } }).start('A');
    if (calm) t.set((s) => { s.groups[0].mild = ['all', 'all']; });
    t.dice(...d(20, 1), ...d(6, 4));
    return cast(t, THORN);
  };
  it('rule.8-2.primal-backlash.wild-cry (5431): a Resting Group with a Beast within 6" wakes, not one farther or one without a Beast', () => {
    expect(cry(6).s.groups[0].awake).toBe(true);
    expect(cry(7).s.groups[0].awake).toBe(false);
    expect(cry(3, 'mon.goblin').s.groups[0].awake).toBe(false);
    plain();
  });
  // Peace is `groups[].mild`.
  // RC532 5505: "Each Resting Monster Group that has a Beast within 6" immediately becomes Awake", and no more than that.
  it('5431: a neutral Beast that the cry wakes stays neutral', () => {
    expect(cry(3, 'mon.dire-wolf', true).s.groups[0].mild).toEqual(['all', 'all']);
  });
  it('rule.8-2.primal-backlash.sapping-chill (5432): 1 AP less at the start of the next activation only', () => {
    const t = back(5);
    expect(t.u('A').ap).toBe(7);
    next(t);
    expect(t.u('A').ap).toBe(2);
    next(t);
    expect(t.u('A').ap).toBe(3);
  });
  const spill = (p: string, spec: Printed): Table => {
    power(p, spec);
    const t = put(['.A...B..', '........'], { A: mage([p]), B: foe({ rules: [mods('fireproof', { q: 'immune', v: 'fire' })] }) }).start('A');
    t.stop = true;
    t.dice(...d(20, 1), ...d(6, 6));
    cast(t, p, 'B');
    expect(t.ask!.options.map((o) => o.id)).not.toContain(String(t.sq(4, 0)));
    t.answer(String(t.sq(2, 0)));
    t.stop = false;
    return t;
  };
  it('rule.8-2.primal-backlash.elemental-spill (5433): Dangerous Terrain round an adjacent marker, 1d4 of the Ritual\'s type, until the round ends', () => {
    const t = spill(THORN, hit('1d6', 'fire'));
    expect(t.s.zones.length).toBe(1);
    t.end().start('B').dice(...d(4, 3)).move(3, 0);
    // The hazard is fire, as the Ritual was, and B is immune to it.
    expect([t.u('B').hp, t.left]).toEqual([60, 0]);
    t.free().end().round();
    expect(t.s.zones.length).toBe(0);
    plain();
  });
  it('5433: a Ritual without a damage type leaves piercing damage', () => {
    const t = spill(LASH, { target: FOE, do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    t.end().start('B').dice(...d(4, 3)).move(3, 0);
    expect([t.u('B').hp, t.left]).toEqual([57, 0]);
    plain();
  });
  it('5433: one movement through several squares of the spill meets its hazard once (905)', () => {
    const t = spill(LASH, { target: FOE, do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    t.end().start('B').dice(...d(4, 3)).move(1, 1);
    expect([t.u('B').sq, t.u('B').hp, t.left]).toEqual([t.sq(1, 1), 57, 0]);
    plain();
  });
});

describe('Sorcerous Backlash (5437)', () => {
  beforeAll(plain);
  const surge = (n: number, more: [number, number][], p = CHAOS, x: Partial<Who> = {}, lvl = 9): Table => {
    const t = duel([p], { hp: 20, ...x }, {}, lvl).dice(...d(20, 1), ...d(6, n), ...more);
    return cast(t, p, 'B');
  };
  it('rule.8-2.sorcerous-backlash (5437): the Casting Check is the Blood Price Check: success, failure, and natural 1', () => {
    const ok = duel([CHAOS]).dice(...d(20, 12), ...d(6, 3));
    cast(ok, CHAOS, 'B');
    expect([ok.u('A').hp, ok.u('B').hp, ok.evs('backlash').length]).toEqual([20, 57, 0]);
    const bad = duel([CHAOS]).dice(...d(20, 11), ...d(6, 3));
    cast(bad, CHAOS, 'B');
    expect([bad.u('A').hp, bad.u('B').hp, bad.evs('backlash').length]).toEqual([19, 57, 0]);
    const one = surge(3, [...d(6, 2), ...d(6, 3)]);
    expect([one.u('A').hp, one.u('B').hp, one.evs('backlash').length]).toEqual([19, 57, 1]);
  });
  it('rule.8-2.sorcerous-backlash.uncontrolled-surge (5439): Weakened after the Sorcery, whose damage is whole', () => {
    const t = surge(1, d(6, 5));
    expect([conds(t), t.u('B').hp, t.left]).toEqual([['weakened'], 55, 0]);
  });
  it('rule.8-2.sorcerous-backlash.physical-toll (5440): 1d4 more for each Tier, one Blood Price, and none for Tier 0', () => {
    const one = surge(2, [...d(4, 3), ...d(6, 2)]);
    expect([20 - one.u('A').hp, one.evs('blood').map((e) => e.n)]).toEqual([4, [4]]);
    // Volatile Fireball prints Blood 2, and it is of Tier 2.
    const two = surge(2, [...d(4, 3, 4), ...d(6, 2)], VFIRE);
    expect([20 - two.u('A').hp, two.evs('blood').map((e) => e.n)]).toEqual([9, [9]]);
    const zero = surge(2, d(4, 2), EMBER);
    expect([20 - zero.u('A').hp, zero.left]).toEqual([1, 0]);
  });
  it('rule.8-2.sorcerous-backlash.energy-overload (5441): 1d6 NRG beyond the cost', () => {
    const t = surge(3, [...d(6, 4), ...d(6, 2)]);
    expect([t.u('A').nrg, t.left]).toEqual([9 - 1 - 4, 0]);
  });
  const echo = (x = 4): Table => {
    const t = put(['S...B............', '.................', '.........M......N'], { S: mage([CHAOS]), M: mage([BOLT], { plain: [0, 0, 20, 0] }), N: mage([BOLT], { plain: [0, 0, 20, 0] }), B: foe() }).start('S').dice(...d(20, 1), ...d(6, x, 2));
    cast(t, CHAOS, 'B');
    t.end();
    return t;
  };
  it('rule.8-2.sorcerous-backlash.chaotic-echo (5442): the next Power within 10" fails on a natural 2, with no Critical Failure', () => {
    const t = echo().start('M').dice(...d(20, 2));
    cast(t, BOLT, 'B');
    expect([result(t).ok, t.evs('backlash').length, t.left]).toEqual([false, 1, 0]);
    // Only the next one.
    t.dice(...d(20, 2), ...d(6, 3));
    cast(t, BOLT, 'B');
    expect(result(t).ok).toBe(true);
  });
  it('5442: a natural 1 is still a Critical Failure', () => {
    const t = echo().start('M').dice(...d(20, 1), ...d(6, 4));
    cast(t, BOLT, 'B');
    expect([conds(t, 'M'), t.evs('backlash').length]).toEqual([['stunned'], 2]);
  });
  // A bonus of 20 passes with a 2 in any other round.
  const echoing = (x: Partial<Who> = {}): Table => cast(duel([CHAOS, BOLT], { plain: [0, 0, 20, 20], ...x }, {}, 9).dice(...d(20, 1), ...d(6, 4, 2)), CHAOS, 'B');
  it('5442: the whole Check is echoed, so that a 2 rolled again with Luck fails too, and another face does not', () => {
    for (const [face, ok] of [[2, false], [3, true]] as const) {
      const t = echoing({ luck: 1 }); t.say('Spend Luck').dice(...d(20, 2, face), ...(ok ? d(6, 2) : [])); cast(t, BOLT, 'B');
      expect([face, result(t).ok, t.u('A').luck, t.left]).toEqual([face, ok, 0, 0]);
    }
  });
  it('5442: the d20 that counts decides: with Disadvantage a 2 beside a 15 fails, and with Advantage it does not', () => {
    for (const [q, ok] of [['checkDis', false], ['checkAdv', true]] as const) {
      const t = echoing(); t.set((s) => { s.units[t.id('A')].rules.push({ r: mods(`echo-${q}`, { q }), id: 970, own: t.id('A') } as never); });
      t.dice(...d(20, 2, 15), ...(ok ? d(6, 2) : [])); cast(t, BOLT, 'B');
      expect([q, result(t).ok, t.evs('check').at(-1)!.fumble, t.left]).toEqual([q, ok, false, 0]);
    }
  });
  it('5442: the forecast counts the 2 as a failure for the next Power alone', () => {
    const t = echoing(), odds = (): number => preview(t.s, t.id('A'), legal.declare(t.s, t.id('A'), `power:${BOLT}`, [{ u: [t.id('B')] }])).check!, was = odds();
    t.dice(...d(20, 9), ...d(6, 2)); cast(t, BOLT, 'B');
    expect([was, odds()]).toEqual([18 / 20, 19 / 20]);
  });
  it('5442: a Sorcery that an echo fails still resolves, for its Blood Price, and brings no second backlash', () => {
    const t = echoing(), hp = t.u('A').hp, b = t.u('B').hp; t.dice(...d(20, 2), ...d(6, 5)); cast(t, CHAOS, 'B');
    expect([result(t).checked, t.evs('backlash').length, b - t.u('B').hp, t.u('A').hp < hp, t.left]).toEqual([false, 1, 5, true, 0]);
  });
  it('5442: not beyond 10", and not in the next round', () => {
    const far = echo().start('N').dice(...d(20, 2), ...d(6, 3));
    cast(far, BOLT, 'B');
    expect(result(far).ok).toBe(true);
    const late = echo();
    late.round().start('M').dice(...d(20, 2), ...d(6, 3));
    cast(late, BOLT, 'B');
    expect(result(late).ok).toBe(true);
  });
  it('rule.8-2.sorcerous-backlash.warped-step (5443): after the Sorcery, a Slide of 1d4" in a random direction', () => {
    const t = put(['........', '..S..B..', '........'], { S: mage([CHAOS]), B: foe() }).start('S').dice(...d(20, 1), ...d(6, 5, 4), ...d(4, 2), ...d(8, 1));
    cast(t, CHAOS, 'B');
    // 1 is North (10.1): from row 1, one square is all there is to the north.
    expect([t.u('S').sq, t.u('B').hp, t.left]).toEqual([t.sq(2, 0), 56, 0]);
    const u = put(['........', '..S..B..', '........'], { S: mage([CHAOS]), B: foe() }).start('S').dice(...d(20, 1), ...d(6, 5, 4), ...d(4, 2), ...d(8, 7));
    cast(u, CHAOS, 'B');
    expect(u.u('S').sq).toBe(u.sq(0, 1));
  });
  it('rule.8-2.sorcerous-backlash.mark-of-chaos (5444): Disadvantage on the next Casting Check this round, once', () => {
    const t = surge(6, d(6, 2));
    t.dice(...d(20, 18, 3), ...d(6, 2));
    cast(t, CHAOS, 'B');
    expect(result(t).nat).toBe(3);
    t.dice(...d(20, 18), ...d(6, 2));
    cast(t, CHAOS, 'B');
    expect([result(t).nat, t.left]).toEqual([18, 0]);
    const u = next(surge(6, d(6, 2))).dice(...d(20, 18), ...d(6, 2));
    cast(u, CHAOS, 'B');
    expect([result(u).nat, u.left]).toEqual([18, 0]);
  });
});

describe('Psychic Feedback (5448)', () => {
  beforeAll(plain);
  const feed = (n: number, more: [number, number][] = [], x: Partial<Who> = {}, who: Record<string, Who> = {}, rows = ['A..B....']): Table => {
    const t = put(rows, { A: mage([SPIKE, NEEDLE], x), B: foe(), ...who }).start('A').dice(...d(20, 1), ...d(6, n), ...more);
    return cast(t, SPIKE, 'B');
  };
  it('rule.8-2.psychic-feedback (5448): a natural 1 fails and rolls 1d6', () => {
    const t = feed(3);
    expect([result(t).ok, t.u('B').hp, t.evs('backlash').length]).toEqual([false, 60, 1]);
  });
  it('5456: the example: a Wizard with INT +3 and a natural 20 deals one more die, and a natural 1 a Mishap at once', () => {
    const t = duel([BOLT], { plain: [0, 0, 3, 0] }).dice(...d(20, 20), ...d(6, 3, 4));
    cast(t, BOLT, 'B');
    expect([paidFor(t, BOLT), result(t).total, result(t).crit, 60 - t.u('B').hp]).toEqual([[2, 1], 23, true, 7]);
  });
  it('rule.8-2.psychic-feedback.migrainic-shock (5450): 1d4 psychic damage', () => {
    const t = feed(1, d(4, 3));
    expect([20 - t.u('A').hp, t.left]).toEqual([3, 0]);
  });
  it('rule.8-2.psychic-feedback.nosebleed-focus-loss (5451): 1 NRG beyond the cost', () => {
    expect(feed(2).u('A').nrg).toBe(9 - 1 - 1);
  });
  it('rule.8-2.psychic-feedback.mental-static (5452): the caster becomes Stunned', () => {
    expect(conds(feed(3))).toEqual(['stunned']);
  });
  it('rule.8-2.psychic-feedback.thought-slip (5453): the same ability not again this round, another one yes', () => {
    const t = feed(4);
    expect([t.no(`power:${SPIKE}`, 'B'), t.no(`power:${NEEDLE}`, 'B')]).toEqual(['Not again this round.', null]);
    expect(next(t).no(`power:${SPIKE}`, 'B')).toBeNull();
  });
  it('rule.8-2.psychic-feedback.backwash (5454): loses Hidden, and cannot become Hidden again this round', () => {
    const t = feed(5, [], { hidden: true });
    expect([t.u('A').cond.some((c) => c.c === 'hidden'), t.no('hide')]).toEqual([false, 'You were revealed this round.']);
    expect(next(t).no('hide')).not.toBe('You were revealed this round.');
  });
  it('5454: no rule makes them Hidden again this round either', () => {
    const veil = kit('veil', undefined, { op: 'cond', to: 'self', c: 'hidden' });
    const t = put(['A..B'], { A: mage([SPIKE], { rules: [veil] }), B: foe() }).start('A').dice(...d(20, 1), ...d(6, 5));
    cast(t, SPIKE, 'B');
    t.act(go('veil'));
    expect(conds(t)).not.toContain('hidden');
  });
  it('rule.8-2.psychic-feedback.psychic-whiplash (5455): one ally within 3" suffers 1 psychic damage, or nothing happens', () => {
    const t = feed(6, [], {}, { C: hero(), D: hero() }, ['....A..B', '........', '........', '....C...', '....D...']);
    expect([t.u('C').hp, t.u('D').hp, t.u('A').hp, t.left]).toEqual([19, 20, 20, 0]);
    const none = feed(6, [], {}, { D: hero() }, ['....A..B', '........', '........', '........', '....D...']);
    expect([none.u('D').hp, none.u('A').hp, none.left]).toEqual([20, 20, 0]);
  });
  // A Knocked Out ally is still an ally in range, and damage to them marks a Wound (1791).
  it('5455: a Knocked Out ally within 3" is the one ally in range', () => {
    const t = put(['....A..B', '....C...'], { A: mage([SPIKE]), B: foe(), C: hero() }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').dice(...d(20, 1), ...d(6, 6));
    cast(t, SPIKE, 'B');
    expect(t.u('C').wounds).toBe(1);
  });
});

/* ------------------------------------------------------------ 8.3 to 8.7 */

describe('the core rules of each tradition', () => {
  beforeAll(plain);
  it('rule.8-3 (5461): Arcane Spells follow 8.2 and may use their printed Empower options', () => {
    expect(db.powers.all.some((p) => p.trad === 'arcane' && p.empower.length > 0)).toBe(true);
    power(BOLT, { ...hit('1d6', 'arcane'), emp: [{ nrg: 1 }] });
    const t = duel([BOLT]).dice(...d(20, 11));
    cast(t, BOLT, 'B', { opts: ['emp:0'] });
    expect([result(t).ok, t.u('A').nrg]).toEqual([false, 7]);
    plain();
  });
  it('rule.8-4 (5913): Divine Prayers follow 8.2, and healing is exactly as printed', () => {
    power(SMITE, self({ op: 'heal', to: 'self', roll: '1d8' }));
    const t = duel([SMITE], { plain: [0, 0, 0, 5], hp: 5 }).dice(...d(20, 7), ...d(8, 4));
    cast(t, SMITE);
    expect([result(t).total, t.u('A').hp]).toEqual([12, 9]);
    plain();
  });
  it('rule.8-5 (6330): a Sorcery resolves on 1d20 + SPI against 12, and a failure costs its Blood in HP', () => {
    for (const [roll, hp] of [[9, 20], [8, 19]] as const) {
      const t = duel([CHAOS], { plain: [0, 0, 0, 3] }).dice(...d(20, roll), ...d(6, 3));
      cast(t, CHAOS, 'B');
      expect([t.u('A').hp, t.u('B').hp]).toEqual([hp, 57]);
    }
  });
  it('6334: Blood Price ignores AV, reductions, Resistance, Immunity, and Reactions', () => {
    const shell = mods('shell', { q: 'av', v: 9 }, { q: 'reduce', v: 9 }, { q: 'reduceLoss', v: 9 }, { q: 'resist', v: 'all' }, { q: 'immune', v: 'all' });
    const mend = rule('mend', { reacts: [{ id: 'r', name: 'Mend', on: 'loss', cost: { ap: 1 }, protects: 'choose', who: 'ally', effect: { k: 'reduce', roll: '9' } }] });
    const t = put(['CA.B'], { A: mage([CHAOS], { rules: [shell] }), C: hero({ rules: [mend] }), B: foe() }).start('A').say('Mend').dice(...d(20, 5), ...d(6, 3));
    cast(t, CHAOS, 'B');
    expect([t.u('A').hp, t.u('C').ap]).toEqual([19, 9]);
  });
  it('6334: Blood Price can reduce the caster to 0 HP with a Wound, and counts as losing HP', () => {
    const t = duel([CHAOS], { hp: 1 }).dice(...d(20, 5), ...d(20, 5), ...d(6, 3));
    cast(t, CHAOS, 'B');
    expect([t.u('A').hp, t.u('A').wounds, t.u('B').hp]).toEqual([0, 1, 57]);
    const felt = rule('felt', { on: [{ at: 'lostHp', do: [{ op: 'thp', to: 'self', n: 3 }] }] });
    const u = duel([CHAOS], { rules: [felt] }).dice(...d(20, 5), ...d(6, 3));
    cast(u, CHAOS, 'B');
    expect([u.u('A').hp, u.u('A').thp]).toEqual([19, 3]);
  });
  it('rule.8-6 (6731): Druidic Rituals follow 8.2, and their Summons attack with their own listed attacks', () => {
    power(THORN, { target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: 'mon.summon.dire-wolf', at: 't0', range: 6 }] });
    const t = put(['A......B'], { A: mage([THORN]), B: foe() }).start('A').dice(...d(20, 12));
    cast(t, THORN, [2, 0]);
    const w = t.s.units.find((u) => u.kind === 'summon')!;
    expect([w.name, w.nat]).toEqual(['Dire Wolf', ['mon.summon.dire-wolf.bite']]);
    plain();
  });
  it('6735: a Ritual that steers Monsters without a Check is not hindered by a Monster of a higher Level', () => {
    power(THORN, { target: [{ t: 'unit', who: 'monster', range: 24 }], do: [{ op: 'hostile', who: 'tgt', to: 'none' }] });
    const t = put(['A..W'], { A: mage([THORN]), W: { m: 'mon.dire-wolf' } }).start('A').dice(...d(20, 12));
    cast(t, THORN, 'W');
    expect([result(t).ok, t.left]).toEqual([true, 0]);
    plain();
  });
  it('rule.8-7 (7156): Psychic Abilities follow 8.2', () => {
    const t = duel([NEEDLE], { plain: [0, 0, 3, 0] }).dice(...d(20, 9), ...d(4, 3));
    cast(t, NEEDLE, 'B');
    expect([paidFor(t, NEEDLE), result(t).total, 60 - t.u('B').hp]).toEqual([[1, 0], 12, 3]);
  });
});
describe('Powers are not attacks (RC532 5406)', () => {
  it('rule.8-2.powers-and-attacks (5406): what helps or hinders "attacks" alone does nothing to a Power, and neither spends a use on it', () => {
    power(BOLT, hit('1d6', 'arcane'));
    C.addRule('fx.5406.edge', 'fx.5406.edge', { name: 'Edge', mods: [{ q: 'dmg', v: 5, if: 'atk.attack', once: 'round' }] });
    C.addRule('fx.5406.guard', 'fx.5406.guard', { name: 'Guard', mods: [{ q: 'reduce', v: 9, if: 'atk.attack' }] });
    const t = put(['AB'], { A: mage([BOLT], { rules: ['fx.5406.edge'] }), B: foe({ rules: ['fx.5406.guard'] }) }).start('A').dice(...d(20, 15), ...d(6, 3));
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([3, 0]);
    expect(Object.keys(t.u('A').used).filter((k) => k.includes('5406'))).toEqual([]);
    plain();
  });
});
