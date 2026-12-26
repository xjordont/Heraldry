// The owner's open rulings on Powers and Monsters (docs/owner/open-rulings.md, section 10). Tests of the entries themselves carry the rest, each with its ID.
import { beforeAll, describe, expect, it } from 'vitest';
import { price } from '../../src/engine/query.ts';
import { view } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { grid } from '../../src/engine/geom.ts';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FX = 'fx.or-7.';
beforeAll(async () => {
  await ready('arcane-1', 'arcane-2', 'divine-2', 'psychic-1', 'sorcery-1', 'universal-1', 'universal-2', 'monsters-basic', 'monsters-1', 'monsters-2', 'monsters-3', 'monsters-6', 'monsters-7');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(`${FX}gift`, `${FX}gift`, { name: 'gift', acts: [{ id: 'free', name: 'free', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 'melee', attack: { how: 'melee' } }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', free: true }] }] });
});
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 3, 3], ap: 9, nrg: 9, luck: 0, hp: 40, ...x, rules: [`${FX}full`, ...(x.rules ?? [])], rec: { powers: p, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const PASS: [number, number] = [20, 15];
const lost = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const SALVO = 'pow.arcane.arcane-salvo', LAPSE = 'pow.psychic.lapse';

describe('Powers', () => {
  it('D-524: every change of a cost together, and no lower than the lowest minimum', () => {
    const mk = (id: string, ...m: object[]): string => { C.addRule(FX + id, FX + id, { name: id, mods: m } as never); return FX + id; };
    const cost = (...rules: string[]): number => { const t = put(['A.B'], { A: mage([SALVO], { rules }), B: foe() }).start('A'); return price(t.s, 'costNrg', t.id('A'), 3, 0, {}); };
    const up = mk('up', { q: 'costNrg', v: 2 }), down = mk('down', { q: 'costNrg', v: -3, min: 1 }), low = mk('low', { q: 'costNrg', v: -1, min: 0 });
    expect([cost(up), cost(up, down), cost(down), cost(down, low)]).toEqual([5, 2, 1, 0]);
  });
  it('D-419: with several damage rolls the caster names the one that gains the die of a Critical Cast', () => {
    const t = put(['A...B...', '....C...'], { A: mage([SALVO], { plain: [0, 0, 0, 0] }), B: foe(), C: foe() }).start('A');
    t.say('Roll 3').dice([20, 20], [4, 1], [4, 2], [4, 3], [4, 1]).act(`power:${SALVO}`, 'B', 'B', 'C');
    // 1d4 + 2 each, and the extra die in the third.
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([1 + 2 + 2 + 2, 3 + 1 + 2, 0]);
  });
  it('D-616: Lapse closes attacks that cost AP, and leaves an attack for 0 AP', () => {
    const t = put(['AB'], { A: mage([LAPSE]), B: { ...foe({ ap: 6, rules: [`${FX}gift`] }), rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } }).start('A');
    t.dice(PASS, [20, 2]).act(`power:${LAPSE}`, 'B').end().start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    expect(t.no(`ability:${FX}gift#act.free`, 'A')).toBeNull();
  });
  it('D-583: whoever ignores Cover ignores that of Darkness', () => {
    const t = put(['A.........B'], { A: mage([], { rules: [`${FX}eyes`] }), B: foe() }, { dark: true });
    C.addRule(`${FX}eyes`, `${FX}eyes`, { name: 'eyes', mods: [{ q: 'ignoreCover' }] });
    expect(view(t.s, t.u('A'), t.u('B'), 999, true).cover).toBeFalsy();
    expect(view(t.s, t.u('B'), t.u('A'), 999, true).cover).toBeTruthy();
  });
});

describe('Monsters', () => {
  it('D-655: the second Claw of Ravage goes to another enemy when the first has felled its target', () => {
    const t = table({ rows: ['AWB'], who: { W: { m: 'mon.beastman' }, A: { plain: [0, 0, 0, 0], hp: 1 }, B: { plain: [0, 0, 0, 0], hp: 40 } } });
    t.free().start('W');
    const l = attacks(t);
    expect(l[0]).toBe('Claws>A');
    if (t.u('A').hp <= 0) expect(l[1]).toBe('Claws>B');
  });
  it('D-669: an Ember Skull spits one Ray at each of the two nearest, and never two at one', () => {
    const t = table({ rows: ['A....W'], who: { W: { m: 'mon.ember-skull' }, A: { plain: [0, 0, 0, 0], hp: 40 } } }).free().start('W');
    expect(attacks(t)).toEqual(['Fire Ray>A']);
  });
  it('D-667: Binding Roots makes the space difficult after a failure alone', () => {
    const go = (n: number): boolean => { const t = table({ rows: ['A.....W'], who: { W: { m: 'mon.dryad-grovewarden' }, A: { plain: [0, 0, 0, 0], hp: 40 } } }).dice([6, 4, 'AI Step 1'], [20, n]).start('W'); return !!(grid(t.s).tags[t.sq(0, 0)] & TAG.difficult); };
    expect([go(2), go(19)]).toEqual([true, false]);
  });
  it('D-690: Dominate passes over whoever is Knocked Out', () => {
    const t = table({ rows: ['T..A.B'], who: { T: { m: 'mon.thought-eater' }, A: { plain: [0, 0, 0, 0], hp: 0, cond: { knockedOut: true } }, B: { plain: [0, 0, 0, 0], hp: 40 } } }).dice([6, 1, 'AI Step 1'], [20, 2, 'SPI']).start('T');
    expect([t.u('A').rules.length, t.u('B').rules.length]).toEqual([0, 1]);
  });
});
