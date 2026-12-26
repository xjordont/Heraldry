import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { sum } from '../../src/engine/query.ts';
import { heal } from '../../src/engine/unit.ts';

const FULL = 'fx.audit-arcane-3.full', COLD = 'fx.audit-arcane-3.cold', STAY = 'fx.audit-arcane-3.stay', TWICE = 'fx.audit-arcane-3.push';
beforeAll(async () => {
  await ready('arcane-3', 'arcane-2', 'arcane-1', 'general', 'monsters-5');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
  C.addRule(COLD, COLD, { name: 'Fireproof', mods: [{ q: 'immune', v: 'fire' }] });
  // The words of Deathless Rage (2807): "when you would be reduced to 0 HP, you are reduced to 1 HP instead".
  C.addRule(STAY, STAY, { name: 'Stays up', on: [{ at: 'zeroBefore', once: 'round', do: [{ op: 'survive', to: 'self', hp: 1 }] }] });
  C.addRule(TWICE, TWICE, { name: 'Hears a Push', on: [{ at: 'forcedEnd', who: 'any', if: "e('how') == 'push'", do: [{ op: 'thp', to: 'self', n: 7 }] }] });
});
const p = (s: string): string => `pow.arcane.${s}`;
const cast = (s: string): string => `power:pow.arcane.${s}`;
const mage = (s: string | string[], x: Partial<Who> = {}, int = 2): Who => ({ plain: [0, 0, int, 0], ap: 9, nrg: 9, hp: 40, luck: 0, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(p), lvl: 5, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ap: 9, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const boss = (t: Table, who: string): Table => t.set((s) => { const u = s.units[t.id(who)]; u.mon = { ...u.mon, boss: true } as never; });
const at = (x: number, y: number): never => ({ at: [x, y] }) as never;
const line = (y: number, dir: number): never => ({ at: [0, y], dir }) as never;
const emp = { opts: ['emp:0'] };
const OK: [number, number] = [20, 15], CRIT: [number, number] = [20, 20];
const offered = (t: Table, word: string): boolean => t.asked.some((a) => a.options.some((o) => o.label.includes(word)) || a.title.includes(word));
const walk = (t: Table, who: string): number => speedOf(t.s, t.u(who), 'walk');
const d8 = (n: number, r = 2): [number, number][] => Array.from({ length: n }, () => [8, r]);
const d6 = (n: number, r = 2): [number, number][] => Array.from({ length: n }, () => [6, r]);

describe('audit of arcane Tier 3', () => {
  it('audit pow.arcane.meteor-impact (5783): one immune to fire still suffers the arcane part, and a Critical Cast adds one d6 of fire', () => {
    const t = put(['A.......', '..BC....'], { A: mage('meteor-impact'), B: foe({ rules: [COLD] }), C: foe() }).start('A').dice(CRIT, ...d6(5, 2), [6, 3], [6, 4]).act(cast('meteor-impact'), at(3, 1));
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([7, 19, 0]);
  });
  it('audit pow.arcane.chain-lightning (5790): nobody is hit twice, a third beyond 20" of the caster is out, and one target will do ("up to 3")', () => {
    const t = put(['A..................B...C'], { A: mage('chain-lightning'), B: foe(), C: foe() }).start('A');
    expect([t.no(cast('chain-lightning'), 'B', ['C']), t.no(cast('chain-lightning'), 'B', ['B'])]).toEqual([expect.any(String), expect.any(String)]);
    t.dice(OK, ...d6(4)).act(cast('chain-lightning'), 'B', []);
    expect([lost(t, 'B'), t.left]).toEqual([10, 0]);
  });
  it('audit pow.arcane.disintegrate (5797): one who is left on 1 HP "instead" was never reduced to 0 HP, so nothing forbids it', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 5, rules: [STAY] }) }).start('A').dice(OK, ...d8(6)).act(cast('disintegrate'), 'B');
    expect([t.u('B').hp, conds(t, 'B'), t.u('B').rules.some((r) => r.r.includes('disintegrate')), t.left]).toEqual([1, [], false, 0]);
  });
  it('audit pow.arcane.disintegrate (5797): the Injuries Roll of the victim is made, but returns nobody to 1 HP', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 5 }) }).start('A').dice(OK, ...d8(6), [20, 18]).act(cast('disintegrate'), 'B');
    expect([t.u('B').hp, t.u('B').wounds, t.left]).toEqual([0, 1, 0]);
  });
  it('audit pow.arcane.disintegrate (5797): the Empower asks nothing of one who fell', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 5 }) }).start('A').dice(OK, ...d8(6), [20, 18]).act(cast('disintegrate'), 'B', emp);
    expect([t.u('B').ap, t.left]).toEqual([t.u('B').ap, 0]);
    expect(t.evs('check').filter((e) => e.u === t.id('B'))).toHaveLength(0);
  });
  it('audit pow.arcane.time-break (5804): a failed cast gives nothing, takes nothing later, and is still the one cast of the round', () => {
    const t = put(['A...B'], { A: mage('time-break', { ap: 3 }), B: foe() }).start('A').dice([20, 5]).act(cast('time-break'));
    expect([t.u('A').ap, t.no(cast('time-break'))]).toEqual([2, expect.any(String)]);
    t.end().round().start('A');
    expect([t.u('A').ap, t.no(cast('time-break'))]).toEqual([3, null]);
  });
  it('audit pow.arcane.antimagic-zone (5809): a Reaction Power is a Power cast from inside as well, and a Spell from outside still reaches in', () => {
    const t = put(['A.........', '..........', '.....B....'], { A: mage(['antimagic-zone', 'arcane-overload']), B: mage('arcane-aegis', { side: 1 }) }).start('A').dice(OK).act(cast('antimagic-zone'), at(5, 2));
    t.say('Arcane Aegis').dice(OK, ...d8(3), [4, 1]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), t.u('B').nrg, t.left]).toEqual([8, 9, 0]);
  });
  it('audit pow.arcane.antimagic-zone (5809): suppressed is not ended: outside the zone the effect works again', () => {
    const t = put(['AP........', '..........', '..........', '..........'], { A: mage(['antimagic-zone', 'haste']), P: pal() }), was = walk(t, 'P');
    t.start('A').dice(OK).act(cast('haste'), 'P').dice(CRIT).act(cast('antimagic-zone'), at(2, 1));
    expect([walk(t, 'P') - was, t.no(cast('haste'), 'P')]).toEqual([0, expect.any(String)]);
    t.set((s) => { s.units[t.id('P')].sq = t.sq(9, 3); });
    expect(walk(t, 'P') - was).toBe(4);
    t.end().round();
    expect(t.s.zones).toHaveLength(1);
  });
  it('audit pow.arcane.gravity-well (5815): a wall is a Collision, the caster is pulled too, and one on the origin stays', () => {
    const t = put(['........A...', '....B#......', '......C.....'], { A: mage('gravity-well'), B: foe(), C: foe() }).start('A').free().dice(OK, [6, 1], [6, 1]);
    t.act(cast('gravity-well'), at(6, 2));
    expect(t.u('C').sq).toBe(t.sq(6, 2));
    expect(lost(t, 'C')).toBe(0);
    const w = put(['............', '...B#.......', '............', '........A...'], { A: mage('gravity-well'), B: foe() }).start('A').dice(OK, [6, 1], [6, 1]).act(cast('gravity-well'), at(5, 1));
    expect([w.u('B').sq, lost(w, 'B')]).toEqual([w.sq(3, 1), 0]);
    const me = put(['............', '...A........', '............'], { A: mage('gravity-well') }).start('A').dice(OK).act(cast('gravity-well'), at(4, 1));
    expect([me.u('A').sq, lost(me, 'A'), me.left]).toEqual([me.sq(4, 1), 0, 0]);
  });
  it('audit pow.arcane.gravity-well (5815): the Collision costs the one who was stopped, not one outside the area who stood in the way', () => {
    const t = put(['............', '............', '...PB.......', '............', 'A...........'], { A: mage('gravity-well'), B: foe(), P: pal() }).start('A').dice(OK, [6, 1], [6, 1]).act(cast('gravity-well'), at(4, 2));
    // P stands beside the origin, on which B stands: one step and it is stopped by B.
    expect([t.u('B').sq, lost(t, 'B'), t.u('P').sq, lost(t, 'P'), t.left]).toEqual([t.sq(4, 2), 0, t.sq(3, 2), 4, 0]);
  });
  it('audit pow.arcane.arcane-cataclysm (5822): eight squares wide and no more, and a failed cast hurts nobody', () => {
    const rows = Array.from({ length: 11 }, (_, y) => (y === 5 ? 'B.C..A...D.E' : '............'));
    const t = put(rows, { A: mage('arcane-cataclysm'), B: foe(), C: foe(), D: foe(), E: foe() }).start('A').dice(OK, ...d8(4), [8, 3]).act(cast('arcane-cataclysm'), at(5, 5));
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), lost(t, 'A')]).toEqual([0, 10, 10, 0, 3]);
    expect(t.evs('cast').at(-1)!.cells).toHaveLength(64);
    const no = put(rows, { A: mage('arcane-cataclysm'), C: foe(), B: foe(), D: foe(), E: foe() }).start('A').dice([20, 5]).act(cast('arcane-cataclysm'), at(5, 5));
    expect([lost(no, 'A'), lost(no, 'C'), no.left]).toEqual([0, 0, 0]);
  });
  it('audit pow.arcane.dominate-beast (5828): a Beast of a higher Level brings no Disadvantage, for it makes no Check, and a Boss keeps its own mind', () => {
    const t = put(['A.......W...'], { A: mage('dominate-beast', { rec: { lvl: 1 } }), W: { m: 'mon.dire-wolf', lvl: 9 } }).start('A').dice(OK).act(cast('dominate-beast'), 'W');
    expect([t.u('W').rules.length > 0, t.left]).toEqual([true, 0]);
    const b = boss(put(['A.......W...'], { A: mage('dominate-beast'), W: { m: 'mon.dire-wolf' } }), 'W').start('A').dice(OK).act(cast('dominate-beast'), 'W').free().end();
    b.stop = true; b.start('W');
    // It bites of its own accord: the only question is how A answers the Bite.
    expect(b.s.ask?.title).toBe('Bite');
  });
  it('audit pow.arcane.dominate-beast (5828): it is over with that one activation', () => {
    const t = put(['A.......W...'], { A: mage('dominate-beast'), W: { m: 'mon.dire-wolf' } }).start('A').dice(OK).act(cast('dominate-beast'), 'W', emp).end().free().start('W').end();
    expect(t.u('W').rules.filter((r) => r.r.includes('dominate-beast'))).toHaveLength(0);
  });
  it('audit pow.arcane.absolute-spellbreak (5835): the NRG of an Empower is "spent on that Power" and comes back too, and a failed cast stops nothing', () => {
    const duel = (): Table => put(['A...B'], { A: mage('disintegrate'), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak');
    const t = duel().dice(OK).act(cast('disintegrate'), 'B', emp);
    expect([lost(t, 'B'), t.u('A').nrg, t.u('A').ap, t.left]).toEqual([0, 8, 6, 0]);
    const f = duel().dice([20, 5], OK, ...d8(6)).act(cast('disintegrate'), 'B');
    expect([lost(f, 'B'), f.u('A').nrg, f.u('B').ap, f.u('B').nrg]).toEqual([14, 1, 7, 6]);
  });
  it('audit pow.arcane.foresight (5841): your own failed Casting Check, and an enemy natural 20 on a Push against you', () => {
    const t = put(['AB'], { A: mage(['foresight', 'haste', 'arcane-dart']), B: foe() }).start('A').say('Foresight').dice([20, 5], OK, OK, [4, 2]).act(cast('arcane-dart'), 'B');
    expect([lost(t, 'B') > 0, t.u('A').nrg, t.left]).toEqual([true, 3, 0]);
    const s = put(['.....', '.AB..', '.....'], { A: swing({ side: 0 }), B: mage('foresight', { side: 1 }) }).start('A').say('Foresight').free();
    s.dice([20, 20], OK, [20, 2]).free().dice([20, 20], [20, 20], OK, [20, 2], [20, 2]);
    s.act('push', 'B');
    expect([s.u('B').sq, s.u('B').nrg]).toEqual([s.sq(2, 1), 3]);
  });
  it('audit pow.arcane.foresight (5841): an ally\'s failure is not yours', () => {
    const t = put(['AB', '.C'], { A: mage('mind-shatter'), B: foe(), C: mage('foresight', { side: 1 }) }).start('A').say('Foresight').dice(OK, ...d8(4), [20, 2]).act(cast('mind-shatter'), 'B');
    expect([t.u('C').nrg, t.u('B').ap, t.left]).toEqual([9, 7, 0]);
  });
  it('audit pow.arcane.storm-of-annihilation (5847): the Empower movement is a Push, for whatever listens for one', () => {
    const t = put(['..........', '..........', '..........', 'A...B.....', '..........'], { A: mage('storm-of-annihilation', { rules: [TWICE] }), B: foe() }).start('A').say('North').dice(OK, ...d6(6)).act(cast('storm-of-annihilation'), { at: [0, 3], dir: 3 * 24 + 9 } as never, emp);
    expect([t.u('B').sq, t.u('A').thp]).toEqual([t.sq(4, 1), 7]);
  });
  it('audit pow.arcane.storm-of-annihilation (5847): two enemies on the line are pushed each to a side of its own, and a wall stops the line', () => {
    const t = put(['............', '............', '............', 'A...B..C#.D.', '............', '............', '............'], { A: mage('storm-of-annihilation'), B: foe(), C: foe(), D: foe() }).start('A').say('North', 'South').dice(OK, ...d6(6)).act(cast('storm-of-annihilation'), { at: [0, 3], dir: 3 * 24 + 11 } as never, emp);
    expect([t.u('B').sq, t.u('C').sq, lost(t, 'D'), t.left]).toEqual([t.sq(4, 1), t.sq(7, 5), 0, 0]);
  });
  const spots = (t: Table): number[] => t.ask!.options.filter((o) => o.sq !== undefined).map((o) => o.sq!);
  it('audit pow.arcane.rift-step (5854): 18" and no farther, nothing behind a wall, 20" on a Critical Cast, and beside an enemy', () => {
    const go = (d: [number, number]): number[] => { const t = put(['A.B.....................', '.#......................'], { A: mage('rift-step'), B: foe() }).start('A').dice(d); t.stop = true; t.act(cast('rift-step')); return spots(t); };
    const l = go(OK);
    expect([l.includes(18), l.includes(19), l.includes(3), l.includes(2), go(CRIT).includes(20), go(CRIT).includes(21), l.includes(24 * 2 + 2)]).toEqual([true, false, true, false, true, false, false]);
  });
  it('audit pow.arcane.reality-warp (5859): the caster picks a square that the caster sees, and a Critical Cast adds a d6', () => {
    const t = put(['A.B.....', '........', '#####...', '........'], { A: mage('reality-warp'), B: foe() }).start('A').dice(CRIT, [20, 2], ...d6(3));
    t.stop = true; t.act(cast('reality-warp'), 'B');
    expect([t.ask!.side, spots(t).includes(10), spots(t).includes(11), spots(t).includes(t.sq(0, 3))]).toEqual([0, true, false, false]);
    t.answer(String(t.sq(10, 0)));
    expect([t.u('B').sq, lost(t, 'B'), t.left]).toEqual([10, 8, 0]);
  });
  it('audit pow.arcane.arcane-gate (5866): an enemy may use it as well, two gates are two squares, and a Critical Cast keeps them a round longer', () => {
    const t = put(['A.............', '..............', '.B............'], { A: mage('arcane-gate'), B: foe({ ap: 3 }) }).start('A');
    expect([t.no(cast('arcane-gate'), { sq: [t.sq(1, 1), t.sq(1, 1)] } as never), t.no(cast('arcane-gate'), { sq: [t.sq(1, 1)] } as never)]).toEqual([expect.any(String), expect.any(String)]);
    t.dice(CRIT).act(cast('arcane-gate'), { sq: [t.sq(1, 1), t.sq(12, 1)] } as never).end().round().start('B');
    const go = legal.actions(t.s, t.s.ask!.u).find((x) => !x.no && x.id.includes('act.step'))!.id;
    t.say('M1').act(go);
    expect([t.u('B').sq, t.u('B').ap]).toEqual([t.sq(12, 0), 3]);
    expect(t.end().round().s.zones).toHaveLength(0);
  });
  it('audit pow.arcane.arcane-gate (5866): no gate in a wall', () => {
    const t = put(['A.............', '...#..........'], { A: mage('arcane-gate') }).start('A');
    expect(t.no(cast('arcane-gate'), { sq: [t.sq(3, 1), t.sq(12, 1)] } as never)).not.toBeNull();
  });
  it('audit pow.arcane.prismatic-burst (5872): Immune still holds, allies are spared, and two equal dice leave no choice', () => {
    const t = put(['A.......', '..BP....'], { A: mage('prismatic-burst'), B: foe({ rules: [COLD] }), P: pal() }).start('A').dice(OK, [6, 1], [6, 1], ...d8(4)).act(cast('prismatic-burst'), at(3, 1), emp);
    expect([lost(t, 'B'), lost(t, 'P'), t.asked.filter((a) => a.title.includes('damage type')).length, t.left]).toEqual([0, 0, 0, 0]);
  });
  it('audit pow.arcane.mind-shatter (5879): a Monster fails without a roll, and a Knocked Out target is no trouble', () => {
    const t = put(['A.W'], { A: mage('mind-shatter'), W: { m: 'mon.ogre', hp: 40, lvl: 3 } }).start('A').dice(OK, ...d8(4)).act(cast('mind-shatter'), 'W');
    expect([lost(t, 'W'), t.left]).toEqual([10, 0]);
    const k = put(['AB'], { A: mage('mind-shatter'), B: foe({ hp: 3 }) }).start('A').free().act(cast('mind-shatter'), 'B');
    expect(k.s.ask).not.toBeNull();
  });
  it('audit pow.arcane.arcane-dominion (5885): damage that a Power of yours does later has the 1d6 too, and the caster\'s next 0 AP Power stays at 0', () => {
    const t = put(['A.........', '..........', '....B.....'], { A: mage(['arcane-dominion', 'gravity-knot', 'arcane-momentum']), B: foe() }).start('A').dice(OK).act(cast('arcane-dominion')).dice(OK).act(cast('gravity-knot'), at(4, 2));
    const ap = t.u('A').ap;
    t.dice(OK).act(cast('arcane-momentum'));
    expect([ap, t.u('A').ap]).toEqual([6, 6]);
    t.end().start('B').dice([6, 3], [6, 4]).move(2, 2);
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it('audit pow.arcane.arcane-dominion (5885): Dispel ends all of one casting, the +2 AV with it', () => {
    const t = put(['A...B'], { A: mage('arcane-dominion'), B: mage('dispel', { side: 1 }) }).start('A').dice(OK).act(cast('arcane-dominion'), emp);
    expect(sum(t.s, 'av', t.id('A'))).toBe(2);
    t.end().start('B').dice(OK).act(cast('dispel'));
    expect([sum(t.s, 'av', t.id('A')), t.u('A').rules.filter((r) => r.r.includes('dominion')).length]).toEqual([0, 0]);
  });
  it('audit pow.arcane.vacuum-sphere (5891): a Reaction is refused, a Push out of it counts, and the extra damage is not doubled by a second sphere elsewhere', () => {
    const t = put(['A.........', '..........', '....BC....', '..........'], { A: mage(['vacuum-sphere', 'arcane-overload']), B: mage('arcane-aegis', { side: 1 }), C: foe() }).start('A').dice(OK, ...d6(3)).act(cast('vacuum-sphere'), at(4, 2));
    t.say('Arcane Aegis').dice(OK, ...d8(3), [4, 1]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), t.u('B').nrg, t.left]).toEqual([8 + 8, 9, 0]);
    t.dice([6, 3]).run((g) => { g.push('forced', { u: t.id('B'), k: 'push', d: 2, pt: t.sq(5, 2), by: t.id('A'), sid: -1 }); });
    expect([lost(t, 'B'), t.left]).toEqual([16 + 5, 0]);
  });
  it('audit pow.arcane.null-lance (5898): a condition is not ended (R-192), and of two effects one stays', () => {
    const t = put(['A.B.C'], { A: mage(['null-lance']), B: foe({ cond: { slowed: true } }), C: { ...mage(['haste', 'arcane-dominion'], { side: 1 }) } }).start('C').dice(OK).act(cast('haste'), 'B').end();
    t.set((s) => { s.units[t.id('B')].rules.push({ ...s.units[t.id('B')].rules[0], id: 991, r: 'pow.arcane.arcane-ward#fx.audit-arcane-3.w', fx: 991 } as never); });
    const n = t.u('B').rules.length;
    t.start('A').dice(OK, ...d8(5)).act(cast('null-lance'), 'B');
    expect([lost(t, 'B'), n - t.u('B').rules.length, conds(t, 'B')]).toEqual([12, 1, ['slowed']]);
    const none = put(['A.B'], { A: mage('null-lance'), B: foe() }).start('A').dice(OK, ...d8(5)).act(cast('null-lance'), 'B');
    expect(lost(none, 'B')).toBe(12);
  });
  const fall = (x: Partial<Who> = {}): Table => put(['AB.....', '.P.....'], { A: swing({ side: 0 }), B: foe({ hp: 5 }), P: mage('chrono-reversal', { side: 1, ...x }) });
  it('audit pow.arcane.chrono-reversal (5904): a failed Casting Check saves nobody and costs all the same', () => {
    const t = fall().start('A').say('Chrono Reversal').dice([10, 6], [20, 5], [20, 6]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('P').ap, t.u('P').nrg, t.left]).toEqual([0, 7, 4, 0]);
  });
  it('audit pow.arcane.chrono-reversal (5904): it saves its caster too, against Disintegrate as well, for they never reach 0 HP', () => {
    const t = put(['A..B......'], { A: mage('disintegrate'), B: mage('chrono-reversal', { side: 1, hp: 5 }) }).start('A').say('Chrono Reversal', 'G1').dice(OK, ...d8(6), OK).act(cast('disintegrate'), 'B');
    expect([t.u('B').hp, t.u('B').sq, conds(t, 'B'), t.left]).toEqual([1, 6, ['slowed'], 0]);
  });
  it('audit pow.arcane.chrono-reversal (5904): 12" from the caster and no farther, and the space is one that the caster sees (R-198)', () => {
    const far = put(['AB...........P'], { A: swing({ side: 0 }), B: foe({ hp: 5 }), P: mage('chrono-reversal', { side: 1 }) }).start('A').say('Chrono Reversal', 'C1').dice([10, 6], OK).act('attack:0', 'B');
    expect(far.u('B').hp).toBe(1);
    const out = put(['AB............P'], { A: swing({ side: 0 }), B: foe({ hp: 5 }), P: mage('chrono-reversal', { side: 1 }) }).start('A').say('Chrono Reversal').dice([10, 6], [20, 6]).act('attack:0', 'B');
    expect([out.u('B').hp, out.u('P').nrg]).toEqual([0, 9]);
  });
  it('audit pow.arcane.absolute-spellbreak (5835): the reading of a scroll is no Power that is declared (R-81, R-110)', () => {
    const t = put(['A...B'], { A: foe({ side: 0, rec: { items: [{ e: 'scr.arcane.t1.scroll-of-thunderwave', q: 1 }], cls: 'cls.wizard', lvl: 5 } as never }), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak').free().act('item:0', at(1, 0));
    expect([t.u('B').ap, t.u('B').nrg]).toEqual([9, 9]);
  });

  // The closer's tests.
  const mend = (t: Table, who: string): number => { t.run((g) => { heal(g, g.s.units[t.id(who)], 5, {}); }); return t.u(who).hp; };
  it('audit pow.arcane.disintegrate (5797): closer: one who lay at 0 HP before was not reduced to it, so healing still helps them', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 0, cond: { knockedOut: true, prone: true } }) }).start('A').dice(OK, ...d8(6)).act(cast('disintegrate'), 'B');
    expect([t.u('B').hp, t.u('B').wounds, t.left]).toEqual([0, 1, 0]);
    expect(mend(t, 'B')).toBe(5);
  });
  it('audit pow.arcane.disintegrate (5797): closer: the ban holds in later activations of the round, for a second fall as well, and a Critical Cast adds a d8 and not a round', () => {
    const t = put(['AB', '.P'], { A: mage('disintegrate'), B: foe({ hp: 15 }), P: foe() }).start('A').dice(CRIT, ...d8(6), [8, 1], [20, 6]).act(cast('disintegrate'), 'B').end();
    expect([t.u('B').hp, t.left]).toEqual([0, 0]);
    t.start('P');
    expect(mend(t, 'B')).toBe(0);
    t.end().round();
    expect(mend(t, 'B')).toBe(5);
  });
  it('audit pow.arcane.disintegrate (5797): closer: when somebody steps in, they are the target, and the ban and the Check are theirs', () => {
    const t = put(['A.B', '..C'], { A: mage('disintegrate'), B: foe({ hp: 5 }), C: foe({ hp: 5, rules: ['gen.intercessor'] }) }).start('A').say('Intercessor').dice(OK, ...d8(6), [20, 6]).act(cast('disintegrate'), 'B', emp);
    expect([t.u('B').hp, t.u('C').hp, t.u('B').rules.some((r) => r.r.includes('disintegrate')), t.left]).toEqual([5, 0, false, 0]);
    expect(mend(t, 'C')).toBe(0);
  });
  it('audit pow.arcane.disintegrate (5797): closer: a Vengeful Rise (8552) leaves the Revenant "instead" at 1 HP, and then heals like anybody', () => {
    const t = put(['A...W'], { A: mage('disintegrate'), W: { m: 'mon.ashen-revenant', hp: 5, av: 0, lvl: 3 } }).start('A').free().dice(OK, ...d8(6)).act(cast('disintegrate'), 'W');
    expect([t.u('W').hp, t.u('W').at, mend(t, 'W')]).toEqual([1, 'in', 6]);
  });
  it('audit pow.arcane.absolute-spellbreak (5835): closer: Tier 3 of any Tradition, with nothing to refund for a Power that cost no NRG, and never more than was paid', () => {
    const t = put(['A...B'], { A: mage('time-break', { ap: 3, nrg: 4 }), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak').dice(OK).act(cast('time-break'));
    expect([t.u('A').ap, t.u('A').nrg, t.u('B').ap, t.u('B').nrg, t.left]).toEqual([2, 4, 7, 6, 0]);
    const m = mage([]), d = put(['A...B'], { A: { ...m, rec: { lvl: 5, powers: ['pow.divine.sacred-spark'] } }, B: mage('absolute-spellbreak', { side: 1 }) }).set((s) => { s.units[0].hp = 10; }).start('A').say('Absolute Spellbreak').free().dice(OK).act('power:pow.divine.sacred-spark', 'B');
    expect([d.u('A').hp, lost(d, 'B'), d.u('B').nrg]).toEqual([10, 0, 6]);
  });
  it('audit pow.arcane.absolute-spellbreak (5835): closer: 24" and no farther, not through a wall, and it stops a Reaction Power', () => {
    const go = (rows: string[]): number => put(rows, { A: mage('time-break'), B: mage('absolute-spellbreak', { side: 1 }) }).start('A').say('Absolute Spellbreak').free().dice(OK).act(cast('time-break')).u('B').nrg;
    expect([go(['A.......................B']), go(['A........................B']), go(['A.#B', '..#.', '..#.'])]).toEqual([6, 9, 9]);
    const r = put(['AB', 'C.'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }), C: mage('absolute-spellbreak') }).start('A').say('Arcane Aegis', 'Absolute Spellbreak').dice(OK, [10, 6]).act('attack:0', 'B');
    expect([lost(r, 'B'), r.u('B').nrg, r.u('C').ap, r.u('C').nrg, r.left]).toEqual([9, 6, 7, 6, 0]);
  });
  const ROOT = 'fx.audit-arcane-3.root';
  const storm = (rows: string[], who: Record<string, Who>): Table => { C.addRule(ROOT, ROOT, { name: 'Rooted', mods: [{ q: 'noForced', if: "e('kind') == 'push'" }] }); return put(rows, { A: mage('storm-of-annihilation'), ...who }).start('A').dice(OK, ...d6(6)); };
  const shoot = (t: Table, y: number): Table => t.act(cast('storm-of-annihilation'), { at: [0, y], dir: y * 24 + 11 } as never, emp);
  const LANE = ['............', '............', '............', 'A...........', '............', '............', '............', '............'];
  const lane = (y: number, x: number, c = 'W'): string[] => LANE.map((l, i) => (i === y ? l.slice(0, x) + c + l.slice(x + 1) : l));
  it('audit pow.arcane.storm-of-annihilation (5847): closer: a Large enemy on the line is not centred on it, so it goes to the side of its centre, unasked', () => {
    const w: Who = { m: 'mon.ogre', hp: 40, av: 0 };
    // An Ogre is Heavy, which no Push moves: this one is only Large.
    const light = (t: Table): Table => t.set((s) => { const u = s.units[t.id('W')]; u.rules = u.rules.filter((r) => r.r !== 'sa.heavy'); });
    const low = shoot(light(storm(lane(3, 5), { W: w })), 3), high = shoot(light(storm(lane(2, 5), { W: w })), 3);
    expect([low.u('W').sq, high.u('W').sq]).toEqual([low.sq(5, 5), high.sq(5, 0)]);
    expect([...low.asked, ...high.asked].filter((a) => a.title.includes('which side'))).toEqual([]);
  });
  it('audit pow.arcane.storm-of-annihilation (5847): closer: whoever no Push moves stays, a wall in the way is a Collision, and nobody asks about one who is gone', () => {
    const fast = shoot(storm(lane(3, 5, 'B'), { B: foe({ rules: [ROOT] }) }).say('North'), 3);
    expect([fast.u('B').sq, lost(fast, 'B')]).toEqual([fast.sq(5, 3), 14]);
    const wall = shoot(storm(lane(3, 5, 'B').map((l, i) => (i === 1 ? '.....#......' : l)), { B: foe() }).say('North'), 3);
    expect([wall.u('B').sq, wall.evs('collision').length, wall.evs('forced').at(-1)!.k]).toEqual([wall.sq(5, 2), 1, 'push']);
    const dead = shoot(storm(lane(3, 5), { W: { m: 'mon.goblin', hp: 3, av: 0 } }), 3);
    expect([dead.u('W').at === 'in', dead.asked.filter((a) => a.title.includes('which side')).length]).toEqual([false, 0]);
  });
  it('audit pow.arcane.arcane-dominion (5885): closer: a caster in their own area does not take the 1d6 out of the one shared roll (5282), and each roll of a chain has its own 1d6', () => {
    const t = put(['..........', '..A.......', '..........', '....B.....', '..........'], { A: mage(['arcane-dominion', 'shatter']), B: foe() }).start('A').dice(OK).act(cast('arcane-dominion'));
    t.dice(OK, [8, 2], [8, 3], [6, 4]).act(cast('shatter'), at(3, 2));
    expect([lost(t, 'B'), lost(t, 'A'), t.u('A').ap, t.left]).toEqual([11, 11, 9 - 2 - 1, 0]);
    // The 1d8 that the caster of a Cataclysm suffers is no part of it.
    const y = put(['.........', '.........', '.........', '.........', '....A.B..', '.........', '.........', '.........', '.........'], { A: mage(['arcane-dominion', 'arcane-cataclysm']), B: foe() }).set((s) => { s.units[0].nrg = 12; }).start('A').dice(OK).act(cast('arcane-dominion')).set((s) => { s.units[0].nrg = 9; });
    y.dice(OK, ...d8(4), [6, 3], [8, 5]).act(cast('arcane-cataclysm'), at(4, 4));
    expect([lost(y, 'B'), lost(y, 'A'), y.left]).toEqual([13, 5, 0]);
    const c = put(['A....B.......', '........C....'], { A: mage(['arcane-dominion', 'chain-spark']), B: foe(), C: foe() }).start('A').dice(OK).act(cast('arcane-dominion'));
    c.dice(OK, [6, 1], [6, 1], [6, 3], [4, 1], [4, 2], [6, 4]).act(cast('chain-spark'), 'B', ['C']);
    expect([lost(c, 'B'), lost(c, 'C'), c.left]).toEqual([7, 9, 0]);
  });
  it('audit pow.arcane.arcane-dominion (5885): closer: not the attack of the caster, a Reaction Power is cheaper too, and two castings give one 1d6', () => {
    const m = mage(['arcane-dominion', 'absolute-spellbreak', 'arcane-dart']);
    const t = put(['AB'], { A: { ...m, rec: { ...m.rec, items: [{ e: 'wpn.quarterstaff', q: 1 }] } }, B: foe() }).start('A').dice(OK).act(cast('arcane-dominion')).dice(OK).act(cast('arcane-dominion'));
    expect(t.u('A').ap).toBe(9 - 2 - 1);
    t.dice(OK, [4, 2], [6, 5]).act(cast('arcane-dart'), 'B');
    // An Arcane Dart is 1d4, without INT (5475).
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
    t.free().act('attack:0', 'B');
    expect(JSON.stringify(t.evs('damage').at(-1))).not.toContain('"arcane"');
    // One casting alone, for a second one is a second effect that saves AP (5335).
    const r = put(['A.B'], { A: m, B: mage('arcane-dart', { side: 1 }) }).start('A').dice(OK).act(cast('arcane-dominion')).end(), ap = r.u('A').ap;
    r.start('B').say('Absolute Spellbreak').dice(OK).act(cast('arcane-dart'), 'A');
    expect([lost(r, 'A'), ap - r.u('A').ap, r.u('A').nrg, r.left]).toEqual([0, 1, 3, 0]);
  });
});

describe('sweep 2: Disintegrate, Storm of Annihilation, and Arcane Dominion', () => {
  it('sweep pow.arcane.disintegrate (5801): in the next round healing brings them back', () => {
    const t = put(['AB'], { A: mage('disintegrate'), B: foe({ hp: 5 }) }).start('A').dice(OK, ...d8(6), [20, 18]).act(cast('disintegrate'), 'B').free();
    const mend = (): number => { t.run((g) => { heal(g, g.s.units[t.id('B')], 4); }); return t.u('B').hp; };
    expect([mend(), (t.end().round(), mend())]).toEqual([0, 4]);
  });
  it('sweep pow.arcane.disintegrate (5802, 9.1): a Monster fails the Check of the Empower, and suffers the substitute for lost AP', () => {
    const go = (o?: { opts: string[] }): boolean => { const t = put(['A.W'], { A: mage('disintegrate'), W: { m: 'mon.dire-wolf', hp: 90 } }).start('A').dice(OK, ...d8(6)).act(cast('disintegrate'), 'W', ...(o ? [o] : [])); expect(t.left).toBe(0); return !!(t.u('W').mon!.shaken || t.u('W').mon!.shakenNow); };
    expect([go(), go(emp)]).toEqual([false, true]);
  });
  it('sweep pow.arcane.storm-of-annihilation (5851): from a diagonal line they are Pushed on the other diagonal, one square of 1.5", and allies on the line suffer nothing', () => {
    const t = put(['A.........', ...Array<string>(2).fill('..........'), '...B......', '..........', '.....C....', ...Array<string>(4).fill('..........')], { A: mage('storm-of-annihilation'), B: foe(), C: pal() }).start('A').say('North');
    t.dice(OK, ...d6(6)).act(cast('storm-of-annihilation'), { at: [0, 0], dir: 9 * 24 + 9 } as never, emp);
    expect([t.u('B').sq, lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([t.sq(4, 2), 14, 0, 0]);
  });
  it('sweep pow.arcane.arcane-dominion (5888): "your Powers" are those of every tradition', () => {
    const m = mage([]), t = put(['A.B'], { A: { ...m, rec: { ...m.rec, powers: [p('arcane-dominion'), 'pow.divine.heavens-spear'] } }, B: foe({ hp: 90 }) }).set((s) => { s.units[0].nrg = 20; }).start('A').dice(OK).act(cast('arcane-dominion'));
    const ap = t.u('A').ap;
    t.dice(OK, ...d6(5), [6, 4]).act('power:pow.divine.heavens-spear', { at: [0, 0], dir: 9 } as never);
    expect([ap - t.u('A').ap, 90 - t.u('B').hp, t.left]).toEqual([2, 14, 0]);
  });
});
