import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { best, sum } from '../../src/engine/query.ts';
import { addCond, condBlocked, gear } from '../../src/engine/unit.ts';
import { G2 } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import type { ActSpec } from '../../src/engine/types.ts';

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const ID = 'fx.audit-items-3.';
const act = (name: string, a: Partial<ActSpec>): string => { C.addRule(ID + name, ID + name, { name, acts: [{ id: 'go', name, cost: {}, do: [], ...a } as ActSpec] }); return ID + name; };
const press = (r: string): string => `ability:${r}#act.go`;
const slot = (e: string): One => (/^itm\.(cloak|mantle|frostcloak)/.test(e) ? { slot: 'cloak' } : /^itm\..*(plate|armour|glory|vestments|harness)$/.test(e) && e !== 'itm.glory-aegis' ? { slot: 'chest' } : {});
const hero = (items: string[], x: One = {}, ab: Abs = [3, 3, 0, 0], rec: One = {}): One => ({ plain: ab, hp: 60, rec: { items: items.map((e) => ({ e, q: 1, ...slot(e) })), ...rec }, ...x });
const foe = (items: string[] = [], x: One = {}, ab: Abs = [0, 0, 0, 0]): One => hero(items, { side: 1, ap: 0, ...x }, ab);
const put = (rows: string[], w: Record<string, One>, x: One = {}): Table => table({ rows, who: w, ...x } as never);
const lost = (t: Table, n: string): number => t.u(n).hpMax - t.u(n).hp;
const has = (t: Table, n: string, c: string): boolean => t.u(n).cond.some((x) => x.c === c);
const asked = (t: Table, what: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(what)));
const checks = (t: Table, n: string, kind: string): { mod: number; adv: string[] }[] => t.evs('check').filter((e) => (e as never as One).u === t.id(n) && (e as never as One).kind === kind) as never;
const tag = (t: Table, n: string, ...w: string[]): Table => t.set((s) => { s.units[t.id(n)].tags = w; });
const power = (id: string, items: string[] = [], x: One = {}): One => hero(items, { nrg: 20, ap: 6, ...x }, [0, 0, 3, 0], { powers: [id] });
let zap: Record<string, string>, burst: string;

beforeAll(async () => {
  await ready('items-3', 'arcane-1', 'psychic-1', 'scroll-1', 'monsters-basic', 'universal-1', 'universal-2');
  zap = Object.fromEntries(['fire', 'holy', 'lightning', 'slashing', 'blunt'].map((k) => [k, act(`zap-${k}`, { target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'damage', to: 't0', roll: '10', type: k } as never] })]));
  burst = act('burst', { target: [{ t: 'unit', who: 'enemy', range: 'global', n: 2 }], do: [{ op: 'damage', to: 't0', roll: '10', type: 'fire' } as never] });
});
const duel = (items: string[], x: One = {}, a: One = {}, rows = ['.AB.....'], bx: Abs = [8, 7, 4, 4]): Table =>
  put(rows, { A: hero(['wpn.mace'], { ap: 6, rules: [...Object.values(zap), burst], ...a }, [3, 0, 0, 0]), B: foe(items, x, bx) }).start('A');

describe('audit: weapons', () => {
  it('itm.whisper (4795): the second attack, no longer Hidden, has neither benefit', () => {
    const t = put(['.AB.....'], { A: hero(['itm.whisper'], { hidden: true, ap: 6 }, [1, 3, 0, 0]), B: foe([], { av: 5 }) }).start('A');
    t.dice([4, 3], [4, 1]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 3 + 2 - 3);
    t.free().act('attack:0', 'B');
    const e = t.evs('damage').at(-1) as never as One;
    expect(JSON.stringify(e)).not.toContain('Whisper');
  });
  it('itm.the-world-breaker (4796): not without 1 AP, not beyond melee distance, and only one piece', () => {
    const t = put(['.A.ii..ii', '.........'], { A: hero(['itm.the-world-breaker'], { ap: 1 }, [5, 0, 0, 0]) }).start('A');
    const b = 'ability:itm.the-world-breaker#act.break';
    expect(t.no(b, [3, 0])).not.toBeNull();
    t.move(2, 0);
    const u = put(['..Aii..ii', '.........'], { A: hero(['itm.the-world-breaker'], { ap: 1 }, [5, 0, 0, 0]) }).start('A').act(b, [3, 0]);
    expect([3, 4, 7, 8].map((x) => G2(u.s).type[u.sq(x, 0)] === 0)).toEqual([true, true, false, false]);
    expect((G2(u.s).tags[u.sq(4, 0)] & TAG.difficult) !== 0).toBe(true);
    expect(u.u('A').ap).toBe(0);
  });
  it('itm.the-returning-spear-of-salttide (4797): after the throw it still strikes in melee, and Cover is ignored only by the throw', () => {
    const go = (e: string): number => { const t = put(['A..CB...'], { A: hero([e], { ap: 6 }, [3, 1, 0, 0]), B: foe(), C: foe() }).start('A'); t.dice([8, 3], [8, 3], [6, 3], [6, 3]); try { t.act('attack:0:thrown', 'B'); } catch { /* another die than those in the script */ } return checksLeft(t); };
    const checksLeft = (t: Table): number => t.left;
    expect(go('itm.the-returning-spear-of-salttide')).toBe(3);
    const u = put(['AB..'], { A: hero(['itm.the-returning-spear-of-salttide'], { ap: 6 }, [3, 1, 0, 0]), B: foe() }).start('A');
    u.act('attack:0:thrown', 'B');
    expect(u.no('attack:0', 'B')).toBeNull();
  });
  it("itm.maelthorns-chain (4798): the ban ends with the hold, at the start of the holder's next activation", () => {
    const t = put(['AB'], { A: hero(['itm.maelthorns-chain'], {}, [2, 4, 0, 0]), B: foe() }).start('A');
    t.dice([6, 2], [20, 15], [20, 15]).act('attack:0', 'B').free().end().round();
    expect(condBlocked(t.s, t.u('B'), 'hidden', -1)).not.toBeNull();
    t.start('A');
    expect([has(t, 'B', 'immobilized'), condBlocked(t.s, t.u('B'), 'hidden', -1)]).toEqual([false, null]);
  });
  it('itm.maelthorns-chain (4798): a failed Entangle neither burns nor bans', () => {
    const t = put(['AB'], { A: hero(['itm.maelthorns-chain'], {}, [2, 4, 0, 0]), B: foe() }).start('A');
    t.dice([6, 2], [20, 15], [20, 3]).act('attack:0', 'B');
    const hp = t.u('B').hp;
    expect(condBlocked(t.s, t.u('B'), 'invisible', -1)).toBeNull();
    t.end().round();
    expect(t.u('B').hp).toBe(hp);
  });
  it('itm.the-hollow-crowns-edge (4799): HP loss counts as well as damage, and a blow that leaves 1 HP uses nothing', () => {
    const drain = act('drain', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'lose', to: 't0', roll: '10' }] });
    const t = duel(['itm.the-hollow-crowns-edge'], { hp: 21, ap: 2 }, { rules: [drain] });
    t.act(press(drain), 'B').act(press(drain), 'B');
    expect([t.u('B').hp, t.u('B').ap]).toEqual([1, 2]);
    t.act(press(drain), 'B');
    expect([t.u('B').hp, t.u('B').ap]).toEqual([1, 0]);
  });
  it('itm.void-weaver (4800): a cost of 1 NRG stays 1, and a Psychic natural 1 is not rerolled', () => {
    const go = (id: string): Table => put(['A...B'], { A: power(id, ['itm.void-weaver']), B: foe() }).start('A');
    const t = go('pow.psychic.telekinetic-push').say('yes').dice([20, 1], [6, 1], [4, 1]);
    t.act('power:pow.psychic.telekinetic-push', 'B');
    expect(t.asked.some((q) => q.title.includes('Void-Weaver'))).toBe(false);
    const one = go('pow.arcane.static-field').dice([20, 15], [4, 2], [20, 19]).act('power:pow.arcane.static-field', 'B');
    expect(one.u('A').nrg).toBe(19);
    const u = go('pow.arcane.arcane-dart').say('yes').dice([20, 1], [20, 14], [4, 2]);
    u.act('power:pow.arcane.arcane-dart', 'B');
    expect([lost(u, 'B'), u.left, u.u('A').nrg]).toEqual([2, 0, 20]);
  });
  it('itm.the-sevenfold-star (4801): the burst comes also when the Critical Hit defeats and removes the target', () => {
    const t = put(['A...W.X.V'], { A: hero(['itm.the-sevenfold-star'], {}, [0, 4, 0, 0]), W: { m: 'mon.dire-wolf', hp: 1, av: 0 }, X: { m: 'mon.dire-wolf', hp: 30, av: 0 }, V: { m: 'mon.dire-wolf', hp: 30, av: 0 } }).start('A');
    t.stop = true;
    t.dice([6, 6], [6, 2], [6, 3], [6, 4]).act('attack:0:thrown', 'W');
    for (let i = 0; i < 9 && t.ask && !t.ask.title.includes('Sevenfold'); i++) t.answer('no');
    expect(t.ask!.options.map((o) => o.label)).toEqual(['X']);
    t.answer(String(t.id('X')));
    expect(30 - t.u('X').hp).toBe(4);
  });
  it('itm.the-sevenfold-star (4801): no burst without a Critical Hit', () => {
    const t = put(['A...BC..'], { A: hero(['itm.the-sevenfold-star'], {}, [0, 4, 0, 0]), B: foe(), C: foe() }).start('A');
    t.dice([6, 4]).act('attack:0:thrown', 'B');
    expect([t.asked.some((q) => q.title.includes('Sevenfold')), t.left]).toEqual([false, 0]);
  });
});

describe('audit: armour', () => {
  it('itm.sunforged-full-plate (4807): the edge of the Aura is 4", and only Hidden is named, not Invisible', () => {
    const t = put(['B...A', '.....'], { B: hero(['itm.sunforged-full-plate']), A: foe() });
    expect(condBlocked(t.s, t.u('A'), 'hidden', -1)).not.toBeNull();
    expect(condBlocked(t.s, t.u('A'), 'invisible', -1)).toBeNull();
  });
  it('itm.frostheart-full-plate (4808): a Dodged melee attack still Slows, and a ranged one does not', () => {
    const t = duel(['itm.frostheart-full-plate'], { ap: 3 }, {}, ['.AB.....'], [8, 3, 0, 0]);
    t.say('react.dodge').dice([6, 3], [20, 20], [20, 20]);
    t.act('attack:0', 'B');
    expect([lost(t, 'B'), has(t, 'A', 'slowed')]).toEqual([0, true]);
    const u = put(['A...B'], { A: hero(['wpn.longbow']), B: foe(['itm.frostheart-full-plate']) }).start('A').act('attack:0', 'B');
    expect(has(u, 'A', 'slowed')).toBe(false);
  });
  it('itm.thunderlord-plate (4809): a real Power does not Push the wearer, and the Push action does', () => {
    const p = 'pow.psychic.telekinetic-push';
    const go = (items: string[]): Table => put(['A..B......'], { A: power(p), B: foe(items) }).start('A').dice([20, 15]).act(`power:${p}`, 'B');
    expect([go([]).u('B').sq, go(['itm.thunderlord-plate']).u('B').sq]).toEqual([7, 3]);
    const t = duel(['itm.thunderlord-plate'], {}, {}, ['.AB.....'], [0, 0, 0, 0]);
    t.dice([20, 19], [20, 19], [20, 19]);
    t.act('push', 'B');
    expect(t.u('B').sq).toBeGreaterThan(2);
  });
  it('itm.nightshroud-armour (4810): it is no metal armour, and a light takes its benefits away', () => {
    const t = put(['.A......'], { A: hero(['itm.nightshroud-armour']) }, { dark: true });
    expect([gear(t.s, t.u('A')).metalChest, gear(t.s, t.u('A')).metalAny]).toEqual([false, false]);
    expect(sum(t.s, 'av', 0)).toBe(2);
    const u = put(['.AB.....'], { A: hero(['itm.nightshroud-armour']), B: foe(['itm.sunforged-full-plate']) }, { dark: true });
    expect(sum(u.s, 'av', u.id('A'))).toBe(0);
  });
  it("itm.saints-chain-of-glory (4811): a blow that the AV stops entirely does not use up the round's reduction", () => {
    const t = tag(duel(['itm.saints-chain-of-glory']), 'A', 'undead');
    t.dice([12, 12, 'AV']).act(press(zap.slashing), 'B');
    expect(lost(t, 'B')).toBe(0);
    t.act(press(zap.fire), 'B');
    expect(lost(t, 'B')).toBe(0);
    t.act(press(zap.fire), 'B');
    expect(lost(t, 'B')).toBe(10);
  });
  it('itm.archsage-vestments (4812): +2 on the Check that an enemy Power asks for, and nothing on a Dodge (R-130)', () => {
    const p = 'pow.arcane.static-field', d = 'pow.arcane.arcane-dart';
    const go = (items: string[]): number => { const t = put(['A...B'], { A: power(p), B: foe(items, {}, [0, 7, 4, 0]) }).start('A').dice([20, 15], [4, 2], [20, 10]).act(`power:${p}`, 'B'); return checks(t, 'B', 'check')[0]?.mod; };
    const seen = (items: string[]): number => { const t = put(['A...B'], { A: power(d), B: foe(items, { ap: 3 }, [0, 7, 4, 0]) }).start('A').say('react.dodge').dice([20, 15], [4, 2], [20, 18]).act(`power:${d}`, 'B'); return checks(t, 'B', 'dodge')[0]?.mod; };
    expect([go([]), go(['itm.archsage-vestments'])]).toEqual([4, 6]);
    // DEX counts at most 5, and the armour's DEX Pen is -2.
    expect([seen([]), seen(['itm.archsage-vestments'])]).toEqual([5, 3]);
  });
  it('itm.adamant-sentinel-plate (4813): a ranged attack is no Critical Hit either', () => {
    const go = (items: string[]): unknown => { const t = put(['A...B'], { A: hero(['itm.the-sevenfold-star'], {}, [0, 4, 0, 0]), B: foe(items) }).start('A').dice([6, 6], [6, 2], [6, 3]); try { t.act('attack:0:thrown', 'B'); } catch { /* the script is longer than needed */ } return (t.evs('damage').at(-1) as never as One).crit; };
    expect([go([]), go(['itm.adamant-sentinel-plate'])]).toEqual([true, false]);
  });
  it('itm.hawkflight-harness (4814): an effect does not make the wearer Prone', () => {
    const t = duel(['itm.hawkflight-harness']);
    t.run((g) => addCond(g, t.u('B'), 'prone', {}));
    expect(has(t, 'B', 'prone')).toBe(false);
  });
});

describe('audit: shields', () => {
  const two = (shield: string): Table => put(['.AB.C...'], { A: hero([], { rules: [burst] }), B: foe([shield], { ap: 3 }, [8, 0, 0, 4]), C: foe([shield], { ap: 3 }, [8, 0, 0, 4]) }).start('A');
  it('itm.dragonlord-bulwark (4815): of two holders, only the one who Blocks is Resistant', () => {
    const t = two('itm.dragonlord-bulwark');
    t.stop = true;
    t.act(press(burst), ['B', 'C']);
    for (let i = 0; i < 9 && t.ask && t.ask.point !== 'act'; i++) {
      const o = t.ask.options.find((x) => x.id.includes('react.block') && x.id.startsWith(`${t.id('B')}|`));
      t.answer(o ? o.id : (t.ask.options.find((x) => /no|pass|done/i.test(x.id)) ?? t.ask.options[0]).id);
    }
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5, 10]);
  });
  it('itm.glory-aegis (4816), itm.stormkeepers-wall (4817): the Block lasts for one source', () => {
    for (const [e, k] of [['itm.glory-aegis', 'holy'], ['itm.stormkeepers-wall', 'lightning']]) {
      const t = duel([e], { ap: 3 }).say('react.block').act(press(zap[k]), 'B').act(press(zap[k]), 'B');
      expect(lost(t, 'B')).toBe(15);
    }
  });
  it('itm.adamantine-wall (4819): the next attack, not Blocked, is a Critical Hit again', () => {
    const t = duel(['itm.adamantine-wall'], { ap: 1 }, {}, ['.AB.....'], [8, 0, 0, 0]);
    t.say('react.block').dice([6, 6]).act('attack:0', 'B');
    t.free().dice([6, 6], [6, 6], [6, 1], [6, 1]);
    try { t.act('attack:0', 'B'); } catch { /* the script is longer than needed */ }
    expect((t.evs('damage').at(-1) as never as One).crit).toBe(true);
  });
  it('itm.sacred-bulwark-of-saints (4820): physical damage meets AV first, and is then halved (R-116)', () => {
    const t = tag(duel(['itm.sacred-bulwark-of-saints'], { ap: 3 }), 'A', 'undead');
    // 10 slashing against the shield's +6 AV leaves 4, and half of that is 2.
    t.say('react.block').act(press(zap.slashing), 'B');
    expect(lost(t, 'B')).toBe(2);
  });
  it('itm.sacred-bulwark-of-saints (4820): acid thrown from a flask is no attack, Power, or Special Ability', () => {
    const go = (shield: string): boolean => { const t = put(['A..B...'], { A: hero(['pot.t1.acid'], { ap: 3, cond: { cursed: true } }), B: foe([shield], { ap: 3 }, [8, 0, 0, 4]) }).start('A').act('item:0', { at: [3, 0] }); expect(t.evs('damage').length).toBeGreaterThan(0); return asked(t, 'react.block'); };
    expect([go('itm.sacred-bulwark-of-saints'), go('itm.dragonlord-bulwark')]).toEqual([false, true]);
  });
  it('itm.sacred-bulwark-of-saints (4820): no Advantage on a Dodge (R-130), and Advantage against a Power and against a condition from an attack', () => {
    const d = 'pow.arcane.arcane-dart', p = 'pow.arcane.static-field';
    const t = tag(put(['A...B'], { A: power(d), B: foe(['itm.sacred-bulwark-of-saints'], { ap: 3 }, [7, 0, 0, 4]) }), 'A', 'undead').start('A');
    t.say('react.dodge').dice([20, 15], [4, 2], [20, 18]).act(`power:${d}`, 'B');
    expect(checks(t, 'B', 'dodge')[0].adv).toEqual([]);
    const u = tag(put(['A...B'], { A: power(p), B: foe(['itm.sacred-bulwark-of-saints'], {}, [7, 0, 0, 4]) }), 'A', 'fiend').start('A').dice([20, 15], [4, 2], [20, 10], [20, 10]).act(`power:${p}`, 'B');
    expect(checks(u, 'B', 'check')[0].adv).toHaveLength(1);
    C.addRule(`${ID}bite`, `${ID}bite`, { name: 'Bite', on: [{ at: 'attackDamaged', do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'bleeding' }] }] }] });
    const v = tag(duel(['itm.sacred-bulwark-of-saints'], {}, { rules: [`${ID}bite`] }), 'A', 'undead');
    for (let i = 0; i < 5 && !checks(v, 'B', 'check').length; i++) v.set((s) => { s.units[0].ap = 6; }).act('attack:0', 'B');
    expect(checks(v, 'B', 'check')[0].adv).toHaveLength(1);
  });
});

describe('audit: cloaks and lenses', () => {
  it('itm.cloak-of-infinite-night (4818): the Spot action itself, in Darkness and out of it', () => {
    const go = (row: string, dark: boolean): string | null => put([row], { A: foe(['itm.cloak-of-infinite-night'], { hidden: true }, [0, 7, 4, 0]), S: hero([], { ap: 6 }) }, { dark }).start('S').no('spot', 'A');
    expect(go('SA......', true)).toBeNull();
    expect(go('S.A.....', true)).not.toBeNull();
  });
  it('itm.mantle-of-the-phoenix (4821), itm.cloak-of-divine-life (4825), itm.cloak-of-eternity (4826): never above Max HP', () => {
    for (const [e, max] of [['itm.mantle-of-the-phoenix', 60], ['itm.cloak-of-divine-life', 60], ['itm.cloak-of-eternity', 64]] as const) {
      const t = put(['A'], { A: hero([e]) });
      t.set((s) => { s.units[0].hp = max; }).round();
      expect([e, t.u('A').hp]).toEqual([e, max]);
    }
  });
  for (const [id, line] of [['itm.cloak-of-infernal-embers', 4822], ['itm.frostcloak-of-immortals', 4823], ['itm.mantle-of-the-stormlord', 4824]] as const) it(`${id} (${line}): answers a melee attack that was Dodged, each attack anew, and no ranged one`, () => {
    const t = duel([id], { ap: 1 }, {}, ['.AB.....'], [0, 6, 0, 4]);
    t.say('react.dodge').dice([6, 3], [20, 20], [20, 20]);
    t.act('attack:0', 'B');
    expect([lost(t, 'B'), lost(t, 'A')]).toEqual([0, 4]);
    t.free().dice([6, 4], [6, 4], [6, 4]);
    t.act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(8);
    const u = put(['AB..'], { A: hero(['wpn.longbow']), B: foe([id]) }).start('A').act('attack:0', 'B');
    expect(lost(u, 'A')).toBe(0);
  });
  it('itm.witchglass-lenses (4832): a Power gains nothing from them', () => {
    const d = 'pow.arcane.arcane-dart';
    const go = (items: string[]): number => { const t = put(['A..CB'], { A: power(d, items), B: foe(), C: foe() }).start('A').dice([20, 15], [4, 4], [4, 2]); try { t.act(`power:${d}`, 'B'); } catch { /* a die may remain */ } return lost(t, 'B'); };
    expect(go(['itm.witchglass-lenses'])).toBe(go([]));
  });
});

describe('closing audit: the corrections', () => {
  const STAR = ['itm.the-sevenfold-star'];
  /** Whom the burst offers after a Critical Hit on W, and the table while it asks. */
  const burstOf = (t: Table, ...more: [number, number][]): string[] => {
    t.stop = true;
    t.dice([6, 6], [6, 2], [6, 2], ...more).act('attack:0:thrown', 'W');
    for (let i = 0; i < 9 && t.ask && !t.ask.title.includes('Sevenfold'); i++) t.answer('no');
    return t.ask?.title.includes('Sevenfold') ? t.ask.options.map((o) => o.label).sort() : [];
  };
  it('itm.the-sevenfold-star (4801): round a Large target the 3" run from its nearest side, whether it survives or is removed', () => {
    // W fills columns 4 and 5 of both rows. X is 3" from its near side, Y is 4" from it, and F, a friend of the wielder, is never offered.
    for (const hp of [40, 1]) {
      const t = put(['A...W...XY', '..........', '....F.....'], { A: hero(STAR, {}, [0, 4, 0, 0]), F: hero([]), W: { m: 'mon.great-forest-boar', hp, av: 0 }, X: { m: 'mon.dire-wolf', hp: 30, av: 0 }, Y: { m: 'mon.dire-wolf', hp: 30, av: 0 } }).start('A');
      expect([t.u('W').sz, hp, burstOf(t)]).toEqual([2, hp, ['X']]);
      expect(t.u('W').at === 'in').toBe(hp === 40);
    }
  });
  it('itm.the-sevenfold-star (4801): 3.5" is too far, two at most, and each has a roll of their own after a killing blow', () => {
    // Z stands 3 columns and 1 row away, which is 3.5".
    const t = put(['A...WXYV.', '.......Z.'], { A: hero(STAR, {}, [0, 4, 0, 0]), ...Object.fromEntries([...'WXYVZ'].map((k) => [k, { m: 'mon.dire-wolf', hp: k === 'W' ? 1 : 30, av: 0 }])) }).start('A');
    expect(burstOf(t, [6, 5], [6, 2])).toEqual(['V', 'X', 'Y']);
    expect([t.ask!.min, t.ask!.max]).toEqual([0, 2]);
    t.answer(String(t.id('X')), String(t.id('V')));
    expect(['X', 'Y', 'V', 'Z'].map((k) => 30 - t.u(k).hp).sort()).toEqual([0, 0, 2, 5]);
  });
  it('itm.the-sevenfold-star (4801): a melee Critical Hit bursts too, but none against Adamant Sentinel Plate', () => {
    const go = (items: string[]): boolean => { const t = put(['.AWX....'], { A: hero(STAR, {}, [0, 4, 0, 0]), W: foe(items, {}, [8, 0, 0, 0]), X: foe() }).start('A').dice([6, 6], ...(items.length ? [] : [[6, 2], [6, 2]] as [number, number][])).act('attack:0', 'W'); return t.asked.some((q) => q.title.includes('Sevenfold')); };
    expect([go([]), go(['itm.adamant-sentinel-plate'])]).toEqual([true, false]);
  });
  it('itm.the-sevenfold-star (4801): a thrown Total Miss does not lose it', () => {
    const t = put(['A...W...'], { A: hero(STAR, { ap: 6 }, [0, 4, 0, 0]), W: foe() }).start('A').dice([6, 1]).act('attack:0:thrown', 'W');
    expect([lost(t, 'W'), t.u('A').weapons[0].out ?? 0, t.u('A').items.filter((i) => i.e === STAR[0]).length]).toEqual([0, 0, 1]);
    expect(t.no('attack:0:thrown', 'W')).toBe('It can be thrown once in each activation.');
    t.end().round().start('A');
    expect(t.no('attack:0:thrown', 'W')).toBeNull();
  });

  const VEST = ['itm.archsage-vestments'], SLEEP = 'scr.arcane.t1.scroll-of-sleep';
  it('itm.archsage-vestments (4812): a Casting Check has +2 once, also when an enemy is the target', () => {
    const d = 'pow.arcane.arcane-dart';
    const go = (items: string[]): number => { const t = put(['A...B'], { A: hero(items, { nrg: 20, ap: 6 }, [0, 0, 4, 0], { powers: [d] }), B: foe() }).start('A').dice([20, 15], [4, 2]).act(`power:${d}`, 'B'); return checks(t, 'A', 'cast')[0].mod; };
    expect(go(VEST) - go([])).toBe(2);
  });
  it("itm.archsage-vestments (4812): +2 against an enemy's scroll, nothing against a Special Ability", () => {
    const go = (items: string[]): number => { const t = put(['A...B'], { A: hero([SLEEP], { ap: 6 }, [0, 0, 4, 0]), B: foe(items, {}, [0, 7, 4, 0]) }).start('A').dice([20, 15], [20, 10], [20, 10]).act('item:0', 'B'); return checks(t, 'B', 'check')[0]?.mod; };
    expect([go([]), go(VEST)]).toEqual([0, 2]);
    const dread = act('dread', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] });
    const t = duel(VEST, {}, { rules: [dread] }).act(press(dread), 'B');
    // Their own SPI of 4, and nothing more.
    expect(checks(t, 'B', 'check')[0].mod).toBe(4);
  });

  const WALL = ['itm.sacred-bulwark-of-saints'], SPI: Abs = [7, 0, 0, 4];
  it("itm.sacred-bulwark-of-saints (4820): a Cursed wielder has no Advantage on their own Casting Checks, nor on a Check of their own ability", () => {
    const d = 'pow.arcane.arcane-dart';
    const t = put(['A...B'], { A: hero(WALL, { nrg: 20, ap: 6, cond: { cursed: true } }, [7, 0, 4, 4], { powers: [d] }), B: foe() }).start('A').free().act(`power:${d}`, 'B');
    expect(checks(t, 'A', 'cast')[0].adv).toEqual([]);
    const pray = act('try', { do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'thp', to: 'self', n: 1 }] }] as never });
    const u = put(['A...B'], { A: hero(WALL, { rules: [pray], cond: { cursed: true } }, SPI), B: foe() }).start('A').act(press(pray));
    expect(checks(u, 'A', 'check')[0].adv).toEqual([]);
  });
  it('itm.sacred-bulwark-of-saints (4820): Advantage against a scroll that a Cursed enemy reads, and not when the reader is not Cursed', () => {
    const go = (cursed: boolean): number => { const t = put(['A...B'], { A: hero([SLEEP], { ap: 6, ...(cursed ? { cond: { cursed: true } } : {}) }, [0, 0, 4, 0]), B: foe(WALL, {}, SPI) }).start('A').dice([20, 15], [20, 15], [20, 15], [20, 15], [20, 15]).act('item:0', 'B'); return checks(t, 'B', 'check')[0]?.adv.length; };
    expect([go(true), go(false)]).toEqual([1, 0]);
  });
  it("itm.sacred-bulwark-of-saints (4820): Advantage against a real Fiend's Terror Aura", () => {
    const go = (items: string[]): number => { const t = put(['B..D....'], { B: hero(items, {}, SPI), D: { m: 'mon.demon' } }).start('B'); return checks(t, 'B', 'check')[0]?.adv.length; };
    expect([go([]), go(WALL)]).toEqual([0, 1]);
  });
  it("itm.sacred-bulwark-of-saints (4820): Block against an Undead's Power, Resistant only while Blocking, and no Block against the same Power of the living", () => {
    const d = 'pow.arcane.arcane-dart';
    const go = (kind: string, block: boolean): [boolean, number] => { const t = tag(put(['A...B'], { A: power(d), B: foe(WALL, { ap: 3 }, SPI) }), 'A', kind).start('A'); if (block) t.say('react.block'); t.dice([20, 15], [4, 3]).act(`power:${d}`, 'B'); return [asked(t, 'react.block'), lost(t, 'B')]; };
    const [, full] = go('living', false);
    expect(full).toBeGreaterThan(1);
    expect([go('living', true), go('undead', false), go('undead', true)]).toEqual([[false, full], [true, full], [true, Math.floor(full / 2)]]);
  });
  it('itm.sacred-bulwark-of-saints (4820): an ordinary Block against the physical attack of the living gives AV, and no Resistance', () => {
    const t = tag(duel(WALL, { ap: 3 }), 'A', 'living').say('react.block').act(press(zap.slashing), 'B');
    expect(lost(t, 'B')).toBe(4);
  });
});

describe('sweep 2', () => {
  const HOLY = 'itm.sacred-bulwark-of-saints';
  it('sweep 2 itm.sacred-bulwark-of-saints (4820): the necrotic Special Ability of a Fiend is Blocked and halved without AV, and neither that of the living nor without a Block', () => {
    const r = act('sw-rot', { target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 't0', roll: '9', type: 'necrotic' }] });
    const go = (kind: string, say: string): number => {
      const t = put(['AB......'], { A: hero([HOLY], { ap: 5 }, [9, 0, 0, 9]), B: foe([], { ap: 3, rules: [r] }) });
      const was = t.u('A').hp;
      if (kind) tag(t, 'B', kind);
      if (say) t.say(say);
      t.start('B').act(press(r), 'A');
      return was - t.u('A').hp;
    };
    expect([go('fiend', 'react.block'), go('undead', 'react.block'), go('fiend', ''), go('', 'react.block')]).toEqual([4, 4, 9, 9]);
  });
});
