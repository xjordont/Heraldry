// Engine corrections for RC531 (lane fix1): ending ongoing effects (DIS-01, 3476), the Spring of Vigour's Geode (SPR-01, 11564),
// and the new entries on attacking and touching scenario objects (11122, 11128).
import { beforeAll, describe, expect, it } from 'vitest';
import { addCond, giveThp } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';

const FULL = 'fx.fix1-rc531.full';
beforeAll(async () => {
  await ready('arcane-1', 'arcane-2', 'arcane-3', 'psychic-3', 'scroll-1', 'scroll-2', 'scroll-3', 'items-4', 'monsters-basic');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 30 }] });
});

type X = Partial<Who>;
const HELD = ['itm.lantern-of-ultimate-nullification'];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1, ...(HELD.includes(e) ? { slot: 'off' as const } : {}) }));
const hero = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], hp: 60, rec: { items: bag(items) }, ap: 9, ...x });
const mage = (powers: string[], items: string[] = [], x: X = {}): Who => ({ plain: [0, 0, 2, 0], hp: 60, ap: 9, nrg: 30, rules: [FULL], rec: { items: bag(items), powers, cls: 'cls.wizard', lvl: 7 }, ...x });
const SHIELD = 'scr.arcane.t2.scroll-of-arcane-shield', HOST = 'scr.divine.t3.scroll-of-spirit-host', MAGIC = 'scr.arcane.t2.scroll-of-dispel-magic';
const HOUND = 'pow.sorcery.summon-rift-hound', DISPEL = 'power:pow.arcane.dispel', LANCE = 'power:pow.arcane.null-lance', SEVER = 'power:pow.psychic.astral-sever';
const LAMP = 'ability:itm.lantern-of-ultimate-nullification#act.nullify';
/** The Casting Check of somebody without Arcane Spells: two d20 (4467); a caster's own: one. */
const READ: [number, number][] = [[20, 15], [20, 15]], OK: [number, number] = [20, 15];
const d8 = (n: number): [number, number][] => Array.from({ length: n }, () => [8, 1]);
const summons = (t: Table): number => t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in').length;
const shielded = (t: Table, k: string): boolean => t.u(k).rules.some((r) => C.rules.get(r.r)?.name === 'Arcane Shield');
/** B, on side 1, reads a scroll of Arcane Shield; then A's activation. */
const scrolled = (a: Who, rows = ['A..B....']): Table => table({ rows, who: { A: a, B: hero([SHIELD], { side: 1 }) } } as never).start('B').dice(...READ).act('item:0').end().start('A');
/** B, on side 1, calls a Summon at [4, 0], by a Power or by a scroll; then A's activation. */
const called = (a: Who, byScroll = false, rows = ['A..B....', '........']): Table => {
  const t = table({ rows, who: { A: a, B: byScroll ? hero([HOST], { side: 1 }) : mage([HOUND], [], { side: 1 }) } } as never).start('B');
  if (byScroll) t.dice(...READ).act('item:0', [4, 0], { opts: ['one'] }); else t.dice(OK).act(`power:${HOUND}`, [4, 0]);
  t.free().end().end();
  expect(summons(t)).toBe(1);
  return t.start('A');
};

describe('DIS-01: ending an ongoing Power or special item effect (3476)', () => {
  it('pow.arcane.dispel (5754, 3476): the Summon of a Power within 20" ends', () => {
    const t = called(mage(['pow.arcane.dispel'])).dice(OK).act(DISPEL);
    expect(summons(t)).toBe(0);
  });
  it('pow.arcane.dispel (5754, 3476): a scroll\'s effect or a scroll\'s Summon is nothing to end', () => {
    expect(scrolled(mage(['pow.arcane.dispel'])).no(DISPEL)).toBeTruthy();
    expect(called(mage(['pow.arcane.dispel']), true).no(DISPEL)).toBeTruthy();
  });
  it('pow.arcane.null-lance (5977, 3476): a scroll\'s effect on the target stays', () => {
    const t = scrolled(mage(['pow.arcane.null-lance'])).dice(OK, ...d8(5)).act(LANCE, 'B');
    expect(shielded(t, 'B')).toBe(true);
  });
  it('pow.arcane.null-lance (5977, 3476): the Summon it hits ends, but not the Summon of the combatant it hits, which is not on them', () => {
    const own = called(mage(['pow.arcane.null-lance'])).dice(OK, ...d8(5)).act(LANCE, 'B');
    expect(summons(own)).toBe(1);
    const t = called(mage(['pow.arcane.null-lance']));
    const hound = t.s.units.find((u) => u.kind === 'summon')!;
    t.set((s) => { s.units[hound.id].hp = 99; s.units[hound.id].hpMax = 99; }).dice(OK, OK, ...d8(6)).act(LANCE, hound.id);
    expect(t.s.units[hound.id].at).not.toBe('in');
  });
  it('pow.psychic.astral-sever (7600, 3476): a scroll\'s effect on the target stays', () => {
    const t = scrolled(mage(['pow.psychic.astral-sever'], [], { rec: { powers: ['pow.psychic.astral-sever'], cls: 'cls.mystic', lvl: 7 } })).dice(OK, ...d8(4)).act(SEVER, 'B');
    expect(shielded(t, 'B')).toBe(true);
  });
  it('itm.lantern-of-ultimate-nullification (4931, 3476): the Summon of a Power within 18" ends, a scroll\'s Summon is nothing to end', () => {
    const t = called(hero(['itm.lantern-of-ultimate-nullification'])).act(LAMP);
    expect(summons(t)).toBe(0);
    expect(called(hero(['itm.lantern-of-ultimate-nullification']), true).no(LAMP)).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-dispel-magic (4599, 3476): a condition that a Power gave ends, and so does its Temporary HP, but not a scroll\'s effect', () => {
    const t = table({ rows: ['A..B....'], who: { A: hero([MAGIC]), B: hero([], { side: 1 }) } } as never).start('A');
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed', { ent: 'pow.arcane.web-field', until: { t: 'roundEnd', r: g.s.round } as never }); });
    t.dice(...READ).act('item:0');
    expect(t.u('B').cond.map((c) => c.c)).not.toContain('slowed');
    const h = table({ rows: ['A..B....'], who: { A: hero([MAGIC]), B: hero([], { side: 1 }) } } as never).start('A');
    h.run((g) => { giveThp(g, g.s.units[h.id('B')], 12, 'pow.arcane.mana-shield'); });
    h.dice(...READ).act('item:0');
    expect(h.u('B').thp).toBe(0);
    expect(scrolled(hero([MAGIC])).no('item:0')).toBeTruthy();
  });
});
