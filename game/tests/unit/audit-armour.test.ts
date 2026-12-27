// Independent audit of batch "armour" (7.10 to 7.12). Every expected number is worked out from the manuscript line named in the test.
import { describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { D } from '../../src/engine/data.ts';
import { addCond, gear, speed } from '../../src/engine/unit.ts';
import { check } from '../../src/setup/create.ts';
import { printed } from '../../src/setup/heroes.ts';
import { G2 } from '../../src/engine/space.ts';
import { listPrice, setTables } from '../../src/scenarios/data.ts';
import { ware } from '../../src/scenarios/treasure.ts';
import type { ItemInst } from '../../src/engine/types.ts';

const db = await ready('armour');
C.addRule('fx.audit-armour.burn', 'fx.audit-armour.burn', { mods: [{ q: 'dmgType', v: 'fire' }] });

type Abs = [number, number, number, number];
type One = Record<string, unknown>;
const one = (e: string, qual?: string, plus?: number): ItemInst => ({ e, q: 1, ...(qual ? { qual: [qual] } : {}), ...(plus ? { plus } : {}) });
const man = (items: ItemInst[], ab: Abs = [6, 0, 0, 0], x: One = {}): One => ({ plain: ab, rec: { items }, ...x });
const foe = (items: ItemInst[] = [], ab: Abs = [6, 0, 0, 0], x: One = {}): One => ({ ...man(items, ab, x), side: 1 });
const SWORD = 'wpn.longsword', BOW = 'wpn.shortbow', GLAIVE = 'wpn.glaive';
/** A (Longsword 1d10, STR 3) beside B, who has `items`. */
const duel = (items: ItemInst[], a: One = {}, b: One = {}): Table => table({ rows: ['.AB.....'], who: { A: man([one(SWORD)], [3, 0, 0, 0], a), B: foe(items, [6, 0, 0, 0], b) } }).start('A');
/** A (Shortbow 1d6, DEX 3) five squares from B. */
const shot = (items: ItemInst[]): Table => table({ rows: ['.A....B.'], who: { A: man([one(BOW)], [0, 3, 0, 0]), B: foe(items) } }).start('A');
/** A sweeps B and C with a Glaive (1d10 with Disadvantage, +3). */
const sweep = (b: ItemInst[], c: ItemInst[], x: One = {}): Table => table({ rows: ['..B.....', '.A......', '..C.....'], who: { A: man([one(GLAIVE)], [3, 1, 0, 0]), B: foe(b), C: foe(c, [6, 0, 0, 0], x) } }).start('A');
const lost = (t: Table, w = 'B'): number => t.u(w).hpMax - t.u(w).hp;
const g = (t: Table, w = 'B') => gear(t.s, t.u(w));
const tag = (t: Table, w: string, x: string): Table => t.set((s) => { s.units[t.id(w)].tags.push(x); });
const again = (t: Table): Table => t.end().round().start('A');
const conds = (t: Table, w = 'B'): string[] => t.u(w).cond.map((c) => c.c);
let serial = 0;
/** A program of the unit `by`, about `tgt`, outside any attack. */
const prog = (t: Table, by: string, tgt: string, ops: unknown[]): Table => {
  const p = `fx.audit-armour.p${serial++}`, a = t.id(by), b = t.id(tgt);
  C.addProg(`${p}#do`, p, ops as never);
  return t.run((gm) => gm.push('prog', { c: ctx({ self: a, tgt: b, by: a, own: a, ent: p }), ps: [{ p: `${p}#do`, i: 0 }] }));
};
const hurt = (t: Table, n: number, type: string): Table => prog(t, 'A', 'B', [{ op: 'damage', to: 'tgt', roll: String(n), type }]);
const all = (items: (ItemInst & { slot?: string })[]): string[] => check(db, { ...printed(db, db.heroes.all.find((h) => h.profile !== 'learn')!.id), items } as never).map((f) => f.code);
const faults = (items: (ItemInst & { slot?: string })[]): string[] => all(items).filter((c) => /^(item\.qual|hands)/.test(c));

describe('audit: Chest armour (7.10)', () => {
  // The table of 3719 to 3734: id, line, AD die, STR Req, DEX Pen, Max Speed, metal (7.2, 3392).
  const T: [string, number, number, number, number, number, boolean][] = [
    ['leather-coat', 3720, 2, 0, 0, 7, false], ['gambeson', 3721, 3, 0, -1, 6, false], ['hide-cuirass', 3722, 4, 1, -2, 6, false], ['leather-lamellar', 3723, 4, 2, -1, 6, false],
    ['ring-shirt', 3724, 6, 2, -2, 5, true], ['mail-shirt', 3725, 6, 2, -1, 6, true], ['breastplate', 3726, 6, 3, 0, 6, true], ['steel-scale', 3727, 8, 3, -4, 4, true],
    ['mail-suit', 3728, 8, 4, -2, 4, true], ['brigandine', 3729, 8, 4, -3, 5, true], ['banded-armour', 3730, 8, 4, -2, 5, true], ['splinted-mail', 3731, 10, 5, -5, 4, true],
    ['half-plate', 3732, 10, 5, -4, 4, true], ['full-plate', 3733, 12, 6, -5, 4, true], ['steel-lamellar', 3734, 12, 6, -3, 5, true],
  ];
  for (const [id, line, d, str, pen, max, metal] of T) {
    it(`arm.${id} (${line}): AD against blunt harm that is no attack, none against fire, DEX Pen on a DEX Check and on DEX damage, and the Max Speed cap`, () => {
      const t = duel([one(`arm.${id}`)], {}, { spd: 9, plain: [str, 6, 0, 0] });
      expect([g(t).chest?.req.STR ?? 0, g(t).metalChest]).toEqual([str, metal]);
      t.dice(); hurt(t, 5, 'fire'); expect(lost(t)).toBe(5);
      t.dice([d, 2]); hurt(t, 5, 'blunt'); expect(lost(t)).toBe(5 + 3);
      expect(speed(t.s, t.u('B'))).toBe(2 * max);
      // A DEX Check: 10 + 6 and the penalty.
      t.dice([20, 10]); prog(t, 'B', 'B', [{ op: 'check', who: 'self', ab: 'DEX' }]);
      expect((t.evs('check').at(-1) as unknown as { total: number }).total).toBe(10 + 6 + pen);
      const a = table({ rows: ['.A....B.'], who: { A: man([one(BOW), one(`arm.${id}`)], [6, 6, 0, 0]), B: foe() } }).start('A');
      a.dice([6, 4]).act('attack:0', 'B');
      expect(lost(a)).toBe(4 + 6 + pen);
    });
  }
  it('arm.fur-coat (3719): the +1 AV works against slashing only, Resistant halves ice, and the Max Speed is 7"', () => {
    const t = duel([one('arm.fur-coat')], {}, { spd: 9 });
    hurt(t, 5, 'fire'); expect(lost(t)).toBe(5);
    hurt(t, 5, 'slashing'); expect(lost(t)).toBe(5 + 4);
    hurt(t, 6, 'ice'); expect(lost(t)).toBe(9 + 3);
    expect(speed(t.s, t.u('B'))).toBe(14);
  });
  it('arm.full-plate (3733): in a Sweep the discarded die is lost for the whole shared roll (R-16, D-469), and it is the highest', () => {
    const t = sweep([one('arm.full-plate')], [], { hp: 60, rec: { hpMax: 60 } });
    const was = t.u('C').hp;
    // 10 and 10 with Disadvantage keep 10, then 10 and 4 explode. B: 10 + 4 + 3 - 2. C, without armour: 10 + 4 + 3, as what hinders a shared roll for one target hinders it for all.
    t.dice([10, 10], [10, 10], [10, 10], [10, 4], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(t), was - t.u('C').hp, t.left]).toEqual([15, 17, 0]);
  });
  it('arm.full-plate (3733): a hit that is no Critical Hit loses nothing', () => {
    const t = duel([one('arm.full-plate')]);
    t.dice([10, 9], [12, 1]).act('attack:0', 'B');
    expect(lost(t)).toBe(9 + 3 - 1);
  });
  it('rule.7-10 (3715): two DEX Pens add up on a Check, and STR 1 too low wears nothing', () => {
    const t = duel([one('arm.hide-cuirass'), one('shd.heater-shield')], {}, { plain: [2, 4, 0, 0] });
    t.dice([20, 10]); prog(t, 'B', 'B', [{ op: 'check', who: 'self', ab: 'DEX' }]);
    expect((t.evs('check').at(-1) as unknown as { total: number }).total).toBe(10 + 4 - 3);
    expect(g(duel([one('arm.breastplate')], {}, { plain: [2, 0, 0, 0] })).chest).toBeNull();
  });
});

describe('audit: Item Qualities (7.11)', () => {
  it('rule.7-11 (3738): two qualities on one Chest or shield, and a weapon quality on a Chest are refused', () => {
    expect(faults([{ e: 'arm.mail-shirt', q: 1, qual: ['qual.a.masterwork', 'qual.a.sacred'] }])).toEqual(['item.qualities']);
    expect(faults([{ e: 'shd.targe', q: 1, qual: ['qual.a.masterwork', 'qual.a.sacred'] }])).toEqual(['item.qualities']);
    expect(faults([one('arm.mail-shirt', 'qual.w.masterwork')])).toEqual(['item.quality']);
  });
  it('rule.7-11 (3740): Unarmed Combat cannot have an Item Quality', () => {
    expect(all([one('wpn.unarmed-combat', 'qual.w.silvered')])).not.toEqual(all([one('wpn.unarmed-combat')]));
  });
  // 3398: Silvered, Cold Iron, Palesteel, and Adamantine make an item metal. The others do not.
  const W: [string, number, boolean][] = [['masterwork', 3750, false], ['silvered', 3751, true], ['cold-iron', 3752, true], ['elven', 3753, false], ['sacred', 3754, false], ['palesteel', 3755, true], ['adamantine', 3756, true]];
  for (const [q, line, metal] of W) {
    it(`qual.w.${q} (${line}): a club of it has the rule of the trait, is metal only for a metal quality, and is not magical`, () => {
      const p = D.weapon(one('wpn.club', `qual.w.${q}`))!;
      expect([p.traits.includes(q), p.rules.includes(`mat.${q}`), p.metal, p.magical]).toEqual([true, true, metal, false]);
      expect(D.weapon(one('wpn.club'))!.traits).not.toContain(q);
    });
  }
  it('rule.7-11.weapon-qualities (3746): Elven takes 1 from the DEX Req and Palesteel 1 from the STR Req, and not the other way', () => {
    const req = (q?: string) => { const r = D.weapon(one('wpn.zweihander', q))!.req; return [r.STR ?? 0, r.DEX ?? 0]; };
    expect([req(), req('qual.w.elven'), req('qual.w.palesteel')]).toEqual([[6, 1], [6, 0], [5, 1]]);
  });
  for (let n = 1; n <= 5; n++) {
    it(`qual.w.enchanted-${n} (${3756 + n}): +${n} once on a Critical Hit, and only for the weapon that has it`, () => {
      const t = table({ rows: ['.AB.....'], who: { A: man([one('wpn.shortsword', `qual.w.enchanted-${n}`, n), one('wpn.dagger')], [3, 3, 0, 0]), B: foe([], [0, 0, 0, 0], { hp: 60, rec: { hpMax: 60 } }) } }).start('A');
      const w = g(t, 'A').weapons.map((x) => [x.id, x.plus, x.magical]);
      expect(w).toEqual([['wpn.shortsword', n, true], ['wpn.dagger', 0, false]]);
      const was = t.u('B').hp;
      t.dice([6, 6], [6, 2]).act('attack:0', 'B');
      expect([was - t.u('B').hp, t.left]).toEqual([6 + 2 + 3 + n, 0]);
    });
    it(`qual.a.enchanted-${n} (${3774 + n}): nothing against fire, no metal, and nothing for a Fur Coat, which rolls no AD`, () => {
      const t = duel([one('arm.gambeson', `qual.a.enchanted-${n}`, n)]);
      expect(g(t).metalChest).toBe(false);
      hurt(t, 5, 'fire'); expect(lost(t)).toBe(5);
      t.dice([3, 1]); hurt(t, 9, 'piercing'); expect(lost(t)).toBe(5 + 9 - 1 - n);
      const f = duel([one('arm.fur-coat', `qual.a.enchanted-${n}`, n)]);
      hurt(f, 9, 'piercing'); expect(lost(f)).toBe(8);
    });
  }
  it('rule.7-11.armour-and-shield-qualities (3765): no +X from 1 to 5 fits a shield, and a Masterwork shield is fine', () => {
    for (let n = 1; n <= 5; n++) expect(faults([one('shd.targe', `qual.a.enchanted-${n}`, n)])).toEqual(['item.quality']);
    expect(faults([one('shd.targe', 'qual.a.masterwork')])).toEqual([]);
  });

  it('qual.a.masterwork (3769): a Masterwork Chest does not reroll the die of a plain shield, a new 1 stands, and it is back next round', () => {
    const t = duel([one('arm.mail-shirt', 'qual.a.masterwork'), one('shd.round-shield')], {}, { hp: 60, rec: { items: [one('arm.mail-shirt', 'qual.a.masterwork'), one('shd.round-shield')], hpMax: 60 } });
    let was = t.u('B').hp;
    t.say('react.block').dice([10, 9], [6, 1], [6, 1, 'Masterwork'], [6, 1]).act('attack:0', 'B');
    expect([was - t.u('B').hp, t.left]).toEqual([12 - 1 - 1, 0]);
    was = t.u('B').hp;
    again(t).dice([10, 9], [6, 1], [6, 5, 'Masterwork']).act('attack:0', 'B');
    expect([was - t.u('B').hp, t.left]).toEqual([12 - 5, 0]);
  });
  for (const [q, line, mon, type] of [['silvered', 3770, 'mon.wererat', 'holy'], ['cold-iron', 3771, 'mon.satyr-reveler', 'fire']] as const) {
    it(`qual.a.${q} (${line}): a real ${mon} counts, and a wearer who Blocks everything still answers`, () => {
      const t = table({ rows: ['.WB.....'], who: { W: { m: mon }, B: foe([one('shd.wall-shield', `qual.a.${q}`)], [6, 0, 0, 0], { av: 40 }) } });
      t.free().start('W');
      const d = t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('W'));
      const melee = t.evs('attack').length;
      expect(melee).toBeGreaterThan(0);
      expect(d.length).toBeGreaterThan(0);
      expect(JSON.stringify(d[0])).toContain(type);
      expect(t.u('B').hp).toBe(t.u('B').hpMax);
    });
    it(`qual.a.${q} (${line}): a Sweep at two wearers is answered by both, and a ranged attack by nobody`, () => {
      const kind = q === 'silvered' ? 'lycanthrope' : 'fey', it2 = one('shd.round-shield', `qual.a.${q}`);
      const t = tag(sweep([it2], [it2]), 'A', kind);
      t.dice([10, 5], [10, 5], [6, 4], [6, 3]).act('attack:0', 'B', { opts: ['sweep'] });
      expect([lost(t, 'A'), t.left]).toEqual([7, 0]);
      const r = tag(shot([it2]), 'A', kind);
      r.dice([6, 4]).act('attack:0', 'B');
      expect([lost(r, 'A'), r.left]).toEqual([0, 0]);
    });
    it(`qual.a.${q} (${line}): the armour must be the target's: an ally beside the target answers nothing`, () => {
      const t = tag(table({ rows: ['.AB.....', '..C.....'], who: { A: man([one(SWORD)], [3, 0, 0, 0]), B: foe(), C: foe([one('shd.round-shield', `qual.a.${q}`)]) } }).start('A'), 'A', q === 'silvered' ? 'lycanthrope' : 'fey');
      t.dice([10, 4]).act('attack:0', 'B');
      expect([lost(t, 'A'), t.left]).toEqual([0, 0]);
    });
  }
  it('qual.a.elven (3772): only the restriction on casting goes: STR Req, AD, and metal stay', () => {
    const e = D.armour(one('arm.breastplate', 'qual.a.elven'))!;
    expect([e.req, e.ad, e.metal, e.castMetal]).toEqual([{ STR: 3 }, 6, true, false]);
    expect(faults([one('arm.breastplate', 'qual.a.elven')])).toEqual([]);
    expect(faults([one('arm.hide-cuirass', 'qual.a.elven')])).toEqual(['item.quality']);
  });
  it('qual.a.sacred (3773): a real Undead is met with +2, on the Chest without a Block, and Chest and shield add up in one', () => {
    const t = tag(duel([one('arm.mail-shirt', 'qual.a.sacred'), one('shd.round-shield', 'qual.a.sacred')]), 'A', 'undead');
    // 7.4: AV of two equipped locations stacks. 10 + ... : 9 + 3 - (1 + 2) - (1 + 2).
    t.say('react.block').dice([10, 9], [6, 1], [6, 1]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([6, 0]);
    expect(D.armour(one('arm.gambeson', 'qual.a.sacred'))!.metal).toBe(false);
  });
  it('qual.a.sacred (3773): someone Cursed is met with +2 only while the curse lasts', () => {
    const t = duel([one('arm.mail-shirt', 'qual.a.sacred')]);
    t.run((gm) => addCond(gm, gm.s.units[t.id('A')], 'cursed', {}));
    t.set((s) => { s.units[t.id('A')].cond = []; });
    t.dice([10, 9], [6, 1]).act('attack:0', 'B');
    expect(lost(t)).toBe(11);
  });
  it('qual.a.palesteel (3774): STR 3 wears Mail that needs 4, STR 2 does not, and 1 becomes none', () => {
    const wears = (e: string, str: number): boolean => { const x = g(duel([one(e, 'qual.a.palesteel')], {}, { plain: [str, 0, 0, 0] })); return !!(x.chest ?? x.shield); };
    expect([wears('arm.mail-suit', 3), wears('arm.mail-suit', 2), wears('shd.spiked-targe', 0), wears('shd.tower-shield', 3), wears('shd.tower-shield', 2)]).toEqual([true, false, true, true, false]);
  });
  it('qual.a.adamantine (3780): in a Sweep only the one who Blocks is safe from the Critical Hit', () => {
    const s = one('shd.round-shield', 'qual.a.adamantine'), t = sweep([s], [s]);
    // B: 10 + 3 - (2 + 2). C: 10 + 4 + 3.
    t.say('react.block').dice([10, 10], [10, 10], [10, 4], [6, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(t), lost(t, 'C'), t.left]).toEqual([9, 17, 0]);
  });
  it('qual.a.adamantine (3780): fire damage rolls no AD, so the Critical Hit stands, and AD +2 counts against harm that is no attack', () => {
    const t = duel([one('arm.mail-shirt', 'qual.a.adamantine')], { rules: ['fx.audit-armour.burn'] });
    t.dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([15, 0]);
    const h = duel([one('arm.mail-shirt', 'qual.a.adamantine')]);
    h.dice([6, 1]); hurt(h, 9, 'blunt');
    expect(lost(h)).toBe(6);
  });
  it('qual.a.adamantine (3780): one item changes one Block once: the +2 AV of the quality stands in the place of the +1 of a Targe (3421, 3424)', () => {
    // "If 2 item effects would modify the same ... Reaction ... apply only the single highest bonus", and only AV from different locations stacks.
    const t = duel([one('shd.targe', 'qual.a.adamantine')]);
    t.say('react.block').dice([10, 9], [4, 1]).act('attack:0', 'B');
    expect(lost(t)).toBe(12 - 1 - 2);
  });
});

describe('audit: shields (7.12)', () => {
  // 4157 to 4167: id, line, AD die, STR Req, DEX Pen, Max Speed, and what the shield itself adds to a Block against a sword.
  const T: [string, number, number, number, number, number, number][] = [
    ['buckler', 4157, 4, 0, 0, 7, 0], ['wooden-shield', 4158, 4, 0, 0, 7, 0], ['targe', 4159, 4, 0, 0, 7, 1], ['round-shield', 4160, 6, 1, 0, 7, 0], ['main-gauche', 4161, 4, 0, 0, 7, 0], ['spiked-targe', 4162, 4, 1, 0, 7, 1],
    ['heater-shield', 4163, 8, 2, -1, 6, 0], ['kite-shield', 4164, 8, 2, -1, 6, 0], ['tower-shield', 4165, 10, 4, -3, 4, 0], ['wall-shield', 4166, 8, 3, -2, 5, 1], ['pavise', 4167, 10, 4, -2, 4, 0],
  ];
  for (const [id, line, d, str, pen, max, more] of T) {
    it(`shd.${id} (${line}): the numbers of the table while it is wielded, and a Block for 1 AP`, () => {
      const t = duel([one(`shd.${id}`)], {}, { plain: [str, 0, 0, 0], spd: 9 });
      expect([g(t).shield?.req.STR ?? 0, g(t).dexPen, speed(t.s, t.u('B')) / 2, g(t).shield?.metal]).toEqual([str, pen, max, id !== 'wooden-shield']);
      const ap = t.u('B').ap;
      t.say('react.block').dice([10, 9], [d, 2]).act('attack:0', 'B');
      expect([lost(t), ap - t.u('B').ap, t.left]).toEqual([12 - 2 - more, 1, 0]);
      if (str) expect(g(duel([one(`shd.${id}`)], {}, { plain: [str - 1, 0, 0, 0] })).shield).toBeNull();
    });
  }
  it('rule.7-12 (4151): an armour and a shield with different Max Speeds give the lower one, and a stowed shield nothing', () => {
    const t = duel([one('arm.ring-shirt'), one('shd.kite-shield')], {}, { spd: 9 });
    expect([speed(t.s, t.u('B')) / 2, g(t).dexPen]).toEqual([5, -3]);
    t.set((s) => { for (const i of s.units[t.id('B')].items) if (i.e === 'shd.kite-shield') delete i.slot; });
    expect([g(t).dexPen, g(t).shield]).toEqual([-2, null]);
  });
  it('shd.buckler (4157): the parry total is DEX when it is higher, and one too low fails without a Critical Failure', () => {
    const go = (roll: number): Table => duel([one('shd.buckler'), one('arm.leather-coat')], {}, { plain: [1, 5, 0, 0] }).say('react.parry').dice([10, roll], ...(roll > 2 ? [[2, 2] as [number, number]] : [])).act('attack:0', 'B');
    expect(lost(go(2))).toBe(0);
    // 3 + 3 = 6 beats 5, and the AV of the coat still counts, as it would not after a Critical Failure.
    expect(lost(go(3))).toBe(6 - 2);
  });
  it('shd.targe (4159): in a thrown attack from afar there is no +1, and none against harm that is no attack', () => {
    for (const id of ['shd.targe', 'shd.spiked-targe']) {
      const t = table({ rows: ['.A...B..'], who: { A: man([one('wpn.javelin')], [3, 3, 0, 0]), B: foe([one(id)]) } }).start('A');
      const d = D.weapon(one('wpn.javelin'))!.dice[0].sides;
      t.say('react.block').dice([d, 4], [4, 1]).act('attack:0:thrown', 'B');
      expect([id, lost(t)]).toEqual([id, 4 + 3 - 1]);
      const h = duel([one(id)]).say('react.block').dice([4, 1]);
      hurt(h, 9, 'blunt');
      expect([id, lost(h)]).toEqual([id, 8]);
    }
  });
  it('shd.targe (4159) and shd.kite-shield (4164): the natural attack of a Wild Shape is no weapon for a rule of an item (3221)', () => {
    const t = duel([one('shd.targe')]);
    prog(t, 'A', 'A', [{ op: 'form', to: 'self', of: 'tal.druid.wild-shape.wolf', until: 'adventure' }]);
    // The Wolf bites. A d4 of AD shows 1, so only the +1 of the Targe could make the shield's AV 2.
    t.free().say('react.block').act(legalNat(t), 'B');
    const av = t.evs('av').at(-1) as unknown as { rolls: unknown[]; parts: { why: string; n: number }[] };
    expect(av.rolls).toHaveLength(1);
    expect(av.parts.filter((p) => p.why === 'Targe')).toEqual([]);
  });
  it('shd.kite-shield (4164): a thrown attack is a ranged one (16746), and +1 joins the AD', () => {
    const t = table({ rows: ['.A...B..'], who: { A: man([one('wpn.javelin')], [3, 3, 0, 0]), B: foe([one('shd.kite-shield')]) } }).start('A');
    const d = D.weapon(one('wpn.javelin'))!.dice[0].sides;
    t.say('react.block').dice([d, 4], [8, 1]).act('attack:0:thrown', 'B');
    expect(lost(t)).toBe(4 + 3 - 2);
  });
  it('shd.tower-shield (4165): 3" is not more than 3", a diagonal of 3.5" is, and a Block is not needed', () => {
    const go = (rows: string[], dice: [number, number][]): number[] => { const t = table({ rows, who: { A: man([one(BOW)], [0, 3, 0, 0]), B: foe([one('shd.tower-shield')]) } }).start('A').dice(...dice).act('attack:0', 'B'); return [lost(t), t.left]; };
    expect(go(['A..B....'], [[6, 5]])).toEqual([8, 0]);
    expect(go(['A.......', '...B....'], [[6, 5], [6, 2]])).toEqual([5, 0]);
  });
  it('shd.wall-shield (4166): two allies with shields give +2 still, a Knocked Out one none, and it counts against bows too', () => {
    const go = (hp: number): number => {
      const t = table({ rows: ['.A...C..', '.....B..', '.....D..'], who: { A: man([one(BOW)], [0, 3, 0, 0]), B: foe([one('shd.wall-shield')]), C: foe([one('shd.targe')]), D: foe([one('shd.targe')]) } }).start('A');
      t.set((s) => { for (const w of ['C', 'D']) if (!hp) s.units[t.id(w)].hp = 0; });
      return lost(t.say('react.block').dice([6, 5], [8, 1]).act('attack:0', 'B'));
    };
    expect([go(1), go(0)]).toEqual([8 - 1 - 2, 8 - 1 - 1]);
  });

  const deploy = (qual?: string): Table => table({ rows: ['........', '.AC.....', '....E.B.'], who: { A: man([one('shd.pavise', qual)]), C: man([]), E: man([]), B: foe() } }).start('A');
  const pavise = (t: Table) => t.s.objs.find((x) => x.key === 'pavise')!;
  const takeOf = (t: Table): string => { const o = pavise(t); return `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`; };
  it('shd.pavise (4167): it keeps its Item Quality when it is picked up, and an ally who is not adjacent cannot', () => {
    const t = deploy('qual.a.adamantine').act('ability:shd.pavise#act.deploy', [1, 0]);
    expect(t.no('ability:shd.pavise#act.deploy', [0, 0])).toBeTruthy();
    t.end().start('E'); expect(t.no(takeOf(t))).toBeTruthy();
    t.end().start('C').act(takeOf(t));
    expect(t.u('C').items.find((i) => i.e === 'shd.pavise')?.qual).toEqual(['qual.a.adamantine']);
  });
  it('shd.pavise (4167): it is not put where somebody stands, nor two squares away', () => {
    const t = deploy();
    expect([t.no('ability:shd.pavise#act.deploy', [2, 1]), t.no('ability:shd.pavise#act.deploy', [3, 1])]).toEqual([expect.any(String), expect.any(String)]);
  });
  it('shd.pavise (4167): deployed, it is Cover Terrain (842): it may be entered, and gives its occupant Cover', () => {
    const t = deploy().act('ability:shd.pavise#act.deploy', [1, 0]);
    expect(G2(t.s).type[t.sq(1, 0)]).toBe(1);
    t.move(1, 0);
    expect(t.u('A').sq).toBe(t.sq(1, 0));
    prog(t, 'A', 'B', [{ op: 'cond', to: 'self', c: 'hidden', if: 'cover(self, tgt)' }]);
    expect(conds(t, 'A')).toContain('hidden');
    // Its owner, in its square, may pick it up again.
    expect(t.no(takeOf(t))).toBeNull();
  });
  it('shd.pavise (4167): a Block with it is over once it is deployed', () => {
    const t = duel([one('shd.pavise')]).end().start('B').act('ability:shd.pavise#act.deploy', [3, 0]).end().round().start('A');
    t.say('react.block').dice([10, 5]).act('attack:0', 'B');
    expect(lost(t)).toBe(8);
  });
});
/** The first natural attack of A that is legal now. */
function legalNat(t: Table): string { const u = t.u('A') as unknown as { nat?: string[]; form?: { nat?: string[] } }; const l = [...(u.form?.nat ?? []), ...(u.nat ?? [])].map((n) => `nat:${n}`); return l.find((b) => t.no(b, 'B') === null) ?? l[0]; }

const LUNGE = 'fx.audit-armour.lunge';
C.addRule(LUNGE, LUNGE, { name: 'Lunge', acts: [{ id: 'go', name: 'Lunge', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'attack', who: 'self', at: 'tgt' }] }] });

describe('closing: what was corrected or built after the first audit', () => {
  it('rule.7-11 (3740): no quality of any kind fits Unarmed Combat, and a weapon beside it is not touched', () => {
    for (const q of ['masterwork', 'silvered', 'cold-iron', 'elven', 'sacred', 'palesteel', 'adamantine']) expect([q, faults([one('wpn.unarmed-combat', `qual.w.${q}`)])]).toEqual([q, ['item.quality']]);
    expect(faults([one('wpn.unarmed-combat', 'qual.w.enchanted-2', 2)])).toEqual(['item.quality']);
    expect(faults([one('wpn.unarmed-combat'), one('wpn.club', 'qual.w.silvered')])).toEqual([]);
  });
  it('rule.7-11 (3742): the finished price is the printed one, and an item without one cannot be bought or commissioned at any APL', () => {
    setTables(db.raw as never);
    // 3837: Masterwork Main-Gauche, 10c.
    expect(ware({ e: 'shd.main-gauche', qual: ['qual.a.masterwork'] }, 1).cost).toBe(10);
    const odd = { e: 'shd.wooden-shield', qual: ['qual.a.sacred'] };
    expect(listPrice(odd)).toBeNull();
    for (const apl of [1, 5, 10]) expect(ware(odd, apl)).toMatchObject({ how: null, cost: null, no: expect.any(String) });
  });
  for (const [q, line] of [['palesteel', 3774], ['adamantine', 3780]] as const) {
    it(`qual.a.${q} (${line}): "Metal only" goes by the list of 7.2 for every Chest and shield`, () => {
      // 3395 and 4158: the only Chest items that are not metal are these five, and the only shield is the Wooden Shield.
      const soft = ['arm.fur-coat', 'arm.leather-coat', 'arm.gambeson', 'arm.hide-cuirass', 'arm.leather-lamellar', 'shd.wooden-shield'];
      const hard = ['ring-shirt', 'mail-shirt', 'breastplate', 'steel-scale', 'mail-suit', 'brigandine', 'banded-armour', 'splinted-mail', 'half-plate', 'full-plate', 'steel-lamellar'].map((x) => `arm.${x}`)
        .concat(['buckler', 'targe', 'round-shield', 'main-gauche', 'spiked-targe', 'heater-shield', 'kite-shield', 'tower-shield', 'wall-shield', 'pavise'].map((x) => `shd.${x}`));
      for (const e of soft) expect([e, faults([one(e, `qual.a.${q}`)])]).toEqual([e, ['item.quality']]);
      for (const e of hard) expect([e, faults([one(e, `qual.a.${q}`)])]).toEqual([e, []]);
    });
  }
  it('qual.a.palesteel (3774): only the STR Req changes: AD, DEX Pen, Max Speed, and metal stay', () => {
    const a = D.armour(one('arm.full-plate', 'qual.a.palesteel'))!, s = D.shield(one('shd.tower-shield', 'qual.a.palesteel'))!;
    expect([a.req, a.ad, a.dexPen, a.maxSpeed, a.metal]).toEqual([{ STR: 5 }, 12, -5, 4, true]);
    expect([s.req, s.ad, s.dexPen, s.maxSpeed, s.metal]).toEqual([{ STR: 3 }, 10, -3, 4, true]);
  });
  it('qual.a.adamantine (3780): an Adamantine Main-Gauche guards with a Block, and not with a Parry', () => {
    const mg = [one('shd.main-gauche', 'qual.a.adamantine')];
    // Block: 10 + 3 - (1 + 2), and no exploding die.
    const b = duel(mg, {}, { plain: [0, 3, 0, 0] }).say('react.block').dice([10, 10], [4, 1]).act('attack:0', 'B');
    expect([lost(b), b.left]).toEqual([10, 0]);
    // Parry: 3 + 3 = 6 fails against 10 + 2 + 3, so the Critical Hit stands.
    const p = duel(mg, {}, { plain: [0, 3, 0, 0] }).say('react.parry').dice([10, 10], [10, 2], [4, 3]).act('attack:0', 'B');
    expect([lost(p), p.left]).toEqual([15, 0]);
  });

  // 4161: the Parry of 5.6. A strikes with a Longsword: 1d10 + 3.
  const mg = (roll: number, d4: number[], x: One = {}, more: ItemInst[] = [], ad: [number, number][] = []): Table =>
    duel([one('shd.main-gauche'), ...more], {}, { plain: [0, 3, 0, 0], ...x }).say('react.parry').dice([10, roll], ...d4.map((r) => [4, r] as [number, number]), ...ad).act('attack:0', 'B');
  it('shd.main-gauche (4161): the Parry is 1d4 and DEX, which must equal the total, and it costs 1 AP', () => {
    const even = mg(3, [3]); // 6 against 6
    expect([lost(even), lost(even, 'A'), even.u('B').ap, even.left]).toEqual([0, 0, 2, 0]);
    const short = mg(4, [3]); // 6 against 7
    expect([lost(short), short.left]).toEqual([7, 0]);
  });
  it('shd.main-gauche (4161): Finesse counts DEX in the Parry although STR is higher', () => {
    expect(lost(mg(4, [3], { plain: [5, 1, 0, 0] }))).toBe(7); // 3 + 1 against 7. With STR it would be 8.
  });
  it('shd.main-gauche (4161): a 4 brings a Riposte of the parry total, piercing, and unlike the Buckler a 1 is a Critical Failure', () => {
    const r = mg(5, [4, 2]); // 4 + 2 + 3 = 9 against 8
    expect([lost(r), lost(r, 'A'), r.left]).toEqual([0, 9, 0]);
    expect(JSON.stringify(r.evs('damage').at(-1))).toContain('piercing');
    // 1 + 3 = 4 is no defence, and the AV of the coat is ignored: 2 + 3.
    expect(lost(mg(2, [1], {}, [one('arm.leather-coat')], []))).toBe(5);
  });
  it('shd.main-gauche (4161): both Reactions are offered in melee, no Parry against a bow, and neither from the bag', () => {
    const offered = (t: Table): string => { t.stop = true; t.act('attack:0', 'B'); return t.ask?.options.map((o) => o.label).join() ?? ''; };
    const melee = offered(duel([one('shd.main-gauche')]));
    expect(melee).toMatch(/Block/); expect(melee).toMatch(/Parry/);
    const far = offered(shot([one('shd.main-gauche')]));
    expect(far).toMatch(/Block/); expect(far).not.toMatch(/Parry/);
    const bag = duel([one('shd.main-gauche')]).set((s) => { for (const i of s.units.find((u) => u.side === 1)!.items) delete i.slot; });
    expect(offered(bag)).not.toMatch(/Block|Parry/);
  });
  it('shd.main-gauche (4161): it lends its Parry to no weapon beside it, and is the one shield in one hand', () => {
    const t = mg(3, [3], {}, [one('wpn.club')]);
    expect([lost(t), t.left, g(t).hands, g(t).shield?.id]).toEqual([0, 0, 2, 'shd.main-gauche']);
    expect(faults([{ ...one('shd.main-gauche'), slot: 'main' }, { ...one('shd.buckler'), slot: 'off' }])).toContain('hands');
  });
  it('shd.main-gauche (4161), shd.spiked-targe (4162): a Critical Hit explodes the d4, DEX Pen counts for Finesse alone, and both are melee only', () => {
    for (const [id, ab, total] of [['shd.main-gauche', [1, 4, 0, 0], 4 + 2 + 4 - 2], ['shd.spiked-targe', [2, 5, 0, 0], 4 + 2 + 2]] as [string, Abs, number][]) {
      const t = table({ rows: ['.AB....C'], who: { A: man([one(id), one('arm.hide-cuirass')], [Math.max(1, ab[0]), ab[1], 0, 0]), B: foe([], [0, 0, 0, 0]), C: foe() } }).start('A');
      expect(t.no('attack:0', 'C')).toBeTruthy();
      t.dice([4, 4], [4, 2]).act('attack:0', 'B');
      expect([id, lost(t), t.left]).toEqual([id, total, 0]);
    }
  });
  it('shd.spiked-targe (4162): it cannot Parry, and with another Light weapon both dice are rolled and one is chosen (3590)', () => {
    const t = duel([one('shd.spiked-targe')]); t.stop = true; t.act('attack:0', 'B');
    expect(t.ask?.options.map((o) => o.label).join()).not.toMatch(/Parry/);
    const p = table({ rows: ['.AB.....'], who: { A: man([one('shd.spiked-targe'), one('wpn.dagger')], [3, 0, 0, 0]), B: foe([], [0, 0, 0, 0]) } }).start('A');
    expect(p.no('attack:0+1', 'B')).toBeNull();
  });

  // 3221 took Wild Shape out. What must still count: Monsters (R-131), a Reflex Attack, and an attack that an ability grants.
  it('shd.targe (4159), shd.spiked-targe (4162), shd.kite-shield (4164): a bite and a sling of a Monster still count', () => {
    for (const [id, why, melee] of [['shd.targe', 'Targe', true], ['shd.spiked-targe', 'Spiked Targe', true], ['shd.kite-shield', 'Kite Shield', false]] as const) {
      const run = (m: string, rows: string[]): boolean => { const t = table({ rows, who: { W: { m }, B: foe([one(id)], [6, 0, 0, 0], { hp: 60, rec: { items: [one(id)], hpMax: 60 } }) } }); t.free().say('react.block', 'react.block', 'react.block').start('W'); return t.evs('av').some((e) => (e as unknown as { parts: { why: string }[] }).parts.some((p) => p.why.startsWith(why) && !p.why.includes('AD'))); };
      const near = run('mon.dire-wolf', ['.WB.....']), far = run('mon.forsaken-archer', ['.W....B.']);
      expect([id, near, far]).toEqual([id, melee, !melee]);
    }
  });
  it('shd.spiked-targe (4162): the bite of a Wild Shape gets no +1 (3221)', () => {
    const t = duel([one('shd.spiked-targe')]);
    prog(t, 'A', 'A', [{ op: 'form', to: 'self', of: 'tal.druid.wild-shape.wolf', until: 'adventure' }]);
    t.free().say('react.block').act(legalNat(t), 'B');
    const av = t.evs('av').at(-1) as unknown as { rolls: unknown[]; parts: { why: string }[] };
    expect([av.rolls.length, av.parts.filter((p) => p.why === 'Spiked Targe').length]).toEqual([1, 0]);
  });
  it('shd.targe (4159): an attack that an ability grants is a weapon attack still', () => {
    const t = duel([one('shd.targe')], { rules: [LUNGE] }).say('react.block').dice([10, 9], [4, 1]).act(`ability:${LUNGE}#act.go`, 'B');
    expect([lost(t), t.left]).toEqual([12 - 1 - 1, 0]);
  });
  it('shd.targe (4159), shd.spiked-targe (4162): the +1 is for a Block only: a declined one gives nothing', () => {
    for (const id of ['shd.targe', 'shd.spiked-targe']) expect([id, lost(duel([one(id)]).dice([10, 9]).act('attack:0', 'B'))]).toEqual([id, 12]);
  });
  it('shd.tower-shield (4165): a slinger of the Monsters from afar has Disadvantage, and at 3" it has none', () => {
    const go = (rows: string[]): string => { const t = table({ rows, who: { W: { m: 'mon.goblin' }, B: foe([one('shd.tower-shield')]) } }); t.free(); return JSON.stringify(prog(t, 'W', 'B', [{ op: 'attack', who: 'self', at: 'tgt', how: 'ranged' }]).evs('damage.roll')); };
    expect(go(['.W....B.'])).toMatch(/Tower Shield/);
    expect(go(['.W..B...'])).not.toMatch(/Tower Shield/);
  });
  it('shd.tower-shield (4165): in a Critical Hit only the base dice have Disadvantage, and a shield in the bag does nothing', () => {
    const t = shot([one('shd.tower-shield')]).dice([6, 6], [6, 6], [6, 5]).act('attack:0', 'B');
    expect([lost(t), t.left]).toEqual([6 + 5 + 3, 0]);
    const b = shot([one('shd.tower-shield')]).set((s) => { for (const i of s.units.find((u) => u.side === 1)!.items) delete i.slot; }).dice([6, 4]).act('attack:0', 'B');
    expect([lost(b), b.left]).toEqual([7, 0]);
  });
  it('shd.kite-shield (4164): with no Block a ranged attack meets no +1', () => {
    expect(lost(shot([one('shd.kite-shield')]).dice([6, 4]).act('attack:0', 'B'))).toBe(7);
  });

  const field = (rows = ['........', '.AC..B..', '........']): Table => table({ rows, who: { A: man([one('shd.pavise')]), C: man([], [0, 0, 0, 0]), B: foe([one(BOW)], [0, 3, 0, 0]) } }).start('A');
  const DEPLOY = 'ability:shd.pavise#act.deploy';
  const pav = (t: Table) => t.s.objs.filter((o) => o.key === 'pavise' && !(o as unknown as { gone?: boolean }).gone);
  const takes = (t: Table): string => { const o = pav(t)[0]; return `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`; };
  it('shd.pavise (4167): an enemy may walk through its square (842), and the ground is open again once it is picked up', () => {
    const t = field(['........', '.A...C..', '..B.....']).act(DEPLOY, [2, 1]).end().start('B');
    expect(t.no(takes(t))).toBeTruthy();
    t.move(2, 1).move(2, 0);
    t.end().start('A').act(takes(t));
    expect([G2(t.s).type[t.sq(2, 1)], pav(t).length, t.u('A').ap]).toEqual([0, 0, 1]);
  });
  it('shd.pavise (4167): on Cover Terrain it leaves that terrain as it was', () => {
    const t = field(['.c......', '.AC..B..', '........']);
    const was = G2(t.s).type[t.sq(1, 0)];
    t.act(DEPLOY, [1, 0]).act(takes(t));
    expect([was, G2(t.s).type[t.sq(1, 0)]]).toEqual([1, 1]);
  });
  it('shd.pavise (4167): Cover for its occupant against those who are not adjacent, and not against those who are (842)', () => {
    const cov = (rows: string[], at: [number, number]): boolean => { const t = field(rows).act(DEPLOY, at).move(...at); prog(t, 'A', 'B', [{ op: 'cond', to: 'self', c: 'prone', if: 'cover(self, tgt)' }]); return conds(t, 'A').includes('prone'); };
    expect([cov(['........', '.AC..B..', '........'], [1, 0]), cov(['..B.....', '.AC.....', '........'], [1, 0])]).toEqual([true, false]);
  });
  it('shd.pavise (4167): an ally who picks it up wields it only with STR 4', () => {
    const t = field().act(DEPLOY, [1, 0]).end().start('C');
    t.act(takes(t));
    expect(t.u('C').items.find((i) => i.e === 'shd.pavise')?.slot).toBeUndefined();
    expect(g(t, 'C').shield).toBeNull();
  });
  it('shd.pavise (4167): it needs 1 AP, and a stowed one is not deployed', () => {
    const t = field().set((s) => { s.units[0].ap = 0; });
    expect(t.no(DEPLOY, [1, 0])).toMatch(/AP/);
    const b = field().set((s) => { for (const u of s.units) for (const i of u.items) delete i.slot; });
    let no: string | null; try { no = b.no(DEPLOY, [1, 0]); } catch (e) { no = String(e); }
    expect(no).toBeTruthy();
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('shd.main-gauche (4161, 1445): one Reaction for each attack, Block or Parry and not both, and neither while Prone', () => {
    const t = duel([one('shd.main-gauche')], {}, { plain: [0, 3, 0, 0] }).say('react.block', 'react.parry').dice([10, 5], [4, 3]).act('attack:0', 'B');
    // 5 + 3 - 3 of the shield, and the Parry is never asked.
    expect([lost(t), t.u('B').ap, t.left]).toEqual([5, 2, 0]);
    const p = duel([one('shd.main-gauche')], {}, { plain: [0, 3, 0, 0], cond: { prone: true } }).say('react.block', 'react.parry').free().act('attack:0', 'B');
    expect(p.evs('react')).toHaveLength(0);
  });
});
