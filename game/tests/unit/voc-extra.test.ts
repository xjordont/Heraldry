// What content authors and auditors asked for after the first batches: details of weapon attacks (7.7) that no spec or handler can reach.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { handsNo } from '../../src/engine/actors.ts';
import { attackRoll } from '../../src/engine/attack.ts';
import { mockSrc } from '../../src/engine/odds.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.voc-extra.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
type Item = { e: string; q: number; qual?: string[] };
const hero = (items: (string | Item)[], ab: Abs, x: One = {}): One => ({ plain: ab, rec: { items: items.map((e) => (typeof e === 'string' ? { e, q: 1 } : e)) }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 99, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const fine = (e: string): Item => ({ e, q: 1, qual: ['qual.w.masterwork'] });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const buttons = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).map((b) => b.id);
const count = (t: Table, title: string): number => t.asked.filter((q) => q.title.startsWith(title)).length;
const gear = (t: Table, act: One): Table => t.decide({ n: t.s.ask!.n, act: { k: 'gear', ...act } as never });

beforeAll(async () => { await ready(); });

describe('one roll for several targets', () => {
  const both = ['..B.....', '.A......', '..C.....'];
  it('trait.graze (3588): everyone who Dodges a Sweep loses 2 HP, and whoever fails to Dodge suffers the damage instead', () => {
    const at = (): Table => put(both, { A: hero(['wpn.great-falchion'], [3, 0, 0, 0]), B: foe(), C: foe() }).start('A').say('react.dodge', 'react.dodge');
    const t = at().dice([10, 5], [10, 6], [20, 15], [20, 16]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([2, 2]);
    const u = at().dice([10, 5], [10, 6], [20, 15], [20, 3]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(u, 'B'), lost(u, 'C')].sort()).toEqual([2, 8]); // 5 + 3
  });
  it('trait.heavy (3589, 3595): a Critical Hit of a Sweep asks for each target, and what answers a hit answers each', () => {
    const r = rule('each', { on: [{ at: 'attackHit', do: [{ op: 'lose', to: 'tgt', roll: '1' }] }] });
    const at = (): Table => put(both, { A: hero(['wpn.greatscythe'], [5, 2, 0, 0], { rules: [r] }), B: foe(), C: foe() }).start('A');
    const t = at().say('prone', 'prone').dice([12, 12], [12, 12], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect(count(t, 'Heavy')).toBe(2);
    expect(['B', 'C'].map((x) => t.u(x).cond.some((c) => c.c === 'prone'))).toEqual([true, true]);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([21, 21]); // 12 + 2 + 1 + 5, and 1
    const plain = at().dice([12, 6], [12, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(count(plain, 'Heavy')).toBe(0);
    expect([lost(plain, 'B'), lost(plain, 'C')]).toEqual([13, 13]); // 6 + 1 + 5, and 1
  });
});

describe('a weapon without damage', () => {
  const at = (): Table => put(['.A...B..'], { A: hero(['wpn.net'], [1, 2, 0, 0]), B: foe() }).start('A');
  it('wpn.net (3690): no ability modifier makes damage out of "-", and a Check that only fails keeps the Net', () => {
    const t = at().dice([20, 19], [20, 5]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), t.evs('damage.roll').length, t.u('A').weapons.length]).toEqual([0, 0, 1]);
  });
  it('rule.7-7.thrown-weapons (3609): the Net is lost on a Critical Failure', () => {
    const t = at().dice([20, 19], [20, 1]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), t.u('A').weapons.length, t.u('A').items[0].q]).toEqual([0, 0, 0]);
  });
  it('wpn.weighted-cord (3585): Entangle on a weapon with dice still adds the modifier', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.weighted-cord'], [1, 2, 0, 0]), B: foe() }).start('A');
    t.dice([6, 3], [20, 4], [20, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBeGreaterThan(3);
  });
});

describe('two Light weapons', () => {
  it('trait.light (3590): two Hand Crossbows have a button, and so has a pair that a rule grants', () => {
    const t = put(['.A...B..'], { A: hero(['wpn.hand-crossbow', 'wpn.hand-crossbow'], [0, 3, 0, 0]), B: foe({ ap: 0 }) }).start('A');
    expect(buttons(t)).toContain('attack:0+1');
    t.say('1').dice([6, 3], [6, 5]).act('attack:0+1', 'B');
    expect(lost(t, 'B')).toBe(8);
    const r = rule('volley', { acts: [{ id: 'go', name: 'Volley', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'choose', how: 'ranged' }] }] });
    const u = put(['.A...B..'], { A: hero(['wpn.hand-crossbow', 'wpn.hand-crossbow'], [0, 3, 0, 0], { rules: [r] }), B: foe({ ap: 0 }) }).start('A');
    u.say('0+1', '0').dice([6, 4], [6, 2]).act(`ability:${r}#act.go`);
    expect(u.left).toBe(0);
    expect(lost(u, 'B')).toBe(7);
  });
  it('trait.light (3590): none for a Hand Crossbow and a Shortsword, which no one way of attacking fits', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.hand-crossbow', 'wpn.shortsword'], [2, 3, 0, 0]), B: foe() }).start('A');
    expect(buttons(t).filter((x) => x.includes('+'))).toEqual([]);
  });
});

describe('a material printed among the traits', () => {
  it('mat.elven (3622): the Elven Bow (4739) needs DEX 2, and a Longbow DEX 3', () => {
    const no = (e: string, dex: number): string | null => handsNo(put(['A'], { A: hero([e], [2, dex, 0, 0]) }).u('A'), { both: 0 });
    expect([no('itm.elven-bow', 2), no('itm.elven-bow', 1), no('wpn.longbow', 2), no('wpn.longbow', 3)]).toEqual([null, 'Needs DEX 2.', 'Needs DEX 3.', null]);
  });
});

describe('free attacks (3405)', () => {
  const grant = (name: string, free: boolean): string => rule(name, { acts: [{ id: 'go', name, cost: free ? {} : { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', ...(free ? { free: true as const } : {}) }] }] });
  const at = (r: string, ...more: string[]): Table => put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.battleaxe'], [3, 0, 0, 0], { rules: [r, ...more] }), B: { m: 'mon.goblin', hp: 1 }, C: foe() }).start('A');
  it('rule.7-2 (3405), trait.cleave (3583): a free attack that kills brings no Cleave, and one that costs AP does', () => {
    const free = grant('Free', true), paid = grant('Paid', false);
    const t = at(free).dice([10, 5]).act(`ability:${free}#act.go`, 'B');
    expect([t.u('B').hp, count(t, 'Cleave')]).toEqual([0, 0]);
    const u = at(paid).say('C').dice([10, 5], [10, 6], [10, 4]).act(`ability:${paid}#act.go`, 'B');
    expect(count(u, 'Cleave')).toBe(1);
    expect(lost(u, 'C')).toBe(7); // the second attack of the activation: the lower of 6 and 4, and 3
  });
  it('rule.7-2 (3405): nor does it bring another free attack by a rule, which an attack for AP does', () => {
    const free = grant('Free', true), more = rule('More', { on: [{ at: 'attackDamaged', once: 'round', do: [{ op: 'attack', who: 'self', at: 'enemies(self, adj, it != tgt)', how: 'melee', free: true, chain: false }] }] });
    const t = at(free, more).dice([10, 5]).act(`ability:${free}#act.go`, 'B');
    expect([t.left, lost(t, 'C')]).toEqual([0, 0]);
    const u = at(free, more).dice([10, 5], [10, 4]).act('attack:0', 'B');
    expect([u.left, lost(u, 'C')]).toEqual([0, 7]);
  });
});

describe('what is counted for each item', () => {
  it('mat.masterwork (3624): the second of two Handaxes has its own reroll after the first is lost', () => {
    const t = put(['.A...B..'], { A: hero([fine('wpn.handaxe'), fine('wpn.handaxe')], [2, 0, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1], [6, 1, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toHaveLength(1);
    t.dice([6, 1], [6, 3], [6, 5, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(7);
  });
  it('mat.masterwork (3624): one item has one reroll in a round, also after it has changed hands', () => {
    const t = put(['.AB.....'], { A: hero([fine('wpn.mace'), 'wpn.mace'], [3, 0, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1], [6, 4, 'Masterwork']).act('attack:0', 'B');
    gear(t, { main: 1, off: 0 });
    t.dice([6, 1], [6, 3]).act('attack:1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(7); // 4 + 3, and then a Total Miss
  });
  it('trait.agile (3582): the second attack with one Javelin is not the first with the other', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.javelin', 'wpn.javelin'], [2, 1, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1]).act('attack:0:thrown', 'B');
    t.dice([6, 4], [6, 3]).act('attack:0', 'B');
    t.set((s) => { s.units[t.id('A')].ap = 2; }).dice([6, 5]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(5 + 7);
  });
  it('trait.agile (3582): the preview of the second attack has no Disadvantage, and that of the third has', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.dagger'], [2, 2, 0, 0]), B: foe({ ap: 0 }) }).start('A');
    const seen = (): string[] => { const u = t.u('A'), a = { w: 0, how: 'melee' as const, t: [t.id('B')] }; return attackRoll(t.s, u, { ...a, u: u.id }, mockSrc(t.s, u, a, 0), 0).dis; };
    t.dice([4, 2]).act('attack:0', 'B');
    expect(seen()).toEqual([]);
    t.dice([4, 3]).act('attack:0', 'B');
    expect([t.left, seen()]).toEqual([0, ['Multiple Attacks']]);
  });
});

describe('a thrown weapon that is lost', () => {
  it('rule.7-7.thrown-weapons (3609): of two Handaxes in one entry it leaves the hand, and the other can be drawn and thrown', () => {
    const t = put(['.A...B..'], { A: hero([{ e: 'wpn.handaxe', q: 2 }], [2, 0, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1]).act('attack:0:thrown', 'B');
    const a = t.u('A');
    expect([a.weapons.length, a.items[0].q, a.items[0].slot]).toEqual([0, 1, undefined]);
    gear(t, { main: 0 });
    expect(t.u('A').weapons[0].qty).toBe(1);
    t.dice([6, 5], [6, 4]).act('attack:0:thrown', 'B');
    expect(lost(t, 'B')).toBe(6);
  });
  it('rule.7-7.thrown-weapons (3608, 3614): of three Throwing Knives the other two stay in hand', () => {
    const t = put(['.A...B..'], { A: hero([{ e: 'wpn.throwing-knives', q: 3 }], [0, 0, 0, 0]), B: foe() }).start('A');
    t.dice([4, 1]).act('attack:0:thrown', 'B');
    expect([t.u('A').weapons.length, t.u('A').weapons[0].qty, t.no('attack:0:thrown', 'B')]).toEqual([1, 2, null]);
  });
});

describe('a misspelt word is refused', () => {
  it('free of an attack is true or left out', () => {
    expect(() => rule('bad', { on: [{ at: 'attackDone', do: [{ op: 'attack', who: 'self', at: 'choose', free: 'yes' as never }] }] })).toThrow(/free/);
  });
});
