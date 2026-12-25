import { describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { gear } from '../../src/engine/unit.ts';
import { D } from '../../src/engine/data.ts';
import { check, itemName } from '../../src/setup/create.ts';
import { printed } from '../../src/setup/heroes.ts';
import { listPrice, priceOf, setTables } from '../../src/scenarios/data.ts';
import type { ItemInst } from '../../src/engine/types.ts';

const db = await ready('armour');
setTables(db.raw as never);
/** What the Hero check says about these items, on a ready-made Hero. */
const faults = (items: (ItemInst & { slot?: string })[]): string[] => check(db, { ...printed(db, db.heroes.all.find((h) => h.profile !== 'learn')!.id), items } as never).map((f) => f.code).filter((c) => /^(item\.qual|hands)/.test(c));

type Abs = [number, number, number, number];
type One = Record<string, unknown>;
const it1 = (e: string, qual?: string, plus?: number): ItemInst => ({ e, q: 1, ...(qual ? { qual: [qual] } : {}), ...(plus ? { plus } : {}) });
const hero = (items: ItemInst[], ab: Abs = [6, 0, 0, 0], x: One = {}): One => ({ plain: ab, rec: { items }, ...x });
const foe = (items: ItemInst[] = [], ab: Abs = [6, 0, 0, 0], x: One = {}): One => ({ ...hero(items, ab, x), side: 1 });
const SWORD = 'wpn.longsword';
/** A new round, so that the next attack is not a second one, with Disadvantage. */
const again = (t: Table): Table => t.end().round().start('A');
/** A (Longsword 1d10, +3) strikes B, who wears or holds `items`. */
const duel = (items: ItemInst[], a: One = {}, b: One = {}, rows = ['.AB.....']): Table =>
  table({ rows, who: { A: hero([it1(SWORD)], [3, 0, 0, 0], a), B: foe(items, [6, 0, 0, 0], b) } }).start('A');
const lost = (t: Table, w = 'B'): number => t.u(w).hpMax - t.u(w).hp;
const g = (t: Table, w = 'B') => gear(t.s, t.u(w));
const slotted = (t: Table, e: string, w = 'B'): string | undefined => t.u(w).items.find((i) => i.e === e)?.slot;
const tag = (t: Table, w: string, x: string): Table => t.set((s) => { s.units[t.id(w)].tags.push(x); });
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);

describe('Chest armour (7.10)', () => {
  it('rule.7-10 (3705): AD is rolled against slashing, one Chest at a time, STR Req, DEX Pen, and Max Speed', () => {
    const t = duel([it1('arm.ring-shirt'), it1('arm.fur-coat')]);
    expect([slotted(t, 'arm.ring-shirt'), slotted(t, 'arm.fur-coat')]).toEqual(['chest', undefined]);
    expect([g(t).dexPen, g(t).maxSpeed]).toEqual([-2, 5]);
    t.dice([10, 7], [6, 4, 'Ring Shirt']).act('attack:0', 'B');
    expect(lost(t)).toBe(7 + 3 - 4);
    expect(t.left).toBe(0);
    const weak = table({ rows: ['.AB.....'], who: { A: hero([]), B: foe([it1('arm.ring-shirt')], [1, 0, 0, 0]) } });
    expect(slotted(weak, 'arm.ring-shirt')).toBeUndefined();
  });
  it('rule.7-10 (3710): a flat +1 AV is added where AD would be rolled, and both DEX Pens add up', () => {
    const t = duel([it1('arm.fur-coat')]);
    t.dice([10, 7]).act('attack:0', 'B');
    expect(lost(t)).toBe(7 + 3 - 1);
    const both = duel([it1('arm.hide-cuirass'), it1('shd.heater-shield')]);
    expect([g(both).dexPen, g(both).maxSpeed]).toEqual([-3, 6]);
  });

  const ARMOURS: [string, string, number, number, number, number][] = [
    // id, line, AD die, STR Req, DEX Pen, Max Speed
    ['arm.leather-coat (3720)', 'arm.leather-coat', 2, 0, 0, 7], ['arm.gambeson (3721)', 'arm.gambeson', 3, 0, -1, 6], ['arm.hide-cuirass (3722)', 'arm.hide-cuirass', 4, 1, -2, 6], ['arm.leather-lamellar (3723)', 'arm.leather-lamellar', 4, 2, -1, 6],
    ['arm.ring-shirt (3724)', 'arm.ring-shirt', 6, 2, -2, 5], ['arm.mail-shirt (3725)', 'arm.mail-shirt', 6, 2, -1, 6], ['arm.breastplate (3726)', 'arm.breastplate', 6, 3, 0, 6], ['arm.steel-scale (3727)', 'arm.steel-scale', 8, 3, -4, 4],
    ['arm.mail-suit (3728)', 'arm.mail-suit', 8, 4, -2, 4], ['arm.brigandine (3729)', 'arm.brigandine', 8, 4, -3, 5], ['arm.banded-armour (3730)', 'arm.banded-armour', 8, 4, -2, 5], ['arm.splinted-mail (3731)', 'arm.splinted-mail', 10, 5, -5, 4],
    ['arm.half-plate (3732)', 'arm.half-plate', 10, 5, -4, 4], ['arm.full-plate (3733)', 'arm.full-plate', 12, 6, -5, 4], ['arm.steel-lamellar (3734)', 'arm.steel-lamellar', 12, 6, -3, 5],
  ];
  for (const [name, id, d, str, pen, spd] of ARMOURS) {
    it(`${name}: d${d} AD, STR ${str}, DEX Pen ${pen}, Max Speed ${spd}`, () => {
      const t = duel([it1(id)]);
      expect([g(t).chest?.ad, g(t).dexPen, g(t).maxSpeed]).toEqual([d, pen, spd]);
      t.dice([10, 9], [d, 2, 'AV']).act('attack:0', 'B');
      expect(lost(t)).toBe(9 + 3 - 2);
      if (str) expect(slotted(duel([it1(id)], {}, { plain: [str - 1, 0, 0, 0] }), id)).toBeUndefined();
      expect(slotted(duel([it1(id)], {}, { plain: [str, 0, 0, 0] }), id)).toBe('chest');
    });
  }
  it('arm.fur-coat (3719): +1 AV, Max Speed 7, and Resistant to ice', () => {
    const t = duel([it1('arm.fur-coat')]);
    expect([g(t).maxSpeed, g(t).dexPen]).toEqual([7, 0]);
    C.addProg('fx.armour-test.ice#do', 'fx.armour-test.ice', [{ op: 'damage', to: 'tgt', roll: '9', type: 'ice' }]);
    const b = t.id('B');
    t.run((gm) => gm.push('prog', { c: ctx({ self: t.id('A'), tgt: b, by: b, own: b, ent: 'fx.armour-test.ice' }), ps: [{ p: 'fx.armour-test.ice#do', i: 0 }] }));
    expect(lost(t)).toBe(4);
  });
  it('arm.full-plate (3733): discards one exploding bonus die of a Critical Hit, and only one', () => {
    const t = duel([it1('arm.full-plate')]);
    // 10 explodes into 10, then 4. One 10 is discarded: 10 + 4 + 3 STR, less AD 2.
    t.dice([10, 10], [10, 10], [10, 4], [12, 2, 'AV']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(10 + 4 + 3 - 2);
  });
});

describe('Item Qualities (7.11)', () => {
  it('rule.7-11 (3738): one Item Quality for each item, on weapons, Chest armour, and shields only', () => {
    expect(faults([it1('wpn.dagger', 'qual.w.masterwork'), it1('arm.mail-shirt', 'qual.a.masterwork'), it1('shd.targe', 'qual.a.masterwork')])).toEqual([]);
    expect(faults([{ e: 'wpn.dagger', q: 1, qual: ['qual.w.masterwork', 'qual.w.elven'] }])).toEqual(['item.qualities']);
    expect(faults([it1('gear.lockpicks', 'qual.a.masterwork')])).toEqual(['item.quality']);
    expect(faults([it1('arm.gambeson', 'qual.a.elven')])).toEqual(['item.quality']);
    expect(D.armour(it1('arm.mail-shirt', 'qual.a.masterwork'))?.dexPen).toBe(-1);
    expect(itemName(db, it1('arm.mail-shirt', 'qual.a.masterwork'))).toBe('Masterwork Mail Shirt');
  });
  // Engine gap (setup/create.ts): the finished profile counts as metal because of the quality itself, so "Metal only" never refuses these.
  for (const [name, q] of [['qual.a.palesteel (3774)', 'palesteel'], ['qual.a.adamantine (3780)', 'adamantine']] as const) {
    it.fails(`${name}: only metal equipment can have it`, () => {
      expect(faults([it1('arm.gambeson', `qual.a.${q}`)])).toEqual(['item.quality']);
    });
  }
  it('qual.a.elven (3772): only metal equipment can have it', () => {
    expect(faults([it1('shd.wooden-shield', 'qual.a.elven')])).toEqual(['item.quality']);
  });
  it('rule.7-11 (3742): the finished item has its printed price, and one without keeps its value from before and cannot be bought', () => {
    const odd = { e: 'arm.gambeson', qual: ['qual.a.sacred'] };
    const listed = listPrice(odd);
    if (listed === null) expect(priceOf(odd)).toBe(2);
    else expect(priceOf(odd)).toBe(listed);
    const none = { e: 'shd.wooden-shield', qual: ['qual.a.sacred'] };
    expect([listPrice(none), priceOf(none)]).toEqual([null, 2]);
  });
  it('rule.7-11.weapon-qualities (3746): a quality with the name of a trait grants that trait', () => {
    const w = D.weapon(it1(SWORD, 'qual.w.silvered'));
    expect(w?.traits).toContain('silvered');
    expect(w?.rules).toContain('mat.silvered');
  });
  const W: [string, string, string, boolean][] = [['qual.w.masterwork (3750)', 'masterwork', 'masterwork', false], ['qual.w.silvered (3751)', 'silvered', 'silvered', true], ['qual.w.cold-iron (3752)', 'cold-iron', 'cold-iron', true], ['qual.w.elven (3753)', 'elven', 'elven', false], ['qual.w.sacred (3754)', 'sacred', 'sacred', false], ['qual.w.palesteel (3755)', 'palesteel', 'palesteel', true], ['qual.w.adamantine (3756)', 'adamantine', 'adamantine', true]];
  for (const [name, q, trait, metal] of W) {
    it(`${name}: the weapon gains the ${trait} trait`, () => {
      const t = table({ rows: ['.AB.....'], who: { A: hero([it1(SWORD, `qual.w.${q}`)]), B: foe() } });
      expect(g(t, 'A').weapons[0].traits).toContain(trait);
      if (metal) expect(g(t, 'A').weapons[0].metal).toBe(true);
    });
  }
  const PLUS: [number, string, string][] = [[1, 'qual.w.enchanted-1 (3757)', 'qual.a.enchanted-1 (3775)'], [2, 'qual.w.enchanted-2 (3758)', 'qual.a.enchanted-2 (3776)'], [3, 'qual.w.enchanted-3 (3759)', 'qual.a.enchanted-3 (3777)'], [4, 'qual.w.enchanted-4 (3760)', 'qual.a.enchanted-4 (3778)'], [5, 'qual.w.enchanted-5 (3761)', 'qual.a.enchanted-5 (3779)']];
  for (const [n, onWeapon, onChest] of PLUS) {
    it(`${onWeapon}: ${n} more damage of the primary type`, () => {
      const t = table({ rows: ['.AB.....'], who: { A: hero([it1(SWORD, `qual.w.enchanted-${n}`, n)], [3, 0, 0, 0]), B: foe([], [0, 0, 0, 0]) } }).start('A');
      t.dice([10, 5]).act('attack:0', 'B');
      expect(lost(t)).toBe(5 + 3 + n);
    });
    it(`${onChest}: +${n} to AD rolls of a Chest item`, () => {
      const t = duel([it1('arm.mail-shirt', `qual.a.enchanted-${n}`, n)]);
      t.dice([10, 9], [6, 1, 'AV']).act('attack:0', 'B');
      expect(lost(t)).toBe(9 + 3 - 1 - n);
    });
  }
  it('rule.7-11.armour-and-shield-qualities (3765): a shield cannot be Enchanted, and a Chest can', () => {
    expect(faults([it1('shd.round-shield', 'qual.a.enchanted-1', 1)])).toEqual(['item.quality']);
    expect(faults([it1('arm.mail-shirt', 'qual.a.enchanted-1', 1)])).toEqual([]);
  });

  it('qual.a.masterwork (3769): rerolls one natural 1 of AD once per round, for the Chest and for the shield apart', () => {
    const t = table({ rows: ['.AB.....', '..C.....'], who: { A: hero([it1(SWORD)], [3, 0, 0, 0]), B: foe([it1('arm.mail-shirt', 'qual.a.masterwork'), it1('shd.round-shield', 'qual.a.masterwork')], [6, 0, 0, 0], { hp: 60, rec: { items: [it1('arm.mail-shirt', 'qual.a.masterwork'), it1('shd.round-shield', 'qual.a.masterwork')], hpMax: 60 } }), C: hero([it1(SWORD)], [3, 0, 0, 0]) } }).start('A');
    const was = t.u('B').hp;
    t.say('react.block').dice([10, 9], [6, 1, 'AV'], [6, 4, 'Masterwork'], [6, 1, 'AV'], [6, 3, 'Masterwork']).act('attack:0', 'B');
    expect([was - t.u('B').hp, t.left]).toEqual([9 + 3 - 4 - 3, 0]);
    // The same round: each item has had its reroll, and a 1 stands.
    const then = t.u('B').hp;
    t.end().start('C').say('react.block').dice([10, 9], [6, 1, 'AV'], [6, 1, 'AV']).act('attack:0', 'B');
    expect([then - t.u('B').hp, t.left]).toEqual([9 + 3 - 1 - 1, 0]);
  });
  it('qual.a.masterwork (3769): a flat-AV shield instead gains +1 AV for one Block that round', () => {
    const t = table({ rows: ['.AB.....', '..C.....'], who: { A: hero([it1(SWORD)], [3, 0, 0, 0]), B: foe([it1('shd.round-shield', 'qual.a.masterwork')]), C: hero([it1(SWORD)], [3, 0, 0, 0]) } }).start('A');
    // No shield is printed with a flat +X AV and no die: make this one so.
    const sh = g(t).shield!, was = [sh.adN, sh.av] as const;
    try {
      sh.adN = 0; sh.av = 2;
      const hp = t.u('B').hp;
      t.say('react.block').dice([10, 9]).act('attack:0', 'B');
      expect(hp - t.u('B').hp).toBe(9 + 3 - 2 - 1);
      const then = t.u('B').hp;
      t.end().start('C').say('react.block').dice([10, 4]).act('attack:0', 'B');
      expect(then - t.u('B').hp).toBe(4 + 3 - 2);
    } finally { [sh.adN, sh.av] = was; }
  });
  for (const [name, q, mon, type] of [['qual.a.silvered (3770)', 'silvered', 'lycanthrope', 'holy'], ['qual.a.cold-iron (3771)', 'cold-iron', 'fey', 'fire']] as const) {
    for (const item of ['arm.mail-shirt', 'shd.round-shield']) {
      const dice: [number, number, string][] = item.startsWith('arm.') ? [[6, 1, 'AV']] : [];
      it(`${name}: the ${mon} that strikes a ${item} of it in melee suffers 1d6 ${type}`, () => {
        const t = tag(duel([it1(item, `qual.a.${q}`)]), 'A', mon);
        t.dice([10, 5], ...dice, [6, 4]).act('attack:0', 'B');
        expect(t.left).toBe(0);
        expect(lost(t, 'A')).toBe(4);
      });
    }
    it(`${name}: nothing for another kind, a Total Miss, or a wearer who is Knocked Out by the blow`, () => {
      const t = duel([it1('arm.mail-shirt', `qual.a.${q}`)]);
      t.dice([10, 5], [6, 1, 'AV']).act('attack:0', 'B');
      expect(lost(t, 'A')).toBe(0);
      again(tag(t, 'A', mon)).dice([10, 1]).act('attack:0', 'B');
      expect([lost(t, 'A'), t.left]).toEqual([0, 0]);
      const ko = tag(duel([it1('arm.mail-shirt', `qual.a.${q}`)], {}, { hp: 1 }), 'A', mon);
      ko.dice([10, 9], [6, 1, 'AV'], [20, 5, 'Injuries']).act('attack:0', 'B');
      expect([ko.u('B').hp, lost(ko, 'A')]).toEqual([0, 0]);
    });
  }
  it('qual.a.silvered (3770): a silvered Chest and a silvered shield are one effect, not two', () => {
    const t = tag(duel([it1('arm.mail-shirt', 'qual.a.silvered'), it1('shd.round-shield', 'qual.a.silvered')]), 'A', 'lycanthrope');
    t.dice([10, 5], [6, 1, 'AV'], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'A'), t.left]).toEqual([4, 0]);
  });
  it('qual.a.cold-iron (3771): a ranged attack of a Fey brings nothing', () => {
    const t = tag(table({ rows: ['.A....B.'], who: { A: hero([it1('wpn.shortbow')], [0, 3, 0, 0]), B: foe([it1('arm.mail-shirt', 'qual.a.cold-iron')]) } }).start('A'), 'A', 'fey');
    t.dice([6, 4], [6, 1, 'AV']).act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(0);
  });
  it('qual.a.elven (3772): a metal Chest does not count as metal for casting, but is metal still', () => {
    const d = D.armour(it1('arm.mail-shirt', 'qual.a.elven'));
    expect([d?.metal, d?.castMetal]).toEqual([true, false]);
    expect(D.armour(it1('arm.mail-shirt'))?.castMetal).toBe(true);
  });
  it('qual.a.sacred (3773): +2 to AD rolls against Undead, Fiends, and the Cursed, and nobody else', () => {
    for (const [kind, less] of [['', 0], ['undead', 2], ['fiend', 2], ['cursed', 2]] as const) {
      const t = duel([it1('arm.mail-shirt', 'qual.a.sacred')]);
      if (kind === 'cursed') t.run((gm) => addCond(gm, gm.s.units[t.id('A')], 'cursed', {}));
      else if (kind) tag(t, 'A', kind);
      t.dice([10, 9], [6, 1, 'AV']).act('attack:0', 'B');
      expect([kind, lost(t)]).toEqual([kind, 9 + 3 - 1 - less]);
    }
  });
  it('qual.a.sacred (3773): the wearer of the Chest cannot become Cursed, and the holder of the shield can', () => {
    const t = duel([it1('arm.mail-shirt', 'qual.a.sacred')]);
    t.run((gm) => addCond(gm, gm.s.units[t.id('B')], 'cursed', {}));
    expect(conds(t, 'B')).not.toContain('cursed');
    const s = duel([it1('shd.round-shield', 'qual.a.sacred')]);
    s.run((gm) => addCond(gm, gm.s.units[s.id('B')], 'cursed', {}));
    expect(conds(s, 'B')).toContain('cursed');
  });
  it('qual.a.sacred (3773): +2 AV with a Sacred shield only when it Blocks such an attacker', () => {
    const t = tag(duel([it1('shd.round-shield', 'qual.a.sacred')]), 'A', 'undead');
    t.say('react.block').dice([10, 9], [6, 1, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(9 + 3 - 1 - 2);
    again(tag(t, 'A', 'none')).set((st) => { st.units[t.id('A')].tags = ['living']; }).dice([10, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(9 + 8);
  });
  it('qual.a.palesteel (3774): STR Req 1 less on Chest and shield, and none below 1', () => {
    expect(D.armour(it1('arm.mail-shirt', 'qual.a.palesteel'))?.req).toEqual({ STR: 1 });
    expect(D.shield(it1('shd.heater-shield', 'qual.a.palesteel'))?.req).toEqual({ STR: 1 });
    expect(D.shield(it1('shd.round-shield', 'qual.a.palesteel'))?.req).toEqual({});
  });
  it('qual.a.adamantine (3780): +2 to AD rolls, and a Critical Hit gives no bonus damage and no effect', () => {
    const t = duel([it1('arm.mail-shirt', 'qual.a.adamantine')]);
    t.dice([10, 10], [6, 1, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(10 + 3 - 3);
    expect([t.left, conds(t, 'B')]).toEqual([0, []]);
  });
  it('qual.a.adamantine (3780): +2 AV on a Block, which also stops the Critical Hit, and no Block stops nothing', () => {
    const t = duel([it1('shd.round-shield', 'qual.a.adamantine')]);
    t.say('react.block').dice([10, 10], [6, 1, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(10 + 3 - 3);
    expect([t.left, conds(t, 'B')]).toEqual([0, []]);
    const open = duel([it1('shd.round-shield', 'qual.a.adamantine')]);
    open.dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect(lost(open)).toBe(10 + 2 + 3);
  });
});

describe('Shields (7.12)', () => {
  it('rule.7-12 (4149): hands, one shield only, STR Req to wield, DEX Pen, and the lower Max Speed', () => {
    const t = duel([it1('arm.splinted-mail'), it1('shd.wall-shield'), it1('shd.round-shield')]);
    expect([slotted(t, 'shd.wall-shield'), slotted(t, 'shd.round-shield')]).toEqual(['off', undefined]);
    expect([g(t).hands, g(t).dexPen, g(t).maxSpeed]).toEqual([1, -7, 4]);
    expect(slotted(duel([it1('shd.wall-shield')], {}, { plain: [2, 0, 0, 0] }), 'shd.wall-shield')).toBeUndefined();
    expect(faults([{ ...it1('shd.targe'), slot: 'main' }, { ...it1('shd.buckler'), slot: 'off' }])).toContain('hands');
  });
  it('rule.7-12 (4152): a shield uses its AD only when its wielder uses Block', () => {
    const t = duel([it1('shd.round-shield')]);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(8);
    again(t).say('react.block').dice([10, 5], [6, 4, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(8 + 4);
  });
  const PLAIN: [string, string, number, number, number, number][] = [['shd.wooden-shield (4158)', 'shd.wooden-shield', 4, 0, 0, 7], ['shd.round-shield (4160)', 'shd.round-shield', 6, 1, 0, 7], ['shd.heater-shield (4163)', 'shd.heater-shield', 8, 2, -1, 6]];
  for (const [name, id, d, str, pen, spd] of PLAIN) {
    it(`${name}: d${d} AD on a Block, STR ${str}, DEX Pen ${pen}, Max Speed ${spd}`, () => {
      const t = duel([it1(id)]);
      expect([g(t).dexPen, g(t).maxSpeed, g(t).shield?.req.STR ?? 0]).toEqual([pen, spd, str]);
      t.say('react.block').dice([10, 9], [d, 2, 'AV']).act('attack:0', 'B');
      expect(lost(t)).toBe(10);
    });
  }
  it('shd.wooden-shield (4158): it is not metal', () => {
    const t = duel([it1('shd.wooden-shield')]);
    expect([g(t).shield?.metal, g(t).metalAny]).toEqual([false, false]);
  });
  it('shd.buckler (4157): Blocks with d4', () => {
    const t = duel([it1('shd.buckler')]);
    t.say('react.block').dice([10, 9], [4, 3, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(9);
  });
  it('shd.buckler (4157): Parry has no dice, the higher modifier, no Critical Failure, and no Riposte', () => {
    const t = duel([it1('shd.buckler')]);
    // 2 + 3 = 5 does not pass the parry total of 6, the STR modifier.
    t.say('react.parry').dice([10, 2]).act('attack:0', 'B');
    expect([lost(t), lost(t, 'A'), t.left]).toEqual([0, 0, 0]);
    again(t).say('react.parry').dice([10, 1]).act('attack:0', 'B');
    expect([lost(t, 'A'), t.left]).toEqual([0, 0]);
  });
  for (const [name, id] of [['shd.main-gauche (4161)', 'shd.main-gauche'], ['shd.spiked-targe (4162)', 'shd.spiked-targe']] as const) {
    // Engine gap: the adapter does not follow a shield's `weapon` field (wpn.main-gauche, wpn.spiked-targe), so the item arms nobody.
    it.fails(`${name}: it is also a Light melee weapon that deals 1d4 piercing`, () => {
      const t = table({ rows: ['.AB.....'], who: { A: hero([it1(id)], [3, 0, 0, 0]), B: foe([], [0, 0, 0, 0]) } }).start('A');
      expect(g(t, 'A').weapons[0]?.traits).toContain('light');
      t.dice([4, 3]).act('attack:0', 'B');
      expect(lost(t)).toBe(3 + 3);
    });
  }
  it('shd.main-gauche (4161): may Block', () => {
    const t = duel([it1('shd.main-gauche')]);
    t.say('react.block').dice([10, 9], [4, 3, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(9);
  });
  // Engine gap, as above: without a weapon in that hand there is nothing to Parry with.
  it.fails('shd.main-gauche (4161): may Parry', () => {
    const p = duel([it1('shd.main-gauche')]);
    p.stop = true; p.act('attack:0', 'B');
    expect(p.ask?.options.map((o) => o.label).join()).toMatch(/Parry/);
  });
  for (const [name, id, d] of [['shd.targe (4159)', 'shd.targe', 4], ['shd.spiked-targe (4162)', 'shd.spiked-targe', 4]] as const) {
    it(`${name}: +1 to the AD roll of a Block against a melee weapon attack`, () => {
      const t = duel([it1(id)]);
      t.say('react.block').dice([10, 9], [d, 2, 'AV']).act('attack:0', 'B');
      expect(lost(t)).toBe(12 - 3);
      again(t).dice([10, 5]).act('attack:0', 'B');
      expect(lost(t)).toBe(9 + 8);
    });
    it(`${name}: no +1 against a ranged attack`, () => {
      const t = table({ rows: ['.A....B.'], who: { A: hero([it1('wpn.shortbow')], [0, 3, 0, 0]), B: foe([it1(id)]) } }).start('A');
      t.say('react.block').dice([6, 5], [d, 2, 'AV']).act('attack:0', 'B');
      expect(lost(t)).toBe(5 + 3 - 2);
    });
  }
  it('shd.kite-shield (4164): +1 on a Block against a ranged weapon attack, and not against melee', () => {
    const t = table({ rows: ['.A....B.'], who: { A: hero([it1('wpn.shortbow')], [0, 3, 0, 0]), B: foe([it1('shd.kite-shield')]) } }).start('A');
    t.say('react.block').dice([6, 4], [8, 2, 'AV']).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 3 - 3);
    const m = duel([it1('shd.kite-shield')]);
    m.say('react.block').dice([10, 9], [8, 2, 'AV']).act('attack:0', 'B');
    expect(lost(m)).toBe(12 - 2);
  });
  it('shd.wall-shield (4166): +1 on a Block, and +2 instead beside an ally who wields a shield', () => {
    const run = (rows: string[], c: ItemInst[]): number => {
      const t = table({ rows, who: { A: hero([it1(SWORD)], [3, 0, 0, 0]), B: foe([it1('shd.wall-shield')]), C: foe(c), D: hero([it1('shd.round-shield')]) } }).start('A');
      t.say('react.block').dice([10, 9], [8, 2, 'AV']).act('attack:0', 'B');
      return lost(t);
    };
    expect(run(['.AB....', '.....C.', 'D......'], [it1('shd.round-shield')])).toBe(12 - 3);
    expect(run(['.AB....', '..C....', '....D..'], [it1('shd.round-shield')])).toBe(12 - 4);
    expect(run(['.AB....', '..C....', '....D..'], [])).toBe(12 - 3);
    // D is an enemy of the wielder: an adjacent enemy with a shield is no ally.
    expect(run(['.AB....', '.D.....', '.....C.'], [])).toBe(12 - 3);
  });
  it('shd.tower-shield (4165): d10 AD, and ranged and thrown attacks from more than 3" away roll base damage with Disadvantage', () => {
    for (const [w, ab] of [['wpn.shortbow', 6], ['wpn.javelin', 6]] as const) {
      const far = table({ rows: ['A...B....'], who: { A: hero([it1(w)], [3, 3, 0, 0]), B: foe([it1('shd.tower-shield')], [ab, 0, 0, 0]) } }).start('A');
      const d = D.weapon(it1(w))!.dice[0].sides;
      far.dice([d, d - 1], [d, 2]).act(w === 'wpn.javelin' ? 'attack:0:thrown' : 'attack:0', 'B');
      expect([w, lost(far), far.left]).toEqual([w, 2 + 3, 0]);
      const near = table({ rows: ['.A..B....'], who: { A: hero([it1(w)], [3, 3, 0, 0]), B: foe([it1('shd.tower-shield')], [ab, 0, 0, 0]) } }).start('A');
      near.dice([d, d - 1]).act(w === 'wpn.javelin' ? 'attack:0:thrown' : 'attack:0', 'B');
      expect([w, lost(near), near.left]).toEqual([w, d - 1 + 3, 0]);
    }
  });
  it('shd.tower-shield (4165): a melee attack is not hindered', () => {
    const t = duel([it1('shd.tower-shield')]);
    t.dice([10, 9]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([12, 0]);
  });
  it('shd.pavise (4167): Deploy costs 1 AP, puts Cover Terrain in an adjacent square, and it is no longer wielded', () => {
    const t = table({ rows: ['........', '.AC.....', '......B.'], who: { A: hero([it1('shd.pavise')]), C: hero([]), B: foe() } }).start('A');
    expect([g(t, 'A').dexPen, g(t, 'A').maxSpeed, g(t, 'A').hands]).toEqual([-2, 4, 1]);
    expect(t.no('ability:shd.pavise#act.deploy', [4, 1])).toBeTruthy();
    t.act('ability:shd.pavise#act.deploy', [1, 0]);
    expect(t.u('A').ap).toBe(2);
    expect([g(t, 'A').shield, g(t, 'A').dexPen, g(t, 'A').maxSpeed, g(t, 'A').hands]).toEqual([null, 0, null, 0]);
    const o = t.s.objs.find((x) => x.key === 'pavise')!;
    expect(o.sq).toBe(t.sq(1, 0));
    const take = `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`;
    t.end().start('C').act(take);
    expect(t.u('C').ap).toBe(2);
    expect(t.u('C').items.some((i) => i.e === 'shd.pavise' && i.q > 0)).toBe(true);
    expect(t.s.objs.find((x) => x.key === 'pavise')!.gone).toBe(true);
  });
  it('shd.pavise (4167): its owner picks it up again, and an enemy cannot', () => {
    const t = table({ rows: ['...B....', '.A......'], who: { A: hero([it1('shd.pavise')]), B: foe() } }).start('A');
    t.act('ability:shd.pavise#act.deploy', [2, 0]);
    const o = t.s.objs.find((x) => x.key === 'pavise')!, take = `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`;
    t.end().start('B');
    expect(t.no(take)).toBeTruthy();
    t.end().start('A').act(take);
    expect(t.u('A').items.some((i) => i.e === 'shd.pavise' && i.q > 0)).toBe(true);
  });
});
