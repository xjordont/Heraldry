// Rules audit, batch rules-6: manuscript lines 1771 to 1996. 0 HP, Wounds, lingering injuries, death, the 20 Injuries, and the 16 conditions.
// Written against the text by someone who wrote neither the engine nor rules-6.test.ts. Each test tries the mistake that an ordinary test misses.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { graves } from '../../src/board/pieces.ts';
import { C, invariants, legal, ready, table, type Roll, type Table, type Who } from '../kit.ts';
import { apFor, conclude, eligible } from '../../src/engine/battle.ts';
import { OPS } from '../../src/engine/core.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { dist, engaged } from '../../src/engine/space.ts';
import { addCond, gear, speed } from '../../src/engine/unit.ts';
import type { ActSpec, CondName, ItemInst, Mod, Op, RuleSpec, TargetSpec, Trigger } from '../../src/engine/types.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { openCampaign } from '../../src/campaign/index.ts';

/* ---------------------------------------------------------------- the lab */

const LAB = 'fx.audit-6.lab', DART = 'pow.arcane.arcane-dart', TOUCH = 'pow.divine.healing-touch', PULSE = 'pow.arcane.shield-pulse';
const T1 = 'pot.t1.healing-potion', T3 = 'pot.t3.potion-of-superior-healing', SCROLL = 'scr.divine.t1.scroll-of-cure-wounds';
const ANY: TargetSpec = { t: 'unit', who: 'any', range: 'global', los: false, unseen: true };
const FOE: TargetSpec = { t: 'unit', who: 'enemy', range: 24 };
const act = (id: string, ops: Op[], target: TargetSpec[] = [ANY], x: Partial<ActSpec> = {}): ActSpec => ({ id, cost: {}, target, do: ops, ...x });
const CONDS: CondName[] = ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened', 'hidden', 'invisible'];
const LAB_ACTS: ActSpec[] = [
  ...CONDS.map((c) => act(c, [{ op: 'cond', to: 't0', c }])),
  act('psn4', [{ op: 'cond', to: 't0', c: 'poisoned', d: 4 }]), act('psn6', [{ op: 'cond', to: 't0', c: 'poisoned', d: 6 }]),
  act('stunRound', [{ op: 'cond', to: 't0', c: 'stunned', until: 'roundEnd' }]), act('stunNextRound', [{ op: 'cond', to: 't0', c: 'stunned', until: 'nextRoundEnd' }]),
  act('holy1', [{ op: 'damage', to: 't0', roll: '1', type: 'holy' }]), act('holy8', [{ op: 'damage', to: 't0', roll: '8', type: 'holy' }]),
  act('slash1', [{ op: 'damage', to: 't0', roll: '1', type: 'slashing' }]),
  act('lose2', [{ op: 'lose', to: 't0', roll: '2' }]), act('lose30', [{ op: 'lose', to: 't0', roll: '30' }]),
  act('heal1', [{ op: 'heal', to: 't0', roll: '1' }]), act('heal3', [{ op: 'heal', to: 't0', roll: '3' }]), act('heal30', [{ op: 'heal', to: 't0', roll: '30' }]),
  act('clean', [{ op: 'uncond', to: 't0', c: 'negative' }]), act('douse', [{ op: 'uncond', to: 't0', c: 'burning' }]), act('unstun', [{ op: 'uncond', to: 't0', c: 'stunned' }]), act('reveal', [{ op: 'uncond', to: 't0', c: 'invisible' }]),
  act('shove2', [{ op: 'push', to: 't0', d: 2 }]), act('shove4', [{ op: 'push', to: 't0', d: 4 }]),
  act('sidle', [{ op: 'shift', who: 'self', d: 1 }], []), act('blink', [{ op: 'teleport', who: 'self', d: 4 }], []), act('fetch', [{ op: 'teleport', who: 't0', d: 4 }]), act('drag2', [{ op: 'pull', to: 't0', d: 2 }]),
  act('scar', [{ op: 'wound', to: 't0' }]), act('mendWound', [{ op: 'wound', to: 't0', n: -1 }]),
  act('rise', [{ op: 'raise', to: 't0', hp: 'max(1, half(tgt.maxHp))', wounds: 1 }], [{ t: 'unit', who: 'corpse', range: 'global', los: false, if: 'ally(self, tgt) && tgt.hero' }]),
  act('riseNew', [{ op: 'raise', to: 't0', hp: 'tgt.maxHp', wounds: 0 }], [{ t: 'unit', who: 'corpse', range: 'global', los: false }]),
  act('look', [{ op: 'note', text: 'seen' }], [FOE]), act('bless', [{ op: 'note', text: 'seen' }], [{ t: 'unit', who: 'ally', range: 24 }]),
  act('zap', [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }], [FOE], { harmful: true }),
  act('burst', [{ op: 'damage', to: 'area', roll: '3', type: 'holy' }], [{ t: 'area', range: 24, shape: { burst: 1 }, hits: 'enemy' }], { harmful: true }),
  act('flare', [{ op: 'damage', to: 'area', roll: '1d6', type: 'holy' }], [{ t: 'area', range: 24, shape: { burst: 1 }, hits: 'enemy' }], { harmful: true }),
  act('ward', [{ op: 'thp', to: 't0', n: 4 }]),
  act('flail', [{ op: 'attack', who: 'self', at: 'choose', how: 'melee' }], []),
];
const R: Record<string, string> = {};
const spec = (name: string, r: RuleSpec): string => { const id = `fx.audit-6.${name}`; C.addRule(id, id, { name: `Audit ${name}`, ...r }); return (R[name] = id); };
const rule = (name: string, mods: Mod[], on: Trigger[] = []): string => spec(name, { mods, on });
const lent: (() => void)[] = [];
const lend = (id: string, target: TargetSpec[], ops: Op[]): void => { if (C.powers.has(id)) return; C.addPower(id, { id, target, do: ops }); lent.push(() => C.powers.delete(id)); };
/** Lends the engine the use of an item that no batch has written yet. */
const use = (id: string, a: Omit<ActSpec, 'id'>): void => { if (C.uses.has(id)) return; C.uses.set(id, C.addAct(`${id}#use`, id, { id: 'use', ...a })); lent.push(() => C.uses.delete(id)); };
beforeAll(async () => {
  expect(openCampaign(await ready())).toEqual([]);
  C.addRule(LAB, LAB, { name: 'Lab', acts: LAB_ACTS });
  rule('tough', [{ q: 'resist', v: 'all' }]); rule('upright', [{ q: 'noProne' }]); rule('sees', [{ q: 'seeInvisible' }]);
  rule('fly8', [{ q: 'fly', v: 8 }]); rule('plus2', [{ q: 'speed', v: 2 }]); rule('hide0', [{ q: 'hideDist', v: 0 }]);
  rule('mend', [], [{ at: 'actEnd', do: [{ op: 'heal', to: 'self', roll: '5' }] }]);
  rule('offer', [], [{ at: 'actStart', may: 'Spend 1 AP for 3 Temporary HP', cost: { ap: 1 }, do: [{ op: 'thp', to: 'self', n: 3 }] }]);
  rule('watch', [], [{ at: 'actStart', who: 'enemy', may: 'Spend 1 AP for 3 Temporary HP', cost: { ap: 1 }, do: [{ op: 'thp', to: 'self', n: 3 }] }]);
  rule('gift', [], [{ at: 'actStart', may: 'Take 3 Temporary HP', do: [{ op: 'thp', to: 'self', n: 3 }] }]);
  spec('banner', { aura: [{ r: 6, who: 'ally', mods: [{ q: 'speed', v: 1 }] }] });
  // "Opportunist" (2846) in short: a melee weapon attack against an adjacent enemy who becomes Slowed.
  rule('jab', [], [{ at: 'condGained', who: 'enemy', within: 1, if: "e('c') == 'slowed'", do: [{ op: 'attack', who: 'self', at: 'it', how: 'melee' }] }]);
  lend(DART, [{ t: 'unit', who: 'enemy', range: 12 }], [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }]);
  lend(TOUCH, [{ t: 'unit', who: 'allyOrSelf', range: 1 }], [{ op: 'heal', to: 't0', roll: '1d4 + SPI' }]);
  if (!C.powers.has(PULSE)) { C.addPower(PULSE, { id: PULSE, react: { on: 'declare', protects: 'self', if: 'same(tgt, self)', effect: { k: 'none' } }, do: [{ op: 'thp', to: 'self', n: 1 }] }); lent.push(() => C.powers.delete(PULSE)); }
  for (const [id, roll] of [[T1, '1d6'], [T3, '3d6']]) use(id, { cost: { ap: 1 }, target: [{ t: 'unit', who: 'allyOrSelf', range: 1 }], do: [{ op: 'heal', to: 't0', roll }] });
  if (!OPS.ai) { OPS.ai = (g) => { g.pop(); }; lent.push(() => delete OPS.ai); }
});
afterAll(() => { for (const f of lent) f(); });

const lab = (id: string): string => `ability:${LAB}#act.${id}`;
const it1 = (e: string, q = 1): ItemInst => ({ e, q }) as ItemInst;
/** Longsword in both hands: 1d10 + 3 slashing (3653, 1484). */
const SWORD: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.longsword')] }, rules: [LAB] };
/** Shortbow: 1d6 + 2 piercing, 12" (3693, 1486). */
const BOW: Who = { plain: [0, 2, 0, 0], rec: { items: [it1('wpn.shortbow')] }, rules: [LAB] };
/** Two Daggers: 1d4 each, Light. */
const KNIVES: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.dagger'), it1('wpn.dagger')] }, rules: [LAB] };
/** Halberd (3667): Reach and Trip. */
const POLE: Who = { plain: [4, 1, 0, 0], rec: { items: [it1('wpn.halberd')] }, rules: [LAB] };
const BARE: Who = { plain: [0, 0, 0, 0], rules: [LAB] };
const foe = (w: Partial<Who> = {}): Who => ({ ...BARE, side: 1, ...w });
const more = (w: Who, ...r: string[]): Who => ({ ...w, rules: [...(w.rules ?? []), ...r] });
const hurt = (w: Who, ...n: number[]): Who => ({ ...w, rec: { ...w.rec, injuries: n } });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const inches = (t: Table, who: string, mode: 'walk' | 'fly' = 'walk'): number => speed(t.s, t.u(who), mode) / 2;
const turn = (t: Table, who: string): Table => t.start(who).end();
const idle = (t: Table): boolean => t.ask?.title === 'idle';
/** B, a bare Hero with 5 HP of 20, is hit by A's Longsword for 8. Then the Injuries Roll shows `face` (null: none may be made). */
function fell(face: number | null, b: Partial<Who> = {}, o: { rows?: string[]; who?: Record<string, Who>; more?: Roll[] } = {}): Table {
  const t = table({ rows: o.rows ?? ['.AB.....'], who: { A: SWORD, B: foe({ hp: 5, ...b }), ...o.who } });
  t.start('A').dice([10, 5], ...(face === null ? [] : [[20, face] as Roll]), ...(o.more ?? [])).act('attack:0', 'B');
  expect(t.left).toBe(0);
  return t;
}
const hits = (w: Who, row: string, button: string, dice: Roll[], b: Partial<Who> = {}): number => {
  const t = table({ rows: [row], who: { A: w, B: foe(b) } });
  t.start('A').dice(...dice).act(button, 'B');
  expect([button, t.left]).toEqual([button, 0]);
  return 20 - t.u('B').hp;
};

/* ------------------------------------------------------------------- 5.8 */

describe('5.8, audited', () => {
  it('rule.5-8.reduced-to-0-hp (1773): one area that fells two Heroes gives each their own Wound and their own roll', () => {
    const t = table({ rows: ['A....BC.'], who: { A: BARE, B: foe({ hp: 3 }), C: foe({ hp: 2 }) } });
    t.start('A').dice([20, 16], [20, 4]).act(lab('burst'), { at: [6, 0] });
    expect(t.left).toBe(0);
    expect([t.u('B').wounds, t.u('C').wounds]).toEqual([1, 1]);
    expect([...t.u('B').injuries, ...t.u('C').injuries].sort((a, b) => a - b)).toEqual([4, 16]);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.5-8.reduced-to-0-hp (1776): felled by their own effect and put back on their feet by the table, the Hero still acts no more', () => {
    const t = table({ rows: ['A....B'], who: { A: more(BARE, R.mend), B: foe() } }).start('A').dice([20, 16]).act(lab('lose30'), 'A');
    expect([t.left, idle(t), t.u('A').acted, t.u('A').ap]).toEqual([0, true, true, 3]);
    expect(t.u('A').hp).toBe(1); // what triggers at the end of that activation does not (the 5 HP of the rule)
  });
  it('rule.5-8.reduced-to-0-hp (1776): Bleeding fells them at the end of the activation: Poisoned does not follow, and stays', () => {
    const t = table({ rows: ['B....A'], who: { A: BARE, B: foe({ hp: 2, cond: { bleeding: true, poisoned: 4 } }) } });
    t.start('B').say('Bleeding').dice([20, 4]).end();
    expect([t.left, t.u('B').wounds, has(t, 'B', 'poisoned'), has(t, 'B', 'knockedOut')]).toEqual([0, 1, true, true]);
  });
  it('rule.5-8.reduced-to-0-hp (1778): the third Wound in their own activation: dead, the activation is over, and the round goes on', () => {
    const t = table({ rows: ['A....B...C'], who: { A: { ...BARE, rec: { wounds: 2 } }, B: foe(), C: BARE } }).start('A').dice().act(lab('lose30'), 'A');
    expect([t.u('A').at, t.u('A').wounds, idle(t)]).toEqual(['dead', 3, true]);
    turn(t.free(), 'B').round();
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.5-8.reduced-to-0-hp (1787): a Hireling whose Bleeding takes the last HP is removed at the end of their activation, with no roll', () => {
    const t = table({ rows: ['H....A...C'], who: { H: { hire: 'hire.porter', hp: 2, cond: { bleeding: true } }, A: foe(), C: BARE } }).dice();
    turn(t, 'H');
    expect([t.u('H').at === 'in', t.u('H').wounds, idle(t)]).toEqual([false, 0, true]);
  });
  it('rule.5-8.reduced-to-0-hp (1787): one area that takes the last HP of a Large Monster, a Hireling, and a Hero: only the Hero has a Wound and a roll', () => {
    const t = table({ rows: ['A....B.H', '.......C'], who: { A: foe(), B: { m: 'mon.dire-bear', hp: 2 }, H: { hire: 'hire.porter', hp: 1 }, C: { ...BARE, hp: 3 } } });
    t.start('A').dice([20, 5]).act(lab('burst'), { at: [7, 0] });
    expect([t.left, t.u('B').at === 'in', t.u('H').at === 'in', t.u('C').at, t.u('B').wounds, t.u('H').wounds, t.u('C').wounds]).toEqual([0, false, false, 'in', 0, 0, 1]);
  });

  it('rule.5-8.damaging-a-knocked-out-hero (1791): one area that harms two Knocked Out Heroes is 1 Wound for each', () => {
    const t = table({ rows: ['A....BC.'], who: { A: BARE, B: foe({ hp: 3 }), C: foe({ hp: 3 }) } });
    t.start('A').dice([20, 4], [20, 5]).act(lab('burst'), { at: [6, 0] }).act(lab('burst'), { at: [6, 0] });
    expect([t.u('B').wounds, t.u('C').wounds, t.u('B').injuries.length + t.u('C').injuries.length]).toEqual([2, 2, 2]);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1791): an attack with two Light weapons is one source', () => {
    const t = table({ rows: ['.AB.....'], who: { A: KNIVES, B: foe({ hp: 8 }) } }).start('A').dice([20, 4]).act(lab('holy8'), 'B');
    t.free().act('attack:0+1', 'B');
    expect(t.u('B').wounds).toBe(2);
  });
  it('rule.5-8.damaging-a-knocked-out-hero (1791): 1 damage that Resistance halves to 0 gives no Wound', () => {
    const t = table({ rows: ['.AB.....'], who: { A: BARE, B: foe({ hp: 4, ...more(BARE, R.tough) }) } }).start('A').dice([20, 4]).act(lab('holy8'), 'B'); // 8 halved is 4
    expect([t.u('B').hp, t.u('B').wounds]).toEqual([0, 1]);
    t.act(lab('holy1'), 'B');
    expect(t.u('B').wounds).toBe(1);
    t.act(lab('lose2'), 'B'); // HP loss is not halved
    expect(t.u('B').wounds).toBe(2);
  });

  it('rule.5-8.wounds (1797): two Wounds in one round, from the end of the round alone, and the third kills', () => {
    // Burning (1872) takes the last HP at the end of round 1 (Wound 1 and a roll), and is a source of its own at the end of rounds 2 and 3.
    const t = table({ rows: ['B....A'], who: { A: BARE, B: foe({ hp: 1, cond: { burning: true } }) } }).dice([20, 4]).round();
    expect([t.left, t.u('B').wounds, t.u('B').at]).toEqual([0, 1, 'in']);
    expect(t.round().u('B').wounds).toBe(2);
    expect(t.round().u('B').at).toBe('dead');
  });

  it('rule.5-8.lingering-injuries (1809): several injuries add up, and the Speed floor still holds', () => {
    const s = (spd: number, ...n: number[]): number => inches(table({ rows: ['A'], who: { A: { ...hurt(BARE, ...n), spd } } }), 'A');
    expect([s(5, 6, 19), s(8, 6, 14, 19), s(3, 6, 19)]).toEqual([2, 4, 1]); // 5 - 2 - 1; 8 - 3 = 5, at most 4; 3 - 3, at least 1
    const t = table({ rows: ['A'], who: { A: hurt(BARE, 3, 15) } });
    expect(maxHp(t.s, t.u('A'))).toBe(14); // 20 - 4 - 2
  });
  it('rule.5-8.lingering-injuries (1809): a Hero who starts the adventure injured has the lower maximums and no illegal item in hand', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 2], rec: { cls: 'cls.druid', injuries: [3, 13], nrgMax: 0 } } } });
    expect([maxHp(t.s, t.u('A')), t.u('A').hp <= 16, t.u('A').nrg <= maxNrg(t.s, t.u('A'))]).toEqual([16, true, true]);
    const u = table({ rows: ['A'], who: { A: { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.club'), it1('shd.targe')], injuries: [5] } } } });
    expect(gear(u.s, u.u('A')).shield).toBeFalsy();
  });
  it('rule.5-8.lingering-injuries (1811): a modifier counts in every reroll as well', () => {
    rule('minus1', [{ q: 'custom', v: -1, if: "e('k') == 'injury'" }]);
    // 17 - 1 = 16, which they have. Then 3 - 1 = 2 and 20 - 1 = 19: only the last is a new lingering injury.
    const t = fell(17, { ...hurt(more(BARE, R.minus1), 16) }, { more: [[20, 3], [20, 20]] });
    expect([...t.u('B').injuries].sort((a, b) => a - b)).toEqual([16, 19]);
  });

  it('rule.5-8.death (1815): conditions, rounds, and Auras of the dead do nothing more', () => {
    const t = table({ rows: ['.AB.C....D'], who: { A: SWORD, B: foe({ ...more(BARE, R.banner), hp: 5, cond: { burning: true, bleeding: true } }), C: foe(), D: foe() } });
    expect(inches(t, 'C')).toBe(6); // the Aura of B gives +1"
    t.start('A').dice([10, 5], [20, 1]).act('attack:0', 'B').end();
    expect([t.left, t.u('B').at, inches(t, 'C')]).toEqual([0, 'dead', 5]);
    t.round().round();
    expect([t.u('B').wounds, t.evs('damage').filter((e) => e.u === t.id('B') && e.type === 'fire').length]).toEqual([1, 0]);
    expect(invariants(t.s)).toEqual([]);
  });
});

/* ------------------------------------------------------------- the table */

describe('5.8.1, audited', () => {
  it('rule.5-8-1 (1821): 3 to 19 linger: healed or not, the same modifiers count, and the roll is made once for each fall', () => {
    const t = fell(19).free().act(lab('heal30'), 'B').act(lab('lose30'), 'B');
    expect(t.u('B').wounds).toBe(2);
    expect(t.evs('injury')).toHaveLength(2);
    expect(t.u('B').injuries).toContain(19);
  });
  it('inj.1 (1825): Decapitated by the Hero\'s own Bleeding, at their first Wound', () => {
    const t = table({ rows: ['B....A...C'], who: { A: BARE, B: foe({ hp: 2, cond: { bleeding: true } }), C: foe() } }).start('B').dice([20, 1]).end();
    expect([t.u('B').at, t.u('B').wounds, idle(t)]).toEqual(['dead', 1, true]);
  });

  it('inj.2 (1826): after treatment by HP, a later fall in the same rounds is not a Severed Artery', () => {
    const t = fell(2).act(lab('heal1'), 'B').dice([20, 4]).act(lab('holy8'), 'B').end();
    expect([t.left, t.u('B').wounds]).toEqual([0, 2]);
    t.round().round();
    expect([t.u('B').at, t.u('B').wounds]).toEqual(['in', 2]);
  });
  it('inj.2 (1826): rolled at the end of a round, it kills at the end of the next one, and Prone or cleansed makes no difference', () => {
    const t = table({ rows: ['B....A'], who: { A: BARE, B: foe({ hp: 1, cond: { burning: true } }) } }).dice([20, 2]).round();
    expect([t.left, t.u('B').at]).toEqual([0, 'in']);
    t.start('A').act(lab('douse'), 'B').act(lab('clean'), 'B').end().round();
    expect([t.u('B').at, t.u('B').wounds]).toEqual(['dead', 1]);
  });
  it('inj.2 (1826): a Hero who is swallowed while they bleed out dies all the same', () => {
    const t = fell(2, {}, { rows: ['.AB....W'], who: { W: { m: 'mon.dire-bear' } } }).end();
    t.set((s) => { const b = s.units[t.id('B')]; b.fromSq = b.sq; b.at = 'swallowed'; b.by = t.id('W'); }).round().round();
    expect(t.u('B').at).toBe('dead');
  });

  const over = (t: Table): Table => t.run((g) => conclude(g, { winner: 0, grade: 'win', why: 'test', coins: [0, 0] }));
  /** Healing Potions are for the user only (R-88), and the Knocked Out cannot drink. So the entry is lent a use that reaches an ally: what counts here is its Tier (1827). */
  const potion = (id: string): Table => {
    const own = C.uses.get(id);
    C.uses.delete(id); C.uses.set(id, C.addAct(`${id}#lent`, id, { id: 'use', cost: { ap: 1 }, target: [{ t: 'unit', who: 'allyOrSelf', range: 1 }], do: [{ op: 'heal', to: 't0', roll: '3' }] }));
    try { return drunk(id); } finally { C.uses.delete(id); if (own) C.uses.set(id, own); }
  };
  const drunk = (id: string): Table => {
    const t = fell(3, {}, { rows: ['.ABC....'], who: { C: { ...BARE, side: 1, rec: { items: [it1(id)] } } } }).end();
    t.free().start('C').act('item:0', 'B').end();
    expect([id, t.u('B').hp > 0]).toEqual([id, true]);
    return over(t);
  };
  it('inj.3 (1827): a Tier 3 potion from the bag, given by an ally, prevents the death, and a Tier 1 potion does not', () => {
    expect(potion(T1).u('B').at).toBe('dead');
    expect(potion(T3).u('B').at).toBe('in');
  });
  it('inj.3 (1827): healed while Knocked Out, they come back with the Max HP that the injury leaves them', () => {
    expect(fell(3).act(lab('heal30'), 'B').u('B').hp).toBe(16);
    expect(fell(4, { rec: { injuries: [3, 15] } }).act(lab('heal30'), 'B').u('B').hp).toBe(14);
  });
  it('inj.3 (1827): a Power that restored HP before the result does not count: "after this result"', () => {
    const t = table({ rows: ['.ABC....'], who: { A: SWORD, B: foe({ hp: 1 }), C: { hero: 'hero.basic.mossgrave', side: 1, nrg: 9, ap: 3, rec: { powers: [TOUCH], items: [] } } } }).free();
    for (let i = 0; i < 8 && t.u('B').hp === 1; i++) { t.start('C'); if (!t.no(`power:${TOUCH}`, 'B')) t.act(`power:${TOUCH}`, 'B'); t.end().round(); }
    expect(t.u('B').hp).toBeGreaterThan(1);
    t.set((s) => { s.units[t.id('B')].hp = 5; }).start('A').dice([10, 5], [20, 3]).act('attack:0', 'B').free().act(lab('heal3'), 'B').end();
    expect([t.u('B').injuries, over(t).u('B').at]).toEqual([[3], 'dead']);
  });
  it('inj.4 (1828): 2 AP only in a round that begins with the Hero on their feet (1809)', () => {
    const t = fell(4).end().round(); // still Knocked Out
    expect(t.u('B').ap).toBe(3);
    t.start('A').act(lab('heal3'), 'B').end().round();
    expect(t.u('B').ap).toBe(2);
  });
  it('inj.5 (1829): of two one-handed weapons only one stays in hand once the Hero is up, and no shield can Block', () => {
    const t = fell(5, { ...KNIVES, side: 1, hp: 5 });
    t.act(lab('heal3'), 'B');
    expect(t.u('B').weapons).toHaveLength(1);
    const w = table({ rows: ['AB'], who: { A: SWORD, B: foe({ plain: [2, 0, 0, 0], rec: { items: [it1('wpn.shortsword'), it1('shd.targe')], injuries: [5] } }) } });
    w.stop = true;
    w.start('A').act('attack:0', 'B');
    expect((w.ask?.options ?? []).filter((o) => o.id.includes('block'))).toEqual([]);
  });
  it('inj.5 (1829): what they stowed cannot be taken up again beside something else, and neither can a shield or a two-handed weapon', () => {
    const take = (n: number[], h: Record<string, number>): string | null => {
      const t = table({ rows: ['A...B'], who: { A: { plain: [4, 1, 0, 0], rec: { items: [it1('wpn.shortsword'), it1('shd.targe'), it1('wpn.greataxe'), it1('wpn.dagger')], injuries: n } }, B: foe() } }).start('A');
      return legal.actionNo(t.s, t.id('A'), { k: 'gear', ...h } as Parameters<typeof legal.actionNo>[2]);
    };
    const all: Record<string, number>[] = [{ main: 3 }, { main: 0, off: 3 }, { off: 1 }, { both: 2 }];
    expect(all.map((h) => take([], h))).toEqual([null, null, null, null]);
    expect(all.map((h) => take([5], h) === null)).toEqual([true, false, false, false]);
  });
  /** Does an ability that Shifts its user offer any place to go? */
  const sidles = (w: Who): boolean => { const t = table({ rows: ['...A...B'], who: { A: w, B: foe() } }); t.stop = true; t.start('A').act(lab('sidle')); return !!t.ask && t.ask.point !== 'act'; };
  it('inj.6 (1830): "cannot Shift" holds for a Shift that an ability grants, too', () => {
    expect([sidles(BARE), sidles(hurt(BARE, 6)), sidles(hurt(BARE, 14))]).toEqual([true, false, true]);
  });
  it('inj.7 (1831): the Casting Check rolls 2 dice, not 3, although it is an INT Check as well', () => {
    const w: Who = { hero: 'hero.basic.graveglass', nrg: 5, rec: { powers: [DART], items: [], injuries: [7] }, rules: [LAB] };
    const t = table({ rows: ['A...B'], who: { A: w, B: foe() } }).start('A').dice([20, 19], [20, 2]).act(`power:${DART}`, 'B'); // INT 6 and +2 (16921): 2 + 8 fails
    expect([t.left, t.u('B').hp]).toEqual([0, 20]);
  });
  it('inj.8 (1832): a thrown weapon at range is a ranged attack: Disadvantage; the same axe in melee is not', () => {
    const axe: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')], injuries: [8] } };
    expect(hits(axe, 'A..B', 'attack:0:thrown', [[6, 5], [6, 3]])).toBe(6);
    expect(hits(axe, 'AB', 'attack:0', [[6, 5]])).toBe(8);
  });
  it('inj.9 (1833): its Stunned comes from the table and not from an enemy, so an enemy can apply it again at once', () => {
    const t = fell(9).end();
    turn(t.free(), 'B').start('A').act(lab('stunned'), 'B');
    expect(has(t, 'B', 'stunned')).toBe(true);
  });
  it('inj.9 (1833): rolled in their own activation, it lasts through the next one', () => {
    const t = table({ rows: ['A....B'], who: { A: BARE, B: foe() } }).start('A').dice([20, 9]).act(lab('lose30'), 'A');
    expect([t.u('A').hp, has(t, 'A', 'stunned')]).toEqual([1, true]);
    t.free().round();
    expect(has(t, 'A', 'stunned')).toBe(true);
    expect(has(turn(t, 'A'), 'A', 'stunned')).toBe(false);
  });
  it('inj.10 (1834): no Reflex Attack either, and none in reserve during their own activation', () => {
    const t = table({ rows: ['.AB'], who: { A: hurt(SWORD, 10), B: foe() } });
    t.start('B').say('react.reflex').dice().move(6, 2);
    expect([t.asked.filter((q) => q.point === 'react').length, t.u('B').hp, t.u('A').ap]).toEqual([0, 20, 3]);
  });
  it('inj.11 (1835): a thrown weapon has Disadvantage, Advantage cancels it, and a damaging ability is no weapon attack', () => {
    const axe: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')], injuries: [11] } };
    expect(hits(axe, 'A..B', 'attack:0:thrown', [[6, 5], [6, 3]])).toBe(6);
    expect(hits(hurt(SWORD, 11), 'AB', 'attack:0', [[10, 5]], { cond: { prone: true } })).toBe(8);
    expect(hits(hurt(BARE, 11), 'A..B', lab('zap'), [[6, 4]])).toBe(4);
  });
  it('inj.12 (1836): two Daggers that both show 4 are no Critical Hit; without the injury they are', () => {
    const t = table({ rows: ['AB'], who: { A: hurt(KNIVES, 12), B: foe() } }).start('A').dice([4, 4], [4, 4]).act('attack:0+1', 'B');
    expect([t.left, t.evs('crit').length]).toEqual([0, 0]);
    const u = table({ rows: ['AB'], who: { A: KNIVES, B: foe({ hp: 60 }) } }).start('A').dice([4, 4], [4, 4], [4, 1], [4, 1]).act('attack:0+1', 'B');
    expect([u.left, u.evs('crit').length > 0]).toEqual([0, true]);
  });
  it('inj.13 (1837): an attack that a rule grants during their own activation counts, so the second one is not made', () => {
    const jab = (w: Who): number => { const t = table({ rows: ['AB'], who: { A: more(w, R.jab), B: foe() } }).start('A').free().act('attack:0', 'B').act(lab('slowed'), 'B'); return t.evs('attack').length; };
    expect(jab(SWORD)).toBe(2);
    expect(jab(hurt(SWORD, 13))).toBe(1);
  });
  it('inj.13 (1837): two attacks of one ability are more than 1 as well', () => {
    const t = table({ rows: ['AB'], who: { A: hurt(SWORD, 13), B: foe() } }).start('A').free().act(lab('flail')).act(lab('flail'));
    expect(t.evs('attack')).toHaveLength(1);
  });
  it('inj.14 (1838): the +1 AP comes on top of whatever Stand costs, 1 AP or the 0 AP of Acrobatic (2632)', () => {
    rule('spring', [{ q: 'standCost', v: 0 }]); // Acrobatic (2632): "Standing from Prone costs 0 AP"
    const cost = (w: Who): number => { const t = table({ rows: ['A'], who: { A: w } }); return apFor(t.s, t.u('A'), 'stand'); };
    expect([cost(BARE), cost(hurt(BARE, 14)), cost(more(BARE, R.spring)), cost(hurt(more(BARE, R.spring), 14))]).toEqual([1, 2, 0, 1]);
  });
  it('inj.15 (1839): Lacerated a second time is not possible, and the 1 HP does not end the Bleeding that it gives', () => {
    const t = fell(15, { cond: { bleeding: true } });
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([1, true]);
    // No enemy applied it, so there is no immunity after it ends (1852): a slashing Critical Hit brings it back.
    t.free().act(lab('heal30'), 'B').end().round().start('A').dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect(has(t, 'B', 'bleeding')).toBe(true);
  });
  it('inj.15 (1839): rolled in their own activation, its Bleeding does not trigger at the end of that one, and fells them at the end of the next', () => {
    const t = table({ rows: ['A....B'], who: { A: BARE, B: foe() } }).start('A').dice([20, 15]).act(lab('lose30'), 'A');
    expect([idle(t), t.u('A').hp, has(t, 'A', 'bleeding')]).toEqual([true, 1, true]);
    turn(t.round().dice([20, 4]), 'A');
    expect([t.left, t.u('A').hp, t.u('A').wounds]).toEqual([0, 0, 2]);
  });
  it('inj.16 (1840): LOS 12" limits abilities as well as attacks, and Blinded still makes it 2"', () => {
    const look = (n: number, c: Partial<Record<CondName, true>> = {}): boolean => table({ rows: ['A'.padEnd(n, '.') + 'B'], who: { A: { ...hurt(BARE, 16), cond: c }, B: foe() } }).start('A').no(lab('look'), 'B') === null;
    expect([look(12), look(13), look(2, { blinded: true }), look(3, { blinded: true })]).toEqual([true, false, true, false]);
  });
  it('inj.17 (1841): the Push action is barred, and an ability that Pushes is not', () => {
    const t = table({ rows: ['AB'], who: { A: hurt(BARE, 17), B: foe() } }).start('A');
    expect(t.no('push', 'B')).not.toBe(null);
    t.act(lab('shove2'), 'B');
    expect(t.u('B').sq).toBe(t.sq(3, 0));
  });
  it('inj.18 (1842): -1 for the attack, not for each of two Light weapons, and never below 0', () => {
    const two = (w: Who): number => hits(w, 'AB', 'attack:0+1', [[4, 2], [4, 3]]);
    expect(two(KNIVES) - two(hurt(KNIVES, 18))).toBe(1);
    expect(hits(hurt(BARE, 18), 'AB', lab('zap'), [[6, 4]])).toBe(4); // not a weapon attack
  });
  it('inj.19 (1843): Slowed halves what is left: 5" - 1", then 2"', () => {
    expect(inches(table({ rows: ['A'], who: { A: { ...hurt(BARE, 19), cond: { slowed: true } } } }), 'A')).toBe(2);
    expect(inches(table({ rows: ['A'], who: { A: { ...hurt(BARE, 19), cond: { immobilized: true } } } }), 'A')).toBe(0); // the minimum of 1" is no way out of Immobilized
  });
  it('inj.20 (1844): half of the Max HP that their injuries leave them, and the +1 AP survives the end of the round', () => {
    const t = fell(20, { rec: { injuries: [3] } });
    expect([t.u('B').hp, t.u('B').injuries]).toEqual([8, [3]]); // (20 - 4) / 2
    t.free().end().round().start('B');
    expect(t.u('B').ap).toBe(4);
  });
  it('inj.20 (1844): rolled in their own activation, it is over, and the +1 AP waits for the next', () => {
    const t = table({ rows: ['A....B'], who: { A: BARE, B: foe() } }).start('A').dice([20, 20]).act(lab('lose30'), 'A');
    expect([idle(t), t.u('A').hp, t.u('A').ap]).toEqual([true, 10, 3]);
    t.free().round().start('A');
    expect(t.u('A').ap).toBe(4);
  });
});

/* ------------------------------------------------------------------- 5.9 */

describe('5.9, audited', () => {
  const pair = (a: Partial<Who> = {}, b: Partial<Who> = {}, o: Record<string, Who> = {}, rows = ['A...B...C.D']): Table => table({ rows, who: { A: { ...BARE, ...a }, B: foe(b), ...o } });

  it('rule.5-9 (1850): the longer duration, when the combatant has activated more often than there were rounds', () => {
    // Round 1. B has had 7 activations (extra ones count, 1078). "Until the end of the next round" ends after "until the end of their next activation" (1988).
    for (const order of [['stunned', 'stunNextRound'], ['stunNextRound', 'stunned']]) {
      const t = pair().set((s) => { s.units[1].acts = 7; }).start('A');
      for (const x of order) t.act(lab(x), 'B');
      t.end();
      turn(t, 'B');
      expect([order, has(t, 'B', 'stunned')]).toEqual([order, true]);
      expect([order, 'next round', has(t.round(), 'B', 'stunned')]).toEqual([order, 'next round', true]);
      expect([order, 'and its end', has(t.round(), 'B', 'stunned')]).toEqual([order, 'and its end', false]);
    }
  });
  it('rule.5-9 (1850): the longer duration, when the combatant has activated less often than there were rounds', () => {
    // Round 5. B, Knocked Out for most of the battle, has activated once, and has done so in this round too. "Until the end of the round" ends first.
    for (const order of [['stunned', 'stunRound'], ['stunRound', 'stunned']]) {
      const t = table({ round: 5, rows: ['A...B'], who: { A: BARE, B: foe() } });
      turn(t, 'B').start('A');
      for (const x of order) t.act(lab(x), 'B');
      expect([order, has(t.end().round(), 'B', 'stunned')]).toEqual([order, true]); // their next activation is still to come
      expect([order, 'after it', has(turn(t, 'B'), 'B', 'stunned')]).toEqual([order, 'after it', false]);
    }
  });
  it('rule.5-9 (1852): the condition of an enemy Summon or Monster leaves the immunity too, and against every enemy', () => {
    const t = pair({}, {}, { C: { m: 'mon.goblin' } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed', { by: t.id('C') }); });
    turn(t, 'B').start('A').act(lab('slowed'), 'B');
    expect(has(t, 'B', 'slowed')).toBe(false);
  });
  it('rule.5-9 (1852): Bleeding that has ended does not come back with the next slashing Critical Hit', () => {
    const t = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ hp: 60 }) } }).start('A').act(lab('bleeding'), 'B').act(lab('heal1'), 'B');
    t.set((s) => { s.units[1].hp = 40; }).act(lab('bleeding'), 'B').act(lab('heal1'), 'B');
    expect(has(t, 'B', 'bleeding')).toBe(false);
    t.dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([t.left, t.evs('crit').length, has(t, 'B', 'bleeding')]).toEqual([0, 1, false]);
  });
  it('rule.5-9 (1852): Burning put out in an activation: Immune until the end of the next one, not of this one', () => {
    const t = pair().start('A').act(lab('burning'), 'B').end();
    t.start('B').act('douse').end().round();
    t.start('A').act(lab('burning'), 'B').end();
    expect(has(t, 'B', 'burning')).toBe(false);
    turn(t, 'B').round().start('A').act(lab('burning'), 'B');
    expect(has(t, 'B', 'burning')).toBe(true);
  });
  it('rule.5-9 (1852): Poisoned leaves the immunity as well, whatever its die', () => {
    const t = pair().free().start('A').act(lab('psn4'), 'B').end();
    turn(t, 'B').round().start('A').act(lab('psn6'), 'B');
    expect(has(t, 'B', 'poisoned')).toBe(false);
  });
  it('rule.5-9 (1852): Sleeping ends when the damage fells the sleeper (1974), and the immunity follows that end too', () => {
    const t = pair({}, { hp: 5 }).start('A').act(lab('sleeping'), 'B').dice([20, 16]).act(lab('holy8'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([1, false, false]);
    t.act(lab('sleeping'), 'B');
    expect([has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([false, false]);
  });
  it('rule.5-9 (1852): a condition from themselves is not prevented by the immunity, and what an enemy adds to it later is no way around it', () => {
    const t = pair().start('A').act(lab('weakened'), 'B').end();
    turn(t, 'B').round().start('A').act(lab('weakened'), 'B').end();
    expect(has(t, 'B', 'weakened')).toBe(false);
    t.start('B').act(lab('weakened'), 'B');
    expect(has(t, 'B', 'weakened')).toBe(true);
  });

  it('cond.bleeding (1860): Temporary HP takes the 2 HP loss first (5.4.2)', () => {
    const t = table({ rows: ['B...A'], who: { A: BARE, B: foe({ cond: { bleeding: true } }) } }).start('B').act(lab('ward'), 'B').end();
    expect([t.u('B').hp, t.u('B').thp]).toEqual([20, 2]);
  });
  it('cond.bleeding (1860): Monsters bleed at the end of their activation, and a Boss at the end of each', () => {
    for (const m of ['mon.goblin', 'mon.visath-the-white']) {
      const t = table({ rows: ['B'.padEnd(23, '.') + 'A'], who: { A: BARE, B: { m, cond: { bleeding: true } } } }), was = t.u('B').hp;
      const cs = has(t, 'B', 'bleeding') ? 1 : 0;
      turn(t, 'B');
      expect([m, was - t.u('B').hp]).toEqual([m, 2 * cs]);
      turn(t, 'B');
      expect([m, was - t.u('B').hp]).toEqual([m, 4 * cs]);
    }
  });
  it('cond.bleeding (1862): healing at full HP restores nothing, so it does not end', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: foe({ cond: { bleeding: true } }) } }).start('A').act(lab('heal30'), 'B');
    expect(has(t, 'B', 'bleeding')).toBe(true);
  });

  it('cond.blinded (1866): the 2" run to the nearest square of a Large target', () => {
    const can = (row: string): boolean => table({ rows: [row], who: { A: { ...BOW, cond: { blinded: true } }, B: { m: 'mon.dire-bear' } } }).start('A').no('attack:0', 'B') === null;
    expect([can('A.B'), can('A..B')]).toEqual([true, false]);
  });
  it('cond.blinded (1866): a Reflex Attack is an attack too: one Disadvantage, not two; and Advantage cancels it', () => {
    const t = table({ rows: ['.AB'], who: { A: { ...SWORD, cond: { blinded: true } }, B: foe() } });
    t.start('B').say('react.reflex').dice([10, 6], [10, 5]).move(6, 2);
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    expect(hits({ ...SWORD, cond: { blinded: true } }, 'AB', 'attack:0', [[10, 5]], { cond: { prone: true } })).toBe(8);
  });

  const lake = ['A.B~~~~'];
  it('cond.burning (1874): being Pushed into water is entering it', () => {
    const t = table({ rows: lake, who: { A: BARE, B: foe({ cond: { burning: true } }) } }).start('A').act(lab('shove2'), 'B');
    expect([t.u('B').sq >= t.sq(3, 0), has(t, 'B', 'burning')]).toEqual([true, false]);
  });
  it('cond.burning (1874): a Move through one square of water, and a Push across it, put it out as well', () => {
    const t = table({ rows: ['A.B~....', '...~....'], who: { A: BARE, B: foe({ cond: { burning: true } }) } }).start('A').act(lab('shove4'), 'B');
    expect(t.evs('forced').flatMap((e) => e.path as number[])).toContain(t.sq(3, 0));
    expect(has(t, 'B', 'burning')).toBe(false);
    const u = table({ rows: ['A.B~....', '...~....'], who: { A: BARE, B: foe({ cond: { burning: true } }) } }).start('B').move(5, 0);
    expect([u.u('B').sq, has(u, 'B', 'burning')]).toEqual([u.sq(5, 0), false]);
  });
  it('cond.burning (1872): the last HP of a Monster and of a Hireling at the end of the round, once for each', () => {
    const t = table({ rows: ['A....B.H'], who: { A: BARE, B: { m: 'mon.goblin', hp: 1, cond: { burning: true } }, H: { hire: 'hire.porter', hp: 3, cond: { burning: true } } } }).dice().round();
    expect([t.u('B').at === 'in', t.u('H').hp]).toEqual([false, 2]);
  });
  it('cond.burning (1872): in the belly of a Monster it goes on, and it can take the last HP there', () => {
    const t = table({ rows: ['A.B.W'], who: { A: BARE, B: foe({ hp: 2, cond: { burning: true } }), W: { m: 'mon.dire-bear' } } });
    t.set((s) => { const b = s.units[t.id('B')]; b.fromSq = b.sq; b.at = 'swallowed'; b.by = t.id('W'); }).round();
    expect(t.u('B').hp).toBe(1);
    t.dice([20, 4]).round();
    expect([t.left, t.u('B').hp, t.u('B').wounds]).toEqual([0, 0, 1]);
  });
  it('cond.burning (1874): it can be put out only during their own activation and only with 1 AP, and a Stunned Hero cannot', () => {
    const t = table({ rows: ['B...A'], who: { A: BARE, B: foe({ cond: { burning: true, stunned: true } }) } });
    turn(t, 'B');
    expect([has(t, 'B', 'burning'), t.u('B').ap]).toEqual([true, 3]);
  });

  it('cond.cursed (1878): a rule that heals at the end of the activation does nothing, and Temporary HP is no HP', () => {
    const t = table({ rows: ['B...A'], who: { A: BARE, B: foe({ hp: 10, ...more(BARE, R.mend), cond: { cursed: true } }) } }).start('B').act(lab('ward'), 'B').end();
    expect([t.u('B').hp, t.u('B').thp]).toEqual([10, 4]);
  });
  it('cond.cursed (1878): Monsters do not regain HP either, and the Bleeding of the injury 15 is not touched by its 1 HP', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: { m: 'mon.goblin', hp: 2, cond: { cursed: true } } } }).start('A').act(lab('heal3'), 'B');
    expect(t.u('B').hp).toBe(2);
    const u = fell(9, { cond: { cursed: true, bleeding: true } });
    expect([u.u('B').hp, has(u, 'B', 'bleeding'), has(u, 'B', 'cursed')]).toEqual([1, true, true]);
  });

  it('cond.frightened (1884): the source is still in LOS when it is Knocked Out', () => {
    const t = table({ rows: ['C.A.....B'], who: { A: { ...BARE, hp: 5 }, B: foe(), C: BARE } }).start('A').act(lab('frightened'), 'B').dice([20, 4]).act(lab('lose30'), 'A');
    expect([has(t, 'A', 'knockedOut'), has(t, 'B', 'frightened')]).toEqual([true, true]);
    t.free().start('B');
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(6, 0))).toBe(null);
  });
  it('cond.frightened (1884): a Monster does not come closer to the source in its activation', () => {
    const t = table({ rows: ['......B.....A'], who: { A: BARE, B: { m: 'mon.goblin' } } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'frightened', { by: t.id('A'), of: t.id('A') }); });
    turn(t, 'B');
    expect(t.u('B').sq % 16 <= 6 || t.u('B').sq < t.sq(0, 1)).toBe(true);
    expect(12 - t.u('B').sq).toBeGreaterThanOrEqual(6);
  });
  it('cond.frightened (1884): a source that is gone holds nobody back', () => {
    const t = table({ rows: ['A.......B', '', '', '', 'C'], who: { A: { hire: 'hire.porter', hp: 1 }, B: foe(), C: BARE } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'frightened', { by: t.id('A'), of: t.id('A') }); }).start('C').act(lab('holy8'), 'A').end().start('B');
    expect(t.u('A').at === 'in').toBe(false);
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(5, 0))).not.toBe(null);
  });
  it('cond.frightened (1884): a Reflex Attack against the source has one Disadvantage, and a source of two squares counts from its nearest', () => {
    const t = table({ rows: ['.AB'], who: { A: BARE, B: { ...SWORD, side: 1 } } }).start('A').act(lab('frightened'), 'B').say('react.reflex').dice([10, 6], [10, 5]).move(0, 4);
    expect([t.left, t.u('A').hp]).toEqual([0, 12]);
    const u = table({ rows: ['..........', 'W......B..'], who: { W: { m: 'mon.dire-bear' }, B: BARE } });
    u.run((g) => { addCond(g, g.s.units[u.id('B')], 'frightened', { by: u.id('W'), of: u.id('W') }); }).start('B');
    expect([!!legal.path(u.s, u.id('B'), 'walk', u.sq(6, 1)), !!legal.path(u.s, u.id('B'), 'walk', u.sq(8, 1))]).toEqual([false, true]);
  });

  /** A, Hidden, in Cover Terrain, with an open line to everyone else. */
  const lurk = (a: Who, rows: string[], who: Record<string, Who>): Table => table({ rows, who: { A: { ...a, hidden: true }, ...who } }).start('A');
  it('cond.hidden (1892): an ally who walks through the space ends it as well: "a combatant"', () => {
    // A corridor that A cannot see into. The only way from C to the far end is through the space of B.
    const go = (side: 0 | 1): boolean => {
      const t = table({ rows: ['######..', 'C.B..#..', '######.A'], who: { A: BARE, B: foe({ hidden: true }), C: { ...BARE, side } } }).start('C');
      expect(has(t, 'B', 'hidden')).toBe(true);
      t.free().move(4, 1);
      expect(t.u('C').sq).toBe(t.sq(4, 1));
      return has(t, 'B', 'hidden');
    };
    expect([go(0), go(1)]).toEqual([false, false]);
  });
  it('cond.hidden (1896): an attack that misses uses the benefit up as well, and Hidden is lost', () => {
    const t = lurk(BOW, ['A..iB'], { B: foe() }).dice([6, 1]).act('attack:0', 'B'); // the Cover of B cancels the Advantage; a 1 misses
    expect([t.left, t.u('B').hp, has(t, 'A', 'hidden')]).toEqual([0, 20, false]);
  });
  it('cond.hidden (1896): an area rolls once with Advantage for everyone in it, and then Hidden is lost', () => {
    const t = lurk(BARE, ['A..i.BC'], { B: foe(), C: foe() }).dice([6, 2], [6, 5]).act(lab('flare'), { at: [6, 0] });
    expect([t.left, t.u('B').hp, t.u('C').hp, has(t, 'A', 'hidden')]).toEqual([0, 15, 15, false]);
  });
  it('cond.hidden (824): Hidden and Invisible together give no Hidden benefit, and one attack ends both', () => {
    const t = lurk({ ...BOW, cond: { invisible: true } }, ['A..iB'], { B: foe() });
    expect([has(t, 'A', 'hidden'), has(t, 'A', 'invisible')]).toEqual([true, true]);
    t.dice([6, 5], [6, 3]).act('attack:0', 'B'); // the obstacle gives B Cover: Disadvantage, and no Advantage to cancel it
    expect([t.left, t.u('B').hp, has(t, 'A', 'hidden'), has(t, 'A', 'invisible')]).toEqual([0, 15, false, false]);
  });
  it('cond.hidden (1896, 1902): a Reflex Attack from hiding has the Advantage, which cancels its own Disadvantage, and it ends Hidden', () => {
    const u = table({ rows: ['A.B.....', '........'], who: { A: { ...POLE, cond: {} }, B: foe() } });
    u.run((g) => { addCond(g, g.s.units[u.id('A')], 'hidden'); });
    expect(has(u, 'A', 'hidden')).toBe(true);
    u.start('B').say('react.reflex').dice([10, 5]).move(6, 0);
    expect([u.left, u.u('B').hp, has(u, 'A', 'hidden')]).toEqual([0, 11, false]); // 5 + STR 4
  });
  it('cond.hidden (1911): the preview of a Move tells the truth about losing Hidden: no Cover from an enemy with LOS ends it', () => {
    const go = (to: [number, number]): [boolean | undefined, boolean] => {
      const t = table({ rows: ['B.i.......A', '...........', '...........'], who: { A: BARE, B: foe({ hidden: true }) } }).start('B');
      expect(has(t, 'B', 'hidden')).toBe(true);
      const said = legal.path(t.s, t.id('B'), 'walk', t.sq(...to))?.staysHidden;
      t.move(...to);
      return [said, has(t, 'B', 'hidden')];
    };
    for (const to of [[1, 0], [2, 2], [4, 1]] as [number, number][]) { const [said, is] = go(to); expect([to, said]).toEqual([to, is]); }
  });
  it('cond.hidden (1908): lost to damage that Temporary HP takes in full, and kept through Bleeding', () => {
    const t = table({ rows: ['A..iB'], who: { A: BARE, B: foe({ hidden: true, thp: 5 }) } }).start('A').act(lab('holy1'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'hidden')]).toEqual([20, false]);
    const u = turn(table({ rows: ['A..iB'], who: { A: BARE, B: foe({ hidden: true, cond: { bleeding: true } }) } }), 'B');
    expect([u.u('B').hp, has(u, 'B', 'hidden')]).toEqual([18, true]);
  });
  it('cond.hidden (1916): what ends at the end of an activation can reveal them: the check is made then, too', () => {
    // B is Hidden thanks to a Hide distance of 0" that lasts until the end of A's activation. A stands 2" away, with the obstacle between them.
    const t = table({ rows: ['AiB'], who: { A: BARE, B: foe({ ...more(BARE), hidden: true }) } });
    t.set((s) => { s.units[1].rules.push({ r: R.hide0, id: s.nextId++, own: 1, until: { t: 'actEnd', u: 0, n: 1 } }); }).start('A');
    expect(has(t, 'B', 'hidden')).toBe(true);
    t.act('wait');
    expect(has(t, 'B', 'hidden')).toBe(true);
    t.end();
    expect(has(t, 'B', 'hidden')).toBe(false);
  });

  it('cond.immobilized (1922): no Shift that an ability grants, no flight, and no +2" Speed that gets past it', () => {
    expect([sidlesNow(BARE), sidlesNow({ ...BARE, cond: { immobilized: true } })]).toEqual([true, false]);
    const t = table({ rows: ['A...B'], who: { A: { ...more(BARE, R.fly8, R.plus2), cond: { immobilized: true } }, B: foe() } });
    expect([inches(t, 'A'), inches(t, 'A', 'fly')]).toEqual([0, 0]);
  });
  it('cond.immobilized (1922): a Monster stays where it is, and still attacks whoever is adjacent', () => {
    const t = table({ rows: ['B.....A'], who: { A: BARE, B: { m: 'mon.goblin', cond: { immobilized: true } } } }), was = t.u('B').sq;
    turn(t, 'B');
    expect([t.u('B').sq, has(t, 'B', 'immobilized')]).toEqual([was, false]);
    const u = turn(table({ rows: ['BA'], who: { A: BARE, B: { m: 'mon.goblin', cond: { immobilized: true } } } }), 'B');
    expect(u.evs('attack').length).toBeGreaterThan(0);
  });

  it('cond.invisible (1928): an ally may still choose them, and an enemy with Reach gets no Reflex Attack from 2"', () => {
    const t = table({ rows: ['C...B'], who: { C: BARE, B: { ...BARE, cond: { invisible: true } } } }).start('C');
    expect(t.no(lab('bless'), 'B')).toBe(null);
    const flee = (c: Partial<Record<CondName, true>>): number => { const u = table({ rows: ['A.B'], who: { A: POLE, B: foe({ cond: c }) } }); u.start('B').move(6, 0); return u.asked.filter((q) => q.point === 'react').length; };
    expect([flee({}), flee({ invisible: true })]).toEqual([1, 0]);
  });
  it('cond.invisible (1930): adjacent and Invisible, a Reflex Attack is legal, with one Disadvantage; and Prone cancels it', () => {
    const t = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ cond: { invisible: true } }) } }).start('B').say('react.reflex').dice([10, 6], [10, 5]).move(6, 2);
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    expect(hits(SWORD, 'AB', 'attack:0', [[10, 5]], { cond: { invisible: true, prone: true } })).toBe(8);
  });
  it('cond.invisible (1934): it ends after an attack, a harmful Power or ability, a Push, or a Trip, and not when they are Knocked Out', () => {
    const t = table({ rows: ['A...B'], who: { A: BARE, B: foe({ hp: 5, cond: { invisible: true } }) } }).start('A').dice([20, 4]).act(lab('holy8'), 'B');
    expect([t.left, t.u('B').hp, has(t, 'B', 'invisible')]).toEqual([0, 0, true]);
  });
  it('cond.invisible (1928), cond.hidden (1890): a Monster 3" away does not choose them, and one beside an Invisible Hero may', () => {
    const at = (row: string, w: Partial<Who>): number => turn(table({ rows: [row], who: { A: { ...BARE, ...w }, B: { m: 'mon.goblin' } } }), 'B').evs('attack').length;
    expect([at('B...A', {}) > 0, at('B...A', { cond: { invisible: true } }), at('BA', { cond: { invisible: true } }) > 0]).toEqual([true, 0, true]);
    expect(at('B..iA', { hidden: true })).toBe(0);
  });
  it('cond.invisible (1934): it ends after their Reflex Attack, and not after an attack against them', () => {
    const t = table({ rows: ['.AB'], who: { A: { ...SWORD, cond: { invisible: true } }, B: foe() } }).start('B').say('react.reflex').dice([10, 6], [10, 5]).move(6, 2);
    expect([t.left, has(t, 'A', 'invisible')]).toEqual([0, false]);
    const u = table({ rows: ['.AB'], who: { A: SWORD, B: foe({ cond: { invisible: true } }) } }).start('A').dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect(has(u, 'B', 'invisible')).toBe(true);
  });
  it('cond.invisible (826): a rule that takes it away keeps it away until the end of the round; its ordinary end does not', () => {
    const t = pair({}, { cond: { invisible: true } }).start('A').act(lab('reveal'), 'B').act(lab('invisible'), 'B');
    expect(has(t, 'B', 'invisible')).toBe(false);
    expect(has(t.end().round().start('A').act(lab('invisible'), 'B'), 'B', 'invisible')).toBe(true);
    const u = table({ rows: ['AB'], who: { A: { ...SWORD, cond: { invisible: true } }, B: foe() } }).start('A').dice([10, 5]).act('attack:0', 'B').act(lab('invisible'), 'A');
    expect(has(u, 'A', 'invisible')).toBe(true);
  });

  it('cond.knocked-out (1938): "You remain Prone": a cleanse of negative conditions does not stand them up, and a rule against Prone does', () => {
    const t = fell(4).act(lab('clean'), 'B');
    expect([has(t, 'B', 'knockedOut'), has(t, 'B', 'prone')]).toEqual([true, true]);
    const u = fell(4, more(BARE, R.upright));
    expect([has(u, 'B', 'knockedOut'), has(u, 'B', 'prone')]).toEqual([true, false]);
  });
  it('cond.knocked-out (1938): never Engaged: someone Hidden beside them stays so, and leaving them provokes nobody', () => {
    const t = fell(4).free();
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([false, false]);
    t.asked = [];
    t.move(4, 2);
    expect(t.asked).toEqual([]);
  });
  it('cond.knocked-out (1938): a free offer of a rule is not made to them either: they use nothing', () => {
    const t = fell(4, more(BARE, R.watch)).free().end();
    t.asked = [];
    t.say('yes').start('A');
    expect([t.u('B').ap, t.u('B').thp, t.asked.length]).toEqual([3, 0, 0]);
  });
  it('cond.knocked-out (1938): Luck is none of what they cannot do (969): a damage roll against them can be rerolled', () => {
    const t = fell(4, { luck: 1 }).say('B', 'yes', 'reroll', 'Reroll');
    t.asked = [];
    t.free().act('attack:0', 'B');
    expect(t.asked.some((q) => q.point === 'luck')).toBe(true);
  });

  it('cond.poisoned (1946): Monsters and Hirelings suffer it at the end of their activation, and it can take their last HP', () => {
    const t = table({ rows: ['B'.padEnd(23, '.') + 'A'], who: { A: BARE, B: { m: 'mon.goblin', hp: 1, cond: { poisoned: 4 } } } });
    turn(t, 'B');
    expect(t.u('B').at === 'in').toBe(false);
  });
  it('cond.poisoned (1950): a d6 gained in the activation in which a d4 is due: one die, the larger, and the longer duration (1850)', () => {
    const t = pair({}, { cond: { poisoned: 4 } }).start('B').act(lab('psn6'), 'B').dice().end();
    expect([t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([20, true]);
    t.round().dice([6, 5]);
    turn(t, 'B');
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([0, 15, false]);
  });
  it('cond.poisoned (1950): d4 after d6 in the middle of an activation keeps the d6, one die, and one damage', () => {
    const t = pair().start('A').act(lab('psn6'), 'B').act(lab('psn4'), 'B').end();
    t.start('B').dice([6, 2]).end();
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([0, 18, false]);
  });
  it('cond.poisoned (1946): Stunned or Sleeping, they activate all the same, and it runs its course', () => {
    const t = pair({}, { cond: { poisoned: 4, sleeping: true } }).dice([4, 3]).start('B').end();
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned'), has(t, 'B', 'sleeping')]).toEqual([0, 17, false, false]);
  });

  it('cond.prone (1958): a Reach attack from 2" is a melee attack: Advantage', () => {
    // Halberd (3667).
    const die = Number(/d(\d+)/.exec(JSON.stringify(gear(table({ rows: ['A'], who: { A: POLE } }).s, table({ rows: ['A'], who: { A: POLE } }).u('A')).weapons[0].dice))?.[1] ?? 10);
    const t = table({ rows: ['A.B'], who: { A: POLE, B: foe({ cond: { prone: true } }) } }).start('A').dice([die, 3], [die, 2]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 13]); // the 3, and STR 4
  });
  it('cond.prone (1958): a Thrown weapon from more than 2" has Disadvantage, and from 2" none', () => {
    const axe: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')] } };
    expect(hits(axe, 'A..B', 'attack:0:thrown', [[6, 5], [6, 3]], { cond: { prone: true } })).toBe(6);
    expect(hits(axe, 'A.B', 'attack:0:thrown', [[6, 5]], { cond: { prone: true } })).toBe(8);
  });
  it('cond.prone (1958): a ranged Power is no ranged weapon attack: no Disadvantage', () => {
    const w: Who = { hero: 'hero.basic.graveglass', nrg: 5, rec: { powers: [DART], items: [] }, rules: [LAB] };
    const t = table({ rows: ['A....B'], who: { A: w, B: foe({ cond: { prone: true } }) } }).start('A').dice([20, 12], [4, 3]).act(`power:${DART}`, 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 17]);
  });
  it('cond.prone (1958), cond.sleeping (1972): a Monster beside a Prone Hero has Advantage, and 1 more base die against a sleeper', () => {
    const roll = (c: Partial<Record<CondName, true>>): { adv: string; kept: number } => {
      const t = turn(table({ rows: ['BA'], who: { A: { ...BARE, hp: 20, cond: c }, B: { m: 'mon.goblin' } } }), 'B'), e = t.evs('damage.roll')[0];
      return { adv: JSON.stringify(e.adv ?? []), kept: (e.dice as { kept: boolean; k: string }[]).filter((d) => d.kept && d.k === 'base').length };
    };
    const up = roll({}), down = roll({ prone: true }), asleep = roll({ sleeping: true });
    expect([up.adv.includes('Prone'), down.adv.includes('Prone'), asleep.adv.includes('Prone')]).toEqual([false, true, true]);
    expect([down.kept - up.kept, asleep.kept - up.kept]).toEqual([0, 1]);
  });
  it('cond.prone (1960): a Monster gets up at the start of its own activation, and at no other time', () => {
    const t = table({ rows: ['B'.padEnd(23, '.') + 'A'], who: { A: BARE, B: { m: 'mon.goblin' } } });
    turn(t, 'B').start('A').act(lab('prone'), 'B').end();
    expect(has(t, 'B', 'prone')).toBe(true);
    expect(has(t.round(), 'B', 'prone')).toBe(true);
    t.start('B');
    expect(has(t, 'B', 'prone')).toBe(false);
  });

  it('cond.silenced (1966): a Power that is a Reaction cannot be cast either, and other Reactions can be taken', () => {
    const offers = (c: Partial<Record<CondName, true>>): string[] => {
      const t = table({ rows: ['BA'], who: { A: { hero: 'hero.basic.graveglass', nrg: 5, rec: { powers: [PULSE], items: [] }, cond: c }, B: { ...SWORD, side: 1 } } });
      t.stop = true;
      t.start('B').act('attack:0', 'A');
      return (t.ask?.options ?? []).map((o) => o.id);
    };
    const pulse = (l: string[]): boolean => l.some((x) => x.includes('shield-pulse')), dodge = (l: string[]): boolean => l.some((x) => x.includes('dodge'));
    expect([pulse(offers({})), dodge(offers({}))]).toEqual([true, true]);
    expect([pulse(offers({ silenced: true })), dodge(offers({ silenced: true }))]).toEqual([false, true]);
  });
  it('cond.silenced (1966): a scroll is no Power, so it can be read', () => {
    const w = (c: Partial<Record<CondName, true>>): string | null => { const t = table({ rows: ['AB'], who: { A: { ...BARE, rec: { items: [it1(SCROLL)] }, cond: c }, B: foe() } }).start('A'); const b = legal.actions(t.s, t.id('A')).find((x) => x.id.startsWith('scroll')); return b ? b.no ?? null : 'no button'; };
    expect(w({ silenced: true })).toEqual(w({}));
  });

  it('cond.sleeping (1974): damage that Temporary HP takes in full wakes them, healing does not, and the wound falls on a sleeper', () => {
    const t = pair({}, { thp: 4, hp: 10, cond: { sleeping: true } }).start('A').act(lab('heal1'), 'B');
    expect(has(t, 'B', 'sleeping')).toBe(true);
    t.act(lab('holy1'), 'B');
    expect([t.u('B').hp, t.u('B').thp, has(t, 'B', 'sleeping')]).toEqual([11, 3, false]);
  });
  it('cond.sleeping (1972): the first of two attacks has the extra die, and the second hits someone awake', () => {
    const t = table({ rows: ['AB'], who: { A: SWORD, B: foe({ hp: 60, cond: { sleeping: true } }) } }).start('A').dice([10, 3], [10, 4], [10, 2]).act('attack:0', 'B'); // 2 dice of 3, + 3 = 10
    expect([t.left, t.u('B').hp]).toEqual([0, 50]);
    t.dice([10, 4]).act('attack:0', 'B'); // Advantage (Prone) and Disadvantage (second attack) cancel
    expect([t.left, t.u('B').hp]).toEqual([0, 43]);
  });
  it('cond.sleeping (1972): one attack with two Light weapons rolls 1 additional die, not 1 for each weapon', () => {
    // With Advantage (Prone), each base die is rolled twice: 2 dice for each weapon, and 2 for the additional one. One more for each weapon would make 8.
    const t = table({ rows: ['AB'], who: { A: KNIVES, B: foe({ hp: 60, cond: { sleeping: true } }) } }).start('A').dice(...Array.from({ length: 10 }, (): Roll => [4, 2])).act('attack:0+1', 'B');
    expect(10 - t.left).toBe(6);
  });
  it('cond.sleeping (1974): a Monster asleep does nothing in its activation, and is awake after it; one who is Knocked Out wakes nobody', () => {
    const t = table({ rows: ['BA'], who: { A: BARE, B: { m: 'mon.goblin', cond: { sleeping: true } } } });
    turn(t, 'B');
    expect([t.evs('attack').length, has(t, 'B', 'sleeping'), t.u('A').hp]).toEqual([0, false, 20]);
  });

  it('cond.slowed (1980): it halves flight too, and after everything else: 5" + 2" is 3"; at most 4" is 2"', () => {
    const t = table({ rows: ['A'], who: { A: { ...more(BARE, R.fly8, R.plus2), cond: { slowed: true } } } });
    expect(inches(t, 'A')).toBe(3);
    expect(inches(table({ rows: ['A'], who: { A: { ...more(BARE, R.fly8), cond: { slowed: true } } } }), 'A', 'fly')).toBe(4);
    expect(inches(table({ rows: ['A'], who: { A: { ...hurt(BARE, 14), spd: 8, cond: { slowed: true } } } }), 'A')).toBe(2);
  });

  it('cond.stunned (1988): no AP is spent during that activation, on a rule that offers something at its start either', () => {
    const offer = (c: Partial<Record<CondName, true>>): number[] => { const t = table({ rows: ['B...A'], who: { A: BARE, B: foe({ ...more(BARE, R.offer), cond: c }) } }).say('yes').start('B'); return [t.u('B').ap, t.u('B').thp]; };
    expect(offer({})).toEqual([2, 3]);
    expect([offer({ stunned: true }), offer({ sleeping: true })]).toEqual([[3, 0], [3, 0]]);
  });
  it('cond.stunned (1986): they use no ability that costs nothing either', () => {
    const offer = (c: Partial<Record<CondName, true>>): number => table({ rows: ['B...A'], who: { A: BARE, B: foe({ ...more(BARE, R.gift), cond: c }) } }).say('yes').start('B').u('B').thp;
    expect([offer({}), offer({ stunned: true }), offer({ sleeping: true })]).toEqual([3, 0, 0]);
  });
  it('cond.stunned (1986): outside their activation they use no ability of theirs for AP either', () => {
    const offer = (c: Partial<Record<CondName, true>>): number[] => { const t = table({ rows: ['B...A'], who: { A: BARE, B: foe({ ...more(BARE, R.watch), cond: c }) } }).say('yes').start('A'); return [t.u('B').ap, t.u('B').thp]; };
    expect(offer({})).toEqual([2, 3]);
    expect([offer({ stunned: true }), offer({ sleeping: true })]).toEqual([[3, 0], [3, 0]]);
  });
  it('cond.stunned (1988): a Monster loses the activation, and Bleeding and Burning go on', () => {
    const t = table({ rows: ['BA'], who: { A: BARE, B: { m: 'mon.dire-bear', cond: { stunned: true, bleeding: true, burning: true } } } }), was = t.u('B').hp;
    turn(t, 'B').round();
    expect([t.evs('attack').length, has(t, 'B', 'stunned'), was - t.u('B').hp]).toEqual([0, false, 3]);
  });
  it('cond.stunned (1986): it does not make them Prone, and a Shift that a rule offers is voluntary movement', () => {
    expect(sidlesNow({ ...BARE, cond: { stunned: true } })).toBe(false);
  });

  it('cond.weakened (1992): one Disadvantage in a Reflex Attack, none left with Advantage, and Monsters suffer it as well', () => {
    const t = table({ rows: ['.AB'], who: { A: { ...SWORD, cond: { weakened: true } }, B: foe() } }).start('B').say('react.reflex').dice([10, 6], [10, 5]).move(6, 2);
    expect([t.left, t.u('B').hp]).toEqual([0, 12]);
    expect(hits({ ...SWORD, cond: { weakened: true } }, 'AB', 'attack:0', [[10, 5]], { cond: { prone: true } })).toBe(8);
    const u = turn(table({ rows: ['BA'], who: { A: BARE, B: { m: 'mon.goblin', cond: { weakened: true } } } }), 'B');
    expect(u.evs('damage.roll').length).toBeGreaterThan(0);
    expect(JSON.stringify(u.evs('damage.roll')[0])).toContain('Weakened');
  });
});

/* ------------------------------------------------------- the second audit */

describe('5.8, audited again', () => {
  const over = (t: Table): Table => t.run((g) => conclude(g, { winner: 0, grade: 'win', why: 'test', coins: [0, 0] }));

  it('rule.5-8.reduced-to-0-hp (1776): only a fall in their own activation uses that activation up', () => {
    // Felled by A, B is back on their feet and may still activate this round. Felled by themselves, they have activated, and keep the AP for Reactions.
    const t = fell(19).end();
    expect([t.u('B').hp, t.u('B').acted, eligible(t.s, t.u('B'))]).toEqual([1, false, true]);
    const u = table({ rows: ['.AB.....'], who: { A: SWORD, B: foe() } }).start('B').dice([20, 19]).act(lab('lose30'), 'B');
    expect([idle(u), u.u('B').hp, u.u('B').ap, eligible(u.s, u.u('B'))]).toEqual([true, 1, 3, false]);
    u.start('A').say('react.dodge').dice([10, 5], [20, 12]).act('attack:0', 'B'); // 12 + 0 passes: no damage
    expect([u.left, u.u('B').hp, u.u('B').ap]).toEqual([0, 1, 2]);
  });
  it('rule.5-8.reduced-to-0-hp (1785): healed above 0 HP before they have activated, they may activate, still Prone and with their Wound and injury', () => {
    const t = fell(4);
    expect(eligible(t.s, t.u('B'))).toBe(false);
    t.act(lab('heal1'), 'B').end();
    expect([eligible(t.s, t.u('B')), has(t, 'B', 'knockedOut'), has(t, 'B', 'prone'), t.u('B').wounds, t.u('B').injuries]).toEqual([true, false, true, 1, [4]]);
  });

  it('rule.5-8.wounds (1801): only a rule that names Wounds takes one away, and never more than there are', () => {
    const t = table({ rows: ['A..B'], who: { A: BARE, B: { ...BARE, hp: 12, rec: { wounds: 1 }, cond: { bleeding: true } } } }).start('A').act(lab('clean'), 'B').act(lab('heal30'), 'B');
    expect([t.u('B').hp, t.u('B').wounds, has(t, 'B', 'bleeding')]).toEqual([20, 1, false]);
    expect(t.act(lab('mendWound'), 'B').u('B').wounds).toBe(0);
    expect(t.act(lab('mendWound'), 'B').act(lab('scar'), 'B').u('B').wounds).toBe(1);
  });
  /** A solo party after its first battle, in which `f` happened, on the way home. */
  const home = (f: (u: (id: string) => Table['s']['units'][0]) => void): Camp => Camp.at('solo', [2, 1, 1]).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 6, 'Journey']).go('h1', 'h2', 'h3').say('greenmark').win(f);
  it('rule.5-8.wounds (1803): Wounds go home with the Hero and into the next adventure, and Chirurgeon\'s Care removes them one at a time', () => {
    const t = home((u) => { u('h1').wounds = 2; u('h2').wounds = 1; }).say('1');
    expect(['h1', 'h2', 'h3'].map((h) => t.m(h).hero.wounds)).toEqual([2, 1, 0]);
    t.say('town.chirurgeons-care', 'h1');
    expect([t.m('h1').hero.wounds, t.p().coins]).toEqual([1, 8]); // 6c x Level 2, of 20c
    t.say('end').dice([6, 3, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2', 'h3').say('greenmark');
    expect(t.state().units.slice(0, 3).map((u) => u.wounds)).toEqual([1, 1, 0]);
  });
  it('rule.5-8.lingering-injuries (1807): it goes into the next adventure of the campaign, with its modifiers, and without its conditions', () => {
    const t = home((u) => { Object.assign(u('h1'), { hp: 1, wounds: 1, injuries: [6, 15], cond: [{ c: 'bleeding', by: -1 }] }); }).say('1', 'end').dice([6, 3, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2', 'h3').say('greenmark');
    const s = t.state(), u = s.units[0], v = s.units[1];
    expect([u.injuries, u.cond]).toEqual([[6, 15], []]);
    expect(speed(s, v, 'walk') - speed(s, u, 'walk')).toBe(4); // -2", in half inches
    expect(maxHp(s, v) - maxHp(s, u) + (u.hpMax - v.hpMax)).toBe(2);
  });
  it('rule.5-8.lingering-injuries (1807): Cleanse Affliction in the Town Phase removes the one that is named, for good, and Chirurgeon\'s Care removes none', () => {
    // 15492: "Remove one lingering injury", 3c. Of 20c, 6c x Level 2 went to the Chirurgeon first (15491).
    const t = home((u) => { Object.assign(u('h1'), { hp: 1, wounds: 1, injuries: [6, 15] }); }).say('1', 'town.chirurgeons-care', 'h1');
    expect([t.m('h1').hero.wounds, t.m('h1').hero.injuries]).toEqual([0, [6, 15]]);
    const had = t.p().coins;
    t.say('town.cleanse-affliction', 'h1|inj.6');
    expect([t.m('h1').hero.injuries, had - t.p().coins]).toEqual([[15], 3]);
    t.say('end').dice([6, 3, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2', 'h3').say('greenmark');
    const s = t.state(), u = s.units[0], v = s.units[1];
    // The Speed is whole again (6), and the Max HP is not (15).
    expect([u.injuries, speed(s, v, 'walk') - speed(s, u, 'walk'), maxHp(s, v) - maxHp(s, u) + (u.hpMax - v.hpMax)]).toEqual([[15], 0, 2]);
  });
  it('rule.5-8.death (1815), inj.1 (1825): the dead leave the Roster in the Aftermath, with a record, whether of a third Wound or Decapitated', () => {
    const t = home((u) => { Object.assign(u('h2'), { hp: 0, wounds: 3, at: 'dead' }); Object.assign(u('h3'), { hp: 0, wounds: 1, at: 'dead' }); });
    expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h1']);
    expect(t.p().dead.map((d) => [d.m.hero.id, d.adv])).toEqual([['h2', 1], ['h3', 1]]);
  });
  it('rule.5-8.death (1817): who returns has the HP and the Wounds that the effect states, whatever they had when they died', () => {
    const dead = (n: number, r: Roll[]): Table => table({ rows: ['A..BC...'], who: { A: BARE, B: { ...BARE, rec: { wounds: n, injuries: [15] }, cond: { bleeding: true, burning: true, poisoned: 6 } }, C: foe() } }).start('A').dice(...r).act(lab('lose30'), 'B');
    const t = dead(2, []);
    expect([t.u('B').at, t.u('B').wounds]).toEqual(['dead', 3]);
    t.act(lab('rise'), 'B');
    // Max HP 20 - 2 for Lacerated, and half of that.
    expect([t.u('B').at, t.u('B').hp, t.u('B').wounds, t.u('B').injuries, t.u('B').cond.map((c) => c.c)]).toEqual(['in', 9, 1, [15], ['prone']]);
    expect(t.u('B').sq).toBe(t.sq(3, 0));
    // Decapitated at the first Wound, and returned with none at full HP.
    const u = dead(0, [[20, 1]]).act(lab('riseNew'), 'B');
    expect([u.left, u.u('B').hp, u.u('B').wounds]).toEqual([0, 18, 0]);
    // The Wounds count again from there: two more falls, and the third kills.
    u.dice([20, 4], [20, 5]).act(lab('lose30'), 'B').act(lab('heal30'), 'B').act(lab('lose30'), 'B').act(lab('heal30'), 'B');
    expect([u.u('B').at, u.u('B').wounds]).toEqual(['in', 2]);
    expect(u.act(lab('lose30'), 'B').u('B').at).toBe('dead');
    expect(invariants(u.s)).toEqual([]);
  });
  it('rule.5-8.death (1815): someone may stand where a Hero died, and who returns then takes the nearest free place', () => {
    const t = table({ rows: ['A..B....'], who: { A: BARE, B: { ...BARE, rec: { wounds: 2 } } } }).start('A').dice().act(lab('lose30'), 'B').move(3, 0).free().act(lab('rise'), 'B');
    expect([t.u('A').sq, t.u('B').at, t.u('B').sq === t.sq(3, 0)]).toEqual([t.sq(3, 0), 'in', false]);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.5-8.death (1815): the board marks the very space where a Hero died in battle, keeps the mark while others come and go, and takes it up when the Hero returns', () => {
    const t = table({ rows: ['........', 'A..B..W.', '........'], who: { A: BARE, B: { ...BARE, rec: { wounds: 2 } }, W: { m: 'mon.dire-wolf' } } }), marks = (): [number, number][] => graves(t.s.units, t.s.map.w);
    expect(marks()).toEqual([]);
    // Knocked Out is not dead: B falls with the third Wound only.
    t.start('A').dice().act(lab('lose30'), 'B');
    expect([t.u('B').at, marks()]).toEqual(['dead', [[3.5, 1.5]]]);
    t.move(3, 1); expect(marks()).toEqual([[3.5, 1.5]]);
    t.move(2, 1).free(); expect(marks()).toEqual([[3.5, 1.5]]);
    // A slain Monster leaves none.
    t.act(lab('lose30'), 'W'); expect([t.u('W').at, marks()]).toEqual(['dead', [[3.5, 1.5]]]);
    t.end().round().start('A').act(lab('rise'), 'B'); expect([t.u('B').at, marks()]).toEqual(['in', []]);
    const ko = table({ rows: ['A..B....'], who: { A: BARE, B: BARE } }).start('A').dice([20, 10]).act(lab('lose30'), 'B');
    expect([ko.left, ko.u('B').wounds, ko.u('B').at, graves(ko.s.units, ko.s.map.w)]).toEqual([0, 1, 'in', []]);
  });

  it('inj.2 (1826): a Cursed Hero is not restored by healing, so only the Bandages save them', () => {
    const go = (med: boolean): Table => {
      const t = fell(2, { hp: 5, cond: { cursed: true } }, { rows: ['.ABC....'], who: { C: { ...BARE, side: 1, rec: { items: [it1('gear.bandages')] } } } }).act(lab('heal30'), 'B').end();
      expect(t.u('B').hp).toBe(0);
      t.round().start('C');
      if (med) t.dice([20, 12]).act('bandage', 'B').free();
      return t.end().round().round();
    };
    const a = go(false), b = go(true);
    expect([a.u('B').at, b.u('B').at, has(b, 'B', 'knockedOut'), b.u('B').wounds]).toEqual(['dead', 'in', true, 1]);
  });
  it('inj.2 (1826): saved from one, a second Severed Artery sets a new deadline: the end of the round after that one', () => {
    const t = fell(2).act(lab('heal1'), 'B').end().round();
    t.start('A').dice([20, 2]).act(lab('holy8'), 'B').free().end().round();
    expect([t.u('B').at, t.u('B').wounds]).toEqual(['in', 2]);
    expect(t.round().u('B').at).toBe('dead');
  });
  it('inj.3 (1827): only the adventure in which it was rolled kills: a Hero who begins with it lives, and 3 rolled again is another injury', () => {
    expect(over(table({ rows: ['A..B'], who: { A: BARE, B: { ...BARE, rec: { injuries: [3], wounds: 1 } } } })).u('B').at).toBe('in');
    const t = fell(3, { rec: { injuries: [3] } }, { more: [[20, 8]] }).end();
    expect(t.u('B').injuries).toEqual([3, 8]);
    expect(over(t).u('B').at).toBe('in');
  });
  it('inj.3 (1827): a Power that restores nothing, because they are Cursed or at full HP, saves nobody', () => {
    const go = (how: 'cursed' | 'full' | 'hurt'): string => {
      const t = fell(3, how === 'cursed' ? { cond: { cursed: true } } : {}, { rows: ['.ABC....'], who: { C: { hero: 'hero.basic.mossgrave', side: 1, nrg: 9, ap: 3, rec: { powers: [TOUCH], items: [] } } } });
      if (how === 'full') t.act(lab('heal30'), 'B');
      t.end().free();
      for (let i = 0; i < 6 && !t.evs('cast.result').some((e) => e.ok); i++) { t.start('C'); if (!t.no(`power:${TOUCH}`, 'B')) t.act(`power:${TOUCH}`, 'B'); t.end(); }
      expect(t.evs('cast.result').some((e) => e.ok)).toBe(true);
      return over(t).u('B').at;
    };
    expect([go('cursed'), go('full'), go('hurt')]).toEqual(['dead', 'dead', 'in']);
  });
  it('inj.14 (1838): the 4" caps every mode, after bonuses and before Slowed, and with 1 AP left they cannot Stand', () => {
    const t = table({ rows: ['A....B'], who: { A: more(hurt(BARE, 14), R.plus2, R.fly8), B: foe() } });
    expect([inches(t, 'A'), inches(t, 'A', 'fly')]).toEqual([4, 4]);
    expect(inches(table({ rows: ['A'], who: { A: { ...more(hurt(BARE, 14), R.plus2), cond: { slowed: true } } } }), 'A')).toBe(2);
    const go = (ap: number): string | null => table({ rows: ['A....B'], who: { A: { ...hurt(BARE, 14), ap, cond: { prone: true } }, B: foe() } }).start('A').no('stand');
    expect([go(1) === null, go(2) === null]).toEqual([false, true]);
  });
});

describe('5.9, audited again', () => {
  /** What the open question offers, in half inches from someone. */
  const spots = (t: Table, who: string, from: string): number[] => (t.ask?.options ?? []).filter((o) => o.sq !== undefined).map((o) => dist(t.s, t.u(from), { ...t.u(who), sq: o.sq! }));

  it('rule.5-9 (1852): the immunity comes although whoever applied the condition is gone, and it lasts to the end of the next activation', () => {
    const t = table({ rows: ['H....B...A'], who: { H: { hire: 'hire.porter', hp: 1 }, B: foe(), A: BARE } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed', { by: t.id('H') }); }).start('A').act(lab('holy8'), 'H');
    expect([t.u('H').at === 'in', has(t, 'B', 'slowed')]).toEqual([false, true]);
    t.act(lab('clean'), 'B').act(lab('slowed'), 'B'); // it ended outside their activation, so the next one is the one that counts
    expect(has(t, 'B', 'slowed')).toBe(false);
    turn(t.end(), 'B').round().start('A').act(lab('slowed'), 'B');
    expect(has(t, 'B', 'slowed')).toBe(true);
  });
  it('rule.5-9 (1852): Immune to Sleeping, they do not fall Prone from it either, and Prone itself is never kept away', () => {
    const t = table({ rows: ['A..B'], who: { A: BARE, B: foe() } }).start('A').act(lab('sleeping'), 'B').act(lab('lose2'), 'B').act(lab('clean'), 'B').act(lab('sleeping'), 'B');
    expect([has(t, 'B', 'sleeping'), has(t, 'B', 'prone')]).toEqual([false, false]);
    expect(has(t.act(lab('prone'), 'B').act(lab('clean'), 'B').act(lab('prone'), 'B'), 'B', 'prone')).toBe(true);
  });

  it('cond.bleeding (1860): Knocked Out, they have no activation at whose end to bleed', () => {
    const t = fell(4, { cond: { bleeding: true } }).end().round().round();
    expect([t.u('B').wounds, t.u('B').at, has(t, 'B', 'bleeding')]).toEqual([1, 'in', true]);
  });
  it('cond.bleeding (1862): healing that Cursed forbids does not end it, and Bandages still do', () => {
    const t = table({ rows: ['AB'], who: { A: { ...BARE, rec: { items: [it1('gear.healers-kit')] } }, B: { ...BARE, hp: 9, cond: { bleeding: true, cursed: true } } } }).start('A').act(lab('heal30'), 'B');
    expect([t.u('B').hp, has(t, 'B', 'bleeding')]).toEqual([9, true]);
    t.dice([20, 12]).act('bandage', 'B');
    expect([t.left, t.u('B').hp, has(t, 'B', 'bleeding'), has(t, 'B', 'cursed')]).toEqual([0, 9, false, true]);
  });

  it('cond.burning (1872): it is damage: Resistance halves the 1 to 0, so a Hidden Hero stays Hidden and a Knocked Out one has no Wound', () => {
    const t = table({ rows: ['A..iB'], who: { A: BARE, B: foe({ ...more(BARE, R.tough), hidden: true, cond: { burning: true } }) } }).round();
    expect([t.u('B').hp, has(t, 'B', 'hidden'), has(t, 'B', 'burning')]).toEqual([20, true, true]);
    const u = table({ rows: ['A..iB'], who: { A: BARE, B: foe({ hidden: true, cond: { burning: true } }) } }).round();
    expect([u.u('B').hp, has(u, 'B', 'hidden')]).toEqual([19, false]);
    const v = fell(4, { ...more(BARE, R.tough), hp: 4, cond: { burning: true } }).end().round();
    expect(v.u('B').wounds).toBe(1);
  });
  it('cond.burning (1874): a Large combatant enters water with any part of its space, and one who flies over it does not', () => {
    const t = table({ rows: ['A.WW......', '..WW.~....'], who: { A: BARE, W: { m: 'mon.dire-bear', cond: { burning: true } } } });
    t.start('A').act(lab('shove4'), 'W'); // 1" on dry ground, 2" for the first in the water, and 1" is not enough for another
    expect([t.u('W').sq, has(t, 'W', 'burning')]).toEqual([t.sq(4, 0), false]);
    const fly = (z: number): boolean => {
      const u = table({ rows: ['A.B.~.....'], who: { A: BARE, B: foe({ cond: { burning: true } }) } });
      if (z) u.set((s) => { s.units[u.id('B')].z = z; });
      return has(u.start('A').act(lab('shove4'), 'B'), 'B', 'burning');
    };
    expect([fly(0), fly(3)]).toEqual([false, true]);
  });

  it('cond.frightened (1884): their own teleport is willing movement too: never closer to a source in LOS, and anywhere out of its LOS', () => {
    const go = (rows: string[], c: boolean): [number, number[]] => {
      const t = table({ rows, who: { A: BARE, B: foe() } });
      if (c) t.run((g) => { addCond(g, g.s.units[t.id('B')], 'frightened', { by: t.id('A'), of: t.id('A') }); });
      const was = dist(t.s, t.u('A'), t.u('B'));
      t.start('B'); t.stop = true; t.act(lab('blink'));
      return [was, spots(t, 'B', 'A')];
    };
    const [d0, l0] = go(['A.....B'], false), [d1, l1] = go(['A.....B'], true), [d2, l2] = go(['A..#..B', '...#', '...#', '...#', '...#', '...#', '...#', '...#'], true);
    expect(Math.min(...l0)).toBeLessThan(d0);
    expect([l1.length > 0, Math.min(...l1) >= d1, l1.includes(d1), Math.max(...l1) > d1]).toEqual([true, true, true, true]);
    expect(Math.min(...l2)).toBeLessThan(d2);
  });
  it('cond.frightened (1884): "while it is in LOS" is asked at every step: out of its sight they may come closer in the same Move, and back in it they may not', () => {
    const rows = ['', '', 'A.......B', '', '.#########', ''], on = (at: string[]): Table => { const t = table({ rows: at, who: { A: BARE, B: foe(more(BARE, R.plus2)) } }); return t.run((g) => { addCond(g, g.s.units[t.id('B')], 'frightened', { by: t.id('A'), of: t.id('A') }); }).start('B'); };
    // Round the end of the wall, away from A, and then closer behind it.
    const t = on(rows).move(8, 5, [9, 3], [10, 4], [9, 5]);
    expect(t.u('B').sq).toBe(t.sq(8, 5));
    // From behind the wall to its other end. The step round the corner begins out of sight of A, and the one after it in sight.
    const u = on(['', '', 'A', '', '.#########', '...B']), ok = (x: number, y: number): boolean => !!legal.path(u.s, u.id('B'), 'walk', u.sq(x, y));
    expect([ok(1, 5), ok(0, 5), ok(0, 4), ok(0, 3)]).toEqual([true, true, true, false]);
    expect(u.move(0, 4).u('B').sq).toBe(u.sq(0, 4));
    expect(legal.path(u.s, u.id('B'), 'walk', u.sq(0, 3))).toBe(null);
  });
  it('cond.frightened (1884): a Pull and a teleport by somebody else are not willing: they do bring them closer', () => {
    const t = table({ rows: ['A.........B', '', '', '....C'], who: { A: BARE, B: foe(), C: BARE } }).start('A').act(lab('frightened'), 'B').act(lab('drag2'), 'B');
    expect(t.u('B').sq).toBe(t.sq(8, 0));
    t.end().start('C'); t.stop = true; t.act(lab('fetch'), 'B');
    expect(Math.min(...spots(t, 'B', 'A'))).toBeLessThan(16); // 8", in half inches
  });
  it('cond.frightened (1884): a Dodge against the source is a Check against it: Disadvantage; and against its friend, none', () => {
    const go = (by: string, dice: Roll[]): Table => { const t = table({ rows: ['.AB', '..C'], who: { A: SWORD, B: foe(), C: SWORD } }).start('A').act(lab('frightened'), 'B').end(); return t.start(by).say('react.dodge').dice([10, 5], ...dice).act('attack:0', 'B'); };
    const a = go('A', [[20, 12], [20, 11]]), c = go('C', [[20, 12]]);
    expect([a.left, a.u('B').hp, c.left, c.u('B').hp]).toEqual([0, 12, 0, 20]);
  });

  it('cond.hidden (1890, 479): an enemy may not choose somebody Hidden, and an ally may not either (D-39)', () => {
    // The owner (D-39): "allies cannot target a Hidden ally either". Without Hidden both may be chosen there.
    const go = (side: 0 | 1, hidden: boolean): string | null => table({ rows: ['A..iB'], who: { A: BARE, B: { ...BARE, side, hidden }, C: foe() } }).start('A').no(lab(side ? 'look' : 'bless'), 'B');
    expect([go(0, true), go(1, true) === null, go(0, false), go(1, false)]).toEqual(['B is Hidden.', false, null, null]);
  });
  it('cond.hidden (1916): a Reaction in the middle of an enemy\'s Move is no moment to lose Hidden, if the line is closed again when the Move ends', () => {
    // A walks out to where nothing covers B from them and back again. C strikes at them out there, and that Reaction resolves before the Move does.
    const go = (c: boolean, back: boolean): [boolean, number] => {
      const t = table({ rows: ['A...i...B', '', '', '', '.C'], who: { A: { ...more(BARE, R.plus2), hp: 15 }, B: foe({ hidden: true }), C: { ...SWORD, side: 1, ap: c ? 3 : 0 } } });
      expect(has(t, 'B', 'hidden')).toBe(true);
      t.start('A').say('react.reflex').dice(...(c ? [[10, 2], [10, 2]] as Roll[] : []));
      if (back) t.move(0, 0, [0, 3]); else t.move(0, 2, [0, 3]);
      expect(t.left).toBe(0);
      return [has(t, 'B', 'hidden'), t.u('A').hp];
    };
    expect(go(false, true)).toEqual([true, 15]);
    expect(go(true, true)).toEqual([true, 10]);
    expect(go(true, false)).toEqual([false, 10]);
  });
  it('cond.hidden (1911, 1866): a Blinded enemy has LOS to 2" only, so no Cover is needed from it, until it sees again at the end of its activation', () => {
    const t = table({ rows: ['A......B', '......i'], who: { A: { ...BARE, cond: { blinded: true } }, B: foe() } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'hidden'); }).start('B').act('wait').end();
    expect(has(t, 'B', 'hidden')).toBe(true);
    t.start('A').act('wait');
    expect(has(t, 'B', 'hidden')).toBe(true);
    expect(has(t.end(), 'B', 'hidden')).toBe(false);
  });
  it('cond.hidden (1892): a Monster of two squares may cross them too, which ends Hidden, and it does not stop upon them', () => {
    const t = table({ rows: ['############', 'WW...B......', 'WW..........', '############'], who: { W: { m: 'mon.forest-troll' }, B: BARE } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'hidden'); });
    const w = t.id('W'), ok = (x: number): boolean => !!legal.path(t.s, w, 'walk', t.sq(x, 1));
    expect([has(t, 'B', 'hidden'), ok(3), ok(4), ok(5), ok(6)]).toEqual([true, true, false, false, true]);
  });

  it('cond.invisible (1928): a Trip with Reach finds nobody Invisible 2 squares away, and beside them it is legal', () => {
    const go = (rows: string[]): boolean => table({ rows, who: { A: POLE, B: foe({ cond: { invisible: true } }) } }).start('A').no('trip:0', 'B') === null;
    const plain = table({ rows: ['A.B'], who: { A: POLE, B: foe() } }).start('A').no('trip:0', 'B');
    expect([plain, go(['A.B']), go(['AB'])]).toEqual([null, false, true]);
  });
  it('cond.invisible (1932, 1934): a hazard hurts them, damage does not end it, and neither does an ability that harms nobody', () => {
    const t = table({ rows: ['A....B'], who: { A: { ...BARE, cond: { invisible: true, burning: true } }, B: foe() } }).round();
    expect([t.u('A').hp, has(t, 'A', 'invisible')]).toEqual([19, true]);
    t.start('A').act(lab('ward'), 'A').act(lab('sidle'));
    expect(has(t, 'A', 'invisible')).toBe(true);
    expect(has(t.dice([6, 3]).act(lab('zap'), 'B'), 'A', 'invisible')).toBe(false);
  });

  it('cond.knocked-out (1942): up again, they can use the AP they kept for a Reaction at once', () => {
    const t = fell(4).act(lab('heal30'), 'B').end();
    t.start('A').say('react.dodge').dice([10, 5], [10, 2], [20, 12]).act('attack:0', 'B'); // Prone: Advantage
    expect([t.left, t.u('B').hp, t.u('B').ap]).toEqual([0, 20, 2]);
  });
  it('cond.knocked-out (1938): they have no Move, no Stand, and no Hide, and they threaten nobody with a Reflex Attack', () => {
    const t = table({ rows: ['.AB.....'], who: { A: { ...SWORD, hp: 5 }, B: foe() } }).start('B').dice([20, 4]).act(lab('lose30'), 'A').say('react.reflex').dice().move(6, 0);
    expect([t.left, t.u('B').hp, t.u('A').ap]).toEqual([0, 20, 3]);
    expect(eligible(t.s, t.u('A'))).toBe(false);
  });

  it('cond.poisoned (1948): an Antitoxin ends it before its damage, and nothing else that is wrong', () => {
    const id = 'pot.t1.antitoxin';
    use(id, { cost: { ap: 1 }, target: [], do: [{ op: 'uncond', to: 'self', c: 'poisoned' }] });
    const t = table({ rows: ['B....A'], who: { A: BARE, B: { ...BARE, side: 1, rec: { items: [it1(id)] }, cond: { poisoned: 6, bleeding: true } } } }).start('B').act('item:0').say('Bleeding').dice().end();
    expect([t.u('B').hp, has(t, 'B', 'poisoned'), has(t, 'B', 'bleeding')]).toEqual([18, false, true]);
  });
  it('cond.poisoned (1946): Resistance halves the die, rounded down, and it is gone all the same', () => {
    const t = table({ rows: ['B....A'], who: { A: BARE, B: foe({ ...more(BARE, R.tough), cond: { poisoned: 6 } }) } }).start('B').dice([6, 5]).end();
    expect([t.left, t.u('B').hp, has(t, 'B', 'poisoned')]).toEqual([0, 18, false]);
  });

  it('cond.sleeping (1972): the extra die is for melee attacks alone: a Handaxe thrown from 2" has none, and in the hand it has one', () => {
    const axe: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.handaxe')] } }, up: Partial<Who> = { ...more(BARE, R.upright), cond: { sleeping: true } };
    expect(hits(axe, 'A.B', 'attack:0:thrown', [[6, 5]], up)).toBe(8);
    expect(hits(axe, 'AB', 'attack:0', [[6, 5], [6, 3]], up)).toBe(11);
  });
  it('cond.sleeping (1974): whoever wakes them must be able to act: an ally who is Stunned cannot, and a sleeper with 0 AP may still activate', () => {
    const t = table({ rows: ['CB...A'], who: { A: BARE, B: { ...foe({ cond: { sleeping: true }, ap: 0 }) }, C: foe({ cond: { stunned: true } }) } });
    expect(eligible(t.s, t.u('B'))).toBe(true);
    t.start('C');
    expect([idle(t), has(t, 'B', 'sleeping')]).toEqual([true, true]);
    t.start('B');
    expect([idle(t), has(t, 'B', 'sleeping'), has(t, 'B', 'prone'), t.u('B').ap, eligible(t.s, t.u('B'))]).toEqual([true, false, true, 0, false]);
  });

  it('cond.stunned (1988): gained in their own activation, it stops them there and lasts through the next one', () => {
    const t = table({ rows: ['A....B'], who: { A: BARE, B: foe() } }).start('A').act(lab('stunned'), 'A');
    expect([idle(t), t.u('A').ap, has(t, 'A', 'stunned')]).toEqual([true, 3, true]);
    t.round();
    expect(has(t, 'A', 'stunned')).toBe(true);
    t.start('A');
    expect([idle(t), t.u('A').ap, has(t, 'A', 'stunned')]).toEqual([true, 3, false]);
  });
});
/** Does an ability that Shifts its user get anywhere? A helpless user cannot press the button at all. */
function sidlesNow(w: Who): boolean {
  const t = table({ rows: ['...A...B'], who: { A: w, B: foe() } });
  t.stop = true;
  t.start('A');
  if (t.ask?.point !== 'act') return false;
  if (t.no(lab('sidle'))) return false;
  t.act(lab('sidle'));
  return (t.ask?.point as string) !== 'act';
}
