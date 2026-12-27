import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table } from '../kit.ts';
import { TAG } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { unseen } from '../../src/engine/space.ts';
import type { ActSpec, Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('items-5'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
/** Where each item is worn or held: a Neck or Head item, a two-handed one, or one in a hand. Armour is worn, and the rest stays in the bag. */
const slotOf = (e: string): string | undefined => (/seal$|sigil|reliquary|token|tide-curse|counting-stone|binding|bell-shard/.test(e) && !/burning-seal/.test(e) ? 'neck' : e === 'itm.the-hollow-crown' ? 'head'
  : /claymore|burning-bridge|staff|knell|iron-cage/.test(e) ? 'both' : /aegis|ledger|grimoire|tome|writ|bells-tongue/.test(e) ? 'off' : e.startsWith('arm.') ? 'chest' : /^(scr\.|itm\.vial|itm\.vanes-marginal|itm\.old-wodes-tithe)/.test(e) ? undefined : 'main');
const hero = (l: string[], x: One = {}, ab: Abs = [3, 0, 0, 0], rec: One = {}): One => ({ plain: ab, rec: { items: l.map((e) => ({ e, q: 1, ...(slotOf(e) ? { slot: slotOf(e) } : {}) })), ...rec }, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, side: 1, ...x });
const mon = (m: string, x: One = {}): One => ({ m, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.items-5.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
const act = (name: string, x: Partial<ActSpec> & { do: Op[] }): string => rule(name, { acts: [{ id: 'use', name, cost: {}, target: [{ t: 'unit', who: 'any', range: 30 }], ...x }] });
const press = (r: string): string => `ability:${r}#act.use`;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const mcv = (t: Table): number => (t.u('M') as unknown as { mon: { cv: number } }).mon.cv;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const rules = (t: Table, who: string): string[] => t.u(who).rules.map((r) => C.rules.get(r.r)?.name ?? r.r);
const asked = (t: Table, what: string): boolean => t.asked.some((q) => JSON.stringify(q).includes(what));
type Rolled = { u: number; adv: string[]; dis: string[]; total: number; nat: number };
const checks = (t: Table, who: string): Rolled[] => (t.evs('check') as unknown as Rolled[]).filter((e) => e.u === t.id(who));
const q = (t: Table, key: string, who: string, x: One = {}): boolean => flag(t.s, key as never, t.id(who), x as never);
const sum = (t: Table, key: string, who: string, x: One = {}): number => mods(t.s, key as never, t.id(who), x as never).reduce((n, m) => n + Number(typeof m.m.raw === 'number' ? m.m.raw : 0), 0);

describe('Hollow Crown', () => {
  it('itm.hollow-crowns-seal (4872): negates an attack of a Construct, once, and ends their activation unless a Boss', () => {
    const t = put(['AM......'], { A: hero(['itm.hollow-crowns-seal']), M: mon('mon.stone-sentinel') });
    t.say('seal').start('M');
    expect(asked(t, 'Hold up the Seal')).toBe(true);
    expect(lost(t, 'A')).toBe(0);
    expect(t.u('M').acting).toBe(false);
    t.asked.length = 0;
    t.say('seal').round().start('M');
    expect(asked(t, 'Hold up the Seal')).toBe(false);
  });
  it('itm.hollow-crowns-seal (4872): not offered against an Undead Monster', () => {
    const t = put(['AM......'], { A: hero(['itm.hollow-crowns-seal']), M: mon('mon.zombie') });
    t.say('seal').start('M');
    expect(asked(t, 'Hold up the Seal')).toBe(false);
  });
  it('itm.hollow-crowns-seal (4872): Advantage on a Check against a Construct Special Ability only', () => {
    const zap = act('zap', { do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [] }] });
    const w = (tags: string[]): Rolled => {
      const t = put(['AB......'], { A: hero(['itm.hollow-crowns-seal']), B: foe({ rules: [zap] }) });
      t.set((s) => { (s.units[t.id('B')] as unknown as { tags: string[] }).tags = tags; }).start('B').act(press(zap), 'A');
      return checks(t, 'A')[0];
    };
    expect(w(['living']).adv).toEqual([]);
    expect(w(['construct']).adv).toHaveLength(1);
  });

  it('itm.hollow-crowns-sigil (4882): a Monster that has not acted does not activate this round, and cannot target you', () => {
    const t = put(['AM......'], { A: hero(['itm.hollow-crowns-sigil']), M: mon('mon.iron-golem') });
    t.start('A').act('ability:itm.hollow-crowns-sigil#act.display', 'M');
    expect(t.u('A').ap).toBe(2);
    expect(t.u('M').acted).toBe(true);
    expect(q(t, 'untargetable', 'A', { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } })).toBe(true);
    t.end().round();
    expect(t.u('M').acted).toBe(false);
    expect(q(t, 'untargetable', 'A', { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } })).toBe(false);
    t.start('A');
    expect(t.no('ability:itm.hollow-crowns-sigil#act.display', 'M')).not.toBeNull();
  });
  it('itm.hollow-crowns-sigil (4882): only an Ashlands Construct, and a Boss acts without AI Steps and strikes once with Disadvantage', () => {
    const u = put(['AM......'], { A: hero(['itm.hollow-crowns-sigil']), M: mon('mon.zombie') });
    u.start('A');
    expect(u.no('ability:itm.hollow-crowns-sigil#act.display', 'M')).not.toBeNull();
    const t = put(['AM......'], { A: hero(['itm.hollow-crowns-sigil']), M: mon('mon.iron-golem') });
    t.set((s) => { const m = s.units[t.id('M')] as unknown as { tags: string[] }; m.tags = [...m.tags, 'from:ashlands']; const b = s.units[t.id('M')] as unknown as { mon: { boss?: unknown } }; b.mon.boss = true; });
    const boss = flag(t.s, 'noAiSteps' as never, t.id('M'), {} as never);
    expect(boss).toBe(false);
    t.start('A').act('ability:itm.hollow-crowns-sigil#act.display', 'M');
    expect((t.evs('rule') as unknown as { name: string }[]).map((e) => e.name)).toEqual(expect.arrayContaining(['No AI Step', 'Faltering Blow']));
    // D-502, owner: a Boss may still target whoever shows it.
    expect((t.evs('rule') as unknown as { name: string }[]).map((e) => e.name)).not.toContain('Display of the Sigil');
    expect(t.u('M').acted).toBe(false);
  });
  it('itm.the-hollow-crowns-writ (4892): any Construct, 2 AP, no AI Step, and no attacks on you until your next activation', () => {
    const t = put(['AM......'], { A: hero(['itm.the-hollow-crowns-writ']), M: mon('mon.stone-sentinel') });
    t.start('A').act('ability:itm.the-hollow-crowns-writ#act.command', 'M');
    expect(t.u('A').ap).toBe(1);
    expect(q(t, 'noAiSteps', 'M')).toBe(true);
    const at = { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } };
    expect(q(t, 'untargetable', 'A', at)).toBe(true);
    t.end().round();
    expect(q(t, 'untargetable', 'A', at)).toBe(true);
    t.start('A');
    expect(q(t, 'untargetable', 'A', at)).toBe(false);
  });

  it('itm.the-hollow-crown (4902): -1 SPI, Resistant to necrotic, and an Undead starting within 6" loses AI Steps and strikes with Disadvantage', () => {
    const t = put(['A....M..'], { A: hero(['itm.the-hollow-crown']), M: mon('mon.zombie') });
    expect(sum(t, 'spi', 'A')).toBe(-1);
    expect(mods(t.s, 'resist', t.id('A')).map((m) => m.m.raw)).toContain('necrotic');
    t.start('M');
    const names = (x: Table): unknown[] => (x.evs('rule') as unknown as { name: string }[]).map((e) => e.name);
    expect(names(t)).toEqual(expect.arrayContaining(['No AI Step', 'Faltering Blow']));
    const far = put(['A.......M'], { A: hero(['itm.the-hollow-crown']), M: mon('mon.zombie') });
    far.start('M');
    expect(names(far)).not.toContain('No AI Step');
    const live = put(['A..M....'], { A: hero(['itm.the-hollow-crown']), M: mon('mon.dire-wolf') });
    live.start('M');
    expect(names(live)).not.toContain('No AI Step');
  });
  it('itm.the-hollow-crown (4902): Imperial Command drives non-Boss Undead away, and they cannot attack until the round ends', () => {
    const t = put(['.....AM.........'], { A: hero(['itm.the-hollow-crown']), M: mon('mon.zombie') });
    const before = t.u('M').sq;
    t.start('A').say('East, 2').act('ability:itm.the-hollow-crown#act.command');
    expect(t.u('A').ap).toBe(1);
    expect(t.u('M').sq).toBeGreaterThan(before);
    expect(q(t, 'noAttack', 'M', { e: { how: 'melee' } })).toBe(true);
    expect(rules(t, 'M')).toContain('Imperial Command');
    t.end().round();
    expect(q(t, 'noAttack', 'M', { e: { how: 'melee' } })).toBe(false);
  });
  it('itm.the-hollow-crown (4902): a Decree stuns the Monster that damages you, once per round', () => {
    const t = put(['AM......', 'N.......'], { A: hero(['itm.the-hollow-crown'], { hp: 40 }), M: mon('mon.zombie'), N: mon('mon.zombie') });
    t.say('decree').start('M');
    expect(lost({ u: () => ({ hpMax: 40, hp: t.u('A').hp }) } as never, 'A')).toBeGreaterThan(0);
    expect(has(t, 'M', 'stunned')).toBe(true);
    t.say('decree').start('N');
    expect(has(t, 'N', 'stunned')).toBe(false);
  });
});

describe('Kest and Cael', () => {
  it('itm.kests-iron-reliquary (4917): 2d8 necrotic and a SPI Check against 12, once', () => {
    const t = put(['AB......'], { A: hero(['itm.kests-iron-reliquary']), B: foe({}, [0, 0, 0, 0]) });
    t.start('A').dice([8, 3], [8, 4], [20, 11]).act('ability:itm.kests-iron-reliquary#act.open', 'B');
    expect(lost(t, 'B')).toBe(7);
    expect(has(t, 'B', 'frightened')).toBe(true);
    expect(t.u('A').ap).toBe(2);
    expect(t.no('ability:itm.kests-iron-reliquary#act.open', 'B')).not.toBeNull();
  });
  it('itm.kests-iron-reliquary (4917): 1 AP ends Cursed within 2", as often as you like', () => {
    const t = put(['A.B.....'], { A: hero(['itm.kests-iron-reliquary']), B: hero([], { cond: { cursed: true } }), C: foe() });
    t.start('A').act('ability:itm.kests-iron-reliquary#act.uncurse', 'B');
    expect(has(t, 'B', 'cursed')).toBe(false);
    expect(t.u('A').ap).toBe(2);
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'cursed', {})).act('ability:itm.kests-iron-reliquary#act.uncurse', 'A');
    expect(has(t, 'A', 'cursed')).toBe(false);
  });
  const brand = (rows: string[], m: string): Table => {
    const t = put(rows, { A: hero(['itm.caels-brand']), M: mon(m) });
    return t.start('M');
  };
  const holy = (t: Table): number => (t.evs('damage') as unknown as { u: number; type?: string; dtype?: string }[]).filter((e) => e.u === t.id('M')).length;
  it('itm.caels-brand (4927): an Undead attacker in a chokepoint suffers 1d4 holy', () => {
    expect(holy(brand(['#A#.....', '.M......'], 'mon.zombie'))).toBe(1);
  });
  it('itm.caels-brand (4927): not in the open, not with one wall, and not against a living attacker', () => {
    expect(holy(brand(['.A#.....', '.M......'], 'mon.zombie'))).toBe(0);
    expect(holy(brand(['#A#.....', '.M......'], 'mon.dire-wolf'))).toBe(0);
  });

  const vigil = (m: string): Table => put(['AM......'], { A: hero(['itm.caels-vigil-blade'], { hp: 60 }), M: mon(m, { hp: 60, av: 0 }) });
  const swing = (t: Table, extra: [number, number][] = []): number => {
    const was = t.u('M').hp, dis: [number, number][] = t.u('A').chain > 0 ? [[8, 3]] : [];
    t.dice([8, 3], ...dis, ...extra).act('attack:0', 'M');
    return was - t.u('M').hp;
  };
  it('itm.caels-vigil-blade (4937): nothing in the first activation, then 1d8 holy against Undead on the first attack alone', () => {
    const t = vigil('mon.zombie');
    t.start('A');
    expect(swing(t)).toBe(6);
    t.end().round().start('A');
    expect(swing(t, [[8, 5]])).toBe(11);
    expect(swing(t)).toBe(6);
  });
  it('itm.caels-vigil-blade (4937): 1d6 against others, and nothing after you moved', () => {
    const t = vigil('mon.dire-wolf');
    t.start('A').end().round().start('A');
    expect(swing(t, [[6, 4]])).toBe(10);
    t.end().round().start('A');
    t.move(0, 1).end().round().start('A');
    expect(swing(t)).toBe(6);
  });

  it('itm.saint-caels-burning-seal (4947): Undead that attack near a gate suffer 1d6 holy, and your AD count as their maximum once', () => {
    const t = table({ rows: ['cAM.....'], who: { A: hero(['itm.saint-caels-burning-seal', 'arm.leather']), M: mon('mon.zombie') }, feature: { c: { sem: ['gate'] } } } as never);
    t.say('yes').start('M');
    expect(asked(t, 'Burning Seal')).toBe(true);
    expect((t.evs('damage') as unknown as { u: number }[]).some((e) => e.u === t.id('M'))).toBe(true);
  });
  it('itm.saint-caels-burning-seal (4947): silent far from any threshold, and it lifts Cursed', () => {
    const t = put(['AM......'], { A: hero(['itm.saint-caels-burning-seal'], { cond: { cursed: true } }), M: mon('mon.zombie') });
    t.say('yes').start('M');
    expect(asked(t, 'Burning Seal')).toBe(false);
    expect((t.evs('damage') as unknown as { u: number }[]).some((e) => e.u === t.id('M'))).toBe(false);
    t.round().start('A').act('ability:itm.saint-caels-burning-seal#act.uncurse', 'A');
    expect(has(t, 'A', 'cursed')).toBe(false);
  });

  it('itm.the-burning-bridge (4957): 2d6 more holy against Undead, and a Critical Hit stuns', () => {
    const t = put(['AM......'], { A: hero(['itm.the-burning-bridge'], {}, [5, 0, 0, 8]), M: mon('mon.zombie', { hp: 80, av: 0 }) });
    t.start('A').dice([8, 3], [8, 4], [6, 2], [6, 3]).act('attack:0', 'M');
    expect(80 - t.u('M').hp).toBe(3 + 4 + 5 + 2 + 3);
    expect(has(t, 'M', 'stunned')).toBe(false);
    t.end().round().start('A').dice([8, 8], [8, 4], [8, 1], [6, 2], [6, 3]).act('attack:0', 'M');
    expect(has(t, 'M', 'stunned')).toBe(true);
  });
  it('itm.the-burning-bridge (4957): an Undead cannot cross the invoked threshold, and you suffer 1d6 holy', () => {
    const t = table({ rows: ['##########', 'M...cA....', '##########'], who: { A: hero(['itm.the-burning-bridge'], { hp: 30 }, [5, 0, 0, 8]), M: mon('mon.zombie') }, feature: { c: { sem: ['gate'] } } } as never);
    t.start('A').dice([6, 4]).act('ability:itm.the-burning-bridge#act.invoke', [4, 1]);
    expect(lost(t, 'A')).toBe(4);
    expect(t.u('A').ap).toBe(1);
    t.end().free().start('M');
    expect(t.u('M').sq % t.s.map.w).toBeLessThan(4);
  });
});

describe('Vane', () => {
  const dart = 'pow.arcane.arcane-dart';
  const mage = (items: string[], x: One = {}, powers = [dart]): One => hero(items, { nrg: 10, hp: 30, ...x }, [0, 0, 3, 0], { powers, nrgMax: 10 });
  const scroll = 'scr.arcane.t1.scroll-of-arcane-salvo';
  it('itm.vanes-marginal-notes (4971): +2 on the chosen Arcane Scroll, and consumed with it', () => {
    const t = put(['A...B...'], { A: mage(['itm.vanes-marginal-notes', scroll]), B: foe({ hp: 40 }) });
    // Applied before the adventure begins (D-511, owner).
    t.run((g) => { g.fire('battleStart', { u: -1 }); }).start('A').act('item:1', 'B', 'B', 'B');
    expect(checks(t, 'A')[0]).toBeDefined();
    expect(checks(t, 'A')[0].total - checks(t, 'A')[0].nat).toBe(3 + 2);
    expect(t.u('A').items.find((i) => i.e === 'itm.vanes-marginal-notes')?.q ?? 0).toBe(0);
  });
  const cast = (items: string[], rolls: [number, number][], say: string[] = [], x: One = {}): Table => {
    const t = put(['A...B...'], { A: mage(items, x), B: foe({ hp: 40 }) });
    t.say(...say).start('A').dice(...rolls).act(`power:${dart}`, 'B');
    return t;
  };
  const bonus = (t: Table): number => checks(t, 'A')[0].total - checks(t, 'A')[0].nat;
  it('itm.vanes-annotated-grimoire (4981): +4, Critical at 20, and then 1d4 HP lost', () => {
    const t = cast(['itm.vanes-annotated-grimoire'], [[20, 13], [4, 2], [4, 3], [4, 1]], ['yes']);
    expect(asked(t, "Vane's manner")).toBe(true);
    expect(bonus(t)).toBe(7);
    expect(lost(t, 'A')).toBeGreaterThan(0);
  });
  it('itm.vanes-annotated-grimoire (4981): a natural 20 costs no HP, and only one casting is altered', () => {
    const t = put(['A...B...'], { A: mage(['itm.vanes-annotated-grimoire']), B: foe({ hp: 60 }) });
    t.say('yes').start('A').free().act(`power:${dart}`, 'B');
    const first = checks(t, 'A')[0];
    expect(first.total - first.nat).toBe(7);
    expect(lost(t, 'A') > 0).toBe(first.nat !== 20);
    t.end().round().start('A').act(`power:${dart}`, 'B');
    expect(checks(t, 'A')[1].total - checks(t, 'A')[1].nat).toBe(3);
  });
  it('itm.vanes-blood-written-tome (4991): +2, and 2d4 HP for a sure Critical Cast, even on a natural 1', () => {
    const t = put(['A...B...'], { A: mage(['itm.vanes-blood-written-tome']), B: foe({ hp: 60 }) });
    t.say('yes').start('A').dice([4, 2], [4, 3], [20, 1], [4, 2], [4, 2], [4, 2], [4, 2]).act(`power:${dart}`, 'B');
    expect(lost(t, 'A')).toBe(5);
    expect(bonus(t)).toBe(5);
    expect(t.u('B').hp).toBeLessThan(60);
  });
  it('itm.vanes-blood-written-tome (4991): not offered when the cost could reach 0 HP', () => {
    const t = cast(['itm.vanes-blood-written-tome'], [[20, 12], [4, 2], [4, 2]], ['yes'], { hp: 8 });
    expect(asked(t, 'formula in your own blood')).toBe(false);
    expect(t.u('A').hp).toBe(8);
  });
  it('itm.vanes-iron-cage (5003): 2 less NRG, +3 to cast, and -2 SPI', () => {
    const p = 'pow.arcane.null-lance';
    const t = put(['A...B...'], { A: mage(['itm.vanes-iron-cage'], {}, [p]), B: foe({ hp: 60 }) });
    const plain = put(['A...B...'], { A: mage([], {}, [p]), B: foe() });
    const n = (x: Table): number => { x.start('A').free().act(`power:${p}`, 'B'); return 10 - x.u('A').nrg; };
    expect(n(t)).toBe(Math.max(1, n(plain) - 2));
    expect(bonus(t) - bonus(plain)).toBe(3);
    expect(sum(t, 'spi', 'A')).toBe(-2);
  });
  it("itm.vanes-iron-cage (5003): Vane's Formula lengthens one Arcane effect by a round for each 2 HP", () => {
    const t = put(['A...B...'], { A: mage(['itm.vanes-iron-cage']), B: foe() });
    t.run((g) => { const r = rule('held', { mods: [{ q: 'speed', v: -1 }] }); g.s.units[t.id('B')].rules.push({ r: `pow.arcane.arcane-dart#x`, id: g.s.nextId++, own: t.id('A'), until: { t: 'roundEnd', r: g.s.round } }); C.addRule('pow.arcane.arcane-dart#x', 'pow.arcane.arcane-dart', { name: 'held', mods: [] }); void r; });
    t.say('4 HP', 'arcane', 'arcane').start('A').act('ability:itm.vanes-iron-cage#act.formula');
    expect(t.u('A').ap).toBe(1);
    expect(lost(t, 'A')).toBe(4);
    const held = t.u('B').rules.find((r) => r.r === 'pow.arcane.arcane-dart#x')!;
    expect(held.until).toEqual({ t: 'roundEnd', r: t.s.round + 2 });
    expect(t.no('ability:itm.vanes-iron-cage#act.formula')).not.toBeNull();
  });
});

describe('Salttide and Wode', () => {
  const kill = (items: string[], say: string[], x: One = {}): Table => {
    const t = put(['AM......'], { A: hero(items, {}, [5, 3, 3, 0]), M: mon('mon.zombie', { hp: 1, av: 0, ...x }) });
    t.say(...say).start('A').dice([10, 9]).free().act('attack:0', 'M');
    return t;
  };
  const coin = (t: Table): number => 2 + 4 * t.s.apl;
  it('itm.salttides-toll-token (5018): a Toll adds 2 + 4 x APL to the Coin Value', () => {
    const t = kill(['itm.salttides-toll-token', 'wpn.longsword'], ['yes']);
    expect(mcv(t)).toBe(1 + coin(t));
    const n = kill(['itm.salttides-toll-token', 'wpn.longsword'], []);
    expect(mcv(n)).toBe(1);
  });
  it('itm.salttides-ledger (5028): the marked enemy is worth double when first defeated', () => {
    const t = kill(['itm.salttides-ledger', 'wpn.longsword'], ['yes', 'M']);
    expect(mcv(t)).toBe(2);
  });
  it('itm.salttides-tide-curse (5038): a STR Check against 12, a Push of 3", and Slowed, once a round', () => {
    const t = put(['.AB.....'], { A: hero(['itm.salttides-tide-curse', 'wpn.longsword']), B: foe({ hp: 40 }) });
    t.say('yes').start('A').dice([8, 5], [20, 11]).act('attack:0', 'B');
    expect(t.u('B').sq).toBe(t.sq(5, 0));
    expect(has(t, 'B', 'slowed')).toBe(true);
    expect(has(t, 'B', 'prone')).toBe(false);
  });
  it('itm.salttides-tide-curse (5038): Prone on a Collision', () => {
    const t = put(['.AB#....', '..##....'], { A: hero(['itm.salttides-tide-curse', 'wpn.longsword']), B: foe({ hp: 40 }) });
    t.say('yes').start('A').dice([8, 5], [20, 2]).free().act('attack:0', 'B');
    expect(has(t, 'B', 'prone')).toBe(true);
  });
  it('itm.salttides-counting-stone (5048): +1 for each 5 defeats, to the next damage roll only', () => {
    const t = put(['AM......'], { A: hero(['itm.salttides-counting-stone', 'wpn.longsword'], {}, [3, 0, 0, 0]), M: mon('mon.zombie', { hp: 60, av: 0 }) });
    t.set((s) => { (s.units[t.id('A')].x ??= {} as never); });
    const fx = act('tallyup', { target: [{ t: 'self' }], do: [{ op: 'tally', key: 'stone-kills', who: 'self', n: 10 }] });
    t.set((s) => { s.units[t.id('A')].rules.push({ r: fx, id: s.nextId++, own: -1 }); }).start('A').act(press(fx)).end().round().start('A');
    t.dice([8, 4]).act('attack:0', 'M');
    expect(60 - t.u('M').hp).toBe(4 + 3 + 2);
    t.dice([8, 4], [8, 4]).act('attack:0', 'M');
    expect(60 - t.u('M').hp).toBe(9 + 7);
  });
  it('itm.salttides-counting-stone (5048): The Counting raises marked Coin Values by half', () => {
    const t = put(['AM......'], { A: hero(['itm.salttides-counting-stone', 'wpn.longsword'], {}, [5, 0, 0, 0]), M: mon('mon.ghoul', { hp: 1, av: 0 }) });
    t.start('A').act('ability:itm.salttides-counting-stone#act.count').free().act('attack:0', 'M');
    expect(mcv(t)).toBe(4);
  });
  it("itm.salttides-counting-stone (5048): The Tide's Price deals the HP you had as necrotic", () => {
    const t = put(['AM......'], { A: hero(['itm.salttides-counting-stone'], { hp: 1 }), M: mon('mon.dire-wolf', { hp: 30 }) });
    t.say('price', 'M').free().start('M');
    expect(30 - t.u('M').hp).toBe(1);
    expect(asked(t, "Tide's Price")).toBe(true);
  });
  it('itm.old-wodes-tithe-bundle (5062): Monsters do not target you until you attack one, and it is used up', () => {
    const t = put(['nA.M....'], { A: hero(['itm.old-wodes-tithe-bundle', 'wpn.longsword']), M: mon('mon.zombie') });
    const at = (): boolean => q(t, 'untargetable', 'A', { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } });
    t.start('A').act('item:0', [0, 0]);
    expect(at()).toBe(true);
    expect(t.u('A').items.find((i) => i.e === 'itm.old-wodes-tithe-bundle')?.q ?? 0).toBe(0);
    t.move(2, 0).free().act('attack:0', 'M');
    expect(at()).toBe(false);
  });
  it('itm.old-wodes-iron-shod-staff (5072): on a success, allies heal 1d6 and add +1 to the next SPI Check', () => {
    const u = put(['nAB.....'], { A: hero(['itm.old-wodes-iron-shod-staff'], { hp: 10 }, [2, 0, 0, 3]), B: hero([], { hp: 10 }) });
    u.start('A').dice([20, 9], [6, 4]).act('ability:itm.old-wodes-iron-shod-staff#act.strike');
    // Corrected by the auditor. 461: "you are not your own ally. A rule that can affect you says you, yourself, self, or you or an ally."
    expect([u.u('A').hp, u.u('B').hp]).toEqual([10, 14]);
    expect(u.u('A').ap).toBe(1);
    expect(sum(u, 'check', 'B')).toBe(1);
  });
  it('itm.the-antlered-path-seal (5082): negates a Forest creature and ends their activation', () => {
    const t = put(['AM......'], { A: hero(['itm.the-antlered-path-seal']), M: mon('mon.dire-wolf') });
    t.say('display').start('M');
    expect(asked(t, 'Display the Seal')).toBe(true);
    expect(lost(t, 'A')).toBe(0);
    expect(q(t, 'untargetable', 'A', { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } })).toBe(true);
  });
  it('itm.the-antlered-path-seal (5088): an ally who walks out of the 3" pays for the ground from there on, and every path that is offered is walked to its end', () => {
    // Found by the arena: the whole path was priced as if the Seal went along.
    let far = 0;
    for (let to = 2; to <= 11; to++) {
      const t = put(['AB..........', '............'], { A: hero(['itm.the-antlered-path-seal']), B: hero([]) });
      const paint = (): void => { t.set((s) => { s.patches.push({ id: 900, cells: Array.from({ length: 24 }, (_, i) => t.sq(i % 12, (i / 12) | 0)), addTags: TAG.difficult | TAG.natural }); s.terrKey = 'seal'; }); };
      paint(); t.start('B');
      if (t.no('move', [to, 0]) !== null) { expect(to).toBeGreaterThan(3); continue; }
      t.move(to, 0); expect(t.u('B').sq, `to ${to}`).toBe(t.sq(to, 0)); far = to;
    }
    expect(far).toBeGreaterThan(3); expect(far).toBeLessThan(7);
  });
  it('itm.the-antlered-path-seal (5082): for an adjacent ally too, and allies within 3" ignore natural Difficult Terrain', () => {
    const t = put(['ABM.....'], { A: hero(['itm.the-antlered-path-seal']), B: hero([], { hp: 5 }), M: mon('mon.dire-wolf') });
    t.say('display').start('M');
    expect(lost(t, 'B') + lost(t, 'A')).toBe(15);
    expect(mods(t.s, 'ignoreTerrain', t.id('B')).map((m) => m.m.raw)).toContain('natural');
  });
  it('itm.the-three-strike-staff (5095): a Beast that you attack is Frightened, unless it is a Total Miss', () => {
    const t = put(['AM......'], { A: hero(['itm.the-three-strike-staff']), M: mon('mon.dire-wolf', { hp: 30 }) });
    t.start('A').dice([8, 1]).act('attack:0', 'M');
    expect(has(t, 'M', 'frightened')).toBe(false);
    const u = put(['AM......'], { A: hero(['itm.the-three-strike-staff']), M: mon('mon.dire-wolf', { hp: 30 }) });
    u.start('A').dice([8, 4]).act('attack:0', 'M');
    expect(has(u, 'M', 'frightened')).toBe(true);
  });
  it('itm.the-three-strike-staff (5095): Strike the Ground stuns Beasts within 12", heals 2d6, and clears natural Difficult Terrain', () => {
    const t = put(['A.B....M....n'], { A: hero(['itm.the-three-strike-staff'], { hp: 10 }, [3, 0, 0, 8]), B: hero([], { hp: 10 }), M: mon('mon.dire-wolf') });
    t.set((s) => { s.map.tags[s.map.w] |= 3; });
    t.start('A').dice([20, 10], [6, 3], [6, 2]).act('ability:itm.the-three-strike-staff#act.ground');
    // Corrected by the auditor. 461: "you are not your own ally. A rule that can affect you says you, yourself, self, or you or an ally."
    expect([t.u('A').hp, t.u('B').hp]).toEqual([10, 15]);
    expect(t.s.patches.length).toBeGreaterThan(0);
    expect(has(t, 'M', 'stunned')).toBe(true);
    expect(t.u('A').ap).toBe(0);
  });
});

describe('Karnessa and the Bells', () => {
  it('itm.vial-of-iron-vein-blood (5108): a sealed door hides you from a Monster, and the vial is spent', () => {
    const t = table({ rows: ['########', 'A.c..M..', '########'], who: { A: hero(['itm.vial-of-iron-vein-blood']), M: mon('mon.zombie') }, feature: { c: { sem: ['door'] } } } as never);
    t.start('A').move(1, 1).act('item:0', [2, 1]);
    // The seal is the engine's noPast now, no longer an untargetable, so the test asks for the result itself.
    expect(unseen(t.s, t.u('M'), t.u('A'))).not.toBeNull();
    expect(t.u('A').items.find((i) => i.e === 'itm.vial-of-iron-vein-blood')?.q ?? 0).toBe(0);
    t.end().free().start('M');
    expect(t.u('M').sq % t.s.map.w).toBeGreaterThan(2);
  });
  it('itm.karnessas-iron-seal (5118): +1 against Undead Special Abilities, and a Summon that would fall stays at 1 HP', () => {
    const hit = act('hit', { do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] });
    const t = put(['AS.B....'], { A: hero(['itm.karnessas-iron-seal']), S: { m: 'mon.summon.rift-hound', side: 0, hp: 3 }, B: foe({ rules: [hit] }) } as never);
    t.set((s) => { (s.units[t.id('S')] as unknown as { x: object }).x = { own: t.id('A') }; (s.units[t.id('S')] as unknown as { kind: string }).kind = 'summon'; });
    t.say('press').start('B').act(press(hit), 'S');
    expect(t.u('S').hp).toBe(1);
  });
  it('itm.the-iron-vein-blade (5128): 1d6 more necrotic to Undead, and the Sealing once', () => {
    const t = put(['AM......'], { A: hero(['itm.the-iron-vein-blade'], {}, [0, 4, 0, 3]), M: mon('mon.zombie', { hp: 60, av: 0 }) });
    t.say('yes').start('A').dice([8, 3], [6, 2]).act('attack:0', 'M');
    expect(60 - t.u('M').hp).toBe(3 + 4 + 2);
    expect(q(t, 'noAiSteps', 'M')).toBe(true);
    const w = put(['AM......'], { A: hero(['itm.the-iron-vein-blade']), M: mon('mon.dire-wolf', { hp: 60, av: 0 }) });
    w.say('yes').start('A').dice([8, 3]).act('attack:0', 'M');
    expect(asked(w, 'Sealing')).toBe(false);
  });
  it("itm.karnessas-binding (5140): The Iron-Vein Seal ends an Undead's worth and powers for good", () => {
    const t = put(['A...M...'], { A: hero(['itm.karnessas-binding']), M: mon('mon.ghoul') });
    t.start('A').act('ability:itm.karnessas-binding#act.seal', 'M');
    expect(t.u('A').ap).toBe(0);
    expect(has(t, 'M', 'immobilized')).toBe(true);
    expect(mcv(t)).toBe(0);
    t.end().round().round();
    expect(has(t, 'M', 'immobilized')).toBe(true);
    expect(q(t, 'noRise', 'M')).toBe(true);
  });
  it('itm.karnessas-binding (5140): Immune to necrotic, Resistant to psychic', () => {
    const t = put(['A...'], { A: hero(['itm.karnessas-binding']), M: foe() });
    expect(mods(t.s, 'immune', t.id('A')).map((m) => m.m.raw)).toContain('necrotic');
    expect(mods(t.s, 'resist', t.id('A')).map((m) => m.m.raw)).toContain('psychic');
  });
  it('itm.bell-shard-charm (5154): an Undead waking within 12" calls for an INT Check, and +1 against their fright', () => {
    const t = put(['A.....M.'], { A: hero(['itm.bell-shard-charm']), M: mon('mon.zombie', { asleep: true, hidden: true }) });
    const wake = act('wake', { target: [{ t: 'self' }], do: [{ op: 'wake', who: 'all' }] });
    t.set((s) => { s.units[t.id('A')].rules.push({ r: wake, id: s.nextId++, own: -1 }); });
    t.say('yes').start('A').dice([20, 12]).act(press(wake));
    expect(checks(t, 'A')).toHaveLength(1);
    expect(has(t, 'M', 'hidden')).toBe(false);
  });
  it('itm.the-iron-knell-maul (5164): 1d6 holy to Undead, and a Critical Hit stops their return', () => {
    const t = put(['AM......'], { A: hero(['itm.the-iron-knell-maul'], {}, [4, 0, 0, 0]), M: mon('mon.zombie', { hp: 80, av: 0 }) });
    t.start('A').dice([10, 3], [6, 2]).act('attack:0', 'M');
    expect(80 - t.u('M').hp).toBe(3 + 4 + 2);
    expect(q(t, 'noRise', 'M')).toBe(false);
    t.end().round().start('A').dice([10, 10], [12, 2], [6, 2]).act('attack:0', 'M');
    expect(q(t, 'noRise', 'M')).toBe(true);
  });
  it('itm.the-echoing-aegis (5176): 1 HP instead of 0, and every Undead is Stunned and cannot return', () => {
    const t = put(['AM....N.'], { A: hero(['itm.the-echoing-aegis'], { hp: 1 }), M: mon('mon.dire-wolf'), N: mon('mon.zombie') });
    t.say('bell').free().start('M');
    expect(t.u('A').hp).toBe(1);
    expect(has(t, 'N', 'stunned')).toBe(true);
    expect(q(t, 'noRise', 'N')).toBe(true);
    expect(has(t, 'M', 'stunned')).toBe(false);
  });
  it("itm.the-bells-tongue (5189): never Frightened, and Undead within 6\" cannot target you in a round", () => {
    const t = put(['A...M.........N'], { A: hero(['itm.the-bells-tongue']), M: mon('mon.zombie'), N: mon('mon.zombie') });
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'frightened', {}));
    expect(has(t, 'A', 'frightened')).toBe(false);
    t.run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    const at = (w: string): boolean => q(t, 'untargetable', 'A', { by: t.id(w), tgt: t.id(w), e: { what: 'attack', kind: 'enemy' } });
    expect([at('M'), at('N')]).toEqual([true, false]);
  });
  it('itm.the-bells-tongue (5189): ringing it fells non-Boss Undead, then it is silent', () => {
    const t = put(['A...M...W'], { A: hero(['itm.the-bells-tongue']), M: mon('mon.ghoul'), W: mon('mon.dire-wolf') });
    t.start('A').act('ability:itm.the-bells-tongue#act.toll');
    expect(t.u('M').hp).toBeLessThanOrEqual(0);
    expect(t.u('W').hp).toBe(15);
    expect(t.u('A').ap).toBe(1);
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'frightened', {}));
    expect(has(t, 'A', 'frightened')).toBe(true);
  });
});

describe('the clauses that answer others', () => {
  const names = (x: Table): unknown[] => (x.evs('rule') as unknown as { name: string }[]).map((e) => e.name);
  it('itm.the-hollow-crown (4902): Imperial Command leaves a Boss its attacks, and takes its AI Steps', () => {
    const t = put(['.....AM.........', '................'], { A: hero(['itm.the-hollow-crown']), M: mon('mon.zombie') });
    t.set((s) => { (s.units[t.id('M')] as unknown as { mon: { boss?: unknown } }).mon.boss = true; });
    t.start('A').act('ability:itm.the-hollow-crown#act.command');
    expect(names(t)).toEqual(expect.arrayContaining(['No AI Step', 'Faltering Blow']));
    expect(names(t)).not.toContain('Imperial Command');
  });
  it('itm.karnessas-binding (5140): a Binding negates the Special Ability of an Undead within 6", once a round', () => {
    const t = put(['A...M..', '......N'], { A: hero(['itm.karnessas-binding']), M: mon('mon.mummy'), N: mon('mon.mummy') });
    t.say('bind').dice([6, 5, 'AI Step']).start('M');
    expect(asked(t, 'Issue a Binding')).toBe(true);
    expect(has(t, 'A', 'frightened')).toBe(false);
    expect(checks(t, 'A')).toHaveLength(0);
    expect(t.u('M').acting).toBe(false);
    t.asked.length = 0;
    t.say('bind').dice([6, 5, 'AI Step']).free().start('N');
    expect(asked(t, 'Issue a Binding')).toBe(false);
  });
  it('itm.the-bells-tongue (5189): the Bell rings, and an Undead does not stay in play', () => {
    const go = (say: string[]): Table => {
      const t = put(['AM......'], { A: hero(['itm.the-bells-tongue', 'wpn.longsword'], {}, [5, 0, 0, 0]), M: mon('mon.ashen-revenant', { hp: 1, av: 0 }) });
      return t.say(...say).start('A').act('attack:0', 'M');
    };
    const kept = go([]);
    expect(kept.u('M').hp).toBe(1);
    const t = go(['ring']);
    expect(asked(t, 'The Bell rings')).toBe(true);
    expect(t.u('M').hp).toBeLessThanOrEqual(0);
  });
  it('itm.karnessas-iron-seal (5118): +1 on a SPI Check against an Undead Special Ability, and none against others', () => {
    const zap = act('gaze', { do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [] }] });
    const w = (tags: string[]): number => {
      const t = put(['AB......'], { A: hero(['itm.karnessas-iron-seal'], {}, [0, 0, 0, 2]), B: foe({ rules: [zap] }) });
      t.set((s) => { (s.units[t.id('B')] as unknown as { tags: string[] }).tags = tags; }).start('B').dice([20, 9]).act(press(zap), 'A');
      return checks(t, 'A')[0].total;
    };
    expect([w(['living']), w(['undead']), w(['fiend'])]).toEqual([11, 12, 12]);
  });
  it('itm.saint-caels-burning-seal (4947): taken at the declaration, each AD die counts as its maximum without a roll, once', () => {
    const t = table({ rows: ['cAM.....'], who: { A: hero(['itm.saint-caels-burning-seal', 'arm.full-plate'], { hp: 60 }, [5, 0, 0, 0]), M: mon('mon.zombie', { hp: 60 }) }, feature: { c: { sem: ['gate'] } } } as never);
    t.say('yes').dice([6, 3], [6, 3], [6, 2], [6, 2]);
    t.free().start('M');
    const av = t.evs('av') as unknown as { rolls: { d: number; r: number }[] }[];
    expect(av[0].rolls.length).toBeGreaterThan(0);
    expect(av[0].rolls.every((x) => x.r === x.d)).toBe(true);
    t.round().say('yes').start('M');
    expect(t.asked.filter((x) => JSON.stringify(x).includes('Burning Seal: take'))).toHaveLength(1);
  });
  it('itm.salttides-tide-curse (5038): offered once in a round', () => {
    const t = put(['.AB.....'], { A: hero(['itm.salttides-tide-curse', 'wpn.longsword']), B: foe({ hp: 40 }) });
    t.say('yes').start('A').dice([8, 5], [20, 19]).act('attack:0', 'B');
    expect(has(t, 'B', 'slowed')).toBe(false);
    t.asked.length = 0;
    t.say('yes').free().act('attack:0', 'B');
    expect(asked(t, 'Tide-Curse')).toBe(false);
  });
});

describe('the exceptions', () => {
  const boss = (t: Table, who: string): Table => t.set((s) => { (s.units[t.id(who)] as unknown as { mon: { boss?: unknown } }).mon.boss = true; });
  const names = (x: Table): unknown[] => (x.evs('rule') as unknown as { name: string }[]).map((e) => e.name);
  it('itm.hollow-crowns-seal (4872): a Boss is negated but goes on', () => {
    const t = put(['AM......'], { A: hero(['itm.hollow-crowns-seal']), M: mon('mon.stone-sentinel') });
    boss(t, 'M').say('seal').start('M');
    expect(lost(t, 'A')).toBe(0);
    expect(t.evs('react')).toHaveLength(1);
  });
  it('itm.karnessas-binding (5140): on a Boss The Iron-Vein Seal only takes AI Steps and weakens a blow', () => {
    const t = put(['A...M...'], { A: hero(['itm.karnessas-binding']), M: mon('mon.ghoul') });
    boss(t, 'M').start('A').act('ability:itm.karnessas-binding#act.seal', 'M');
    expect(names(t)).toEqual(expect.arrayContaining(['No AI Step', 'Faltering Blow']));
    expect(names(t)).not.toContain('Iron-Vein Seal');
    expect(has(t, 'M', 'immobilized')).toBe(false);
  });
  it("itm.the-bells-tongue (5189): a Boss is not reduced to 0 HP, and Heard the Song does not stay", () => {
    const t = put(['A...M...'], { A: hero(['itm.the-bells-tongue']), M: mon('mon.ghoul') });
    boss(t, 'M').start('A').act('ability:itm.the-bells-tongue#act.toll');
    expect(t.u('M').hp).toBe(10);
    expect(q(t, 'noRise', 'M')).toBe(true);
    const u = put(['A.......'], { A: hero(['itm.the-bells-tongue']), M: foe() });
    const song = 'mon.the-voice-beneath-the-bells.heard-the-song';
    u.set((s) => { s.units[u.id('A')].rules.push({ r: song, id: s.nextId++, own: -1 }); }).run((g) => g.fire('roundStart', { u: -1 }));
    expect(u.u('A').rules.some((r) => r.r === song)).toBe(false);
  });
  it('itm.the-echoing-aegis (5176): an attack that would not reduce you to 0 HP spends nothing', () => {
    const t = put(['AM......'], { A: hero(['itm.the-echoing-aegis'], { hp: 60 }), M: mon('mon.dire-wolf') });
    t.say('bell').free().start('M');
    expect(has(t, 'M', 'stunned')).toBe(false);
    expect(t.u('A').used).not.toHaveProperty('adventure:itm.the-echoing-aegis#react.bell');
    t.set((s) => { s.units[t.id('A')].hp = 1; }).round().say('bell').start('M');
    expect(t.u('A').hp).toBe(1);
  });
  it('itm.vial-of-iron-vein-blood (5108): a Boss sees and walks through', () => {
    const t = table({ rows: ['########', 'A.c..M..', '########'], who: { A: hero(['itm.vial-of-iron-vein-blood']), M: mon('mon.zombie') }, feature: { c: { sem: ['door'] } } } as never);
    boss(t, 'M').start('A').move(1, 1).act('item:0', [2, 1]);
    expect(unseen(t.s, t.u('M'), t.u('A'))).toBeNull();
  });
  it('itm.the-iron-vein-blade (5128): a non-Monster Undead passes SPI against 14 or cannot use Special Abilities', () => {
    const t = put(['AB......'], { A: hero(['itm.the-iron-vein-blade'], {}, [0, 4, 0, 3]), B: foe({ hp: 40 }) });
    t.set((s) => { (s.units[t.id('B')] as unknown as { tags: string[] }).tags = ['undead']; });
    t.say('yes').start('A').dice([8, 3], [6, 2], [20, 13]).act('attack:0', 'B');
    expect(mods(t.s, 'noUse', t.id('B')).map((m) => m.m.raw)).toContain('ability');
  });
  it('itm.the-three-strike-staff (5095): not while Engaged, and nothing on a failed Check', () => {
    const e = put(['AB......'], { A: hero(['itm.the-three-strike-staff']), B: foe() });
    e.start('A');
    expect(e.no('ability:itm.the-three-strike-staff#act.ground')).not.toBeNull();
    const t = put(['A...M...'], { A: hero(['itm.the-three-strike-staff'], { hp: 10 }, [3, 0, 0, 0]), M: mon('mon.dire-wolf') });
    t.start('A').dice([20, 13]).act('ability:itm.the-three-strike-staff#act.ground');
    expect([t.u('A').hp, has(t, 'M', 'stunned')]).toEqual([10, false]);
  });
  it('itm.the-burning-bridge (4957): the 1d6 to yourself is never less than 1', () => {
    const t = table({ rows: ['.Ac.....'], who: { A: hero(['itm.the-burning-bridge'], { hp: 30, rules: ['fx.items-5.ward'] }, [5, 0, 0, 8]) }, feature: { c: { sem: ['gate'] } } } as never);
    rule('ward', { mods: [{ q: 'immune', v: 'holy' }] });
    t.start('A').dice([6, 4]).act('ability:itm.the-burning-bridge#act.invoke', [2, 0]);
    expect(lost(t, 'A')).toBe(1);
  });
});

describe('more exceptions', () => {
  it('itm.old-wodes-tithe-bundle (5062): a harmful Special Ability against a Monster ends it for all of them (R-134)', () => {
    const bolt = act('bolt', { do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] });
    const t = put(['nA.M...N'], { A: hero(['itm.old-wodes-tithe-bundle'], { rules: [bolt] }), M: mon('mon.zombie'), N: mon('mon.zombie') });
    const at = (w: string): boolean => q(t, 'untargetable', 'A', { by: t.id(w), tgt: t.id(w), e: { what: 'attack', kind: 'enemy' } });
    t.start('A').act('item:0', [0, 0]).act(press(bolt), 'M');
    expect([at('M'), at('N')]).toEqual([false, false]);
  });
  it('itm.caels-brand (4927): a bridge or a doorway is a chokepoint too', () => {
    for (const tag of ['bridge', 'door']) {
      const t = put(['.A......', '.M......'], { A: hero(['itm.caels-brand']), M: mon('mon.zombie') });
      t.set((s) => { s.map = { ...s.map, tags: s.map.tags.map((v, i) => (i === 1 ? v | TAG[tag as 'door'] : v)) as Uint16Array }; s.terrKey += tag; }).start('M');
      expect((t.evs('damage') as unknown as { u: number }[]).some((e) => e.u === t.id('M'))).toBe(true);
    }
    // R-115: a holder at 0 HP does not strike back.
    const u = put(['#A#.....', '.M......'], { A: hero(['itm.caels-brand'], { hp: 0 }), M: mon('mon.zombie') });
    u.start('M');
    expect((u.evs('damage') as unknown as { u: number }[]).some((e) => e.u === u.id('M'))).toBe(false);
  });
  it('itm.vanes-annotated-grimoire (4981): the HP is lost after a failed casting too', () => {
    const t = put(['A...B...'], { A: hero(['itm.vanes-annotated-grimoire'], { nrg: 10, hp: 30 }, [0, 0, 0, 0], { powers: ['pow.arcane.arcane-dart'], nrgMax: 10 }), B: foe() });
    t.say('yes').start('A').dice([20, 2], [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    expect(lost(t, 'A')).toBe(3);
  });
});
