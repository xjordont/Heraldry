import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { condBlocked, speed } from '../../src/engine/unit.ts';
import { flag, sum, best, maxHp } from '../../src/engine/query.ts';
import { G2 } from '../../src/engine/space.ts';
import { CAUSE, TAG } from '../../src/engine/types.ts';
import type { ActSpec } from '../../src/engine/types.ts';

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const ID = 'fx.items-3.';
const act = (name: string, a: Partial<ActSpec>): string => { C.addRule(ID + name, ID + name, { name, acts: [{ id: 'go', name, cost: {}, do: [], ...a } as ActSpec] }); return ID + name; };
const press = (r: string): string => `ability:${r}#act.go`;
const BACK = ['cloak', 'mantle', 'frostcloak'], CHEST = ['plate', 'armour', 'chain-of-glory', 'vestments', 'harness'];
const slot = (e: string): Record<string, string> => (BACK.some((w) => e.startsWith(`itm.${w}`)) ? { slot: 'cloak' } : e.startsWith('itm.') && CHEST.some((w) => e.endsWith(w)) ? { slot: 'chest' } : {});
const who = (items: string[], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => ({ plain: ab, rec: { items: items.map((e) => ({ e, q: 1, ...slot(e) })) }, ...x });
const hero = (items: string[], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => who(items, { hp: 40, ...x }, ab);
const foe = (items: string[] = [], x: One = {}, ab: Abs = [0, 0, 0, 0]): One => who(items, { side: 1, ...x }, ab);
const put = (rows: string[], w: Record<string, One>, x: One = {}): Table => table({ rows, who: w, ...x } as never);
const lost = (t: Table, n: string): number => t.u(n).hpMax - t.u(n).hp;
const has = (t: Table, n: string, c: string): boolean => t.u(n).cond.some((x) => x.c === c);
const asked = (t: Table, what: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(what)));
let strike: Record<string, string>;

beforeAll(async () => {
  await ready('items-3');
  // Damage of a type, as an ability and as a Power, from the one who presses.
  const hit = (name: string, type: string, roll = '10'): string => act(name, { target: [{ t: 'unit', who: 'enemy', range: 'global' }], do: [{ op: 'damage', to: 't0', roll, type } as never] });
  strike = Object.fromEntries(['fire', 'holy', 'ice', 'lightning', 'arcane', 'acid', 'blunt', 'slashing'].map((k) => [k, hit(`zap-${k}`, k)]));
});

describe('weapons', () => {
  it('itm.whisper (4795): 2 damage and 2 AV ignored only if Hidden at the attack', () => {
    const go = (hidden: boolean): number => { const t = put(['.AB.....'], { A: hero(['itm.whisper'], { hidden }, [1, 3, 0, 0]), B: foe([], { av: 5, hp: 40, ap: 0 }) }).start('A'); return lost(t.dice([4, 3], [4, 1]).act('attack:0', 'B'), 'B'); };
    expect(go(false)).toBe(3 + 3 - 5);
    expect(go(true)).toBe(3 + 3 + 2 - 3);
  });
  it('itm.whisper (4795): a melee attack against a Sleeping target ignores all AV', () => {
    const t = put(['.AB.....'], { A: hero(['itm.whisper'], {}, [1, 3, 0, 0]), B: foe([], { av: 9, hp: 40, ap: 0, cond: { sleeping: true } }) }).start('A');
    // Sleeping adds a base die, and Prone gives Advantage: two dice of 2 are kept, and DEX 3. AV 9 takes nothing.
    expect(lost(t.dice([4, 2], [4, 2], [4, 2]).act('attack:0', 'B'), 'B')).toBe(2 + 2 + 3);
  });
  it('itm.the-world-breaker (4796): 1 AP destroys the segment beside the user, and leaves Difficult Terrain', () => {
    const t = put(['.A.....', '#######'], { A: hero(['itm.the-world-breaker'], {}, [5, 0, 0, 0]) }).start('A');
    const b = legal.actions(t.s, t.s.ask!.u).find((x) => x.id.includes('act.break'))!.id;
    expect(t.no(b, [4, 1])).not.toBeNull();
    t.act(b, [1, 1]);
    expect(t.u('A').ap).toBe(2);
    expect([0, 1, 2, 3].map((x) => G2(t.s).type[t.sq(x, 1)])).toEqual([0, 0, 0, 3]);
    expect(t.no(b, [1, 1])).not.toBeNull();
  });
  it('itm.the-world-breaker (4796): a whole terrain piece, or a door, becomes Difficult Terrain', () => {
    const t = put(['.Aii...', '..ii...'], { A: hero(['itm.the-world-breaker'], {}, [5, 0, 0, 0]) }).start('A');
    const b = legal.actions(t.s, t.s.ask!.u).find((x) => x.id.includes('act.break'))!.id;
    t.act(b, [2, 0]);
    for (const [x, y] of [[2, 0], [3, 0], [2, 1], [3, 1]]) expect([G2(t.s).type[t.sq(x, y)], (G2(t.s).tags[t.sq(x, y)] & TAG.difficult) !== 0]).toEqual([0, true]);
    const hang = act('hang', { target: [{ t: 'square', range: 'global' }], do: [{ op: 'object', how: 'place', kind: 'door', name: 'Door', at: 't0', terrain: { type: 3 } } as never] });
    const u = put(['.A.....'], { A: hero(['itm.the-world-breaker'], { rules: [hang], ap: 3 }, [5, 0, 0, 0]) }).start('A').act(press(hang), [2, 0]);
    expect(G2(u.s).type[u.sq(2, 0)]).toBe(3);
    u.act('ability:itm.the-world-breaker#act.door', { o: [u.s.objs[0].id] });
    expect([G2(u.s).type[u.sq(2, 0)], (G2(u.s).tags[u.sq(2, 0)] & TAG.difficult) !== 0, u.s.objs.filter((o) => !o.gone).length]).toEqual([0, true, 0]);
  });
  it('itm.the-returning-spear-of-salttide (4797): returns, once in an activation, and ignores Cover when thrown only', () => {
    const t = put(['.A.C.B..'], { A: hero(['itm.the-returning-spear-of-salttide'], { ap: 6 }, [3, 1, 0, 0]), B: foe([], { hp: 60, ap: 0 }), C: foe([], { ap: 0 }) }).start('A');
    t.dice([8, 3]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(t.u('A').weapons[0].out ?? 0).toBe(0);
    expect(t.no('attack:0:thrown', 'B')).toBe('It can be thrown once in each activation.');
    t.end().round().start('A');
    expect(t.no('attack:0:thrown', 'B')).toBe(null);
  });
  it('itm.the-returning-spear-of-salttide (4797): a Total Miss does not lose it, and LOS is still needed', () => {
    const t = put(['.A...B..'], { A: hero(['itm.the-returning-spear-of-salttide'], {}, [3, 1, 0, 0]), B: foe([], { hp: 60, ap: 0 }) }).start('A');
    t.dice([8, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons[0].out ?? 0).toBe(0);
    const u = put(['.A.#.B..', '...#....', '...#....'], { A: hero(['itm.the-returning-spear-of-salttide'], {}, [3, 1, 0, 0]), B: foe() }).start('A');
    expect(u.no('attack:0:thrown', 'B')).not.toBeNull();
  });
  it('itm.maelthorns-chain (4798): Immobilized by its Entangle burns for 2d6 at the end of the round, once, and cannot hide', () => {
    const t = put(['AB'], { A: hero(['itm.maelthorns-chain'], {}, [2, 4, 0, 0]), B: foe([], { hp: 60, ap: 0 }) }).start('A');
    t.dice([6, 2], [20, 15], [20, 15]).act('attack:0', 'B');
    expect([has(t, 'B', 'immobilized'), condBlocked(t.s, t.u('B'), 'hidden', -1) !== null, condBlocked(t.s, t.u('B'), 'invisible', -1) !== null]).toEqual([true, true, true]);
    const hp = t.u('B').hp;
    t.dice([6, 4], [6, 5]).end().round();
    expect(hp - t.u('B').hp).toBe(9);
    expect(t.left).toBe(0);
    t.free().round();
    expect(hp - t.u('B').hp).toBe(9);
  });
  it('itm.maelthorns-chain (4798): Immobilized by anything else does not burn', () => {
    const pin = act('pin', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'cond', to: 't0', c: 'immobilized' }] });
    const t = put(['AB'], { A: hero(['itm.maelthorns-chain'], { rules: [pin] }), B: foe([], { hp: 60, ap: 0 }) }).start('A').act(press(pin), 'B');
    expect(condBlocked(t.s, t.u('B'), 'hidden', -1)).toBe(null);
    t.end().round();
    expect(lost(t, 'B')).toBe(0);
  });
  it('itm.the-hollow-crowns-edge (4799): stays at 1 HP and loses all AP, once a round, only with AP left', () => {
    const go = (ap: number, times = 1): Table => {
      const t = put(['.AB.....'], { A: foe([], { rules: [strike.blunt], ap: 6 }), B: hero(['itm.the-hollow-crowns-edge'], { hp: 5, ap, side: 0 }) });
      t.set((s) => { s.units[1].side = 1; s.units[0].side = 0; }).start('A');
      for (let i = 0; i < times; i++) t.act(press(strike.blunt), 'B');
      return t;
    };
    expect([go(2).u('B').hp, go(2).u('B').ap]).toEqual([1, 0]);
    expect(go(0).u('B').hp).toBe(0);
    expect(go(2, 2).u('B').hp).toBe(0);
    const t = go(1);
    t.set((s) => { s.units[1].ap = 3; }).end().round().start('A').act(press(strike.blunt), 'B');
    expect([t.u('B').hp, t.u('B').ap]).toEqual([1, 0]);
  });
  it('itm.void-weaver (4800): Arcane Spells cost 1 less NRG, and no other Spell does', () => {
    const at = (items: string[], trad: string): number => { const t = put(['A.....B'], { A: hero(items, { nrg: 9 }), B: foe() }).start('A'); return sum(t.s, 'costNrg', t.id('A'), { e: { kind: 'power', trad } }); };
    expect([at(['itm.void-weaver'], 'arcane'), at(['itm.void-weaver'], 'divine'), at([], 'arcane')]).toEqual([-1, 0, 0]);
  });
  it('itm.void-weaver (4800): pays 1 less for Arcane Dart, and may reroll one natural 1 on the Casting Check', () => {
    const d = 'pow.arcane.ice-prison';
    const go = (w: string): Table => put(['A...B'], { A: { plain: [0, 0, 3, 0], rec: { items: [{ e: w, q: 1 }], powers: [d] }, nrg: 9 }, B: foe([], { hp: 60, ap: 0 }) }).start('A');
    const t = go('itm.void-weaver'), u = go('wpn.quarterstaff');
    t.say('yes').free().act(`power:${d}`, 'B');
    u.free().act(`power:${d}`, 'B');
    expect((9 - u.u('A').nrg) - (9 - t.u('A').nrg)).toBe(1);
    const v = go('itm.void-weaver');
    v.say('yes').dice([20, 1], [20, 1]);
    try { v.act(`power:${d}`, 'B'); } catch (e) { /* what a failed casting rolls next is not in the script */ }
    expect(v.asked.filter((q) => q.title.includes('Void-Weaver'))).toHaveLength(1);
  });
  it('itm.the-sevenfold-star (4801): Range 12", returns, once in an activation', () => {
    const at = (row: string): Table => put([row], { A: hero(['itm.the-sevenfold-star'], { ap: 6 }, [0, 4, 0, 0]), B: foe([], { hp: 60, ap: 0 }) }).start('A');
    expect(at('A............B').no('attack:0:thrown', 'B')).not.toBeNull();
    const t = at('A...........B');
    t.dice([6, 3]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons[0].out ?? 0).toBe(0);
    expect(t.no('attack:0:thrown', 'B')).toBe('It can be thrown once in each activation.');
  });
  it('itm.the-sevenfold-star (4801): a Critical Hit deals 1d6 arcane to up to two other enemies within 3" of the target', () => {
    const w = (): Table => put(['A...BCD.', '.....E.....F'], { A: hero(['itm.the-sevenfold-star'], {}, [0, 4, 0, 0]), B: foe([], { hp: 60, ap: 0 }), C: foe([], { ap: 0 }), D: foe([], { ap: 0 }), E: foe([], { ap: 0 }), F: foe([], { ap: 0 }) }).start('A');
    const u = w();
    u.stop = true;
    u.dice([6, 6], [6, 2], [6, 4], [6, 5], [6, 3]).act('attack:0:thrown', 'B');
    for (let i = 0; i < 9 && u.ask && !u.ask.title.includes('Sevenfold'); i++) u.answer('no');
    // Nobody farther than 3" from the target can be chosen, nor the target: C, D, and E are all that is offered, and two at most.
    expect(u.ask!.options.map((o) => o.label).sort()).toEqual(['C', 'D', 'E']);
    expect([u.ask!.min, u.ask!.max]).toEqual([0, 2]);
    u.stop = false;
    u.answer(String(u.id('C')), String(u.id('D')));
    expect([lost(u, 'C'), lost(u, 'D'), lost(u, 'E'), lost(u, 'F')]).toEqual([5, 3, 0, 0]);
  });
});

/** A holds a plain weapon or an ability, and B wears the item. */
const duel = (items: string[], x: One = {}, a: One = {}, rows = ['.AB.....'], bx: Abs = [3, 3, 0, 0]): Table =>
  put(rows, { A: hero(['wpn.mace'], { ap: 6, rules: Object.values(strike), ...a }, [3, 0, 0, 0]), B: foe(items, { hp: 60, ap: 0, ...x }, bx) }).start('A');
/** What 10 damage of a type takes from B. */
const took = (items: string[], type: string, x: One = {}): number => { const t = duel(items, x), was = t.u('B').hp; t.act(press(strike[type]), 'B'); return was - t.u('B').hp; };

describe('armour', () => {
  it('itm.sunforged-full-plate (4807): Resistant to fire and holy, a Light Source of 4", and no Hidden for enemies within it', () => {
    const p = ['itm.sunforged-full-plate'];
    expect([took(p, 'fire'), took(p, 'holy'), took(p, 'ice')]).toEqual([5, 5, 10]);
    const t = put(['B...AC'], { B: hero(p), A: foe(), C: foe() });
    expect(best(t.s, 'light', t.id('B'), 'max')).toBe(4);
    expect([condBlocked(t.s, t.u('A'), 'hidden', -1) !== null, condBlocked(t.s, t.u('C'), 'hidden', -1) !== null]).toEqual([true, false]);
    const friend = put(['BA'], { B: hero(p), A: hero([]) });
    expect(condBlocked(friend.s, friend.u('A'), 'hidden', -1)).toBe(null);
  });
  it('itm.frostheart-full-plate (4808): Resistant to ice, Ice Glide, and a melee attacker becomes Slowed, unless a Total Miss', () => {
    const p = ['itm.frostheart-full-plate'];
    expect([took(p, 'ice'), took(p, 'fire')]).toEqual([5, 10]);
    const t = duel(p);
    t.dice([6, 1]).act('attack:0', 'B');
    expect(has(t, 'A', 'slowed')).toBe(false);
    t.free().act('attack:0', 'B');
    expect(has(t, 'A', 'slowed')).toBe(true);
    const go = (items: string[]): number => {
      const u = put(['A....'], { A: hero(items, { ap: 3 }, [8, 0, 0, 0]) }).start('A');
      u.set((s) => { s.patches.push({ id: 900, cells: [1, 2, 3].map((x) => u.sq(x, 0)), addTags: TAG.slippery, cause: CAUSE.ice }); s.terrKey = 'ice'; }).dice([20, 19], [20, 19], [20, 19]).move(4, 0);
      return u.evs('check').length;
    };
    expect([go([]), go(p)]).toEqual([1, 0]);
  });
  it('itm.thunderlord-plate (4809): Resistant to lightning and arcane, never Silenced, and no Power moves the wearer', () => {
    const p = ['itm.thunderlord-plate'];
    expect([took(p, 'lightning'), took(p, 'arcane'), took(p, 'fire')]).toEqual([5, 5, 10]);
    const t = duel(p);
    expect(condBlocked(t.s, t.u('B'), 'silenced', -1)).not.toBeNull();
    const no = (k: string): boolean => flag(t.s, 'noForced', t.id('B'), { src: { k, ent: k === 'power' ? 'pow.arcane.arcane-dart' : 'x', by: 0, v: {}, types: [] } as never, by: 0, e: { kind: 'push' } });
    expect([no('power'), no('attack')]).toEqual([true, false]);
  });
  it('itm.nightshroud-armour (4810): in Darkness, Hide distance 0", +2 AV, and a Shift of 2"', () => {
    const at = (dark: boolean): Table => put(['.A.....B'], { A: hero(['itm.nightshroud-armour'], {}, [0, 7, 4, 0]), B: foe() }, { dark }).start('A');
    const d = at(true), l = at(false), av = (t: Table): number => sum(t.s, 'av', t.id('A'));
    expect([av(d) - av(l), best(d.s, 'hideDist', d.id('A'), 'min', { by: d.id('B') }), best(l.s, 'hideDist', l.id('A'), 'min', { by: l.id('B') })]).toEqual([2, 0, null]);
    d.shift(3, 0);
    expect(d.u('A').sq).toBe(d.sq(3, 0));
    expect(() => l.shift(3, 0)).toThrow();
  });
  it("itm.saints-chain-of-glory (4811): Resistant to holy, never Cursed, and an Undead's first damage each round is 0", () => {
    const p = ['itm.saints-chain-of-glory'];
    expect([took(p, 'holy'), took(p, 'fire')]).toEqual([5, 10]);
    for (const tag of ['undead', 'fiend', 'living']) {
      const t = duel(p);
      t.set((s) => { s.units[0].tags = [tag]; });
      expect(condBlocked(t.s, t.u('B'), 'cursed', -1)).not.toBeNull();
      t.act(press(strike.fire), 'B');
      expect(lost(t, 'B')).toBe(tag === 'living' ? 10 : 0);
      t.act(press(strike.fire), 'B');
      expect(lost(t, 'B')).toBe(tag === 'living' ? 20 : 10);
      t.end().round().start('A').act(press(strike.fire), 'B');
      expect(lost(t, 'B')).toBe(tag === 'living' ? 30 : 10);
    }
  });
  it('itm.archsage-vestments (4812): +2 to Casting Checks, Resistant to Powers, and +2 to resist enemy Powers', () => {
    const t = duel(['itm.archsage-vestments'], {}, {}, ['.AB.....'], [0, 7, 4, 0]);
    const src = (k: string) => ({ src: { k, ent: 'x', by: 0, v: {}, types: ['fire'] } as never, tgt: 0, by: 0 });
    expect(sum(t.s, 'cast', t.id('B'))).toBe(2);
    expect([flag(t.s, 'resist', t.id('B'), src('power')), flag(t.s, 'resist', t.id('B'), src('attack'))]).toEqual([true, false]);
    const chk = (what: string, by: string): number => sum(t.s, 'check', t.id('B'), { by: t.id(by), tgt: t.id(by), e: { what, kind: 'check' } });
    expect([chk('power', 'A'), chk('attack', 'A'), chk('power', 'B')]).toEqual([2, 0, 0]);
    const d = 'pow.arcane.arcane-dart';
    const u = put(['A...B'], { A: { plain: [0, 0, 3, 0], rec: { powers: [d] }, nrg: 9 }, B: foe(['itm.archsage-vestments'], { hp: 60, ap: 0 }, [0, 7, 4, 0]) }).start('A');
    const v = put(['A...B'], { A: { plain: [0, 0, 3, 0], rec: { powers: [d] }, nrg: 9 }, B: foe([], { hp: 60, ap: 0 }) }).start('A');
    for (const x of [u, v]) x.dice([20, 15], [4, 3], [4, 3], [4, 3]).act(`power:${d}`, 'B');
    expect(lost(u, 'B')).toBe(Math.floor(lost(v, 'B') / 2));
  });
  it('itm.adamant-sentinel-plate (4813): Resistant to blunt, and no Critical Hit against the wearer', () => {
    const p = ['itm.adamant-sentinel-plate'];
    const blunt = (items: string[]): number => { const t = duel(items); t.dice([12, 1, 'AV']).act(press(strike.blunt), 'B'); return lost(t, 'B'); };
    // Fire and acid meet no AD. Blunt meets the AD die (1 + 5) first, and is then halved.
    expect([blunt(p), took(p, 'fire'), took(p, 'acid')]).toEqual([2, 10, 10]);
    // A natural 6 on the mace would be a Critical Hit, with one more die. Against the plate neither happens.
    const t = duel(p);
    t.dice([6, 6], [12, 1, 'AV']).act('attack:0', 'B');
    expect([t.left, t.evs('damage').at(-1)]).toMatchObject([0, { crit: false }]);
    const u = duel([]);
    u.dice([6, 6], [6, 2]).act('attack:0', 'B');
    expect([u.left, u.evs('damage').at(-1)]).toMatchObject([0, { crit: true }]);
  });
  it('itm.hawkflight-harness (4814): Fly 12", and Immune to Prone', () => {
    const t = put(['.A.....B'], { A: hero(['itm.hawkflight-harness'], {}, [0, 6, 0, 4]), B: foe() });
    expect(best(t.s, 'fly', t.id('A'), 'max')).toBe(12);
    expect(speed(t.s, t.u('A'), 'fly')).toBe(24);
    expect(condBlocked(t.s, t.u('A'), 'prone', -1)).not.toBeNull();
    expect(condBlocked(t.s, t.u('B'), 'prone', -1)).toBe(null);
  });
});

describe('shields', () => {
  /** A attacks B, who holds the shield, with a mace for which the die is scripted, or presses a damage of a type. */
  const offers = (shield: string, type: string, a: One = {}): boolean => { const t = duel([shield], { ap: 3 }, a, ['.AB.....'], [8, 0, 0, 4]); t.act(press(strike[type]), 'B'); return asked(t, 'react.block'); };
  const blocksWith = (shield: string, types: string[], others: string[]): void => {
    for (const k of types) expect([k, offers(shield, k)]).toEqual([k, true]);
    for (const k of others) expect([k, offers(shield, k)]).toEqual([k, false]);
  };
  const halves = (shield: string, type: string): void => {
    const t = duel([shield], { ap: 3 }, {}, ['.AB.....'], [8, 0, 0, 4]);
    t.say('react.block').act(press(strike[type]), 'B');
    expect(lost(t, 'B')).toBe(5);
    const u = duel([shield], { ap: 3 }, {}, ['.AB.....'], [8, 0, 0, 4]);
    u.act(press(strike[type]), 'B');
    expect(lost(u, 'B')).toBe(10);
  };
  it('itm.dragonlord-bulwark (4815): Block against fire, ice, and acid, and Resistant to them while Blocking', () => {
    blocksWith('itm.dragonlord-bulwark', ['fire', 'ice', 'acid'], ['holy', 'lightning']);
    for (const k of ['fire', 'ice', 'acid']) halves('itm.dragonlord-bulwark', k);
  });
  it('itm.glory-aegis (4816): Block against holy, and Resistant to holy while Blocking', () => {
    blocksWith('itm.glory-aegis', ['holy'], ['fire', 'arcane']);
    halves('itm.glory-aegis', 'holy');
  });
  it("itm.stormkeepers-wall (4817): Block against lightning and arcane, and Resistant while Blocking", () => {
    blocksWith('itm.stormkeepers-wall', ['lightning', 'arcane'], ['fire', 'holy']);
    for (const k of ['lightning', 'arcane']) halves('itm.stormkeepers-wall', k);
  });
  it('itm.adamantine-wall (4819): no Critical Hit while Blocking, and one without', () => {
    const go = (block: boolean): [number, unknown] => {
      const t = duel(['itm.adamantine-wall'], { ap: 3 }, {}, ['.AB.....'], [8, 0, 0, 0]);
      if (block) t.say('react.block');
      t.dice([6, 6], [6, 2]).act('attack:0', 'B');
      return [t.left, (t.evs('damage').at(-1) as { crit?: boolean }).crit];
    };
    expect([go(true), go(false)]).toEqual([[1, false], [0, true]]);
  });
  it('itm.sacred-bulwark-of-saints (4820): Block and Resistant against Undead, Fiends, and the Cursed, and nobody else', () => {
    for (const tag of ['undead', 'fiend', 'living']) {
      const t = duel(['itm.sacred-bulwark-of-saints'], { ap: 3 }, {}, ['.AB.....'], [7, 0, 0, 4]);
      t.set((s) => { s.units[0].tags = [tag]; });
      t.say('react.block').act(press(strike.fire), 'B');
      expect([tag, asked(t, 'react.block'), lost(t, 'B')]).toEqual([tag, tag !== 'living', tag !== 'living' ? 5 : 10]);
    }
    const c = duel(['itm.sacred-bulwark-of-saints'], { ap: 3 }, { cond: { cursed: true } }, ['.AB.....'], [7, 0, 0, 4]);
    c.say('react.block').act(press(strike.fire), 'B');
    expect(lost(c, 'B')).toBe(5);
  });
  it('itm.sacred-bulwark-of-saints (4820): Advantage to resist their Powers, Special Abilities, and conditions', () => {
    const t = duel(['itm.sacred-bulwark-of-saints'], {}, {}, ['.AB.....'], [7, 0, 0, 4]);
    const adv = (what: string, against?: string): boolean => flag(t.s, 'checkAdv', t.id('B'), { by: t.id('A'), tgt: t.id('A'), e: { what, ...(against ? { against } : {}) }, names: against ? { against } : {} });
    expect([adv('power'), adv('ability')]).toEqual([false, false]);
    t.set((s) => { s.units[0].tags = ['undead']; });
    expect([adv('power'), adv('ability'), adv('terrain')]).toEqual([true, true, false]);
    const fear = act('dread', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] } as never] });
    const u = duel(['itm.sacred-bulwark-of-saints'], {}, { rules: [fear] }, ['.AB.....'], [7, 0, 0, 4]);
    u.set((s) => { s.units[0].tags = ['fiend']; });
    u.dice([20, 2], [20, 18]).act(press(fear), 'B');
    expect([u.left, has(u, 'B', 'frightened')]).toEqual([0, false]);
  });
});

describe('cloaks and lenses', () => {
  it('itm.cloak-of-infinite-night (4818): +1 AV, Hide distance 0" in Darkness, and only the adjacent may Spot', () => {
    const at = (dark: boolean): Table => put(['.AB....C'], { A: hero(['itm.cloak-of-infinite-night'], {}, [0, 7, 4, 0]), B: foe(), C: foe() }, { dark }).start('A');
    const d = at(true), l = at(false);
    const no = (t: Table, x: string): boolean => flag(t.s, 'noSpot', t.id('A'), { by: t.id(x), tgt: t.id(x) });
    expect([no(d, 'C'), no(d, 'B'), no(l, 'C')]).toEqual([true, false, false]);
    expect(best(d.s, 'hideDist', d.id('A'), 'min', { by: d.id('C') })).toBe(0);
    expect(best(l.s, 'hideDist', l.id('A'), 'min', { by: l.id('C') })).toBe(null);
    expect(sum(d.s, 'av', d.id('A'))).toBe(1);
  });
  const worn = (e: string, x: One = {}): Table => put(['.A.....B'], { A: hero([e], { hp: 10, ...x }, [0, 6, 0, 4]), B: foe() });
  const rounds = (e: string): number[] => { const t = worn(e); const a = t.u('A').hp; t.round(); const b = t.u('A').hp; t.round(); return [b - a, t.u('A').hp - b]; };
  it('itm.mantle-of-the-phoenix (4821): +1 AV, Resistant to fire, and 1 HP at the end of each round', () => {
    expect([took(['itm.mantle-of-the-phoenix'], 'fire'), took(['itm.mantle-of-the-phoenix'], 'ice'), took(['itm.mantle-of-the-phoenix'], 'blunt')]).toEqual([5, 10, 9]);
    expect(rounds('itm.mantle-of-the-phoenix')).toEqual([1, 1]);
    const t = worn('itm.mantle-of-the-phoenix', { hp: 0 });
    // RC532 2001: a worn item still restores HP at the end of the round.
    t.round();
    expect(t.u('A').hp).toBe(1);
  });
  const answers = (e: string, type: string): void => {
    const t = duel([e], {}, {}, ['.AB.....'], [0, 6, 0, 4]);
    expect(sum(t.s, 'av', t.id('B'))).toBe(1);
    t.dice([6, 1]).act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(0);
    t.dice([6, 3], [6, 3]).act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(4);
    expect(t.evs('damage').at(-1)).toMatchObject({ u: t.id('A') });
    expect(JSON.stringify(t.evs('damage').at(-1))).toContain(type);
    const far = duel([e], {}, { rules: Object.values(strike) }, ['.A....B.'], [0, 6, 0, 4]);
    far.act(press(strike.fire), 'B');
    expect(lost(far, 'A')).toBe(0);
    // A blow that drops the wearer to 0 HP is not answered: a combatant at 0 HP uses no equipment rules (R-115).
    const down = duel([e], { hp: 1 }, {}, ['.AB.....'], [0, 6, 0, 4]);
    down.dice([6, 5], [20, 1]).act('attack:0', 'B');
    expect([down.u('B').hp, lost(down, 'A')]).toEqual([0, 0]);
  };
  it('itm.cloak-of-infernal-embers (4822): +1 AV, and 4 fire damage to a melee attacker, not on a Total Miss', () => { answers('itm.cloak-of-infernal-embers', 'fire'); });
  it('itm.frostcloak-of-immortals (4823): +1 AV, and 4 ice damage to a melee attacker, not on a Total Miss', () => { answers('itm.frostcloak-of-immortals', 'ice'); });
  it('itm.mantle-of-the-stormlord (4824): +1 AV, and 4 lightning damage to a melee attacker, not on a Total Miss', () => { answers('itm.mantle-of-the-stormlord', 'lightning'); });
  it('itm.cloak-of-divine-life (4825): +1 AV, and 2 HP at the end of each round', () => {
    expect(sum(worn('itm.cloak-of-divine-life').s, 'av', 0)).toBe(1);
    expect(rounds('itm.cloak-of-divine-life')).toEqual([2, 2]);
  });
  it('itm.cloak-of-eternity (4826): +1 AV, +4 Max HP, and 1 HP at the end of each round', () => {
    const t = worn('itm.cloak-of-eternity'), u = worn('wpn.mace');
    expect([maxHp(t.s, t.u('A')) - maxHp(u.s, u.u('A')), sum(t.s, 'av', 0) - sum(u.s, 'av', 0)]).toEqual([4, 1]);
    expect(rounds('itm.cloak-of-eternity')).toEqual([1, 1]);
  });
  it('itm.witchglass-lenses (4832): ranged weapon attacks ignore Cover within 8", not farther', () => {
    // B stands behind C, who gives Cover: a ranged attack rolls two dice and drops one, unless the Cover is ignored.
    const dice = (row: string, items: string[]): number => {
      const t = put([row], { A: hero(['wpn.longbow', ...items], {}, [3, 3, 0, 0]), B: foe([], { hp: 60, ap: 0 }), C: foe([], { ap: 0 }) }).start('A');
      t.dice([8, 3], [8, 3]).act('attack:0', 'B');
      return 2 - t.left;
    };
    const G = ['itm.witchglass-lenses'];
    // A square is 1": B stands 8" away, and then 9".
    expect([dice('A......CB', []), dice('A......CB', G), dice('A.......CB', G)]).toEqual([2, 1, 2]);
  });
});
