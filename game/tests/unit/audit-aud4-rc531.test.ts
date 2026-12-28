// RC531 second audit (auditor 4): ending ongoing effects (DIS-01, 3476) in the five rules that end one.
// "This can end a Summon, a condition, or Temporary HP that a Power or special item created, but not a potion effect or a scroll effect.
//  A rule that ends an effect on or affecting a combatant chooses among effects applied to that combatant or their held or equipped items,
//  never an area they stand in."
import { beforeAll, describe, expect, it } from 'vitest';
import { addCond, giveThp } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';

const FULL = 'fx.audit-aud4-rc531.full';
beforeAll(async () => {
  await ready('arcane-1', 'arcane-2', 'arcane-3', 'psychic-3', 'scroll-1', 'scroll-2', 'scroll-3', 'items-4', 'monsters-basic');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 30 }] });
});

type X = Partial<Who>;
const HELD = ['itm.lantern-of-ultimate-nullification'];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1, ...(HELD.includes(e) ? { slot: 'off' as const } : {}) }));
const hero = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], hp: 60, rec: { items: bag(items) }, ap: 9, ...x });
const mage = (powers: string[], x: X = {}): Who => ({ plain: [0, 0, 2, 0], hp: 60, ap: 9, nrg: 30, rules: [FULL], rec: { items: [], powers, cls: 'cls.wizard', lvl: 7 }, ...x });
const MAGIC = 'scr.arcane.t2.scroll-of-dispel-magic', DISPEL = 'power:pow.arcane.dispel', LANCE = 'power:pow.arcane.null-lance', SEVER = 'power:pow.psychic.astral-sever';
const LAMP = 'ability:itm.lantern-of-ultimate-nullification#act.nullify';
const READ: [number, number][] = [[20, 15], [20, 15]], OK: [number, number] = [20, 15];
const d8 = (n: number): [number, number][] => Array.from({ length: n }, () => [8, 1]);
const until = (t: Table) => ({ t: 'roundEnd', r: t.s.round }) as never;
/** A condition on `who`, made by the entry `ent`. */
const cond = (t: Table, who: string, c: string, ent: string): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c as never, { ent, until: until(t) }); });
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c).sort();

describe('audit DIS-01 (3476): what each rule may end', () => {
  it('pow.arcane.dispel (5754, 3476): "End one ongoing Power effect": a condition that a special item gave is none, and Dispel cannot be cast for it; one that a Power gave ends', () => {
    const t = table({ rows: ['A..B....'], who: { A: mage(['pow.arcane.dispel']), B: hero([], { side: 1 }) } } as never).start('A');
    cond(t, 'B', 'immobilized', 'itm.gorgons-glaive');
    expect(t.no(DISPEL)).toBeTruthy();
    cond(t, 'B', 'slowed', 'pow.arcane.web-field');
    t.dice(OK).act(DISPEL);
    expect(conds(t, 'B')).toEqual(['immobilized']);
  });
  it('scr.arcane.t2.scroll-of-dispel-magic (4599, 3476): a potion\'s Temporary HP and a Monster\'s condition are nothing to end; a special item\'s condition ends', () => {
    const t = table({ rows: ['A..B....'], who: { A: hero([MAGIC]), B: hero([], { side: 1 }) } } as never).start('A');
    t.run((g) => { giveThp(g, g.s.units[t.id('B')], 12, 'pot.t3.potion-of-heroism'); });
    cond(t, 'B', 'prone', 'mon.dire-wolf');
    expect([t.u('B').thp, t.no('item:0')]).toEqual([12, expect.anything()]);
    cond(t, 'B', 'immobilized', 'itm.gorgons-glaive');
    t.dice(...READ).act('item:0');
    expect([t.u('B').thp, conds(t, 'B')]).toEqual([12, ['prone']]);
  });
  it('scr.arcane.t2.scroll-of-dispel-magic (4599): "within 12"": a Power\'s condition 12" away ends, one 13" away is out of reach', () => {
    const at12 = table({ rows: ['A...........B.'], who: { A: hero([MAGIC]), B: hero([], { side: 1 }) } } as never).start('A');
    cond(at12, 'B', 'slowed', 'pow.arcane.web-field');
    at12.dice(...READ).act('item:0');
    expect(conds(at12, 'B')).toEqual([]);
    const at13 = table({ rows: ['A............B'], who: { A: hero([MAGIC]), B: hero([], { side: 1 }) } } as never).start('A');
    cond(at13, 'B', 'slowed', 'pow.arcane.web-field');
    expect(at13.no('item:0')).toBeTruthy();
  });
  it('pow.arcane.null-lance (5977, 3476): 5d8 + INT, and one of two conditions that a Power gave the target ends, not both', () => {
    const t = table({ rows: ['A..B....'], who: { A: mage(['pow.arcane.null-lance']), B: hero([], { side: 1 }) } } as never).start('A');
    cond(t, 'B', 'slowed', 'pow.arcane.web-field');
    cond(t, 'B', 'immobilized', 'pow.arcane.web-field');
    t.dice(OK, ...d8(5)).act(LANCE, 'B');
    // 5 x 1 + INT 2 = 7 arcane damage, and 60 - 7 = 53.
    expect([t.u('B').hp, conds(t, 'B').length]).toEqual([53, 1]);
  });
  it('pow.psychic.astral-sever (7600, 3476): "never an area they stand in": a Web Field over the target stays, and the damage is 4d8 + INT', () => {
    const t = table({ rows: ['A.......', '...C....', '........', '......B.', '........'], who: {
      A: mage(['pow.psychic.astral-sever'], { rec: { powers: ['pow.psychic.astral-sever'], cls: 'cls.mystic', lvl: 7 } }),
      C: mage(['pow.arcane.web-field']), B: hero([], { side: 1 }) } } as never);
    t.start('C').dice(OK).act('power:pow.arcane.web-field', { at: [6, 3] } as never).end();
    expect(t.s.zones.length).toBe(1);
    // C stands across the line from A to B: Cover gives the Casting Check and one base damage die Disadvantage, so two d20 and five d8.
    t.start('A').dice(...READ, ...d8(5)).act(SEVER, 'B');
    // 4 x 1 + INT 2 = 6 psychic damage, and 60 - 6 = 54.
    expect([t.u('B').hp, t.s.zones.length, t.left]).toEqual([54, 1, 0]);
  });
  it('itm.lantern-of-ultimate-nullification (4931, 3476): "Power or special item effect": a condition that a special item gave within 18" ends', () => {
    const t = table({ rows: ['A..B....'], who: { A: hero(['itm.lantern-of-ultimate-nullification']), B: hero([], { side: 1 }) } } as never).start('A');
    cond(t, 'B', 'immobilized', 'itm.gorgons-glaive');
    t.act(LAMP);
    expect(conds(t, 'B')).toEqual([]);
  });
});
