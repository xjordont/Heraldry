import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table } from '../kit.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { ItemInst, RuleSpec } from '../../src/engine/types.ts';
import { record } from '../../src/setup/heroes.ts';
import { ability } from '../../src/engine/query.ts';
import { asks, BONUS, choose, draft, generalNo, listsOf, sheet, talentNo, usesNrg } from '../../src/setup/create.ts';
import { gainAsks, gainLevel, granted, type Answers } from '../../src/setup/advance.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-shared'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const CLASSES = ['fighter', 'berserker', 'rogue', 'assassin', 'ranger', 'cleric', 'paladin', 'wizard', 'psion', 'trickster', 'sorcerer', 'druid'].map((c) => `cls.${c}`);
/** A printed Power or scroll, for its Tier and tradition, with a plain damage program: its own is another batch's. */
const power = (id: string, die: string): string => { C.powers.delete(id); C.addPower(id, { id, target: [{ t: 'unit', who: 'enemy', range: 18 }], do: [{ op: 'damage', to: 'tgt', roll: die, type: 'arcane' }] }); return id; };
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.class-shared-test.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
/** A combatant of a class and Level with these items, and no talents or ancestry. */
const of = (cls: string, lvl: number, items: (string | ItemInst)[] = [], ab: Abs = [3, 0, 0, 0], x: One = {}): One => ({ plain: ab, rec: { cls: `cls.${cls}`, lvl, items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : i)) }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 80, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const duel = (a: One, b: One = foe()): Table => put(['.AB.....'], { A: a, B: b }).start('A');
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
/** Dice sides of the latest damage roll that was scripted and used up. */
const used = (t: Table): void => expect(t.left).toBe(0);

describe('6.13', () => {
  it('rule.6-13 (2673): the twelve classes with their archetype, complexity, and role', () => {
    const rows: [string, string, string, string][] = [
      ['fighter', 'Martial', '1/5', 'Weapon damage and protection'], ['berserker', 'Martial', '2/5', 'Volatile weapon damage'], ['rogue', 'Martial', '2/5', 'Stealth, mobility, and utility'],
      ['assassin', 'Martial', '3/5', 'Weapon damage and stealth'], ['ranger', 'Hybrid', '3/5', 'Ranged weapon damage and control'], ['cleric', 'Caster', '3/5', 'Healing, support, and protection'],
      ['paladin', 'Hybrid', '4/5', 'Melee weapon damage and support'], ['wizard', 'Caster', '4/5', 'Power damage and utility'], ['psion', 'Caster', '4/5', 'Power damage and control'],
      ['trickster', 'Hybrid', '5/5', 'Power utility and weapon damage'], ['sorcerer', 'Caster', '5/5', 'Volatile power damage'], ['druid', 'Caster', '5/5', 'Power utility and support'],
    ];
    expect(db.classes.all.map((k) => k.id).sort()).toEqual([...CLASSES].sort());
    for (const [c, a, x, r] of rows) expect(db.classes.get(`cls.${c}`)).toMatchObject({ archetype: a, complexity: x, role: r });
    // Class talents use the standard action and Reaction rules: each that is a Reaction names its Trigger.
    for (const t of db.talents.all.filter((t) => t.cls && t.reaction)) expect(t.trigger, t.id).toBeTruthy();
  });

  it('rule.6-13.class-archetypes (2692): the archetype decides the abilities at Levels 4 and 7, the General Talent lists, and whether there is a Casting Score', () => {
    const got: Record<string, string[]> = { Martial: ['cls.martial.martial-supremacy', 'cls.martial.sunder'], Hybrid: ['cls.hybrid.martial-supremacy', 'cls.hybrid.1-primary-casting-score'], Caster: ['cls.caster.caster-supremacy', 'cls.caster.4-max-nrg'] };
    const lists: Record<string, string[]> = { Martial: ['STR', 'DEX'], Hybrid: ['STR', 'DEX', 'INT', 'SPI'], Caster: ['INT', 'SPI'] };
    for (const k of db.classes.all) {
      const mine = (lvl: number): string[] => put(['A'], { A: of(k.id.slice(4), lvl) }).u('A').rules.map((r) => r.r).filter((r) => /^cls\.(martial|hybrid|caster)\./.test(r));
      expect([k.id, mine(3), mine(4), mine(6), mine(7)]).toEqual([k.id, [], [got[k.archetype][0]], [got[k.archetype][0]], got[k.archetype]]);
      expect(listsOf(k)).toEqual(lists[k.archetype]);
      for (const t of db.talents.all.filter((x) => !x.cls && !lists[k.archetype].includes(x.list!))) expect(generalNo(db, k.id, t.id, []), `${k.id} ${t.id}`).toBeTruthy();
      expect([k.id, !!k.cast]).toEqual([k.id, k.archetype !== 'Martial']);
    }
  });

  it('rule.6-13.universal-class-progression (2700): what each Level from 2 to 10 asks, from the pools of the class, and no Class Talent twice', () => {
    let h: HeroRecord = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.soldier', cls: 'cls.fighter', talents: ['tal.fighter.shield-drill'], powers: [], items: [] });
    const tiers: Record<number, string> = { 3: 'novice', 5: 'adept', 7: 'adept', 9: 'master' };
    const want: Record<number, string[]> = { 2: ['scores'], 3: ['talent'], 4: ['choice'], 5: ['talent'], 6: ['choice'], 7: ['talent'], 8: ['choice'], 9: ['talent'], 10: ['scores'] };
    const abilities: Record<number, string[]> = { 4: ['cls.martial.martial-supremacy'], 7: ['cls.martial.sunder'] };
    while (h.lvl < 10) {
      const lvl = h.lvl + 1, asks = gainAsks(db, h);
      expect([lvl, asks.map((x) => x.id)]).toEqual([lvl, want[lvl]]);
      expect(granted(db, h).abilities).toEqual(abilities[lvl] ?? []);
      if (lvl === 2 || lvl === 10) expect(asks[0].need).toBe(2);
      if (tiers[lvl]) for (const o of asks[0].options) expect([o.id, db.talents.get(o.id).tier, db.talents.get(o.id).cls]).toEqual([o.id, tiers[lvl], 'cls.fighter']);
      if (lvl === 3) expect(asks[0].options.find((o) => o.id === 'tal.fighter.shield-drill')!.no).toMatch(/already/);
      const a: Answers = {};
      for (let q = asks[0]; q; q = gainAsks(db, h, a).find((x) => a[x.id] === undefined)!) a[q.id] = q.id === 'choice' ? ['scores'] : q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id);
      if (lvl === 4) expect(a.scores).toHaveLength(1);
      h = gainLevel(db, h, a);
    }
    expect(new Set(h.talents).size).toBe(h.talents.length);
    // The other answer to the choice of Levels 4, 6, and 8 is a General Talent.
    const four = { ...h, lvl: 3 };
    expect(gainAsks(db, four, { choice: ['general'] }).map((x) => x.id)).toEqual(['choice', 'general']);
    expect(talentNo(db, 'cls.fighter', 'tal.fighter.war-master', 'adept', [])).toBeTruthy();
    expect(db.talents.all.filter((t) => t.cls === 'cls.fighter').map((t) => [t.tier, t.minLevel]).filter(([t, l]) => l !== ({ novice: 1, adept: 5, master: 9 } as Record<string, number>)[t as string])).toEqual([]);
    // Level 1 is one General Talent and one Novice Class Talent: every printed level 1 Hero has both.
    const first = asks(db, choose(db, draft('h', 'H'), 'cls', 'cls.fighter'));
    expect(['general', 'talent'].map((id) => first.find((q) => q.id === id)?.need)).toEqual([1, 1]);
    expect(first.find((q) => q.id === 'talent')!.options.map((o) => db.talents.get(o.id).tier)).toEqual(['novice', 'novice', 'novice', 'novice']);
  });

  it('rule.6-13.resource-restrictions (2717): a Martial Hero has Max NRG 0 and cannot gain any', () => {
    const more = rule('more-nrg', { mods: [{ q: 'nrgMax', v: 4 }] });
    for (const c of ['fighter', 'rogue', 'berserker', 'assassin']) {
      const u = put(['A'], { A: { plain: [0, 0, 5, 5], rec: { cls: `cls.${c}`, lvl: 7, marks: [more] } } }).u('A');
      const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.apprentice', cls: `cls.${c}`, talents: [], powers: [], items: [] });
      expect([c, u.nrg, sheet(db, { ...h, lvl: 7 }).nrg, h.powers, db.classes.get(`cls.${c}`).powers]).toEqual([c, 0, 0, [], undefined]);
    }
    expect(put(['A'], { A: { plain: [0, 0, 3, 0], rec: { cls: 'cls.wizard', lvl: 1, marks: [more] } } }).u('A').nrg).toBe(1 + 6 + 4);
  });
  it('rule.6-13.resource-restrictions (2717): no Martial Hero takes a talent with an NRG cost, and only Sorcerer talents list an HP cost', () => {
    const nrg = db.talents.all.filter((t) => usesNrg(t));
    expect(nrg.length).toBeGreaterThan(0);
    for (const c of ['cls.fighter', 'cls.rogue', 'cls.berserker', 'cls.assassin']) {
      for (const t of nrg.filter((t) => !t.cls)) expect(generalNo(db, c, t.id, []), `${c} ${t.id}`).toBeTruthy();
      expect(nrg.filter((t) => t.cls === c).map((t) => t.id)).toEqual([]);
    }
    // A cost is printed in brackets after the name, and parsed beside it.
    const hp = db.talents.all.filter((t) => Object.hasOwn(t.cost ?? {}, 'hp') || /\[[^\]]*(HP|Blood)/.test((t as { text?: string }).text ?? ''));
    expect(hp.filter((t) => t.cls !== 'cls.sorcerer').map((t) => t.id)).toEqual([]);
  });
  it('rule.6-13.resource-restrictions (2717): a Martial Hero may still use a scroll, which a rule allows (4458), but casts no Power of their own', () => {
    const scr = power('scr.arcane.t1.scroll-of-arcane-bolt', '1d6');
    power('pow.arcane.arcane-bolt', '1d6');
    const t = duel(of('fighter', 1, [scr], [0, 0, 2, 0]));
    expect(t.no('item:0', 'B')).toBe(null);
    expect(t.no('power:pow.arcane.arcane-bolt', 'B')).toBeTruthy();
  });

  it('rule.6-13.automatic-special-abilities (2722): the weapon in the main hand is the Primary Weapon, and the Off-Hand Weapon rolls 1 die whatever Martial Supremacy says', () => {
    const two = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'wpn.shortsword', q: 1, slot: 'off' }] as ItemInst[];
    // Hybrid: 2 dice with the Primary Weapon, 1 with the other.
    let t = duel(of('ranger', 4, two));
    t.dice([8, 2], [8, 3]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 2 + 3 + 3]);
    t = duel(of('ranger', 4, two));
    t.dice([6, 4]).act('attack:1', 'B');
    expect([t.left, lost(t)]).toEqual([0, 4 + 3]);
    // Martial: the Off-Hand Weapon still rolls exactly 1 die.
    t = duel(of('fighter', 4, two));
    t.dice([6, 4]).act('attack:1', 'B');
    expect([t.left, lost(t)]).toEqual([0, 4 + 3]);
    // Swapping hands is a change of equipped weapons, and only then does the choice change.
    t = duel(of('ranger', 4, two));
    t.act('gear', { opts: ['main:1,off:0'] });
    t.dice([6, 2], [6, 3]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 2 + 3 + 3]);
    // Now the Longsword is the Off-Hand Weapon: one die.
    // The second attack of the activation: the one die with Disadvantage is two d8.
    t.dice([8, 5], [8, 2]).act('attack:1', 'B');
    expect(t.left).toBe(0);
  });
  it('rule.6-13.automatic-special-abilities (2722): a two-handed weapon, or the only one, is the Primary Weapon', () => {
    const t = duel(of('paladin', 4, ['wpn.longsword']));
    t.dice([10, 2], [10, 3]).act('attack:0', 'B');
    used(t);
    const g = duel(of('paladin', 4, ['wpn.great-falchion']));
    g.dice([10, 2], [10, 3]).act('attack:0', 'B');
    used(g);
  });
  it('rule.6-13.automatic-special-abilities (2722): two Light weapons that attack together are not an Off-Hand attack: both of a Martial Hero roll 2 dice', () => {
    const t = duel(of('fighter', 4, ['wpn.dagger', 'wpn.dagger'], [0, 3, 0, 0]));
    t.say('0').dice([4, 2], [4, 3], [4, 1], [4, 2]).act('attack:0+1', 'B');
    used(t);
  });
  it('rule.6-13.automatic-special-abilities (2722): with two base dice a maximum is a Critical Hit, and only all 1s are a Total Miss', () => {
    const t = duel(of('fighter', 4, ['wpn.longsword']));
    t.dice([10, 1], [10, 10], [10, 4]).act('attack:0', 'B');
    expect([t.left, lost(t) > 1 + 10 + 4 + 2]).toEqual([0, true]);
    const m = duel(of('fighter', 4, ['wpn.longsword']));
    m.dice([10, 1], [10, 1]).act('attack:0', 'B');
    expect(lost(m)).toBe(0);
    const one = duel(of('fighter', 4, ['wpn.longsword']));
    one.dice([10, 1], [10, 2]).act('attack:0', 'B');
    expect(lost(one)).toBe(1 + 2 + 3);
  });
  it('rule.6-13.automatic-special-abilities (2722): no Level can take away or exchange an Automatic Special Ability', () => {
    let h: HeroRecord = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.soldier', cls: 'cls.wizard', lvl: 7, talents: [], powers: ['pow.arcane.arcane-bolt'], items: [] });
    for (const x of gainAsks(db, h)) expect(x.options.filter((o) => o.id.startsWith('cls.'))).toEqual([]);
    expect(h.talents.filter((x) => x.startsWith('cls.'))).toEqual([]);
  });

  it('cls.martial.martial-supremacy (2732): weapon attacks of a Level 4 Martial Hero roll one more base die, from Level 4 on', () => {
    for (const c of ['fighter', 'rogue', 'berserker', 'assassin']) {
      const t = duel(of(c, 4, ['wpn.longsword']));
      t.dice([10, 2], [10, 3]).act('attack:0', 'B');
      expect([c, t.left, lost(t)]).toEqual([c, 0, 2 + 3 + 3]);
    }
    const low = duel(of('fighter', 3, ['wpn.longsword']));
    low.dice([10, 2]).act('attack:0', 'B');
    expect([low.left, lost(low)]).toEqual([0, 2 + 3]);
  });
  it('cls.martial.martial-supremacy (2732): the dice join a Parry (1683), and a Sweep still rolls one', () => {
    const t = put(['.AB.....'], { A: of('fighter', 1, ['wpn.longsword']), B: { ...of('fighter', 4, ['wpn.rapier'], [0, 3, 0, 0]), side: 1 } }).start('A');
    // 8 + 3 against two dice of the Rapier: 4 + 4 + 3 = 11.
    t.say('react.parry').dice([10, 8], [8, 4], [8, 4]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 0]);
    // One die with Disadvantage: two d10, and the lower counts.
    const s = duel(of('fighter', 4, ['wpn.great-falchion']));
    s.dice([10, 7], [10, 3]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([s.left, lost(s)]).toEqual([0, 3 + 3]);
  });

  it('cls.hybrid.martial-supremacy (2733): only weapon attacks with the Primary Weapon, one more die for each Hybrid class', () => {
    for (const c of ['ranger', 'paladin', 'trickster']) {
      const t = duel(of(c, 4, ['wpn.longsword']));
      t.dice([10, 2], [10, 3]).act('attack:0', 'B');
      expect([c, t.left, lost(t)]).toEqual([c, 0, 2 + 3 + 3]);
    }
  });
  it('cls.hybrid.martial-supremacy (2733): of two Light weapons only the Primary Weapon gets the die (R-70)', () => {
    const t = duel(of('ranger', 4, ['wpn.dagger', 'wpn.dagger'], [0, 3, 0, 0]));
    t.say('0').dice([4, 2], [4, 3], [4, 1]).act('attack:0+1', 'B');
    // The player keeps the Primary Weapon's 2 + 3, and the STR or DEX modifier.
    expect([t.left, lost(t)]).toEqual([0, 2 + 3 + 3]);
  });
  it('cls.hybrid.martial-supremacy (2733): a Parry gets the die with the Primary Weapon', () => {
    const t = put(['.AB.....'], { A: of('fighter', 1, ['wpn.longsword']), B: { ...of('ranger', 4, ['wpn.rapier'], [0, 3, 0, 0]), side: 1 } }).start('A');
    t.say('react.parry').dice([10, 8], [8, 4], [8, 4]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 0]);
  });

  it('cls.martial.sunder (2734): weapon attacks ignore the first 4 AV, flat or from AD, from Level 7 on', () => {
    const at = (lvl: number, av: number): number => { const t = duel(of('fighter', lvl, ['wpn.longsword']), foe({ av })); t.dice(...(lvl >= 4 ? [[10, 6], [10, 7]] : [[10, 6]]) as [number, number][]).act('attack:0', 'B'); return lost(t); };
    expect(at(6, 6)).toBe(6 + 7 + 3 - 6);
    expect(at(7, 6)).toBe(6 + 7 + 3 - 2);
    expect(at(7, 3)).toBe(6 + 7 + 3);
    // Chest armour rolls AD: the die of a Ring Shirt and 2 flat AV are one total, of which 4 is ignored.
    const armour = (lvl: number): number => {
      const t = duel(of('fighter', lvl, ['wpn.longsword']), { ...of('fighter', 1, ['arm.ring-shirt']), side: 1, hp: 80, av: 2 });
      t.dice(...(lvl >= 4 ? [[10, 6], [10, 7]] : [[10, 6]]) as [number, number][], [6, 5]).act('attack:0', 'B');
      used(t);
      return lost(t);
    };
    expect(armour(6)).toBe(6 + 7 + 3 - 7);
    expect(armour(7)).toBe(6 + 7 + 3 - 3);
  });
  it('cls.martial.sunder (2734): a Riposte is not an attack, and keeps the AV', () => {
    const t = put(['.AB.....'], { A: of('fighter', 1, ['wpn.longsword'], [3, 0, 0, 0], { av: 5 }), B: { ...of('fighter', 7, ['wpn.rapier'], [0, 3, 0, 0]), side: 1 } }).start('A');
    t.say('react.parry').dice([10, 2], [8, 8], [8, 3], [8, 2]).act('attack:0', 'B');
    expect([t.evs('riposte').length, lost(t, 'A')]).toEqual([1, 8 + 3 + 2 + 3 - 5]);
  });

  it('cls.caster.caster-supremacy (2735): a damaging Tier 0 Power rolls one more die of its own type, from Level 4 on', () => {
    for (const c of ['cleric', 'wizard', 'druid', 'psion', 'sorcerer']) expect(put(['A'], { A: of(c, 4) }).u('A').rules.map((r) => r.r)).toContain('cls.caster.caster-supremacy');
    power('pow.arcane.arcane-dart', '1d4');
    const cast = (lvl: number, pow: string, ...d: [number, number][]): Table => { const t = duel({ plain: [0, 0, 3, 0], rec: { cls: 'cls.wizard', lvl, powers: [pow] } }); t.dice(...d).act(`power:${pow}`, 'B'); return t; };
    const low = cast(3, 'pow.arcane.arcane-dart', [20, 15], [4, 2]);
    expect(low.left).toBe(0);
    const high = cast(4, 'pow.arcane.arcane-dart', [20, 15], [4, 2], [4, 3]);
    expect([high.left, lost(high) - lost(low)]).toEqual([0, 3]);
  });
  it('cls.caster.caster-supremacy (2735): not a Tier 1 Power, and not a weapon attack', () => {
    const bolt = power('pow.arcane.arcane-bolt', '1d6');
    const t = duel({ plain: [3, 0, 3, 0], rec: { cls: 'cls.wizard', lvl: 4, powers: [bolt], items: [{ e: 'wpn.club', q: 1 }] }, nrg: 20 });
    t.dice([4, 2]).act('attack:0', 'B');
    used(t);
    t.dice([20, 15], [6, 2]).act(`power:${bolt}`, 'B');
    used(t);
  });

  it('cls.hybrid.1-primary-casting-score (2736): +1 to the Casting Score from Level 7, on top of other increases, and with it 2 more Max NRG', () => {
    for (const [c, i] of [['ranger', 3], ['paladin', 3], ['trickster', 2]] as const) {
      const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.soldier', cls: `cls.${c}`, lvl: 7, talents: [], powers: [], items: [], gains: [i === 3 ? 'SPI' : 'INT'] });
      const six = sheet(db, { ...h, lvl: 6 }), seven = sheet(db, h);
      expect([c, seven.ab[i] - six.ab[i], seven.nrg - six.nrg]).toEqual([c, 1, 1 + 2]);
      const unit = (lvl: number): number => put(['A'], { A: { rec: { ...h, lvl, fixed: undefined } } }).u('A').nrg;
      expect([c, unit(7), unit(6)]).toEqual([c, seven.nrg, six.nrg]);
    }
  });
  it('cls.hybrid.1-primary-casting-score (2736): the Check of a Ranger is made with the higher score', () => {
    const whip = power('pow.druidic.vine-lash', '1d6');
    const cast = (lvl: number): [number, number] => {
      const t = duel({ plain: [0, 0, 0, 2], rec: { cls: 'cls.ranger', lvl, powers: [whip] } });
      t.free().act(`power:${whip}`, 'B');
      const c = t.evs('cast.result')[0] as unknown as { nat: number; total: number };
      return [c.total - c.nat, ability(t.s, t.u('A'), 'SPI')];
    };
    expect([cast(6), cast(7)]).toEqual([[2, 2], [3, 3]]);
  });

  it('cls.caster.4-max-nrg (2737): +4 Max NRG from Level 7 for each Caster class, on top of other increases', () => {
    const more = rule('two-nrg', { mods: [{ q: 'nrgMax', v: 2 }] });
    for (const [c, ab] of [['cleric', [0, 0, 0, 3]], ['wizard', [0, 0, 3, 0]], ['druid', [0, 0, 0, 3]], ['psion', [0, 0, 3, 0]], ['sorcerer', [0, 0, 0, 3]]] as const) {
      const n = (lvl: number, marks: string[] = []): number => put(['A'], { A: { plain: [...ab] as Abs, rec: { cls: `cls.${c}`, lvl, marks } } }).u('A').nrg;
      const cast = db.classes.get(`cls.${c}`).cast === 'INT' ? ab[2] : ab[3];
      expect([c, n(6), n(7), n(7, [more])]).toEqual([c, 6 + 2 * cast, 7 + 2 * cast + 4, 7 + 2 * cast + 4 + 2]);
    }
    expect(BONUS['cls.caster.4-max-nrg'](7)).toEqual({ nrg: 4 });
  });
});
