// Ranger and Cleric (2894 to 2966). Expected numbers were worked out from the text. A plain Hero has 20 HP.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import * as legal from '../../src/engine/legal.ts';
import { rangeOf } from '../../src/engine/attack.ts';
import { wakesBy } from '../../src/engine/move.ts';
import { hideDistance, profile, speed, addCond } from '../../src/engine/unit.ts';
import { TAG, CAUSE } from '../../src/engine/types.ts';
import { talentNo as noTalent } from '../../src/setup/create.ts';
import { sees } from '../../src/monsters/sight.ts';
import { answered, asks, choose, draft, dueRolls, finish, powerNo, roll, sheet, check, type Built, type Draft } from '../../src/setup/create.ts';
import type { Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

let db: Awaited<ReturnType<typeof ready>>;
const ID = 'fx.test-class-3.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const kit = (name: string, ...ops: Op[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] });
const handle = (name: string, ...ops: Op[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, harmful: false, interact: true, target: [{ t: 'self' }], do: ops }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const power = (id: string, spec: Omit<PowerSpec, 'id'>): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };

const BOLT = 'pow.arcane.arcane-bolt', SMITE = 'pow.divine.smite', HEAL = 'pow.divine.guiding-light', PURIFY = 'pow.divine.purify';
beforeAll(async () => {
  db = await ready('class-3');
  const foes = { t: 'unit', who: 'enemy', range: 12 } as const, any = { t: 'unit', who: 'any', range: 12 } as const;
  power(BOLT, { target: [foes], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
  power(SMITE, { target: [foes], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'holy' }] });
  power(HEAL, { target: [any], do: [{ op: 'heal', to: 'tgt', roll: '3' }] });
  power(PURIFY, { target: [any], do: [{ op: 'uncond', to: 'tgt', c: 'negative' }] });
});

type Ab = [number, number, number, number];
/** A bare Hero with these Class Talents and weapons. STR 0, DEX 2. */
const pc = (talents: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.shortbow'], ab: Ab = [0, 2, 0, 0]): Who => ({ plain: ab, ap: 9, nrg: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec }, rules: [rule('full', { mods: [{ q: 'nrgMax', v: 9 }] }), ...talents, ...(x.rules ?? [])] });
const foe = (x: Partial<Who> = {}, items: string[] = []): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
const ally = (x: Partial<Who> = {}, items: string[] = []): Who => ({ plain: [0, 0, 0, 0], hp: 20, luck: 0, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })) } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
/** The damage that one attack did to them: a die of the size given, and a spare for Disadvantage. */
const hit = (t: Table, who: string, die: number, d = 6, opts: string[] = []): number => { const was = t.u(who).hp; t.free().dice([d, die], [d, die]).act('attack:0', who, ...(opts.length ? [{ opts }] : [])); return was - t.u(who).hp; };
const cond = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const has = (t: Table, who: string, r: string): number => t.u(who).rules.filter((x) => x.r === r).length;
const advOf = (t: Table): string[] => (t.evs('check').at(-1) as unknown as { adv: string[] }).adv;

/* ------------------------------------------------------------- classes and packages */

type Picks = Record<string, string | string[]>;
function fill(d: Draft, set: Picks): Draft {
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d)) d = roll(db, d, x, () => 0);
    const q = asks(db, d).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return d;
}
const build = (cls: string, pkg: string, bg = 'bg.scout'): Built => finish(db, fill(draft('h', 'Quillon'), { anc: 'anc.human', 'anc.human.versatile': 'STR', bg, cls, pkg }));
/** Item entries with their numbers: the package, without what the Background brings. */
const gear = (b: Built, bg = 'bg.scout'): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of b.hero.items) out[i.e] = (out[i.e] ?? 0) + i.q;
  for (const i of db.backgrounds.get(bg).items ?? []) { const e = (i as { e: string }).e; if (e && out[e]) { out[e] -= (i as { q?: number }).q ?? 1; if (!out[e]) delete out[e]; } }
  return out;
};

describe('the classes and their packages', () => {
  it('cls.ranger (2894): Hybrid, DEX and SPI +1, +5 HP, +2 each Level, and SPI casts', () => {
    const k = db.classes.get('cls.ranger'), h = build('cls.ranger', 'pkg.ranger.a').hero;
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast]).toEqual(['Hybrid', [0, 1, 0, 1], 5, 2, 'SPI']);
    expect(check(db, { ...h, lvl: 2, hpMax: h.hpMax + 2 }, {}).filter((f) => f.code === 'hp')).toEqual([]);
    expect(check(db, { ...h, lvl: 2, hpMax: h.hpMax + 1 }, {}).filter((f) => f.code === 'hp')).toHaveLength(1);
    const t = table({ rows: ['A.B'], who: { A: { plain: [0, 0, 0, 0], rec: h }, B: foe() } });
    expect(t.u('A').hp).toBe(h.hpMax);
  });
  it('cls.ranger.tier-0-ranger-minor-rituals (2901): three Tier 0 Rituals, which do not count against the Druidic Rituals', () => {
    const h = build('cls.ranger', 'pkg.ranger.a').hero, tiers = h.powers.map((p) => db.powers.get(p).tier);
    expect(tiers).toEqual([0, 0, 0, 1, 1]);
    expect(h.powers.slice(0, 3).map((p) => db.powers.get(p).trad)).toEqual(['druidic', 'druidic', 'druidic']);
    // Losing one is a fault, and the two Tier 1 Rituals are all that the Level asks for.
    expect(check(db, h, {}).filter((f) => f.code.startsWith('power'))).toEqual([]);
    expect(check(db, { ...h, powers: h.powers.slice(1) }, {}).map((f) => f.code)).toContain('power.tier0');
  });
  it('cls.ranger.starting-druidic-rituals (2902): two of Tier 1, Tier 2 at Level 7, and one more at Levels 3, 5, 7, and 9', () => {
    const k = db.classes.get('cls.ranger'), h = build('cls.ranger', 'pkg.ranger.a').hero;
    expect([k.powers!.start, k.powers!.learn]).toEqual([2, [3, 5, 7, 9]]);
    expect(h.powers.slice(3).map((p) => [db.powers.get(p).tier, db.powers.get(p).trad])).toEqual([[1, 'druidic'], [1, 'druidic']]);
    const two = db.powers.all.find((p) => p.trad === 'druidic' && p.tier === 2)!.id;
    expect(powerNo(db, 'cls.ranger', 6, two, [])).toBeTruthy();
    expect(powerNo(db, 'cls.ranger', 7, two, [])).toBe(null);
    expect(check(db, { ...h, lvl: 3 }, {}).map((f) => f.code)).toContain('power.few');
  });
  it('pkg.ranger.a (2906): Shortbow, Elven Dagger, Leather Coat', () => {
    const b = build('cls.ranger', 'pkg.ranger.a');
    expect(gear(b)).toEqual({ 'wpn.shortbow': 1, 'wpn.dagger': 1, 'arm.leather-coat': 1 });
    expect(b.hero.items.find((i) => i.e === 'wpn.dagger')?.qual).toContain('qual.w.elven');
  });
  it('pkg.ranger.b (2907): Club, Leather Coat, 2 Snares, Rope, and 6c', () => {
    const b = build('cls.ranger', 'pkg.ranger.b');
    expect(gear(b)).toEqual({ 'wpn.club': 1, 'arm.leather-coat': 1, 'gear.snare': 2, 'gear.rope': 1 });
    expect(b.coins - build('cls.ranger', 'pkg.ranger.a').coins).toBe(6);
  });
  it('pkg.ranger.c (2908): Elven Spear, Hide Cuirass, 2 Snares', () => {
    const b = build('cls.ranger', 'pkg.ranger.c');
    expect(gear(b)).toEqual({ 'wpn.spear': 1, 'arm.hide-cuirass': 1, 'gear.snare': 2 });
    expect(b.hero.items.find((i) => i.e === 'wpn.spear')?.qual).toContain('qual.w.elven');
  });
  it('cls.cleric (2932): Caster, DEX and INT -1, SPI +3, +3 HP, +2 each Level, and SPI casts', () => {
    const k = db.classes.get('cls.cleric'), h = build('cls.cleric', 'pkg.cleric.a').hero;
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast]).toEqual(['Caster', [0, -1, -1, 3], 3, 2, 'SPI']);
    expect(check(db, { ...h, lvl: 2, hpMax: h.hpMax + 2 }, {}).filter((f) => f.code === 'hp')).toEqual([]);
    expect(check(db, { ...h, lvl: 2, hpMax: h.hpMax + 3 }, {}).filter((f) => f.code === 'hp')).toHaveLength(1);
    expect(sheet(db, h).nrg).toBeGreaterThan(0);
  });
  it('cls.cleric.tier-0-orisons (2939): three Tier 0 Orisons, which do not count against the Divine Prayers', () => {
    const h = build('cls.cleric', 'pkg.cleric.a').hero;
    expect(h.powers.map((p) => db.powers.get(p).tier)).toEqual([0, 0, 0, 1, 1, 1]);
    expect(h.powers.every((p) => db.powers.get(p).trad === 'divine')).toBe(true);
    expect(check(db, h, {}).filter((f) => f.code.startsWith('power'))).toEqual([]);
    expect(check(db, { ...h, powers: h.powers.slice(1) }, {}).map((f) => f.code)).toContain('power.tier0');
  });
  it('cls.cleric.starting-divine-prayers (2940): three of Tier 1, Tier 2 at Level 5, Tier 3 at Level 9, and one more at Levels 3, 5, 7, and 9', () => {
    const k = db.classes.get('cls.cleric');
    expect([k.powers!.start, k.powers!.learn]).toEqual([3, [3, 5, 7, 9]]);
    for (const [tier, lvl] of [[2, 5], [3, 9]]) {
      const id = db.powers.all.find((p) => p.trad === 'divine' && p.tier === tier)!.id;
      expect([powerNo(db, 'cls.cleric', lvl - 1, id, []) !== null, powerNo(db, 'cls.cleric', lvl, id, [])]).toEqual([true, null]);
    }
  });
  it('pkg.cleric.a (2944): Mace, Targe, Hide Cuirass, 2 Bandages', () => {
    expect(gear(build('cls.cleric', 'pkg.cleric.a'))).toEqual({ 'wpn.mace': 1, 'shd.targe': 1, 'arm.hide-cuirass': 1, 'gear.bandages': 2 });
  });
  it('pkg.cleric.b (2945): Morningstar, Mail Shirt, Holy Water', () => {
    expect(gear(build('cls.cleric', 'pkg.cleric.b', 'bg.soldier'), 'bg.soldier')).toEqual({ 'wpn.morningstar': 1, 'arm.mail-shirt': 1, 'gear.holy-water': 1 });
  });
  it('pkg.cleric.c (2946): Quarterstaff, Targe, Gambeson, Holy Water, and 2c', () => {
    const c = build('cls.cleric', 'pkg.cleric.c');
    expect(gear(c)).toEqual({ 'wpn.quarterstaff': 1, 'shd.targe': 1, 'arm.gambeson': 1, 'gear.holy-water': 1 });
    expect(c.coins - build('cls.cleric', 'pkg.cleric.a').coins).toBe(2);
  });
});

/* ------------------------------------------------------------------- Ranger */

describe("Hunter's Mark", () => {
  const T = 'tal.ranger.hunters-mark', MARK = `ability:${T}#act.mark`, M = 'fx.class-3.hunters-mark';
  const three = (): Table => put(['A...B', '....C'], { A: pc([T]), B: foe(), C: foe() }).start('A');
  it("tal.ranger.hunters-mark (2912): 0 AP and 1 NRG, and 2 more on the first attack against the mark in each activation (R-68)", () => {
    const t = three().act(MARK, 'B');
    expect([t.u('A').ap, t.u('A').nrg, has(t, 'B', M)]).toEqual([9, 8, 1]);
    // Another target first does not use it: 4 + 2, then 4 + 2 + 2, then 4 + 2.
    expect([hit(t, 'C', 4), hit(t, 'B', 4), hit(t, 'B', 4)]).toEqual([6, 8, 6]);
    t.end().round().start('A');
    expect(hit(t, 'B', 4)).toBe(8);
  });
  it('tal.ranger.hunters-mark (2912): an attack that misses has used it', () => {
    const t = three().act(MARK, 'B');
    expect([hit(t, 'B', 1), hit(t, 'B', 4)]).toEqual([0, 6]);
  });
  it('tal.ranger.hunters-mark (2912): the first damaging Power against the mark, once its casting succeeds', () => {
    const t = put(['A...B'], { A: pc([T], { rec: { powers: [BOLT] } }), B: foe() }).start('A').act(MARK, 'B');
    t.dice([20, 2]).act(`power:${BOLT}`, 'B');
    expect(lost(t, 'B')).toBe(0);
    t.free().dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'B');
    expect(lost(t, 'B')).toBe(5);
    t.free().dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'B');
    expect(lost(t, 'B')).toBe(8);
  });
  it('tal.ranger.hunters-mark (2912): a visible enemy within 12", and the mark lasts until another is chosen or the target leaves play', () => {
    const t = put(['A...B........C', '....D'], { A: pc([T]), B: foe(), C: foe(), D: foe({ hidden: true }) }).start('A');
    expect([t.no(MARK, 'C'), t.no(MARK, 'D')].every((x) => !!x)).toBe(true);
    t.act(MARK, 'B');
    t.end().round().start('A');
    expect(has(t, 'B', M)).toBe(1);
    const u = three().act(MARK, 'B').end().round().start('A').act(MARK, 'C');
    expect([has(u, 'B', M), has(u, 'C', M)]).toEqual([0, 1]);
    const dead = put(['A...B'], { A: pc([T]), B: { m: 'mon.basic.goblin', hp: 4 } }).start('A').act(MARK, 'B');
    hit(dead, 'B', 4);
    expect(has(dead, 'B', M)).toBe(0);
  });
});

describe('Fieldcraft', () => {
  const T = 'tal.ranger.fieldcraft';
  const dex = (): string => handle('dex', { op: 'check', who: 'self', ab: 'DEX' });
  const climb = (): string => kit('climbing', { op: 'check', who: 'self', ab: 'DEX', terrain: true });
  const str = (): string => kit('strength', { op: 'check', who: 'self', ab: 'STR', terrain: true });
  /** A walks one square east, onto the second letter of the row. */
  const wit = (): string => kit('wits', { op: 'check', who: 'self', ab: 'INT', terrain: true });
  const lift = (): string => handle('lift', { op: 'check', who: 'self', ab: 'STR' });
  const at = (row: string): Table => put([row], { A: pc([T, dex(), climb(), str(), wit(), lift()]), B: foe() }).start('A').act('move', [1, 0]);
  it('tal.ranger.fieldcraft (2913): in Natural terrain, Interact Checks and terrain-related DEX Checks have Advantage', () => {
    const t = at('An.......B');
    t.act(go('dex'));
    expect(advOf(t).length).toBe(1);
    t.act(go('climbing'), 'A');
    expect(advOf(t).length).toBe(1);
    t.act(go('wits'), 'A');
    expect(advOf(t).length).toBe(1);
    // Any Interact Check, whatever the score.
    t.act(go('lift'));
    expect(advOf(t).length).toBe(1);
    // A STR Check that is no Interact is not named.
    t.act(go('strength'), 'A');
    expect(advOf(t).length).toBe(0);
    const bare = at('A........B');
    bare.act(go('dex'));
    expect(advOf(bare).length).toBe(0);
  });
  it('tal.ranger.fieldcraft (2913): the Hide distance is 0" there', () => {
    const t = at('An.......B'), bare = at('A........B');
    expect(hideDistance(t.s, t.u('A'), t.u('B'))).toBe(0);
    expect(hideDistance(bare.s, bare.u('A'), bare.u('B'))).toBeGreaterThan(0);
  });
});

describe('Ambush Archer', () => {
  const T = 'tal.ranger.ambush-archer';
  it('tal.ranger.ambush-archer (2914): +2 on ranged weapon attacks against enemies that have not yet activated this round', () => {
    const t = put(['A...B'], { A: pc([T]), B: foe() }).start('A');
    expect([hit(t, 'B', 4), hit(t, 'B', 4)]).toEqual([8, 8]);
    t.end().start('B').end().start('A');
    expect(hit(t, 'B', 4)).toBe(6);
  });
  it('tal.ranger.ambush-archer (2914): not on a melee attack', () => {
    const t = put(['AB'], { A: pc([T], {}, ['wpn.dagger']), B: foe() }).start('A');
    expect(hit(t, 'B', 3, 4)).toBe(5);
  });
});

describe('Monster Hunter', () => {
  const T = 'tal.ranger.monster-hunter';
  const track = (): string => handle('track', { op: 'check', who: 'self', ab: 'INT', about: 'beast track' });
  const lock = (): string => handle('lock', { op: 'check', who: 'self', ab: 'INT', about: 'lock' });
  const wild = (x: Partial<Who> = {}, talents: string[] = [T]): Table => put(['A...W', '....V'], { A: pc(talents), W: { m: 'mon.dire-wolf', ...x }, V: { m: 'mon.dire-wolf', ...x } });
  it('tal.ranger.monster-hunter (2915): neutral Beasts ignore you, but not other Heroes', () => {
    const t = wild();
    expect(sees(t.s, t.u('W'), t.u('A'))).toBe(false);
    const other = wild({}, []);
    expect(sees(other.s, other.u('W'), other.u('A'))).toBe(true);
    // A Group that is hostile to all is not neutral.
    const mad = wild().set((s) => { s.groups[0].hostileToAll = true; });
    expect(sees(mad.s, mad.u('W'), mad.u('A'))).toBe(true);
  });
  it('tal.ranger.monster-hunter (2915): a sleeping Group of Beasts does not wake because of you', () => {
    const t = wild({ asleep: true });
    expect(wakesBy(t.s, t.u('A'), 1)).toBe(null);
    const other = wild({ asleep: true }, []);
    expect(wakesBy(other.s, other.u('A'), 1)).toBeTruthy();
  });
  it('tal.ranger.monster-hunter (2915): until you target or damage them, and then the whole Group', () => {
    const t = wild().start('A');
    hit(t, 'W', 1);
    expect([sees(t.s, t.u('W'), t.u('A')), sees(t.s, t.u('V'), t.u('A'))]).toEqual([true, true]);
  });
  it('tal.ranger.monster-hunter (2915): only Beasts', () => {
    const t = put(['A...W'], { A: pc([T]), W: { m: 'mon.basic.goblin' } });
    expect(sees(t.s, t.u('W'), t.u('A'))).toBe(true);
  });
  it('tal.ranger.monster-hunter (2915): Interact Checks about Beast or Monster tracks, lairs, or signs have Advantage', () => {
    const t = put(['A...B'], { A: pc([T, track(), lock()]), B: foe() }).free().start('A');
    t.act(go('track'));
    expect(advOf(t).length).toBe(1);
    t.act(go('lock'));
    expect(advOf(t).length).toBe(0);
  });
  it('tal.ranger.monster-hunter (2915): 2 more on the first attack against a Beast or Monster in each activation', () => {
    const t = put(['A...W', '....B'], { A: pc([T]), W: { m: 'mon.dire-wolf', hp: 60 }, B: foe() }).start('A');
    // The wolf has AV 1. A Hero is no Monster, and does not use it: 4 + 2, then 4 + 2 + 2 - 1, then 4 + 2 - 1.
    expect([hit(t, 'B', 4), hit(t, 'W', 4), hit(t, 'W', 4)]).toEqual([6, 7, 5]);
    t.end().round().start('A');
    expect(hit(t, 'W', 4)).toBe(7);
  });
  it('tal.ranger.monster-hunter (2915): a damaging Power counts too, and only the Monsters that it affects get the 2', () => {
    const blast = power('pow.arcane.arcane-salvo', { target: [{ t: 'area', shape: { burst: 2 }, range: 12 }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] });
    const t = put(['A...GB'], { A: pc([T], { rec: { powers: [blast] } }), G: { m: 'mon.basic.goblin', hp: 60 }, B: foe() }).start('A');
    t.dice([20, 15], [6, 3]).act(`power:${blast}`, { at: [4, 0] } as never);
    expect([lost(t, 'G'), lost(t, 'B')]).toEqual([5, 3]);
    const lair = handle('lair', { op: 'check', who: 'self', ab: 'INT', about: 'monster sight' });
    const u = put(['A...B'], { A: pc([T, lair]), B: foe() }).start('A');
    u.act(go('lair'));
    expect(advOf(u).length).toBe(1);
  });
});

describe('Skirmish Shot', () => {
  const T = 'tal.ranger.skirmish-shot';
  it('tal.ranger.skirmish-shot (2919): after damage with a ranged weapon attack, you may Shift 2"', () => {
    const t = put(['A...B'], { A: pc([T]), B: foe() }).start('A');
    t.stop = true;
    t.dice([6, 4]).act('attack:0', 'B').answer('no');
    expect(t.ask?.domain).toBe('path');
    expect((t.ask!.ctx as { max: number }).max).toBe(4);
  });
  it('tal.ranger.skirmish-shot (2919): not for a miss, and not for a melee attack', () => {
    const t = put(['A...B'], { A: pc([T]), B: foe() }).start('A');
    t.stop = true;
    t.dice([6, 1]).act('attack:0', 'B').answer('no');
    expect(t.ask?.domain).not.toBe('path');
    const m = put(['AB'], { A: pc([T], {}, ['wpn.dagger']), B: foe() }).start('A');
    m.stop = true;
    m.dice([4, 3]).act('attack:0', 'B').answer('no');
    expect(m.ask?.domain).not.toBe('path');
  });
});

describe('Trailblazer', () => {
  const T = 'tal.ranger.trailblazer';
  const cost = (t: Table, who: string, x: number): number => legal.reachFor(t.s, t.u(who), 'walk').cost[x] / 2;
  it('tal.ranger.trailblazer (2920): natural and weather-made Difficult Terrain cost nothing more, made ground does', () => {
    const rough = (talents: string[], row: string): Table => put([row], { A: pc(talents), B: foe() }).start('A');
    expect(cost(rough([T], 'Ann...B'), 'A', 2)).toBe(2);
    expect(cost(rough([], 'Ann...B'), 'A', 2)).toBe(4);
    expect(cost(rough([T], 'Add...B'), 'A', 2)).toBe(4);
    // Shallow water and weather\'s own are of the same kind; so is the Check for ice (R-74).
    expect(cost(rough([T], 'A~~...B'), 'A', 2)).toBe(2);
  });
  it('tal.ranger.trailblazer (2920): weather-made Difficult Terrain too, and no other made ground', () => {
    const made = (cause: number, talents: string[]): number => {
      const t = put(['A.....B'], { A: pc(talents), B: foe() });
      t.set((s) => { s.patches.push({ id: 900, cells: [t.sq(1, 0), t.sq(2, 0)], addTags: TAG.difficult, ...(cause ? { cause } : {}) }); s.terrKey += `patch${cause}${talents.length}`; }).start('A');
      return cost(t, 'A', 2);
    };
    expect([made(CAUSE.weather, [T]), made(CAUSE.weather, []), made(0, [T]), made(CAUSE.ice, [T])]).toEqual([2, 4, 4, 4]);
  });
  it('tal.ranger.trailblazer (2920): Slippery Terrain of the ground asks for no DEX Check, and that of a Power does (R-74)', () => {
    const t = put(['Asss..B'], { A: pc([T]), B: foe() }).start('A');
    t.dice().act('move', [3, 0]);
    expect(t.evs('check').length).toBe(0);
    const made = put(['A.....B'], { A: pc([T]), B: foe() }).set((s) => { s.patches.push({ id: 900, cells: [1, 2], addTags: TAG.slippery }); s.terrKey += 'slick'; }).start('A');
    made.dice([20, 19], [20, 19], [20, 19]).act('move', [3, 0]);
    expect(made.evs('check').length).toBeGreaterThan(0);
  });
  it('tal.ranger.trailblazer (2920): an adjacent ally ignores the first 1" of it, in each activation', () => {
    const t = put(['Annnn...B', 'C'], { A: pc([T]), C: ally(), B: foe() }).start('C');
    t.set((s) => { s.units[t.id('C')].sq = s.units[t.id('A')].sq + 1; });
    const w = t.s.map.w, c = t.u('C').sq % w, one = legal.reachFor(t.s, t.u('C'), 'walk').cost[c + 1] / 2;
    expect(one).toBe(1);
    expect(legal.reachFor(t.s, t.u('C'), 'walk').cost[c + 2] / 2).toBe(3);
  });
});

describe('Ambusher', () => {
  const T = 'tal.ranger.ambusher';
  it('tal.ranger.ambusher (2921): in the first round, 2" more SPD and 6" more range for ranged weapon attacks', () => {
    const t = put(['A.....B'], { A: pc([T]), B: foe() }).start('A'), bow = () => rangeOf(t.s, t.u('A'), profile(t.s, t.u('A'), 0, undefined, 'ranged')) / 2;
    const slow = put(['A.....B'], { A: pc(), B: foe() }).start('A');
    expect([speed(t.s, t.u('A')), bow()]).toEqual([speed(slow.s, slow.u('A')) + 4, 18]);
    t.round();
    expect([speed(t.s, t.u('A')), bow()]).toEqual([speed(slow.s, slow.u('A')), 12]);
  });
});

describe('Hazard Setter', () => {
  const T = 'tal.ranger.hazard-setter', SET = `ability:${T}#act.snare`;
  it('tal.ranger.hazard-setter (2922): the first enemy within 1" of the marker takes 1d10 + SPI piercing damage and is Immobilized, and the marker goes', () => {
    const t = put(['A.....B'], { A: pc([T], {}, ['wpn.shortbow'], [0, 2, 0, 3]), B: foe() }).start('A').act(SET, { sq: [t0(1)] } as never);
    expect([t.u('A').ap, t.s.zones.length]).toEqual([8, 1]);
    t.end().start('B').dice([10, 4]).act('move', [2, 0]);
    expect([lost(t, 'B'), cond(t, 'B', 'immobilized'), t.s.zones.length]).toEqual([7, true, 0]);
  });
  it('tal.ranger.hazard-setter (2922): an ally walks past it, and only one marker at a time', () => {
    const t = put(['A.....B', 'C'], { A: pc([T]), C: ally(), B: foe() }).start('A').act(SET, { sq: [t0(1)] } as never).act(SET, { sq: [t0(24 + 1)] } as never);
    expect(t.s.zones.length).toBe(1);
    t.end().start('C').act('move', [2, 0]);
    expect([cond(t, 'C', 'immobilized'), t.s.zones.length]).toEqual([false, 1]);
  });
  it('tal.ranger.hazard-setter (2922): an enemy who already stands beside the marker springs it with a step to another space within 1"', () => {
    const t = put(['.A.B..', '......'], { A: pc([T], {}, ['wpn.shortbow'], [0, 2, 0, 3]), B: foe() }).start('A').act(SET, { sq: [t0(2)] } as never);
    expect([lost(t, 'B'), t.s.zones.length]).toEqual([0, 1]);
    t.end().start('B').dice([10, 4]).move(2, 1);
    expect([lost(t, 'B'), cond(t, 'B', 'immobilized'), t.s.zones.length]).toEqual([7, true, 0]);
  });
  it('tal.ranger.hazard-setter (2922): an enemy moved within 1" of the marker springs it too', () => {
    const shove = kit('shove', { op: 'push', to: 't0', d: 2 });
    const t = put(['CB...A'], { A: pc([T], {}, ['wpn.shortbow'], [0, 2, 0, 3]), C: ally({ rules: [shove] }), B: foe() }).start('A').act(SET, { sq: [t0(4)] } as never);
    t.end().start('C').dice([10, 4]).act(go('shove'), 'B');
    // Which way: straight east, to 1" from the marker.
    for (let i = 0; i < 2 && t.ask && t.ask.point !== 'act'; i++) t.answer('0');
    expect([xy(t, 'B'), lost(t, 'B'), cond(t, 'B', 'immobilized'), t.s.zones.length]).toEqual([[3, 0], 7, true, 0]);
  });
  function t0(sq: number): number { return sq; }
});

describe('Twin Hunt', () => {
  const T = 'tal.ranger.twin-hunt', H = 'tal.ranger.hunters-mark', MARK = `ability:${H}#act.mark`;
  const two = (): Table => put(['A...B', '....C'], { A: pc([H, T]), B: foe(), C: foe() }).start('A');
  it("tal.ranger.twin-hunt (2926): 1 AP for one more ranged attack on the mark, with no multiple-attack Disadvantage and none counted", () => {
    const t = two().act(MARK, 'B').say('Twin Hunt');
    t.dice([6, 4], [6, 5]).act('attack:0', 'B');
    // 4 + 2 + 2, then 5 + 2.
    expect([lost(t, 'B'), t.u('A').ap]).toEqual([15, 7]);
    expect(t.u('A').chain).toBe(1);
    // Once each round.
    expect(hit(t, 'B', 4)).toBe(6);
    expect(t.u('A').ap).toBeLessThan(7);
  });
  it('tal.ranger.twin-hunt (2926): only the mark, and only damage', () => {
    const t = two().act(MARK, 'B').say('Twin Hunt');
    expect(hit(t, 'C', 4)).toBe(6);
    expect(t.u('A').ap).toBe(8);
    const miss = two().act(MARK, 'B').say('Twin Hunt');
    expect(hit(miss, 'B', 1)).toBe(0);
    expect(miss.u('A').ap).toBe(8);
  });
  it('tal.ranger.twin-hunt (2926): not after a melee attack', () => {
    const t = put(['AB'], { A: pc([H, T], {}, ['wpn.dagger']), B: foe() }).start('A').act(MARK, 'B').say('Twin Hunt');
    expect(hit(t, 'B', 3, 4)).toBe(3 + 2 + 2);
    expect(t.u('A').ap).toBe(8);
  });
  it("tal.ranger.twin-hunt (2926): requires Hunter's Mark", () => {
    expect(noTalent(db, 'cls.ranger', T, 'master', [])).toContain("Hunter's Mark");
    expect(noTalent(db, 'cls.ranger', T, 'master', [H])).toBe(null);
  });
  it('tal.ranger.twin-hunt (2926): only during your own activation', () => {
    const t = put(['A...B'], { A: pc([H, T]), B: foe() }).start('A').act(MARK, 'B').end().start('B');
    t.say('Twin Hunt').run((g) => { g.push('attack', { u: t.id('A'), w: 0, how: 'ranged', t: [t.id('B')], granted: 1 }); });
    expect(t.asked.some((q) => q.title.includes('Twin Hunt'))).toBe(false);
  });
});

describe('Stalker', () => {
  const T = 'tal.ranger.stalker';
  it('tal.ranger.stalker (2927): the first weapon attack of the activation from Hidden deals 1d8 more of its own type', () => {
    const t = put(['A...B'], { A: pc([T], { hidden: true }), B: foe() }).start('A');
    // Hidden gives the attack Advantage: two base dice.
    t.dice([6, 4], [6, 2], [8, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(4 + 2 + 5);
    expect(hit(t, 'B', 4)).toBe(6);
  });
  it('tal.ranger.stalker (2927): not Hidden for the first attack, so the bonus is lost for that activation (R-68)', () => {
    const t = put(['A...B'], { A: pc([T]), B: foe() }).start('A');
    expect(hit(t, 'B', 4)).toBe(6);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden'); });
    expect(hit(t, 'B', 4)).toBe(6);
  });
});

describe("Predator's Patience", () => {
  const T = 'tal.ranger.predators-patience';
  const shot = (t: Table): number => { const was = t.u('B').hp; t.free().dice([6, 4], [8, 5], [6, 4]).act('attack:0', 'B'); return was - t.u('B').hp; };
  it("tal.ranger.predators-patience (2928): standing still, the first ranged attack of each activation deals 1d8 more", () => {
    const t = put(['A...B'], { A: pc([T]), B: foe() }).start('A');
    expect(shot(t)).toBe(11);
    expect(hit(t, 'B', 4)).toBe(6);
    t.end().round().start('A');
    expect(shot(t)).toBe(11);
  });
  it("tal.ranger.predators-patience (2928): not after a Move or a Shift", () => {
    const moved = put(['A....B'], { A: pc([T]), B: foe() }).start('A').act('move', [1, 0]);
    expect(hit(moved, 'B', 4)).toBe(6);
    const shifted = put(['A....B'], { A: pc([T]), B: foe() }).start('A').act('shift', [1, 0]);
    expect(hit(shifted, 'B', 4)).toBe(6);
  });
  it("tal.ranger.predators-patience (2928): nor after teleporting", () => {
    const jump = rule('jump', { acts: [{ id: 'go', name: 'Jump', cost: {}, harmful: false, target: [{ t: 'square', range: 6 }], do: [{ op: 'teleport', who: 'self', d: 6, to: 't0' }] }] });
    const t = put(['A....B'], { A: pc([T, jump]), B: foe() }).start('A');
    t.act(go('jump'), [1, 0]);
    expect(hit(t, 'B', 4)).toBe(6);
  });
});

/* ------------------------------------------------------------------- Cleric */

/** The damage types of the last damage that was done. */
const typesOfLast = (t: Table): string[] => [...new Set((t.evs('damage').at(-1) as unknown as { parts: { type: string }[] }).parts.map((p) => p.type))];

/** A bare Cleric with a Mace, STR 1 and SPI 3. */
const priest = (talents: string[], x: Partial<Who> = {}, items: string[] = ['wpn.mace'], ab: Ab = [1, 0, 0, 3]): Who => pc(talents, x, items, ab);

describe('Healing Hands', () => {
  const T = 'tal.cleric.healing-hands';
  it('tal.cleric.healing-hands (2950): a Power that restores HP to an ally restores 2 more, and none more to yourself (R-75)', () => {
    const t = put(['AC', '....B'], { A: priest([T], { rec: { powers: [HEAL] }, hp: 5 }, []), C: ally({ hp: 5 }), B: foe() }).free().start('A');
    t.dice([20, 15]).act(`power:${HEAL}`, 'C');
    t.dice([20, 15]).act(`power:${HEAL}`, 'A');
    expect([t.u('C').hp, t.u('A').hp]).toEqual([10, 8]);
  });
  it('tal.cleric.healing-hands (2950): an item does too, and a rule that is neither does not', () => {
    const salve = rule('salve', { acts: [{ id: 'go', name: 'Salve', cost: {}, harmful: false, target: [{ t: 'unit', who: 'ally', range: 6 }], do: [{ op: 'heal', to: 't0', roll: '3' }] }] });
    const t = put(['AC..B'], { A: priest([T, salve]), C: ally({ hp: 5 }), B: foe() }).free().start('A');
    t.act(go('salve'), 'C');
    expect(t.u('C').hp).toBe(8);
    C.rules.has('gear.test-salve') || C.addRule('gear.test-salve', 'gear.test-salve', { name: 'Test salve', acts: [{ id: 'go', name: 'Salve', cost: {}, harmful: false, target: [{ t: 'unit', who: 'ally', range: 6 }], do: [{ op: 'heal', to: 't0', roll: '3' }] }] });
    const p = put(['AC..B'], { A: priest([T], { rules: ['gear.test-salve'] }), C: ally({ hp: 5 }), B: foe() }).free().start('A');
    p.act('ability:gear.test-salve#act.go', 'C');
    expect(p.u('C').hp).toBe(10);
  });
});

describe('Wrath of Faith', () => {
  const T = 'tal.cleric.wrath-of-faith';
  it('tal.cleric.wrath-of-faith (2951): holy damage of a Power deals 2 more, and other damage does not', () => {
    const t = put(['A..B'], { A: priest([T], { rec: { powers: [SMITE, BOLT] } }, []), B: foe() }).free().start('A');
    t.dice([20, 15], [6, 3]).act(`power:${SMITE}`, 'B');
    expect(lost(t, 'B')).toBe(5);
    t.dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'B');
    expect(lost(t, 'B')).toBe(8);
  });
  it('tal.cleric.wrath-of-faith (2951): holy damage that an area of your Power deals later brings it too', () => {
    const ground = power('pow.divine.consecrated-ground', { target: [{ t: 'area', shape: { burst: 2 }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'roundEnd', name: 'Ground', rule: { name: 'Ground', on: [{ at: 'enters', who: 'enemy', do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'holy' }] }] } }] });
    const t = put(['A......B'], { A: priest(['tal.cleric.wrath-of-faith'], { rec: { powers: [ground] } }, []), B: foe() }).start('A');
    t.dice([20, 15]).act(`power:${ground}`, { at: [4, 0] } as never);
    t.end().start('B').dice([6, 3]).act('move', [5, 0]);
    expect(lost(t, 'B')).toBe(5);
  });
  it('tal.cleric.wrath-of-faith (2951): a weapon attack that deals holy damage, once for each target (R-77)', () => {
    // A rider of holy damage, as a Divine Prayer leaves one.
    const extra = rule('holyrider', { mods: [{ q: 'bonusDice', v: '1d4', type: 'holy' }] });
    const t = put(['AB'], { A: priest([T, extra]), B: foe() }).start('A');
    // 3 + STR 1, the holy die of 2, and 2 once.
    t.dice([6, 3], [4, 2]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
    const plain = put(['AB'], { A: priest([T]), B: foe() }).start('A');
    expect(hit(plain, 'B', 3)).toBe(4);
  });
});

describe('Wrath of Faith with Sacred Champion', () => {
  it('tal.cleric.wrath-of-faith (2951): holy damage that Sacred Champion adds after the roll brings the 2, once', () => {
    const t = put(['AB'], { A: priest(['tal.cleric.wrath-of-faith', 'tal.cleric.sacred-champion']), B: foe() }).start('A').say('Sacred Champion');
    t.dice([6, 3], [6, 5]).act('attack:0', 'B');
    // 3 + STR 1 + 5 holy + 2.
    expect(lost(t, 'B')).toBe(11);
    const b = put(['AB'], { A: priest(['tal.cleric.wrath-of-faith', 'tal.cleric.sacred-champion', 'tal.cleric.blessed-weapon']), B: foe() }).start('A').say('Sacred Champion');
    b.dice([6, 3], [6, 5]).act('attack:0', 'B', { opts: ['blessed'] });
    expect(lost(b, 'B')).toBe(11);
  });
});

describe('Protective Prayer', () => {
  const T = 'tal.cleric.protective-prayer';
  it('tal.cleric.protective-prayer (2952): allies within 6" have 1 more AV, and you do not (R-75)', () => {
    const jab = rule('jab', { acts: [{ id: 'go', name: 'Jab', cost: {}, harmful: true, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '5', type: 'slashing' }] }] });
    const t = put(['AC...........D.B'], { A: priest([T]), C: ally(), D: ally(), B: foe({ rules: [jab] }) }).free().start('B');
    for (const who of ['A', 'C', 'D']) t.act(go('jab'), who);
    expect([20 - t.u('A').hp, 20 - t.u('C').hp, 20 - t.u('D').hp]).toEqual([5, 4, 5]);
  });
  it('tal.cleric.protective-prayer (2952): 1 more on Checks made to resist Powers, and not on other Checks', () => {
    const resist = rule('gust', { acts: [{ id: 'go', name: 'Gust', cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'check', who: 't0', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 't0', c: 'prone' }] }] }] });
    const mod = (name: string): number => (put(['AC....B'], { A: priest([T]), C: ally(), B: foe({ rules: [resist] }) }).free().start('B').dice([20, 8]).act(go(name), 'C').evs('check').at(-1) as unknown as { mod: number }).mod;
    expect(mod('gust')).toBe(0);
    power('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 't0', c: 'prone' }] }] });
    const t = put(['AC....B'], { A: priest([T]), C: ally(), B: foe({ rec: { powers: ['pow.arcane.arcane-dart'] }, ap: 9, nrg: 9 }) }).start('B');
    t.dice([20, 15], [20, 8]).act('power:pow.arcane.arcane-dart', 'C');
    expect((t.evs('check').at(-1) as unknown as { mod: number }).mod).toBe(1);
  });
});

describe('Turn Undead', () => {
  const T = 'tal.cleric.turn-undead', TURN = `ability:${T}#act.turn`;
  const night = (): Table => put(['.....A.S.......', '.....G'], { A: priest([T]), S: { m: 'mon.basic.skeleton-warrior' }, G: foe() }).free().start('A');
  it('tal.cleric.turn-undead (2953): 1 AP and 1 NRG, once a round: an Undead that fails is moved directly away and Stunned', () => {
    const t = night();
    t.stop = true;
    t.act(TURN, 'S');
    // Which way, and how far: the first is 5" straight away.
    t.answer('0');
    expect(cond(t, 'S', 'stunned')).toBe(true);
    expect(xy(t, 'S')).toEqual([12, 0]);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([8, 8]);
    expect(t.no(TURN, 'S')).toBeTruthy();
  });
  it('tal.cleric.turn-undead (2953): only one in your LOS', () => {
    const t = put(['A.#.S'], { A: priest([T]), S: { m: 'mon.basic.skeleton-warrior' } }).start('A');
    expect(t.no(TURN, 'S')).toBeTruthy();
  });
  it('tal.cleric.turn-undead (2953): only an Undead or a Fiend, within 8"', () => {
    const t = put(['A.G......S'], { A: priest([T]), G: foe(), S: { m: 'mon.basic.skeleton-warrior' } }).start('A');
    expect([t.no(TURN, 'G'), t.no(TURN, 'S')].every((x) => !!x)).toBe(true);
  });
});

describe('Battle Theurge', () => {
  const T = 'tal.cleric.battle-theurge';
  it('tal.cleric.battle-theurge (2957): SPI in place of STR for the damage of a blunt melee weapon', () => {
    const t = put(['AB'], { A: priest([T], {}, ['wpn.mace'], [1, 0, 0, 3]), B: foe() }).start('A');
    expect(hit(t, 'B', 4)).toBe(7);
    // A Dagger is no blunt weapon, and as a Finesse weapon adds DEX.
    const s = put(['AB'], { A: priest([T], {}, ['wpn.dagger'], [1, 0, 0, 3]), B: foe() }).start('A');
    expect(hit(s, 'B', 3, 4)).toBe(3);
    // "May": a higher STR stays.
    const strong = put(['AB'], { A: priest([T], {}, ['wpn.mace'], [3, 0, 0, 1]), B: foe() }).start('A');
    expect(hit(strong, 'B', 4)).toBe(7);
  });
  it('tal.cleric.battle-theurge (2957): once a round, one of those attacks may deal holy damage', () => {
    const t = put(['AB'], { A: priest([T]), B: foe() }).start('A');
    expect(hit(t, 'B', 4, 6, ['theurge'])).toBe(7);
    expect(typesOfLast(t)).toEqual(['holy']);
    expect(t.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
    const cut = put(['AB'], { A: priest([T], {}, ['wpn.dagger']), B: foe() }).start('A');
    expect(cut.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
  });
});

describe('Cleansing Light', () => {
  const T = 'tal.cleric.cleansing-light', USE = `ability:${T}#act.cleanse`;
  it('tal.cleric.cleansing-light (2958): 1 AP and 1 NRG remove one negative condition from an ally within 6"', () => {
    const t = put(['AC.....B'], { A: priest([T]), C: ally({ cond: { prone: true, weakened: true } }), B: foe() }).start('A');
    t.act(USE, 'C');
    for (let i = 0; i < 2 && t.ask && t.ask.point !== 'act'; i++) t.answer(t.ask.options[0].id);
    expect(t.u('C').cond.length).toBe(1);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([8, 8]);
  });
  it('tal.cleric.cleansing-light (2958): not on yourself, an enemy, or an ally farther than 6"', () => {
    const t = put(['AC......DB'], { A: priest([T], { cond: { weakened: true } }), C: ally(), D: ally({ cond: { weakened: true } }), B: foe({ cond: { weakened: true } }) }).start('A');
    expect([t.no(USE, 'A'), t.no(USE, 'B'), t.no(USE, 'D')].every((x) => !!x)).toBe(true);
  });
});

describe('Blessed Weapon', () => {
  const T = 'tal.cleric.blessed-weapon';
  const undead = (talents: string[] = [T]): Table => put(['AS'], { A: priest(talents), S: { m: 'mon.basic.skeleton-warrior', hp: 60 } }).start('A');
  it('tal.cleric.blessed-weapon (2959): weapon attacks may deal holy damage, with 2 more against Undead or Fiends', () => {
    expect(hit(undead(), 'S', 3)).toBe(6);
    const t = put(['AB'], { A: priest([T]), B: foe() }).start('A');
    expect(hit(t, 'B', 3, 6, ['blessed'])).toBe(4);
    expect(typesOfLast(t)).toEqual(['holy']);
    expect(hit(undead([]), 'S', 3)).toBe(4);
  });
});

describe('Radiant Rebuke', () => {
  const T = 'tal.cleric.radiant-rebuke';
  const at = (die: number, spi = 2, rows = 'AB...C'): Table => put([rows], { A: ally(), B: foe({}, ['wpn.dagger']), C: { ...priest([T], {}, [], [0, 0, 0, spi]), side: 0 } }).start('B').say('Radiant Rebuke').dice([4, die], [8, 4]).act('attack:0', 'A');
  it('tal.cleric.radiant-rebuke (2960): 1 AP and 1 NRG when an enemy within 6" damages an ally: 1d8 + SPI holy damage to that enemy', () => {
    const t = at(3);
    expect([lost(t, 'B'), t.u('C').ap, t.u('C').nrg]).toEqual([6, 8, 8]);
  });
  it('tal.cleric.radiant-rebuke (2960): nothing for a miss, or for an enemy farther than 6"', () => {
    const miss = at(1);
    expect([lost(miss, 'B'), miss.u('C').ap, miss.u('C').nrg]).toEqual([0, 9, 9]);
    const far = at(3, 2, 'AB.......C');
    expect([lost(far, 'B'), far.u('C').ap]).toEqual([0, 9]);
  });
});

describe('Miracle Worker', () => {
  const T = 'tal.cleric.miracle-worker';
  const cost = (t: Table, id: string): number => Number(t.evs('cast').filter((x) => x.ent === id).at(-1)!.ap);
  it('tal.cleric.miracle-worker (2964): once in each activation, a Prayer that restores HP or removes a condition costs 1 less AP, no lower than 1', () => {
    const t = put(['A...B', '', 'C'], { A: priest([T], { rec: { powers: [HEAL, PURIFY, SMITE] } }, []), C: ally(), B: foe() }).free().start('A');
    t.dice([20, 15], [6, 3]).act(`power:${SMITE}`, 'B');
    const printedAp = cost(t, SMITE);
    expect(printedAp).toBe(1);
    // Smite is no such Prayer. Purify and Guiding Light print 2 AP: the first of them in the activation costs 1, and the next 2.
    t.dice([20, 15]).act(`power:${PURIFY}`, 'C');
    expect(cost(t, PURIFY)).toBe(1);
    t.dice([20, 15]).act(`power:${PURIFY}`, 'C');
    expect(cost(t, PURIFY)).toBe(2);
    t.dice([20, 15]).act(`power:${HEAL}`, 'C');
    expect(cost(t, HEAL)).toBe(2);
    const u = put(['A...B', '', 'C'], { A: priest([T], { rec: { powers: [HEAL, PURIFY] } }, []), C: ally(), B: foe() }).free().start('A');
    u.dice([20, 15]).act(`power:${HEAL}`, 'C');
    expect(cost(u, HEAL)).toBe(1);
    u.end().start('A').dice([20, 15]).act(`power:${PURIFY}`, 'C');
    expect(cost(u, PURIFY)).toBe(1);
    // A Prayer of Tier 0 that costs 1 AP stays at 1.
    const tiny = power('pow.divine.sacred-spark', { target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'heal', to: 'tgt', roll: '1' }] });
    const v = put(['A...B', '', 'C'], { A: priest([T], { rec: { powers: [tiny] } }, []), C: ally({ hp: 5 }), B: foe() }).free().start('A');
    const printed = put(['A...B', '', 'C'], { A: priest([], { rec: { powers: [tiny] } }, []), C: ally({ hp: 5 }), B: foe() }).free().start('A');
    v.dice([20, 15]).act(`power:${tiny}`, 'C'); printed.dice([20, 15]).act(`power:${tiny}`, 'C');
    expect([cost(printed, tiny), cost(v, tiny)]).toEqual([1, 1]);
  });
});

describe('Final Benediction', () => {
  const T = 'tal.cleric.final-benediction';
  const start = (x: Partial<Who> = {}): Table => { const t = put(['AB', '.C'], { A: ally(), B: foe({ hp: 20 }, ['wpn.dagger']), C: { ...priest([T], x), side: 0 } }); t.set((s) => { s.units[t.id('A')].hp = 2; }); return t.start('B'); };
  it('tal.cleric.final-benediction (2965): 1 AP and 5 NRG: the ally stays at 1 HP, takes no other Reaction, and you are Stunned', () => {
    const t = start();
    t.say('Final Benediction').dice([4, 3]).act('attack:0', 'A');
    expect([t.u('A').hp, cond(t, 'C', 'stunned'), t.u('C').ap, t.u('C').nrg]).toEqual([1, true, 8, 4]);
    expect(t.u('A').ap).toBe(9);
  });
  it('tal.cleric.final-benediction (2965): HP loss without damage is answered too', () => {
    const drain = kit('drain', { op: 'lose', to: 't0', roll: '8' });
    const t = put(['AB', '.C'], { A: ally(), B: foe({ hp: 20, rules: [drain] }), C: { ...priest([T]), side: 0 } }).start('B');
    t.set((s) => { s.units[t.id('A')].hp = 2; });
    t.say('Final Benediction').act(go('drain'), 'A');
    expect([t.u('A').hp, cond(t, 'C', 'stunned'), t.u('C').nrg]).toEqual([1, true, 4]);
  });
  it('tal.cleric.final-benediction (2965): not offered without the NRG, or for an ally farther than adjacent', () => {
    const poor = start({ nrg: 4 });
    poor.say('Final Benediction').dice([4, 3], [20, 10]).act('attack:0', 'A');
    expect([poor.u('C').ap, poor.u('C').nrg, poor.evs('injury').length > 0 || poor.ev.some((e) => e.t === 'injury')]).toEqual([9, 4, true]);
    const far = put(['AB', '..', '.C'], { A: ally(), B: foe({ hp: 20 }, ['wpn.dagger']), C: { ...priest([T]), side: 0 } }).start('B');
    far.say('Final Benediction').dice([4, 3], [20, 10]).act('attack:0', 'A');
    expect([far.u('C').ap, cond(far, 'C', 'stunned')]).toEqual([9, false]);
  });
});

describe('Sacred Champion', () => {
  const T = 'tal.cleric.sacred-champion';
  it('tal.cleric.sacred-champion (2966): once in each activation, 1d6 holy damage more on a melee weapon attack', () => {
    const t = put(['AB'], { A: priest([T]), B: foe() }).start('A').say('Sacred Champion', 'Sacred Champion');
    t.dice([6, 3], [6, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9);
    expect(hit(t, 'B', 3)).toBe(4);
  });
  it('tal.cleric.sacred-champion (2966): not on a ranged attack', () => {
    const t = put(['A...B'], { A: priest([T], {}, ['wpn.shortbow'], [0, 2, 0, 3]), B: foe() }).start('A').say('Sacred Champion');
    expect(hit(t, 'B', 4)).toBe(6);
  });
  it('tal.cleric.sacred-champion (2966): 1d10 against an Undead or a Fiend, and nothing on a Total Miss', () => {
    const t = put(['AS'], { A: priest([T]), S: { m: 'mon.basic.skeleton-warrior', hp: 60 } }).start('A').say('Sacred Champion');
    t.dice([6, 1]).act('attack:0', 'S');
    expect(lost(t, 'S')).toBe(0);
    t.free().say('Sacred Champion').dice([6, 3], [6, 3], [10, 9]).act('attack:0', 'S');
    expect(lost(t, 'S')).toBe(13);
  });
});
