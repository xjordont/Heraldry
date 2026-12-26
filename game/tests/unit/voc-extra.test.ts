// What content authors and auditors asked for after the first batches: details of weapon attacks (7.7) that no spec or handler can reach.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { C, invariants, legal, ready, table, type Table } from '../kit.ts';
import { actor, handsNo } from '../../src/engine/actors.ts';
import { aimView, attackRoll } from '../../src/engine/attack.ts';
import { num } from '../../src/engine/expr.ts';
import { maxHp, SPACE, sum } from '../../src/engine/query.ts';
import { preview } from '../../src/engine/preview.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { parryWith } from '../../src/engine/flow.ts';
import { known, mockSrc, soak } from '../../src/engine/odds.ts';
import { fixed } from '../../src/engine/hp.ts';
import { attach, gear as worn, hideDistance, isEnemy } from '../../src/engine/unit.ts';
import { qualityNo } from '../../src/setup/create.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { causesOf } from '../../src/engine/facts.ts';
import { cellsOf, distSq, emptyOcc, grid } from '../../src/engine/geom.ts';
import { clipPath, moverFor } from '../../src/engine/path.ts';
import { react } from '../../src/engine/advice.ts';
import * as E from '../../src/engine/index.ts';
import { step } from '../../src/engine/index.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { embody } from '../../src/engine/object.ts';
import { placeAt } from '../../src/engine/place.ts';
import { adj, dist, engaged, hasLos, occ, unitsAt, view } from '../../src/engine/space.ts';
import { viewFor } from '../../src/engine/view.ts';
import { objectChoices, squareChoices, unitChoices } from '../../src/engine/target.ts';
import { placements } from '../../src/monsters/area.ts';
import { visible } from '../../src/monsters/sight.ts';
import { foes as engagedWith } from '../../src/monsters/target.ts';
import { begin } from '../../src/game/battle.ts';
import { makePlan } from '../../src/game/plan.ts';
import { register, SCN } from '../../src/scenarios/registry.ts';
import type { ScenarioDef, ScenarioFile, SecondaryDef } from '../../src/scenarios/types.ts';
import { printed } from '../../src/setup/heroes.ts';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { soundness } from '../../tools/invariants.ts';
import { CAUSE, TAG, type Ask, type CauseName, type NatAttack, type Op, type PowerSpec, type RuleSpec, type State } from '../../src/engine/types.ts';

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

let DB: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { DB = await ready(); });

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
  it('trait.agile (3582): Q18: the second attack with their entry is the first with the other Javelin, and the third is neither', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.javelin', 'wpn.javelin'], [2, 1, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1]).act('attack:0:thrown', 'B');
    t.dice([6, 3]).act('attack:0', 'B');
    t.set((s) => { s.units[t.id('A')].ap = 2; }).dice([6, 5], [6, 6]).act('attack:0', 'B');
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

describe('a trinket that is a weapon (2187)', () => {
  const clause = (): void => { if (!C.rules.has('trinket.10')) C.addRule('trinket.10', 'trinket.10', { mods: [{ q: 'dmg', v: 'min(self.lvl, 5)', if: 'atk.attack' }] }); };
  const at = (items: string[], lvl: number, str = 2): Table => { clause(); return put(['AB......'], { A: { plain: [str, 0, 0, 0], rec: { lvl, items: items.map((e) => ({ e, q: 1 })) } }, B: foe() }); };
  it('trinket.10 (2187, 2174): in the hand it is a Shortsword with + the Level, to a maximum of 5', () => {
    const w = at(['trinket.10'], 3).u('A').weapons;
    expect(w).toHaveLength(1);
    const hit = (lvl: number): number => { const t = at(['trinket.10'], lvl).start('A').dice([6, 3]).act('attack:0', 'B'); expect(t.left).toBe(0); return lost(t, 'B'); };
    expect([hit(3), hit(5), hit(9)]).toEqual([3 + 2 + 3, 3 + 2 + 5, 3 + 2 + 5]);
    expect(D.weapon({ e: 'trinket.10', q: 1 })).toMatchObject({ id: 'wpn.shortsword', name: 'Heirloom Shortsword', hands: 1, traits: ['light', 'parrying'], magical: false });
  });
  it('trinket.10 (2172): it has no ability score requirement, and the mundane Shortsword has STR 2', () => {
    const no = (e: string): string | null => handsNo(put(['A'], { A: hero([e], [0, 0, 0, 0]) }).u('A'), { main: 0 });
    expect([no('trinket.10'), no('wpn.shortsword')]).toEqual([null, 'Needs STR 2.']);
  });
  it('trinket.10 (2187): "this Shortsword": another weapon in the other hand gains nothing, and no other trinket is a weapon', () => {
    const t = at(['wpn.shortsword', 'trinket.10'], 4).start('A').dice([6, 3]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 3 + 2]);
    const u = at(['wpn.shortsword', 'trinket.10'], 4).start('A').dice([6, 3]).act('attack:1', 'B');
    expect([u.left, lost(u, 'B')]).toEqual([0, 3 + 2 + 4]);
    expect(['trinket.4', 'trinket.8'].map((e) => D.weapon({ e, q: 1 }))).toEqual([null, null]);
  });
});

describe('a Power chosen at Hero creation (2355)', () => {
  const BOLT = 'pow.arcane.arcane-bolt', SHIELD = 'pow.arcane.spell-shield';
  const magic = (): string => rule('deep-elf-magic', { acts: [{ id: 'cast', name: 'Deep Elf Magic', cost: { ap: 1, luck: 1 }, limit: 'round', power: { p: "self.x('pick:anc.deep-elf.deep-elf-magic')" }, do: [] }] });
  const elf = (p: string, x: One = {}): One => ({ plain: [0, 0, 2, 0], ap: 9, luck: 2, rules: [magic()], rec: { luckMax: 2, picks: { 'anc.deep-elf.deep-elf-magic': p } }, ...x });
  const mage = (): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 9, nrg: 9, hp: 60, rec: { hpMax: 60, powers: [BOLT] } });
  // Test files share one registry: what these stand in for comes back afterwards.
  const was = new Map<string, PowerSpec | undefined>();
  const drop = (): void => { for (const p of [BOLT, SHIELD]) C.powers.delete(p); };
  beforeAll(() => { for (const p of [BOLT, SHIELD]) was.set(p, C.powers.get(p)?.spec); });
  afterAll(() => { drop(); for (const [p, x] of was) if (x) C.addPower(p, x); });
  const at = (p: string, x: One = {}): Table => {
    drop();
    C.addPower(BOLT, { id: BOLT, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    C.addPower(SHIELD, { id: SHIELD, react: { on: 'declare', if: 'atk.power', effect: { k: 'reduce', roll: '2 * INT' }, protects: 'self' }, do: [] });
    return put(['A...B'], { A: elf(p, { hp: 60, ...x }), B: mage() });
  };
  const offers = (t: Table): string[] => t.asked.flatMap((q) => q.options.map((o) => o.label)).filter((l) => l.includes('Deep Elf Magic'));
  it('anc.deep-elf.deep-elf-magic (2355): the short name of a Reaction is offered at its trigger, for 1 AP, 1 Luck, and 0 NRG, once per round', () => {
    const t = at('spell-shield').start('A').act('wait').end().start('B').say('Deep Elf Magic');
    const was = { ...t.u('A') };
    // B passes with 15, A passes with 10 + INT 2, and 5 less 2 x INT is 1.
    t.dice([20, 15], [20, 10], [6, 5]).act(`power:${BOLT}`, 'A');
    const a = t.u('A');
    expect([t.left, was.ap - a.ap, was.luck - a.luck, was.nrg - a.nrg, was.hp - a.hp]).toEqual([0, 1, 1, 0, 1]);
    expect(offers(t)).toHaveLength(1);
    // The second Power of the round: the use is gone, although AP and Luck are left.
    t.say('Deep Elf Magic').dice([20, 15], [6, 5]).act(`power:${BOLT}`, 'A');
    expect([t.left, was.hp - t.u('A').hp, t.u('A').luck]).toEqual([0, 1 + 5, 1]);
  });
  it('anc.deep-elf.deep-elf-magic (2355): no offer without a Luck Point, for a choice that is no Reaction, or in metal armour', () => {
    const cases: [string, One][] = [['spell-shield', { luck: 0 }], ['arcane-bolt', {}], ['spell-shield', { plain: [5, 0, 2, 0], rec: { luckMax: 2, picks: { 'anc.deep-elf.deep-elf-magic': 'spell-shield' }, items: [{ e: 'arm.mail-shirt', q: 1 }] } }]];
    for (const [p, x] of cases) {
      const t = at(p, x).start('A').act('wait').end().start('B').say('Deep Elf Magic').free().act(`power:${BOLT}`, 'A');
      expect(offers(t), p).toEqual([]);
    }
  });
  it('anc.deep-elf.deep-elf-magic (2355): the short name of any other spell has its button, and an unknown one has none', () => {
    const ids = (p: string): string[] => buttons(at(p).start('A')).filter((x) => x.includes('deep-elf'));
    expect([ids('arcane-bolt'), ids('spell-shield'), ids('no-such-spell')]).toEqual([[`power:${BOLT}@${ID}deep-elf-magic#act.cast`], [], []]);
  });
});

describe('movement of which every step leads nearer or farther (R-142)', () => {
  const go = (name: string, op: One, x: One = {}): string => rule(name, { acts: [{ id: 'go', name, cost: {}, do: [{ op: 'move', who: 'self', d: 2, ...op, ...x } as never] }] });
  const at = (r: string, rows: string[], who: Record<string, One> = {}): Table => { const t = put(rows, { A: { plain: [0, 0, 0, 0], rules: [r] }, B: foe({ ap: 0 }), ...who }); t.stop = true; return t.start('A').act(`ability:${r}#act.go`); };
  const no = (t: Table, ...path: [number, number][]): string | null => legal.check(t.s, { n: t.ask!.n, act: { k: 'move', mode: 'walk', path: path.map(([x, y]) => [t.sq(x, y), 'w']) } } as never);
  const OPEN = ['.........', 'A.......B', '.........'], NEAR = { toward: 'nearest(enemies(self, 99, los))', steps: true };
  it('anc.orc.aggressive (2321): a first step away is refused although the end is closer, and a way that bends is not', () => {
    const t = at(go('Aggressive', NEAR), OPEN);
    expect(no(t, [0, 0], [1, 0])).toMatch(/stops you/);
    expect([no(t, [1, 0]), no(t, [1, 1], [2, 1])]).toEqual([null, null]);
    expect(no(t, [1, 1], [1, 0])).toMatch(/stops you/);
    // Without the word only the end counts.
    expect(no(at(go('Loose', { toward: NEAR.toward }), OPEN), [0, 0], [1, 0])).toBeNull();
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(1, 1), 'w'], [t.sq(2, 1), 'w']] } as never });
    expect(t.u('A').sq).toBe(t.sq(2, 1));
  });
  it('2321: a step that keeps the distance is not closer, whatever follows it', () => {
    // B is 3" to the east and 3" to the south.
    const t = at(go('Aggressive', NEAR), ['.....', '.A...', '.....', '.....', '....B']);
    expect(no(t, [2, 2])).toBeNull();
    expect([no(t, [1, 0]), no(t, [2, 0])].every((x) => x !== null)).toBe(true);
  });
  it('away: every step farther', () => {
    const t = at(go('Flee', { away: 'nearest(enemies(self, 99, los))', steps: true }), ['.........', '.B.A.....', '.........']);
    expect(no(t, [4, 1], [5, 1])).toBeNull();
    expect(no(t, [2, 0])).not.toBeNull();
    expect(no(t, [4, 1], [3, 1])).not.toBeNull();
  });
  it('without a player the way obeys it too, and nobody to go toward is no movement', () => {
    const t = at(go('Aggressive', NEAR), OPEN), p = legal.somePath(t.s, t.u('A'), t.ask!.ctx, (n) => n - 1)!;
    expect(legal.check(t.s, { n: t.ask!.n, act: { k: 'move', mode: 'walk', path: p } } as never)).toBeNull();
    const u = at(go('Aggressive', NEAR), ['A.#..B..', '..#.....', '###.....']);
    expect([u.ask!.point, u.u('A').sq]).toEqual(['act', 0]);
  });
  it('steps needs one goal, and does not go with straight or dir', () => {
    for (const x of [{ steps: true }, { ...NEAR, straight: true }, { ...NEAR, dir: 'random' }, { ...NEAR, away: 'self.primary' }, { ...NEAR, steps: 1 }]) expect(() => go('bad', x)).toThrow(/steps/);
  });
});

describe('Spot (1267)', () => {
  it('act.spot (1267): the higher modifier, also when its Check has Disadvantage and the other has none', () => {
    const r = rule('dim', { mods: [{ q: 'checkDis', type: 'INT' }] });
    const roll = (ab: number[]): string => (put(['A...B...'], { A: { plain: ab, rules: [r] }, B: foe({ cond: { hidden: true } }) }).start('A').free().act('spot', 'B').evs('check').at(-1) as unknown as { ab: string }).ab;
    expect([roll([0, 0, 1, 0]), roll([0, 0, 0, 1]), roll([0, 0, 1, 1])]).toEqual(['INT', 'SPI', 'SPI']);
  });
});

describe('a shield that is a weapon too (7.12)', () => {
  const MG = 'shd.main-gauche', ST = 'shd.spiked-targe';
  const at = (items: (string | Item)[], ab: Abs): Table => put(['.AB.....'], { A: hero(items, ab), B: foe() }).start('A');
  const holds = (t: Table): [string[], string | undefined, number] => { const g = worn(t.s, t.u('A')); return [g.weapons.map((w) => w.id), g.shield?.id, g.hands]; };
  // The registry is shared with other test files: the printed rule comes back afterwards.
  let was: ReturnType<typeof C.rules.get>;
  beforeAll(() => { was = C.rules.get(MG); });
  afterAll(() => { if (was) C.rules.set(MG, was); else C.rules.delete(MG); });
  it('shd.main-gauche (4161): a Light, Finesse melee weapon of 1d4 piercing damage in the one hand that holds the shield', () => {
    const t = at([MG], [0, 3, 0, 0]);
    expect(holds(t)).toEqual([['wpn.main-gauche'], MG, 1]);
    expect(D.weapon({ e: MG, q: 1 })).toMatchObject({ traits: ['light', 'finesse'], dice: [{ n: 1, sides: 4, type: 'piercing' }], metal: true, magical: false });
    t.dice([4, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3, 0]);
  });
  it('shd.spiked-targe (4162): Light without Finesse, so STR counts, and its STR Req of 1 is asked once', () => {
    const t = at([ST], [2, 5, 0, 0]);
    t.dice([4, 3]).act('attack:0', 'B');
    expect([D.weapon({ e: ST, q: 1 })!.traits, lost(t, 'B')]).toEqual([['light'], 3 + 2]);
    expect(holds(at([ST], [0, 5, 0, 0]))).toEqual([[], undefined, 0]);
  });
  it('qual.a.palesteel (3774): takes the STR Req from the whole item, and no quality of a shield becomes one of the weapon (3837)', () => {
    expect(holds(at([{ e: ST, q: 1, qual: ['qual.a.palesteel'] }], [0, 0, 0, 0]))).toEqual([['wpn.spiked-targe'], ST, 1]);
    for (const q of ['masterwork', 'silvered', 'cold-iron', 'sacred', 'adamantine']) expect(D.weapon({ e: MG, q: 1, qual: [`qual.a.${q}`] })!.traits).toEqual(['light', 'finesse']);
  });
  it('4149: it still counts as a shield, and any other shield is no weapon', () => {
    const t = at([MG, 'shd.targe'], [3, 3, 0, 0]);
    expect(holds(t)).toEqual([['wpn.main-gauche'], MG, 1]);
    expect(handsNo(t.u('A'), { main: 0, off: 1 })).toMatch(/one shield/);
    for (const e of ['shd.targe', 'shd.buckler', 'shd.wooden-shield', 'shd.pavise']) expect(D.weapon({ e, q: 1 })).toBeNull();
  });
  it('3590: with another Light weapon it makes an attack with both, and with a Longsword it does not', () => {
    expect(buttons(at([MG, 'wpn.dagger'], [3, 3, 0, 0])).some((b) => /^attack:\d\+\d/.test(b))).toBe(true);
    const t = at([MG, 'wpn.longsword'], [3, 3, 0, 0]);
    expect(buttons(t).some((b) => /^attack:\d\+\d/.test(b))).toBe(false);
    // Without a choice, the other weapon is the Primary Weapon, wherever it stands in the list.
    expect(t.u('A').items.map((i) => i.slot)).toEqual(['off', 'main']);
  });
  it('shd.main-gauche (4161): canParry on the shield lets that item Parry, no other weapon beside it, and no ranged attack', () => {
    const who = (items: string[], ab: Abs = [3, 3, 0, 0]): Table => at(items, ab), may = (t: Table, ranged = false): string[] => parryWith(t.s, t.u('A'), ranged).map((x) => t.u('A').weapons[x.w].w);
    C.addRule(MG, MG, { name: 'Main-Gauche' });
    expect(may(who(['wpn.club', MG]))).toEqual([]);
    C.addRule(MG, MG, { name: 'Main-Gauche', mods: [{ q: 'canParry' }] });
    const t = who(['wpn.club', MG]);
    expect(t.u('A').weapons).toHaveLength(2);
    expect(may(t)).toEqual([t.u('A').weapons[1].w]);
    expect(may(t, true)).toEqual([]);
    expect(may(who(['wpn.club', ST]))).toEqual([]);
    // The Parry rolls the d4 of the Main-Gauche: 3 + 3 DEX is more than 2 + 3 STR.
    const p = put(['.AB.....'], { A: hero(['wpn.longsword'], [3, 0, 0, 0]), B: { ...hero([MG], [0, 3, 0, 0]), side: 1 } }).start('A');
    p.say('react.parry').dice([10, 2], [4, 3]).act('attack:0', 'B');
    expect([lost(p, 'B'), p.left]).toEqual([0, 0]);
  });
  it('gear.hammer (7.16): a tool that is a mundane weapon is not magical, and a Special Weapon is', () => {
    expect([D.weapon({ e: 'gear.hammer', q: 1 })!.magical, D.weapon({ e: 'itm.brawlers-spiked-targe', q: 1 })!.magical]).toEqual([false, true]);
  });
});

describe('which item can have which Item Quality (7.11)', () => {
  let db: Awaited<ReturnType<typeof ready>>;
  beforeAll(async () => { db = await ready(); });
  const line = (e: string, q: string): number | null => qualityNo(db, { e, qual: [q] }, q)?.line ?? null;
  it('qual.a.palesteel, qual.a.adamantine, and qual.a.elven (3774, 3780, 3772): "Metal only" asks the item, not the quality', () => {
    for (const e of ['arm.gambeson', 'arm.fur-coat', 'shd.wooden-shield']) expect([line(e, 'qual.a.palesteel'), line(e, 'qual.a.adamantine'), line(e, 'qual.a.elven')], e).toEqual([3774, 3780, 3772]);
    for (const e of ['arm.mail-suit', 'shd.targe', 'shd.main-gauche']) expect([line(e, 'qual.a.palesteel'), line(e, 'qual.a.adamantine')], e).toEqual([null, null]);
    // Silvered and Cold Iron make an item metal (3395), and do not ask for a metal one.
    expect([line('arm.gambeson', 'qual.a.silvered'), line('arm.gambeson', 'qual.a.cold-iron')]).toEqual([null, null]);
    // The weapon tables print an Adamantine Greatbow (4098).
    expect(line('wpn.greatbow', 'qual.w.adamantine')).toBeNull();
  });
  it('rule.7-11 (3740): Unarmed Combat has none, and a Club may', () => {
    expect([line('wpn.unarmed-combat', 'qual.w.silvered'), line('wpn.unarmed-combat', 'qual.w.enchanted-1'), line('wpn.club', 'qual.w.silvered')]).toEqual([3740, 3740, null]);
  });
  it('3738, 3765: a shield that is a weapon too has the qualities of a shield, and none is Enchanted', () => {
    expect([line('shd.main-gauche', 'qual.a.masterwork'), line('shd.main-gauche', 'qual.w.masterwork'), line('shd.main-gauche', 'qual.a.enchanted-1'), line('gear.rope', 'qual.a.masterwork')]).toEqual([null, 3738, 3765, 3738]);
  });
  it('every finished item of the enhanced tables (3782 to 4143) has a quality that it can have', () => {
    const rows = (db.raw as unknown as { enhanced: { name: string; base: string; item?: string; qualities: string[] }[] }).enhanced.filter((x) => !x.item && x.qualities.length);
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.flatMap((x) => x.qualities.map((q) => [x.name, line(x.base, q)] as const)).filter((x) => x[1] !== null)).toEqual([]);
  });
  it('3769 to 3780: the spec checker knows the Shield half of a quality by its id', () => {
    const out = spawnSync(process.execPath, [join(import.meta.dirname, '../../tools/checkspecs.ts'), 'armour'], { encoding: 'utf8' }).stdout;
    expect(out).toMatch(/specs checked/);
    expect(out).not.toMatch(/#shield: no such entry/);
  });
});

describe('a misspelt word is refused', () => {
  it('free of an attack is true or left out', () => {
    expect(() => rule('bad', { on: [{ at: 'attackDone', do: [{ op: 'attack', who: 'self', at: 'choose', free: 'yes' as never }] }] })).toThrow(/free/);
  });
});

/* What the auditors of the casting and gear batches asked for. */

/** Runs a program for A that nobody owns, at a square. */
let nth = 0;
const run = (t: Table, ops: Op[], x: number, y: number): Table => {
  const id = `${ID}run${nth++}`; C.addProg(id, id, ops);
  return t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: -1, by: -1, own: -1, it: -1, src: -1, ent: id, names: { point: t.sq(x, y) } }, ps: [{ p: id, i: 0 }] }));
};
const BOLT = 'pow.arcane.arcane-bolt', SPARK = 'pow.arcane.spark-ward', THORN = 'pow.druidic.thorn-dart', CHAOS = 'pow.sorcery.chaos-bolt', SPIKE = 'pow.psychic.mind-spike';
/** Test files share one registry: the real Powers come back afterwards. */
const standIns = (l: Record<string, Omit<PowerSpec, 'id'>>): void => {
  const was = new Map<string, PowerSpec | undefined>();
  beforeAll(() => { for (const p in l) { was.set(p, C.powers.get(p)?.spec); C.powers.delete(p); C.addPower(p, { id: p, ...l[p] }); } });
  afterAll(() => { for (const [p, x] of was) { C.powers.delete(p); if (x) C.addPower(p, x); } });
};
const caster = (powers: string[], x: One = {}): One => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, hp: 20, ...x, rules: [rule('pool', { mods: [{ q: 'nrgMax', v: 9 }] }), ...((x.rules as string[]) ?? [])], rec: { powers, ...(x.rec as One) } });

describe('Empower of a Power that costs no NRG (5360)', () => {
  standIns({ [BOLT]: { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: "(n('dice', 1))d6", type: 'arcane' }], emp: [{ nrg: 1, set: { dice: 2 } }] } });
  const act = (name: string, cost: One, more: One = {}): string => rule(name, { acts: [{ id: 'cast', name, cost, power: { p: `'${BOLT}'`, ...more }, do: [] }] });
  const at = (r: string): Table => put(['A..B'], { A: caster([], { rules: [r], luck: 3, rec: { luckMax: 3 } }), B: foe() }).start('A');
  const why = (r: string): string | null => at(r).no(`power:${BOLT}@${r}#act.cast`, 'B', { opts: ['emp:0'] });
  it('anc.deep-elf.deep-elf-magic (2355, 5360): 0 NRG allows no Empower option, and the button says why', () => {
    const r = act('free-magic', { ap: 1, luck: 1 }), t = at(r);
    expect(why(r)).toMatch(/without spending NRG/);
    expect(legal.actions(t.s, t.id('A')).find((b) => b.id.startsWith(`power:${BOLT}`))!.opts![0].no).toMatch(/without spending NRG/);
    expect(t.no(`power:${BOLT}@${r}#act.cast`, 'B')).toBeNull();
  });
  it('tal.wizard.spell-echo (3034): a rule that costs NRG allows it for its own NRG, and so does one that says so', () => {
    const r = act('echo', { ap: 1, nrg: 2 }), t = at(r).dice([20, 15], [6, 3], [6, 4]).act(`power:${BOLT}@${r}#act.cast`, 'B', { opts: ['emp:0'] });
    expect([lost(t, 'B'), 9 - t.u('A').nrg, t.left]).toEqual([7, 3, 0]);
    expect(why(act('generous', { ap: 1 }, { empower: true }))).toBeNull();
  });
  it('op cast: none with nrg: 0, unless empower: true. ap: 0 alone changes nothing', () => {
    const ids = (name: string, x: One): string[] => {
      const r = rule(name, { acts: [{ id: 'go', name, cost: {}, do: [{ op: 'cast', p: `'${BOLT}'`, may: true, ...x } as Op] }] });
      const t = put(['A..B'], { A: caster([], { rules: [r] }), B: foe() }).start('A').say('no').act(`ability:${r}#act.go`);
      return t.asked[0].options.map((o) => o.id);
    };
    expect([ids('c1', { nrg: 0 }), ids('c2', { nrg: 0, empower: true }), ids('c3', { ap: 0 })]).toEqual([[`${BOLT}|-1`, 'no'], [`${BOLT}|-1`, `${BOLT}|0`, 'no'], [`${BOLT}|-1`, `${BOLT}|0`, 'no']]);
  });
});

describe('backlash (8.2)', () => {
  standIns({
    [BOLT]: { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] },
    [SPARK]: { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 2 }] },
    [THORN]: { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'piercing' }] },
    [CHAOS]: { target: [{ t: 'unit', who: 'enemy', range: 4 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] },
    [SPIKE]: { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'psychic' }] },
  });
  it('rule.8-2.arcane-mishaps.arcane-rebound (5411, R-186): a harmful Power aimed at "1 enemy" hits the caster, and "Target: Self" has no further effect', () => {
    const go = (p: string, ...on: string[]): Table => put(['A..B'], { A: caster([p]), B: foe() }).start('A').dice([20, 1], [6, 6]).act(`power:${p}`, ...on);
    expect(go(SPARK).u('A').thp).toBe(0);
    const t = put(['A..B'], { A: caster([BOLT]), B: foe() }).start('A').dice([20, 1], [6, 6], [6, 3]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'A') > 0, lost(t, 'B')]).toEqual([true, 0]);
  });
  it('rule.8-2.primal-backlash.wild-cry (5431): the Beast within 6" of a Group at peace becomes hostile, and the rest of the Group does not', () => {
    const t = put(['A..W.....V', 'B.G.......'], { A: caster([THORN]), W: { m: 'mon.dire-wolf', asleep: true }, G: { m: 'mon.goblin', asleep: true }, V: { m: 'mon.dire-wolf', asleep: true }, B: foe() } as never);
    t.set((s) => { s.groups[0].mild = ['all', 'all']; }).start('A').dice([20, 1], [6, 4]).act(`power:${THORN}`, 'B');
    const hostile = (x: string): boolean => isEnemy(t.s, t.u(x), t.u('A'));
    expect([t.s.groups[0].awake, hostile('W'), hostile('G'), hostile('V')]).toEqual([true, true, false, false]);
  });
  it('rule.8-2.primal-backlash.wild-cry (5431): a Group of nothing else is no longer at peace at all, and one 7" away sleeps on', () => {
    const cry = (n: number): Table => put([`A${'.'.repeat(n - 1)}W....`, 'B.....'], { A: caster([THORN]), W: { m: 'mon.dire-wolf', asleep: true }, B: foe() }).set((s) => { s.groups[0].mild = ['all', 'all']; }).start('A').dice([20, 1], [6, 4]).act(`power:${THORN}`, 'B');
    expect([cry(6), cry(7)].map((t) => [t.s.groups[0].awake, !!t.s.groups[0].mild])).toEqual([[true, false], [false, true]]);
  });
  it('rule.8-2.psychic-feedback.psychic-whiplash (5455, 1791): a Knocked Out ally within 3" marks a Wound, and one 4" away does not', () => {
    const go = (row: string): number => put([row], { A: caster([SPIKE]), B: foe(), C: { plain: [0, 0, 0, 0] } }).set((s) => { s.units.find((u) => u.name === 'C')!.hp = 0; }).start('A').dice([20, 1], [6, 6]).act(`power:${SPIKE}`, 'B').u('C').wounds;
    expect([go('C..A..B'), go('C...A..B')]).toEqual([1, 0]);
  });
  it('rule.8-2.sorcerous-backlash.chaotic-echo (5442): two echoes in reach are used up by one Power, and one out of reach waits', () => {
    // N stands 6" from S and T, who are 12" from each other and so do not use up each other's echo. U is 24" from N.
    const t = put(['S.....N.....T.................U.', '..B.......D.................E...'], { S: caster([CHAOS]), T: caster([CHAOS]), U: caster([CHAOS]), N: caster([BOLT], { plain: [0, 0, 20, 0] }), B: foe(), D: foe(), E: foe() });
    for (const [who, on] of [['S', 'B'], ['T', 'D'], ['U', 'E']]) t.start(who).dice([20, 1], [6, 4], [6, 2]).act(`power:${CHAOS}`, on).end();
    expect((t.s.scen.$echo as unknown[]).length).toBe(3);
    t.start('N').dice([20, 2]).act(`power:${BOLT}`, 'B');
    expect([(t.evs('cast.result').at(-1) as One).ok, (t.s.scen.$echo as unknown[]).length]).toEqual([false, 1]);
    t.dice([20, 2], [6, 3]).act(`power:${BOLT}`, 'B');
    expect((t.evs('cast.result').at(-1) as One).ok).toBe(true);
  });
  it('rule.8-2.sorcerous-backlash.uncontrolled-surge (5439): Weakened after the Sorcery, and only on a 1', () => {
    const go = (n: number): string[] => put(['A..B'], { A: caster([CHAOS]), B: foe() }).start('A').dice([20, 1], [6, n], [6, 2]).act(`power:${CHAOS}`, 'B').u('A').cond.map((c) => c.c);
    expect([go(1), go(4)]).toEqual([['weakened'], []]);
  });
});

describe('climbFree in the rule of a zone (4659)', () => {
  // The Rope hangs at (4, 0), 2" high. The other face, (3, 2), has handholds and no Rope.
  const at = (spd: number, x: number, y: number): Table => {
    const rows = ['....2', '.....', '...2.'].map((r, j) => (j === y ? `${r.slice(0, x)}A${r.slice(x + 1)}` : r));
    const t = put([...rows, 'B....'], { A: hero([], [0, 0, 0, 0], { spd }), B: foe() }).set((s) => { const m = { ...s.map, tags: s.map.tags.slice() }; m.tags[2 * m.w + 3] |= TAG.climbable; s.map = m; });
    return run(t, [{ op: 'zone', at: 'point', until: 'adventure', terrain: { tags: ['climbable'] } }, { op: 'zone', at: 'point', shape: { aura: 1 }, until: 'adventure', rule: { name: 'Rope', mods: [{ q: 'climbFree', v: 'all' }] } }], 4, 0).start('A');
  };
  const goes = (t: Table, x: number, y: number): boolean => { try { t.dice().move(x, y); return t.u('A').sq === t.sq(x, y); } catch { return false; } };
  it('gear.rope (4659): a Move that starts away from the Rope climbs it for 1" per 1", and without a Check', () => {
    // 2" to the foot of it, 1" across, and 2" up.
    expect([goes(at(5, 1, 0), 4, 0), goes(at(4, 1, 0), 4, 0)]).toEqual([true, false]);
  });
  it('gear.rope (4659): another face climbed in the same Move from beside the Rope costs 2" per 1" and needs the STR Check', () => {
    // (3, 1) is beside the Rope. The other face is 1" across and 2" up: 5".
    expect(goes(at(4, 3, 1), 3, 2)).toBe(false);
    const t = at(5, 3, 1).dice([20, 15, 'Climb']).move(3, 2);
    expect([t.u('A').sq, t.left]).toEqual([t.sq(3, 2), 0]);
  });
});

describe('op spring (4658)', () => {
  const pole = (): string => rule('pole', { acts: [{ id: 'go', name: 'Pole', cost: { ap: 1 }, target: [{ t: 'point', range: 2 }], do: [{ op: 'spring', at: 't0', r: 2 }] }] });
  const snare = (tags: RuleSpec['tags']): RuleSpec => ({ name: 'Pit trap', tags, on: [{ at: 'enters', who: 'any', once: 'adventure', whole: true, do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'piercing', noDodge: true }, { op: 'cond', to: 'self', c: 'prone' }, { op: 'endZone' }] }] });
  const at = (tags: RuleSpec['tags'], x: number, row = 'A......B'): Table => run(put([row, '........'], { A: hero([], [0, 0, 0, 0], { rules: [pole()], ap: 9 }), B: foe(), ...(row.includes('C') ? { C: hero([], [0, 0, 0, 0]) } : {}) }), [{ op: 'zone', at: 'point', shape: { aura: 1 }, until: 'adventure', rule: snare(tags) }], x, 0).start('A');
  const go = (t: Table): Table => t.act(`ability:${pole()}#act.go`, [1, 0]);
  it('gear.pole-10-foot (4658): a trap within 2" of the end goes off against nobody, and is spent', () => {
    const t = go(at(['trap'], 3).dice());
    expect([lost(t, 'A'), t.u('A').cond.length, t.s.zones.length]).toEqual([0, 0, 0]);
    t.move(3, 0);
    expect(lost(t, 'A')).toBe(0);
  });
  it('gear.pole-10-foot (4658): only the user is spared, even inside it', () => {
    const t = go(at(['trap'], 1, 'AC.....B').dice([6, 4]));
    expect([lost(t, 'A'), lost(t, 'C'), t.u('A').cond.length, t.left]).toEqual([0, 4, 0, 0]);
  });
  it('gear.pole-10-foot (4658): not a trap more than 2" away, nor what is no trap', () => {
    // The near edge of the zone at 5 is (4, 0), 3" from the end.
    for (const t of [at(['trap'], 5), at(undefined, 3)]) {
      go(t.dice());
      expect(t.s.zones).toHaveLength(1);
      t.dice([6, 3]).move(4, 0);
      expect([lost(t, 'A'), t.u('A').cond.map((c) => c.c)]).toEqual([3, ['prone']]);
    }
  });
  it('gear.pole-10-foot (4658): an object of the kind trap too, once', () => {
    const r = rule('plate', { name: 'Floor plate', on: [{ at: 'moveEnd', who: 'any', within: 1, once: 'adventure', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'piercing', noDodge: true }, { op: 'object', how: 'set', x: { sprung: 1 } }] }] });
    const t = put(['A......B'], { A: hero([], [0, 0, 0, 0], { rules: [pole()], ap: 9 }), B: foe() });
    t.run((g) => { addObj(g, { kind: 'trap', key: 'plate', name: 'Floor plate', at: t.sq(3, 0), rule: r } as never); }).start('A').dice();
    go(t).move(2, 0);
    expect([lost(t, 'A'), t.s.objs[0].x?.sprung]).toEqual([0, 1]);
  });
});

describe('zones that hear', () => {
  const OIL: RuleSpec = { name: 'Oil', on: [{ at: 'damaged', who: 'any', if: "in(e('types'), 'fire')", do: [{ op: 'damage', to: 'zone', roll: '1d4', type: 'fire', noDodge: true }] }] };
  const burn: Op = { op: 'damage', to: 'nearest(any(point, 9))', roll: '1', type: 'fire', noDodge: true };
  it('gear.oil (4657): the fire of its own rule does not set it off again for the others in it, and that of another area does', () => {
    const t = put(['.AB.....'], { A: hero([], [0, 0, 0, 0]), B: foe() });
    run(t, [{ op: 'zone', at: 'point', shape: { burst: 1 }, until: 'adventure', rule: OIL }], 1, 0).dice([4, 2]);
    run(t, [burn], 1, 0);
    expect([lost(t, 'A'), lost(t, 'B'), t.left]).toEqual([3, 2, 0]);
  });
  it('gear.oil (4657): one pool sets off another that overlaps it, and each burns once', () => {
    const t = put(['.A......'], { A: hero([], [0, 0, 0, 0]) });
    for (const _ of [1, 2]) run(t, [{ op: 'zone', at: 'point', shape: { burst: 1 }, until: 'adventure', rule: { name: `Oil ${_}`, on: [{ ...OIL.on![0], whole: true, do: [...OIL.on![0].do, { op: 'endZone' }] }] } }], 1, 0);
    run(t.dice([4, 2], [4, 2]), [burn], 1, 0);
    expect([lost(t, 'A'), t.left, t.s.zones.length]).toEqual([1 + 2 + 2, 0, 0]);
  });
  const LOOK = (): string => rule('look', { acts: [{ id: 'look', name: 'Look', cost: {}, interact: true, open: true, do: [] }] });
  const bell = (whole: boolean, x: number): boolean => {
    const t = put(['A...B'], { A: hero([], [0, 0, 0, 0]), B: foe() });
    t.run((g) => { addObj(g, { kind: 'chest', key: 'box', name: 'Box', at: t.sq(1, 0), rule: LOOK() } as never); });
    run(t, [{ op: 'zone', at: 'point', until: 'adventure', rule: { name: 'Bell', on: [{ at: 'interacted', who: 'any', ...(whole ? { whole: true } : {}), do: [{ op: 'endZone' }] }] } }], x, 0).start('A');
    t.act(`interact:0:${LOOK()}#act.look`);
    return !t.s.zones.length;
  };
  it('gear.bell (4639): with whole: true, a zone hears that an object in it is used from outside, but not one beside it', () => {
    expect([bell(true, 1), bell(true, 2), bell(false, 1)]).toEqual([true, false, false]);
  });
});

describe('five permanent special items (3389)', () => {
  it('rule.7-2 (3389): a sixth cannot be taken in hand during an adventure, and a mundane weapon can', () => {
    const l = ['itm.cloak-of-eternity@back', 'itm.boots-of-the-infinite-gale@feet', 'itm.belt-of-the-titans@waist', 'itm.amulet-of-immortality@neck', 'itm.hanged-mans-knucklebone@ring1'];
    const items = [...l, 'itm.ember-dagger', 'wpn.dagger'].map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot } : {}) }; });
    const at = (drop: number): Table => put(['A...B'], { A: { plain: [9, 9, 9, 9], rec: { items: items.slice(drop) } }, B: foe() }).start('A');
    expect(() => gear(at(0), { main: 5 })).toThrow(/5 permanent/);
    expect(gear(at(0), { main: 6 }).u('A').weapons).toHaveLength(1);
    expect(gear(at(1), { main: 4 }).u('A').weapons).toHaveLength(1);
  });
});

/* What the auditors of gear, the classes, and Tier 1 asked for. */

/** The same, as a program of this entry and against somebody. */
const runAs = (t: Table, ent: string, ops: Op[], on = 'A'): Table => {
  const id = `${ent}#extra${nth++}`; C.addProg(id, ent, ops);
  return t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id(on), by: t.id('A'), own: t.id('A'), it: -1, src: -1, ent, names: { point: t.sq(1, 0) } }, ps: [{ p: id, i: 0 }] }));
};
const at = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;

describe('the facts of a Check', () => {
  const SEEK = (): string => rule('seek', { acts: [{ id: 'seek', cost: {}, interact: true, open: true, reach: 9, do: [{ op: 'check', who: 'self', ab: 'INT', about: 'search' }] }] });
  /** Two objects of one key, at 1 and 3. How many d20 does a Check about each roll? */
  const looks = (r: RuleSpec, v?: number): number[] => [0, 1].map((o) => {
    const how = SEEK(), t = put(['A....B'], { A: hero([], [0, 0, 0, 0]), B: foe() });
    t.run((g) => { for (const x of [1, 3]) addObj(g, { kind: 'marker', key: 'twin', name: 'Clue', at: t.sq(x, 0), acts: [`${how}#act.seek`] } as never); });
    runAs(t, ID.slice(0, -1), [{ op: 'grant', to: 'self', until: 'adventure', rule: rule('glass', r), ...(v === undefined ? {} : { v: { at: `at('point')` } }) }]);
    t.start('A').dice([20, 5], [20, 6]).act(`interact:${o}:${how}#act.seek`);
    const n = 2 - t.left; t.free(); return n;
  });
  it("gear.magnifying-glass (4650): at('obj') is the very object that the Check is about, not one of its kind", () => {
    expect(looks({ mods: [{ q: 'checkAdv', if: "kind == 'interact' && adj(self, at('obj'))" }] })).toEqual([2, 1]);
  });
  it('gear.chalk (4642): and so it can be compared with a place that was marked', () => {
    expect(looks({ mods: [{ q: 'checkAdv', if: "kind == 'interact' && at('obj') == v('at')" }] }, 1)).toEqual([2, 1]);
  });
  /** The total of a STR Check that a zone of this Power asks for, on a roll of 12. */
  const zoned = (ent: string): number => {
    const t = put(['A...B'], { A: hero([], [0, 0, 0, 0]), B: foe({ rules: ['tal.wizard.arcane-resistance'] }) });
    runAs(t, ent, [{ op: 'zone', at: 'tgt', shape: { burst: 1 }, until: 'adventure', rule: { name: 'Snare', on: [{ at: 'actStart', who: 'any', do: [{ op: 'check', who: 'self', ab: 'STR' }] }] } }], 'B');
    t.dice([20, 12]).start('B');
    return Number(t.evs('check').at(-1)!.total);
  };
  it('tal.wizard.arcane-resistance (3036): the zone of an Arcane Spell asks for a Check of that Spell, and that of another Power does not', () => {
    expect([zoned('pow.arcane.arcane-snare'), zoned('pow.druidic.entangling-roots')]).toEqual([14, 12]);
  });
});

describe('an item whose use is an Interact (4635)', () => {
  it('rule.7-16 (4635): noUse interact stops it, and not one with a cost of its own', () => {
    const t = put(['A...B'], { A: hero(['gear.holy-water', 'gear.caltrops'], [0, 0, 0, 0], { rules: [rule('hands off', { mods: [{ q: 'noUse', v: 'interact' }] })] }), B: foe() }).start('A');
    expect([t.no('item:0', { at: [3, 0] }), t.no('item:1', [1, 0])]).toEqual(['hands off prevents that.', null]);
  });
});

describe('PowerSpec.mods: what a Power says of itself', () => {
  const L = 'pow.arcane.spell-lance', PLAIN = 'pow.divine.dawnbolt', one = [{ t: 'unit' as const, who: 'any' as const, range: 24 }];
  standIns({
    [L]: { target: one, mods: [{ q: 'ignoreCover' }], do: [{ op: 'damage', to: 't0', roll: '1d12', type: 'arcane' }] },
    [PLAIN]: { target: one, do: [{ op: 'damage', to: 't0', roll: '1d8', type: 'holy' }] },
  });
  const field = (dark: boolean): Table => table({ rows: ['A.C.B'], dark, who: { A: caster([L, PLAIN]), C: hero([], [0, 0, 0, 0]), B: foe() } } as never).start('A');
  /** How many d20 and damage dice it rolls. */
  const dice = (p: string, sides: number, dark: boolean): number[] => {
    for (const [c, d] of [[1, 1], [1, 2], [2, 1], [2, 2]]) {
      const t = field(dark).dice(...Array.from({ length: c }, () => [20, 15] as [number, number]), ...Array.from({ length: d }, () => [sides, 3] as [number, number]));
      try { t.act(`power:${p}`, 'B'); } catch { continue; }
      if (t.left === 0) return [c, d];
    }
    return [];
  };
  it('pow.arcane.spell-lance (5636): the Cover of somebody on the line counts neither for its Casting Check nor for its damage', () => {
    expect(dice(L, 12, false)).toEqual([1, 1]);
  });
  it('pow.arcane.spell-lance (5636, R-219): the Cover of Darkness counts for neither', () => {
    expect(dice(L, 12, true)).toEqual([1, 1]);
  });
  it('pow.divine.dawnbolt (816): another Power of the same caster meets the Cover', () => {
    expect(dice(PLAIN, 8, false)).toEqual([2, 2]);
  });
  it('pow.arcane.spell-lance (5636): the forecast agrees', () => {
    const t = field(false), look = (p: string): number => preview(t.s, t.id('A'), { k: 'power', p, sel: [{ u: [t.id('B')] }] } as never).check!;
    // 12 or more on one d20, and on both of two.
    expect(look(L)).toBeCloseTo(9 / 20); expect(look(PLAIN)).toBeCloseTo(81 / 400);
  });
  it('refuses what is not asked about one Power, and limits', () => {
    const bad = (m: One): (() => void) => () => C.addPower('pow.arcane.nothing', { id: 'pow.arcane.nothing', do: [], mods: [m] } as never);
    expect(bad({ q: 'range', v: 6 })).toThrow(/mods of a Power/);
    expect(bad({ q: 'dmg', v: 1, once: 'round' })).toThrow(/mods of a Power/);
  });
});

describe('the window step', () => {
  const guard = (on: 'step' | 'enter'): string => rule(`grasp ${on}`, { reacts: [{ id: 'g', name: 'Grasp', on, cost: {}, protects: 'none', if: 'enemy(self, by) && dist(self, by) <= 12', do: [{ op: 'halt', who: 'by' }] }] });
  const go = (on: 'step' | 'enter', how: (t: Table) => Table): number => at(how(put(['A.............B...'], { A: hero([], [0, 0, 0, 0], { rules: [guard(on)] }), B: foe({ ap: 3, rules: [rule('long shift', { mods: [{ q: 'custom', v: 3, if: "e('k') == 'shiftAction'" }] })] }) }).start('B').say(`${guard(on)}#react.g`, 'Grasp')), 'B');
  it("pow.druidic.natures-grasp (6874, 6876): opens at each step of a Shift and of a Move, while 'enter' leaves a Shift alone", () => {
    expect([go('step', (t) => t.shift(11, 0)), go('step', (t) => t.move(9, 0)), go('enter', (t) => t.shift(11, 0)), go('enter', (t) => t.move(9, 0))]).toEqual([12, 12, 11, 12]);
  });
  it('pow.druidic.natures-grasp (6874, R-207): not for a Push or a Pull', () => {
    const t = put(['A.............B'], { A: hero([], [0, 0, 0, 0], { rules: [guard('step')] }), B: foe() }).say('Grasp');
    runAs(t, ID.slice(0, -1), [{ op: 'pull', to: 'tgt', d: 4 }], 'B');
    expect([at(t, 'B'), count(t, 'Shift') + count(t, 'Move')]).toEqual([10, 0]);
  });
});

describe('forced movement inside an area', () => {
  /** A marker at 1, 2" around it, and an enemy at 2 who is moved 3" away. */
  const shoved = (x: One, d = 3, from = 2): [number, number] => {
    const t = put([`A${'.'.repeat(from - 1)}B.......`], { A: hero([], [0, 0, 0, 0]), B: foe() });
    runAs(t, ID.slice(0, -1), [{ op: 'zone', at: 'point', shape: { aura: 2 }, until: 'adventure', rule: { name: 'Caltrops', on: [{ at: 'enters', who: 'enemy', ...x, do: [{ op: 'halt', who: 'self' }, { op: 'endZone' }] }] } }]);
    runAs(t, ID.slice(0, -1), [{ op: 'push', to: 'tgt', d }], 'B');
    return [at(t, 'B'), t.s.zones.length];
  };
  it('gear.caltrops (4640): with inside, a push from one space within to another is stopped in the first, and without it is none that enters', () => {
    expect([shoved({ inside: true }), shoved({})]).toEqual([[3, 0], [5, 1]]);
  });
  it('gear.snare (4651): with inside, a push that leaves at once enters nothing', () => {
    expect(shoved({ inside: true }, 2, 3)).toEqual([5, 1]);
  });
  it('gear.caltrops (4640): with inside, a step within the area on foot counts too, and one from outside as before', () => {
    const walk = (from: number, to: number): number => {
      const t = put([`A${'.'.repeat(from - 1)}B.......`], { A: hero([], [0, 0, 0, 0]), B: foe({ rules: [rule('sly', { mods: [{ q: 'noProvoke' }] })] }) });
      runAs(t, ID.slice(0, -1), [{ op: 'zone', at: 'point', shape: { aura: 2 }, until: 'adventure', rule: { name: 'Caltrops', on: [{ at: 'enters', who: 'enemy', inside: true, do: [{ op: 'halt', who: 'self' }] }] } }]);
      return at(t.start('B').move(to, 0), 'B');
    };
    expect([walk(2, 5), walk(6, 2)]).toEqual([3, 3]);
  });
  it('inside belongs to the hook enters', () => { expect(() => rule('bad', { on: [{ at: 'leaves', inside: true, do: [] }] })).toThrow(/inside/); });
  it('forcedEnd (4651) carries the way: passed(adj) is whom they came beside, and nobody else', () => {
    const t = put(['AB......', '....C..D'], { A: hero([], [0, 0, 0, 0]), B: foe({ rules: [rule('trail', { on: [{ at: 'forcedEnd', do: [{ op: 'lose', to: 'passed(adj)', roll: '2' }] }] })] }), C: foe(), D: foe() });
    runAs(t, ID.slice(0, -1), [{ op: 'push', to: 'tgt', d: 3 }], 'B');
    expect([at(t, 'B'), lost(t, 'C'), lost(t, 'D')]).toEqual([4, 2, 0]);
  });
});

describe('a granted attack that may be a Sweep (3595)', () => {
  /** What A, with these weapons, is offered beside these enemies. */
  const offer = (items: string[], rows: string[], x: Partial<Extract<Op, { op: 'attack' }>> = {}): Table => {
    const who: Record<string, One> = { A: hero(items, [3, 0, 0, 0]), B: foe() };
    if (rows.join('').includes('D')) who.D = foe();
    const t = put(rows, who); t.stop = true;
    return runAs(t, ID.slice(0, -1), [{ op: 'attack', who: 'self', at: 'choose', how: 'melee', with: 'atk.weapon', free: true, chain: false, may: true, ...x }], 'B');
  };
  const names = (t: Table): string[] => t.ask!.options.map((o) => o.label);
  const TWO = ['BA......', '.D......'];
  it('tal.fighter.commanding-presence (2778, 3595): all enemies within reach, one base die with Disadvantage, and the result to each', () => {
    const t = offer(['wpn.great-falchion'], TWO), o = t.ask!.options.find((x) => /Sweep/.test(x.label))!;
    expect(names(t)).toHaveLength(4);
    t.stop = false;
    // 1d10 slashing + STR 3 (3656), and the lower of two dice counts.
    t.dice([10, 9], [10, 4]).answer(o.id);
    expect([lost(t, 'B'), lost(t, 'D'), t.left]).toEqual([7, 7, 0]);
  });
  it('tal.fighter.commanding-presence (2778): no Sweep with a weapon without it, against one enemy, or where the rule names the target', () => {
    for (const t of [offer(['wpn.longsword'], TWO), offer(['wpn.great-falchion'], ['BA......', '........']), offer(['wpn.great-falchion'], TWO, { at: 'tgt' })]) expect(names(t).some((x) => /Sweep/.test(x))).toBe(false);
  });
});

describe("noUse 'attack' and the AP that an ability spends on one (7286)", () => {
  const HIT: Op = { op: 'attack', who: 'self', at: 't0', how: 'melee' }, target = [{ t: 'unit' as const, who: 'enemy' as const, range: 'melee' as const }];
  let arts = '', lapse = '', cheap = '', counter = '';
  beforeAll(() => {
    arts = rule('arts', { acts: [
      { id: 'paid', name: 'Paid', cost: { ap: 2 }, target, do: [HIT] },
      { id: 'after', name: 'After a Shift', cost: { ap: 1 }, target, do: [{ op: 'if', if: 'self.hp > 0', then: [HIT] }] },
      { id: 'free', name: 'Free', cost: { ap: 1 }, target, do: [{ ...HIT, free: true }] },
      { id: 'nothing', name: 'For nothing', cost: {}, target, do: [HIT] },
      { id: 'either', name: 'Either', cost: { ap: 1 }, target, do: [{ op: 'choose', title: 'Attack or rest', opts: [{ label: 'Attack', do: [HIT] }, { label: 'Rest', do: [{ op: 'heal', to: 'self', roll: '1' }] }] }] },
      { id: 'other', name: 'Other', cost: { ap: 1 }, target, do: [{ op: 'damage', to: 't0', roll: '1', type: 'fire' }] },
    ] });
    lapse = rule('lapse', { mods: [{ q: 'noUse', v: 'attack reflex' }] });
    cheap = rule('cheap', { mods: [{ q: 'costAp', v: -2, if: "e('kind') == 'ability'" }] });
    counter = rule('counter', { reacts: [{ id: 'back', name: 'Strike back', on: 'declare', cost: { ap: 1 }, limit: 'round', protects: 'none', after: true, if: 'atk.melee && enemy(self, by)', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] }] });
  });
  const at = (...rules: string[]): Table => put(['AB'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { ap: 4, rules: [arts, ...rules] }), B: foe() }).start('A');
  const no = (t: Table): (string | null)[] => ['paid', 'after', 'free', 'nothing', 'either', 'other'].map((x) => t.no(`ability:${arts}#act.${x}`, 'B'));
  it('pow.psychic.lapse (7286): AP cannot be spent on an attack inside an ability, and everything else stays legal', () => {
    expect(no(at())).toEqual([null, null, null, null, null, null]);
    const t = at(lapse), why = 'lapse prevents that.';
    expect(no(t)).toEqual([why, why, null, null, null, null]);
    expect(legal.actions(t.s, t.id('A')).filter((b) => b.no === why).map((b) => b.id).filter((x) => x.startsWith('ability:'))).toEqual([`ability:${arts}#act.paid`, `ability:${arts}#act.after`]);
  });
  it('pow.psychic.lapse (7286): an ability that a rule makes free spends no AP', () => {
    const t = at(lapse, cheap);
    expect(no(t)).toEqual([null, null, null, null, null, null]);
    expect(legal.actions(t.s, t.id('A')).find((b) => b.id === `ability:${arts}#act.paid`)?.no).toBeUndefined();
  });
  it('pow.psychic.lapse (7286): nor on an attack that a Reaction makes', () => {
    const go = (...rules: string[]): number => { const t = put(['AB'], { A: hero(['wpn.longsword'], [3, 0, 0, 0]), B: foe({ plain: [3, 0, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, rules: [counter, ...rules] }) }).start('A').say('Strike back').free().act('attack:0', 'B'); return t.evs('attack').length; };
    expect(go(lapse)).toBe(1);
    expect(go()).toBe(2);
  });
});

describe('a Trip is no attack, and is measured by the weapon (1719, 1727)', () => {
  const at = (row: string, mods: RuleSpec['mods'] = []): (string | null)[] => { const t = put([row], { A: hero(['wpn.quarterstaff'], [3, 0, 0, 0], { rules: [rule(`far${row}${JSON.stringify(mods)}`, { mods })] }), B: foe() }).start('A'); return [t.no('attack:0', 'B'), t.no('trip:0', 'B')]; };
  it('pot.t2.potion-of-growth (4225): melee attacks within 3", and the Trip as before', () => {
    const far: RuleSpec['mods'] = [{ q: 'reach', v: 3, if: 'atk.attack' }];
    expect(at('A..B..')).toEqual(['Out of reach.', 'Out of reach.']);
    expect(at('A..B..', far)).toEqual([null, 'Out of reach.']);
    expect(at('AB....', far)).toEqual([null, null]);
    expect(at('A...B.', far)).toEqual(['Out of reach.', 'Out of reach.']);
  });
  it('rule.5-6 (1727): a longer melee distance of the weapon itself serves both', () => {
    expect(at('A..B..', [{ q: 'reach', v: 3 }])).toEqual([null, null]);
  });
});

describe('ignoreTerrain: the Checks of one cause of Slippery Terrain (2442)', () => {
  let n = 0;
  const at = (v: string, tag: 'slippery' | 'difficult', ...causes: CauseName[][]): Table => {
    const t = put(['A......'], { A: hero([], [0, 0, 0, 0], { spd: 12, rules: [rule(`sure${n}`, { mods: [{ q: 'ignoreTerrain', v }] })] }) });
    t.set((s) => { for (const c of causes) s.patches.push({ id: 900 + s.patches.length, cells: [1, 2, 3].map((x) => t.sq(x, 0)), addTags: TAG[tag], ...(c.length ? { cause: c.reduce((k, y) => k | CAUSE[y], 0) } : {}) }); s.terrKey = `voc-extra${n++}`; });
    return t.start('A');
  };
  const checks = (v: string, ...causes: CauseName[][]): number => at(v, 'slippery', ...causes).free().move(4, 0).evs('check').length;
  const SAILOR = 'wind rain ice shallow slippery-weather';
  it('bg.sailor (2442): no Check on Slippery Terrain that the weather made, and one on any other', () => {
    expect([checks(SAILOR, ['weather']), checks(SAILOR, ['ice']), checks(SAILOR, ['water'])]).toEqual([0, 0, 0]);
    expect(checks('wind rain ice shallow', ['weather'])).toBeGreaterThan(0);
    expect(checks(SAILOR, [])).toBeGreaterThan(0);
    expect(checks('slippery-weather', ['ice'])).toBeGreaterThan(0);
  });
  it('bg.sailor (2442): oil on the wet ground asks for the Check all the same', () => {
    expect(checks(SAILOR, ['weather'], [])).toBeGreaterThan(0);
  });
  it('bg.sailor (2442): Difficult Terrain that the weather made costs as much as ever', () => {
    const left = (v: string): number => { const t = at(v, 'difficult', ['weather']); return legal.reachFor(t.s, t.u('A'), 'walk').cost[t.sq(3, 0)]; };
    expect(left(SAILOR)).toBe(left('slippery'));
    expect(left('weather')).toBeLessThan(left(SAILOR));
  });
  it('a cause that nobody knows is refused', () => {
    expect(() => rule('mud', { mods: [{ q: 'ignoreTerrain', v: 'slippery-mud' }] })).toThrow(/slippery-mud/);
  });

  // On foot all the way: 3" are 6 halves, and 12 where every square costs double. A Jump would be cheaper than some of it.
  const cost = (t: Table): number => legal.pathInfo(t.s, t.u('A'), 'walk', [1, 2, 3].map((x) => [t.sq(x, 0), 'w']))!.cost;
  const web = (v: string, ...causes: CauseName[][]): number => cost(at(v, 'difficult', ...causes));
  it('mon.broodmother-spider.web-walker (12277): a Webbed Section costs nothing more to who ignores webs, and as much as ever to who ignores rain', () => {
    expect([web('web', ['web']), web('slippery', ['web']), web(SAILOR, ['web']), web('natural weather ice rain wind water', ['web'])]).toEqual([6, 12, 12, 12]);
  });
  it('mon.broodmother-spider.web-walker (12277): other Difficult Terrain, and other ground under the web, costs double all the same', () => {
    expect([web('web', []), web('web', ['rain']), web('web', ['web'], []), web('web', [], ['web']), web('web', ['web'], ['web'])]).toEqual([12, 12, 12, 12, 6]);
  });
  it('mon.broodmother-spider.web-walker (12277): webs and natural Checks are told apart, whoever asks first', () => {
    // The two once shared a bit in the key of the terrain fields in path.ts.
    const rules = (v: string) => [rule(`key${n++}`, { mods: [{ q: 'ignoreTerrain', v }] })];
    const t = put(['A......', 'B......'], { A: hero([], [0, 0, 0, 0], { spd: 12, rules: rules('slippery-natural') }), B: hero([], [0, 0, 0, 0], { spd: 12, rules: rules('web') }) });
    t.set((s) => { s.patches.push({ id: 900, cells: [0, 1].flatMap((y) => [1, 2, 3].map((x) => t.sq(x, y))), addTags: TAG.difficult, cause: CAUSE.web }); s.terrKey = `voc-extra${n++}`; });
    const to = (u: string, y: number): number => legal.reachFor(t.s, t.u(u), 'walk').cost[t.sq(3, y)];
    expect([to('A', 0), to('B', 1), to('A', 0)]).toEqual([12, 6, 12]);
  });
  it('mon.broodmother-spider.web-walker (12256, 12277): a printed Webbed Section is one too, but the Ravine floor under it is Difficult Terrain itself', () => {
    const on = (v: string, under: number | null): number => {
      const t = at(v, 'difficult'), m = t.s.map, cells = [1, 2, 3].map((x) => t.sq(x, 0)), tags = new Uint16Array(m.tags), feat = new Int16Array(m.feat);
      const layer = (id: string, sem: string, bits: number) => ({ id, name: id, type: 0 as const, tags: bits, cells, sem: [sem] });
      const features = [...m.features, ...(under === null ? [] : [layer('rav', 'ravine', under)]), layer('w1', 'web', TAG.difficult | TAG.flammable)];
      for (const c of cells) { tags[c] = TAG.difficult | TAG.flammable; feat[c] = features.length - 1; }
      t.set((s) => { s.map = { ...m, tags, feat, features }; s.terrKey = `voc-extra${n++}`; });
      return cost(t);
    };
    expect([on('web', null), on('web', 0), on('web', TAG.difficult), on(SAILOR, null)]).toEqual([6, 6, 12, 12]);
  });
  it('mon.broodmother-spider.web-barrage (12276): the area of a zone can be a web, and a cause that nobody knows is refused', () => {
    const zone = (cause: string) => ({ op: 'zone', at: 'area', name: 'Webbed Section', until: 'adventure', terrain: { tags: ['difficult', 'flammable'], cause } }) as unknown as Op;
    expect(() => rule('zweb', { on: [{ at: 'actStart', do: [zone('web')] }] })).not.toThrow();
    expect(() => rule('zcob', { on: [{ at: 'actStart', do: [zone('cobweb')] }] })).toThrow(/cobweb/);
  });
});

describe('hideCover: the Cover that counts for Hidden (2.8.4, R-138)', () => {
  let n = 0;
  const at = (row: string, word: string, bush = false): number => {
    const t = put([row], { A: hero([], [0, 0, 0, 0], { rules: [rule(`sneak-${word}`, { mods: [{ q: 'hideDist', v: 0, if: `${word}(self, by)` }] })] }), B: foe(), ...(row.includes('C') ? { C: foe() } : {}) });
    if (bush) t.set((s) => { s.patches.push({ id: 950, cells: [t.sq(0, 0)], type: 1 }); s.terrKey = `voc-hide${n++}`; });
    return hideDistance(t.s, t.u('A'), t.u('B'));
  };
  it('rule.6-8.naturally-stealthy (2201): Cover Terrain does, and somebody on the sight line does not', () => {
    expect([at('A....B', 'hideCover', true), at('A.C..B', 'hideCover', true)]).toEqual([0, 0]);
    expect([at('A.C..B', 'hideCover'), at('A....B', 'hideCover')]).toEqual([2, 2]);
    expect(at('A.C..B', 'cover')).toBe(0);
  });
});

describe("a printed Hero's own sheet", () => {
  const SCROLL = 'scr.arcane.basic.scroll-of-minor-illusion', GNAW = 'hero.basic.gnawthought', GIVE = `ability:${GNAW}#act.give`;
  it('scr.arcane.basic.scroll-of-minor-illusion (17525): an Arcane scroll, whose Check adds INT and is one die for a Trickster', () => {
    // 10 + 2 = 12.
    const t = put(['A....B'], { A: { hero: 'hero.basic.crowwick' }, B: foe() }).start('A').dice([20, 10]).act('item:2', [3, 0]);
    expect([D.scroll(SCROLL)!.trad, t.left, t.s.zones.length, t.u('A').items[2].q]).toEqual(['arcane', 0, 1, 0]);
    const f = put(['A....B'], { A: { hero: 'hero.basic.crowwick' }, B: foe() }).start('A').dice([20, 9]).act('item:2', [3, 0]);
    expect([f.left, f.s.zones.length]).toEqual([0, 0]);
  });
  it('scr.arcane.basic.scroll-of-minor-illusion (17525, 5400): a Hero without access still rolls two dice and keeps the lower', () => {
    const t = put(['A....B'], { A: hero([SCROLL], [0, 0, 2, 0]), B: foe() }).start('A').dice([20, 15], [20, 9]).act('item:0', [3, 0]);
    expect([t.left, t.s.zones.length]).toEqual([0, 0]);
  });
  it('scr.arcane.basic.scroll-of-minor-illusion (17525): a natural 1 rolls on Arcane Mishaps, and a natural 2 does not', () => {
    const at = (): Table => put(['A....B'], { A: { hero: 'hero.basic.crowwick', luck: 0 }, B: foe() }).start('A');
    expect(at().dice([20, 1], [6, 3, 'Arcane Mishap']).act('item:2', [4, 0]).left).toBe(0);
    expect(at().dice([20, 2]).act('item:2', [4, 0]).left).toBe(0);
  });
  it('every scroll has the type that its id names (4465)', () => {
    for (const id of C.powers.keys()) if (id.startsWith('scr.')) expect([id, D.scroll(id)?.trad]).toEqual([id, id.split('.')[1]]);
  });

  const FOOTING = 'pow.arcane.false-footing', held = (t: Table): (string | undefined)[] => t.u('A').items.map((i) => i.slot);
  const elven = (e: string): Item => ({ e, q: 1, qual: ['qual.w.elven'] });
  const armed = (items: (string | Item)[], powers: string[]): Table => { const h = hero(items, [2, 2, 2, 2]); return put(['A....B'], { A: { ...h, rec: { ...(h.rec as One), powers } }, B: foe() }); };
  it('hero.basic.gildmirror (17555, 5271): the Elven Rapier is in hand, the metal Sickle is carried, and nothing prevents a Cantrip', () => {
    const t = put(['AB'], { A: { hero: 'hero.basic.gildmirror' }, B: foe() }).start('A'), slot = (e: string): string | undefined => t.u('A').items.find((i) => i.e === e)!.slot;
    expect([slot('wpn.rapier'), slot('wpn.sickle')]).toEqual(['main', undefined]);
    expect(t.no(`power:${FOOTING}`, 'B')).toBeNull();
  });
  it('5271: metal is passed over for a weapon that is not, and a metal shield stays carried, for an Arcane Spell or a Druidic Ritual', () => {
    const druidic = [...C.powers.keys()].find((p) => p.startsWith('pow.druidic.'))!;
    for (const p of [FOOTING, druidic]) {
      expect(held(armed(['wpn.dagger', 'wpn.club', 'shd.targe'], [p]))).toEqual([undefined, 'main', undefined]);
      expect(held(armed(['wpn.club', 'shd.wooden-shield'], [p]))).toEqual(['main', 'off']);
      expect(held(armed([elven('wpn.dagger'), 'wpn.sickle'], [p]))).toEqual(['main', undefined]);
    }
  });
  it('5271: whoever casts nothing, or only Sorceries, Divine Prayers, or Psychic Abilities, begins with metal in both hands', () => {
    const of = (trad: string): string => [...C.powers.keys()].find((p) => p.startsWith(`pow.${trad}.`))!;
    for (const powers of [[], [of('sorcery')], [of('divine')], [of('psychic')]]) expect(held(armed(['wpn.dagger', 'wpn.sickle'], powers))).toEqual(['main', 'off']);
  });
  it('5271: a rule that lets its holder cast in metal leaves the hands as they were', () => {
    const h = hero(['wpn.dagger', 'wpn.sickle'], [2, 2, 2, 2]), own = rule('in-metal', { mods: [{ q: 'custom', type: 'castInMetal' }] });
    const t = put(['A....B'], { A: { ...h, rec: { ...(h.rec as One), powers: [FOOTING], marks: [own] } }, B: foe() });
    expect(held(t)).toEqual(['main', 'off']);
  });

  it('hero.basic.gnawthought (17333): a rule under the id of a printed Hero is held by that Hero, and by no other', () => {
    C.addRule(GNAW, GNAW, { acts: [{ id: 'give', name: 'Give a Healing Potion', cost: { ap: 1, item: { e: 'pot.t1.healing-potion' } }, harmful: false, target: [{ t: 'unit', who: 'ally', if: 'adj(self, tgt)' }], do: [{ op: 'heal', to: 'tgt', roll: '1d6' }] }] });
    const t = put(['AC...B'], { A: { hero: GNAW }, C: { plain: [0, 0, 0, 0], hp: 2 }, B: foe() }).start('A').dice([6, 4]).act(GIVE, 'C');
    expect([t.u('C').hp, t.u('A').ap, t.u('A').items.find((i) => i.e === 'pot.t1.healing-potion')!.q]).toEqual([6, 2, 1]);
    // Another Ratkin with a potion of their own.
    const o = put(['AC...B'], { A: hero(['pot.t1.healing-potion'], [0, 0, 0, 0], { rules: ['anc.ratkin.teeth'] }), C: { plain: [0, 0, 0, 0], hp: 2 }, B: foe() }).start('A');
    expect(buttons(o)).not.toContain(GIVE);
    expect(o.no(GIVE, 'C')).toBeTruthy();
  });
  it('a rule for a Hero whom nobody printed is refused', () => {
    expect(() => C.addRule('hero.basic.gnawthougt', 'hero.basic.gnawthougt', {})).toThrow(/no printed Hero/);
  });
});

describe('whose movement it is: e(ability) (4397, 4763, 7790)', () => {
  // "cannot ... move or teleport through a Talent, Power, item, Special Ability, or other rule; the Move and Shift actions, a Monster's standard AI movement, and forced movement are unaffected"
  const held = (): string => rule('held', { mods: [{ q: 'noMove', if: "e('granted') || e('ability')" }] }), NOW = (x: string): string => rule(x, { mods: [{ q: 'noMove', if: "e('ability')" }] });
  const at = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
  const satyr = (rules: string[]): Table => put(['AR....c'], { A: hero(['wpn.dagger'], [0, 0, 0, 0], { hp: 99 }), R: { m: 'mon.satyr-reveler', rules } }).start('R');
  it('mon.satyr-reveler.fleet (7911): no Shift after the attack for a Satyr who is held, and 2 inches for one who is not', () => {
    expect([at(satyr([]), 'R'), at(satyr([held()]), 'R')]).toEqual([3, 1]);
  });
  it('4397: their standard movement is unaffected, and it still brings them to their attack', () => {
    const t = put(['A......R....'], { A: hero(['wpn.dagger'], [0, 0, 0, 0], { hp: 99 }), R: { m: 'mon.dire-wolf', rules: [held()] } }).start('R');
    expect(at(t, 'R')).toBe(1);
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('mon.gorebeak-bear.charging-gore (8098): a step whose movement is forbidden is not valid, and the bear walks instead', () => {
    const at2 = (rules: string[]): Table => put(['A......GG', '.......GG'], { A: hero(['wpn.dagger'], [0, 0, 0, 0], { hp: 99 }), G: { m: 'mon.gorebeak-bear', rules } }).start('G');
    const steps = (t: Table): unknown[] => t.last.filter((e) => e.t === 'ai' && (e as One).by === 'step');
    const free = at2([]), t = at2([NOW('ability-only')]);
    expect([steps(free).length, steps(t).length]).toEqual([1, 0]);
    expect(at(t, 'G')).toBeLessThan(7);
  });
  it('4397: the Move and Shift actions of a Hero carry neither word', () => {
    const t = put(['A.....', '......'], { A: hero([], [0, 0, 0, 0], { rules: [held()] }), B: foe() }).start('A');
    expect(t.move(3, 0).u('A').sq).toBe(3);
  });
});

describe('what a Check resists when its failure steers somebody (3073, 7388, 7447)', () => {
  const check = (v: string): Op[] => [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { mods: [{ q: 'steer', v }] } }] }] as never;
  // "your Checks made to resist enemy effects that would force your movement, attacks, or target choices are rolled with Advantage"
  const roll = (v: string, word: string): number => {
    const r = rule(`will-${v}-${word}`, { acts: [{ id: 'will', name: 'Will', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy' }], do: check(v) }] }), own = rule(`mind-${word}`, { mods: [{ q: 'checkAdv', if: `resists('${word}')` }] });
    const t = put(['A..B'], { A: hero([], [0, 0, 0, 0], { rules: [r] }), B: foe({ rules: [own] }) }).start('A').dice([20, 2], [20, 19]).act(`ability:${r}#act.will`, 'B');
    return 2 - t.left;
  };
  it('7447: whoever chooses their attacks or targets forces a choice, and whoever chooses their path forces their movement', () => {
    expect([roll('attacks', 'choice'), roll('targets', 'choice'), roll('path', 'move'), roll('path targets', 'choice'), roll('path targets', 'move')]).toEqual([2, 2, 2, 2, 2]);
  });
  it('neither is the other', () => { expect([roll('attacks', 'move'), roll('path', 'choice')]).toEqual([1, 1]); });
  it('2663: a path that somebody else chooses is not Forced Movement', () => {
    expect([...causesOf(C, check('path'))]).toEqual([]);
    expect([...causesOf(C, [{ op: 'push', who: 'tgt', d: 1 }] as never)]).toContain('force');
  });
});

describe('Learn to Play: hands before a Reaction (16172)', () => {
  // "changing active Hands equipment costs 0 AP and may be done immediately before an action or Reaction; the 2 Hands limit still applies"
  const edric = (hold: Record<string, string>, profile = 'learn', rows = ['AB']): Table => {
    const items = printed(DB, 'hero.learn.edric').items;
    for (const i of items) { if (i.slot !== ('chest' as never)) delete i.slot; if (hold[i.e]) i.slot = hold[i.e] as never; }
    const t = table({ rows, profile, who: { A: { hero: 'hero.learn.edric', rec: { items } }, B: { hero: 'hero.learn.varek', side: 1 } } } as never);
    t.stop = true;
    return t.start('B');
  };
  const asks = (t: Table): string[] => t.ask!.options.map((o) => o.label), take = (t: Table, label: string): Table => { t.stop = false; return t.decide({ n: t.ask!.n, pick: [t.ask!.options.find((o) => o.label === label)!.id] }); };
  const slots = (t: Table): Record<string, string> => Object.fromEntries(t.u('A').items.filter((i) => ['main', 'off', 'both'].includes(i.slot ?? '')).map((i) => [i.e, i.slot!]));
  const KNIVES = { 'wpn.throwing-knives': 'main', 'shd.heater-shield': 'off' };
  it('rule.a-3 (16172): Edric Parries with the Longsword that he takes up, for the 1 AP of the Parry, and keeps the shield', () => {
    const t = edric(KNIVES).act('attack:0', 'A'), ap = t.u('A').ap;
    expect(asks(t)).toEqual(expect.arrayContaining(['Parry (Longsword)', 'Block']));
    // The Battleaxe deals 2 + 3 (a natural 1 would miss), and the Longsword answers with 7 + 3 (an 8 would explode, 1690).
    // The forecast reckons with the sword in hand: 8 + 3 at most, against 13 at most.
    const odds = react(t.s, t.ask!)!.options, of = (l: string) => odds[t.ask!.options.filter((o) => o.id !== 'no').findIndex((o) => o.label === l)];
    expect(of('Parry (Longsword)').works).toBeGreaterThan(0.2);
    expect(slots(t)).toEqual(KNIVES);
    t.dice([10, 2, ''], [8, 7, '']); take(t, 'Parry (Longsword)');
    expect([slots(t), t.u('A').ap, t.u('A').hp, t.left]).toEqual([{ 'wpn.longsword': 'main', 'shd.heater-shield': 'off' }, ap - 1, 16, 0]);
  });
  it('rule.a-3 (16172): with the Longsword in both hands he Blocks with the shield, and the sword stays in one', () => {
    const t = edric({ 'wpn.longsword': 'both' }).act('attack:0', 'A');
    expect(asks(t)).toEqual(expect.arrayContaining(['Parry', 'Block (Heater Shield)']));
    take(t.dice([10, 5, ''], [8, 4, ''], [8, 4, '']), 'Block (Heater Shield)');
    expect(slots(t)).toEqual({ 'wpn.longsword': 'main', 'shd.heater-shield': 'off' });
    expect(t.u('A').hp).toBe(16); // 5 + 3 against two dice of 4
  });
  it('nothing more is offered when what he holds will do, nor in any other game (7.2: Interact [1 AP])', () => {
    const held = asks(edric({ 'wpn.longsword': 'main', 'shd.heater-shield': 'off' }).act('attack:0', 'A'));
    expect(held.filter((x) => /Parry|Block/.test(x))).toEqual(['Block', 'Parry']);
    const basic = asks(edric(KNIVES, 'basic').act('attack:0', 'A'));
    expect(basic.filter((x) => /Parry|Block/.test(x))).toEqual(['Block']);
  });
  it('1677: nobody takes up a weapon to Parry a ranged attack', () => {
    const t = edric(KNIVES, 'learn', ['A...B']);
    gear(t, { main: t.u('B').items.findIndex((i) => i.e === 'wpn.javelin') }).act('attack:0:thrown', 'A');
    expect(asks(t).filter((x) => /Parry/.test(x))).toEqual([]);
  });
});

/** A battle in its setup, answered question by question. */
class Prep {
  s: State;
  constructor(plan: One) { this.s = begin(makePlan(DB, plan as never)).state; }
  get q(): Ask { return this.s.ask!; }
  pick(id?: string): this { this.s = step(this.s, { n: this.q.n, pick: [id ?? String(this.q.ctx.suggest)] }).state; return this; }
  /** Takes every suggestion until a question fits. */
  to(r: RegExp): this { for (let i = 0; i < 80 && this.s.ask && !r.test(this.q.title); i++) this.pick(); expect(this.s.ask?.title).toMatch(r); return this; }
  done(): this { for (let i = 0; i < 80 && this.s.ask && ['setup', 'deploy'].includes(this.q.point); i++) this.pick(); return this; }
}
const heldBy = (s: State, u: number): string[] => s.units[u].items.filter((i) => ['main', 'off', 'both'].includes(i.slot ?? '')).map((i) => `${i.slot} ${i.e}`);

describe('Hands equipment before deployment (16172, 16640)', () => {
  it('rule.b-4 (16640): each Hero is asked once, before anybody stands on the board, and the suggestion changes nothing', () => {
    const p = new Prep({ scenario: 'scn.basic-1', size: 2, seed: 5 }).to(/hold\?$/), was = p.s.units.map((u) => heldBy(p.s, u.id)), seen: number[] = [];
    while (/hold\?$/.test(p.q.title)) { expect(p.s.units.some((u) => u.kind === 'hero' && u.at === 'in')).toBe(false); seen.push(p.q.u); expect(p.q.side).toBe(p.s.units[p.q.u].side); p.pick(); }
    expect([...new Set(seen)].sort()).toEqual(p.s.units.filter((u) => u.kind === 'hero').map((u) => u.id));
    expect(seen).toHaveLength(4);
    expect(p.s.units.map((u) => heldBy(p.s, u.id))).toEqual(was);
    expect(p.q.point).toBe('deploy');
  });
  it('rule.a-3 (16172): Edric begins with the Throwing Knives and the shield, and never with more than two hands full', () => {
    const p = new Prep({ scenario: 'scn.learn-1', from: 'learn', seed: 3 }).to(/^What does Edric.* hold/), u = p.q.u;
    expect(p.q.options.filter((o) => o.label.split(' and ').length > 2)).toEqual([]);
    p.pick(p.q.options.find((o) => o.label === 'Throwing Knives and Heater Shield')!.id).done();
    expect(heldBy(p.s, u).sort()).toEqual(['main wpn.throwing-knives', 'off shd.heater-shield']);
  });
  it('16172: whoever leaves the setup to the game is asked nothing, and a core party has chosen already (3364)', () => {
    expect(new Prep({ scenario: 'scn.learn-1', from: 'learn', seed: 3, variants: ['auto-setup'] }).q.point).not.toBe('setup');
    const p = new Prep({ scenario: 'scn.greenmark-1', size: 2, seed: 3 }), asked: string[] = [];
    for (let i = 0; i < 80 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) { asked.push(p.q.title); p.pick(); }
    expect(asked.length).toBeGreaterThan(3);
    expect(asked.filter((x) => /hold\?$/.test(x))).toEqual([]);
  });
});

describe('the ground that the parties lay (17639, 17641)', () => {
  const B = 'scn.basic-1';
  let was: ScenarioDef;
  beforeAll(() => {
    was = SCN.scenarios.get(B)!;
    SCN.scenarios.set(B, { ...was, deploy: { ...was.deploy, edges: true }, terrain: [
      { ids: ['road'], who: 'winner', what: 'the road', across: true },
      { ids: ['pc1', 'pc2'], who: 'turns', what: 'a ruin, cart, or low wall', kinds: ['ruin', 'cart', 'lowwall'], centre: 4 },
      { ids: ['q1', 'q2', 'q3', 'q4'], who: 'turns', what: 'a piece of cover', quarters: true },
    ] });
  });
  afterAll(() => { SCN.scenarios.set(B, was); });
  const prep = (seed: number, ...variants: string[]): Prep => new Prep({ scenario: B, size: 2, seed, variants });
  const edges = (s: State, side: number): Set<string> => { const z = s.map.zones[(s.scen.zone as string[])[side]], xs = z.map((q) => q % 24), ys = z.map((q) => (q / 24) | 0); return new Set([Math.max(...ys) < 4 ? 'N' : '', Math.min(...ys) > 19 ? 'S' : '', Math.max(...xs) < 4 ? 'W' : '', Math.min(...xs) > 19 ? 'E' : ''].filter(Boolean)); };
  it('scn.basic-1.deployment (17641): the winner sees no terrain, may take any of the four edges, and the other side has the opposite one', () => {
    for (const [at, other] of [['N', 'S'], ['E', 'W'], ['S', 'N'], ['W', 'E']]) {
      const p = prep(6), win = p.s.scen.winner as number;
      expect([p.q.side, p.q.options.map((o) => o.id).sort(), p.s.map.features.length, p.s.map.type.some((x) => x > 0)]).toEqual([win, ['E', 'N', 'S', 'W'], 0, false]);
      p.pick(at);
      expect([[...edges(p.s, win)], [...edges(p.s, 1 - win)]], at).toEqual([[at], [other]]);
      expect(p.s.map.features.filter((f) => /^(pc|q)/.test(f.id))).toHaveLength(6);
      p.done();
      for (const u of p.s.units.filter((x) => x.kind === 'hero')) expect(p.s.map.zones[(p.s.scen.zone as string[])[u.side]]).toContain(u.sq);
    }
  });
  it('17641: the suggested edge leaves the board that the seed makes, and so does a setup without questions', () => {
    const auto = prep(6, 'auto-setup').s, p = prep(6).pick();
    expect([[...p.s.map.type], p.s.map.marks]).toEqual([[...auto.map.type], auto.map.marks]);
  });
  it('scn.basic-1.terrain (17639): the winner lays the road, then the sides take turns with 6 pieces, the loser first, and every limit holds', () => {
    const p = prep(9, 'by-hand').pick('W'), win = p.s.scen.winner as number, who: string[] = [], w = 24, mid = [11 * 24 + 11, 11 * 24 + 12, 12 * 24 + 11, 12 * 24 + 12];
    expect(p.q.title).toBe('Place the road.');
    expect(p.q.options.map((o) => o.label).sort()).toEqual(['From north to south', 'From west to east']);
    expect(p.q.side).toBe(win);
    p.pick('way:ns');
    // The last square on the list is as far from the suggestion as a player can go.
    while (/^(Choose|Place) a (ruin|piece)/.test(p.q.title)) { if (p.q.title.startsWith('Place')) who.push(p.q.side === win ? 'W' : 'L'); else expect(p.q.options.map((o) => o.id)).toEqual(['ruin', 'cart', 'lowwall']); p.pick(p.q.options.at(-1)!.id); }
    expect(who).toEqual(['L', 'W', 'L', 'W', 'L', 'W']);
    const f = p.s.map.features, road = f.find((x) => x.id === 'road')!, six = f.filter((x) => /^(pc|q)\d/.test(x.id));
    expect(new Set(road.cells.map((q) => (q / w) | 0)).size).toBe(24);
    expect([six.length, new Set([...six.flatMap((x) => x.cells), ...road.cells]).size]).toEqual([6, 54 + road.cells.length]);
    for (const x of six.slice(0, 2)) { expect([x.art, x.type]).toEqual(['lowwall', 2]); expect(Math.min(...x.cells.flatMap((q) => mid.map((m) => distSq(w, q, m))))).toBeLessThanOrEqual(8); }
    expect(new Set(six.slice(2).flatMap((x) => { const k = new Set(x.cells.map((q) => `${q % w < 12}${q < 288}`)); expect(k.size).toBe(1); return [...k]; })).size).toBe(4);
    p.done();
    expect(p.s.round).toBe(1);
    for (const o of p.s.objs) expect(p.s.map.type[o.sq], o.name).toBeLessThan(2);
  });
  it('17643: Monster Entries still stand 5 to 7 inches out and 4 apart, whatever the parties laid, on thirty boards', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = prep(seed, 'by-hand');
      for (let i = 0; i < 40 && p.s.ask && !/Monster Entry/.test(p.q.title); i++) p.pick(p.q.options[(seed * 7 + i * 13) % p.q.options.length].id);
      p.done();
      const e = p.s.objs.filter((o) => o.kind === 'entry'), mid = [11 * 24 + 11, 11 * 24 + 12, 12 * 24 + 11, 12 * 24 + 12];
      for (const x of e) { const d = Math.min(...mid.map((m) => distSq(24, x.sq, m))); expect([d >= 10, d <= 14, p.s.map.type[x.sq]], `${seed}`).toEqual([true, true, 0]); for (const y of e) if (x !== y) expect(distSq(24, x.sq, y.sq), `${seed}`).toBeGreaterThanOrEqual(8); }
      expect(p.s.units.filter((u) => u.at === 'in').every((u) => p.s.map.type[u.sq] < 2), `${seed}`).toBe(true);
    }
  });
  it('without the variant nobody is asked for terrain', () => { const p = prep(9).pick(); expect(p.q.title).toMatch(/Monster Entry/); });
  it('a definition that the board cannot serve is refused', () => {
    const files = [...SCN.scenarios.values()], secs = [...SCN.secondaries.values()], weas = [...SCN.weathers.values()], back = (l: ScenarioDef[]): string[] => register([['x.scn.ts', { batch: 'x', source: '', scenarios: l, secondaries: secs, weathers: weas } as unknown as ScenarioFile]]);
    const bad = back(files.map((d) => (d.id === B ? { ...d, deploy: { ...d.deploy, by: 'same' as const }, terrain: [{ ids: ['pc9'], who: 'turns' as const, what: 'x', kinds: ['castle'] }] } : d)));
    expect(bad).toEqual([`${B}: deploy.edges is a choice of the winner between the zones A and B`, `${B}: no kind of terrain "castle"`, `${B}: no terrain "pc9" on its map`]);
    expect(back(files)).toEqual([]);
  });
});
describe('Boss Scale in competitive play (rule.9-7.bosses, 10163)', () => {
  const VOID = 'mon.the-ancient-void-dragon', h = (side = 0): One => hero([], [0, 0, 0, 0], { side }), FAR = ['A.B.C.E..............', ...Array(11).fill('')] as string[];
  const four = (): Record<string, One> => ({ A: h(), B: h(), C: h(1), E: h(1) });
  const send = (t: Table, x: One = {}): Table => run(t, [{ op: 'arrive', key: `boss${nth}`, units: [{ m: VOID }], at: 'point', within: 6, ...x } as never], 18, 6);
  const dragons = (t: Table): number[] => t.s.units.filter((u) => u.key === VOID).map((u) => u.hpMax);
  it('two Heroes on each side are a Boss Scale of 4: 84 HP each (10187)', () => {
    const t = table({ rows: ['A.B.C.E...........WWW', '..................WWW', '..................WWW'], who: { W: { m: VOID }, ...four() }, size: 2 } as never);
    expect([t.u('W').hpMax, t.u('W').hp, t.u('W').mon!.scale]).toEqual([336, 336, 4]);
  });
  it('it counts Heroes, not twice the Party Size, and neither a Hireling nor a Summon', () => {
    const t = send(table({ rows: ['A.B.C.H.S.'], who: { A: h(), B: h(), C: h(1), H: { hire: 'hire.torchbearer', side: 1 }, S: { m: 'mon.dire-wolf', side: 1 } }, size: 2 } as never));
    expect(dragons(t)).toEqual([3 * 84]);
  });
  it('solo and cooperative play keep the starting Party Size', () => expect(dragons(send(table({ rows: FAR, who: { A: h(), B: h() }, size: 3 } as never)))).toEqual([3 * 84]));
  it('a side that the Boss is at peace with does not count, and the least is 1', () => {
    const of = (hostile: string): number[] => dragons(send(table({ rows: FAR, who: { A: h(), C: h(1), E: h(1) }, size: 2 } as never), { hostile }));
    expect([of('parties'), of('party'), of('rival'), of('none')]).toEqual([[3 * 84], [84], [2 * 84], [84]]);
  });
  it('starting Heroes who have fallen count for a Boss who comes later, and one who falls afterwards changes nothing', () => {
    const t = table({ rows: FAR, who: four(), size: 2 } as never).set((s) => { s.units[0].hp = 0; s.units[2].hp = 0; s.units[2].at = 'dead' as never; });
    expect(dragons(send(t))).toEqual([336]);
    t.set((s) => { s.units[3].hp = 0; s.units[3].at = 'dead' as never; }).round();
    expect([maxHp(t.s, t.s.units.find((u) => u.key === VOID)!), t.s.units.find((u) => u.key === VOID)!.mon!.scale]).toEqual([336, 4]);
  });
  it('`scale` in a rule of the Boss is its own, and in any other rule that of the first Boss', () => {
    const t = send(send(table({ rows: FAR, who: four(), size: 2 } as never)), { hostile: 'party' }), [x, y] = t.s.units.filter((u) => u.key === VOID).map((u) => u.id);
    const read = (self: number): number => num('10 * scale', { s: t.s, self, tgt: -1, by: -1, own: -1, it: -1, src: null });
    expect([read(x), read(y), read(t.id('A'))]).toEqual([40, 20, 40]);
  });
  it('a real battle with two parties fixes it from the Heroes that the setup made', () => {
    const s = begin(makePlan(DB, { seed: 3, scenario: 'scn.basic-1', mode: 'pvpve', size: 3 })).state, u = actor(s, D.profile(VOID), { side: 2 });
    expect([u.hpMax, u.mon!.scale, s.scen.bossScale]).toEqual([6 * 84, 6, 6]);
  });
});

describe('a route with Jumps that is longer than the movement (7707, 7763, 8085)', () => {
  // 8085: "Standing Leap (6")." 7763: "may Jump up to X" during their movement". 7707: "moves as far as their Speed allows along the shortest legal route".
  const LEAP = [{ r: 'sa.standing-leap', v: { x: 6 } }];
  const go = (row: string, w: One): { x: number; how: string } => {
    const t = put([row, '#'.repeat(24)], { A: foe({ side: 0 }), B: { m: 'mon.dire-wolf' }, W: w }).start('W');
    return { x: t.u('W').sq, how: t.evs('step').map((e) => (e as { how?: string }).how ?? 'w').join('') };
  };
  const wolf = (x: One = {}): One => ({ m: 'mon.dire-wolf', spd: 6, rules: LEAP, ...x });
  it('mon.blood-ape.standing-leap (8085): on open ground they walk the whole 6"', () => expect(go('A..........W', { m: 'mon.blood-ape' })).toEqual({ x: 5, how: 'wwwwww' }));
  it('the next Jump is cut to what is left: 3" on foot and 3" of a leap over Difficult Terrain, or 1" into it for one who cannot leap', () => {
    const row = 'A...ddddd...W';
    expect([go(row, wolf()).x, go(row, wolf({ rules: [] })).x]).toEqual([6, 8]);
  });
  it('it is not cut to end in a pit or in Dangerous Terrain, and the whole Jump is made as soon as the movement pays for it', () => {
    for (const row of ['A.....ooo...W', 'A.....xxx...W']) expect([go(row, wolf()).x, go(row, wolf({ spd: 7 })).x]).toEqual([9, 5]);
  });
  it('nor in the space of an ally', () => expect([go('A..ddd.dd...W', wolf()).x, go('A..dddBdd...W', wolf()).x]).toEqual([6, 7]));
  it('clipPath does the same for whoever is moved along a route, at 2" for each 1" without Standing Leap', () => {
    const cut = (row: string, leap: number, max: number): unknown => { const t = put([row], { A: hero([], [0, 0, 0, 0]) }), g = grid(t.s); return clipPath(g, emptyOcc(g.w, g.h), moverFor(t.s, t.u('A'), { leap, speed: 24 }), [[6, 'j']], max); };
    expect([cut('A......', 12, 8), cut('A......', 0, 8), cut('A......', 12, 12), cut('Aooooo.', 12, 8), cut('A......', 0, 3)]).toEqual([[[4, 'j']], [[2, 'j']], [[6, 'j']], [], []]);
  });
});

describe('an area reaches those who take up no space (mon.vaultfang.ceiling-ambush, 8669)', () => {
  // 8669: "The marker does not occupy space or block movement. Use its ground position for distance, LOS, Areas of Effect, and targeting."
  const roof = (): string => rule('roof', { mods: [{ q: 'noSpace' }] });
  const over = (x: One = {}): One => ({ m: 'mon.vaultfang', hp: 20, rules: [roof()], ...x });
  const move = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { s.units[t.id(who)].sq = t.sq(x, y); });
  const names = (t: Table, l: number[]): string => l.map((i) => (t.s.units[i].key === 'mon.vaultfang' ? 'V' : i === t.id('A') ? 'A' : 'B')).sort().join('');
  const three = (): Table => put(['A...V...B', '.........', '.........'], { A: hero([], [0, 0, 0, 0]), V: over(), B: foe({ hp: 20 }) });
  const blast = (x: number, r: number): Op[] => [{ op: 'area', at: 'point', shape: { aura: r }, hits: 'any' }, { op: 'damage', to: 'area', roll: '3', type: 'fire', noDodge: true }] as never;
  it('the op `area` hits them once on their square and beside it, and not from farther away', () => {
    const at = (x: number): number => lost(run(three(), blast(x, 1), x, 0), 'V');
    expect([at(4), at(3), at(2), at(6)]).toEqual([3, 3, 0, 0]);
  });
  it('they and whoever stands below are both in it, each once, and the marker is still in nobody\'s way', () => {
    const t = move(three(), 'B', 4, 0);
    expect(occ(t.s).who[t.sq(4, 0)]).toBe(t.id('B'));
    expect(names(t, unitsAt(t.s, [t.sq(4, 0), t.sq(5, 0), t.sq(4, 0)]))).toBe('BV');
    run(t, blast(4, 1), 4, 0);
    expect([lost(t, 'V'), lost(t, 'B'), lost(t, 'A')]).toEqual([3, 3, 0]);
  });
  it('not one who has left the board', () => {
    const t = three().set((s) => { s.units.find((u) => u.key === 'mon.vaultfang')!.at = 'gone' as never; });
    expect(unitsAt(t.s, [t.sq(4, 0)])).toEqual([]);
  });
  it('the area of a button and a zone reach them too, and a wall may be laid where only the marker is', () => {
    const wall = { t: 'area', shape: { wall: 3 }, range: 12 };
    const id = rule('casts', { acts: [
      { id: 'burst', cost: {}, target: [{ t: 'area', shape: { burst: 1 }, range: 12, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '2', type: 'fire', noDodge: true }] },
      { id: 'wall', cost: {}, target: [wall], do: [{ op: 'zone', at: 'area', name: 'Wall', veil: 'wall' }] }] } as never);
    const t = put(['A...V...B', '.........', '.........'], { A: hero([], [0, 0, 0, 0], { ap: 3, rules: [id] }), V: over(), B: foe({ hp: 20 }) }).start('A');
    const lay = (x: number): string | null => t.no(`ability:${id}#act.wall`, { at: [x, 0], dir: t.sq(x + 1, 0) } as never);
    expect([lay(3), lay(6)].map((x) => x === null)).toEqual([true, false]);
    t.act(`ability:${id}#act.burst`, { at: [4, 0] } as never);
    expect([lost(t, 'V'), lost(t, 'B')]).toEqual([2, 0]);
    run(t, [{ op: 'zone', at: 'point', shape: { burst: 1 }, name: 'Embers', until: 'roundEnd' }] as never, 4, 0);
    expect(SPACE.inside(t.s, t.s.zones.length - 1).map(Number)).toEqual([t.id('V')]);
  });
  it('a Monster counts them where it places an area', () => {
    const t = put(['W....A..V', '.........', '.........'], { W: { m: 'mon.dire-wolf' }, A: hero([], [0, 0, 0, 0]), V: over({ side: 0 }) }), w = t.id('W');
    const l = placements(t.s, t.u('W'), { t: 'area', shape: { burst: 2 }, range: 12 } as never, ctx({ self: w, tgt: w, by: w, own: w, ent: 'x', sel: [] }));
    expect(l.length).toBeGreaterThan(0);
    for (const p of l) expect(names(t, p.foes)).toBe('AV');
  });
});

describe('an instance of a condition that ends early, and a lasting copy on top of it', () => {
  // The Stirge drains A (3), and the Werewolf's Rending Claws (3) and Savage Bite (4) follow, both with Advantage (8181). A then rolls the STR Check of 8177.
  const bitten = (check: number): Table => put(['SAW', '...'], { S: { m: 'mon.stirge' }, A: hero([], [0, 0, 0, 0], { hp: 60 }), W: { m: 'mon.werewolf' } })
    .dice([4, 3, 'Blood Drain'], [12, 3, 'Claws'], [12, 2, 'Claws'], [12, 4, 'Bite'], [12, 2, 'Bite'], [20, check]).start('S').end().start('W').end();
  const after = (t: Table): unknown[] => { t.start('A').end(); return [60 - t.u('A').hp, t.u('A').cond.some((c) => c.c === 'bleeding')]; };
  it('mon.stirge.blood-drain (9821) and mon.werewolf.savage-bite (8177): the lasting Bleeding is the longer one, and outlives the first loss (1850)', () => {
    const t = bitten(2);
    expect([60 - t.u('A').hp, t.left]).toEqual([10, 0]);
    expect([after(t), after(t)]).toEqual([[12, true], [14, true]]);
  });
  it('mon.stirge.blood-drain (9821): when the Check against the Savage Bite is passed, theirs ends after it has caused HP loss once', () => {
    const t = bitten(19);
    expect([60 - t.u('A').hp, t.left]).toEqual([10, 0]);
    expect([after(t), after(t)]).toEqual([[12, false], [12, false]]);
  });
});

describe('a Slide in a direction that is shut at once', () => {
  // 7316: "Slide the target 4" in a direction you choose. On a Collision, they suffer 2d8 + INT arcane damage." 1373: Blocking or Impassable Terrain, or another combatant, makes it a Collision.
  const SLAM = 'pow.psychic.telekinetic-slam', hurt: Op[] = [{ op: 'damage', to: 'tgt', roll: '5', type: 'arcane' }];
  standIns({ [SLAM]: { target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'slide', to: 't0', d: 4, collide: [{ op: 'damage', to: 'tgt', roll: '2d8 + INT', type: 'arcane' }] }] } });
  const which = (t: Table): string[] => t.asked.filter((q) => /^(Slide|Push)/.test(q.title)).at(-1)?.options.map((o) => o.label) ?? [];
  const force = (t: Table, op: One, who = 'A'): Table => {
    const id = `${ID}force${nth++}`; C.addProg(id, id, [{ to: 'tgt', collide: hurt, ...op }] as never);
    return t.run((g) => g.push('prog', { c: { self: t.id(who), tgt: t.id('B'), by: t.id(who), own: t.id(who), it: -1, src: -1, ent: id }, ps: [{ p: id, i: 0 }] }));
  };
  const pair = (rows: string[]): Table => put(rows, { A: hero([], [0, 0, 0, 0]), B: foe() });
  it('pow.psychic.telekinetic-slam (7316): East into the adjacent wall is on offer among the open ways, and is a Collision after 0" (1373)', () => {
    const t = put(['A...B#......'], { A: hero([], [0, 0, 2, 0], { ap: 9, nrg: 9, rec: { powers: [SLAM] } }), B: foe() }).start('A');
    t.say('East, 0"').dice([20, 15], [8, 5], [8, 6]).act(`power:${SLAM}`, 'B');
    expect(which(t)).toContain('West, 3", Collision with A');
    // North of the first row is the edge of the battlefield, which is no Collision (1375).
    expect(which(t).filter((x) => x.includes(' 0"'))).toEqual(['East, 0", Collision']);
    expect([t.u('B').sq, lost(t, 'B'), t.left]).toEqual([t.sq(4, 0), 13, 0]);
  });
  it('each shut direction is its own, and names whoever stands there, who suffers nothing', () => {
    const t = force(put(['A..#', '..BC', '....'], { A: hero([], [0, 0, 0, 0]), B: foe(), C: foe() }).say('with C'), { op: 'slide', d: 2 });
    expect(which(t).filter((x) => x.includes(' 0"'))).toEqual(['Northeast, 0", Collision', 'East, 0", Collision with C']);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5, 0]);
  });
  it('psn.t3.black-gale-toxin (4395): "may Slide the target up to 3"" has it once, and can still be declined', () => {
    const at = (say: string): Table => force(pair(['A.B#']).say(say), { op: 'slide', d: 3, upTo: true });
    expect(which(at('East, 0"')).filter((x) => x.includes(' 0"'))).toEqual(['East, 0", Collision']);
    expect([lost(at('Do not move'), 'B'), lost(at('East, 0"'), 'B')]).toEqual([0, 5]);
  });
  it('a Push goes on to legal squares only (1369), a given direction is no choice, and a Monster takes an open one', () => {
    const t = force(pair(['..#.', 'AB..', '..#.']), { op: 'push', d: 1 });
    expect([which(t).some((x) => x.includes(' 0"')), t.u('B').sq, lost(t, 'B')]).toEqual([false, t.sq(2, 1), 0]);
    const u = force(pair(['A.B#']), { op: 'slide', d: 1, dir: '3' });
    expect([which(u), u.u('B').sq, lost(u, 'B')]).toEqual([[], u.sq(2, 0), 5]);
    const w = force(put(['W..B#', '...##'], { W: { m: 'mon.dire-wolf' }, B: foe() }), { op: 'slide', d: 1 }, 'W');
    expect([which(w), w.u('B').sq !== w.sq(3, 0), lost(w, 'B')]).toEqual([[], true, 0]);
  });
  it('rule.2-9-5 (915): Slippery Terrain wants a direction that allows a Slide, so a shut one is not on offer there', () => {
    const t = pair(['A...', '..B#', '....']);
    t.set((s) => { s.patches.push({ id: 990, cells: [t.sq(2, 1)], addTags: TAG.slippery }); s.terrKey = `voc-extra-slip${nth++}`; });
    const id = `${ID}force${nth++}`; C.addProg(id, id, [{ op: 'cond', to: 'tgt', c: 'prone' }] as never);
    t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id('B'), by: t.id('A'), own: t.id('A'), it: -1, src: -1, ent: id }, ps: [{ p: id, i: 0 }] }));
    expect([which(t).length > 1, which(t).some((x) => x.includes(' 0"'))]).toEqual([true, false]);
  });
});

describe('fixed damage of a Power', () => {
  // 7495: "The source combatant then suffers psychic damage equal to the amount reduced, to a maximum of 12."
  const BACK = 'pow.psychic.psychic-reversal', LANCE = 'pow.psychic.psychic-lance', SEEN = 'fx.voc-extra.seen';
  const answer = (fixed: boolean): Omit<PowerSpec, 'id'> => ({ crit: 'damage', react: { on: 'declare', if: 'trig.damaging && in(trig.aff, tgt) && dist(self, tgt) <= 12', protects: 'choose', who: 'any', effect: { k: 'reduce', roll: '3d6 + INT' }, do: [{ op: 'damage', ...(fixed ? { fixed: true as const } : {}), to: 'by', roll: 'min(amount, 12)', type: 'psychic', if: 'amount > 0' }] }, do: [] });
  standIns({ [BACK]: answer(true), [LANCE]: { target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '3d8 + INT', type: 'psychic' }] } });
  // 7399: "your psychic damage rolls deal an additional 1d6 psychic damage". 3066: "Add +3 damage when you deal psychic damage with a Power."
  const surge = (): string => rule('surge', { mods: [{ q: 'dmg', v: '1d6', type: 'psychic', if: "atk.hasType('psychic')" }] });
  const spear = (): string => rule('spear', { mods: [{ q: 'dmg', v: 3, type: 'psychic', once: 'source', fixed: true, if: "atk.of('power') && atk.hasType('psychic')" }] });
  const duel = (rules: string[]): Table => put(['AB...', '.E...'], { A: hero([], [0, 0, 2, 0], { ap: 9, nrg: 20, rules, rec: { powers: [BACK, LANCE] } }), B: foe({ side: 0 }), E: hero(['wpn.longsword'], [3, 0, 0, 0], { side: 1, hp: 90, ap: 3 }) });
  const back = (rules: string[], cast = 15, ...more: [number, number, string?][]): Table => duel(rules).start('E').say(BACK).dice([20, cast], [10, 9], [6, 1], [6, 1], [6, 1], ...(more as never[])).act('attack:0', 'B');
  it('pow.psychic.psychic-reversal (7495): what adds to psychic damage rolls (7399) adds nothing to it, and is there for the next roll', () => {
    const t = back([surge()]);
    expect([lost(t, 'B'), lost(t, 'E'), t.left]).toEqual([7, 5, 0]);
    t.end().start('A').dice([20, 15], [8, 1], [8, 1], [8, 1], [6, 4]).act(`power:${LANCE}`, 'E');
    expect([lost(t, 'E'), t.left]).toEqual([5 + 3 + 2 + 4, 0]);
  });
  it('tal.psion.mind-spear (3066): speaks of damage and not of rolls, so a dmg with `fixed` adds to it, and to a roll as ever', () => {
    const t = back([spear(), surge()]);
    expect([lost(t, 'E'), t.left]).toEqual([5 + 3, 0]);
    t.end().start('A').dice([20, 15], [8, 1], [8, 1], [8, 1], [6, 4]).act(`power:${LANCE}`, 'E');
    expect([lost(t, 'E'), t.left]).toEqual([8 + 3 + 2 + 4 + 3, 0]);
  });
  it('a Critical Cast adds its 1d4 (5323), which neither explodes nor makes a Critical Hit, and the damage stays that of the Power', () => {
    const seen = C.rules.has(SEEN) ? SEEN : rule('seen', { on: [{ at: 'attackRolled', if: "atk.of('power') && e('fixed') == 1", do: [{ op: 'thp', to: 'self', n: 1 }] }] });
    const t = back([seen, surge()], 20, [4, 4]);
    expect([lost(t, 'E'), t.left, t.u('A').thp]).toEqual([5 + 4, 0, 1]);
    expect(t.evs('damage').find((e) => (e as One).u === t.id('E'))).toMatchObject({ u: t.id('E'), by: t.id('A'), type: 'psychic' });
  });
  it('the preview of a Power with a fixed amount counts Mind Spear (3066) and the 1d4 of a Critical Cast, and not Psychometric Surge (7399)', () => {
    const avg = (rules: string[]): number => {
      const was = C.powers.get(LANCE)!.spec;
      C.powers.delete(LANCE); C.addPower(LANCE, { id: LANCE, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', fixed: true, to: 't0', roll: '6', type: 'psychic' }] });
      try { const t = duel(rules).start('A'); return preview(t.s, t.id('A'), t.decl(`power:${LANCE}`, ['E'])).odds[0].avg; } finally { C.powers.delete(LANCE); C.addPower(LANCE, was); }
    };
    const base = avg([]);
    expect([base > 0, avg([surge()]) - base]).toEqual([true, 0]);
    expect(avg([spear()])).toBeGreaterThan(base);
  });
  it('the words are refused where they mean nothing', () => {
    expect(() => rule('dice', { on: [{ at: 'damaged', do: [{ op: 'damage', to: 'by', roll: '1d6', type: 'psychic', fixed: true }] }] })).toThrow(/no dice/);
    expect(() => rule('other', { mods: [{ q: 'bonusDice', v: '1d6', fixed: true }] })).toThrow(/belongs to dmg/);
  });
});

describe('forced movement that names its way', () => {
  const run = (t: Table, op: One, names: One = {}, who = 'A'): Table => { const id = `${ID}way${nth++}`; C.addProg(id, id, [{ to: 'tgt', ...op }] as never); return t.run((g) => g.push('prog', { c: { self: t.id(who), tgt: t.id('B'), by: t.id(who), own: t.id(who), it: -1, src: -1, ent: id, names }, ps: [{ p: id, i: 0 }] })); };
  const hook = { op: 'slide', d: 3, toward: '$foe', clear: true };
  const lane = (row: string, rules: string[] = []): Table => put([row], { A: hero([], [0, 0, 0, 0]), B: foe({ rules }), C: hero([], [0, 0, 0, 0]) });
  // 6590: "Slide them 3" toward their nearest enemy, stopping before they would become adjacent to that enemy."
  it('pow.sorcery.mindhook (6590): slides 3" toward the enemy, and stops short of being adjacent, which is no Collision', () => {
    const at = (row: string, op: One = hook): [number, number] => { const t = lane(row); run(t, op, { foe: t.id('C') }); return [t.u('B').sq, t.evs('collision').length]; };
    expect(at('AB......C')).toEqual([4, 0]);
    expect(at('AB...C')).toEqual([3, 0]);
    expect(at('ABC')).toEqual([1, 0]);
    // Without `clear` it goes on into the enemy (1373).
    expect(at('AB..C', { op: 'slide', d: 3, toward: '$foe' })).toEqual([3, 1]);
  });
  it('pow.sorcery.mindhook (6590): it is a Slide, so what bars a Push and a Pull alone does not stop it, and what bars a Slide does', () => {
    const at = (kinds: string): number => { const t = lane('AB......C', [rule(`bar${nth++}`, { mods: [{ q: 'noForced', if: kinds }] })]); run(t, hook, { foe: t.id('C') }); return t.u('B').sq; };
    expect([at("e('kind') == 'push' || e('kind') == 'pull'"), at("e('kind') == 'slide'")]).toEqual([4, 1]);
  });
  // 5851: "Each enemy damaged by the Power is also Pushed 2" directly away from the line's centreline."
  it('pow.arcane.storm-of-annihilation (5851): a Push in a given direction is a choice of distance alone (R-108, owner), and whoever pushed is known', () => {
    const t = put(['A......', '...B...', '.......', '.......'], { A: hero([], [0, 0, 0, 0]), B: foe() });
    run(t, { op: 'push', d: 2, dir: '5' });
    expect([t.asked.map((a) => a.options.length), t.u('B').sq]).toEqual([[2], t.sq(3, 3)]);
    expect(t.evs('forced')[0]).toMatchObject({ k: 'push', by: t.id('A') });
    const u = put(['A......', '...B...', '.......', '.......'], { A: hero([], [0, 0, 0, 0]), B: foe({ rules: [rule(`nopush${nth++}`, { mods: [{ q: 'noForced', if: "e('kind') == 'push'" }] })] }) });
    expect(run(u, { op: 'push', d: 2, dir: '5' }).u('B').sq).toBe(u.sq(3, 1));
  });
  it('a direction is named once', () => {
    const bad = (op: One): (() => void) => () => C.addProg(`${ID}bad${nth++}`, ID, [{ to: 'tgt', d: 2, ...op }] as never);
    expect(bad({ op: 'push', from: 'self', dir: '5' })).toThrow(/each name a direction/);
    expect(bad({ op: 'slide', from: 'self', toward: 'by' })).toThrow(/each name a direction/);
    expect(bad({ op: 'slide', clear: true })).toThrow(/belongs to toward/);
    expect(bad({ op: 'push', toward: 'by' })).toThrow();
  });
});

describe('the origin square of an area with even sides (R-193)', () => {
  const WELL = 'pow.arcane.gravity-well', VAC = 'pow.arcane.shatter';
  const spec = (from: string): Omit<PowerSpec, 'id'> => ({ target: [{ t: 'area', shape: { rect: [4, 4] }, range: 18, hits: 'any' }], crit: 'none', do: [{ op: 'pull', to: 'area', d: 2, from }] });
  standIns({ [WELL]: spec('origin'), [VAC]: spec('point') });
  const field = (x: number, y: number): string[] => { const rows = Array.from({ length: 8 }, () => '............'.split('')); rows[7][0] = 'A'; rows[y][x] = 'B'; return rows.map((r) => r.join('')); };
  const at = (p: string, x: number, y: number): number[] => { const t = put(field(x, y), { A: caster([p]), B: foe() }).start('A').dice([20, 15]).act(`power:${p}`, { at: [6, 3] }); return [t.u('B').sq % t.s.map.w, Math.floor(t.u('B').sq / t.s.map.w)]; };
  // 5819: "All combatants in the area are Pulled 2" toward the centre." The origin is one of the central squares (737), and whoever stands there is not Pulled.
  it('pow.arcane.gravity-well (5819): `origin` is the one square that was chosen, and `point` the four in the middle', () => {
    expect([at(WELL, 8, 3), at(WELL, 6, 3), at(WELL, 7, 3)]).toEqual([[6, 3], [6, 3], [6, 3]]);
    expect(at(VAC, 7, 3)).toEqual([7, 3]);
  });
  it('4497: a zone remembers its origin square for its own rule', () => {
    const t = put(field(9, 1), { A: caster([]), B: foe() }), id = `${ID}org${nth++}`;
    C.addProg(id, id, [{ op: 'zone', at: 'area', name: 'Pull', until: 'roundEnd', rule: { on: [{ at: 'enters', who: 'any', do: [{ op: 'pull', to: 'self', d: 2, from: 'origin' }] }] } }] as never);
    const cells = [5, 6, 7, 8].flatMap((x) => [2, 3, 4, 5].map((y) => t.sq(x, y))), org = t.sq(6, 3);
    t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: -1, by: t.id('A'), own: t.id('A'), it: -1, src: -1, ent: id, names: { cells, point: org, mid: [org, org, 2] } }, ps: [{ p: id, i: 0 }] }));
    expect(t.s.zones[0].at).toBe(org);
    expect(t.s.zones[0].org).toBeUndefined();
    const u = put(field(9, 3), { A: caster([]), B: foe() });
    u.run((g) => g.push('prog', { c: { self: u.id('A'), tgt: -1, by: u.id('A'), own: u.id('A'), it: -1, src: -1, ent: id, names: { cells, point: u.sq(7, 4), mid: [u.sq(7, 4), org, 2] } }, ps: [{ p: id, i: 0 }] }));
    expect([u.s.zones[0].at, u.s.zones[0].org]).toEqual([org, u.sq(7, 4)]);
    // Whoever enters is Pulled onto that very square.
    const into = `${ID}into${nth++}`; C.addProg(into, into, [{ op: 'slide', to: 'tgt', d: 1, dir: '7' }] as never);
    u.say('Southwest').run((g) => g.push('prog', { c: { self: u.id('B'), tgt: u.id('B'), by: -1, own: -1, it: -1, src: -1, ent: into }, ps: [{ p: into, i: 0 }] }));
    expect(u.u('B').sq).toBe(u.sq(7, 4));
  });
});

describe('the die of a Critical Cast in damage that comes later (5324)', () => {
  const KNOT = 'pow.arcane.gravity-knot', ICE = 'pow.arcane.ice-prison';
  standIns({
    [KNOT]: { target: [{ t: 'area', shape: { rect: [2, 2] }, range: 18, hits: 'any' }], do: [{ op: 'zone', at: 'area', name: 'Gravity Knot', until: 'roundEnd', crit: true, rule: { on: [{ at: 'leaves', who: 'any', once: 'adventure', do: [{ op: 'damage', to: 'self', roll: '1d6 + own.INT', type: 'arcane', noDodge: true }] }] } }] },
    [ICE]: { target: [{ t: 'unit', who: 'any', range: 12, n: 2, upTo: true }], do: [{ op: 'grant', to: 't0', crit: true, until: 'roundEnd', rule: { name: 'Ice Prison', on: [{ at: 'forcedEnd', once: 'adventure', do: [{ op: 'damage', to: 'self', roll: '1d8 + own.INT', type: 'ice', noDodge: true }] }] } }] },
  });
  const shove = (t: Table, who: string): Table => { const id = `${ID}shove${nth++}`; C.addProg(id, id, [{ op: 'slide', to: 'tgt', d: 2, dir: '3' }] as never); return t.run((g) => g.push('prog', { c: { self: t.id(who), tgt: t.id(who), by: -1, own: -1, it: -1, src: -1, ent: id }, ps: [{ p: id, i: 0 }] })); };
  const field = (p: string): Table => put(['A...B....', '....C....', '.........'], { A: caster([p]), B: foe(), C: foe() }).start('A');
  it('pow.arcane.gravity-knot (5753): the first who leaves the area suffers one die more, and the second does not', () => {
    const t = field(KNOT).dice([20, 20]).act(`power:${KNOT}`, { at: [4, 0] });
    t.dice([6, 2], [6, 3]); shove(t, 'B'); t.dice([6, 4]); shove(t, 'C');
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([5, 4, 0]);
    const u = field(KNOT).dice([20, 15]).act(`power:${KNOT}`, { at: [4, 0] });
    u.dice([6, 2]); shove(u, 'B');
    expect([lost(u, 'B'), u.left]).toEqual([2, 0]);
  });
  it('pow.arcane.ice-prison (5662): the same for a granted rule, and it is one die for all who have it', () => {
    const t = field(ICE).dice([20, 20]).act(`power:${ICE}`, ['B', 'C']);
    t.dice([8, 2], [8, 3]); shove(t, 'C'); t.dice([8, 4]); shove(t, 'B');
    expect([lost(t, 'C'), lost(t, 'B'), t.left]).toEqual([5, 4, 0]);
  });
  it('crit is refused where no damage comes of it', () => {
    expect(() => rule('still', { on: [{ at: 'actStart', do: [{ op: 'grant', to: 'self', crit: true, rule: { mods: [{ q: 'av', v: 1 }] } }] }] })).toThrow(/deals damage/);
  });
});

describe('one type for a whole roll', () => {
  const METEOR = 'pow.arcane.meteor-impact', LANCE = 'pow.divine.divine-wrath';
  const two = { target: [{ t: 'unit' as const, who: 'any' as const, range: 24 }], do: [{ op: 'damage' as const, to: 't0', roll: '1d6', type: 'fire', also: [{ roll: '2d6', type: 'arcane' as const }] }] };
  standIns({ [METEOR]: two, [LANCE]: two });
  // 5760: "Choose fire, ice, or lightning. Until the end of the round, your Arcane Spell damage uses that type."
  const cast = (p: string, type: 'all' | undefined, more: string[] = []): Table => put(['A...B....'], { A: caster([p], { rules: [rule(`convert${nth++}`, { mods: [{ q: 'dmgType', v: 'ice', ...(type ? { type } : {}), if: "atk.trad == 'arcane'" }] }), ...more] }), B: foe({ rules: [rule(`cold${nth++}`, { mods: [{ q: 'immune', v: 'ice' }] })] }) }).start('A').dice([20, 15], [6, 1], [6, 1], [6, 1]);
  it('pow.arcane.elemental-conversion (5760): every type of the roll changes, and what is added to it as well', () => {
    expect(lost(cast(METEOR, 'all').act(`power:${METEOR}`, 'B'), 'B')).toBe(0);
    expect(lost(cast(METEOR, undefined).act(`power:${METEOR}`, 'B'), 'B')).toBe(2);
    expect(lost(cast(METEOR, 'all', [rule('arc', { mods: [{ q: 'dmg', v: 3, type: 'arcane' }] })]).act(`power:${METEOR}`, 'B'), 'B')).toBe(0);
  });
  it('pow.arcane.elemental-conversion (5760): a Divine Prayer keeps its types', () => {
    expect(lost(cast(LANCE, 'all').act(`power:${LANCE}`, 'B'), 'B')).toBe(3);
  });
});

describe('gear: words and sums', () => {
  // 4781: "The target's listed AV is reduced by 1 for the rest of the adventure." 7.4: the highest of several bonuses counts, and a malus is none.
  it('itm.volcanic-greathammer (4781): its malus to AV takes away from AV of any origin, and bonuses from items still do not add up', () => {
    const from = (ent: string, v: number): string => { const p = `${ID}av${nth++}`; C.addRule(p, ent, { name: p, mods: [{ q: 'av', v }] }); return p; };
    const av = (...rules: string[]): number => { const t = put(['AB'], { A: hero([], [0, 0, 0, 0]), B: foe({ rules }) }); return sum(t.s, 'av', t.id('B')); };
    const base = av(), slag = from('itm.volcanic-greathammer', -1);
    expect([av(rule('two', { mods: [{ q: 'av', v: 2 }] }), slag) - base, av(from('pot.t1.stoneskin-draught', 2), slag) - base, av(slag) - base]).toEqual([1, 1, -1]);
    expect(av(from('pot.t1.stoneskin-draught', 2), from('itm.the-aegis', 1)) - base).toBe(2);
  });
  it("itm.surestrike-sword (4732): rerollOnes takes 'all' for every 1, and no other word", () => {
    const swing = (v: 'all' | 1): Table => put(['AB'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { rules: [rule(`ones${nth++}`, { mods: [{ q: 'rerollOnes', v }, { q: 'baseDice', v: 1 }] })] }), B: foe() }).start('A');
    const t = swing('all').dice([10, 1], [10, 1], [10, 4], [10, 5]).act('attack:0', 'B'), u = swing(1).dice([10, 1], [10, 1], [10, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left, lost(u, 'B'), u.left]).toEqual([4 + 5 + 3, 0, 4 + 1 + 3, 0]);
    expect(() => rule('most', { mods: [{ q: 'rerollOnes', v: 'most' }] })).toThrow(/most/);
  });
});

describe('a wall for some Powers alone', () => {
  const WALL = 'itm.wall-of-the-world', MOTE = 'pow.arcane.arcane-dart', DART = 'pow.arcane.ice-ray', WARP = 'pow.arcane.reality-warp', SHOCK = 'pow.arcane.shatter', WELL = 'pow.arcane.gravity-well', DEPLOY = 'ability:shd.pavise#act.deploy';
  const bolt = { target: [{ t: 'unit' as const, who: 'any' as const }], do: [{ op: 'damage' as const, to: 't0', roll: '1', type: 'arcane' }] };
  const blast = { target: [{ t: 'area' as const, shape: { rect: [4, 4] as [number, number] }, range: 18, hits: 'any' as const }], do: [{ op: 'damage' as const, to: 'area', roll: '1', type: 'arcane' }] };
  standIns({ [MOTE]: bolt, [DART]: bolt, [WARP]: bolt, [SHOCK]: blast, [WELL]: blast });
  let was: unknown;
  beforeAll(() => { const m = C.rules.get(WALL)!.mods; was = m.powerWall; m.powerWall = C.rules.get(rule('tiers', { mods: [{ q: 'powerWall', v: '1 2' }] }))!.mods.powerWall; });
  afterAll(() => { const m = C.rules.get(WALL)!.mods; if (was) m.powerWall = was as never; else delete m.powerWall; });
  const stand = (shield = WALL, rules: string[] = []): Table => put(['A....C'], { A: { ...caster([], { rules, plain: [2, 3, 0, 0] }), side: 1, rec: { powers: [MOTE, DART, WARP, SHOCK, WELL], items: [{ e: 'wpn.longbow', q: 1 }] } }, C: hero([shield], [5, 0, 0, 0], { ap: 6, side: 0 }) }).start('C').act(DEPLOY, [4, 0]);
  // 4685: "it uses that mundane shield's non-magical rules in addition". 4167: "Deploy [1 AP]: Place the Pavise touching your space."
  it('itm.wall-of-the-world (4726, 4685): the Deploy of the mundane shield places the named one, and it is picked up as itself', () => {
    const t = stand();
    expect([t.s.objs.length, t.u('C').items.some((i) => i.e === WALL && i.q > 0)]).toEqual([1, false]);
    const o = t.s.objs[0];
    t.act(`interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`);
    expect(t.u('C').items.some((i) => i.e === WALL && i.q > 0)).toBe(true);
    expect(t.s.patches).toHaveLength(0);
  });
  // 4726: "While deployed, Tier 1-2 Powers treat it as Blocking Terrain for LOS and Areas of Effect. It remains Cover Terrain for every other purpose."
  it('itm.wall-of-the-world (4726): no LOS through it for a Power of Tier 1, also for whoever draws LOS through Cover Terrain', () => {
    // Cover Terrain between them blocks LOS as well (698), so only somebody with such a rule, as with the Stormcaller (4767), tells the two apart.
    const eyes = rule('eyes', { mods: [{ q: 'ignoreCover', v: 'through' }] });
    expect([MOTE, DART, SHOCK, WARP, WELL].map((p) => D.power(p)!.tier)).toEqual([0, 1, 2, 3, 3]);
    const why = (b: string, shield = WALL): string | null => stand(shield, [eyes]).end().start('A').no(b, 'C');
    expect(why(`power:${DART}`)).toMatch(/Blocking/);
    expect(['attack:0', `power:${MOTE}`, `power:${WARP}`].map((b) => why(b))).toEqual([null, null, null]);
    expect(why(`power:${DART}`, 'shd.pavise')).toBeNull();
    // Without that rule it is what it was for everybody else.
    expect(stand().end().start('A').no(`power:${WARP}`, 'C')).toMatch(/Cover Terrain/);
  });
  it('itm.wall-of-the-world (4726): an area of Tier 2 stops at it and cannot begin in it, and one of Tier 3 does neither', () => {
    const hit = (p: string, x: number, shield?: string): number => { const t = stand(shield).end().start('A'); return t.dice([20, 15]).act(`power:${p}`, { at: [x, 0] }) && lost(t, 'C'); };
    expect([hit(SHOCK, 3), hit(WELL, 3), hit(SHOCK, 3, 'shd.pavise')]).toEqual([0, 1, 1]);
    const t = stand().end().start('A');
    expect(t.no(`power:${SHOCK}`, { at: [4, 0] })).toMatch(/cannot start/);
    expect(t.no(`power:${WELL}`, { at: [4, 0] })).toBeNull();
  });
  it('powerWall takes a list of Tiers', () => {
    expect(() => rule('no', { mods: [{ q: 'powerWall', v: '1-2' }] })).toThrow(/list of Tiers/);
    expect(() => rule('none', { mods: [{ q: 'powerWall' }] })).toThrow(/powerWall/);
  });
});

/* What Undead and Constructs lose under Imperial Command, and what a sealed doorway keeps from Monsters (7.17). */
describe('harm as a fact of noUse, and zones that nobody aims past or destroys', () => {
  const MON: Record<string, ActorProfile> = {}, NAT = { id: `${ID}claw`, name: 'Claw', kind: 'melee', reach: 1, dmg: [{ roll: '1d8', type: 'slashing' }] } as NatAttack;
  let was: typeof D;
  beforeAll(() => { was = D; setDb({ ...was, nat: (id) => (id === NAT.id ? NAT : was.nat(id)), profile: (id) => MON[id] ?? was.profile(id) }); });
  afterAll(() => setDb(was));
  const mon = (id: string, x: Partial<ActorProfile> = {}): One => { const k = ID + id; MON[k] = { id: k, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 5, sz: 1, ap: 2, ab: null, tags: ['undead'], rules: [], nat: [NAT.id], ...x } as ActorProfile; return { m: k }; };
  const steps = (...l: string[]): ActorProfile['ai'] => l.map((id, i) => ({ id, n: i + 1, name: id.split('.').at(-1)!, ends: false })) as ActorProfile['ai'];
  const own = (name: string, spec: RuleSpec): string => { const k = `mon.voc-extra.${name}`; C.addRule(k, k, { name, ...spec }); return k; };
  const did = (t: Table): unknown[] => (t.last.filter((e) => e.t === 'ai') as unknown as { by: string; name?: string }[]).map((e) => (e.by === 'step' ? e.name : e.by));

  describe('itm.the-hollow-crown (4909): "cannot make attacks, cast harmful Powers, or use harmful Special Abilities"', () => {
    const at = (mods: RuleSpec['mods'], first = 0): Table => {
      const roar = own('roar', { acts: [{ id: 'step', cost: {}, do: [{ op: 'lose', to: 'enemies(self, 12)', roll: '3' }] }] }), knit = own('knit', { acts: [{ id: 'step', cost: {}, do: [{ op: 'thp', to: 'self', n: 4 }] }] });
      const lash = own('lash', { acts: [{ id: 'step', cost: {}, do: [{ op: 'strike' }] }] });
      const dread = own('dread', { on: [{ at: 'actStart', do: [{ op: 'lose', to: 'enemies(self, 12)', roll: '1' }] }] }), calm = own('calm', { on: [{ at: 'actStart', do: [{ op: 'luck', to: 'self', n: 1 }] }] });
      const use = own('use', { acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'lose', to: 'tgt', roll: '6' }] }] });
      return put(['AM......'], { A: hero([], [0, 0, 0, 0], { hp: 40 }), M: { ...mon('husk', { ai: steps(...[roar, lash, knit].slice(first)) }), rules: [dread, calm, use, ...(mods ? [rule('command', { mods })] : [])] } }).free().start('M');
    };
    /** Losses of HP by its abilities, and not by its Claw. */
    const theirs = (t: Table): unknown[] => t.evs('hploss').filter((e) => e.kind === 'loss').map((e) => e.n);
    it('the harmful steps and abilities are closed, also one that only strikes, and the harmless ones go on', () => {
      const t = at([{ q: 'noUse', v: 'ability', if: "e('harmful')" }]);
      expect(did(t)).toEqual(['knit', 'engaged']);
      expect(t.u('M').thp).toBe(4);
      expect(theirs(t)).toEqual([]); // neither the Roar, nor the Dread at the start, nor the ability in place of the attack
    });
    it('nothing is closed without the rule, and everything with noUse alone', () => {
      expect([0, 1, 2].map((i) => did(at(undefined, i))[0])).toEqual(['roar', 'lash', 'knit']); // one step in an activation
      expect(theirs(at(undefined))).toEqual([1, 3, 6]); // the Dread, the Roar, and the ability in place of the Claw
      const t = at([{ q: 'noUse', v: 'ability' }]);
      expect([did(t), t.u('M').thp, theirs(t)]).toEqual([['engaged'], 0, []]);
    });
    it('a Hero under the same words keeps the buttons that harm nobody', () => {
      const both = rule('both', { mods: [{ q: 'noUse', v: 'ability item', if: "e('harmful')" }], acts: [
        { id: 'hurt', name: 'Hurt', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'lose', to: 'tgt', roll: '2' }] },
        { id: 'help', name: 'Help', cost: { ap: 1 }, target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 2 }] }] });
      const t = put(['A..B'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { rules: [both] }), B: foe() }).start('A');
      expect(t.no(`ability:${both}#act.hurt`, 'B')).toMatch(/prevents/);
      expect(t.no(`ability:${both}#act.help`)).toBeNull();
    });
  });

  // 5114: "Until the end of the round, non-Boss Monsters cannot willingly pass through that terrain feature, destroy it, or target anything through or past it."
  describe('itm.vial-of-iron-vein-blood (5114)', () => {
    const FOR = 'self.monster && !self.boss';
    const seal = (): string => rule('seal', { acts: [{ id: 'seal', name: 'Seal', cost: { ap: 1 }, target: [{ t: 'square', range: 12 }], do: [{ op: 'zone', at: 'map', where: 'dist($sq, at(t0)) == 0', name: 'Blood', until: 'roundEnd', rule: { name: 'Blood', mods: [{ q: 'noPast', if: FOR }, { q: 'noRaze', if: FOR }] } }] }] });
    /** A doorway at (3, 1) between two rooms, sealed by A. */
    const at = (boss = false): Table => {
      const s = seal(), t = put(['...#....', 'A.....M.', 'N..#..C.'], { A: hero([], [0, 0, 0, 0], { rules: [s] }), M: mon('guard', { boss }), N: mon('guard2'), C: hero([], [0, 0, 0, 0]) });
      t.start('A').act(`ability:${s}#act.seal`, [3, 1]);
      return t;
    };
    const AREA = { t: 'area' as const, shape: { burst: 1 }, range: 12 }, ANY = { t: 'unit' as const, who: 'any' as const, range: 12 };
    const units = (t: Table, who: string, x: object = ANY): string[] => { const u = t.u(who); return unitChoices(t.s, u, x as never, ctx({ self: u.id })).map((i) => t.s.units[i].id).map((i) => ['A', 'M', 'N', 'C'].find((k) => t.id(k) === i)!).filter((k) => k !== who); };
    const spots = (t: Table, who: string, x: object = AREA): number[] => { const u = t.u(who); return squareChoices(t.s, u, x as never, ctx({ self: u.id })); };
    it('a Monster targets nobody past it, friend or foe, and no area begins there, while its own room is open', () => {
      const t = at();
      expect(units(t, 'M')).toEqual(['C']);
      const l = spots(t, 'M');
      expect([[5, 1], [4, 0], [3, 1], [2, 1], [1, 1], [0, 1]].map(([x, y]) => l.includes(t.sq(x, y)))).toEqual([true, true, true, false, false, false]);
      expect(spots(t, 'M', { t: 'point', range: 12 }).includes(t.sq(1, 1))).toBe(false);
      expect(visible(t.s, t.u('M')).map((x) => x.id)).toEqual([t.id('C')]);
      expect(placements(t.s, t.u('M'), { ...AREA, range: 12 } as never, ctx({ self: t.id('M') })).flatMap((p) => p.foes)).toEqual([t.id('C')]);
    });
    it('Heroes and a Boss aim through it, everybody still has LOS, and it ends with the round', () => {
      const t = at();
      expect(units(t, 'A')).toContain('M');
      expect(spots(t, 'A').includes(t.sq(5, 1))).toBe(true);
      expect(hasLos(t.s, t.u('M'), t.u('A'))).toBe(true);
      const b = at(true);
      expect(units(b, 'M')).toContain('A');
      expect(spots(b, 'M').includes(b.sq(1, 1))).toBe(true);
      t.end().free().round();
      expect(units(t, 'M')).toContain('A');
    });
    it('what needs no LOS is kept from it as well, and nothing is where the straight line misses the zone', () => {
      const blind = { t: 'unit', who: 'any', range: 12, los: false }, t = at(), b = at(true);
      expect([units(t, 'M', blind), units(b, 'M', blind)]).toEqual([['C'], ['A', 'N', 'C']]); // from (6, 1) to N the line passes (3, 1.5), in the doorway
      t.set((x) => { x.units[t.id('C')].sq = t.sq(6, 0); x.units[t.id('M')].sq = t.sq(6, 2); });
      expect(units(t, 'M', blind)).toEqual(['N', 'C']); // along the third row it runs through the wall beside the doorway
    });
    it('an object past it cannot be chosen either', () => {
      const pick = (boss: boolean): number => { const t = at(boss); t.run((g) => { addObj(g, { key: 'urn', name: 'Urn', kind: 'urn', at: t.sq(1, 1) } as never); }); return objectChoices(t.s, t.u('M'), { t: 'object', range: 12 }, ctx({ self: t.id('M') })).length; };
      expect([pick(false), pick(true)]).toEqual([0, 1]);
    });
    it('a Monster does not destroy what is sealed, but may lay something on it, and a Boss or a Hero destroys it', () => {
      let n = 0;
      const doer = (who: string, boss: boolean, op: object): Table => {
        const s = seal(), t = put(['...#....', 'A..#..M.', '...#....'], { A: hero([], [0, 0, 0, 0], { rules: [s] }), M: mon('ram', { boss }) });
        const lay = `${ID}lay${n}#do`;
        C.addProg(lay, lay.slice(0, -3), [{ op: 'zone', at: 'map', where: '$sq == $door', name: 'Blood', until: 'roundEnd', rule: { name: 'Blood', mods: [{ q: 'noRaze', if: FOR }] } }] as Op[]);
        t.start('A').run((g) => { g.push('prog', { c: ctx({ self: t.id('A'), own: t.id('A'), ent: s, names: { door: placeAt(t.sq(3, 1)) } }), ps: [{ p: lay, i: 0 }] }); });
        const p = `${ID}raze${n++}#do`;
        C.addProg(p, p.slice(0, -3), [op] as Op[]);
        return t.run((g) => g.push('prog', { c: ctx({ self: t.id(who), own: t.id(who), ent: p.slice(0, -3) }), ps: [{ p, i: 0 }] }));
      };
      const type = (t: Table, y: number): number => grid(t.s).type[t.sq(3, y)], raze = { op: 'terrain', at: 'map', where: "terrain($sq, 'blocking')", type: 0, h: 0, clear: 'all', add: ['difficult'] };
      const m = doer('M', false, raze);
      expect([type(m, 0), type(m, 1), type(m, 2)]).toEqual([0, 3, 0]);
      expect([type(doer('M', true, raze), 1), type(doer('A', false, raze), 1)]).toEqual([0, 0]);
      const ice = doer('M', false, { op: 'terrain', at: 'map', where: "terrain($sq, 'blocking')", add: ['difficult'] });
      expect([type(ice, 1), grid(ice.s).tags[ice.sq(3, 1)] & TAG.difficult]).toEqual([3, TAG.difficult]);
    });
    it('a sealed door with HP keeps its last one against a Monster, and falls to a Hero', () => {
      const hp = (who: string): (number | boolean)[] => {
        const t = at();
        t.run((g) => { addObj(g, { key: 'gate', name: 'Gate', kind: 'door', hp: 5, av: 0, at: t.sq(3, 1) } as never); });
        const o = t.s.objs.at(-1)!, p = `${ID}ram-${who}#do`;
        C.addProg(p, p.slice(0, -3), [{ op: 'damage', to: 'tgt', roll: '9', type: 'blunt', noDodge: true }] as Op[]);
        t.free().run((g) => g.push('prog', { c: ctx({ self: t.id(who), own: t.id(who), by: t.id(who), tgt: o.body![0], ent: p.slice(0, -3) }), ps: [{ p, i: 0 }] }));
        return [!!t.s.objs.find((x) => x.id === o.id && !x.gone), t.s.units[o.body![0]].hp];
      };
      expect(hp('M')).toEqual([true, 1]);
      expect(hp('A')[0]).toBe(false);
    });
    it('both words belong in the rule of a zone, and take no value', () => {
      const bad = (q: 'noPast' | 'noRaze'): (() => unknown)[] => [() => rule('bad', { mods: [{ q, v: 1 }] }), () => rule('bad2', { on: [{ at: 'actStart', do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'x', mods: [{ q }] } }] }] })];
      for (const q of ['noPast', 'noRaze'] as const) { const [a, b] = bad(q); expect(a).toThrow(/takes no/); expect(b).toThrow(/rule of a zone/); }
    });
  });

  // 1374: "In Grid Mode, each square of Push must increase the target's grid distance from the source [...]. If more than one legal square qualifies, the controller of the effect chooses."
  it('itm.salttides-tide-curse (5045, 1374): a Push goes round a lone wall, because a legal square leads away, and collides where none does', () => {
    const push = rule('tide', { acts: [{ id: 'tide', name: 'Tide', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 2 }], do: [{ op: 'push', to: 'tgt', d: 3, collide: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] }] });
    const at = (rows: string[]): Table => put(rows, { A: hero([], [0, 0, 0, 0], { rules: [push] }), B: foe() }).start('A').free().act(`ability:${push}#act.tide`, 'B');
    const open = at(['.AB#....', '........']), shut = at(['.AB#....', '..##....']);
    expect([open.u('B').sq === open.sq(2, 0), open.u('B').cond.some((c) => c.c === 'prone')]).toEqual([false, false]);
    expect([shut.u('B').sq === shut.sq(2, 0), shut.u('B').cond.some((c) => c.c === 'prone')]).toEqual([true, true]);
  });
});

describe('unaffected, by what a trigger does as an entry of its own', () => {
  // 12583: "When a Power, scroll, or special item effect targets the Guardian, that effect has no effect on the Guardian. Resolve it against every other target normally."
  const of = (...k: string[]): string => rule(`null-${k.join('-')}`, { mods: [{ q: 'unaffected', if: k.map((x) => `atk.of('${x}')`).join(' || ') }] });
  /** What felled them. 1559: any blunt Critical Hit makes a Monster Prone "after the attack resolves", which is the weapon's damage type and no special item effect. */
  const down = (t: Table): string | undefined => t.u('M').cond.find((c) => c.c === 'prone')?.ent;
  // 4793: "On a Critical Hit, the target immediately loses 1 AP and is knocked Prone."
  const crit = (rules: string[], more: string[] = []): Table =>
    put(['AM'], { A: hero([], [3, 0, 0, 0], { rec: { items: [{ e: 'itm.mordains-hammer', q: 1, slot: 'main' }] }, rules: more }), M: { m: 'mon.swamp-troll', rules } }).start('A').dice([12, 12], [20, 2]).act('attack:0', 'M');
  it("itm.mordains-hammer (4793, 12583): the rider of a special weapon neither shakes nor fells, and its attack, Fatal, and blunt Critical Hit (1559) still count", () => {
    const t = crit([of('power', 'scroll', 'special')]), u = crit([]);
    expect([!!u.u('M').mon!.shaken, down(u)]).toEqual([true, 'itm.mordains-hammer']);
    expect([!!t.u('M').mon!.shaken, down(t)]).toEqual([false, 'rule.5-3']);
    expect(lost(t, 'M')).toBe(lost(u, 'M'));
    expect(lost(t, 'M')).toBeGreaterThan(0);
    expect(t.left).toBe(0);
  });
  it('itm.mordains-hammer (4793, 12583): Powers and scrolls alone leave the hammer its rider, and a talent keeps its own inside such an attack', () => {
    expect(!!crit([of('power', 'scroll')]).u('M').mon!.shaken).toBe(true);
    const daze = rule('daze', { on: [{ at: 'attackHit', do: [{ op: 'ap', to: 'tgt', n: -1 }] }] });
    const t = crit([of('power', 'scroll', 'special')], [daze]);
    expect([!!t.u('M').mon!.shaken, down(t)]).toEqual([true, 'rule.5-3']);
  });
  // 4822: "After a non-Total Miss melee attack against you resolves, the attacker suffers 4 fire damage."
  it('itm.cloak-of-infernal-embers (4822, 12583): the answer of a special item to an attack is asked about too', () => {
    const at = (rules: string[]): Table => put(['AB'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { rules }), B: foe({ rec: { items: [{ e: 'itm.cloak-of-infernal-embers', q: 1, slot: 'back' }] } }) }).start('A').free().dice([10, 7]).act('attack:0', 'B');
    expect(lost(at([]), 'A')).toBe(4);
    expect(lost(at([of('special')]), 'A')).toBe(0);
    expect(lost(at([of('power', 'scroll')]), 'A')).toBe(4);
  });
  it('every op asks, inside an attack and without a Source, and the user is never kept from their own item (12583)', () => {
    let n = 0;
    const go = (ent: string, op: One, inside: boolean, rules: string[], to = 'M'): Table => {
      const p = `${ent}#voc${n++}`; C.addProg(p, ent, [op] as never);
      const t = put(['AM....', '......'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { rules: to === 'A' ? rules : [] }), M: { m: 'mon.swamp-troll', rules: to === 'A' ? [] : rules } }).free();
      return t.run((g) => {
        const src = inside ? openSrc(g, { k: 'attack', by: t.id('A'), ent: 'wpn.longsword', name: 'Longsword', tg: [t.id('M')], aff: [t.id('M')] }).id : -1;
        g.push('prog', { c: ctx({ self: t.id('A'), own: t.id('A'), by: t.id('A'), tgt: t.id(to), src }), ps: [{ p, i: 0 }] });
      });
    };
    const ops: [One, (t: Table) => unknown][] = [
      [{ op: 'shake', to: 'tgt' }, (t) => !!t.u('M').mon!.shaken],
      [{ op: 'lose', to: 'tgt', roll: '3', sure: true }, (t) => lost(t, 'M') === 3],
      [{ op: 'remove', who: 'tgt', how: 'escaped' }, (t) => t.u('M').at !== 'in'],
      [{ op: 'teleport', who: 'tgt', d: 2 }, (t) => t.u('M').sq !== t.sq(1, 0)],
      [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Mark', mods: [{ q: 'av', v: -1 }] } }, (t) => t.u('M').rules.some((r) => r.r.includes('#voc'))],
    ];
    const guard = [of('power', 'scroll', 'special')];
    for (const [op, did] of ops) for (const inside of [true, false]) {
      const res = (ent: string, rules: string[]): unknown => did(go(ent, op, inside, rules));
      expect([op.op, inside, res('itm.mordains-hammer', []), res('itm.mordains-hammer', guard), res('pow.arcane.arcane-bolt', guard), res('trait.fatal', guard), res(`${ID}talent`, guard)]).toEqual([op.op, inside, true, false, false, true, true]);
    }
    expect(lost(go('itm.mordains-hammer', { op: 'lose', to: 'tgt', roll: '3', sure: true }, true, guard, 'A'), 'A')).toBe(3);
  });
  it('a trait of the weapon that attacks is part of the attack, and no ability of its own (12583)', () => {
    const p = 'trait.fatal#voc-part'; C.addProg(p, 'trait.fatal', [{ op: 'shake', to: 'tgt' }] as never);
    const at = (kind: string): boolean => {
      const t = put(['AM'], { A: hero(['wpn.longsword'], [3, 0, 0, 0]), M: { m: 'mon.swamp-troll', rules: [of(kind)] } });
      t.run((g) => { const x = openSrc(g, { k: 'attack', by: t.id('A'), ent: 'wpn.longsword', name: 'Longsword', tg: [t.id('M')], aff: [t.id('M')] }); g.push('prog', { c: ctx({ self: t.id('A'), own: t.id('A'), by: t.id('A'), tgt: t.id('M'), src: x.id }), ps: [{ p, i: 0 }] }); });
      return !!t.u('M').mon!.shaken;
    };
    expect([at('ability'), at('attack')]).toEqual([true, false]);
  });
});

describe('the round limit while every Hero is Knocked Out and might yet rise (scn-greenmark-1)', () => {
  // 12155: "The adventure ends immediately when one party claims a majority of the Standing Stones placed after scaling, after Round 7, or when all Heroes are defeated."
  // 14831: "The allied side immediately loses if: [...] all allied Heroes are Knocked Out with no legal recovery remaining, [...] the primary objective becomes impossible".
  const S1 = 'scn.greenmark-1', S2 = 'scn.greenmark-2', HOPE = `${ID}hope`;
  let was: ScenarioDef;
  beforeAll(async () => {
    await load();
    // Something that could still bring a fallen Hero back, and never does.
    rule('hope', { on: [{ at: 'roundStart', do: [{ op: 'heal', to: 'heroes()', roll: '1', if: 'round > 90' }] }] });
    // Without the batch's own rule for the same line, so that only the layer is looked at.
    was = SCN.scenarios.get(S2)!;
    SCN.scenarios.set(S2, { ...was, rules: was.rules!.filter((r) => !r.endsWith('.last-round')) });
  });
  afterAll(() => { SCN.scenarios.set(S2, was); });
  const down = (t: Scene, hope: boolean, ...who: string[]): Scene => t.set((s) => { if (hope) s.global.push({ r: HOPE, id: s.nextId++, own: -1 }); for (const w of who) { const u = s.units[t.id(w)]; u.hp = 0; u.luck = 0; } });
  it('scn.greenmark-2 (12155): the end of Round 7 ends it, and the end of Round 6 does not', () => {
    const t = down(scene(S2).clear(true).until(6), true, 'A1', 'A2').round();
    expect([t.end_, t.s.round]).toEqual([null, 7]);
    expect(t.judge().end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'catastrophe', why: 'Round 7 is over, and the objective is not complete.' });
    expect(t.s.round).toBe(7);
  });
  it('scn.greenmark-1 (12080, 12039): after Round 8 there, where the Pursuit clock has its own word for it', () => {
    const t = down(scene(S1).clear().until(7), true, 'A1', 'A2').round();
    expect([t.end_, t.s.round]).toEqual([null, 8]);
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'catastrophe', why: 'No Hero has been extracted by the end of Round 8.' });
  });
  it('scn.greenmark-2 (12155): with nothing that could bring them back it is over at once', () => {
    expect(down(scene(S2).clear(true).until(3), false, 'A1', 'A2').judge().end_).toMatchObject({ grade: 'catastrophe', why: 'Every Hero has fallen.' });
  });
  it('scn.greenmark-2.groves-boon (12149): the boon of whoever activates a Stone is no hope for a party that is down, and a rule that heals others for the same deed is', () => {
    // 12149: "Each time a Hero successfully activates a Standing Stone, that Hero immediately chooses one: heal 1d6 HP, or regain 1d4 NRG. This boon applies only to the activating Hero."
    const heal = (name: string, at: string, to: string): string => rule(name, { on: [{ at, who: 'any', do: [{ op: 'heal', to, roll: '1', if: 'round > 90' }] }] } as never);
    const over = (r: string): boolean => { const t = scene(S2).clear(true).until(3); t.set((s) => { if (r) s.global.push({ r, id: s.nextId++, own: -1 }); }); return !!down(t, false, 'A1', 'A2').judge().end_; };
    expect(scene(S2).s.global.some((x) => x.r === `${S2}.groves-boon`)).toBe(true);
    expect([over(''), over(heal('deed-self', 'tally', 'self')), over(heal('deed-all', 'tally', 'heroes()')), over(heal('clock-all', 'roundEnd', 'heroes()'))]).toEqual([true, true, false, false]);
  });
  it('scn.greenmark-1 (12080, 14831): an objective that is lost does not wait for them, and one that lies on the ground is not lost', () => {
    const at = (gone: boolean): Scene => { const t = scene(S1).clear().fell('boar', 'A1'); return down(t, true, 'A1', 'A2').set((s) => { if (gone) s.objs.find((o) => o.key === 'pelt')!.gone = 1 as never; }).judge(); };
    expect(at(false).end_).toBeNull();
    expect(at(true).end_).toMatchObject({ winner: -1, grade: 'catastrophe', why: 'The Pristine Boar Pelt is lost.' });
  });
  it('scn.greenmark-2 (12155): in competitive play Round 7 was the last already', () => {
    const t = down(scene(S2, { mode: 'pvpve', size: 1 }).clear(true).until(6), true, 'A1', 'B1').round();
    expect(t.end_).toBeNull();
    expect(t.round().end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
});

describe('Cover that a rule gives to some attacks only (weather-2)', () => {
  // 11992: "Ranged attacks made at targets more than 10" away treat the target as having **Cover** (their base damage dice roll with **Disadvantage**)."
  const MIRAGE = 'atk.attack && atk.ranged && dist(self, tgt) > 10';
  const field = (gap: number, who: One, b: One = {}): Table => {
    const r = rule('mirage', { mods: [{ q: 'cover', if: MIRAGE }] });
    return put([`A${'.'.repeat(gap - 1)}B..`], { A: who, B: foe({ ap: 0, ...b }) }).set((s) => { s.global.push({ r, id: s.nextId++, own: -1 }); }).start('A');
  };
  const BOW = hero(['wpn.shortbow'], [0, 2, 0, 0]);
  it('wea.sun-drowned.shimmering-heat-mirage (11992): a ranged attack from 11" has Disadvantage, and one from 10" has not', () => {
    const t = field(11, BOW).dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.evs('damage.roll')[0].dis, lost(t, 'B'), t.left]).toEqual([['Cover'], 5, 0]);
    const u = field(10, BOW).dice([6, 5]).act('attack:0', 'B');
    expect([u.evs('damage.roll')[0].dis, lost(u, 'B'), u.left]).toEqual([[], 7, 0]);
  });
  it('wea.sun-drowned.shimmering-heat-mirage (11992): the picture of the aim says so before the attack, and nobody is in Cover from anything else', () => {
    const seen = (gap: number): boolean => { const t = field(gap, BOW); return aimView(t.s, t.u('A'), t.u('B'), { u: t.id('A'), w: 0, how: 'ranged', t: [t.id('B')] } as never).cover; };
    expect([seen(11), seen(10)]).toEqual([true, false]);
    const t = field(11, BOW);
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(false);
    // A spear in the hand is no ranged attack, whatever the distance would be.
    expect(field(1, hero(['wpn.great-falchion'], [3, 0, 0, 0])).dice([10, 5]).act('attack:0', 'B').evs('damage.roll')[0].dis).toEqual([]);
  });
  it('wea.sun-drowned.shimmering-heat-mirage (11992): a rule that asks cover(a, b) about that attack knows of it, and at 10" does not', () => {
    const r = rule('sheltered', { mods: [{ q: 'av', v: 2, if: 'cover(self, by)' }] });
    expect([lost(field(11, BOW, { rules: [r] }).dice([6, 5], [6, 3]).act('attack:0', 'B'), 'B'), lost(field(10, BOW, { rules: [r] }).dice([6, 5]).act('attack:0', 'B'), 'B')]).toEqual([5 - 2, 7]);
  });
});

describe('Advantage on a roll of AD (sec-greenmark)', () => {
  // 11200: "Once per adventure, before that Hero rolls one defensive Check or one AD, they may consume the token to gain Advantage on that roll or add +2 to that AD result."
  // 17967: "Add one extra die of the same type to the affected roll, then ignore the lowest single die result among the affected dice."
  const ADV = 'Consume it: Advantage on the AD', TWO = 'Consume it: +2 to the AD';
  const charm = (): string => rule('charm', { mods: [
    { q: 'checkAdv', once: 'next', may: 'Consume it: Advantage on the Check' },
    { q: 'adAdv', once: 'next', may: ADV }, { q: 'ad', v: 2, once: 'next', may: TWO }, { q: 'shieldAdv', once: 'next', may: 'Consume it: Advantage on the Block' },
  ] });
  const MAIL = 'arm.mail-shirt', SLASH = hero(['wpn.great-falchion'], [3, 0, 0, 0], { ap: 9 });
  const duel = (items: (string | Item)[], x: One = {}): Table => put(['AB'], { A: SLASH, B: { ...hero(items, [2, 0, 0, 0], { side: 1, hp: 99, ap: 0, ...x }) } }).run((g) => attach(g, g.s.units[1], charm(), 1, { t: 'adventure' })).start('A');
  const hit = (t: Table): Table => t.act('attack:0', 'B');
  const offered = (t: Table): string[] => t.asked.flatMap((q) => q.options.map((o) => o.label)).filter((l) => l.startsWith('Consume it'));
  const kept = (t: Table, i = 0): unknown => (t.evs('av')[i] as never as { rolls: { r: number; kept?: boolean }[] }).rolls.map((r) => [r.r, r.kept !== false]);
  it('sec.greenmark.altar-of-the-antlered-path (11200): one more d6 for the Mail Shirt, the lowest ignored, and the token is gone', () => {
    // 1d10 = 7, +3 STR: 10 slashing. AD 2 and 5, keep 5.
    const t = hit(duel([MAIL]).say(ADV).dice([10, 7], [6, 2], [6, 5]));
    expect([lost(t, 'B'), kept(t), t.left]).toEqual([5, [[2, false], [5, true]], 0]);
    expect(offered(t)).toEqual([TWO, ADV]);
    // The second attack of the activation rolls with Disadvantage, and one AD die.
    hit(t.dice([10, 7], [10, 8], [6, 4]));
    expect([lost(t, 'B'), offered(t).length, t.left]).toEqual([5 + 6, 2, 0]);
  });
  it('sec.greenmark.altar-of-the-antlered-path (11200): one or the other: whoever adds 2 rolls one die, and is not asked about Advantage', () => {
    const t = hit(duel([MAIL]).say(TWO, ADV).dice([10, 7], [6, 2]));
    expect([lost(t, 'B'), offered(t), t.left]).toEqual([10 - 4, [TWO], 0]);
  });
  it('sec.greenmark.altar-of-the-antlered-path (11200): no AD, no offer: without Chest armour, and against damage that AV does not reduce', () => {
    expect(offered(hit(duel([]).dice([10, 7])))).toEqual([]);
    const t = duel([MAIL]).run((g) => g.push('dmg', { u: 1, sid: openSrc(g, { k: 'rule', by: 0, ent: 'rule.fire', name: 'Fire', types: ['fire'], tg: [1], aff: [1] }).id, by: 0, r: fixed(6, 'fire') }));
    expect([lost(t, 'B'), offered(t)]).toEqual([6, []]);
  });
  it('sec.greenmark.altar-of-the-antlered-path (11200): one roll: a token that went into the Dodge is not there for the AD of the same attack', () => {
    const t = hit(duel([MAIL], { ap: 1 }).say('react.dodge', 'Advantage on the Check').dice([10, 7], [20, 2], [20, 3], [6, 4]));
    expect([lost(t, 'B'), offered(t), t.left]).toEqual([6, ['Consume it: Advantage on the Check'], 0]);
  });
  it('sec.greenmark.altar-of-the-antlered-path (11200): the AD of a Block is a roll of its own, and the Chest die beside it stays one', () => {
    // Chest d6 = 1. Block with the Round Shield: d6 = 3 and 4, keep 4.
    const t = hit(duel([MAIL, 'shd.round-shield'], { ap: 1 }).say('block', 'Advantage on the Block').dice([10, 7], [6, 1], [6, 3], [6, 4]));
    expect([lost(t, 'B'), kept(t), t.left]).toEqual([10 - 5, [[1, true], [3, false], [4, true]], 0]);
  });
  it('qual.a.masterwork (3769): with Advantage a natural 1 is rolled again only if it is the die that counts', () => {
    const t = hit(duel([{ e: MAIL, q: 1, qual: ['qual.a.masterwork'] }]).say(ADV).dice([10, 7], [6, 1], [6, 4]));
    expect([lost(t, 'B'), t.left]).toEqual([6, 0]);
    const u = hit(duel([{ e: MAIL, q: 1, qual: ['qual.a.masterwork'] }]).say(ADV).dice([10, 7], [6, 1], [6, 1], [6, 3]));
    expect([lost(u, 'B'), u.left]).toEqual([7, 0]);
  });
  it('sec.greenmark.altar-of-the-antlered-path (11200): the forecast knows it: the better of two d6', () => {
    const at = (r: string[], qual?: string[]): number => { const t = put(['AB'], { A: SLASH, B: hero([{ e: MAIL, q: 1, ...(qual ? { qual } : {}) }], [2, 0, 0, 0], { side: 1, hp: 99, ap: 0, rules: r }) }).start('A'); return soak(t.s, t.u('B'), known(fixed(20, 'slashing')), null, t.id('A')).dist.reduce((n, p, i) => n + p * i, 0); };
    const always = rule('always', { mods: [{ q: 'adAdv' }] });
    expect(at([])).toBeCloseTo(20 - 21 / 6, 9);
    expect(at([always])).toBeCloseTo(20 - 161 / 36, 9);
    // Masterwork: only two 1s leave a 1, which then is 3.5 on average.
    expect(at([always], ['qual.a.masterwork'])).toBeCloseTo(20 - (161 + 2.5) / 36, 9);
  });
  it('the log says which die was ignored', () => {
    const t = hit(duel([MAIL]).say(ADV).dice([10, 7], [6, 2], [6, 5])), e = t.evs('av')[0] as never as { adv: string[]; n: number };
    expect([e.adv, e.n]).toEqual([[expect.stringMatching(/charm/)], 5]);
  });
});

describe('what the end of the adventure decides, NPCs that arrive, and bodies in nobody\'s way (sec-greenmark)', () => {
  const S1 = 'scn.greenmark-1', GUARD = 'sec.greenmark.sleeping-forest-guardian', CHILD = 'sec.greenmark.lost-childs-trail', SPIDER = 'sec.greenmark.spider-nest-infestation';
  let was: SecondaryDef;
  beforeAll(async () => {
    await load('scn-greenmark-1', 'sec-greenmark');
    was = SCN.secondaries.get(GUARD)!;
    SCN.secondaries.set(GUARD, { ...was, late: (j) => !j.s.scen.guardianWoke });
  });
  afterAll(() => { SCN.secondaries.set(GUARD, was); });
  const guard = (t: Scene) => t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === GUARD)!;
  const away = (t: Scene): Scene => t.set((s) => { guard(t).sq = s.map.w * 2 + 2; });
  const win = (t: Scene): Scene => t.fell('boar', 'A1').use('A1', 'pelt').leave('A1');
  const done = (t: Scene): boolean => (t.end_!.detail as never as { secondaries: { done: boolean }[] }).secondaries[0].done;
  // 11242: "If the party whose objective this is completes the Core Scenario's Primary Objective without waking the Guardian, that party gains 4 x (2 + (4 x APL)) Coins."
  it('sec.greenmark.sleeping-forest-guardian (11242): a Reward that only the end decides counts for the grade, and nothing is cut', () => {
    const none = win(scene(S1, { size: 2, sec: [] as never, variants: ['sec:none'] }).clear()), t = win(away(scene(S1, { size: 2, sec: GUARD }).clear()));
    expect([t.end_!.grade, done(t), t.end_!.coins[0]]).toEqual(['major', true, none.end_!.coins[0] + 24]);
  });
  it('sec.greenmark.sleeping-forest-guardian (11242): not once it has been woken, and not in a defeat', () => {
    const t = scene(S1, { size: 2, sec: GUARD }).clear();
    t.hurt(guard(t).id as never, 'A1', 1).fell(guard(t).id as never);
    expect([win(t).end_!.grade, done(t)]).toEqual(['costly', false]);
    const l = scene(S1, { size: 2, sec: GUARD }).clear().fell('A1').fell('A2').judge();
    if (!l.end_) l.until(9);
    expect([l.end_!.grade, done(l)]).toEqual(['catastrophe', false]);
  });
  it('sec.greenmark.lost-childs-trail (11260): `arrive` brings an NPC of the objective, with what it is worth to its escort', () => {
    const t = scene(S1, { size: 2, sec: CHILD }).clear(true), ops: Op[] = [{ op: 'arrive', npc: true, key: 'child', units: [{ m: 'mon.lost-child' }], at: 'self', within: 2, worth: '6 * coin' }];
    C.addProg(`${CHILD}#voc`, CHILD, ops);
    t.run((g) => g.push('prog', { c: ctx({ self: t.id('A1'), tgt: t.id('A1'), by: t.id('A1'), own: t.id('A1'), ent: CHILD }), ps: [{ p: `${CHILD}#voc`, i: 0 }] }));
    const c = t.s.units.find((u) => u.key === 'mon.lost-child')!;
    // APL 1: 6 x (2 + 4) = 36.
    expect([c.kind, c.group, c.x!.worth, c.x!.sec]).toEqual(['npc', 0, 36, CHILD]);
    const bad = (o: One): string => { try { C.addProg(`${ID}npc`, `${ID}npc`, [{ op: 'arrive', at: 'self', ...o }] as never); return ''; } catch (e) { return (e as Error).message; } };
    const units = [{ m: 'mon.lost-child' }];
    expect(bad({ units, npc: 'prey', worth: 3 })).toBe('');
    expect([bad({ units, worth: 3 }), bad({ units, npc: 'friend' }), bad({ units, npc: true, cap: 2 }), bad({ random: true, npc: true })]).toEqual([expect.stringMatching(/worth/), expect.stringMatching(/friend/), expect.stringMatching(/cap/), expect.stringMatching(/units/)]);
  });
  it('sec.greenmark.spider-nest-infestation (11252): an Egg Sac is a marker that may be stood on, and two combatants in one space are still a fault', () => {
    const t = scene(S1, { size: 2, sec: SPIDER }).clear(true), o = t.s.objs.find((x) => x.name === 'Egg Sac')!, body = o.body![0];
    t.set((s) => { s.units[t.id('A1')].sq = o.sq; });
    expect(invariants(t.s)).toEqual([]);
    // A body that nobody may share: the marker does not give way (1321).
    expect(invariants(t.set((s) => { delete s.objs[o.id].x!.pass; }).s).join()).toMatch(/Egg Sac/);
    t.set((s) => { s.objs[o.id].x!.pass = true; s.units[t.id('A2')].sq = o.sq; });
    expect(invariants(t.s)).toHaveLength(1);
    expect([invariants(t.s)[0].includes('Egg Sac'), t.s.units[body].hp]).toEqual([false, 1]);
  });
});

describe('a choice of a rule that nobody holds', () => {
  it('wea.ashlands.sudden-sand-gusts (11958, 3262): "Hero" means no Hireling, no Companion, and no Monster, and "monster" means no Hero', () => {
    const t = table({ rows: ['AHPM'], who: { A: { plain: [0, 0, 0, 0] }, H: { plain: [0, 0, 0, 0] }, P: { plain: [0, 0, 0, 0] }, M: { m: 'mon.dire-wolf' } } });
    t.set((s) => { s.units[t.id('H')].kind = 'hireling'; s.units[t.id('P')].kind = 'companion'; });
    const who = (w: 'hero' | 'monster' | 'any'): number[] => unitChoices(t.s, undefined, { t: 'unit', who: w, range: 'global' } as never, ctx({}) as never);
    expect([who('hero'), who('monster'), who('any').length]).toEqual([[t.id('A')], [t.id('M')], 4]);
  });
});

describe('an object that is a wall and has HP', () => {
  const MAG = 'mon.frost-bailiff-magistrate';
  beforeAll(async () => { await load('scn-pale-city-3', 'monsters-basic', 'monsters-9'); });
  const walled = (): Table => {
    const rows = ['............', '.M........A.', '............', '............', '............', '............', '............'];
    const t = table({ rows, who: { M: { m: MAG }, A: { plain: [0, 0, 0, 0] } } });
    t.set((s) => { s.units[t.id('M')].mon!.spent[`${MAG}.summon-ice-mephit`] = true; });
    return t.start('M').end();
  };
  const inWall = (t: Table): string[] => soundness(t.s).filter((x) => x.includes('inside a wall'));
  // 13781: "It is Blocking Terrain, with HP 15 and AV 2. Attacks and damaging Powers may target it"
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): its body stands in its own Blocking Terrain, and that is no fault', () => {
    const t = walled(), o = t.s.objs.find((x) => x.key === 'icewall')!, g = grid(t.s);
    expect([o.cells!.length, o.body!.every((i) => g.type[t.s.units[i].sq] === 3 && t.s.units[i].hp === 15)]).toEqual([6, true]);
    expect(inWall(t)).toEqual([]);
  });
  it('mon.frost-bailiff-magistrate.wall-of-ice (13781): a combatant in it is a fault still, and so is the body of another object', () => {
    const t = walled(), o = t.s.objs.find((x) => x.key === 'icewall')!, name = t.u('A').name;
    t.set((s) => { s.units[t.id('A')].sq = o.cells![0]; });
    expect(inWall(t)).toEqual([`${name} stands inside a wall`]);
    // The same body, when the wall under it belongs to something else.
    const r = walled(), w = r.s.objs.find((x) => x.key === 'icewall')!;
    r.set((s) => { s.patches = s.patches.map((p) => (p.obj === w.id ? { ...p, obj: undefined } : p)); });
    expect(inWall(r)).toHaveLength(w.body!.length);
  });
});

describe('what the late scenarios asked for (sun-drowned, ashlands, and pale-city)', () => {
  const COL = 'mon.cursed-colossus', GOLEM = 'mon.alchemical-golem', MURAL = 'sec.ashlands.prophetic-mural-fragment', MAZE = 'sec.pale-city.shifting-mirror-maze-illusory-ice-walls';
  beforeAll(async () => { await load('scn-sun-drowned-3', 'scn-pale-city-1', 'arcane-1'); });
  const plain = (x: One = {}): One => ({ plain: [0, 0, 0, 0], luck: 0, ...x });
  const ops = (t: Table, who: string, l: Op[], names: One = {}): Table => {
    const k = `${ID}late${late++}`; C.addProg(`${k}#do`, k, l);
    return t.run((g) => g.push('prog', { c: ctx({ self: t.id(who), tgt: t.id(who), by: t.id(who), own: t.id(who), ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] }));
  };
  const adjacentTo = (t: Table, a: string, b: string): boolean => adj(t.s, t.u(a), t.u(b));
  let late = 0;
  const bad = (o: One): string => { try { C.addProg(`${ID}bad`, `${ID}bad`, [o] as never); return ''; } catch (e) { return (e as Error).message; } };

  // 14126: "attacks and damaging effects may target them"
  it('mon.cursed-colossus.awaken-protocol (14126): an area on the statue damages it once, however many of its squares it covers', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }).clear(), o = t.obj('statue'), hp = t.s.units[o.body![0]].hp;
    const q = t.s.units[o.body![0]].sq, burst = (hits: string): Op[] => [{ op: 'area', at: '$q', shape: { burst: 2 }, hits } as Op, { op: 'damage', to: 'area', roll: '9', type: 'fire' }];
    const under = o.body!.filter((i) => distSq(t.s.map.w, t.s.units[i].sq, q) <= 2).length;
    expect(under).toBeGreaterThan(1);
    ops(t, 'A1', burst('any'), { q: placeAt(q) });
    const l = t.evs('damage').filter((e) => t.s.units[(e as unknown as { u: number }).u].kind !== 'hero');
    expect(l).toHaveLength(1);
    // Over the middle too, where the Colossus itself waits inside: its statue suffers, and it does not suffer a second time.
    const mid = scene('scn.sun-drowned-5', { size: 2 }).clear(), c = mid.u('colossus');
    ops(mid, 'A1', burst('any'), { q: placeAt(c.sq) });
    expect(mid.evs('damage').filter((e) => mid.s.units[(e as unknown as { u: number }).u].kind !== 'hero')).toHaveLength(1);
    expect(t.s.units[o.body![0]].hp).toBeLessThan(hp);
    // An area elsewhere does nothing to it.
    const far = scene('scn.sun-drowned-5', { size: 2 }).clear(), away = far.s.units[far.id('A1')].sq;
    ops(far, 'A1', burst('any'), { q: placeAt(away) });
    expect(far.evs('damage').filter((e) => far.s.units[(e as unknown as { u: number }).u].kind === 'thing')).toHaveLength(0);
  });

  // 14194: "make three ranged fire attacks, Ranged 10", ... Each attack deals 1d6 + 1 fire damage"
  it('mon.bound-cinder-lord.cinder-volley (14194): the attack that an AI Step prints is a natural attack, and no attack for the normal attack step', () => {
    expect(D.nat('mon.bound-cinder-lord.cinder-volley')).toMatchObject({ kind: 'ranged', range: 10, reach: 0, dmg: [{ roll: '1d6 + 1', type: 'fire' }] });
    expect(D.profile('mon.bound-cinder-lord').nat).toEqual(['mon.bound-cinder-lord.scimitar-of-cinders']);
    // 13498 prints damage and no attack; the Gorebeak Bear's step names an attack that it has.
    for (const id of [`${GOLEM}.caustic-spray`, 'mon.gorebeak-bear.charging-gore']) expect(() => D.nat(id)).toThrow();
  });

  // 14126: "a Hero may Climb them, and reach the chest cavity, only while the Colossus is Prone, Immobilized, or Stunned"
  describe('who stands on the body of another', () => {
    const up: Op = { op: 'mount', who: 'self', on: '$col', h: 3 };
    const on = (): Table => { const t = put(['........', '.C...B..', '........', '........', '..A.....', '........'], { C: { m: COL }, A: hero(['wpn.longsword'], [3, 0, 0, 0], { luck: 0 }), B: plain() }); return ops(t, 'A', [up], { col: t.id('C') }); };
    it('mon.cursed-colossus.awaken-protocol (14126): 3" up, adjacent to the Colossus and to nobody on the ground, and higher than both', () => {
      const t = on(), a = t.u('A'), c = t.u('C');
      expect([a.z, cellsOf(t.s.map.w, c.sq, c.sz).includes(a.sq)]).toEqual([3, true]);
      expect([engaged(t.s, a), dist(t.s, a, c)]).toEqual([true, 0]);
      expect(invariants(t.s)).toEqual([]);
      // The Colossus is still in the way, and is met by the ground as before.
      expect(occ(t.s).who[a.sq]).toBe(c.id);
      t.start('A');
      expect(t.no('attack:0', 'C')).toBeNull();
      expect(on().set((s) => { s.units[t.id('B')].side = 1; s.units[t.id('B')].sq = c.sq + 3; }).start('A').no('attack:0', 'B')).toMatch(/reach/i);
      const ground = on().set((s) => { const x = s.units.find((u) => u.name === t.u('B').name)!; x.sq = c.sq + 3; });
      expect(adjacentTo(ground, 'B', 'C')).toBe(true);
      expect(adjacentTo(ground, 'B', 'A')).toBe(false);
    });
    it('mon.cursed-colossus.awaken-protocol (14126): an area on the body reaches the rider too', () => {
      const t = on();
      expect(unitsAt(t.s, [t.u('A').sq])).toEqual([t.id('A'), t.id('C')].sort((x, y) => x - y));
    });
    it('mon.cursed-colossus.awaken-protocol (14132): put down, they land outside its space and fall 3"', () => {
      const t = on(), hp = t.u('A').hp;
      ops(t, 'A', [{ op: 'mount', who: '$a', off: true }], { a: t.id('A') });
      const a = t.u('A'), c = t.u('C');
      expect([a.z, a.x?.on, c.x?.ridden, cellsOf(t.s.map.w, c.sq, c.sz).includes(a.sq)]).toEqual([0, undefined, undefined, false]);
      expect((t.evs('fall')[0] as unknown as { from: number }).from).toBe(3);
      expect(a.hp).toBeLessThan(hp);
    });
    it('mon.cursed-colossus.awaken-protocol (14132): a defeated Colossus drops them, and so does one that is moved', () => {
      const t = on(); ops(t, 'B', [{ op: 'lose', to: '$c', roll: '999', sure: true }], { c: t.id('C') });
      expect([t.u('C').at, t.u('A').z, t.evs('fall').length]).toEqual(['dead', 0, 1]);
      const r = on(); r.run((g) => g.push('place', { u: r.id('C'), sq: r.sq(1, 2), by: -1, k: 'place' }));
      expect([r.u('A').z, r.evs('fall').length, r.u('A').x?.on]).toEqual([0, 1, undefined]);
    });
    it('mon.cursed-colossus.awaken-protocol (14126): whoever walks off it stands on the ground, and the state copies plainly', () => {
      const t = on().start('A'), q = [4, 2] as const;
      expect(legal.moves(t.s, t.id('A'), 'walk').cost.some((c, i) => c > 0 && !cellsOf(t.s.map.w, t.u('C').sq, t.u('C').sz).includes(i))).toBe(true);
      expect(JSON.parse(JSON.stringify(t.u('A').x!.on))).toEqual({ u: t.id('C'), h: 3 });
      t.move(q[0], q[1]);
      expect([t.u('A').sq, t.u('A').z, t.u('A').x?.on]).toEqual([t.sq(4, 2), 0, undefined]);
    });
    it('mon.cursed-colossus.awaken-protocol (14126): `mount` needs a body and a height, or `off`', () => {
      expect([bad({ op: 'mount', who: 'self', on: 'tgt', h: 3 }), bad({ op: 'mount', who: 'self', off: true })]).toEqual(['', '']);
      expect([bad({ op: 'mount', who: 'self' }), bad({ op: 'mount', who: 'self', on: 'tgt' }), bad({ op: 'mount', who: 'self', off: true, h: 3 })]).toEqual([expect.stringMatching(/mount/), expect.stringMatching(/mount/), expect.stringMatching(/mount/)]);
    });
  });

  // 14053: "place a Burrow marker ... attacks and Powers may target the Burrow marker; they affect the Sandwyrm"
  it('mon.great-sandwyrm.burrow-and-emerge (14053): a marker beside a Hero Engages nobody, and can be attacked all the same', () => {
    const marker = rule('burrowed', { mods: [{ q: 'noSpace' }, { q: 'noEngage' }] }), t = put(['.AB.', '....'], { A: hero(['wpn.longsword'], [3, 0, 0, 0]), B: foe({ rules: [marker] }) });
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('B'))]).toEqual([false, false]);
    expect(t.start('A').no('attack:0', 'B')).toBeNull();
    // Another enemy beside the same Hero does Engage them.
    const two = put(['CAB.', '....'], { A: hero(['wpn.longsword'], [3, 0, 0, 0]), B: foe({ rules: [marker] }), C: foe() });
    expect([engaged(two.s, two.u('A')), engaged(two.s, two.u('C')), engaged(two.s, two.u('B'))]).toEqual([true, true, false]);
    // A Monster beside the marker alone is not Engaged with it (7672).
    const m = put(['WB..A', '.....'], { W: { m: 'mon.dire-wolf' }, B: plain({ rules: [marker] }), A: plain() });
    expect(engagedWith(m.s, m.u('W'))).toEqual([]);
    expect(() => rule('burrowed2', { mods: [{ q: 'noEngage', if: 'round == 1' }] })).toThrow(/noEngage/);
  });

  // 11342: "force an enemy targeting them or an ally within 3" to choose a different valid target"
  describe('another target for whatever aims at somebody', () => {
    const turn = (k: string, cond: string): string => rule(`mural-${k}`, { on: [{ at: 'aimed', who: 'allyOrSelf', within: 3, once: 'adventure', if: `enemy(self, by) && (${cond})`, do: [{ op: 'divert', who: 'it' }] }] });
    const caster = (): One => ({ plain: [0, 0, 5, 0], side: 1, nrg: 9, ap: 9, rec: { powers: ['pow.arcane.arcane-salvo'] } });
    it(`${MURAL} (11342): Arcane Salvo turns to another valid target, and damages the one who has the Prophecy no more`, () => {
      const t = put(['X....A.B'], { X: caster(), A: plain({ rules: [turn('power', 'atk.harmful')] }), B: plain({ hp: 40 }) }), hp = t.u('A').hp;
      t.start('X').free().act('power:pow.arcane.arcane-salvo', 'A', 'A', 'A');
      expect(t.evs('note').some((e) => (e as unknown as { k: string; to?: number }).k === 'redirect' && (e as unknown as { to: number }).to === t.id('B'))).toBe(true);
      expect(t.u('A').hp).toBe(hp);
    });
    it(`${MURAL} (11342): without another valid target the Power is lost`, () => {
      const t = put(['XA.....B'], { X: { ...caster(), rec: { powers: ['pow.arcane.false-footing'] } }, A: plain({ rules: [turn('alone', 'atk.harmful')] }), B: plain() });
      t.start('X').free().act('power:pow.arcane.false-footing', 'A');
      expect([t.u('A').cond.length, t.u('B').cond.length, t.evs('note').some((e) => (e as unknown as { k: string }).k === 'rejected')]).toEqual([0, 0, true]);
    });
    const PUSH = "e('kind') == 'push' || e('kind') == 'trip'";
    it(`${MURAL} (11342): a Push asks before its Check, and goes to the other enemy who is adjacent`, () => {
      const t = put(['.AXB.', '.....'], { X: hero([], [0, 0, 0, 0], { side: 1 }), A: plain({ rules: [turn('push', PUSH)] }), B: plain() }), was = t.u('A').sq;
      t.start('X').dice([20, 19], [20, 19]).act('push', 'A');
      expect([t.u('A').sq, t.u('B').sq !== t.sq(3, 0), was]).toEqual([was, true, t.sq(1, 0)]);
      // Once per adventure: the next Push stands.
      t.dice([20, 19], [20, 19]).act('push', 'A');
      expect(t.u('A').sq).not.toBe(was);
    });
    it(`${MURAL} (11342): a Trip with nobody else in reach is lost with its AP, and makes no Check`, () => {
      const t = put(['.AX..', '....B'], { X: hero(['wpn.quarterstaff'], [0, 0, 0, 0], { side: 1 }), A: plain({ rules: [turn('trip', PUSH)] }), B: plain() }), ap = t.u('X').ap;
      t.start('X').dice().act(buttons(t).find((b) => b.startsWith('trip'))!, 'A');
      expect([t.evs('check').length, t.u('A').cond.length, t.u('X').ap]).toEqual([0, 0, ap - 1]);
    });
    it(`${MURAL} (11342): an ally who Pushes the Hero is no enemy, and a rule about attacks alone does not hear a Push`, () => {
      const t = put(['.AXB.', '.....'], { X: hero([], [0, 0, 0, 0]), A: plain({ rules: [turn('ally', PUSH)] }), B: plain() }).start('X').dice([20, 19], [20, 19]).act('push', 'A');
      expect(t.u('A').sq).not.toBe(t.sq(1, 0));
      const r = put(['.AXB.', '.....'], { X: hero([], [0, 0, 0, 0], { side: 1 }), A: plain({ rules: [turn('blows', 'atk.attack')] }), B: plain() }).start('X').dice([20, 19], [20, 19]).act('push', 'A');
      expect(r.u('A').sq).not.toBe(r.sq(1, 0));
    });
  });

  // 11613: "make an INT Check to reveal whether that wall is solid or Illusory"
  describe('terrain that a party does not know of', () => {
    const wall: Op = { op: 'terrain', at: '$q', type: 3, name: 'Ice Wall', hidden: true };
    const walls = (): Table => { const t = put(['.....', 'A...B', '.....'], { A: plain(), B: plain({ side: 1 }) }); for (let y = 0; y < 3; y++) ops(t, 'A', [wall], { q: placeAt(t.sq(2, y)) }); return t; };
    it(`${MAZE} (11613): neither the view, nor the events, nor the legal moves give the solid wall away`, () => {
      const t = walls();
      for (const side of [0, 1] as const) { const v = viewFor(t.s, side); expect([v.patches.length, grid(v).type[t.sq(2, 1)]]).toEqual([0, 0]); }
      expect(grid(t.s).type[t.sq(2, 1)]).toBe(3);
      expect(t.evs('terrain')).toHaveLength(0);
      t.start('A');
      expect(legal.moves(t.s, t.id('A'), 'walk').cost[t.sq(3, 1)]).toBe(legal.moves(viewFor(t.s, 0), t.id('A'), 'walk').cost[t.sq(3, 1)]);
      expect(legal.moves(t.s, t.id('A'), 'walk').cost[t.sq(3, 1)]).toBeGreaterThan(0);
    });
    it(`${MAZE} (11613): whoever walks into it stops before it, and both parties know it then`, () => {
      const t = walls().start('A').move(3, 1);
      expect(t.u('A').sq).toBe(t.sq(1, 1));
      expect(grid(viewFor(t.s, 0)).type[t.sq(2, 1)]).toBe(3);
      expect(grid(viewFor(t.s, 1)).type[t.sq(2, 1)]).toBe(3);
      // The other two pieces are as unknown as before.
      expect(grid(viewFor(t.s, 0)).type[t.sq(2, 0)]).toBe(0);
    });
    it(`${MAZE} (11613): the Check tells the party of the Hero, and not the other one`, () => {
      const t = walls();
      ops(t, 'A', [{ op: 'unveil', at: 'map', to: 'party' }, { op: 'thp', to: 'self', n: "n('found')" }]);
      expect([grid(viewFor(t.s, 0)).type[t.sq(2, 1)], grid(viewFor(t.s, 1)).type[t.sq(2, 1)], t.u('A').thp]).toEqual([3, 0, 3]);
      expect(t.evs('terrain').every((e) => e.only === 0)).toBe(true);
      expect(t.start('A').s.patches.every((p) => p.hid === 2)).toBe(true);
      expect(legal.moves(t.s, t.id('A'), 'walk').cost[t.sq(3, 1)]).toBeLessThan(0);
      // Where nothing is hidden, nothing is found: that wall is Illusory.
      const no = walls(); ops(no, 'A', [{ op: 'unveil', at: '$q', to: 'party' }, { op: 'thp', to: 'self', n: "1 + n('found')" }], { q: placeAt(no.sq(4, 0)) });
      expect([no.u('A').thp, grid(viewFor(no.s, 0)).type[no.sq(2, 1)]]).toEqual([1, 0]);
    });
    it(`${MAZE} (11613): a misspelled \`unveil\`, or hidden terrain that ends, is refused`, () => {
      expect([bad({ op: 'unveil', at: 'map' }), bad({ op: 'unveil', at: 'map', to: 'rival' }), bad({ ...wall, at: 'map', until: 'roundEnd' })]).toEqual([expect.stringMatching(/unveil/), expect.stringMatching(/rival/), expect.stringMatching(/hidden/)]);
    });
  });

  // 13448: "Parties alternate placing the Groups", and R-263: the winner places the first.
  it('scn.pale-city-1 (13448): `first` says which party places the first of the random Groups', () => {
    const asked = (first?: 'winner' | 'loser'): number[] => {
      const M = 'scn.pale-city-1', was = SCN.scenarios.get(M)!, place = { min: [['zone', 4]] as [string, number][] };
      SCN.scenarios.set(M, { ...was, finalGroups: 2, random: [1, 2].map((i) => ({ at: `g${i}`, place, ...(first ? { first } : {}) })) });
      try {
        const ids = ['hero.basic.ironscar', 'hero.basic.graveglass'], by: number[] = [];
        let r = E.newGame({ seed: 5, mode: 'pvpve', profile: 'core', scenario: M, size: 1, weather: 'none', variants: ['sec:none'] } as never, { parties: ids.map((h, side) => ({ side, name: `P${side}`, leader: 0, heroes: [printed(DB, h)], hirelings: [] })) } as never);
        for (let i = 0; i < 60 && r.state.ask && r.state.ask.point === 'setup' && by.length < 2; i++) {
          const q = r.state.ask;
          if (q.title.startsWith('Place Monster Group')) by.push(q.side as number);
          r = step(r.state, { n: q.n, pick: [String(q.ctx.suggest ?? q.options.find((o) => !o.no)!.id)] });
        }
        return by;
      } finally { SCN.scenarios.set(M, was); }
    };
    const w = asked('winner'), l = asked('loser');
    expect([w.length, l.length]).toEqual([2, 2]);
    expect(w[0]).not.toBe(w[1]);
    expect(l).toEqual([w[1], w[0]]);
    // As it was for whoever says nothing: the loser first.
    expect(asked()).toEqual(l);
  });

  // 13501: "1d8 + APL/2 damage. When declaring this attack, roll 1d4 to determine its damage type: 1 acid, 2 ice, 3 fire, 4 poison."
  describe('an attack whose type is rolled', () => {
    const duel = (x: One = {}): Table => put(['GA...', '.....'], { G: { m: GOLEM }, A: plain({ hp: 60, ...x }) }).set((s) => { s.units[0].mon!.spent[`${GOLEM}.caustic-spray`] = true; });
    it('mon.alchemical-golem.swirling-vials (13501): the 1d4 falls at the declaration, and the damage is that of the attack', () => {
      for (const [r, type] of [[1, 'acid'], [2, 'ice'], [3, 'fire'], [4, 'poison']] as const) {
        const t = duel().dice([6, 1, 'Recharge'], [4, r, 'damage type'], [8, 5]).start('G');
        expect(t.left).toBe(0);
        const at = t.evs('attack')[0] as unknown as { types: string[]; src: number }, d = t.evs('damage')[0] as unknown as { type: string; src: number };
        expect([at.types, d.type, d.src === at.src, t.u('A').hp]).toEqual([[type], type, true, 60 - 5 - Math.floor(t.s.apl / 2)]);
      }
    });
    it('mon.alchemical-golem.swirling-vials (13501): somebody immune to that type suffers nothing, and other attacks roll no 1d4', () => {
      const cold = rule('no-ice', { mods: [{ q: 'immune', v: 'ice' }] });
      expect(duel({ rules: [cold] }).dice([6, 1, 'Recharge'], [4, 2], [8, 5]).start('G').u('A').hp).toBe(60);
      expect(D.nat('mon.dire-wolf.bite').rolled).toBeUndefined();
    });
  });
});

// 11455: "Place 1d2 Egg Sacs, each with HP 1 and AV 0; they may be targeted by attacks." 11037: a marker or objective that "would be placed in an illegal space" goes to "the nearest legal space instead".
describe('what lies where a wall comes', () => {
  const EGG = 'sec.undermarches.spider-ambush-ledge-and-eggs', QUAKE = 'scn.undermarches-3', TEXT = `${EGG} (11455, 11037)`;
  beforeAll(async () => { await load('sec-undermarches', 'scn-undermarches-2'); });
  let nth = 0;
  // The sac lies at 3,1. A stands beside it.
  const field = (x: One = {}): Table => {
    const t = put(['........', '........', '..A.....', '........', '......B.'], { A: hero(['wpn.longsword'], [3, 0, 0, 0], { luck: 0 }), B: foe() });
    return t.run((g) => { addObj(g, { kind: 'egg', key: 'sac1', name: 'Egg Sac', at: t.sq(3, 1), hp: 1, av: 0, cv: 12, x: { pass: true }, ...x } as never); });
  };
  const sac = (t: Table) => t.s.objs.find((o) => o.key === 'sac1')!;
  const body = (t: Table) => sac(t).body!.map((i) => t.s.units[i].sq);
  const lay = (t: Table, l: Op[]): Table => {
    const k = `${ID}wall${nth++}`, a = t.id('A'); C.addProg(`${k}#do`, k, l);
    return t.run((g) => g.push('prog', { c: ctx({ self: a, tgt: a, by: a, own: a, ent: k, names: { q: placeAt(t.sq(3, 1)), w: placeAt(t.sq(3, 1)), wCells: [t.sq(3, 1), t.sq(4, 1)] } as never }), ps: [{ p: `${k}#do`, i: 0 }] }));
  };
  const rock = (x: One = {}): Op => ({ op: 'terrain', at: '$q', type: 3, name: 'Fallen rock', ...x }) as never;
  const buried = (t: Table): string[] => soundness(t.s).filter((x) => /wall|share/.test(x));

  it(`${TEXT}: the sac goes to the nearest square with its HP, and can be attacked there`, () => {
    const t = lay(field(), [rock()]), o = sac(t);
    expect(grid(t.s).type[t.sq(3, 1)]).toBe(3);
    expect(distSq(t.s.map.w, o.sq, t.sq(3, 1))).toBe(2); // 1 inch, in halves
    expect([body(t), t.s.units[o.body![0]].hp, buried(t)]).toEqual([[o.sq], 1, []]);
    t.set((s) => { s.units[t.id('A')].sq = o.sq - 1; }).start('A');
    expect(t.no('attack:0', o.body![0] as never)).toBeNull();
  });
  it(`${TEXT}: a zone and an object that are Blocking Terrain move it just as well`, () => {
    for (const op of [{ op: 'zone', at: '$q', terrain: { type: 3 }, until: 'roundEnd', name: 'Ice' }, { op: 'object', how: 'place', at: '$w', kind: 'wall', key: 'ice', name: 'Ice', hp: 15, av: 2, terrain: { type: 3, h: 3 } }]) {
      const t = lay(field(), [op as never]);
      expect([distSq(t.s.map.w, sac(t).sq, t.sq(3, 1)), buried(t)], op.op).toEqual([2, []]);
      expect(body(t)).toEqual([sac(t).sq]);
    }
  });
  it(`${TEXT}: it stays where the terrain is not Blocking, where the wall is beside it, and in a Hero's hands`, () => {
    for (const x of [{ type: 1 }, { type: 0, add: ['difficult'] }, { type: 2 }]) expect(sac(lay(field(), [rock(x)])).sq, JSON.stringify(x)).toBe(field().sq(3, 1));
    const by = field(), q = by.sq(3, 1);
    lay(by, [{ ...rock(), at: 'self' } as never]);
    expect([sac(by).sq, body(by)]).toEqual([q, [q]]);
    const held = field(); held.set((s) => { const o = s.objs.find((x) => x.key === 'sac1')!; for (const i of o.body!) s.units[i].at = 'gone'; delete o.body; o.held = held.id('A'); o.sq = -1; s.units[held.id('A')].carry = [o.id]; });
    lay(held, [rock()]);
    expect([sac(held).held, sac(held).sq]).toEqual([held.id('A'), -1]);
  });
  it(`${TEXT}: what is terrain itself stays (882), and so does what was set into a wall of the map`, () => {
    const t = lay(field({ terrain: { type: 3 } }), [rock()]);
    expect([sac(t).sq, body(t), buried(t)]).toEqual([t.sq(3, 1), [t.sq(3, 1)], []]);
    const w = put(['...#....', 'A......B'], { A: hero([], [0, 0, 0, 0]), B: foe() });
    w.run((g) => { addObj(g, { kind: 'geode', key: 'sac1', name: 'Geode', at: w.sq(3, 0), x: { pass: true } } as never); });
    expect(grid(w.s).type[w.sq(3, 0)]).toBe(3);
    w.run((g) => g.push('ground', { cells: [w.sq(3, 0)] }));
    expect(sac(w).sq).toBe(w.sq(3, 0));
  });
  it(`${TEXT}: one of several squares moves as a whole, and one that nobody may stand on comes to rest on nobody and on no other object`, () => {
    const t = field({ x: {} });
    t.run((g) => { addObj(g, { kind: 'cart', key: 'cart', name: 'Cart', at: t.sq(3, 0) } as never); });
    t.set((s) => { const o = s.objs.find((x) => x.key === 'sac1')!; o.cells = [t.sq(3, 1), t.sq(4, 1)]; for (const i of o.body!) s.units[i].at = 'gone'; delete o.body; }).run((g) => embody(g, g.s.objs.find((x) => x.key === 'sac1')!, 1));
    lay(t, [rock()]);
    const o = sac(t), [a, b] = o.cells!;
    expect([b - a, o.sq, body(t)]).toEqual([1, a, [a, b]]);
    expect(o.cells!.some((q) => [t.sq(3, 1), t.sq(3, 0), t.u('A').sq, t.u('B').sq].includes(q))).toBe(false);
    expect([buried(t), invariants(t.s)]).toEqual([[], []]);
    // 3,1 is a wall now: 4,1 and 5,1 are the nearest pair.
    expect(o.cells).toEqual([t.sq(4, 1), t.sq(5, 1)]);
  });
  it(`${QUAKE}.blocked-exit (13117) and ${TEXT}: the Main Exit falls in on an Egg Sac, and with two Beams it does not`, () => {
    for (const beams of [1, 2]) {
      const t = scene(QUAKE, { size: 3, mode: 'pvpve', sec: EGG }).clear(true), mx = t.s.map.zones.mx, mid = mx[mx.length >> 1];
      const ids = t.s.map.features.filter((f) => f.sem?.includes('beam')).map((f) => f.id);
      t.set((s) => { s.round = 5; s.scen.fallen = ids.slice(beams) as never; const o = s.objs.find((x) => x.key === 'sac1')!; o.sq = mid; if (o.cells) o.cells = [mid]; s.units[o.body![0]].sq = mid; });
      t.fire('roundEnd');
      const o = sac(t);
      expect([!!t.s.scen.mainShut, mx.includes(o.sq), body(t), t.s.units[o.body![0]].hp]).toEqual([beams < 2, beams === 2, [o.sq], 1]);
      expect(buried(t)).toEqual([]);
    }
  });
});
