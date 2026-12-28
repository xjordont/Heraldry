// Rules oracle, batch rules-6: manuscript lines 1771 to 1996. 0 HP, Wounds, lingering injuries, death, the 20 Injuries, and the 16 conditions.
// Every number is worked out from source/Heraldry_RC529.md. Line numbers are lines of that file.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { C, invariants, legal, ready, table, type Roll, type Table, type Who } from '../kit.ts';
import { conclude } from '../../src/engine/battle.ts';
import { OPS } from '../../src/engine/core.ts';
import { begin, step } from '../../src/engine/index.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged, hasLos, view } from '../../src/engine/space.ts';
import { addCond, heal, speed } from '../../src/engine/unit.ts';
import type { ActSpec, CondName, ItemInst, Mod, Op, Src, State, TargetSpec, Trigger, Uid } from '../../src/engine/types.ts';

/* ---------------------------------------------------------------- the lab */

// Small free abilities that harm, heal, and apply conditions, so that each test shows one rule. Everything here is made for the tests.
const LAB = 'fx.rules-6.lab', DART = 'pow.arcane.arcane-dart', SNARE = 'pow.arcane.arcane-snare', TOUCH = 'pow.divine.healing-touch';
/** Anyone, at any distance, with no need of LOS, so that Hidden and Invisible do not matter. */
const ANY: TargetSpec = { t: 'unit', who: 'any', range: 'global', los: false, unseen: true };
const FOE: TargetSpec = { t: 'unit', who: 'enemy', range: 24 };
const act = (id: string, ops: Op[], target: TargetSpec[] = [ANY], x: Partial<ActSpec> = {}): ActSpec => ({ id, cost: {}, target, do: ops, ...x });
const CONDS: CondName[] = ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened', 'hidden', 'invisible'];
const pass = (id: string, ab: 'STR' | 'DEX' | 'INT' | 'SPI' | 'cast', target: TargetSpec[] = []): ActSpec => act(id, [{ op: 'check', who: 'self', ab, pass: [{ op: 'thp', to: 'self', n: 1 }] }], target);
const LAB_ACTS: ActSpec[] = [
  ...CONDS.map((c) => act(c, [{ op: 'cond', to: 't0', c }])),
  act('psn4', [{ op: 'cond', to: 't0', c: 'poisoned', d: 4 }]), act('psn6', [{ op: 'cond', to: 't0', c: 'poisoned', d: 6 }]),
  act('blindLong', [{ op: 'cond', to: 't0', c: 'blinded', until: 'adventure' }]),
  act('holy1', [{ op: 'damage', to: 't0', roll: '1', type: 'holy' }]), act('holy8', [{ op: 'damage', to: 't0', roll: '8', type: 'holy' }]),
  act('slash1', [{ op: 'damage', to: 't0', roll: '1', type: 'slashing' }]),
  act('twice', [{ op: 'damage', to: 't0', roll: '3', type: 'holy' }, { op: 'damage', to: 't0', roll: '3', type: 'fire' }]),
  act('lose2', [{ op: 'lose', to: 't0', roll: '2' }]),
  act('heal1', [{ op: 'heal', to: 't0', roll: '1' }]), act('heal3', [{ op: 'heal', to: 't0', roll: '3' }]), act('heal30', [{ op: 'heal', to: 't0', roll: '30' }]),
  act('clean', [{ op: 'uncond', to: 't0', c: 'negative' }]), act('cleanAny', [{ op: 'uncond', to: 't0', c: 'any' }]),
  act('cleanStun', [{ op: 'uncond', to: 't0', c: 'stunned' }]), act('uncurse', [{ op: 'uncond', to: 't0', c: 'cursed' }]), act('unbleed', [{ op: 'uncond', to: 't0', c: 'bleeding' }]), act('unpoison', [{ op: 'uncond', to: 't0', c: 'poisoned' }]),
  act('kill', [{ op: 'remove', who: 't0', how: 'dead' }]),
  act('pull', [{ op: 'pull', to: 't0', d: 1 }]), act('shove', [{ op: 'push', to: 't0', d: 2 }]),
  act('look', [{ op: 'note', text: 'seen' }], [FOE]),
  act('zap', [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }], [FOE], { harmful: true }),
  act('burst', [{ op: 'damage', to: 'area', roll: '3', type: 'holy' }], [{ t: 'area', range: 24, shape: { burst: 1 }, hits: 'enemy' }], { harmful: true }),
  pass('STR', 'STR'), pass('DEX', 'DEX'), pass('INT', 'INT'), pass('SPI', 'SPI'), pass('cast', 'cast'), pass('versus', 'STR', [ANY]),
  // Harmful abilities for the Hidden benefit (1898 to 1902).
  act('mine', [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 1 }] }], [FOE], { harmful: true }),
  act('yours', [{ op: 'check', who: 't0', ab: 'STR', pass: [{ op: 'thp', to: 't0', n: 1 }] }], [FOE], { harmful: true }),
  act('both', [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }, { op: 'check', who: 't0', ab: 'STR', pass: [{ op: 'thp', to: 't0', n: 1 }] }], [FOE], { harmful: true }),
];
const rule = (name: string, mods: Mod[], on: Trigger[] = []): string => { const id = `fx.rules-6.${name}`; C.addRule(id, id, { name, mods, on }); return id; };
const R: Record<string, string> = {};
const lent: (() => void)[] = [];
/** Lends the engine a Power that no batch has written yet. The real one is used as soon as it exists. */
const lend = (id: string, target: TargetSpec[], ops: Op[]): void => { if (C.powers.has(id)) return; C.addPower(id, { id, target, do: ops }); lent.push(() => C.powers.delete(id)); };
beforeAll(async () => {
  await ready();
  C.addRule(LAB, LAB, { name: 'Lab', acts: LAB_ACTS });
  for (const n of [-2, 2, 3]) R[`injury${n}`] = rule(`injury${n}`, [{ q: 'custom', v: n, if: "e('k') == 'injury'" }]);
  R.spared = rule('spared', [], [{ at: 'zeroAfter', do: [{ op: 'nowound', to: 'self' }] }]);
  R.tough = rule('tough', [{ q: 'resist', v: 'all' }]); R.proof = rule('proof', [{ q: 'immune', v: 'all' }]);
  R.fireproof = rule('fireproof', [{ q: 'immune', v: 'fire' }]); R.antidote = rule('antidote', [{ q: 'immune', v: 'poison' }]);
  R.max3 = rule('max3', [{ q: 'speedMax', v: 3 }]); R.sees = rule('sees', [{ q: 'seeInvisible' }]); R.upright = rule('upright', [{ q: 'noProne' }]);
  R.hide0 = rule('hide0', [{ q: 'hideDist', v: 0 }]); R.hide3 = rule('hide3', [{ q: 'hideDist', v: 3 }]); R.lamp = rule('lamp', [{ q: 'light', v: 3 }]);
  R.shout = 'fx.rules-6.shout';
  C.addRule(R.shout, R.shout, { name: 'Shout', tags: ['speech'], acts: [act('shout', [{ op: 'thp', to: 'self', n: 1 }], [])] });
  lend(DART, [{ t: 'unit', who: 'enemy', range: 12 }], [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }]);
  lend(SNARE, [{ t: 'unit', who: 'any', range: 12 }], [{ op: 'cond', to: 't0', c: 'immobilized' }]); // 5628
  lend(TOUCH, [{ t: 'unit', who: 'allyOrSelf', range: 1 }], [{ op: 'heal', to: 't0', roll: '1d4 + SPI' }]);
  // Until the Monster AI exists, a Monster that activates does nothing.
  if (!OPS.ai) { OPS.ai = (g) => { g.pop(); }; lent.push(() => delete OPS.ai); }
});
afterAll(() => { for (const f of lent) f(); });

const lab = (id: string): string => `ability:${LAB}#act.${id}`;
const it1 = (e: string): ItemInst => ({ e, q: 1 }) as ItemInst;
/** Longsword in both hands: 1d10 + 3 slashing (3653, 1484). */
const SWORD: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.longsword')] }, rules: [LAB] };
/** Shortbow: 1d6 + 2 piercing, 12" (3693, 1486). */
const BOW: Who = { plain: [0, 2, 0, 0], rec: { items: [it1('wpn.shortbow')] }, rules: [LAB] };
const BARE: Who = { plain: [0, 0, 0, 0], rules: [LAB] };
const foe = (w: Partial<Who> = {}): Who => ({ ...BARE, side: 1, ...w });
const more = (w: Who, ...r: string[]): Who => ({ ...w, rules: [...(w.rules ?? []), ...r] });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const btn = (t: Table, id: string): string | null => { const b = legal.actions(t.s, t.s.ask!.u).find((x) => x.id === id); return b ? b.no ?? null : 'no such button'; };
const inches = (t: Table, who: string): number => speed(t.s, t.u(who)) / 2;
const out = (t: Table, who: string): boolean => t.u(who).at !== 'in';
/** Who acts now does nothing, and stops. */
const turn = (t: Table, who: string): Table => t.start(who).end();
/** Nothing may be rolled from here on unless the test says so. */
const strict = (t: Table): Table => t.dice();
/**
 * B, a bare Hero with 5 HP of 20, is hit by A's Longsword: 5 + 3 = 8 slashing, no AV, so 0 HP. Then the Injuries Roll shows `face`
 * (null: no roll may be made). Unscripted rolls fail.
 */
function fell(face: number | null, b: Partial<Who> = {}, o: { rows?: string[]; who?: Record<string, Who>; more?: Roll[]; ad?: Roll[] } = {}): Table {
  const t = table({ rows: o.rows ?? ['.AB.....'], who: { A: SWORD, B: foe({ hp: 5, ...b }), ...o.who } });
  t.start('A').dice([10, 5], ...(o.ad ?? []), ...(face === null ? [] : [[20, face] as Roll]), ...(o.more ?? [])).act('attack:0', 'B');
  expect(t.left).toBe(0);
  return t;
}
/** A Hero who already has these lingering injuries. */
const hurt = (...n: number[]): NonNullable<Who['rec']> => ({ injuries: n });

/* ------------------------------------------------------------------- 5.8 */

describe('5.8 reduced to 0 HP', () => {
  it('rule.5-8.reduced-to-0-hp (1771): HP cannot fall below 0', () => {
    expect(fell(4).u('B').hp).toBe(0); // 5 - 8 stops at 0
    const t = fell(4);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.5-8.reduced-to-0-hp (1775): Knocked Out, Prone, no Temporary HP, 1 Wound, then the Injuries Roll, in that order', () => {
    const t = fell(4, { thp: 2 }); // 8 - 2 Temporary HP = 6, and 5 HP
    expect([t.u('B').hp, t.u('B').thp, t.u('B').wounds]).toEqual([0, 0, 1]);
    expect(has(t, 'B', 'knockedOut') && has(t, 'B', 'prone')).toBe(true);
    expect(t.u('B').injuries).toEqual([4]);
    const at = (k: string): number => t.ev.findIndex((e) => e.t === k);
    expect(at('ko')).toBeGreaterThanOrEqual(0);
    expect(at('wound')).toBeGreaterThan(at('ko'));
    expect(at('injury')).toBeGreaterThan(at('wound'));
  });
  /** A, with 3 HP, walks away from B, whose Reflex Attack (Disadvantage: the lower of 6 and 5, + 3 = 8) takes the last of it. */
  const own = (face: number, a: Partial<Who> = {}): Table => {
    const t = table({ rows: ['...AB...'], who: { A: { ...BARE, hp: 3, ...a }, B: { ...SWORD, side: 1 } } });
    return t.start('A').say('react.reflex').dice([10, 6], [10, 5], [20, face]).move(0, 0);
  };
  it('rule.5-8.reduced-to-0-hp (1776): the activation ends at once, even if the Injuries Table puts the Hero back on their feet', () => {
    const t = own(16);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(1);
    expect(t.ask?.title).toBe('idle');
    expect(t.u('A').acted).toBe(true);
    expect(t.u('A').acting).toBe(false);
    expect(t.u('A').sq).toBe(t.sq(3, 0)); // resolved before leaving (1669), and no step after it
  });
  it('rule.5-8.reduced-to-0-hp (1776): unspent AP is kept for Reactions', () => {
    const t = own(16); // 3 AP - 1 for the Move
    expect(t.u('A').ap).toBe(2);
    // "Declare Block, Dodge, and Parry before the triggering source rolls any damage dice, pay their costs, then resolve them during Defend and mitigate" (1641).
    t.start('B').say('react.dodge').dice([10, 5], [20, 12]).act('attack:0', 'A'); // 12 + 0 passes
    expect([t.u('A').ap, t.u('A').hp]).toEqual([1, 1]);
  });
  it('rule.5-8.reduced-to-0-hp (1776): Bleeding does not take HP at the end of that activation', () => {
    const t = own(4, { cond: { bleeding: true } });
    expect(t.left).toBe(0);
    expect(t.u('A').wounds).toBe(1); // losing 2 HP while Knocked Out would be a second Wound (1791)
    expect(has(t, 'A', 'bleeding')).toBe(true);
    const c = own(16, { cond: { bleeding: true, cursed: true } }); // Cursed: the 1 HP does not end Bleeding (1878)
    expect([c.u('A').hp, c.u('A').wounds, has(c, 'A', 'bleeding')]).toEqual([1, 1, true]);
  });
  it('rule.5-8.reduced-to-0-hp (1776): Poisoned does not trigger, and remains for the next activation', () => {
    const t = own(16, { cond: { poisoned: 4 } });
    expect([t.u('A').hp, has(t, 'A', 'poisoned')]).toEqual([1, true]);
    t.set((s) => { s.units[t.id('A')].hp = 10; }).round();
    t.start('A').dice([4, 3]).end();
    expect([t.u('A').hp, has(t, 'A', 'poisoned')]).toEqual([7, false]);
  });
  it('rule.5-8.reduced-to-0-hp (1776): effects that last until the end of that activation still end', () => {
    for (const face of [4, 16]) expect(has(own(face, { cond: { weakened: true } }), 'A', 'weakened')).toBe(false);
  });
  it('rule.5-8.reduced-to-0-hp (1778): the third Wound kills at once, with no Injuries Roll', () => {
    const t = fell(null, { rec: { wounds: 2 } });
    expect([t.u('B').wounds, t.u('B').at]).toEqual([3, 'dead']);
    expect(t.u('B').injuries).toEqual([]);
    expect(fell(16, { rec: { wounds: 1 } }).u('B').wounds).toBe(2); // the second one still rolls
  });
  it('rule.5-8.reduced-to-0-hp (1781): modifiers are added together first, then the result is kept from 1 to 20', () => {
    expect(fell(2, more(BARE, R['injury-2'])).u('B').at).toBe('dead'); // 2 - 2 = 0, treated as 1
    expect(fell(19, more(BARE, R.injury2)).u('B').hp).toBe(10); // 21, treated as 20: half of 20
    expect(fell(18, more(BARE, R['injury-2'])).u('B').injuries).toEqual([16]);
    expect(fell(19, more(BARE, R.injury3, R['injury-2'])).u('B').hp).toBe(10); // 19 + 3 - 2 = 20, not 20 - 2 = 18
  });
  it('rule.5-8.reduced-to-0-hp (1781): an Injuries Roll is not a Check, so Luck cannot reroll it (988)', () => {
    const t = fell(16, { luck: 2 });
    expect(t.asked.filter((q) => q.point === 'luck')).toHaveLength(1); // only for the damage roll
    expect(t.evs('check')).toHaveLength(0);
  });
  it('rule.5-8.reduced-to-0-hp (1783): a rule can avoid the Wound and the roll, but never a third Wound or immediate death', () => {
    const t = fell(null, more(BARE, R.spared));
    expect([t.u('B').hp, t.u('B').wounds, t.u('B').injuries.length]).toEqual([0, 0, 0]);
    expect(has(t, 'B', 'knockedOut') && has(t, 'B', 'prone')).toBe(true);
    const third = fell(null, { ...more(BARE, R.spared), rec: { wounds: 2 } });
    expect([third.u('B').wounds, third.u('B').at]).toEqual([3, 'dead']);
    const dead = table({ rows: ['.AB.....'], who: { A: SWORD, B: foe(more(BARE, R.spared)) } });
    dead.start('A').act(lab('kill'), 'B');
    expect(dead.u('B').at).toBe('dead');
  });
  it('rule.5-8.reduced-to-0-hp (1785): HP above 0 ends Knocked Out, and nothing else: Wound, injury, and Prone stay', () => {
    const t = fell(5).act(lab('heal3'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'knockedOut'), has(t, 'B', 'prone')]).toEqual([3, false, true]);
    expect([t.u('B').wounds, t.u('B').injuries]).toEqual([1, [5]]);
  });
  it('rule.5-8.reduced-to-0-hp (1787): a Hireling, a Monster, and a Boss are removed, with no Wound and no Injuries Roll', () => {
    for (const w of [{ hire: 'hire.porter', side: 1 }, { m: 'mon.goblin' }, { m: 'mon.visath-the-white' }] as Who[]) {
      const t = table({ rows: ['.AB.....'], who: { A: SWORD, B: { ...w, hp: 1, av: 0 } } });
      strict(t.start('A')).act(lab('holy1'), 'B');
      expect([out(t, 'B'), t.u('B').wounds, t.u('B').injuries.length]).toEqual([true, 0, 0]);
      expect(has(t, 'B', 'knockedOut')).toBe(false);
    }
  });
});

describe('5.8 damaging a Knocked Out Hero', () => {
  it('rule.5-8.damaging-a-knocked-out-hero (1791): each source that damages them is 1 Wound with no Injuries Roll, and the third kills', () => {
    const t = fell(4); // B has 1 Wound
    // Prone gives a melee attack Advantage (1958), a second attack has Disadvantage (1734): they cancel (537).
    t.dice([10, 2]).act('attack:0', 'B');
    expect([t.u('B').wounds, t.u('B').at, t.u('B').injuries]).toEqual([2, 'in', [4]]);
    t.dice([10, 2]).act('attack:0', 'B');
    expect([t.u('B').wounds, t.u('B').at]).toEqual([3, 'dead']);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1791): HP loss counts too', () => {
    const t = fell(4).act(lab('lose2'), 'B');
    expect(t.u('B').wounds).toBe(2);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1791): once for each source, however many times it deals damage', () => {
    const t = fell(4).act(lab('twice'), 'B'); // 3 holy, then 3 fire, from one ability
    expect(t.u('B').wounds).toBe(2);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1791): a source that fells a Hero and harms them again gives a Wound for each (ruling)', () => {
    // 3 HP, then 3 holy (a fall: Wound 1 and a roll) and 3 fire, from one ability.
    const twice = (...dice: Roll[]): Table => {
      const t = table({ rows: ['.AB.....'], who: { A: BARE, B: foe({ hp: 3 }) } }).start('A').dice(...dice).act(lab('twice'), 'B');
      expect(t.left).toBe(0);
      return t;
    };
    const down = twice([20, 4]); // still Knocked Out: Wound 2, and no second roll
    expect([down.u('B').wounds, down.u('B').injuries]).toEqual([2, [4]]);
    const up = twice([20, 16], [20, 17]); // back at 1 HP: a second fall, with its own Wound and roll (1773)
    expect([up.u('B').wounds, up.u('B').injuries, up.u('B').hp]).toEqual([2, [16, 17], 1]);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1793): a source reduced to 0 damage does nothing', () => {
    const t = fell(4, { av: 1, hp: 5 }); // 8 - 1 = 7
    t.act(lab('slash1'), 'B'); // 1 - 1 AV = 0
    expect(t.u('B').wounds).toBe(1);
  });
});

describe('5.8 Wounds', () => {
  it('rule.5-8.wounds (1797): the maximum is 3, and a Hero who marks the third dies', () => {
    const t = fell(4, { rec: { wounds: 1 } });
    expect([t.u('B').wounds, t.u('B').at]).toEqual([2, 'in']);
    t.act(lab('lose2'), 'B');
    expect([t.u('B').wounds, t.u('B').at]).toEqual([3, 'dead']);
  });
  it('rule.5-8.wounds (1799): a new Hero has 0 Wounds, and a rostered Hero brings theirs into the adventure (1803)', () => {
    const t = table({ rows: ['AB'], who: { A: { hero: 'hero.basic.ironscar' }, B: { ...BARE, rec: { wounds: 2 } } } });
    expect([t.u('A').wounds, t.u('B').wounds]).toEqual([0, 2]);
  });
  it('rule.5-8.wounds (1801): a Wound is not a condition, so a rule that removes conditions leaves it', () => {
    const t = table({ rows: ['A.B'], who: { A: BARE, B: { ...BARE, rec: { wounds: 2 }, cond: { slowed: true } } } });
    t.start('A').act(lab('clean'), 'B').act(lab('cleanAny'), 'B');
    expect([t.u('B').wounds, t.u('B').cond.length]).toEqual([2, 0]);
  });
});

describe('5.8 lingering injuries', () => {
  it('rule.5-8.lingering-injuries (1807): results 3 to 19 linger, and results 2 and 20 do not', () => {
    for (let n = 2; n <= 20; n++) expect([n, fell(n).u('B').injuries]).toEqual([n, n === 2 || n === 20 ? [] : [n]]);
  });
  it('rule.5-8.lingering-injuries (1807): one lasts to the end of the adventure, and a rule that removes conditions leaves it (1856)', () => {
    const t = fell(19).act(lab('clean'), 'B').act(lab('cleanAny'), 'B').end().round();
    turn(t, 'B').round();
    expect([t.u('B').injuries, inches(t, 'B')]).toEqual([[19], 4]);
  });
  it('rule.5-8.lingering-injuries (1809): its modifiers do not apply while the Hero is Knocked Out', () => {
    // Broken Ribs, -1 AV (1841). AV 1 while Knocked Out stops 1 slashing damage. With AV 0 it would be a Wound.
    const t = fell(4, { av: 1, rec: hurt(17) }).act(lab('slash1'), 'B');
    expect(t.u('B').wounds).toBe(1);
    // On their feet, the same 1 damage gets through.
    const u = table({ rows: ['.AB.....'], who: { A: SWORD, B: foe({ av: 1, rec: hurt(17) }) } });
    u.start('A').act(lab('slash1'), 'B');
    expect(u.u('B').hp).toBe(19);
  });
  it('rule.5-8.lingering-injuries (1809): an item that has become illegal is stowed at once for 0 AP', () => {
    const t = fell(5, { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.great-falchion')] } }).act(lab('heal3'), 'B');
    expect(t.u('B').weapons).toHaveLength(0);
    expect(t.u('B').items[0].slot).toBeUndefined();
    expect([t.u('B').items[0].q, t.u('B').ap]).toEqual([1, 3]);
  });
  it('rule.5-8.lingering-injuries (1809): of several Max Speeds or LOS limits, the lowest counts', () => {
    // Ruptured Hamstring sets 4" and the other rule 3". Speed 6".
    const t = table({ rows: ['A'], who: { A: { ...more(BARE, R.max3), spd: 6, rec: hurt(14) } } });
    expect(inches(t, 'A')).toBe(3);
    // Gouged Eye 6" and Split Brow 12": 7" is too far.
    const u = table({ rows: ['A.....BC'], who: { A: { ...BOW, rec: { ...BOW.rec, ...hurt(8, 16) } }, B: foe(), C: foe() } });
    u.set((s) => { stand(s, s.units[u.id('B')], u.sq(6, 1)); stand(s, s.units[u.id('C')], u.sq(7, 0)); }).start('A');
    expect(u.no('attack:0', 'C')).not.toBe(null);
  });
  it('rule.5-8.lingering-injuries (1809): conditions from the table end as conditions do, and the injury stays', () => {
    const t = fell(9).end(); // Prone and Stunned
    turn(t, 'B');
    expect([has(t, 'B', 'stunned'), has(t, 'B', 'prone'), t.u('B').injuries]).toEqual([false, true, [9]]);
    const u = fell(15).act(lab('heal3'), 'B'); // Bleeding ends with HP regained (1862)
    expect([has(u, 'B', 'bleeding'), u.u('B').injuries]).toEqual([false, [15]]);
  });
  it('rule.5-8.lingering-injuries (1811): one they already have is rerolled until a new one comes, ignoring 1, 2, 20, and those they have', () => {
    const t = fell(16, { rec: hurt(16, 9) }, { more: [[20, 1], [20, 20], [20, 9], [20, 2], [20, 16], [20, 17]] });
    expect([...t.u('B').injuries].sort((a, b) => a - b)).toEqual([9, 16, 17]);
    expect(t.u('B').at).toBe('in');
    expect(t.u('B').hp).toBe(1);
  });
  it('rule.5-8.lingering-injuries (1811): 1, 2, and 20 count as rolled when they come first', () => {
    expect(fell(1, { rec: hurt(16) }).u('B').at).toBe('dead');
    expect(fell(20, { rec: hurt(16) }).u('B').hp).toBe(10);
  });
  it('rule.5-8.lingering-injuries (1811): a Hero with all 17 gains no other', () => {
    const all = Array.from({ length: 17 }, (_, i) => i + 3);
    const t = fell(10, { rec: hurt(...all) });
    expect([...t.u('B').injuries].sort((a, b) => a - b)).toEqual(all);
  });
});

describe('5.8 death', () => {
  const dead = (o: { rows?: string[]; who?: Record<string, Who> } = {}): Table => fell(1, {}, { rows: ['.AB.........E'], ...o, who: { ...o.who, E: foe() } }); // E: a second rival, so that the battle goes on
  it('rule.5-8.death (1815): a dead Hero takes no further part, and their space is marked', () => {
    const t = dead();
    expect(t.u('B').at).toBe('dead');
    const sq = t.sq(2, 0);
    expect(t.s.objs.some((o) => !o.gone && o.sq === sq) || t.u('B').fromSq === sq || t.u('B').sq === sq).toBe(true);
    expect(t.no('attack:0', 'B')).not.toBe(null);
    t.act(lab('heal3'), 'A').end().round();
    expect(t.u('B').hp).toBe(0);
  });
  it('rule.5-8.death (1815): the marker does not block movement', () => {
    const wall = '#'.repeat(24), t = dead({ rows: [wall, '.AB.........E'.padEnd(24, '.'), wall] });
    t.free().move(2, 1);
    expect(t.u('A').sq).toBe(t.sq(2, 1));
  });
  it('rule.5-8.death (1815): the marker does not block LOS or give Cover', () => {
    const t = dead({ rows: ['.AB...D......E'], who: { D: foe() } });
    const v = view(t.s, t.u('A'), t.u('D'));
    expect([v.ok, v.cover]).toEqual([true, false]);
  });
  it('rule.5-8.death (1815): a dead Hero cannot be targeted or healed', () => {
    const t = dead();
    expect(t.no(lab('holy1'), 'B')).not.toBe(null);
    expect(t.no(lab('heal30'), 'B')).not.toBe(null);
  });
});

/* ------------------------------------------------------------- the table */

describe('5.8.1 Injuries Table', () => {
  it('rule.5-8-1 (1821): 1 kills, 2 to 8 leave them Knocked Out, 9 to 14 Prone at 1 HP, 15 to 19 standing at 1 HP, and 20 at half', () => {
    for (let n = 1; n <= 20; n++) {
      const t = fell(n), u = t.u('B');
      const want = n === 1 ? ['dead', 0] : n <= 8 ? ['in', 0, true, true] : n <= 14 ? ['in', 1, false, true] : ['in', n === 20 ? 10 : 1, false, false];
      expect([n, u.at, u.hp, ...(n === 1 ? [] : [has(t, 'B', 'knockedOut'), has(t, 'B', 'prone')])]).toEqual([n, ...want]);
      expect(u.wounds).toBe(1);
    }
  });
  it('rule.5-8-1 (1846): Example, a Ranger rolls 16, Split Brow', () => {
    // Thornmere, Ranger (17050): d2 AD shows 1, so 8 - 1 = 7 damage against 5 HP. No Luck left for Determined Resolve.
    const t = table({ rows: ['.AB.....'], who: { A: SWORD, B: { hero: 'hero.basic.thornmere', side: 1, hp: 5, luck: 0 } } });
    t.start('A').dice([10, 5], [2, 1], [20, 16]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect([t.u('B').wounds, t.u('B').hp, has(t, 'B', 'knockedOut'), has(t, 'B', 'prone')]).toEqual([1, 1, false, false]);
    expect(t.u('B').injuries).toEqual([16]);
    const far = (n: number): Table => { const x = table({ rows: ['B'.padEnd(n, '.') + 'A'], who: { A: BARE, B: { hero: 'hero.basic.thornmere', side: 1, rec: hurt(16), rules: [LAB] } } }); return x.start('B'); };
    expect(far(12).no(lab('look'), 'A')).toBe(null);
    expect(far(13).no(lab('look'), 'A')).not.toBe(null);
  });
});

describe('5.8.1 the 20 Injuries', () => {
  it('inj.1 (1825): Decapitated kills at the first Wound', () => {
    const t = fell(1);
    expect([t.u('B').at, t.u('B').wounds]).toEqual(['dead', 1]);
  });

  const artery = (o: Parameters<typeof fell>[2] = {}): Table => fell(2, {}, o);
  it('inj.2 (1826): Severed Artery kills at the end of the following round, and not before', () => {
    const t = strict(artery().end());
    expect([t.u('B').at, t.u('B').hp, has(t, 'B', 'knockedOut')]).toEqual(['in', 0, true]);
    t.round(); // end of the round in which it happened
    expect(t.u('B').at).toBe('in');
    t.round(); // end of the following round
    expect(t.u('B').at).toBe('dead');
    expect(t.u('B').wounds).toBe(1);
  });
  it('inj.2 (1826): 1 HP restored prevents the death', () => {
    const t = artery().act(lab('heal1'), 'B').end().round().round();
    expect([t.u('B').at, t.u('B').hp]).toEqual(['in', 1]);
  });
  const medic = (n = 1): Who => ({ ...BARE, side: 1, rec: { items: [{ ...it1('gear.bandages'), q: n }] } });
  it('inj.2 (1826): an adjacent ally treats it with Bandages, 1 AP, and an INT Check of 12, and the Hero stays Knocked Out', () => {
    const t = artery({ rows: ['.ABC....'], who: { C: medic(2) } }).end();
    t.start('C').dice([20, 12]).act('bandage', 'B');
    expect([t.u('C').ap, t.u('C').items[0].q]).toEqual([2, 1]); // Bandages are expended when used (3400)
    t.end().round().round();
    expect([t.u('B').at, t.u('B').hp, has(t, 'B', 'knockedOut')]).toEqual(['in', 0, true]);
  });
  it('inj.2 (1826): a failed Check, someone too far away, or no Bandages does not save them', () => {
    const t = artery({ rows: ['.ABC....'], who: { C: medic() } }).end();
    t.start('C').dice([20, 11]).act('bandage', 'B').end().round().round();
    expect(t.u('B').at).toBe('dead');
    const far = artery({ rows: ['.AB.C...'], who: { C: medic() } }).end().start('C');
    expect(far.no('bandage', 'B')).not.toBe(null);
    const none = artery({ rows: ['.ABC....'], who: { C: { ...BARE, side: 1 } } }).end().start('C');
    expect(none.no('bandage', 'B')).not.toBe(null);
  });

  const over = (t: Table): Table => t.run((g) => conclude(g, { winner: 0, grade: 'win', why: 'test', coins: [0, 0] }));
  it('inj.3 (1827): Perforated Bowel: -4 Max HP', () => {
    const t = fell(3);
    expect([t.u('B').hp, has(t, 'B', 'knockedOut')]).toEqual([0, true]);
    t.act(lab('heal30'), 'B');
    expect([maxHp(t.s, t.u('B')), t.u('B').hp]).toEqual([16, 16]); // 20 - 4
  });
  it('inj.3 (1827): it kills when the adventure ends, even after healing that is not a Power, a scroll, or a Tier 3 potion', () => {
    const t = fell(3).act(lab('heal3'), 'B').end();
    expect(t.u('B').at).toBe('in');
    over(t);
    expect(t.u('B').at).toBe('dead');
  });
  it('inj.3 (1827): HP from a scroll or a Tier 3 potion prevents that death, and from a Tier 2 potion or an ability it does not', () => {
    for (const [k, tier, at] of [['scroll', 1, 'in'], ['item', 3, 'in'], ['item', 4, 'in'], ['item', 2, 'dead'], ['ability', 3, 'dead']] as const) {
      const t = fell(3).run((g) => { const b = g.s.units[1]; heal(g, b, 5, { by: b.id, src: { id: 9999, k, tier, by: b.id, ent: 'test' } as unknown as Src }); }).end();
      expect(t.u('B').hp).toBe(5); // it heals in any case, until the adventure ends
      const end = over(t).u('B');
      expect([k, tier, end.hp, end.at]).toEqual([k, tier, at === 'in' ? 5 : 0, at]); // "Dies when the adventure ends unless" (1827)
    }
  });
  it('inj.3 (1827): it also kills a Hero who is still Knocked Out when the adventure ends', () => {
    expect(over(fell(3).end()).u('B').at).toBe('dead'); // not a modifier that waits for them to stand (1809)
  });
  it('inj.3 (1827): HP restored by a Power prevents that death', () => {
    const t = fell(3, {}, { rows: ['.ABC....'], who: { C: { hero: 'hero.basic.mossgrave', side: 1, nrg: 5, rec: { powers: [TOUCH], items: [] } } } }).end().free();
    for (let i = 0; i < 6 && t.u('B').hp === 0; i++) { t.start('C'); if (!t.no(`power:${TOUCH}`, 'B')) t.act(`power:${TOUCH}`, 'B'); t.end().round(); }
    expect(t.u('B').hp).toBeGreaterThan(0);
    expect(over(t).u('B').at).toBe('in');
  });
  it('inj.4 (1828): Punctured Lung: each round begins with 2 AP', () => {
    const t = fell(4);
    expect([t.u('B').hp, has(t, 'B', 'knockedOut')]).toEqual([0, true]);
    t.act(lab('heal3'), 'B').end();
    for (let i = 0; i < 2; i++) { t.round(); expect([t.u('B').ap, t.u('A').ap]).toEqual([2, 3]); }
  });

  /** A Hero with that injury makes this Check with 0. Two dice: 15 and 5. With Disadvantage the 5 stays, and it fails. */
  const check = (n: number, ab: string, dice: Roll[]): boolean => {
    const t = table({ rows: ['A'], who: { A: { ...BARE, rec: hurt(n) } } });
    t.start('A').dice(...dice).act(lab(ab));
    expect([n, ab, t.left]).toEqual([n, ab, 0]);
    return t.u('A').thp === 1;
  };
  const TWO: Roll[] = [[20, 15], [20, 5]], ONE: Roll[] = [[20, 15]];
  it('inj.5 (1829): Mangled Arm: 1 Hand of items, no shield', () => {
    const t = fell(5, { rec: { items: [it1('wpn.club'), it1('shd.targe'), it1('wpn.dagger')] } });
    expect(has(t, 'B', 'knockedOut')).toBe(true);
    t.act(lab('heal3'), 'B').end();
    expect([t.u('B').items[0].slot, t.u('B').items[1].slot]).toEqual(['main', undefined]);
    t.start('B');
    for (const g of [{ main: 0, off: 1 }, { off: 1 }, { main: 1 }, { main: 0, off: 2 }]) expect([g, legal.check(t.s, { n: t.s.ask!.n, act: { k: 'gear', ...g } })]).not.toEqual([g, null]);
    expect(legal.check(t.s, { n: t.s.ask!.n, act: { k: 'gear', main: 2 } })).toBe(null);
  });
  it('inj.5 (1829): Mangled Arm: a Versatile weapon goes on in one Hand, with its one-handed die', () => {
    // Longsword (3653): 1d8 in one Hand, 1d10 in two. 5 + 3 = 8.
    const t = table({ rows: ['AB'], who: { A: { ...SWORD, rec: { ...SWORD.rec, ...hurt(5) } }, B: foe() } });
    t.start('A').dice([8, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
  });
  it('inj.5 (1829): Mangled Arm: Disadvantage on STR Checks, and on no other', () => {
    expect(check(5, 'STR', TWO)).toBe(false);
    for (const x of ['DEX', 'INT', 'SPI']) expect(check(5, x, ONE)).toBe(true);
  });
  /** The whole third column is a pit, so that only a Jump gets across. */
  const gap = (a: Partial<Who>): Table => table({ rows: Array.from({ length: 12 }, (_, y) => (y ? '..o' : '.Ao')), who: { A: { ...BARE, ...a } } }).start('A');
  const jumps = (t: Table): boolean => !!legal.path(t.s, t.id('A'), 'walk', t.sq(3, 0));
  it('inj.6 (1830): Fractured Leg: -2" Speed, minimum 1", with no Shift and no Jump', () => {
    const t = (spd: number): Table => table({ rows: ['A'], who: { A: { ...BARE, spd, rec: hurt(6) } } }).start('A');
    expect([5, 3, 2, 1].map((n) => inches(t(n), 'A'))).toEqual([3, 1, 1, 1]);
    expect(btn(t(5), 'shift')).not.toBe(null);
    expect(btn(t(5), 'move')).toBe(null);
    expect([jumps(gap({ spd: 7 })), jumps(gap({ spd: 7, rec: hurt(6) }))]).toEqual([true, false]); // 4" for the Jump (1312)
  });
  it('inj.6 (1830): Fractured Leg: Disadvantage on DEX Checks, Dodge included, and on no other', () => {
    expect(fell(6).u('B').hp).toBe(0);
    expect(check(6, 'DEX', TWO)).toBe(false);
    for (const x of ['STR', 'INT', 'SPI']) expect(check(6, x, ONE)).toBe(true);
    const t = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ rec: hurt(6) }) } });
    t.start('A').say('react.dodge').dice([10, 5], [20, 15], [20, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
  });
  it('inj.7 (1831): Cracked Skull: Disadvantage on INT, SPI, and Casting Checks, and on no other', () => {
    expect(fell(7).u('B').hp).toBe(0);
    for (const x of ['INT', 'SPI', 'cast']) expect([x, check(7, x, TWO)]).toEqual([x, false]);
    for (const x of ['STR', 'DEX']) expect([x, check(7, x, ONE)]).toEqual([x, true]);
  });
  it('inj.8 (1832): Gouged Eye: LOS 6", and Disadvantage on ranged attack damage rolls', () => {
    const shot = (n: number): Table => table({ rows: ['A'.padEnd(n, '.') + 'B'], who: { A: { ...BOW, rec: { ...BOW.rec, ...hurt(8) } }, B: foe() } }).start('A');
    expect(shot(7).no('attack:0', 'B')).not.toBe(null);
    const t = shot(6).dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 15]); // 3 + 2
  });
  it('inj.8 (1832): Gouged Eye: a melee attack is not affected', () => {
    const t = table({ rows: ['AB'], who: { A: { ...SWORD, rec: { ...SWORD.rec, ...hurt(8) } }, B: foe() } });
    t.start('A').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
  });
  /** B stands Hidden behind an Impassable obstacle that gives Cover (849), 4" from A. */
  const spot = (n: number, dice: Roll[]): boolean => {
    const t = table({ rows: ['A..iB'], who: { A: { ...BARE, rec: hurt(n) }, B: foe({ hidden: true }) } });
    t.start('A').dice(...dice).act('spot', 'B');
    expect([n, t.left]).toEqual([n, 0]);
    return !has(t, 'B', 'hidden');
  };
  it('inj.8 (1832): Gouged Eye: Disadvantage on Spot Checks', () => {
    expect(spot(8, TWO)).toBe(false);
    expect(spot(16, ONE)).toBe(true); // another injury: one die
    expect(check(8, 'INT', ONE)).toBe(true); // only for Spot
  });
  it('inj.9 (1833): Ruptured Eardrum: 1 HP, Prone, and Stunned until the end of their next activation', () => {
    const t = fell(9);
    expect([t.u('B').hp, has(t, 'B', 'prone'), has(t, 'B', 'stunned'), has(t, 'B', 'knockedOut')]).toEqual([1, true, true, false]);
    t.end();
    expect(turn(t, 'B').u('B').ap).toBe(3); // no AP can be spent (1988)
    expect(has(t, 'B', 'stunned')).toBe(false);
  });
  it('inj.9 (1833): Ruptured Eardrum: Disadvantage on Spot Checks and Dodge, and on no other DEX Check', () => {
    expect(spot(9, TWO)).toBe(false);
    expect(check(9, 'DEX', ONE)).toBe(true);
    const t = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ rec: hurt(9) }) } });
    t.start('A').say('react.dodge').dice([10, 5], [20, 15], [20, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
  });
  it('inj.10 (1834): Concussion: 1 HP, Prone, and no Reactions', () => {
    const t = fell(10);
    expect([t.u('B').hp, has(t, 'B', 'prone')]).toEqual([1, true]);
    const u = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ rec: hurt(10) }) } });
    u.start('A').say('react.dodge').dice([10, 5]).act('attack:0', 'B');
    expect([u.asked.filter((q) => q.point === 'react').length, u.u('B').hp, u.u('B').ap]).toEqual([0, 12, 3]);
  });
  it('inj.11 (1835): Shattered Collarbone: 1 HP, Prone, and Disadvantage on every weapon attack damage roll', () => {
    expect(fell(11).u('B').hp).toBe(1);
    const t = table({ rows: ['AB'], who: { A: { ...SWORD, rec: { ...SWORD.rec, ...hurt(11) } }, B: foe() } });
    t.start('A').dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    const u = table({ rows: ['A...B'], who: { A: { ...BOW, rec: { ...BOW.rec, ...hurt(11) } }, B: foe() } });
    u.start('A').dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 15]);
  });
  it('inj.12 (1836): Crushed Hand: the highest face is no Critical Hit, does not explode, and has no rider', () => {
    expect(fell(12).u('B').hp).toBe(1);
    const t = table({ rows: ['AB'], who: { A: { ...SWORD, rec: { ...SWORD.rec, ...hurt(12) } }, B: foe() } });
    t.start('A').dice([10, 10]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([0, 7, false]); // 10 + 3
    expect(t.evs('crit')).toHaveLength(0);
  });
  it('inj.13 (1837): Crushed Windpipe: -3 Max NRG, minimum 0', () => {
    // A Druid of Level 1 has Level + 2 x SPI: 5 with SPI 2, and 1 with SPI 0. The current NRG cannot stay above a new maximum (2094).
    const cast = (spi: number, nrg: number): Table => fell(13, { plain: [0, 0, 0, spi], nrg, rec: { cls: 'cls.druid' } });
    const t = cast(2, 5);
    expect(t.u('B').hp).toBe(1);
    expect([maxNrg(t.s, t.u('B')), t.u('B').nrg]).toEqual([2, 2]);
    const u = cast(0, 1);
    expect([maxNrg(u.s, u.u('B')), u.u('B').nrg]).toEqual([0, 0]);
  });
  it('inj.13 (1837): Crushed Windpipe: 1 weapon attack in each activation, and two Light weapons are one attack', () => {
    const t = table({ rows: ['AB'], who: { A: { ...BARE, rec: { items: [it1('wpn.dagger'), it1('wpn.dagger')], ...hurt(13) } }, B: foe() } });
    t.start('A').dice([4, 2], [4, 3]).act('attack:0+1', 'B');
    expect(t.no('attack:0', 'B')).not.toBe(null);
    t.free().end().round().start('A');
    expect(t.no('attack:0', 'B')).toBe(null);
  });
  it('inj.13 (1837): Crushed Windpipe: a Reflex Attack outside their activation is still allowed', () => {
    const t = table({ rows: ['.AB'], who: { A: { ...SWORD, rec: { ...SWORD.rec, ...hurt(13) } }, B: foe() } });
    t.start('A').dice([10, 5]).act('attack:0', 'B').free().end();
    t.start('B').say('react.reflex').dice([10, 4], [10, 6]).move(2, 4);
    expect([t.left, t.u('B').hp]).toEqual([0, 5]); // 20 - 8 - (4 + 3)
  });
  it('inj.14 (1838): Ruptured Hamstring: Max Speed 4", which never raises a lower Speed, and no Jump', () => {
    const t = fell(14);
    expect([t.u('B').hp, has(t, 'B', 'prone')]).toEqual([1, true]);
    const s = (spd: number): number => inches(table({ rows: ['A'], who: { A: { ...BARE, spd, rec: hurt(14) } } }), 'A');
    expect([7, 5, 4, 3].map(s)).toEqual([4, 4, 4, 3]);
    expect([jumps(gap({ spd: 4 })), jumps(gap({ spd: 7, rec: hurt(14) }))]).toEqual([true, false]);
    expect(btn(gap({ rec: hurt(14) }), 'shift')).toBe(null); // unlike Fractured Leg
  });
  it('inj.14 (1838): Ruptured Hamstring: Stand costs 2 AP', () => {
    const t = table({ rows: ['A'], who: { A: { ...BARE, rec: hurt(14), cond: { prone: true } } } }).start('A').act('stand');
    expect([t.u('A').ap, has(t, 'A', 'prone')]).toEqual([1, false]);
    const u = table({ rows: ['A'], who: { A: { ...BARE, ap: 1, rec: hurt(14), cond: { prone: true } } } }).start('A');
    expect(btn(u, 'stand')).not.toBe(null);
  });
  it('inj.15 (1839): Lacerated: 1 HP, standing, Bleeding, and -2 Max HP', () => {
    const t = fell(15);
    expect([t.u('B').hp, has(t, 'B', 'prone'), has(t, 'B', 'bleeding')]).toEqual([1, false, true]);
    t.act(lab('heal30'), 'B');
    expect([maxHp(t.s, t.u('B')), t.u('B').hp]).toEqual([18, 18]);
  });
  it('inj.15 (1839): Lacerated: untreated, the Bleeding takes the last HP at the end of their activation', () => {
    const t = fell(15).end();
    t.start('B').dice([20, 16]).end(); // 1 - 2 = 0: a second Wound and a second roll
    expect([t.left, t.u('B').wounds, t.u('B').hp, t.u('B').injuries]).toEqual([0, 2, 1, [15, 16]]);
  });
  it('inj.16 (1840): Split Brow: 1 HP, standing, and LOS 12"', () => {
    const t = fell(16);
    expect([t.u('B').hp, has(t, 'B', 'prone')]).toEqual([1, false]);
    const bow: Who = { plain: [2, 3, 0, 0], rec: { items: [it1('wpn.longbow')], ...hurt(16) } }; // 18" (3694)
    const shot = (n: number): string | null => table({ rows: ['A'.padEnd(n, '.') + 'B'], who: { A: bow, B: foe() } }).start('A').no('attack:0', 'B');
    expect(shot(12)).toBe(null);
    expect(shot(13)).not.toBe(null);
  });
  it('inj.17 (1841): Broken Ribs: 1 HP, standing, -1 AV with a minimum of 0, and no Push', () => {
    const f = fell(17);
    expect([f.u('B').hp, has(f, 'B', 'prone')]).toEqual([1, false]);
    const left = (b: Partial<Who>, ad: Roll[] = []): number => {
      const t = table({ rows: ['.AB'], who: { A: SWORD, B: foe(b) } });
      t.start('A').dice([10, 5], ...ad).act('attack:0', 'B');
      expect(t.left).toBe(0);
      return t.u('B').hp;
    };
    expect(left({ av: 3, rec: hurt(17) })).toBe(14); // 8 - 2
    expect(left({ rec: hurt(17) })).toBe(12); // 8 - 0, not 9
    expect(left({ rec: { items: [it1('arm.gambeson')], ...hurt(17) } }, [[3, 3]])).toBe(14); // d3 shows 3, less 1
    const t = table({ rows: ['AB'], who: { A: { ...BARE, rec: hurt(17) }, B: foe() } }).start('A');
    expect(t.no('push', 'B')).not.toBe(null);
    expect(btn(t, 'push')).not.toBe(null);
  });
  it('inj.18 (1842): Slashed Wrist: -1 damage with melee and Thrown weapon attacks, and none with a bow', () => {
    const f = fell(18);
    expect([f.u('B').hp, has(f, 'B', 'prone')]).toEqual([1, false]);
    const dealt = (w: Who, rows: string, b: string, dice: Roll[]): number => {
      const t = table({ rows: [rows], who: { A: { ...w, rec: { ...w.rec, ...hurt(18) } }, B: foe() } });
      t.start('A').dice(...dice).act(b, 'B');
      expect(t.left).toBe(0);
      return 20 - t.u('B').hp;
    };
    expect(dealt(SWORD, 'AB', 'attack:0', [[10, 5]])).toBe(7); // 5 + 3 - 1
    expect(dealt({ plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')] } }, 'A..B', 'attack:0:thrown', [[6, 4]])).toBe(6); // 4 + 3 - 1
    expect(dealt(BOW, 'A...B', 'attack:0', [[6, 4]])).toBe(6); // 4 + 2
  });
  it('inj.19 (1843): Pierced Thigh: 1 HP, standing, and -1" Speed with a minimum of 1"', () => {
    const f = fell(19);
    expect([f.u('B').hp, has(f, 'B', 'prone')]).toEqual([1, false]);
    expect([6, 5, 2, 1].map((spd) => inches(table({ rows: ['A'], who: { A: { ...BARE, spd, rec: hurt(19) } } }), 'A'))).toEqual([5, 4, 1, 1]);
  });
  it('inj.20 (1844): Adrenaline Surge: half Max HP, rounded down, minimum 1, and standing', () => {
    const t = fell(20, { rec: { hpMax: 21 } });
    expect([t.u('B').hp, has(t, 'B', 'prone'), has(t, 'B', 'knockedOut'), t.u('B').wounds]).toEqual([10, false, false, 1]);
    expect(fell(20, { hp: 1, rec: { hpMax: 1 } }).u('B').hp).toBe(1);
  });
  it('inj.20 (1844): Adrenaline Surge: +1 AP at the start of the next activation, once', () => {
    const t = fell(20);
    expect(t.u('B').ap).toBe(3);
    t.end().start('B');
    expect(t.u('B').ap).toBe(4);
    t.end().round().start('B');
    expect(t.u('B').ap).toBe(3);
  });
});

/* ------------------------------------------------------------------- 5.9 */

describe('5.9 conditions in general', () => {
  const pair = (a: Partial<Who> = {}, b: Partial<Who> = {}, o: Record<string, Who> = {}, row = 'A...B...C.D'): Table => table({ rows: [row], who: { A: { ...BARE, ...a }, B: foe(b), ...o } });
  const inst = (t: Table, c: CondName) => t.u('B').cond.filter((x) => x.c === c);
  it('rule.5-9 (1850): a second copy does not stack, and the longer duration stays, whichever came first', () => {
    for (const order of [['blindLong', 'blinded'], ['blinded', 'blindLong']]) {
      const t = pair().start('A');
      for (const x of order) t.act(lab(x), 'B');
      expect(inst(t, 'blinded')).toHaveLength(1);
      t.end();
      turn(t, 'B');
      expect([order, has(t, 'B', 'blinded')]).toEqual([order, true]); // to the end of the adventure, not of the activation
    }
  });
  it('rule.5-9 (1850): of two numbers, the higher stays', () => {
    for (const order of [['psn4', 'psn6'], ['psn6', 'psn4']]) {
      const t = pair().start('A');
      for (const x of order) t.act(lab(x), 'B');
      expect(inst(t, 'poisoned').map((x) => x.d)).toEqual([6]);
    }
  });
  it('rule.5-9 (1850): with nothing to choose between them, the existing one stays', () => {
    const t = pair({}, {}, { C: BARE });
    t.start('A').act(lab('frightened'), 'B').end();
    t.start('C').act(lab('frightened'), 'B');
    expect(inst(t, 'frightened')).toHaveLength(1);
    // Still of A alone: B may walk toward C, and not toward A.
    t.end().start('B');
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(5, 0))).not.toBe(null);
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(3, 0))).toBe(null);
  });

  /** Round 1: A (an enemy) applies `c` to B, whose activation ends it. */
  const ended = (c: CondName, o: Record<string, Who> = {}): Table => { const t = pair({}, {}, o); t.start('A').act(lab(c), 'B').end(); turn(t, 'B'); expect(has(t, 'B', c)).toBe(false); return t; };
  it('rule.5-9 (1852): after an enemy condition ends, B is Immune to it until the end of the next activation', () => {
    for (const c of ['stunned', 'slowed', 'blinded', 'weakened', 'frightened', 'immobilized', 'silenced', 'sleeping'] as CondName[]) {
      const t = ended(c).round();
      t.start('A').act(lab(c), 'B').end();
      expect([c, has(t, 'B', c)]).toEqual([c, false]);
      turn(t, 'B').round(); // the next activation has ended: the immunity with it
      t.start('A').act(lab(c), 'B');
      expect([c, has(t, 'B', c)]).toEqual([c, true]);
    }
  });
  it('rule.5-9 (1852): in the same round too, from any enemy', () => {
    const t = ended('stunned', { C: BARE });
    t.start('C').act(lab('stunned'), 'B');
    expect(has(t, 'B', 'stunned')).toBe(false);
  });
  it('rule.5-9 (1852): only to the condition of that name', () => {
    const t = ended('stunned').round();
    t.start('A').act(lab('slowed'), 'B');
    expect(has(t, 'B', 'slowed')).toBe(true);
  });
  it('rule.5-9 (1852): a condition removed early is followed by the immunity as well', () => {
    const t = pair({}, {}, { C: { ...BARE, side: 1 }, D: BARE });
    t.start('A').act(lab('stunned'), 'B').end();
    t.start('C').act(lab('cleanStun'), 'B').end();
    t.start('D').act(lab('stunned'), 'B').end();
    expect(has(t, 'B', 'stunned')).toBe(false);
    turn(t, 'B').round();
    t.start('A').act(lab('stunned'), 'B');
    expect(has(t, 'B', 'stunned')).toBe(true);
  });
  it('rule.5-9 (1852): it never prevents a condition that they apply to themselves, or that an ally applies', () => {
    const t = ended('slowed').round();
    t.start('B').act(lab('slowed'), 'B');
    expect(has(t, 'B', 'slowed')).toBe(true);
    const u = ended('slowed', { C: { ...BARE, side: 1 } }).round(); // "Immune ... from enemy effects"
    u.start('C').act(lab('slowed'), 'B');
    expect(has(u, 'B', 'slowed')).toBe(true);
  });
  it('rule.5-9 (1852): a condition from themselves, an ally, or no enemy leaves no immunity', () => {
    const t = pair({}, {}, { C: { ...BARE, side: 1 } });
    t.start('C').act(lab('slowed'), 'B').act(lab('weakened'), 'C').end();
    turn(t, 'B').run((g) => { addCond(g, g.s.units[t.id('B')], 'blinded'); });
    t.round();
    turn(t, 'B').start('A');
    for (const c of ['slowed', 'blinded'] as CondName[]) { t.act(lab(c), 'B'); expect([c, has(t, 'B', c)]).toEqual([c, true]); }
  });
  it('rule.5-9 (1852): never for Hidden, Invisible, Prone, or Knocked Out', () => {
    const t = pair({}, { hp: 20 });
    t.start('A').act(lab('prone'), 'B').end();
    t.start('B').act('stand').end().round();
    t.start('A').act(lab('prone'), 'B');
    expect(has(t, 'B', 'prone')).toBe(true);
    const u = fell(16).free().act(lab('holy8'), 'B'); // Knocked Out twice in one activation
    expect(u.u('B').wounds).toBe(2);
  });
  it('rule.5-9 (1852): Monsters gain it too', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: { m: 'mon.goblin' } } });
    t.start('A').act(lab('stunned'), 'B').act(lab('cleanStun'), 'B').end().round();
    t.start('A').act(lab('stunned'), 'B');
    expect(has(t, 'B', 'stunned')).toBe(false);
  });
  it('rule.5-9 (1854): no condition ends without a rule: Bleeding, Burning, Cursed, Prone, and Invisible outlast rounds and activations', () => {
    const t = pair({}, { cond: { bleeding: true, burning: true, cursed: true, prone: true, invisible: true } });
    for (let i = 0; i < 2; i++) turn(t, 'B').round();
    expect(t.u('B').cond.map((x) => x.c).sort()).toEqual(['bleeding', 'burning', 'cursed', 'invisible', 'prone']);
    expect(t.u('B').hp).toBe(14); // 2 x 2 HP lost + 2 x 1 fire
  });
  it('rule.5-9 (1854): "next activation" is the one after, for a condition gained during an activation', () => {
    const t = pair().start('B').act(lab('weakened'), 'B').end();
    expect(has(t, 'B', 'weakened')).toBe(true);
    t.round();
    expect(turn(t, 'B').u('B').cond).toEqual([]);
  });
  it('rule.5-9 (1856): the 13 negative conditions, and not Hidden, Invisible, Knocked Out, Wounds, or injuries', () => {
    const all = Object.fromEntries(CONDS.map((c) => [c, true])) as Partial<Record<CondName, true>>;
    const t = table({ rows: ['A.B'], who: { A: BARE, B: { ...BARE, cond: { ...all, poisoned: 4 }, rec: { wounds: 1, injuries: [19] } } } });
    expect(t.u('B').cond).toHaveLength(15);
    t.start('A').act(lab('clean'), 'B');
    expect(t.u('B').cond.map((x) => x.c).sort()).toEqual(['hidden', 'invisible']);
    expect([t.u('B').wounds, t.u('B').injuries]).toEqual([1, [19]]);
    const k = fell(4).act(lab('clean'), 'B');
    expect([has(k, 'B', 'knockedOut'), k.u('B').hp]).toEqual([true, 0]);
  });
});

/** A applies the condition after B has activated. It must last through the end of the round, and through B's next activation (see each entry). */
function lasts(c: CondName): void {
  const t = table({ rows: ['A...B'], who: { A: BARE, B: foe() } });
  turn(t, 'B').start('A').act(lab(c), 'B').end();
  expect([c, has(t, 'B', c)]).toEqual([c, true]);
  t.round();
  expect([c, 'next round', has(t, 'B', c)]).toEqual([c, 'next round', true]);
  t.start('B');
  if (c !== 'stunned' && c !== 'sleeping') expect([c, 'acting', has(t, 'B', c)]).toEqual([c, 'acting', true]);
  t.end();
  expect([c, 'after', has(t, 'B', c)]).toEqual([c, 'after', false]);
}
/** A rule that removes the condition ends it at once. */
function removed(c: CondName): void {
  const t = table({ rows: ['A...B'], who: { A: BARE, B: foe() } }).start('A').act(lab(c), 'B');
  expect(has(t, 'B', c)).toBe(true);
  expect([c, has(t.act(lab('clean'), 'B'), 'B', c)]).toEqual([c, false]);
}

describe('5.9 Bleeding', () => {
  const one = (b: Partial<Who> = {}): Table => table({ rows: ['A...B'], who: { A: BARE, B: foe({ cond: { bleeding: true }, ...b }) } });
  it('cond.bleeding (1860): 2 HP lost at the end of each of their activations, and not at the end of the round', () => {
    const t = one().round();
    expect(t.u('B').hp).toBe(20);
    turn(t, 'B');
    expect(t.u('B').hp).toBe(18);
    turn(t.round(), 'B');
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([16, true]);
    turn(t, 'A');
    expect(t.u('B').hp).toBe(16);
  });
  it('cond.bleeding (1860): AV, AD, Resistance, and Immune do not reduce it', () => {
    const t = strict(one({ av: 5, ...more(BARE, R.tough, R.proof), rec: { items: [it1('arm.gambeson')] } }));
    expect(turn(t, 'B').u('B').hp).toBe(18);
  });
  it('cond.bleeding (1862): ends when they regain HP', () => {
    const t = one({ hp: 10 }).start('A').act(lab('heal1'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([11, false]);
  });
  it('cond.bleeding (1862): ends when a rule removes it', () => { removed('bleeding'); });
  it('cond.bleeding (1862): ends with successful Bandages, an INT Check for 1 AP (4648), and not with a failure', () => {
    for (const [face, gone] of [[12, true], [11, false]] as const) {
      const t = table({ rows: ['BC'], who: { B: { ...BARE, cond: { bleeding: true } }, C: { ...BARE, rec: { items: [it1('gear.bandages')] } } } });
      t.start('C').dice([20, face]).act('item:0', 'B');
      expect([face, has(t, 'B', 'bleeding'), t.u('C').ap, t.left]).toEqual([face, !gone, 2, 0]);
    }
  });
});

describe('5.9 Blinded', () => {
  const eye = (w: Who): Who => ({ ...w, cond: { blinded: true } });
  it('cond.blinded (1866): no LOS beyond 2"', () => {
    for (const [n, ok] of [[2, true], [3, false]] as const) {
      const t = table({ rows: ['A'.padEnd(n, '.') + 'B'], who: { A: eye(BOW), B: foe() } }).start('A');
      expect([n, t.no('attack:0', 'B') === null, t.no(lab('look'), 'B') === null]).toEqual([n, ok, ok]);
    }
  });
  it('cond.blinded (1866): attack damage rolls have Disadvantage, ranged and melee', () => {
    const t = table({ rows: ['A.B'], who: { A: eye(BOW), B: foe() } });
    t.start('A').dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 15]);
    const u = table({ rows: ['AB'], who: { A: eye(SWORD), B: foe() } });
    u.start('A').dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 12]);
  });
  it('cond.blinded (1866): a Check that requires sight has Disadvantage, and one that does not is normal', () => {
    const t = table({ rows: ['AiB'], who: { A: { ...BARE, cond: { blinded: true } }, B: foe({ hidden: true }) } });
    t.start('A').dice([20, 15], [20, 5]).act('spot', 'B');
    expect(t.left).toBe(0);
    t.dice([20, 15]).act(lab('STR'));
    expect([t.left, t.u('A').thp]).toEqual([0, 1]);
  });
  it('cond.blinded (1868): lasts to the end of their next activation, or until a rule removes it', () => { lasts('blinded'); removed('blinded'); });
});

describe('5.9 Burning', () => {
  const one = (b: Partial<Who> = {}, rows = ['A...B']): Table => table({ rows, who: { A: BARE, B: foe({ cond: { burning: true }, ...b }) } });
  it('cond.burning (1872): 1 fire damage at the end of every round, and none at the end of an activation', () => {
    const t = one();
    expect(turn(t, 'B').u('B').hp).toBe(20);
    expect(t.round().u('B').hp).toBe(19);
    expect([t.round().u('B').hp, has(t, 'B', 'burning')]).toEqual([18, true]);
  });
  it('cond.burning (1872): it is fire damage, so Immune applies, and AV does not', () => {
    expect(one(more(BARE, R.fireproof)).round().u('B').hp).toBe(20);
    expect(one({ av: 5 }).round().u('B').hp).toBe(19);
  });
  it('cond.burning (1872, 1791): on a Knocked Out Hero it is a Wound each round', () => {
    const t = fell(4, { cond: { burning: true } }).end().round();
    expect(t.u('B').wounds).toBe(2);
    expect(t.round().u('B').at).toBe('dead');
  });
  it('cond.burning (1874): 1 AP during their activation puts it out', () => {
    const t = one().start('B').act('douse');
    expect([t.u('B').ap, has(t, 'B', 'burning')]).toEqual([2, false]);
    expect(t.end().round().u('B').hp).toBe(20);
  });
  it('cond.burning (1874): ends when they enter water', () => {
    for (const w of ['~', '=']) {
      const t = one({}, [`A...B${w}${w}`]).free().start('B').move(5, 0);
      expect([w, has(t, 'B', 'burning'), t.u('B').ap]).toEqual([w, false, 2]);
    }
  });
  it('cond.burning (1874): ends when a rule removes it', () => { removed('burning'); });
});

describe('5.9 Cursed', () => {
  it('cond.cursed (1878): no HP can be regained', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: foe({ hp: 10, cond: { cursed: true, bleeding: true } }) } }).start('A').act(lab('heal30'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([10, true]);
    const k = fell(4, { cond: { cursed: true } }).act(lab('heal3'), 'B');
    expect([k.u('B').hp, has(k, 'B', 'knockedOut')]).toEqual([0, true]);
  });
  it('cond.cursed (1878): an Injuries Table result still returns them to its HP, but does not end Bleeding', () => {
    const t = fell(16, { cond: { cursed: true, bleeding: true } });
    expect([t.u('B').hp, has(t, 'B', 'knockedOut'), has(t, 'B', 'bleeding')]).toEqual([1, false, true]);
    expect(fell(20, { cond: { cursed: true } }).u('B').hp).toBe(10);
    // Without the curse, that HP does end Bleeding (1862).
    expect(has(fell(16, { cond: { bleeding: true } }), 'B', 'bleeding')).toBe(false);
  });
  it('cond.cursed (1878): a rule that removes Bleeding still works', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: foe({ cond: { cursed: true, bleeding: true } }) } }).start('A').act(lab('unbleed'), 'B');
    expect([has(t, 'B', 'bleeding'), has(t, 'B', 'cursed')]).toEqual([false, true]);
  });
  it('cond.cursed (1880): lasts the whole adventure, until a rule removes it', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: foe({ hp: 10 }) } }).start('A').act(lab('cursed'), 'B').end();
    for (let i = 0; i < 3; i++) turn(t, 'B').round();
    expect(has(t, 'B', 'cursed')).toBe(true);
    t.start('A').act(lab('uncurse'), 'B').act(lab('heal3'), 'B');
    expect([has(t, 'B', 'cursed'), t.u('B').hp]).toEqual([false, 13]);
  });
});

describe('5.9 Frightened', () => {
  /** B is Frightened by A. */
  const scared = (rows: string[], b: Partial<Who> = {}, o: Record<string, Who> = {}): Table => {
    const t = table({ rows, who: { A: BARE, B: foe(b), ...o } });
    return t.start('A').act(lab('frightened'), 'B').end();
  };
  const go = (t: Table, x: number, y: number, mode: 'walk' | 'shift' = 'walk'): boolean => !!legal.path(t.s, t.id('B'), mode, t.sq(x, y));
  it('cond.frightened (1884): no Move or Shift closer to the source in LOS, but any other way', () => {
    const t = scared(['..', '..A...B']).start('B');
    expect([go(t, 5, 2), go(t, 5, 1), go(t, 4, 1)]).toEqual([false, false, false]);
    expect([go(t, 5, 1, 'shift'), go(t, 7, 1, 'shift'), go(t, 7, 1), go(t, 8, 1)]).toEqual([false, true, true, true]);
  });
  it('cond.frightened (1884): out of LOS of the source, they may move closer', () => {
    const t = scared(['A..#...B']).start('B');
    expect(go(t, 5, 0)).toBe(true);
  });
  it('cond.frightened (1884): only willing movement is limited', () => {
    const t = scared(['A....B', '', 'C'], {}, { C: BARE });
    t.start('A').act(lab('pull'), 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
  });
  const swing = (at: string, dice: Roll[]): Table => { const t = scared(['ABC'], SWORD_FOE, { C: BARE }); t.start('B').dice(...dice).act('attack:0', at); expect(t.left).toBe(0); return t; };
  const SWORD_FOE: Partial<Who> = { ...SWORD, side: 1 };
  it('cond.frightened (1884): attack damage rolls against the source have Disadvantage, and against others none', () => {
    expect(swing('A', [[10, 6], [10, 5]]).u('A').hp).toBe(12);
    expect(swing('C', [[10, 6]]).u('C').hp).toBe(11);
  });
  it('cond.frightened (1884): Checks against the source have Disadvantage, and against others none', () => {
    // A frightens B, and later both A and C are Hidden behind an obstacle. Spot is a Check against the one it names (1267).
    const spotted = (at: string, dice: Roll[]): boolean => {
      const t = scared(['A.iBi.C'], {}, { C: { ...BARE, hidden: true } }).run((g) => { addCond(g, g.s.units[0], 'hidden'); }).start('B').dice(...dice).act('spot', at);
      expect([at, t.left]).toEqual([at, 0]);
      return !has(t, at, 'hidden');
    };
    expect(spotted('A', [[20, 15], [20, 5]])).toBe(false);
    expect(spotted('C', [[20, 15]])).toBe(true);
  });
  it('cond.frightened (1884): the Check of an ability aimed at the source has Disadvantage, and aimed at another none', () => {
    const t = scared(['A.B.C'], {}, { C: BARE }).start('B').dice([20, 15]).act(lab('versus'), 'C');
    expect([t.left, t.u('B').thp]).toEqual([0, 1]);
    const u = scared(['A.B.C'], {}, { C: BARE }).start('B').dice([20, 15], [20, 5]).act(lab('versus'), 'A');
    expect([u.left, u.u('B').thp]).toEqual([0, 0]);
  });
  it('cond.frightened (1886): lasts to the end of their next activation, or until a rule removes it', () => { lasts('frightened'); removed('frightened'); });
});

describe('5.9 Hidden', () => {
  /** B is Hidden behind an Impassable obstacle: A sees over it, and it gives Cover (849, 862). */
  const shy = (row: string, a: Who = BOW, b: Partial<Who> = {}, o: Record<string, Who> = {}): Table => table({ rows: [row], who: { A: a, B: foe({ hidden: true, ...b }), ...o } });
  it('cond.hidden (1890): cannot be targeted by anything that requires LOS, although LOS is not blocked', () => {
    const t = shy('A..iB').start('A');
    expect(t.no('attack:0', 'B')).not.toBe(null);
    expect(t.no(lab('look'), 'B')).not.toBe(null);
    expect(hasLos(t.s, t.u('A'), t.u('B'))).toBe(true);
    expect(t.no(lab('holy1'), 'B')).toBe(null); // needs no LOS
  });
  const wall = '#'.repeat(24);
  const hall = (hidden: boolean): Table => table({ rows: [wall, 'A.B'.padEnd(24, '.'), wall], who: { A: BARE, B: foe({ hidden }) } }).start('A');
  it('cond.hidden (1892): an enemy may move through the space, but not end in it', () => {
    const t = hall(true);
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(2, 1))).toBe(null);
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(4, 1))).not.toBe(null);
    const u = hall(false);
    expect(legal.path(u.s, u.id('A'), 'walk', u.sq(4, 1))).toBe(null);
  });
  it('cond.hidden (1892): moving through ends it at once, before any further movement', () => {
    const t = hall(true).move(5, 1);
    expect(has(t, 'B', 'hidden')).toBe(false);
    const end = t.ev.findIndex((e) => e.t === 'cond.end' && e.c === 'hidden'), steps = t.ev.map((e, i) => (e.t === 'step' ? i : -1)).filter((i) => i >= 0);
    expect(end).toBeGreaterThan(-1);
    expect(steps[steps.length - 1]).toBeGreaterThan(end);
  });
  it('cond.hidden (1894): an Area of Effect that does not target them still reaches them', () => {
    const t = shy('A..iB').start('A').act(lab('burst'), { at: [5, 0] });
    expect(t.u('B').hp).toBe(17);
  });
  /** A, Hidden, stands in Cover Terrain. B is in the open, 4" away. */
  const lurk = (a: Who, b: Partial<Who> = {}): Table => {
    const t = table({ rows: ['c...B'], who: { A: { ...a, hidden: true }, B: foe(b) } });
    return t.set((s) => { stand(s, s.units[t.id('A')], t.sq(0, 0)); }).start('A');
  };
  it('cond.hidden (1896): the first attack has Advantage on its base dice, and then Hidden is lost', () => {
    const t = lurk(BOW).dice([6, 2], [6, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, has(t, 'A', 'hidden')]).toEqual([0, 13, false]); // 5 + 2
    t.dice([6, 5], [6, 3]).act('attack:0', 'B'); // the second attack: Disadvantage (1734), and no Advantage
    expect([t.left, t.u('B').hp]).toEqual([0, 8]); // 3 + 2
  });
  it('cond.hidden (1899): a harmful ability without base dice makes the first Check with Advantage', () => {
    const t = lurk(BARE).dice([20, 5], [20, 15]).act(lab('mine'), 'B');
    // RC531 1967: "A Special Ability is harmful only if it can damage an enemy, impose a condition on them, move them, or make them
    // make a Check." This one is aimed at an enemy and harmful by its nature, so Hidden is lost after it, though it tested only its user.
    expect([t.left, t.u('A').thp, has(t, 'A', 'hidden')]).toEqual([0, 1, false]);
  });
  const wizard: Who = { hero: 'hero.basic.graveglass', nrg: 5, rec: { powers: [SNARE, DART], items: [] }, rules: [LAB] };
  it('cond.hidden (1899): a harmful Power without base dice makes its Casting Check with Advantage', () => {
    // INT 6 and Knowledge +2 (16921): 2 + 8 = 10 fails, and 15 + 8 passes.
    const t = lurk(wizard).dice([20, 2], [20, 15]).act(`power:${SNARE}`, 'B');
    expect([t.left, has(t, 'B', 'immobilized'), has(t, 'A', 'hidden')]).toEqual([0, true, false]);
  });
  it('cond.hidden (1896): a harmful Power with base dice rolls the dice with Advantage, and its Casting Check normally', () => {
    // Arcane Dart, 1d4: the higher of 1 and 3. The Casting Check: 6 + INT 6 = 12 passes without any talent.
    const t = lurk(wizard).dice([20, 6], [4, 1], [4, 3]).act(`power:${DART}`, 'B');
    expect([t.left, t.u('B').hp, has(t, 'A', 'hidden')]).toEqual([0, 17, false]);
  });
  it('cond.hidden (1900): with no dice and no Check of their own, the target makes its first Check with Disadvantage', () => {
    const t = lurk(BARE).dice([20, 5], [20, 15]).act(lab('yours'), 'B');
    expect([t.left, t.u('B').thp, has(t, 'A', 'hidden')]).toEqual([0, 0, false]);
  });
  it('cond.hidden (1896): only the first applicable benefit: Advantage on the dice, then a normal Check', () => {
    const t = lurk(BARE).dice([6, 2], [6, 5], [20, 15]).act(lab('both'), 'B');
    expect([t.left, t.u('B').hp, t.u('B').thp]).toEqual([0, 15, 1]);
  });
  it('cond.hidden (1902): an ability that harms nobody does not end it', () => {
    expect(has(lurk(BARE).act(lab('heal1'), 'A'), 'A', 'hidden')).toBe(true);
  });
  it('cond.hidden (1904): the Hide distance is 2", and a rule that changes it changes both uses', () => {
    const may = (row: string, ...r: string[]): boolean => table({ rows: [row], who: { A: BARE, B: foe(more(BARE, ...r)) } }).start('B').no('hide') === null;
    expect([may('A.iB'), may('AiB'), may('AiB', R.hide0), may('A.iB', R.hide3), may('A..iB', R.hide3)]).toEqual([true, false, true, false, true]);
    // The other use: does B stay Hidden when A finishes an action there?
    const stays = (row: string, ...r: string[]): boolean => has(shy(row, BARE, more(BARE, ...r)).start('A').act('wait'), 'B', 'hidden');
    expect([stays('A.iB'), stays('AiB'), stays('AiB', R.hide0), stays('A.iB', R.hide3), stays('A..iB', R.hide3)]).toEqual([true, false, true, false, true]);
  });
  it('cond.hidden (1908): lost when they take damage, and not for HP loss or for damage reduced to 0', () => {
    const after = (id: string, b: Partial<Who> = {}): boolean => has(shy('A..iB', BARE, b).start('A').act(lab(id), 'B'), 'B', 'hidden');
    expect([after('holy1'), after('lose2'), after('slash1', { av: 5 })]).toEqual([false, true, true]);
  });
  it('cond.hidden (1909): lost when they become Engaged, even with Cover and a Hide distance of 0"', () => {
    // The sight line from (3,0) to (4,1) touches a corner of the obstacle at (4,0), which gives Cover (849).
    const t = table({ rows: ['A...i', '....B'], who: { A: BARE, B: foe({ ...more(BARE, R.hide0), hidden: true }) } }).start('A').move(3, 0);
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(true);
    expect(engaged(t.s, t.u('B'))).toBe(true);
    expect(has(t, 'B', 'hidden')).toBe(false);
  });
  it('cond.hidden (1911): lost when an enemy has LOS and they have no Cover from that enemy', () => {
    const t = shy('A..iB').start('A');
    expect(has(t.act('wait'), 'B', 'hidden')).toBe(true);
    t.move(3, 3); // the line from (3,3) to (4,0) passes the obstacle at (3,0) without a touch
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(false);
    expect(has(t, 'B', 'hidden')).toBe(false);
  });
  it('cond.hidden (1912): lost to a successful Spot, and not to a failed one', () => {
    for (const [face, gone] of [[12, true], [11, false]] as const) {
      const t = shy('A..iB', BARE).start('A').dice([20, face]).act('spot', 'B');
      expect([face, !has(t, 'B', 'hidden'), t.u('A').ap]).toEqual([face, gone, 2]);
    }
  });
  it('cond.hidden (1913): lost after Trip, even a failed one', () => {
    // Halberd (3667): Reach and Trip. B is 2 squares away, and the obstacle between them gives both Cover.
    const w: Who = { ...more({ plain: [4, 1, 0, 0] }, R.hide0), rec: { items: [it1('wpn.halberd')] }, hidden: true };
    const t = table({ rows: ['AiB'], who: { A: w, B: foe() } }).start('A').dice([20, 3], [20, 4]).act('trip:0', 'B');
    expect([t.left, has(t, 'B', 'prone'), has(t, 'A', 'hidden')]).toEqual([0, false, false]);
    const u = table({ rows: ['AiB'], who: { A: w, B: foe() } }).start('A').act('wait');
    expect(has(u, 'A', 'hidden')).toBe(true); // the Trip did it, not the place
  });
  it('cond.hidden (1914): lost when a rule removes it', () => {
    const t = shy('A..iB', BARE).start('A').act(lab('cleanAny'), 'B');
    expect(has(t, 'B', 'hidden')).toBe(false);
  });
  it('cond.hidden (1916): a loss that is true only partway through a Move does not count', () => {
    // A passes (4,2), 2" from B and in plain sight, and ends at (8,1), where the wall blocks LOS.
    const t = table({ rows: ['....B.#...', '......#...', 'A.........'], who: { A: { ...BARE, spd: 10 }, B: foe({ hidden: true }) } }).start('A').move(8, 1, [4, 2]);
    expect(t.u('A').sq).toBe(t.sq(8, 1));
    expect(hasLos(t.s, t.u('A'), t.u('B'))).toBe(false);
    expect(has(t, 'B', 'hidden')).toBe(true);
  });
  it('cond.hidden (1916): Cover given only by a combatant in the way neither allows Hide nor keeps Hidden', () => {
    const who = { A: BARE, C: foe() };
    const t = table({ rows: ['A..C.B'], who: { ...who, B: foe() } }).start('B');
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(true);
    expect(t.no('hide')).not.toBe(null);
    const u = table({ rows: ['A..C.B'], who: { ...who, B: foe({ hidden: true }) } }).start('A').act('wait');
    expect(has(u, 'B', 'hidden')).toBe(false);
  });
  it('cond.hidden (1916): Darkness gives Cover, and a Light Source takes it away', () => {
    const dark = (...r: string[]): boolean => has(table({ rows: ['A....B', '.....C'], dark: true, who: { A: BARE, B: foe({ hidden: true }), C: foe(more(BARE, ...r)) } }).start('A').act('wait'), 'B', 'hidden');
    expect([dark(), dark(R.lamp)]).toEqual([true, false]);
  });
  it('cond.hidden (1918): Example, the Assassin at the edge of a thicket, and the Ghoul', () => {
    // The thicket is Cover Terrain at x = 10 to 12. The Assassin stands at its edge, 9" from the Ghoul. The Ghoul is a Hero here, with Speed 8".
    const t = table({ rows: ['.G........ccc'], who: { G: { ...BARE, spd: 8, name: 'Ghoul' }, B: foe({ name: 'Assassin', hidden: true }) } });
    t.set((s) => { stand(s, s.units[t.id('B')], t.sq(10, 0)); }).start('G').act(lab('heal1'), 'G');
    const v = view(t.s, t.u('G'), t.u('B'));
    expect([v.ok, v.cover, v.dist / 2, has(t, 'B', 'hidden')]).toEqual([true, true, 9, true]);
    t.move(9, 0);
    const w = view(t.s, t.u('G'), t.u('B'));
    expect([w.ok, w.cover, w.dist / 2, has(t, 'B', 'hidden')]).toEqual([true, false, 1, false]);
  });
});

describe('5.9 Immobilized', () => {
  const held: Who = { ...SWORD, cond: { immobilized: true } };
  it('cond.immobilized (1922): Speed 0", with no Move, Shift, Climb, or Jump', () => {
    const t = table({ rows: ['A...B'], who: { A: held, B: foe() } }).start('A');
    expect(inches(t, 'A')).toBe(0);
    expect([btn(t, 'move'), btn(t, 'shift')].every((x) => x !== null)).toBe(true);
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(1, 0))).toBe(null);
    expect(legal.path(t.s, t.id('A'), 'shift', t.sq(1, 0))).toBe(null);
  });
  it('cond.immobilized (1922): it does not stop an attack, Stand, or forced movement', () => {
    const t = table({ rows: ['.AB'], who: { A: { ...held, cond: { immobilized: true, prone: true } }, B: foe() } }).start('A').act('stand');
    expect(has(t, 'A', 'prone')).toBe(false);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(12);
    t.free().end();
    const u = table({ rows: ['A..B'], who: { A: BARE, B: foe({ cond: { immobilized: true } }) } }).start('A').act(lab('shove'), 'B');
    expect(u.u('B').sq).toBe(u.sq(5, 0));
  });
  it('cond.immobilized (1924): lasts to the end of their next activation, or until a rule removes it', () => { lasts('immobilized'); removed('immobilized'); });
});

describe('5.9 Invisible', () => {
  const ghost = (row: string, a: Who, ...r: string[]): Table => table({ rows: [row], who: { A: more(a, ...r), B: foe({ cond: { invisible: true } }) } }).start('A');
  it('cond.invisible (1928): not a target for LOS-based attacks or abilities, unless the attacker is adjacent or ignores it', () => {
    expect(ghost('A..B', BOW).no('attack:0', 'B')).not.toBe(null);
    expect(ghost('A..B', BARE).no(lab('look'), 'B')).not.toBe(null);
    expect(ghost('AB', BARE).no(lab('look'), 'B')).toBe(null);
    expect(ghost('A..B', BOW, R.sees).no('attack:0', 'B')).toBe(null);
  });
  it('cond.invisible (1928): Reach alone does not help at 2 squares', () => {
    const pole: Who = { plain: [4, 1, 0, 0], rec: { items: [it1('wpn.halberd')] } };
    expect(ghost('A.B', pole).no('attack:0', 'B')).not.toBe(null);
    expect(ghost('A.B', pole, R.sees).no('attack:0', 'B')).toBe(null);
  });
  it('cond.invisible (1930): an adjacent attacker rolls base dice with Disadvantage, unless they ignore Invisible', () => {
    const t = ghost('AB', SWORD).dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    const u = ghost('AB', SWORD, R.sees).dice([10, 5]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 12]);
  });
  it('cond.invisible (1932): areas still reach them, and damage does not end it', () => {
    const t = ghost('A...B', BARE).act(lab('burst'), { at: [5, 0] });
    expect([t.u('B').hp, has(t, 'B', 'invisible')]).toEqual([17, true]);
  });
  it('cond.invisible (1934): it needs no Cover or Darkness, and a Light Source does not touch it', () => {
    const t = ghost('A...B', BARE, R.lamp).move(3, 0).end().round();
    expect(has(t, 'B', 'invisible')).toBe(true);
  });
  const fade = (w: Who): Table => table({ rows: ['AB..C'], who: { A: { ...w, cond: { invisible: true } }, B: foe(), C: foe() } }).start('A');
  it('cond.invisible (1934): ends after the first attack, harmful ability, or Push, whatever its result', () => {
    const t = fade(SWORD).dice([10, 1]).act('attack:0', 'B'); // a Total Miss: 1 die, for Invisible gives no Advantage
    expect([t.left, has(t, 'A', 'invisible')]).toEqual([0, false]);
    expect(has(fade(BARE).dice([6, 3]).act(lab('zap'), 'C'), 'A', 'invisible')).toBe(false);
    expect(has(fade(BARE).dice([20, 3], [20, 4]).act('push', 'B'), 'A', 'invisible')).toBe(false);
    expect(has(fade(BARE).act(lab('heal1'), 'A').act('wait'), 'A', 'invisible')).toBe(true);
  });
  it('cond.invisible (1934): it gives a harmful ability no Advantage: that benefit belongs to Hidden (1896)', () => {
    const t = table({ rows: ['A...C'], who: { A: { ...BARE, cond: { invisible: true } }, C: foe() } }).start('A').dice([6, 3]).act(lab('zap'), 'C');
    expect([t.left, t.u('C').hp]).toEqual([0, 17]);
  });
  it('cond.invisible (1934): ends after a Trip', () => {
    const t = fade({ plain: [4, 1, 0, 0], rec: { items: [it1('wpn.halberd')] } }).dice([20, 3], [20, 4]).act('trip:0', 'B');
    expect(has(t, 'A', 'invisible')).toBe(false);
  });
});

/** Runs the round loop itself until side 1 chooses whom to activate. */
function menu(t: Table): Uid[] {
  const s: State = structuredClone(t.s);
  s.ask = null; s.stack = [];
  let r = begin(s);
  for (let i = 0; i < 80 && r.state.ask && !(r.state.ask.point === 'activate' && r.state.ask.side === 1); i++) r = step(r.state, legal.fallback(r.state, r.state.ask));
  return (r.state.ask?.options ?? []).filter((o) => !o.no).map((o) => o.u!).sort((a, b) => a - b);
}

describe('5.9 Knocked Out', () => {
  it('cond.knocked-out (1938): they cannot activate', () => {
    const t = table({ rows: ['A....BCD'], who: { A: BARE, B: foe({ hp: 5 }), C: foe(), D: foe() } });
    t.start('A').dice([20, 4]).act(lab('holy8'), 'B').free().end();
    expect(menu(t)).toEqual([t.id('C'), t.id('D')]);
  });
  it('cond.knocked-out (1938): they cannot take Reactions, although they keep their AP', () => {
    const t = fell(4);
    t.asked = [];
    t.say('react.dodge').dice([10, 5]).act('attack:0', 'B');
    expect([t.asked.length, t.u('B').ap, t.u('B').wounds]).toEqual([0, 3, 2]);
  });
  it('cond.knocked-out (1938): never Engaged, and nobody is Engaged by them', () => {
    const t = fell(4);
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([false, false]);
    t.act(lab('heal3'), 'B');
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([true, true]);
  });
  it('cond.knocked-out (1938): they stay Prone until they Stand', () => {
    const t = fell(4).act(lab('heal3'), 'B').end().start('B');
    expect(has(t, 'B', 'prone')).toBe(true);
    expect(t.act('stand').u('B').ap).toBe(2);
  });
  it('cond.knocked-out (1940): damage to them follows 5.8', () => {
    expect(fell(4).act(lab('holy1'), 'B').u('B').wounds).toBe(2);
  });
  it('cond.knocked-out (1942): ends when HP rises above 0, and with nothing less', () => {
    const t = fell(4).act(lab('cleanAny'), 'B');
    expect(has(t, 'B', 'knockedOut')).toBe(true);
    expect(has(t.act(lab('heal1'), 'B'), 'B', 'knockedOut')).toBe(false);
  });
});

describe('5.9 Poisoned', () => {
  const sick = (d: number, b: Partial<Who> = {}): Table => table({ rows: ['A...B'], who: { A: BARE, B: foe({ cond: { poisoned: d }, ...b }) } });
  it('cond.poisoned (1946): the die at the end of the next activation, once, and not at the end of the round', () => {
    const t = strict(sick(4)).round();
    expect(t.u('B').hp).toBe(20);
    t.start('B').dice([4, 3]).end();
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([0, 17, false]);
    turn(strict(t.round()), 'B');
    expect(t.u('B').hp).toBe(17);
    const u = sick(6).start('B').dice([6, 5]).end();
    expect(u.u('B').hp).toBe(15);
  });
  it('cond.poisoned (1946): it is poison damage: AV does not reduce it, Immune does, and the condition still ends', () => {
    expect(sick(4, { av: 5 }).start('B').dice([4, 3]).end().u('B').hp).toBe(17);
    const t = sick(4, more(BARE, R.antidote)).start('B').end();
    expect([t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([20, false]);
  });
  it('cond.poisoned (1946): gained during an activation, it waits for the next one', () => {
    const t = strict(table({ rows: ['B'], who: { B: BARE } })).start('B').act(lab('psn4'), 'B').end();
    expect([t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([20, true]);
    t.round().start('B').dice([4, 2]).end();
    expect([t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([18, false]);
  });
  it('cond.poisoned (1948): a rule that removes Poisoned removes it early', () => {
    const t = strict(sick(4)).start('A').act(lab('unpoison'), 'B').end();
    expect(turn(t, 'B').u('B').hp).toBe(20);
  });
  it('cond.poisoned (1954): Example, d4 and then d6: one d6 at the end of the next activation, then nothing', () => {
    const t = sick(4).start('A').act(lab('psn6'), 'B').end();
    expect(t.u('B').cond.filter((c) => c.c === 'poisoned').map((c) => c.d)).toEqual([6]);
    t.start('B').dice([6, 6]).end(); // it does not explode: only base damage dice of attacks do (1545)
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([0, 14, false]);
  });
});

describe('5.9 Prone', () => {
  const down = (row: string, a: Who, b: Partial<Who> = {}): Table => table({ rows: [row], who: { A: a, B: foe({ cond: { prone: true }, ...b }) } }).start('A');
  it('cond.prone (1958): melee attacks have Advantage', () => {
    const t = down('AB', SWORD).dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
  });
  it('cond.prone (1958): ranged weapon attacks from more than 2" have Disadvantage, and from 2" are normal', () => {
    const t = down('A..B', BOW).dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 15]);
    const u = down('A.B', BOW).dice([6, 4]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 14]);
    const far: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')] } };
    const v = down('A..B', far).dice([6, 5], [6, 3]).act('attack:0:thrown', 'B');
    expect([v.left, v.u('B').hp]).toEqual([0, 14]); // 3 + 3
  });
  it('cond.prone (1958): no Block and no Parry, but Dodge', () => {
    const offered = (prone: boolean): string[] => {
      const t = table({ rows: ['AB'], who: { A: SWORD, B: foe({ plain: [2, 0, 0, 0], rec: { items: [it1('wpn.shortsword'), it1('shd.targe')] }, ...(prone ? { cond: { prone: true } } : {}) }) } });
      t.stop = true;
      t.start('A').act('attack:0', 'B');
      return (t.ask?.options ?? []).map((o) => ['dodge', 'block', 'parry'].find((k) => o.id.includes(k)) ?? '').filter(Boolean).sort();
    };
    expect([...new Set(offered(false))]).toEqual(['block', 'dodge', 'parry']);
    expect(offered(true)).toEqual(['dodge']);
  });
  it('cond.prone (1958): 1 AP to Stand, which ends it', () => {
    const t = table({ rows: ['A'], who: { A: { ...BARE, cond: { prone: true } } } }).start('A').act('stand');
    expect([t.u('A').ap, has(t, 'A', 'prone')]).toEqual([2, false]);
  });
  it('cond.prone (1960): a Monster is no longer Prone when its AI begins', () => {
    const t = table({ rows: ['A......B'], who: { A: BARE, B: { m: 'mon.goblin', cond: { prone: true } } } });
    t.start('B');
    expect(has(t, 'B', 'prone')).toBe(false);
  });
  it('cond.prone (1962): ends when a rule removes it', () => { removed('prone'); });
});

describe('5.9 Silenced', () => {
  const mute = (silenced: boolean): Table => table({ rows: ['A...B'], who: { A: { hero: 'hero.basic.graveglass', nrg: 5, rec: { powers: [DART], items: [] }, rules: [LAB], ...(silenced ? { cond: { silenced: true } } : {}) }, B: foe() } }).start('A');
  it('cond.silenced (1966): no Power can be cast, but other abilities can be used', () => {
    expect(mute(false).no(`power:${DART}`, 'B')).toBe(null);
    const t = mute(true);
    expect(t.no(`power:${DART}`, 'B')).not.toBe(null);
    expect(btn(t, `power:${DART}`)).not.toBe(null);
    expect(t.no(lab('look'), 'B')).toBe(null);
    expect(btn(t, 'move')).toBe(null);
  });
  it('cond.silenced (1966): no ability that requires speech', () => {
    const t = (c: Partial<Record<CondName, true>>): string | null => table({ rows: ['A'], who: { A: { ...more(BARE, R.shout), cond: c } } }).start('A').no(`ability:${R.shout}#act.shout`);
    expect(t({})).toBe(null);
    expect(t({ silenced: true })).not.toBe(null);
  });
  it('cond.silenced (1968): lasts to the end of their next activation, or until a rule removes it', () => { lasts('silenced'); removed('silenced'); });
});

describe('5.9 Sleeping', () => {
  const nap = (row: string, a: Who, b: Partial<Who> = {}, o: Record<string, Who> = {}): Table => table({ rows: [row], who: { A: a, B: foe({ cond: { sleeping: true }, ...b }), ...o } });
  it('cond.sleeping (1972): they fall Prone at once, unless a rule prevents it', () => {
    expect(has(nap('A..B', BARE), 'B', 'prone')).toBe(true);
    const t = nap('A..B', BARE, more(BARE, R.upright));
    expect([has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([true, false]);
  });
  it('cond.sleeping (1972): no actions and no Reactions', () => {
    const t = nap('AB', SWORD);
    t.start('A').say('react.dodge').dice([10, 5], [10, 2], [10, 7]).act('attack:0', 'B');
    expect([t.asked.length, t.u('B').ap]).toEqual([0, 3]);
    const u = nap('AB', SWORD).start('B');
    expect(u.ask?.point === 'act' ? legal.actions(u.s, u.id('B')).filter((b) => !b.no && b.id !== 'end').map((b) => b.id) : []).toEqual([]);
  });
  it('cond.sleeping (1972): a melee attack rolls 1 more base die, and Advantage from Prone as well', () => {
    // 1d10 + 1 more + 1 for Advantage, less the lowest: 7 + 5 + 3 = 15.
    const t = nap('AB', SWORD).start('A').dice([10, 5], [10, 2], [10, 7]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 5]);
    // Not Prone: 2 dice and no Advantage.
    const u = nap('AB', SWORD, more(BARE, R.upright)).start('A').dice([10, 5], [10, 2]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 10]);
  });
  it('cond.sleeping (1972): a ranged attack gets no more dice', () => {
    const t = nap('A.B', BOW).start('A').dice([6, 4]).act('attack:0', 'B'); // from 2", so Prone changes nothing
    expect([t.left, t.u('B').hp]).toEqual([0, 14]);
  });
  it('cond.sleeping (1974): damage or HP loss wakes them, and they stay Prone; 0 damage does not', () => {
    for (const x of ['holy1', 'lose2']) {
      const t = nap('A..B', BARE).start('A').act(lab(x), 'B');
      expect([x, has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([x, false, true]);
    }
    expect(has(nap('A..B', BARE, { av: 5 }).start('A').act(lab('slash1'), 'B'), 'B', 'sleeping')).toBe(true);
  });
  it('cond.sleeping (1974): an adjacent ally wakes them for 1 AP, and an enemy or a distant ally cannot', () => {
    const t = nap('ABC.D', BARE, {}, { C: { ...BARE, side: 1 }, D: { ...BARE, side: 1 } });
    t.start('A');
    expect(t.no('wake', 'B')).not.toBe(null);
    t.end().start('D');
    expect(t.no('wake', 'B')).not.toBe(null);
    t.end().start('C').act('wake', 'B');
    expect([t.u('C').ap, has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([2, false, true]);
  });
  it('cond.sleeping (1974): lasts to the end of their next activation, in which no AP is spent', () => {
    lasts('sleeping');
    const t = turn(nap('A..B', BARE), 'B');
    expect([t.u('B').ap, has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([3, false, true]);
  });
  it('cond.sleeping (1974): with 0 AP they may still activate to end it', () => {
    const t = table({ rows: ['A....BCDE'], who: { A: BARE, B: foe({ ap: 0, cond: { sleeping: true } }), C: foe({ ap: 0 }), D: foe(), E: foe() } });
    t.set((s) => { for (const k of ['B', 'C']) s.units[t.id(k)].apMax = 0; });
    expect(menu(t)).toEqual([t.id('B'), t.id('D'), t.id('E')]);
  });
  it('cond.sleeping (1976): Sleeping is not Resting: a Monster that sleeps or wakes leaves its Group as it was', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: { m: 'mon.goblin' } } }).start('A').act(lab('sleeping'), 'B');
    expect([has(t, 'B', 'sleeping'), t.s.groups[0].awake]).toEqual([true, true]);
    t.act(lab('holy1'), 'B');
    expect([has(t, 'B', 'sleeping'), t.s.groups[0].awake]).toEqual([false, true]);
  });
});

describe('5.9 Slowed', () => {
  it('cond.slowed (1980): half Speed, rounded down, minimum 1", and 0" stays 0"', () => {
    const s = (spd: number, c: Partial<Record<CondName, true>> = {}): number => inches(table({ rows: ['A'], who: { A: { ...BARE, spd, cond: { slowed: true, ...c } } } }), 'A');
    expect([6, 5, 3, 2, 1].map((n) => s(n))).toEqual([3, 2, 1, 1, 1]);
    expect([s(5, { immobilized: true }), s(0)]).toEqual([0, 0]);
  });
  it('cond.slowed (1980): it limits the Move itself', () => {
    const t = table({ rows: ['A'], who: { A: { ...BARE, spd: 5, cond: { slowed: true } } } }).start('A');
    expect([!!legal.path(t.s, t.id('A'), 'walk', t.sq(2, 0)), !!legal.path(t.s, t.id('A'), 'walk', t.sq(3, 0))]).toEqual([true, false]);
  });
  it('cond.slowed (1982): lasts to the end of their next activation, or until a rule removes it', () => { lasts('slowed'); removed('slowed'); });
});

describe('5.9 Stunned', () => {
  const daze = (b: Partial<Who> = {}): Table => table({ rows: ['AB'], who: { A: SWORD, B: foe({ cond: { stunned: true }, ...b }) } });
  it('cond.stunned (1986): no actions and no Reactions', () => {
    const t = daze().start('A').say('react.dodge').dice([10, 5]).act('attack:0', 'B');
    expect([t.left, t.asked.length, t.u('B').ap, t.u('B').hp]).toEqual([0, 0, 3, 12]); // and no Advantage
    const u = daze().start('B');
    expect(u.ask?.point === 'act' ? legal.actions(u.s, u.id('B')).filter((b) => !b.no && b.id !== 'end').map((b) => b.id) : []).toEqual([]);
  });
  it('cond.stunned (1988): lasts to the end of their next activation, or until a rule removes it', () => { lasts('stunned'); removed('stunned'); });
  it('cond.stunned (1988): that activation spends no AP, and afterward the AP pays for Reactions', () => {
    const t = turn(daze(), 'B');
    expect([t.u('B').ap, t.u('B').acted, has(t, 'B', 'stunned')]).toEqual([3, true, false]);
    t.start('A').say('react.dodge').dice([10, 5], [20, 12]).act('attack:0', 'B');
    expect([t.u('B').ap, t.u('B').hp]).toEqual([2, 20]);
  });
  it('cond.stunned (1988): with 0 AP they may still activate to end it', () => {
    const t = table({ rows: ['A....BCDE'], who: { A: BARE, B: foe({ ap: 0, cond: { stunned: true } }), C: foe({ ap: 0 }), D: foe(), E: foe() } });
    t.set((s) => { for (const k of ['B', 'C']) s.units[t.id(k)].apMax = 0; });
    expect(menu(t)).toEqual([t.id('B'), t.id('D'), t.id('E')]);
  });
});

describe('5.9 Weakened', () => {
  it('cond.weakened (1992): attack damage rolls have Disadvantage, melee and ranged', () => {
    const t = table({ rows: ['AB'], who: { A: { ...SWORD, cond: { weakened: true } }, B: foe() } }).start('A').dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    const u = table({ rows: ['A...B'], who: { A: { ...BOW, cond: { weakened: true } }, B: foe() } }).start('A').dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([u.left, u.u('B').hp]).toEqual([0, 15]);
  });
  it('cond.weakened (1992): Checks, and the damage of an ability that is not an attack, are normal (ruling R-04)', () => {
    const t = table({ rows: ['A...B'], who: { A: { ...BARE, cond: { weakened: true } }, B: foe() } }).start('A').dice([20, 15], [6, 3]).act(lab('STR')).act(lab('zap'), 'B');
    expect([t.left, t.u('A').thp, t.u('B').hp]).toEqual([0, 1, 17]);
  });
  it('cond.weakened (1994): lasts to the end of their next activation, or until a rule removes it', () => { lasts('weakened'); removed('weakened'); });
});
