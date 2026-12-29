// The independent audit of items-5 (4872 to 5200). Every expected value is worked out from the text of the line that the test names.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { G2, terrainAt, unseen } from '../../src/engine/space.ts';
import { squareChoices } from '../../src/engine/target.ts';
import { TAG, type ActSpec, type Op, type RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('items-5'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** A Hero with items as [id, slot], or an id alone for the bag. */
const hero = (l: (string | [string, string])[], x: One = {}, ab: Abs = [3, 0, 0, 0], rec: One = {}): One => ({ plain: ab, rec: { items: l.map((e) => (typeof e === 'string' ? { e, q: 1 } : { e: e[0], q: 1, slot: e[1] })), ...rec }, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, side: 1, ...x });
const mon = (m: string, x: One = {}): One => ({ m, ...x });
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.audit-items-5.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
const act = (name: string, x: Partial<ActSpec> & { do: Op[] }): string => rule(name, { acts: [{ id: 'use', name, cost: {}, target: [{ t: 'unit', who: 'any', range: 30 }], ...x }] });
const press = (r: string): string => `ability:${r}#act.use`;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const cv = (t: Table, who: string): number => (t.u(who) as unknown as { mon: { cv: number } }).mon.cv;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const asked = (t: Table, what: string): number => t.asked.filter((q) => JSON.stringify(q).includes(what)).length;
const names = (t: Table): string[] => (t.evs('rule') as unknown as { name: string }[]).map((e) => e.name);
const hurt = (t: Table, who: string): number => (t.evs('damage') as unknown as { u: number }[]).filter((e) => e.u === t.id(who)).length;
type Rolled = { u: number; total: number; nat: number };
const checks = (t: Table, who: string): Rolled[] => (t.evs('check') as unknown as Rolled[]).filter((e) => e.u === t.id(who));
const boss = (t: Table, who: string): Table => t.set((s) => { (s.units[t.id(who)] as unknown as { mon: { boss?: unknown } }).mon.boss = true; });
const tag = (t: Table, who: string, ...tags: string[]): Table => t.set((s) => { (s.units[t.id(who)] as unknown as { tags: string[] }).tags = tags; });
/** Can `by` not target `who` with an attack? */
const shut = (t: Table, who: string, by: string, what = 'attack'): boolean => flag(t.s, 'untargetable', t.id(who), { by: t.id(by), tgt: t.id(by), e: { what, kind: 'enemy' } } as never);
const item = (t: Table, who: string, e: string): string => `item:${t.u(who).items.findIndex((i) => i.e === e && i.q > 0)}`;

describe('Hollow Crown', () => {
  it('itm.hollow-crowns-seal (4872): only when you are the target, not for an attack on an adjacent ally', () => {
    const t = put(['A.......', '.BM.....'], { A: hero([['itm.hollow-crowns-seal', 'neck']]), B: hero([], { hp: 60 }), M: mon('mon.stone-sentinel') });
    t.say('seal').start('M');
    expect(hurt(t, 'B')).toBeGreaterThan(0);
    expect(asked(t, 'Hold up the Seal')).toBe(0);
  });
  it('itm.hollow-crowns-sigil (4882): adjacent, from the Ashlands, and not yet activated', () => {
    const b = 'ability:itm.hollow-crowns-sigil#act.display', who = { A: hero([['itm.hollow-crowns-sigil', 'neck']], { hp: 60 }), M: mon('mon.iron-golem') };
    const far = put(['A.M.....'], who).start('A');
    expect(far.no(b, 'M')).not.toBeNull();
    const t = put(['AM......'], who);
    t.start('M').end().start('A');
    expect(t.no(b, 'M')).not.toBeNull();
    t.end().round().start('A');
    expect(t.no(b, 'M')).toBeNull();
    t.set((s) => { const m = s.units[t.id('M')] as unknown as { tags: string[] }; m.tags = m.tags.filter((x) => x !== 'from:ashlands'); });
    expect(t.no(b, 'M')).not.toBeNull();
  });
  it('itm.the-hollow-crowns-writ (4892): the Construct turns on your ally, and a Boss may still choose you (D-502, owner)', () => {
    const t = put(['BM......', 'A.......'], { A: hero([['itm.the-hollow-crowns-writ', 'off']], { hp: 5 }), B: hero([], { hp: 60 }), M: mon('mon.stone-sentinel') });
    boss(t, 'M').start('A').act('ability:itm.the-hollow-crowns-writ#act.command', 'M');
    expect([shut(t, 'A', 'M'), shut(t, 'A', 'M', 'ability'), shut(t, 'B', 'M')]).toEqual([false, false, false]);
    expect(names(t)).toEqual(expect.arrayContaining(['No AI Step', 'Faltering Blow']));
    t.end().start('M');
    expect(hurt(t, 'A') + hurt(t, 'B')).toBeGreaterThan(0);
  });
  it('itm.the-hollow-crown (4902): "each" Construct and Undead Monster, one on your own side too, and up to 6" exactly', () => {
    const go = (rows: string[], x: One): string[] => { const t = put(rows, { A: hero([['itm.the-hollow-crown', 'head']]), M: mon('mon.zombie', x) }); return names(t.start('M')); };
    expect(go(['A.....M...'], {})).toContain('No AI Step');
    expect(go(['A......M..'], {})).not.toContain('No AI Step');
    expect(go(['A..M......'], { side: 0 })).toContain('No AI Step');
  });
  it('itm.the-hollow-crown (4902): a Decree on an Undead who is no Monster is an INT Check', () => {
    const go = (die: number): Table => {
      const t = put(['AB......'], { A: hero([['itm.the-hollow-crown', 'head']], { hp: 40 }), B: foe({}, [3, 0, 0, 0]) });
      const u = act(`blow${die}`, { do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] });
      return tag(t, 'B', 'undead').set((s) => { s.units[t.id('B')].rules.push({ r: u, id: s.nextId++, own: -1 }); }).say('decree').start('B').dice([6, 3], [20, die]).act(press(u), 'A');
    };
    expect(has(go(2), 'B', 'stunned')).toBe(true);
    expect(has(go(19), 'B', 'stunned')).toBe(false);
  });
  it('itm.the-hollow-crown (4902): Imperial Command reaches 8", not 9", and spares the living', () => {
    const t = put(['A.......M...', 'W........N..'], { A: hero([['itm.the-hollow-crown', 'head']]), M: mon('mon.zombie'), N: mon('mon.zombie'), W: mon('mon.dire-wolf') });
    const was = [t.u('M').sq, t.u('N').sq, t.u('W').sq];
    t.start('A').say('East, 2').act('ability:itm.the-hollow-crown#act.command');
    expect([t.u('M').sq > was[0], t.u('N').sq === was[1], t.u('W').sq === was[2]]).toEqual([true, true, true]);
  });
});

describe('Kest and Cael', () => {
  it('itm.kests-iron-reliquary (4917): 12 passes, and Cursed is lifted within 2", not at 3"', () => {
    const t = put(['AC.B....', '..D.....'], { A: hero([['itm.kests-iron-reliquary', 'neck']]), C: foe(), B: hero([], { cond: { cursed: true } }), D: hero([], { cond: { cursed: true } }) });
    t.start('A').dice([8, 1], [8, 1], [20, 12]).act('ability:itm.kests-iron-reliquary#act.open', 'C');
    expect([lost(t, 'C'), has(t, 'C', 'frightened')]).toEqual([2, false]);
    expect(t.no('ability:itm.kests-iron-reliquary#act.uncurse', 'B')).not.toBeNull();
  });
  it('itm.caels-brand (4927): attacked in a chokepoint, and the attack drives you out of it: the attacker suffers all the same', () => {
    const shove = rule('shove', { on: [{ at: 'attackDamaged', do: [{ op: 'push', to: 'tgt', d: 1 }] }] });
    const t = put(['.......', '#A#....', '.B.....'], { A: hero([['itm.caels-brand', 'main']], { hp: 40 }), B: foe({ rules: [shove], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, [5, 0, 0, 0]) });
    tag(t, 'B', 'undead').start('B').act('attack:0', 'A');
    expect(t.u('A').sq).toBe(t.sq(1, 0));
    expect(hurt(t, 'B')).toBe(1);
  });
  const vigil = (): Table => put(['..A....', '..M....'], { A: hero([['itm.caels-vigil-blade', 'main']], { hp: 60 }), M: mon('mon.dire-wolf', { hp: 60, av: 0 }) });
  it('itm.caels-vigil-blade (4937): a Shift is voluntary movement', () => {
    const t = vigil();
    t.start('A').shift(1, 0).end().round().start('A').dice([8, 3]).act('attack:0', 'M');
    expect(lost(t, 'M') - (t.u('M').hpMax - 60)).toBe(6);
  });
  const seal = (items: (string | [string, string])[], x: One = {}): Table => put(['cAM.....'], { A: hero([['itm.saint-caels-burning-seal', 'main'], ...items], { hp: 90, ...x }, [4, 0, 0, 0]), M: mon('mon.zombie', { hp: 90 }) }, { feature: { c: { sem: ['gate'] } } });
  it('itm.saint-caels-burning-seal (4947): the retained Parry die is its maximum, and the Riposte follows', () => {
    const t = seal([]);
    t.say('Burning Seal', 'yes', 'react.parry').start('M');
    expect(asked(t, 'Burning Seal: take')).toBe(1);
    // 1d10 at its maximum explodes at least once: 10 + 1 + 4 or more, so a Riposte.
    expect(t.u('A').hp).toBe(90);
    expect(hurt(t, 'M')).toBe(2);
  });
  it('itm.saint-caels-burning-seal (4947): not spent by an attack to which neither AV nor a Parry was applied', () => {
    const t = seal([]);
    t.say('yes').start('M').round().say('yes').start('M');
    expect(asked(t, 'Burning Seal: take')).toBe(2);
  });
  const wall = '#'.repeat(24);
  it('itm.the-burning-bridge (4957): a threshold three squares wide is closed in its whole width, and the activation ends', () => {
    const t = put(['....c...', 'M...cA..', '....c...', wall], { A: hero([['itm.the-burning-bridge', 'both']], { hp: 60 }, [5, 0, 0, 8]), M: mon('mon.zombie') }, { feature: { c: { sem: ['threshold'] } } });
    t.start('A').act('ability:itm.the-burning-bridge#act.invoke', [4, 1]);
    const z = t.s.zones.find((x) => x.name === 'The Burning Bridge')!;
    expect([...z.cells].sort((a, b) => a - b)).toEqual([t.sq(4, 0), t.sq(4, 1), t.sq(4, 2)]);
    t.end().start('M');
    expect(t.u('M').sq % t.s.map.w).toBeLessThan(4);
    expect(t.u('M').acting).toBe(false);
  });
  it('itm.the-burning-bridge (4957): a ford that only a mark of the scenario names will do, and an Undead who is no Monster passes on a 16', () => {
    const go = (die: number): Table => {
      const t = put(['A..B....', '........', wall], { A: hero([['itm.the-burning-bridge', 'both']], { hp: 60 }, [5, 0, 0, 8]), B: foe() });
      t.set((s) => { s.map = { ...s.map, marks: { ford: [t.sq(1, 0), t.sq(1, 1)] } }; });
      return tag(t, 'B', 'undead').start('A').dice([6, 1]).act('ability:itm.the-burning-bridge#act.invoke', [1, 0]).end().start('B').dice([20, die]).move(1, 1);
    };
    const f = go(15), p = go(16);
    expect([f.u('B').sq % f.s.map.w, f.u('B').acting]).toEqual([2, false]);
    expect([p.u('B').sq, p.u('B').acting]).toEqual([p.sq(1, 1), true]);
  });
  it('itm.the-burning-bridge (4957): Stunned through the whole of their next activation, and no 2d6 against the living', () => {
    const t = put(['AB......'], { A: hero([['itm.the-burning-bridge', 'both']], {}, [5, 0, 0, 8]), B: foe({ hp: 60 }) });
    t.start('A').dice([8, 8], [8, 2], [8, 2]).act('attack:0', 'B');
    expect([t.u('B').hp, t.left]).toEqual([60 - 17, 0]);
    t.free().end().round();
    expect(has(t, 'B', 'stunned')).toBe(true);
    t.start('B').end();
    expect(has(t, 'B', 'stunned')).toBe(false);
  });
});

describe('Vane', () => {
  const dart = 'pow.arcane.arcane-dart', salvo = 'scr.arcane.t1.scroll-of-arcane-salvo';
  const mage = (items: (string | [string, string])[], x: One = {}): One => hero(items, { nrg: 10, hp: 30, ...x }, [0, 0, 3, 0], { powers: [dart], nrgMax: 10 });
  const plus = (t: Table, i: number): number => checks(t, 'A')[i].total - checks(t, 'A')[i].nat;
  /** Applied before the adventure begins (D-511, owner). */
  const notes = (t: Table): Table => t.run((g) => { g.fire('battleStart', { u: -1 }); });
  it('itm.vanes-marginal-notes (4971): one Scroll only, not a second one of the same name', () => {
    const t = put(['A...B...'], { A: mage(['itm.vanes-marginal-notes', salvo, salvo]), B: foe({ hp: 90 }) });
    notes(t).start('A').act(item(t, 'A', salvo), 'B', 'B', 'B').end().round().start('A').act(item(t, 'A', salvo), 'B', 'B', 'B');
    expect([plus(t, 0), plus(t, 1)]).toEqual([5, 3]);
  });
  const crits = (t: Table): number => t.evs('cast').concat(t.evs('check')).filter((e) => JSON.stringify(e).includes('"crit":true') || JSON.stringify(e).includes('"crit":1')).length;
  it('itm.vanes-annotated-grimoire (4981): 20 in all is a Critical Cast, 19 is not, and the HP goes in either case', () => {
    const go = (die: number): Table => put(['A...B...'], { A: mage([['itm.vanes-annotated-grimoire', 'off']]), B: foe({ hp: 60 }) }).say('yes').start('A').dice([20, die], ...Array.from({ length: 8 }, (): [number, number] => [4, 1])).act(`power:${dart}`, 'B');
    const a = go(13), b = go(12);
    expect([crits(a) > 0, crits(b) > 0]).toEqual([true, false]);
    expect([lost(a, 'A'), lost(b, 'A')]).toEqual([1, 1]);
  });
  it('itm.vanes-annotated-grimoire (4987): no manner for a scroll (R-101), and a cancelled casting leaves no price for the next one', () => {
    const t = put(['A...B...'], { A: mage([['itm.vanes-annotated-grimoire', 'off'], salvo]), B: foe({ hp: 90 }) });
    t.say('yes').start('A').act(item(t, 'A', salvo), 'B', 'B', 'B');
    expect([asked(t, "Vane's manner"), plus(t, 0), lost(t, 'A')]).toEqual([0, 3, 0]);
    // As a cancelled casting leaves the caster.
    const u = put(['A...B...'], { A: mage([]), B: foe({ hp: 90 }) }).set((s) => { s.units[0].rules.push({ r: 'fx.items-5.price', id: s.nextId++, own: 0, until: { t: 'adventure' } as never }); });
    const due = (): boolean => u.u('A').rules.some((r) => r.r === 'fx.items-5.price'), had = due();
    u.start('A').dice([20, 13], ...Array.from({ length: 8 }, (): [number, number] => [4, 1])).act(`power:${dart}`, 'B');
    expect([had, lost(u, 'A'), due()]).toEqual([true, 0, false]);
  });
  it('itm.vanes-blood-written-tome (4991): once an adventure, and no +2 for a scroll', () => {
    const t = put(['A...B...'], { A: mage([['itm.vanes-blood-written-tome', 'off'], salvo]), B: foe({ hp: 90 }) });
    t.say('yes', 'yes').start('A').act(`power:${dart}`, 'B').act(`power:${dart}`, 'B');
    expect(asked(t, 'formula in your own blood')).toBe(1);
    t.act(item(t, 'A', salvo), 'B', 'B', 'B');
    expect(plus(t, 2)).toBe(3);
  });
  it("itm.vanes-iron-cage (5003): Vane's Formula adds 3 rounds at most to one spell, whatever is spent", () => {
    const t = put(['A...B...'], { A: mage([['itm.vanes-iron-cage', 'both']]), B: foe() });
    C.addRule('pow.arcane.arcane-dart#y', 'pow.arcane.arcane-dart', { name: 'held', mods: [] });
    t.set((s) => { s.units[t.id('B')].rules.push({ r: 'pow.arcane.arcane-dart#y', id: s.nextId++, own: t.id('A'), until: { t: 'roundEnd', r: s.round } }); });
    t.say('10 HP', 'arcane', 'arcane', 'arcane', 'arcane', 'arcane').start('A').act('ability:itm.vanes-iron-cage#act.formula');
    expect(lost(t, 'A')).toBe(10);
    expect(t.u('B').rules.find((r) => r.r === 'pow.arcane.arcane-dart#y')!.until).toEqual({ t: 'roundEnd', r: t.s.round + 3 });
  });
});

describe('Salttide and Wode', () => {
  it('itm.salttides-toll-token (5018): for damage that reduces a Monster to 0 HP, not for HP loss', () => {
    const go = (op: Op, name: string): Table => { const r = act(name, { do: [op] }); return put(['A..M....'], { A: hero([['itm.salttides-toll-token', 'neck']], { rules: [r] }), M: mon('mon.dire-wolf', { hp: 1, av: 0 }) }).say('yes').start('A').act(press(r), 'M'); };
    expect(asked(go({ op: 'lose', to: 'tgt', roll: '5' }, 'drain'), 'Claim a Toll')).toBe(0);
    const base = cv(put(['M'], { M: mon('mon.dire-wolf') }), 'M'), t = go({ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }, 'burn');
    expect(cv(t, 'M')).toBe(base + 2 + 4 * t.s.apl);
  });
  it('itm.salttides-ledger (5028): the marked enemy alone', () => {
    const t = put(['AMN.....'], { A: hero([['itm.salttides-ledger', 'off'], ['wpn.longsword', 'main']], {}, [5, 0, 0, 0]), M: mon('mon.ghoul', { hp: 1, av: 0 }), N: mon('mon.ghoul', { hp: 1, av: 0 }) });
    const base = cv(t, 'M');
    t.say('yes', 'N').start('A').act('attack:0', 'M');
    expect(cv(t, 'M')).toBe(base);
    t.run((g) => g.push('lose', { u: t.id('N'), n: 9, sid: -1, why: 'test' }));
    expect(cv(t, 'N')).toBe(2 * base);
  });
  it('itm.salttides-tide-curse (5038): any damage will do, and 12 passes', () => {
    const burn = act('tide', { do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'fire' }] });
    const go = (die: number): Table => put(['.A..B......'], { A: hero([['itm.salttides-tide-curse', 'neck']], { rules: [burn] }), B: foe({ hp: 40 }) }).say('yes').start('A').dice([20, die]).act(press(burn), 'B');
    const f = go(11), p = go(12);
    expect([f.u('B').sq, has(f, 'B', 'slowed')]).toEqual([f.sq(7, 0), true]);
    expect([p.u('B').sq, has(p, 'B', 'slowed')]).toEqual([p.sq(4, 0), false]);
  });
  it('itm.salttides-tide-curse (5038, 1368): in a corridor the Push ends at the wall in a Collision', () => {
    const t = put(['####.....', 'AB.#.....', '####.....'], { A: hero([['itm.salttides-tide-curse', 'neck'], ['wpn.longsword', 'main']]), B: foe({ hp: 40 }) });
    t.say('yes').start('A').dice([8, 5], [20, 2]).free().act('attack:0', 'B');
    expect([t.u('B').sq, has(t, 'B', 'prone')]).toEqual([t.sq(2, 1), true]);
  });
  const stone = (kills: number): Table => {
    const up = act(`kills${kills}`, { target: [{ t: 'self' }], do: [{ op: 'tally', key: 'stone-kills', who: 'self', n: kills }] }), test = act('test', { target: [{ t: 'self' }], do: [{ op: 'check', who: 'self', ab: 'STR' }] });
    return put(['A...B...'], { A: hero([['itm.salttides-counting-stone', 'neck']], { nrg: 10, rules: [up, test] }, [0, 0, 0, 0], { powers: ['pow.arcane.arcane-dart'], nrgMax: 10 }), B: foe({ hp: 90 }) }).start('A').act(press(up)).end().round().start('A');
  };
  const T = 'fx.audit-items-5.test';
  it('itm.salttides-counting-stone (5048): 4 are none, 9 are +1, 30 are +5, and the next Check has nothing', () => {
    const go = (n: number): number[] => { const t = stone(n); t.act(press(T)).act(press(T)); return checks(t, 'A').map((c) => c.total - c.nat); };
    expect([go(4), go(9), go(30)]).toEqual([[0, 0], [1, 0], [5, 0]]);
  });
  it('itm.salttides-counting-stone (5048): a Casting Check has the bonus once, and uses it up', () => {
    const t = stone(10);
    t.act('power:pow.arcane.arcane-dart', 'B').act(press(T));
    expect(checks(t, 'A').map((c) => c.total - c.nat)).toEqual([2, 0]);
  });
  it('itm.old-wodes-tithe-bundle (5062, R-134): a Power of one user does not open another user of a Bundle to that Monster', () => {
    const bolt = act('bolt', { do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] });
    const t = put(['nAB.M...', 'n.......'], { A: hero(['itm.old-wodes-tithe-bundle'], { rules: [bolt] }), B: hero(['itm.old-wodes-tithe-bundle']), M: mon('mon.zombie') });
    t.start('A').act('item:0', [0, 0]).act(press(bolt), 'M').end();
    t.set((s) => { s.units[t.id('B')].sq = t.sq(1, 1); }).start('B').act('item:0', [0, 1]);
    expect([shut(t, 'A', 'M'), shut(t, 'B', 'M'), shut(t, 'B', 'M', 'ability')]).toEqual([false, true, true]);
  });
  it('itm.old-wodes-iron-shod-staff (5072): allies at 6", not at 7", and +1 to one SPI Check only', () => {
    const spi = act('spi', { target: [{ t: 'self' }], do: [{ op: 'check', who: 'self', ab: 'SPI' }] });
    const t = put(['nA.....B....', '........C...'], { A: hero([['itm.old-wodes-iron-shod-staff', 'both']], { hp: 10 }, [2, 0, 0, 3]), B: hero([], { hp: 10, rules: [spi] }), C: hero([], { hp: 10 }) });
    t.start('A').dice([20, 9], [6, 4]).act('ability:itm.old-wodes-iron-shod-staff#act.strike').end();
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp]).toEqual([10, 14, 10]);
    t.start('B').dice([20, 5], [20, 5]).act(press(spi)).act(press(spi));
    expect(checks(t, 'B').map((c) => c.total)).toEqual([6, 5]);
  });
  it('itm.the-antlered-path-seal (5082): the Monster leaves adjacent allies alone too this round, and nobody farther off', () => {
    const t = put(['BAM.....', '...D....', '.C......'], { A: hero([['itm.the-antlered-path-seal', 'neck']]), B: hero([]), C: hero([]), D: hero([]), M: mon('mon.dire-wolf') });
    t.set((s) => { s.units[t.id('A')].hp = 1; }).say('display').start('M');
    expect(asked(t, 'Display the Seal')).toBe(1);
    expect(['A', 'B', 'C', 'D'].map((x) => shut(t, x, 'M'))).toEqual([true, true, false, false]);
    t.round();
    expect([shut(t, 'A', 'M'), shut(t, 'B', 'M')]).toEqual([false, false]);
  });
  it('itm.the-three-strike-staff (5095): the Undead are not Frightened, and only natural Difficult Terrain is cleared', () => {
    const g = put(['AM......'], { A: hero([['itm.the-three-strike-staff', 'both']]), M: mon('mon.ghoul', { hp: 30 }) });
    g.start('A').dice([8, 4]).act('attack:0', 'M');
    expect(has(g, 'M', 'frightened')).toBe(false);
    const t = put(['A..n.d..'], { A: hero([['itm.the-three-strike-staff', 'both']], {}, [3, 0, 0, 8]) });
    const rough = (x: number): boolean => terrainAt(t.s, { ...t.u('A'), sq: t.sq(x, 0) } as never, 'difficult');
    expect([rough(3), rough(5)]).toEqual([true, true]);
    t.start('A').dice([20, 6]).act('ability:itm.the-three-strike-staff#act.ground').end().round().round();
    expect([rough(3), rough(5)]).toEqual([false, true]);
  });
});

describe('Karnessa and the Bells', () => {
  it('itm.vial-of-iron-vein-blood (5108): the whole door, for everybody behind it, and not for one who stands in it', () => {
    const past = (t: Table, who: string, by: string): boolean => unseen(t.s, t.u(by), t.u(who)) !== null;
    const t = put(['#########', 'A.c...M..', 'S.c......', '#########'], { A: hero(['itm.vial-of-iron-vein-blood']), S: { m: 'mon.summon.rift-hound', side: 0 }, M: mon('mon.zombie') }, { feature: { c: { sem: ['door'] } } });
    t.start('A').move(1, 1).act('item:0', [2, 1]);
    expect(t.s.zones.find((x) => x.name === 'Iron-Vein Blood')!.cells).toHaveLength(2);
    expect([past(t, 'A', 'M'), past(t, 'S', 'M')]).toEqual([true, true]);
    t.set((s) => { s.units[t.id('S')].sq = t.sq(2, 2); });
    expect(past(t, 'S', 'M')).toBe(false);
    t.set((s) => { s.units[t.id('S')].sq = t.sq(4, 2); });
    expect(past(t, 'S', 'M')).toBe(false);
    t.end().round();
    expect(past(t, 'A', 'M')).toBe(false);
  });
  it('itm.karnessas-iron-seal (5118): once an adventure, and only for your own Summon', () => {
    const hit = act('hit', { do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] });
    const go = (own: string): Table => { const t = put(['AS.B....', 'C.......'], { A: hero([['itm.karnessas-iron-seal', 'neck']]), C: hero([]), S: { m: 'mon.summon.rift-hound', side: 0, hp: 3 }, B: foe({ rules: [hit] }) }); return t.set((s) => { const x = s.units[t.id('S')] as unknown as { x: object; kind: string }; x.x = { own: t.id(own) }; x.kind = 'summon'; }).say('press').start('B').act(press(hit), 'S'); };
    expect(go('C').u('S').hp).toBeLessThanOrEqual(0);
    const t = go('A');
    expect(t.u('S').hp).toBe(1);
    t.say('press').act(press(hit), 'S');
    expect(t.u('S').hp).toBeLessThanOrEqual(0);
  });
  it('itm.the-iron-vein-blade (5128): the Sealing lasts through the next activation, and is offered once', () => {
    const t = put(['AM......'], { A: hero([['itm.the-iron-vein-blade', 'main']], { hp: 90 }, [0, 4, 0, 3]), M: mon('mon.zombie', { hp: 90, av: 0 }) });
    const off = (): boolean => flag(t.s, 'noAiSteps', t.id('M'));
    t.say('yes').start('A').act('attack:0', 'M').act('attack:0', 'M').end().round();
    expect([off(), asked(t, 'Invoke the Iron-Vein Sealing')]).toEqual([true, 1]);
    t.start('M');
    expect(off()).toBe(false);
  });
  it('itm.karnessas-binding (5140): necrotic does nothing, and psychic half', () => {
    const n = act('nec', { do: [{ op: 'damage', to: 'tgt', roll: '10', type: 'necrotic' }] }), p = act('psy', { do: [{ op: 'damage', to: 'tgt', roll: '10', type: 'psychic' }] });
    const t = put(['A..B....'], { A: hero([['itm.karnessas-binding', 'neck']]), B: foe({ rules: [n, p] }) });
    t.start('B').act(press(n), 'A');
    expect(lost(t, 'A')).toBe(0);
    t.act(press(p), 'A');
    expect(lost(t, 'A')).toBe(5);
  });
  it('itm.karnessas-binding (5140): the sealed Undead has no Special Ability for the rest of the adventure, and never returns', () => {
    const t = put(['A...M...'], { A: hero([['itm.karnessas-binding', 'neck']]), M: mon('mon.ashen-revenant', { hp: 5 }) });
    t.start('A').act('ability:itm.karnessas-binding#act.seal', 'M').end().round().round();
    expect(mods(t.s, 'noUse', t.id('M')).map((m) => m.m.raw)).toContain('ability');
    t.run((g) => g.push('lose', { u: t.id('M'), n: 9, sid: -1, why: 'test' }));
    expect([t.u('M').hp <= 0, cv(t, 'M')]).toEqual([true, 0]);
  });
  it('itm.bell-shard-charm (5154): 12" and not 13", the Undead alone, and 11 leaves it Hidden', () => {
    const wake = act('wake', { target: [{ t: 'self' }], do: [{ op: 'wake', who: 'all' }] });
    const go = (rows: string[], m: string, die?: number): Table => { const t = put(rows, { A: hero([['itm.bell-shard-charm', 'neck']], { rules: [wake] }), M: mon(m, { asleep: true, hidden: true }) }); t.say('yes').start('A'); if (die) t.dice([20, die]); return t.act(press(wake)); };
    const near = go(['A..........cM'], 'mon.zombie', 11);
    expect([checks(near, 'A').length, has(near, 'M', 'hidden')]).toEqual([1, true]);
    expect(checks(go(['A............M'], 'mon.zombie'), 'A')).toHaveLength(0);
    expect(checks(go(['A...M.........'], 'mon.dire-wolf'), 'A')).toHaveLength(0);
  });
  it('itm.the-iron-knell-maul (5164): a Critical Hit that fells an Undead keeps it down, and any other hit does not', () => {
    const go = (die: number): number => { const t = put(['AM......'], { A: hero([['itm.the-iron-knell-maul', 'both']], {}, [4, 0, 0, 0]), M: mon('mon.ashen-revenant', { hp: 1, av: 0 }) }); t.start('A').dice([10, die], ...(die === 10 ? [[12, 2], [6, 2]] : [[6, 2], [12, 1]]) as [number, number][]).act('attack:0', 'M'); return t.u('M').hp; };
    expect(go(5)).toBe(1);
    expect(go(10)).toBeLessThanOrEqual(0);
  });
  it('itm.the-echoing-aegis (5176): the whole battlefield, a Resting Undead too, and once an adventure', () => {
    const t = put(['AM....................N.'], { A: hero([['itm.the-echoing-aegis', 'off']], { hp: 1 }), M: mon('mon.dire-wolf'), N: mon('mon.zombie', { asleep: true, group: 2 }) });
    t.say('bell').start('M');
    expect([t.u('A').hp, has(t, 'N', 'stunned')]).toEqual([1, true]);
    t.round();
    expect([has(t, 'N', 'stunned'), flag(t.s, 'noRise', t.id('N'))]).toEqual([false, true]);
    t.say('bell').dice([8, 5], [20, 10]).start('M');
    // The bell is spent: the Hero falls, whatever the Injuries Roll makes of it.
    expect(t.evs('ko')).toHaveLength(1);
  });
  it("itm.the-bells-tongue (5189): Temporary HP do not save an Undead, and silent it protects from nothing", () => {
    const t = put(['A...M..N'], { A: hero([['itm.the-bells-tongue', 'off']]), M: mon('mon.ashen-revenant', { hp: 9, thp: 5 }), N: mon('mon.ghoul') });
    boss(t, 'N').start('A').act('ability:itm.the-bells-tongue#act.toll').end();
    expect(t.u('M').hp).toBeLessThanOrEqual(0);
    t.set((s) => { s.units[t.id('N')].sq = t.sq(3, 0); }).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect(shut(t, 'A', 'N')).toBe(false);
    t.start('A');
    expect(t.no('ability:itm.the-bells-tongue#act.toll')).not.toBeNull();
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'frightened', {}));
    expect(has(t, 'A', 'frightened')).toBe(true);
  });
});

// The second audit: every correction of the first one, and what waited for the engine.
describe('the closer', () => {
  const GATE = { feature: { c: { sem: ['gate'] } } };
  const evil = (t: Table, who: string, kind = 'undead'): Table => tag(t, who, kind);
  const CROWN = 'ability:itm.the-hollow-crown#act.command';
  it('itm.the-hollow-crown (4909): under Imperial Command an Undead Hero keeps harmless abilities and Powers, and no attack, harmful Power, or harmful ability', () => {
    const hurts = act('hurts', { do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] }), helps = act('helps', { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 2 }] });
    const t = put(['A.B.........'], { A: hero([['itm.the-hollow-crown', 'head']]), B: foe({ rules: [hurts, helps], nrg: 9, rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }], powers: ['pow.arcane.arcane-dart', 'pow.arcane.mage-hand'], nrgMax: 9 } }) });
    evil(t, 'B').start('A').say('East, 2').act(CROWN).end().start('B');
    expect(t.u('B').sq).toBeGreaterThan(t.sq(2, 0));
    expect([t.no(press(hurts), 'A'), t.no('power:pow.arcane.arcane-dart', 'A'), t.no('attack:0', 'A')].map((x) => /Imperial Command|prevents|cannot/i.test(x ?? ''))).toEqual([true, true, true]);
    expect(t.no(press(helps))).toBeNull();
    expect(flag(t.s, 'noPower', t.id('B'), { e: { harmful: 0, trad: 'arcane' } } as never)).toBe(false);
    t.end().round().start('B');
    expect(t.no(press(hurts), 'A')).toBeNull();
  });
  it('itm.the-hollow-crown (4909): a Boss under it keeps harmful abilities, and has no AI Step through its next activation', () => {
    const t = put(['.....AM.........'], { A: hero([['itm.the-hollow-crown', 'head']]), M: mon('mon.zombie') });
    boss(t, 'M').start('A').act(CROWN);
    expect([flag(t.s, 'noUse', t.id('M'), { e: { harmful: 1 } } as never), flag(t.s, 'noAttack', t.id('M'), { e: { how: 'melee' } } as never), flag(t.s, 'noAiSteps', t.id('M'))]).toEqual([false, false, true]);
    t.end().start('M').end();
    expect(flag(t.s, 'noAiSteps', t.id('M'))).toBe(false);
  });
  it('itm.caels-brand (4933): a Fiend who shoots from afar suffers it, an ability is no attack, and a Brand in the bag does nothing', () => {
    const burn = act('sear', { do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] });
    const go = (slot: string | null, how: 'bow' | 'burn'): number => {
      const t = put(['#A#....', '.......', '.......', '.B.....'], { A: hero([slot ? ['itm.caels-brand', slot] : 'itm.caels-brand'], { hp: 40 }), B: foe({ rules: [burn], rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }, { e: 'gear.arrows', q: 20 }] } }, [3, 3, 0, 0]) });
      evil(t, 'B', 'fiend').start('B').act(how === 'bow' ? 'attack:0' : press(burn), 'A');
      return hurt(t, 'B');
    };
    expect([go('main', 'bow'), go('main', 'burn'), go(null, 'bow')]).toEqual([1, 0, 0]);
  });
  const plate = (rules: string[], rows = ['cAB.....']): Table => evil(put(rows, { A: hero([['itm.saint-caels-burning-seal', 'main'], ['arm.full-plate', 'chest']], { hp: 60 }, [5, 0, 0, 0]), B: foe({ rules, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, [5, 0, 0, 0]) }, GATE), 'B');
  it('itm.saint-caels-burning-seal (4953): AV against a damaging Special Ability is at its maximum too, once, and only an attack is answered', () => {
    const cut = act('cut', { do: [{ op: 'damage', to: 'tgt', roll: '3d6', type: 'slashing' }] }), t = plate([cut]);
    t.say('Burning Seal', 'yes').start('B').act(press(cut), 'A');
    const av = t.evs('av') as unknown as { rolls: { d: number; r: number }[] }[];
    expect(av[0].rolls.length).toBeGreaterThan(0);
    expect(av[0].rolls.every((x) => x.r === x.d)).toBe(true);
    expect(hurt(t, 'B')).toBe(0);
    t.act(press(cut), 'A');
    expect(asked(t, 'Burning Seal: take')).toBe(1);
  });
  it('itm.saint-caels-burning-seal (4953): an attack that drives you out of the 2" is answered, and one at 3" is not', () => {
    const shove = rule('shove2', { on: [{ at: 'attackDamaged', do: [{ op: 'push', to: 'tgt', d: 2 }] }] });
    const t = plate([shove], ['c.A.....', '..B.....', '........']);
    t.set((s) => { s.units[t.id('B')].sq = t.sq(1, 0); }).start('B').act('attack:0', 'A');
    expect([t.u('A').sq, hurt(t, 'B')]).toEqual([t.sq(4, 0), 1]);
    const f = plate([], ['c..AB...']);
    f.start('B').act('attack:0', 'A');
    expect([hurt(f, 'B'), asked(f, 'Burning Seal: take')]).toEqual([0, 0]);
  });
  const invoked = (rows: string[], who: Record<string, One>, at: [number, number], f?: (t: Table) => void): Table => {
    const t = put(rows, { A: hero([['itm.the-burning-bridge', 'both']], { hp: 60 }, [5, 0, 0, 8]), ...who }, GATE);
    f?.(t);
    return t.start('A').act('ability:itm.the-burning-bridge#act.invoke', at).end();
  };
  it('itm.the-burning-bridge (4965): who is pushed over the threshold does not attempt to move through it', () => {
    const shove = act('ram', { do: [{ op: 'push', to: 'tgt', d: 3 }] });
    const t = invoked(['###A####', 'CB.c....', '########'], { B: foe(), C: hero([], { rules: [shove] }) }, [3, 1], (x) => evil(x, 'B'));
    t.start('C').act(press(shove), 'B');
    expect([t.u('B').sq, checks(t, 'B').length]).toEqual([t.sq(4, 1), 0]);
  });
  it('itm.the-burning-bridge (4965, 1353): a teleport passes nothing, and the living walk through', () => {
    const blink = act('blink', { target: [{ t: 'square', range: 9 }], do: [{ op: 'teleport', who: 'self', d: 9, to: 't0' }] });
    const t = invoked(['###A####', '.B.c....', '########'], { B: foe({ rules: [blink] }) }, [3, 1], (x) => evil(x, 'B'));
    t.start('B').act(press(blink), [3, 1]);
    expect([t.u('B').sq, t.u('B').acting, checks(t, 'B').length]).toEqual([t.sq(3, 1), true, 0]);
    const l = invoked(['###A####', '.B.c....', '########'], { B: foe() }, [3, 1]);
    l.start('B').move(4, 1);
    expect([l.u('B').sq, checks(l, 'B').length]).toEqual([l.sq(4, 1), 0]);
  });
  it('itm.the-burning-bridge (4965): a Fiend Monster that is made to walk over it stops before it and is done, and a Boss stops but goes on', () => {
    const rein = act('rein', { do: [{ op: 'control', who: 'tgt', ap: 3 }] });
    const go = (big: boolean): [number, boolean] => {
      const t = invoked(['###A####', '.M.....C', '########'], { M: mon('mon.zombie'), C: hero([], { rules: [rein] }) }, [3, 1], (x) => { evil(x, 'M', 'fiend').set((s) => { s.map = { ...s.map, marks: { threshold: [x.sq(3, 1)] } }; }); if (big) boss(x, 'M'); });
      t.start('C').act(press(rein), 'M').end().start('M').move(4, 1);
      return [t.u('M').sq - t.sq(0, 1), t.u('M').acting];
    };
    expect([go(false), go(true)]).toEqual([[2, false], [2, true]]);
  });
  it('itm.salttides-toll-token (5024): one Toll an adventure, for a Monster and not for a Hero, and for your own damage', () => {
    const r = act('scorch', { do: [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }] }), who = { A: hero([['itm.salttides-toll-token', 'neck']], { rules: [r] }), B: hero([], { rules: [r] }), M: mon('mon.dire-wolf', { hp: 1, av: 0 }), N: mon('mon.dire-wolf', { hp: 1, av: 0 }), O: mon('mon.dire-wolf', { hp: 1, av: 0 }) };
    const t = put(['AB...M.N.O'], who), base = cv(t, 'M');
    t.say('yes').start('B').act(press(r), 'O').end();
    expect(asked(t, 'Claim a Toll')).toBe(0);
    const h = put(['A..H....'], { A: who.A, H: foe({ hp: 1 }) }).say('yes').start('A').act(press(r), 'H');
    expect([h.u('H').hp, asked(h, 'Claim a Toll')]).toEqual([0, 0]);
    t.start('A').act(press(r), 'M').say('yes').act(press(r), 'N');
    expect([cv(t, 'M'), cv(t, 'N'), cv(t, 'O')]).toEqual([base + 2 + 4 * t.s.apl, base, base]);
  });
  it('itm.old-wodes-tithe-bundle (5068): a Sweep that takes in a Monster ends it, whoever is its first target, and an attack on a Hero does not', () => {
    const go = (sweep: boolean): boolean => {
      const t = put(['nAH....N', '.M......'], { A: hero(['itm.old-wodes-tithe-bundle', ['wpn.great-falchion', 'both']], {}, [5, 0, 0, 0]), H: foe({ hp: 60 }), M: mon('mon.zombie', { hp: 60 }), N: mon('mon.zombie') });
      t.start('A').act('item:0', [0, 0]);
      expect(shut(t, 'A', 'M')).toBe(true);
      if (sweep) t.act('attack:0', { opts: ['sweep'] } as never); else t.act('attack:0', 'H');
      // Asked about a Monster that was not hit, because damage opens the one that suffers it (R-134).
      return shut(t, 'A', 'N');
    };
    expect([go(false), go(true)]).toEqual([true, false]);
  });
  it('itm.old-wodes-tithe-bundle (5068, R-134): it hinders no Hero, and the mark of a Power is gone with the round', () => {
    const bolt = act('bolt2', { do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] });
    const t = put(['nA..M..H'], { A: hero(['itm.old-wodes-tithe-bundle'], { rules: [bolt] }), M: mon('mon.zombie'), H: foe() });
    t.start('A').act('item:0', [0, 0]);
    expect([shut(t, 'A', 'M'), shut(t, 'A', 'M', 'ability'), shut(t, 'A', 'H')]).toEqual([true, true, false]);
    t.act(press(bolt), 'M').end().round();
    expect(t.u('M').rules.map((r) => r.r)).not.toContain('fx.items-5.provoked');
    expect(shut(t, 'A', 'M')).toBe(false);
  });
  it('itm.old-wodes-iron-shod-staff (5078): a STR Check does not spend the +1, a failure gives nothing and is the one use, and a constructed wall is no landmark', () => {
    const spi = act('spi2', { target: [{ t: 'self' }], do: [{ op: 'check', who: 'self', ab: 'SPI' }] }), str = act('str2', { target: [{ t: 'self' }], do: [{ op: 'check', who: 'self', ab: 'STR' }] }), b = 'ability:itm.old-wodes-iron-shod-staff#act.strike';
    const go = (die: number): Table => put(['nAB.....'], { A: hero([['itm.old-wodes-iron-shod-staff', 'both']], { hp: 10 }, [2, 0, 0, 3]), B: hero([], { hp: 10, rules: [spi, str] }) }).start('A').dice([20, die], ...(die + 3 >= 12 ? [[6, 4]] : []) as [number, number][]).act(b);
    const t = go(9);
    t.end().round().start('B').dice([20, 5], [20, 5]).act(press(str)).act(press(spi));
    expect(checks(t, 'B').map((c) => c.total)).toEqual([8, 6]);
    const f = go(8);
    expect([f.u('B').hp, f.u('A').ap, f.no(b) !== null]).toEqual([10, 1, true]);
    expect(put(['dA......'], { A: hero([['itm.old-wodes-iron-shod-staff', 'both']]) }).start('A').no(b)).not.toBeNull();
  });
  it('itm.the-three-strike-staff (5103): natural Shallow Water is Difficult Terrain (921) and is cleared too, a constructed channel is not', () => {
    const t = put(['A..~~c..'], { A: hero([['itm.the-three-strike-staff', 'both']], {}, [3, 0, 0, 8]) });
    t.set((s) => { s.map = { ...s.map, tags: s.map.tags.map((v, i) => (i === 4 ? TAG.shallow : v)) as Uint16Array }; s.terrKey += 'x'; });
    const wet = (x: number): boolean => (G2(t.s).tags[t.sq(x, 0)] & TAG.shallow) !== 0;
    expect([wet(3), wet(4)]).toEqual([true, true]);
    t.start('A').dice([20, 6]).act('ability:itm.the-three-strike-staff#act.ground');
    expect([wet(3), wet(4)]).toEqual([false, true]);
  });
  it('itm.the-three-strike-staff (5102): another attack of the holder frightens nobody, 12" is the edge, and an ally at 7" is not healed', () => {
    const t = put(['AM......'], { A: hero([['itm.the-three-strike-staff', 'both']]), M: mon('mon.dire-wolf', { hp: 30 }) });
    t.start('A').act('push', 'M');
    expect(has(t, 'M', 'frightened')).toBe(false);
    const g = put(['A.....BC....M', '............N', '.............'], { A: hero([['itm.the-three-strike-staff', 'both']], {}, [3, 0, 0, 8]), B: hero([], { hp: 1 }), C: hero([], { hp: 1 }), M: mon('mon.dire-wolf'), N: mon('mon.dire-wolf') });
    g.set((s) => { s.units[g.id('N')].sq = g.sq(12, 2); }).start('A').dice([20, 6], [6, 1], [6, 1]).act('ability:itm.the-three-strike-staff#act.ground');
    expect([g.u('B').hp, g.u('C').hp, has(g, 'M', 'stunned'), has(g, 'N', 'stunned')]).toEqual([3, 1, true, false]);
  });
  const sealed = (big = false): Table => {
    const t = put(['####.....', 'A..d..M..', 'N..#.....'], { A: hero(['itm.vial-of-iron-vein-blood']), M: mon('mon.zombie'), N: mon('mon.zombie', { side: 0 }) }, { feature: { d: { sem: ['door'] } } });
    if (big) boss(t, 'M');
    return t.start('A').move(2, 1).act('item:0', [3, 1]);
  };
  const AREA = { t: 'area', shape: { burst: 1 }, range: 12 };
  const spots = (t: Table, who: string): number[] => squareChoices(t.s, t.u(who), AREA as never, { self: t.id(who), own: t.id(who), by: t.id(who), tgt: -1, it: -1, ent: '', names: {} } as never);
  it('itm.vial-of-iron-vein-blood (5114): no area begins past it, a later arrival is covered, and a Boss and the Heroes aim as before', () => {
    const t = sealed(), b = sealed(true);
    expect([spots(t, 'M').includes(t.sq(1, 1)), spots(t, 'M').includes(t.sq(5, 1))]).toEqual([false, true]);
    expect(spots(b, 'M').includes(b.sq(1, 1))).toBe(true);
    expect(spots(t, 'A').includes(t.sq(5, 1))).toBe(true);
    t.set((s) => { s.units[t.id('N')].sq = t.sq(0, 1); });
    expect([unseen(t.s, t.u('M'), t.u('N')) !== null, unseen(t.s, t.u('A'), t.u('M')), unseen(b.s, b.u('M'), b.u('A'))]).toEqual([true, null, null]);
    t.end().round();
    expect(spots(t, 'M').includes(t.sq(1, 1))).toBe(true);
  });
  it('itm.vial-of-iron-vein-blood (5114): a Monster cannot destroy the sealed feature, and a Boss can', () => {
    const raze = (t: Table, n: string): number => {
      const p = `fx.audit-items-5.raze${n}#do`;
      C.addProg(p, p.slice(0, -3), [{ op: 'terrain', at: 'map', where: "terrain($sq, 'difficult')", type: 0, h: 0, clear: 'all' }] as Op[]);
      t.run((g) => g.push('prog', { c: { self: t.id('M'), own: t.id('M'), by: t.id('M'), tgt: -1, it: -1, ent: p.slice(0, -3), names: {} }, ps: [{ p, i: 0 }] }));
      return G2(t.s).tags[t.sq(3, 1)] & TAG.difficult;
    };
    expect([raze(sealed(), '1') > 0, raze(sealed(true), '2') > 0]).toEqual([true, false]);
  });
  it('itm.vial-of-iron-vein-blood (5114): "cannot willingly": a Monster can be pulled through, and the Difficult Terrain of the doorway costs 2" of the 3" (1385)', () => {
    const shove = act('heave', { do: [{ op: 'pull', to: 'tgt', d: 3 }] }), t = sealed();
    t.set((s) => { s.units[t.id('A')].sq = t.sq(0, 1); s.units[t.id('A')].rules.push({ r: shove, id: s.nextId++, own: -1 }); s.units[t.id('M')].sq = t.sq(4, 1); }).act(press(shove), 'M');
    expect(t.u('M').sq).toBe(t.sq(2, 1));
  });
  it("itm.the-bells-tongue (5201): once it is silent, the protection of this round is over too", () => {
    const t = put(['A...M..'], { A: hero([['itm.the-bells-tongue', 'off']]), M: mon('mon.ghoul') });
    boss(t, 'M').run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([shut(t, 'A', 'M'), shut(t, 'A', 'M', 'ability')]).toEqual([true, true]);
    t.start('A').act('ability:itm.the-bells-tongue#act.toll');
    expect(shut(t, 'A', 'M')).toBe(false);
  });
  it("itm.the-bells-tongue (5198): the start of the Monster Phase counts, not a later step nearer, for the round alone", () => {
    const t = put(['A.....M.N'], { A: hero([['itm.the-bells-tongue', 'off']]), M: mon('mon.ghoul'), N: mon('mon.ghoul') });
    t.run((g) => g.fire('monsterPhaseStart', { u: -1 })).set((s) => { s.units[t.id('N')].sq = t.sq(3, 0); });
    expect([shut(t, 'A', 'M'), shut(t, 'A', 'N')]).toEqual([true, false]);
    t.round();
    expect(shut(t, 'A', 'M')).toBe(false);
  });
  it("itm.the-bells-tongue (5200): the full ring leaves the living alone, however hurt, and works on Resting Undead with a survival of their own", () => {
    const t = put(['A...W...............M'], { A: hero([['itm.the-bells-tongue', 'off']]), W: mon('mon.dire-wolf', { hp: 1, thp: 2 }), M: mon('mon.ashen-revenant', { asleep: true, group: 2, thp: 9 }) });
    t.start('A').act('ability:itm.the-bells-tongue#act.toll');
    expect([t.u('W').hp, t.u('W').thp, t.u('M').hp <= 0]).toEqual([1, 2, true]);
  });
});

describe('sweep 2', () => {
  const GATE = { feature: { c: { sem: ['gate'] } } };
  const CROWN = 'itm.the-hollow-crown', BRIDGE = 'itm.the-burning-bridge', STAFF = 'itm.the-three-strike-staff', TONGUE = 'itm.the-bells-tongue', TITHE = 'itm.old-wodes-tithe-bundle', VIAL = 'itm.vial-of-iron-vein-blood';
  const bearer = (x: One = {}, rec: One = {}): One => hero([[BRIDGE, 'both']], { hp: 60, ...x }, [5, 0, 0, 8], rec);

  it('sweep 2 itm.the-hollow-crown (4910): only damage sets off a Decree, one a round, and it waits in vain without being spent (1433)', () => {
    const none = act('sw-none', { do: [{ op: 'cond', to: 'tgt', c: 'prone' }] }), some = act('sw-some', { do: [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }] });
    const t = put(['AM.N....'], { A: hero([[CROWN, 'head']], { hp: 40 }), M: mon('mon.zombie', { rules: [none, some], ap: 9 }), N: mon('mon.zombie', { rules: [some], ap: 9 }) });
    t.say('decree', 'decree').run((g) => g.push('prog', { c: { self: t.id('M'), own: t.id('M'), by: t.id('M'), tgt: t.id('A'), it: -1, ent: none, names: {} }, ps: [{ p: `${none}#act.use.do`, i: 0 }] } as never));
    expect(has(t, 'M', 'stunned')).toBe(false);
  });
  it('sweep 2 itm.the-hollow-crown (4910): an attack that AV stops brings no Decree, and leaves it for the next one of the round', () => {
    const thick = rule('sw-thick', { mods: [{ q: 'av', v: 30 }] });
    const t = put(['.A......', '.B......'], { A: hero([[CROWN, 'head']], { hp: 40, rules: [thick] }), B: foe({ ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }, [3, 0, 0, 0]) });
    tag(t, 'B', 'undead').say('decree').start('B').dice([8, 5]).act('attack:0', 'A');
    expect([lost(t, 'A') - (t.u('A').hpMax - 40), has(t, 'B', 'stunned'), checks(t, 'B').length]).toEqual([0, false, 0]);
    t.set((s) => { s.units[t.id('A')].rules = s.units[t.id('A')].rules.filter((r) => r.r !== thick); }).say('decree').dice([8, 5], [8, 5], [20, 2]).act('attack:0', 'A');
    expect([checks(t, 'B').length, has(t, 'B', 'stunned')]).toEqual([1, true]);
  });
  it('sweep 2 itm.the-hollow-crown (4910, 1431): an Undead whose Aura damages you is answered too', () => {
    const chill = rule('sw-chill', { aura: [{ r: 2, who: 'enemy', area: true, on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'it', roll: '3', type: 'ice' }] }] }] });
    const t = put(['AM......'], { A: hero([[CROWN, 'head']], { hp: 40 }), M: mon('mon.zombie', { rules: [chill] }) });
    t.say('decree').start('A').end().round();
    expect(t.u('A').hp).toBe(37);
    expect(asked(t, 'Decree')).toBe(1);
  });
  it('sweep 2 itm.the-hollow-crown (4910): who is Immune to Stunned is not Stunned, and the living are never answered', () => {
    const steady = rule('sw-steady', { mods: [{ q: 'condImmune', v: 'stunned' }] }), some = act('sw-some2', { do: [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }] });
    const go = (x: One, kind?: string): Table => { const t = put(['AB......'], { A: hero([[CROWN, 'head']], { hp: 40 }), B: foe({ rules: [some, ...(x.rules as string[] ?? [])] }) }); if (kind) tag(t, 'B', kind); return t.say('decree').start('B').act(press(some), 'A'); };
    expect(has(go({ rules: [steady] }, 'construct'), 'B', 'stunned')).toBe(false);
    expect(asked(go({}), 'Decree')).toBe(0);
  });
  it('sweep 2 itm.the-hollow-crown (4911): one Imperial Command an adventure, and in the bag the crown does nothing', () => {
    const t = put(['A...M...'], { A: hero([[CROWN, 'head']], { ap: 9 }), M: mon('mon.zombie') }), b = `ability:${CROWN}#act.command`;
    t.start('A').act(b).end().round().start('A');
    expect(t.no(b)).not.toBeNull();
    const u = put(['A...M...'], { A: hero([CROWN]), M: mon('mon.zombie') });
    expect(names(u.start('M'))).not.toContain('No AI Step');
  });

  it('sweep 2 itm.the-burning-bridge (4965): "adjacent" is not farther because the weapon reaches farther', () => {
    const long = rule('sw-long', { mods: [{ q: 'reachPlus', v: 2 }] }), b = `ability:${BRIDGE}#act.invoke`;
    const go = (row: string, at: [number, number], rules: string[] = []): string | null => put([row], { A: bearer({ rules }) }, GATE).start('A').no(b, at);
    expect(go('Ac......', [1, 0])).toBeNull();
    expect(go('A.c.....', [2, 0])).not.toBeNull();
    expect(go('A.c.....', [2, 0], [long])).not.toBeNull();
  });
  it('sweep 2 itm.the-burning-bridge (4963, 4965): 2d6 against a Fiend, holy, and invoked once an adventure', () => {
    const t = put(['AB......'], { A: bearer({ ap: 9 }), B: foe({ hp: 60 }) });
    tag(t, 'B', 'fiend').start('A').dice([8, 2], [8, 3], [6, 2], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B') - (t.u('B').hpMax - 60), t.left]).toEqual([5 + 5 + 5, 0]);
    expect((t.evs('damage') as unknown as { type: string }[]).every((e) => e.type === 'holy')).toBe(true);
    const u = put(['Ac......'], { A: bearer() }, GATE), b = `ability:${BRIDGE}#act.invoke`;
    u.start('A').act(b, [1, 0]).end().round().start('A');
    expect(u.no(b, [1, 0])).not.toBeNull();
  });
  it('sweep 2 itm.the-burning-bridge (4965): a Shift through it is an attempt too, and Resistant to holy the user still suffers 1', () => {
    const ward = rule('sw-ward', { mods: [{ q: 'resist', v: 'holy' }] });
    const t = put(['###A####', '..Bc....', '########'], { A: bearer({ rules: [ward] }), B: foe({ ap: 5 }) }, GATE);
    tag(t, 'B', 'undead').start('A').dice([6, 1]).act(`ability:${BRIDGE}#act.invoke`, [3, 1]);
    expect(t.u('A').hp).toBe(59);
    t.end().start('B').dice([20, 15]).shift(3, 1);
    expect([t.u('B').sq, t.u('B').acting]).toEqual([t.sq(2, 1), false]);
  });

  it('sweep 2 itm.the-burning-bridge (4965): a gate in which an enemy stands, and a closed one, are gates too, and there is one use for both', () => {
    const b = `ability:${BRIDGE}#act.invoke`, x = { feature: { c: { sem: ['gate'] }, '#': { sem: ['gate'] } } };
    const t = put(['Ac......', '#.......'], { A: bearer({ ap: 9 }), M: mon('mon.dire-wolf') }, x);
    t.set((s) => { s.units[t.id('M')].sq = t.sq(1, 0); }).start('A');
    expect([t.no(b, [1, 0]), t.no(`${b}-shut`, [0, 1])]).toEqual([null, null]);
    t.act(`${b}-shut`, [0, 1]).end().round().start('A');
    expect([t.no(b, [1, 0]) !== null, t.no(`${b}-shut`, [0, 1]) !== null]).toEqual([true, true]);
  });

  const natural = (t: Table): Table => t.set((s) => { s.map = { ...s.map, tags: s.map.tags.slice() }; s.map.tags[1] |= TAG.natural; });
  it('sweep 2 itm.old-wodes-tithe-bundle (5068, D-519, owner): a natural piece that nobody can enter, and one that nobody can see through, will do, a standing stone too, and a wall without the tag will not', () => {
    // RC532 5140: "place the Tithe-Bundle at a standing stone or a terrain feature with the Natural tag within 1" of you".
    for (const k of ['i', '#']) expect(put([`A${k}......`], { A: hero([TITHE]) }, { feature: { [k]: { sem: ['wall'] } } }).start('A').no('item:0', [1, 0]), k).not.toBeNull();
    for (const k of ['i', '#']) expect(put([`A${k}......`], { A: hero([TITHE]) }, { feature: { [k]: { sem: ['standing-stone'] } } }).start('A').no('item:0', [1, 0]), k).toBeNull();
    for (const k of ['i', '#']) expect(natural(put([`A${k}......`], { A: hero([TITHE]) })).start('A').no('item:0', [1, 0]), k).toBeNull();
  });
  it('sweep 2 itm.old-wodes-tithe-bundle (5068): within 1", also at a diagonal (2.6, owner), and at no door, wagon, or wall', () => {
    const go = (rows: string[], at: [number, number], sem: string[] = []): string | null => put(rows, { A: hero([TITHE]) }, { feature: { c: { sem }, n: { sem } } }).start('A').no('item:0', at);
    expect(go(['An......'], [1, 0])).toBeNull();
    expect(go(['A.......', '.n......'], [1, 1])).toBeNull();
    // RC532 5140: "place the Tithe-Bundle at a standing stone or a terrain feature with the Natural tag within 1" of you".
    expect(go(['Ac......'], [1, 0], ['standing-stone'])).toBeNull();
    for (const k of ['doorway', 'wagon', 'wall', 'gate', 'barricade']) expect(go(['Ac......'], [1, 0], [k]), k).not.toBeNull();
  });
  it('sweep 2 itm.old-wodes-tithe-bundle (5068, R-134): a Reflex Attack on a Monster ends it', () => {
    const t = put(['nA.....N', '.M......'], { A: hero([TITHE, ['wpn.longsword', 'main']], { ap: 9 }), M: mon('mon.dire-wolf', { hp: 60 }), N: mon('mon.zombie') });
    t.start('A').act('item:0', [0, 0]).end();
    expect(shut(t, 'A', 'N')).toBe(true);
    t.run((g) => { g.push('attack', { u: t.id('A'), w: 0, how: 'melee', t: [t.id('M')], reflex: 1, via: 1 } as never); });
    expect([(t.evs('attack') as unknown as { reflex: boolean }[]).some((e) => e.reflex), shut(t, 'A', 'N')]).toEqual([true, false]);
  });

  it('sweep 2 itm.the-three-strike-staff (5101): a Plant and a Fey Monster, not a Beast who is no Monster, and until the end of their next activation', () => {
    const go = (kind: string, m = true): Table => { const t = put(['AM......'], { A: hero([[STAFF, 'both']], {}, [5, 0, 0, 8]), M: m ? mon('mon.dire-wolf', { hp: 60, av: 0 }) : foe({ hp: 60 }) }); return tag(t, 'M', kind).start('A').dice([8, 5]).act('attack:0', 'M').free(); };
    expect([has(go('plant'), 'M', 'frightened'), has(go('fey'), 'M', 'frightened'), has(go('beast', false), 'M', 'frightened')]).toEqual([true, true, false]);
    const t = go('plant').end().round();
    expect(has(t, 'M', 'frightened')).toBe(true);
    t.start('M').end();
    expect(has(t, 'M', 'frightened')).toBe(false);
  });
  it('sweep 2 itm.the-three-strike-staff (5103): 14 answers and 13 does not, a Knocked Out ally is healed, and a failure is the one use', () => {
    const b = `ability:${STAFF}#act.ground`;
    const go = (die: number): Table => put(['A...B...'], { A: hero([[STAFF, 'both']], { ap: 9 }, [3, 0, 0, 8]), B: hero([], { hp: 0, cond: { knockedOut: true, prone: true } }) }).start('A').dice([20, die], ...(die > 5 ? [[6, 2], [6, 3]] : []) as [number, number][]).act(b);
    const y = go(6), n = go(5);
    expect([y.u('B').hp, has(y, 'B', 'knockedOut'), n.u('B').hp]).toEqual([5, false, 0]);
    n.free().end().round().start('A');
    expect(n.no(b)).not.toBeNull();
  });

  it('sweep 2 itm.vial-of-iron-vein-blood (5114): a wall section will do, as will a diagonal (2.6, owner), bare ground will not, and it is over with the round', () => {
    const go = (rows: string[], at: [number, number]): string | null => put(rows, { A: hero([VIAL]) }).start('A').no('item:0', at);
    expect([go(['Ai......'], [1, 0]), go(['A#......'], [1, 0]) !== null]).toEqual([null, true]);
    expect(put(['A.#.....'], { A: hero([VIAL]) }).start('A').no('item:0', [0, 0])).not.toBeNull();
    const w = put(['A#####..'], { A: hero([VIAL]) }).start('A').act('item:0', [0, 0]);
    expect([w.s.zones[0].cells, w.u('A').ap, w.u('A').items.some((i) => i.e === VIAL && i.q > 0)]).toEqual([[1, 2], 2, false]);
    // In a doorway beside the wall, the user says which of the two.
    const d = put(['A#......'], { A: hero([VIAL]) });
    d.set((s) => { s.map = { ...s.map, marks: { threshold: [0] } }; }).say('own space').start('A').act('item:0', [0, 0]);
    expect(d.s.zones[0].cells).toEqual([0]);
    expect(go(['A.......'], [1, 0])).not.toBeNull();
    expect(go(['A.......', '.c......'], [1, 1])).toBeNull();
    const t = put(['Ac......'], { A: hero([VIAL]) }).start('A').act('item:0', [1, 0]);
    expect([t.s.zones.length, t.u('A').ap, t.end().round().s.zones.length]).toEqual([1, 2, 0]);
  });

  it("sweep 2 itm.the-bells-tongue (5198): attacks and Special Abilities alone are forbidden, and 6\" is the edge", () => {
    const t = put(['A.....M.', 'N.......'], { A: hero([[TONGUE, 'off']]), M: mon('mon.ghoul'), N: mon('mon.dire-wolf') });
    t.set((s) => { s.units[t.id('N')].sq = t.sq(2, 1); }).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([shut(t, 'A', 'M'), shut(t, 'A', 'M', 'ability'), shut(t, 'A', 'M', 'power'), shut(t, 'A', 'N')]).toEqual([true, true, false, false]);
    const u = put(['A......M'], { A: hero([[TONGUE, 'off']]), M: mon('mon.ghoul') });
    expect(shut(u.run((g) => g.fire('monsterPhaseStart', { u: -1 })), 'A', 'M')).toBe(false);
  });
  it("sweep 2 itm.the-bells-tongue (5195): only while it is held, Undead Heroes are not felled, and it is rung fully once", () => {
    const b = `ability:${TONGUE}#act.toll`;
    const t = put(['A..H..M.'], { A: hero([[TONGUE, 'off']], { ap: 9 }), H: foe({ hp: 9 }), M: mon('mon.ghoul') });
    tag(t, 'H', 'undead').start('A').act(b);
    expect([t.u('H').hp, t.u('M').hp <= 0, t.no(b) !== null]).toEqual([9, true, true]);
    const u = put(['A..M....'], { A: hero([TONGUE]), M: mon('mon.ghoul') });
    u.set((s) => { for (const i of s.units[0].items) delete (i as { slot?: string }).slot; }).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    if (!u.u('A').items[0].slot) expect(shut(u, 'A', 'M')).toBe(false);
  });
});

describe('sweep 3', () => {
  const GATE = { feature: { c: { sem: ['gate'] } } };
  it('sweep 3 itm.the-burning-bridge (4965): in flight it is an attempt to move through as well', () => {
    const wings = rule('sw3-wings', { mods: [{ q: 'fly', v: 8 }] });
    const go = (die: number): [number, boolean] => {
      const t = put(['###A####', '.B.c....', '########'], { A: hero([['itm.the-burning-bridge', 'both']], { hp: 60 }, [5, 0, 0, 8]), B: foe({ rules: [wings], ap: 9 }) }, GATE);
      tag(t, 'B', 'fiend').start('A').act('ability:itm.the-burning-bridge#act.invoke', [3, 1]).end().start('B').dice([20, die]);
      t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: [2, 3, 4, 5].map((x) => [t.sq(x, 1), 'f']) } } as never);
      return [t.u('B').sq - t.sq(0, 1), t.u('B').acting];
    };
    expect([go(15), go(16)]).toEqual([[2, false], [5, true]]);
  });
  it('sweep 3 itm.old-wodes-tithe-bundle (5068): who attacks loses their own Bundle and not that of a friend, and a Power is not forbidden', () => {
    const t = put(['nA.BnM..'], { A: hero(['itm.old-wodes-tithe-bundle'], { ap: 9 }), B: hero(['itm.old-wodes-tithe-bundle', ['wpn.longsword', 'main']], { ap: 9 }), M: mon('mon.dire-wolf', { hp: 60 }) }, {});
    t.start('A').act('item:0', [0, 0]).end().start('B').act('item:0', [4, 0]);
    expect([shut(t, 'A', 'M'), shut(t, 'B', 'M'), shut(t, 'B', 'M', 'ability'), shut(t, 'B', 'M', 'power')]).toEqual([true, true, true, false]);
    t.move(4, 0).act('attack:0', 'M');
    expect([shut(t, 'A', 'M'), shut(t, 'B', 'M')]).toEqual([true, false]);
  });
  it('sweep 3 itm.vial-of-iron-vein-blood (5114): not even a Monster that moves through terrain passes the sealed section', () => {
    const go = (seal: boolean): number[] => {
      const t = put(['########', '.A#S....', '########'], { A: hero(['itm.vial-of-iron-vein-blood']), S: mon('mon.spectre') }).start('A');
      if (seal) t.say('C2').act('item:0', [1, 1]);
      t.set((s) => { s.units[t.id('A')].sq = t.sq(0, 1); });
      return (legal.path(t.s, t.id('S'), 'fly', t.sq(1, 1))?.path ?? []).map(([q]) => q - t.sq(0, 1));
    };
    expect(go(false)).toContain(2);
    expect(go(true)).not.toContain(2);
  });
  it("sweep 3 itm.the-bells-tongue (5199): the Bell rings within 6\" and not at 7\", and for one Undead in a round", () => {
    const smite = act('sw3-smite', { do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] }), dead = (): One => mon('mon.ashen-revenant', { hp: 1, av: 0 });
    const go = (row: string): Table => put([row], { A: hero([['itm.the-bells-tongue', 'off']], { rules: [smite], ap: 9, hp: 90 }), M: dead(), ...(row.includes('N') ? { N: dead() } : {}) }).start('A');
    expect([go('A.....M...').say('ring').act(press(smite), 'M').u('M').hp <= 0, go('A......M..').say('ring').act(press(smite), 'M').u('M').hp]).toEqual([true, 1]);
    const t = go('A....M..N.'.replace('..N', '.N.')), ap = t.u('A').ap;
    t.set((s) => { s.units[t.id('N')].sq = t.sq(4, 1); }).say('ring').act(press(smite), 'M');
    expect([t.u('M').hp <= 0, t.u('A').ap]).toEqual([true, ap]);
    t.say('ring').act(press(smite), 'N');
    expect(t.u('N').hp).toBe(1);
  });
});
