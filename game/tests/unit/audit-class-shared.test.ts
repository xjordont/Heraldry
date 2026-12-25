// The independent audit of what all classes share (6.13). Expected results come from the manuscript's text alone.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table } from '../kit.ts';
import type { RuleSpec } from '../../src/engine/types.ts';
import { record } from '../../src/setup/heroes.ts';
import { ability } from '../../src/engine/query.ts';
import { generalNo, listsOf, sheet, talentNo } from '../../src/setup/create.ts';
import { gainAsks, gainNo } from '../../src/setup/advance.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-shared', 'class-1', 'arcane-1', 'divine-1', 'druidic-1', 'sorcery-1'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
type Item = string | { e: string; q?: number; slot?: string };
let fx = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit-class-shared.${++fx}`; C.addRule(id, id, { name: id, ...spec }); return id; };
const of = (cls: string, lvl: number, items: Item[] = [], ab: Abs = [3, 0, 0, 0], x: One = {}, rec: One = {}): One => ({ plain: ab, rec: { cls: `cls.${cls}`, lvl, items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : { q: 1, ...i })), ...rec }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 80, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const duel = (a: One, b: One = foe(), rows = ['.AB.....']): Table => put(rows, { A: a, B: b }).start('A');
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
const used = (t: Table): void => expect(t.left).toBe(0);
const hero = (cls: string, x: One = {}): never => record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.soldier', cls: `cls.${cls}`, talents: [], powers: [], items: [], ...x } as never) as never;
const PAIR: Item[] = [{ e: 'wpn.longsword', slot: 'main' }, { e: 'wpn.shortsword', slot: 'off' }];

describe('audit: 6.13', () => {
  it('rule.6-13 (2673): the archetype of the table is that of the class entry, and each class has 4 Novice, 4 Adept, and 3 Master Talents of its own', () => {
    expect(db.classes.all).toHaveLength(12);
    for (const k of db.classes.all) {
      expect([k.id, k.fields.Archetype]).toEqual([k.id, k.archetype]);
      const mine = db.talents.all.filter((t) => t.cls === k.id);
      expect([k.id, ...['novice', 'adept', 'master'].map((x) => mine.filter((t) => t.tier === x).length)]).toEqual([k.id, 4, 4, 3]);
    }
  });
  it('rule.6-13.class-archetypes (2692): a Martial class refuses an INT or SPI Talent, a Caster a STR or DEX Talent, and a Hybrid none for its list', () => {
    const lists = Object.fromEntries(db.classes.all.map((k) => [k.id, listsOf(k).join(' ')]));
    expect([lists['cls.assassin'], lists['cls.trickster'], lists['cls.cleric']]).toEqual(['STR DEX', 'STR DEX INT SPI', 'INT SPI']);
    const some = (l: string): string => db.talents.all.find((t) => !t.cls && t.list === l && !t.cost?.nrg && !/NRG/.test(t.effect))!.id;
    expect(['STR', 'DEX', 'INT', 'SPI'].map((l) => [generalNo(db, 'cls.rogue', some(l), []) === null, generalNo(db, 'cls.druid', some(l), []) === null, generalNo(db, 'cls.paladin', some(l), []) === null])).toEqual([[true, false, true], [true, false, true], [false, true, true], [false, true, true]]);
    expect(['rogue', 'ranger', 'psion'].map((c) => sheet(db, hero(c)).cast)).toEqual([null, 'SPI', 'INT']);
  });
  it('rule.6-13.universal-class-progression (2700): never the same score twice at Level 2, never the Adept Talent of Level 5 again at Level 7, and no Talent of another class', () => {
    const one = hero('berserker', { lvl: 1, talents: ['tal.berserker.rage'] });
    expect(gainNo(db, one, { scores: ['STR', 'DEX'] })).toBe(null);
    expect(gainNo(db, one, { scores: ['STR', 'STR'] })).toBeTruthy();
    expect(gainNo(db, one, { scores: ['STR'] })).toBeTruthy();
    const six = hero('berserker', { lvl: 6, talents: ['tal.berserker.rage', 'tal.berserker.hewing-strike', 'tal.berserker.smash'] });
    const at7 = gainAsks(db, six)[0].options;
    expect(at7.find((o) => o.id === 'tal.berserker.smash')?.no).toBeTruthy();
    expect(gainNo(db, six, { talent: ['tal.berserker.smash'] })).toBeTruthy();
    expect(gainNo(db, six, { talent: ['tal.berserker.whirlwind'] })).toBe(null);
    expect(gainNo(db, six, { talent: ['tal.fighter.relentless'] })).toBeTruthy();
    expect(talentNo(db, 'cls.berserker', 'tal.fighter.shield-drill', 'novice', [])).toBeTruthy();
  });
  it('rule.6-13.resource-restrictions (2717): neither an effect in battle nor a rule that adds Max NRG gives a Martial Hero any NRG, and a Hybrid has it', () => {
    const go = rule({ acts: [{ id: 'go', name: 'Go', cost: {}, do: [{ op: 'grant', to: 'self', rule: { name: 'More', mods: [{ q: 'nrgMax', v: 3 }] } }, { op: 'nrg', to: 'self', n: 2 }] }] });
    const run = (cls: string): [number, number] => { const t = duel(of(cls, 1, [], [0, 0, 2, 2], { rules: [go] })); const was = t.u('A').nrg; t.act(`ability:${go}#act.go`); return [was, t.u('A').nrg]; };
    for (const c of ['fighter', 'rogue', 'berserker', 'assassin']) expect([c, ...run(c)]).toEqual([c, 0, 0]);
    const [was, now] = run('ranger');
    expect(was > 0 && now === was + 2).toBe(true);
  });

  it('rule.6-13.automatic-special-abilities (2722): no other rule that adds base dice gives an Off-Hand Weapon a second die: Pain Fuelled', () => {
    const t = duel(of('berserker', 9, PAIR, [3, 0, 0, 0], {}, { talents: ['tal.berserker.pain-fuelled'] }));
    t.set((s) => { s.units[0].hp = 1; });
    t.dice([6, 4]).act('attack:1', 'B');
    used(t);
    expect(lost(t)).toBe(4 + 3);
  });
  it('rule.6-13.automatic-special-abilities (2722): once the other weapon has been thrown away, the only weapon left is the Primary Weapon', () => {
    const t = duel(of('ranger', 4, [{ e: 'wpn.handaxe', slot: 'main' }, { e: 'wpn.shortsword', slot: 'off' }]));
    // Thrown with a Total Miss: 1 and 1.
    t.dice([6, 1], [6, 1]).act('attack:0:thrown', 'B');
    used(t);
    expect(t.u('A').weapons.filter((w) => !w.out)).toHaveLength(1);
    const i = t.u('A').weapons.findIndex((w) => !w.out);
    // The second attack of the activation: two base dice, with Disadvantage.
    t.free().act(`attack:${i}`, 'B');
    expect((t.evs('damage.roll').at(-1) as unknown as { dice: { r: number }[] }).dice.length, JSON.stringify(t.evs('damage.roll').at(-1))).toBeGreaterThanOrEqual(2);
  });
  it('rule.6-13.automatic-special-abilities (2722): an Off-Hand Weapon that Parries rolls one die, the Primary Weapon two', () => {
    const items: Item[] = [{ e: 'wpn.longsword', slot: 'main' }, { e: 'wpn.rapier', slot: 'off' }];
    const t = put(['.AB.....'], { A: of('fighter', 1, ['wpn.longsword']), B: { ...of('ranger', 4, items, [0, 3, 0, 0]), side: 1 } }).start('A');
    t.stop = true;
    // 9 + 3 on a d10, against one d8 of the Rapier: 4 + 3. With two dice the Parry would hold.
    t.dice([10, 9], [8, 4]).act('attack:0', 'B');
    t.answer(t.ask!.options.find((o) => /parry/.test(o.id) && /Rapier/.test(o.label))!.id);
    expect([t.left, lost(t)]).toEqual([0, 9 + 3]);
  });

  it('cls.martial.martial-supremacy (2732): thrown and ranged weapon attacks and a Reflex Attack too', () => {
    const t = duel(of('rogue', 4, [{ e: 'wpn.javelin', slot: 'main' }]), foe(), ['.A...B..']);
    t.dice([6, 2], [6, 3]).act('attack:0:thrown', 'B');
    used(t);
    const b = duel(of('assassin', 4, ['wpn.shortbow'], [0, 3, 0, 0]), foe(), ['.A...B..']);
    b.dice([6, 2], [6, 3]).act('attack:0', 'B');
    expect([b.left, lost(b)]).toEqual([0, 2 + 3 + 3]);
    const r = put(['.AB.....'], { A: foe(), B: of('fighter', 4, ['wpn.longsword'], [3, 0, 0, 0], { side: 0 }) }).start('A').say('react.reflex');
    // With Disadvantage: one die more, and the two lowest stay.
    r.dice([10, 2], [10, 9], [10, 3]).move(0, 0);
    expect([r.left, lost(r, 'A')]).toEqual([0, 2 + 3 + 3]);
  });
  it('cls.hybrid.martial-supremacy (2733): thrown, the Primary Weapon keeps the die, and a Power gets none', () => {
    const t = duel(of('paladin', 4, [{ e: 'wpn.javelin', slot: 'main' }]), foe(), ['.A...B..']);
    t.dice([6, 2], [6, 3]).act('attack:0:thrown', 'B');
    used(t);
    const p = duel(of('trickster', 4, ['wpn.club'], [0, 0, 3, 0], {}, { powers: ['pow.arcane.glamour-shard'] }));
    // 1d6 + INT: one die.
    p.dice([20, 12], [6, 2]).act('power:pow.arcane.glamour-shard', 'B');
    expect([p.left, lost(p)]).toEqual([0, 2 + 3]);
  });
  it('cls.martial.sunder (2734): with Guard Break 5 AV in all, a ranged weapon attack 4, a Sweep against each target, and never less than 0 AV', () => {
    const at = (av: number, talents: string[] = []): number => { const t = duel(of('fighter', 7, ['wpn.longsword'], [3, 0, 0, 0], {}, { talents }), foe({ av })); t.dice([10, 5], [10, 6]).act('attack:0', 'B'); return lost(t); };
    expect(at(7, ['tal.fighter.guard-break'])).toBe(5 + 6 + 3 - 2);
    expect(at(2, ['tal.fighter.guard-break'])).toBe(5 + 6 + 3);
    const b = duel(of('rogue', 7, ['wpn.shortbow'], [0, 3, 0, 0]), foe({ av: 6 }), ['.A...B..']);
    b.dice([6, 2], [6, 3]).act('attack:0', 'B');
    expect(lost(b)).toBe(2 + 3 + 3 - 2);
    const s = put(['.AB.....', '.C......'], { A: of('fighter', 7, ['wpn.great-falchion']), B: foe({ av: 6 }), C: foe({ av: 5 }) }).start('A');
    s.dice([10, 9], [10, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([s.left, lost(s), lost(s, 'C')]).toEqual([0, 7 + 3 - 2, 7 + 3 - 1]);
  });
  it('cls.martial.sunder (2734): the AV of a Block is part of the total', () => {
    const run = (lvl: number): number => {
      const t = put(['.AB.....'], { A: of('fighter', lvl, ['wpn.longsword']), B: { ...of('fighter', 1, ['shd.targe']), side: 1, hp: 80, av: 3 } }).start('A').say('react.block');
      t.free().act('attack:0', 'B');
      const m = t.evs('damage.roll')[0] as unknown as { total: number };
      return m.total - lost(t);
    };
    // Whatever the Targe rolls, at Level 7 it is 3 flat AV and the shield, less 4: never the full 3 on top of the shield.
    const seven = run(7), six = run(6);
    expect(six - seven).toBe(4);
  });
  it('cls.caster.caster-supremacy (2735): the printed Tier 0 Powers, each with one more die of its own size, both dice exploding on a Critical Hit', () => {
    const cast = (cls: string, id: string, ab: Abs, lvl = 4): Table => duel(of(cls, lvl, [], ab, { nrg: 9 }, { powers: [id] }));
    let t = cast('wizard', 'pow.arcane.arcane-dart', [0, 0, 3, 0]);
    t.dice([20, 12], [4, 2], [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.left, lost(t)]).toEqual([0, 5]);
    t = cast('cleric', 'pow.divine.sacred-spark', [0, 0, 0, 3]);
    t.dice([20, 12], [4, 2], [4, 3]).act('power:pow.divine.sacred-spark', 'B');
    expect([t.left, lost(t)]).toEqual([0, 5]);
    t = cast('sorcerer', 'pow.sorcery.ember-pulse', [0, 0, 0, 3]);
    t.dice([20, 12], [4, 2], [4, 3]).act('power:pow.sorcery.ember-pulse', 'B');
    expect([t.left, lost(t)]).toEqual([0, 5]);
    // 1d8 + 1: the 1 is added once, and B fails the STR Check afterwards.
    t = cast('druid', 'pow.druidic.vine-lash', [0, 0, 0, 3]);
    t.dice([20, 12], [8, 2], [8, 3], [20, 19]).act('power:pow.druidic.vine-lash', 'B');
    expect([t.left, lost(t)]).toEqual([0, 2 + 3 + 1]);
    // Only all 1s are a Total Miss.
    t = cast('wizard', 'pow.arcane.arcane-dart', [0, 0, 3, 0]);
    t.dice([20, 12], [4, 1], [4, 2]).act('power:pow.arcane.arcane-dart', 'B');
    expect(lost(t)).toBe(3);
  });
  it('cls.hybrid.1-primary-casting-score (2736): the other scores stay as they are, and a Trickster gains INT, not SPI', () => {
    const t = (cls: string, lvl: number): number[] => { const x = put(['A'], { A: of(cls, lvl, [], [1, 1, 2, 2]) }); return (['STR', 'DEX', 'INT', 'SPI'] as const).map((k) => ability(x.s, x.u('A'), k)); };
    expect([t('trickster', 7), t('ranger', 7), t('paladin', 7), t('paladin', 6)]).toEqual([[1, 1, 3, 2], [1, 1, 2, 3], [1, 1, 2, 3], [1, 1, 2, 2]]);
  });
  it('cls.caster.4-max-nrg (2737): not for a Hybrid of Level 7, who has 2 more from the higher score alone, and it lasts at Level 10', () => {
    const nrg = (cls: string, lvl: number): number => put(['A'], { A: of(cls, lvl, [], [0, 0, 2, 2]) }).u('A').nrg;
    expect(nrg('wizard', 10) - nrg('wizard', 6)).toBe(4 + 4);
    expect(nrg('ranger', 7) - nrg('ranger', 6)).toBe(1 + 2);
  });
});
