import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { sum } from '../../src/engine/query.ts';

const FULL = 'fx.audit-arcane-2.full', COLD = 'fx.audit-arcane-2.cold', FAST = 'fx.audit-arcane-2.fast', ANCHOR = 'fx.audit-arcane-2.anchor';
beforeAll(async () => {
  await ready('arcane-2', 'arcane-1', 'arcane-3', 'sorcery-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
  C.addRule(COLD, COLD, { name: 'Fireproof', mods: [{ q: 'immune', v: 'fire' }] });
  C.addRule(FAST, FAST, { name: 'Free limbs', mods: [{ q: 'condImmune', v: 'immobilized' }] });
  C.addRule(ANCHOR, ANCHOR, { name: 'Anchored', mods: [{ q: 'noTeleport' }] });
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

describe('audit of arcane Tier 2', () => {
  it('audit pow.arcane.fireball (5648): a failed cast still costs everything, and a Critical Cast adds one d6 to the Empowered roll', () => {
    const no = put(['A.......', '..B.....'], { A: mage('fireball'), B: foe() }).start('A').dice([20, 9]).act(cast('fireball'), at(3, 1));
    expect([lost(no, 'B'), no.u('A').ap, no.u('A').nrg, no.left]).toEqual([0, 7, 4, 0]);
    const t = put(['A.......', '..B.....'], { A: mage('fireball'), B: foe() }).start('A').dice(CRIT, [6, 1], [6, 1], [6, 1], [6, 1], [6, 2]).act(cast('fireball'), at(3, 1), emp);
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
  });
  it('audit pow.arcane.fireball (5648): a Large enemy with one square inside is hit once, and an origin 25" away is out of range', () => {
    const t = put(['A.......', '........', '.....W..'], { A: mage('fireball'), W: { m: 'mon.ogre', hp: 40, av: 0 } }).start('A').dice(OK, [6, 1], [6, 2], [6, 3]).act(cast('fireball'), at(3, 1));
    expect([lost(t, 'W'), t.evs('damage').length, t.left]).toEqual([8, 1, 0]);
    const far = put(['A.........................B..'], { A: mage('fireball'), B: foe() }).start('A');
    expect([far.no(cast('fireball'), at(25, 0)), far.no(cast('fireball'), at(24, 0))]).toEqual([expect.any(String), null]);
  });
  it('audit pow.arcane.lightning-line (5655): Blocking Terrain stops the line, and an ally on it is spared', () => {
    const t = put(['A..PB.#..C'], { A: mage('lightning-line'), B: foe(), C: foe(), P: pal() }).start('A').dice(OK, [6, 2], [6, 3]).act(cast('lightning-line'), line(0, 1));
    expect([lost(t, 'B'), lost(t, 'P'), lost(t, 'C'), t.left]).toEqual([7, 0, 0, 0]);
  });
  it('audit pow.arcane.ice-prison (5662): AP spent on a Reaction counts, and it comes before the next AP is spent', () => {
    const t = put(['ABP'], { A: mage('ice-prison'), B: foe(), P: swing({ side: 0 }) }).start('A').dice(OK, [20, 2]).act(cast('ice-prison'), 'B').end();
    t.start('P').say('react.dodge').dice([8, 5], [10, 3], [20, 19]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.left]).toEqual([7, 8, 0]);
    t.end().start('B').dice([20, 3], [20, 3]).act('push', 'P');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('audit pow.arcane.ice-prison (5662): no damage for one who cannot be Immobilized, but the Empower still takes 1 AP', () => {
    const t = put(['AB'], { A: mage('ice-prison'), B: swing({ rules: [FAST] }) }).start('A').dice(OK, [20, 2]).act(cast('ice-prison'), 'B', emp);
    expect([conds(t, 'B'), t.u('B').ap]).toEqual([[], 8]);
    t.end().start('B').dice([10, 3]).act('attack:0', 'A');
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
  });
  it('audit pow.arcane.ice-prison (5662): a Boss is shaken in place of Immobilized, and a Monster of a higher Level brings Disadvantage', () => {
    const t = boss(put(['A.W'], { A: mage('ice-prison'), W: { m: 'mon.goblin' } }), 'W').start('A').dice(OK).act(cast('ice-prison'), 'W');
    expect([conds(t, 'W').includes('immobilized'), t.left]).toEqual([false, 0]);
    const high = put(['A.W'], { A: mage('ice-prison', { rec: { lvl: 1 } }), W: { m: 'mon.goblin', lvl: 9 } }).start('A').dice([20, 15], [20, 2]).act(cast('ice-prison'), 'W');
    expect([conds(high, 'W'), high.left]).toEqual([[], 0]);
  });
  it('audit pow.arcane.web-field (5669): a Monster that starts there is caught without a roll, and leaving costs double', () => {
    const t = put(['A.........', '..........', '....W.....', '..........'], { A: mage('web-field'), W: { m: 'mon.goblin' } }).start('A').dice(OK).act(cast('web-field'), at(5, 2)).end().free().start('W');
    expect([conds(t, 'W'), t.u('W').sq]).toEqual([['immobilized'], t.sq(4, 2)]);
    const u = put(['A.........', '..........', '....B.....', '..........'], { A: mage('web-field'), B: foe() }).start('A').dice(OK).act(cast('web-field'), at(5, 2)).end().dice([20, 19]).start('B');
    // 5" of Speed: two squares of 2" each, and not three.
    const goes = (x: number): boolean => { try { put(['A.........', '..........', '....B.....', '..........'], { A: mage('web-field'), B: foe() }).start('A').dice(OK).act(cast('web-field'), at(5, 2)).end().dice([20, 19]).start('B').move(x, 2); return true; } catch { return false; } };
    expect([walk(u, 'B'), goes(6), goes(7)]).toEqual([10, true, false]);
  });
  it('audit pow.arcane.web-field (5669): a Critical Cast can hold it for one more round', () => {
    const t = put(['A.........', '..........', '....B.....'], { A: mage('web-field'), B: foe() }).start('A').dice(CRIT).act(cast('web-field'), at(5, 2)).end().round();
    expect(t.s.zones).toHaveLength(1);
    expect(t.round().s.zones).toHaveLength(0);
  });
  it('audit pow.arcane.dispel (5675): a Critical Cast ends one more effect (5326)', () => {
    const t = put(['...........', 'A.........B'], { A: mage(['web-field', 'arcane-barrier', 'dispel']), B: foe() }).start('A');
    t.dice(OK).act(cast('arcane-barrier'), { at: [5, 0], dir: t.sq(5, 1) } as never).dice(OK).act(cast('web-field'), at(2, 1));
    expect(t.s.zones).toHaveLength(2);
    t.dice(CRIT).act(cast('dispel'));
    expect(t.s.zones).toHaveLength(0);
  });
  it('audit pow.arcane.dispel (5675): a plain cast ends exactly one of two, and a core condition is nothing to end (R-192)', () => {
    const t = put(['...........', 'A.........B'], { A: mage(['web-field', 'arcane-barrier', 'dispel']), B: foe() }).start('A');
    t.dice(OK).act(cast('arcane-barrier'), { at: [5, 0], dir: t.sq(5, 1) } as never).dice(OK).act(cast('web-field'), at(2, 1)).dice(OK).act(cast('dispel'));
    expect(t.s.zones).toHaveLength(1);
    const c = put(['A..B'], { A: mage('dispel'), B: foe({ cond: { slowed: true, frightened: true } }) }).start('A');
    expect(c.no(cast('dispel'))).not.toBeNull();
  });
  it('audit pow.arcane.arcane-barrier (5682): it hides the caster too, forced movement collides with it, and a Critical Cast keeps it a round longer', () => {
    const t = put(['.........', 'A...B....', '.........', '.........', '.........', '.........', '.........'], { A: mage('arcane-barrier'), B: mage('arcane-dart', { side: 1 }) }).start('A');
    t.dice(CRIT).act(cast('arcane-barrier'), { at: [2, 0], dir: t.sq(2, 1) } as never).end().start('B');
    expect(t.no(cast('arcane-dart'), 'A')).not.toBeNull();
    t.run((g) => { g.push('forced', { u: t.id('B'), k: 'push', d: 4, pt: t.sq(8, 1), by: -1, sid: -1 }); });
    expect([t.u('B').sq, t.evs('collision').length]).toEqual([t.sq(3, 1), 1]);
    t.end().round();
    expect(t.s.zones).toHaveLength(1);
    expect(t.round().s.zones).toHaveLength(0);
  });
  it('audit pow.arcane.haste (5689): two casters give one +2" and one AP (500, 5335)', () => {
    const t = put(['APC'], { A: mage('haste'), C: mage('haste'), P: pal({ ap: 3 }) }), was = walk(t, 'P');
    t.start('A').dice(OK).act(cast('haste'), 'P').end().start('C').dice(OK).act(cast('haste'), 'P');
    expect([walk(t, 'P') - was, t.u('P').ap]).toEqual([4, 4]);
  });
  it('audit pow.arcane.haste (5689): a Critical Cast makes the Speed bonus +3", or keeps it for a round, and never adds AP', () => {
    const go = (say: string): Table => put(['AP'], { A: mage('haste'), P: pal({ ap: 3 }) }).start('A').say(say).dice(CRIT).act(cast('haste'), 'P');
    const t = go('critPlus'), was = walk(put(['AP'], { A: mage('haste'), P: pal() }), 'P');
    expect([walk(t, 'P') - was, t.u('P').ap]).toEqual([6, 4]);
    expect(walk(go('critExtend').end().round(), 'P') - was).toBe(4);
  });
  it('audit pow.arcane.shatter (5696): the caster in the area suffers as well, one roll for all, and a corner target goes straight out', () => {
    const t = put(['..........', '..A.......', '..........', '....B.....', '..........'], { A: mage('shatter'), B: foe() }).start('A');
    // The origin is (3, 2): the caster stands northwest of it and the foe southeast.
    t.dice(OK, [8, 2], [8, 3]).say('Southeast', 'Northwest').act(cast('shatter'), at(3, 2), emp);
    expect([lost(t, 'A'), lost(t, 'B'), t.left]).toEqual([7, 7, 0]);
    expect([t.u('A').sq, t.u('B').sq]).toEqual([t.sq(1, 0), t.sq(5, 4)]);
  });
  it('audit pow.arcane.phantom-strike (5703): a diagonal square is within 1" (2.6, owner), as is a space beside a Large target is, and it needs LOS', () => {
    const t = put(['............', 'A.....B.....', '............'], { A: mage('phantom-strike'), B: foe() }).start('A');
    expect([t.no(cast('phantom-strike'), 'B', [5, 0]), t.no(cast('phantom-strike'), 'B', [6, 0])]).toEqual([null, null]);
    const w = put(['............', 'A.....W.....', '............', '............'], { A: mage('phantom-strike'), W: { m: 'mon.ogre', hp: 40, av: 0 } }).start('A').dice(OK, [8, 2], [8, 3]).act(cast('phantom-strike'), 'W', [6, 3]);
    expect([w.u('A').sq, lost(w, 'W')]).toEqual([w.sq(6, 3), 7]);
    const wall = put(['....#.......', 'A...#.B.....', '....#.......'], { A: mage('phantom-strike'), B: foe() }).start('A');
    expect(wall.no(cast('phantom-strike'), 'B', [6, 0])).not.toBeNull();
  });
  it('audit pow.arcane.invisibility-veil (5709): a Trip ends it, a cast that is not harmful does not, and a Critical Cast keeps it for a round', () => {
    const veil = (d: [number, number] = OK): Table => put(['ABP'], { A: mage(['invisibility-veil', 'haste']), B: foe(), P: pal() }).start('A').dice(d).act(cast('invisibility-veil'));
    const trip = veil().free().act('trip:-1', 'B');
    expect(conds(trip, 'A')).not.toContain('invisible');
    expect(conds(veil().dice(OK).act(cast('haste'), 'P'), 'A')).toContain('invisible');
    const long = veil(CRIT).end().round();
    expect(conds(long, 'A')).toContain('invisible');
    expect(conds(long.round(), 'A')).toEqual([]);
  });
  it('audit pow.arcane.spellbreak (5714): it stops a Sorcery, costs its price when it fails, and cannot be cast through a wall', () => {
    const duel = (rows: string[]): Table => put(rows, { A: mage('arcane-overload'), C: foe({ side: 1 }), B: mage('spellbreak', { side: 1 }) }).start('A').say('Spellbreak');
    const fail = duel(['A.C.B']).dice([20, 5], OK, [8, 2], [8, 2], [8, 2], [4, 1]).act(cast('arcane-overload'), 'C');
    expect([lost(fail, 'C'), fail.u('B').ap, fail.u('B').nrg, fail.left]).toEqual([8, 8, 6, 0]);
    const wall = duel(['A.C#B', '...#.', '...#.']).dice(OK, [8, 2], [8, 2], [8, 2], [4, 1]).act(cast('arcane-overload'), 'C');
    expect([lost(wall, 'C'), wall.u('B').nrg]).toEqual([8, 9]);
    const [sorc] = [...C.powers.keys()].filter((k) => k.startsWith('pow.sorcery.') && !C.powers.get(k)!.react && (C.powers.get(k)!.spec.target ?? []).length === 1 && C.powers.get(k)!.spec.target![0].t === 'unit' && C.powers.get(k)!.spec.target![0].who === 'any');
    if (sorc) {
      const t = put(['A.B'], { A: { ...mage([]), rec: { powers: [sorc], lvl: 9 } }, B: mage('spellbreak', { side: 1 }) }).start('A').say('Spellbreak').dice(OK);
      t.act(`power:${sorc}`, 'B');
      expect([lost(t, 'B'), t.u('B').nrg, t.left]).toEqual([0, 6, 0]);
    }
  });
  it('audit pow.arcane.arcane-aegis (5720): it answers an area, for you alone, and a Critical Cast adds 1', () => {
    const t = put(['A.......', '..BC....'], { A: mage('fireball'), B: mage('arcane-aegis', { side: 1 }), C: foe() }).start('A').say('Arcane Aegis');
    t.dice(OK, CRIT, [6, 4], [6, 4], [6, 4], [8, 3]).act(cast('fireball'), at(3, 1));
    expect([lost(t, 'C'), lost(t, 'B'), t.left]).toEqual([14, 14 - 6, 0]);
  });
  it('audit pow.arcane.arcane-aegis (5720): the +1 AV is gone in the next round, and a failed cast gives neither', () => {
    const t = put(['AB'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }) }).start('A').say('Then +1 AV').dice(OK, [10, 6], [8, 3]).act('attack:0', 'B');
    expect(sum(t.s, 'av', t.id('B'))).toBe(1);
    expect(sum(t.end().round().s, 'av', t.id('B'))).toBe(0);
    const f = put(['AB'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }) }).start('A').say('Then +1 AV').dice([20, 5], [10, 6]).act('attack:0', 'B');
    expect([lost(f, 'B'), sum(f.s, 'av', f.id('B')), f.u('B').nrg]).toEqual([9, 0, 5]);
  });
  it('audit pow.arcane.blink (5727): not against a Power, never farther than 4", and a Critical Cast makes that 6"', () => {
    const p1 = put(['A..B'], { A: mage('arcane-overload'), B: mage('blink', { side: 1 }) }).start('A').say('Blink').free().act(cast('arcane-overload'), 'B');
    expect(p1.u('B').nrg).toBe(9);
    const far = (d: [number, number]): number => {
      const t = put(['AB.......', '.........'], { A: swing({ side: 0 }), B: mage('blink', { side: 1 }) }).start('A').say('Blink').free().dice(d);
      t.stop = true; t.act('attack:0', 'B');
      for (let i = 0; i < 6 && t.ask && !t.ask.title.includes('teleport'); i++) t.answer((t.ask.options.find((o) => o.label.includes('Blink')) ?? t.ask.options[0]).id);
      return Math.max(...t.ask!.options.filter((o) => o.sq !== undefined).map((o) => (o.sq! < 24 ? o.sq! - 1 : 0)));
    };
    expect([far(OK), far(CRIT)]).toEqual([4, 6]);
  });
  it('audit pow.arcane.chain-spark (5733): a secondary beyond 18" of the caster is out (R-189), and a Critical Cast adds a d6 to the first roll alone', () => {
    const t = put(['A...............B...C'], { A: mage('chain-spark'), B: foe(), C: foe() }).start('A');
    expect([t.no(cast('chain-spark'), 'B', ['C']), t.no(cast('chain-spark'), 'B', [])]).toEqual([expect.any(String), null]);
    const c = put(['A....B.......', '........C....'], { A: mage('chain-spark'), B: foe(), C: foe() }).start('A').dice(CRIT, [6, 1], [6, 1], [6, 2], [4, 1], [4, 2]).act(cast('chain-spark'), 'B', ['C']);
    expect([lost(c, 'B'), lost(c, 'C'), c.left]).toEqual([6, 5, 0]);
  });
  it('audit pow.arcane.sleep (5740): a Critical Cast adds one more target, a Boss does not sleep, and a Monster fails without a roll', () => {
    const t = put(['A.B.......', '.........C'], { A: mage('sleep'), B: foe(), C: foe() }).start('A').say('C').dice(CRIT, [20, 2], [20, 2]).act(cast('sleep'), 'B');
    expect([conds(t, 'B'), conds(t, 'C'), t.left]).toEqual([['sleeping', 'prone'], ['sleeping', 'prone'], 0]);
    const m = put(['A.W'], { A: mage('sleep'), W: { m: 'mon.goblin' } }).start('A').dice(OK).act(cast('sleep'), 'W');
    expect(conds(m, 'W')).toContain('sleeping');
    const b = boss(put(['A.W'], { A: mage('sleep'), W: { m: 'mon.goblin' } }), 'W').start('A').dice(OK).act(cast('sleep'), 'W');
    expect(conds(b, 'W')).not.toContain('sleeping');
  });
  it('audit pow.arcane.mana-shield (5747): it does not add up with Temporary HP that is there (1586), and it takes damage first', () => {
    const t = put(['APB'], { A: mage('mana-shield'), P: pal({ thp: 5 }), B: swing() }).start('A').dice(OK).act(cast('mana-shield'), 'P');
    expect(t.u('P').thp).toBe(12);
    t.end().start('B').dice([10, 6]).act('attack:0', 'P');
    expect([t.u('P').thp, lost(t, 'P')]).toEqual([3, 0]);
    const high = put(['AP'], { A: mage('mana-shield'), P: pal({ thp: 15 }) }).start('A').dice(OK).act(cast('mana-shield'), 'P');
    expect(high.u('P').thp).toBe(15);
  });
  it('audit pow.arcane.gravity-knot (5753): forced movement out of it counts, for an ally and for the caster as well', () => {
    const t = put(['..........', '...AP.....', '..........'], { A: mage('gravity-knot'), P: pal() }).start('A').dice(OK).act(cast('gravity-knot'), at(3, 1));
    expect([conds(t, 'A'), conds(t, 'P')]).toEqual([['slowed'], ['slowed']]);
    t.dice([6, 3]).run((g) => { g.push('forced', { u: t.id('P'), k: 'push', d: 2, pt: t.sq(3, 1), by: -1, sid: -1 }); });
    expect(lost(t, 'P')).toBe(5);
    t.dice([6, 1]).move(1, 1);
    expect([lost(t, 'A'), t.left]).toEqual([3, 0]);
  });
  it('audit pow.arcane.elemental-conversion (5760): every part of an Arcane Spell changes, the second type of Meteor Impact too', () => {
    const t = put(['A.......', '..B.....', '........'], { A: mage(['elemental-conversion', 'meteor-impact']), B: foe({ rules: [COLD] }) }).start('A');
    t.say('Fire').dice(OK).act(cast('elemental-conversion')).dice(OK, [6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1]).act(cast('meteor-impact'), at(3, 1));
    expect(lost(t, 'B')).toBe(0);
  });
  it('audit pow.arcane.elemental-conversion (5760): what an Arcane Spell leaves behind changes as well', () => {
    const k = put(['A.........', '..........', '....B.....'], { A: mage(['elemental-conversion', 'gravity-knot']), B: foe({ rules: [COLD] }) }).start('A').say('Fire').dice(OK).act(cast('elemental-conversion')).dice(OK).act(cast('gravity-knot'), at(4, 2)).end().start('B').dice([6, 3]).move(2, 2);
    expect([lost(k, 'B'), k.left]).toEqual([0, 0]);
  });
  it('audit pow.arcane.elemental-conversion (5760): an ally\'s Spell keeps its type, and a Critical Cast keeps the change for a round', () => {
    const t = put(['A.B.C'], { A: mage(['elemental-conversion', 'arcane-dart']), C: mage('arcane-dart'), B: foe({ rules: [COLD] }) }).start('A').say('Fire').dice(CRIT).act(cast('elemental-conversion')).end().start('C').dice(OK, [4, 2]).act(cast('arcane-dart'), 'B');
    expect(lost(t, 'B')).toBeGreaterThan(0);
    const was = lost(t, 'B');
    t.end().round().start('A').dice(OK, [4, 2]).act(cast('arcane-dart'), 'B');
    expect(lost(t, 'B')).toBe(was);
  });
  it('audit pow.arcane.arcane-overload (5765): a Critical Cast adds a d8 to the first roll, and the caster can fall by their own hand', () => {
    const t = put(['AB'], { A: mage('arcane-overload', { hp: 2 }), B: foe() }).start('A');
    t.dice(CRIT, [8, 2], [8, 2], [8, 2], [8, 3], [4, 3], [20, 6]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), conds(t, 'A').includes('knockedOut')]).toEqual([11, true]);
  });
  it('audit pow.arcane.arcane-momentum (5771): a Tier 0 or Tier 2 Spell in between does not use it up, and a Critical Cast keeps it for a round', () => {
    const t = put(['A...B'], { A: mage(['arcane-momentum', 'arcane-dart', 'arcane-overload', 'arcane-bolt']), B: foe() }).start('A').dice(CRIT).act(cast('arcane-momentum'));
    t.dice(OK, [4, 2]).act(cast('arcane-dart'), 'B').dice(OK, [8, 2], [8, 2], [8, 2], [4, 1]).act(cast('arcane-overload'), 'B');
    expect(t.u('A').ap).toBe(9 - 1 - 2);
    t.end().round().start('A');
    const ap = t.u('A').ap;
    t.dice(OK, [12, 2]).act(cast('arcane-bolt'), 'B');
    expect(ap - t.u('A').ap).toBe(1);
  });
  it('audit pow.arcane.spellbreak (5714): the reading of a scroll is no Power that is declared (R-81, R-110)', () => {
    const t = put(['A...B'], { A: foe({ side: 0, rec: { items: [{ e: 'scr.arcane.t1.scroll-of-thunderwave', q: 1 }], cls: 'cls.wizard', lvl: 5 } as never }), B: mage('spellbreak', { side: 1 }) }).start('A').say('Spellbreak').free().act('item:0', at(1, 0));
    expect([t.u('B').ap, t.u('B').nrg]).toEqual([9, 9]);
  });

  // The closer's tests.
  const field = (extra: string[] = [], x: Partial<Who> = {}): Table => put(['...........', 'A.........B', '...........', '...........', '...........', '...........'], { A: mage(['web-field', 'arcane-barrier', 'dispel', 'haste', 'gravity-knot', ...extra], { ap: 20, ...x }), B: foe() }).start('A')
    .dice(OK).act(cast('arcane-barrier'), { at: [5, 0], dir: 24 + 5 } as never).dice(OK).act(cast('web-field'), at(2, 1)).dice(OK).act(cast('gravity-knot'), at(2, 4));
  const zones = (t: Table): string[] => t.s.zones.map((z) => String(z.name)).sort();
  it('audit pow.arcane.dispel (5675): closer: the Empower and a Critical Cast together end three, a Critical Cast alone two, and with one effect there it ends that one', () => {
    expect(zones(field().dice(CRIT).act(cast('dispel')))).toHaveLength(1);
    expect(zones(field().dice(CRIT).act(cast('dispel'), emp))).toHaveLength(0);
    const one = put(['A..........'], { A: mage(['web-field', 'dispel']) }).start('A').dice(OK).act(cast('web-field'), at(5, 0)).dice(CRIT).act(cast('dispel'));
    expect([one.s.zones.length, one.u('A').ap, one.left]).toEqual([0, 7, 0]);
  });
  it('audit pow.arcane.dispel (5675): closer: the caster chooses which, also for the one more of a Critical Cast, and a failed cast ends nothing', () => {
    expect(zones(field().say('Web Field').dice(OK).act(cast('dispel')))).toEqual(['Arcane Barrier', 'Gravity Knot']);
    expect(zones(field().say('Gravity Knot', 'Web Field').dice(CRIT).act(cast('dispel')))).toEqual(['Arcane Barrier']);
    const no = field().dice([20, 9]).act(cast('dispel'));
    expect([zones(no).length, no.u('A').ap]).toEqual([3, 20 - 2 - 1 - 2 - 1]);
  });
  it('audit pow.arcane.dispel (5675): closer: neither the choice nor the Critical Cast reaches behind a wall, and 20" is in range', () => {
    const go = (rows: string[]): Table => { const t = put(rows, { A: mage('dispel'), B: foe(), C: mage(['haste'], { side: 1 }) }).start('C').dice(OK).act(cast('haste'), 'B').end().start('A'); return t; };
    const wall = go(['A.#BC', '..#..', '..#..']);
    expect(wall.no(cast('dispel'))).not.toBeNull();
    const near = go(['A...................BC']), far = go(['A....................BC']);
    expect([near.no(cast('dispel')), far.no(cast('dispel'))]).toEqual([null, expect.any(String)]);
    near.dice(OK).act(cast('dispel'));
    expect(near.u('B').rules.some((r) => r.r.includes('haste'))).toBe(false);
    const half = put(['A.#BC', '..#..', '..#..', 'D....'], { A: mage(['dispel', 'haste']), D: pal(), B: foe(), C: mage(['haste'], { side: 1 }) }).start('C').dice(OK).act(cast('haste'), 'B').end().start('A').dice(OK).act(cast('haste'), 'D').dice(CRIT).act(cast('dispel'));
    expect([half.u('D').rules.some((r) => r.r.includes('haste')), half.u('B').rules.some((r) => r.r.includes('haste'))]).toEqual([false, true]);
  });
  it('audit pow.arcane.spellbreak (5714): closer: Tier 0 and Tier 1 as well, at 18" and not at 19", and "a combatant" may be an ally', () => {
    const duel = (rows: string[], s: string, side: 0 | 1 = 1): Table => put(rows, { A: mage(s), C: foe(), B: mage('spellbreak', { side }) }).start('A').say('Spellbreak').free().dice(OK);
    for (const s of ['arcane-dart', 'arcane-bolt']) { const t = duel(['A.C.B'], s).act(cast(s), 'C'); expect([s, lost(t, 'C'), t.u('B').ap, t.u('B').nrg]).toEqual([s, 0, 8, 6]); }
    const edge = duel(['A.C...............B'], 'arcane-dart').act(cast('arcane-dart'), 'C');
    expect([lost(edge, 'C'), edge.u('B').nrg]).toEqual([0, 6]);
    const out = duel(['A.C................B'], 'arcane-dart').free().act(cast('arcane-dart'), 'C');
    expect([out.u('B').nrg, offered(out, 'Spellbreak')]).toEqual([9, false]);
    const mate = duel(['A.C.B'], 'arcane-dart', 0).act(cast('arcane-dart'), 'C');
    expect([lost(mate, 'C'), mate.u('B').nrg]).toEqual([0, 6]);
  });
  it('audit pow.arcane.spellbreak (5714): closer: a Reaction Power is declared too, and its caster has paid for nothing', () => {
    const t = put(['AB', 'C.'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }), C: mage('spellbreak', { side: 0 }) }).start('A').say('Arcane Aegis', 'Spellbreak').dice(OK, [10, 6]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.u('B').nrg, t.u('C').ap, t.u('C').nrg, t.left]).toEqual([9, 8, 6, 8, 6, 0]);
  });
  it('audit pow.arcane.elemental-conversion (5760): closer: damage that Arcane Dominion adds to an Arcane Spell changes too, but no attack of yours does', () => {
    const t = put(['AB'], { A: { ...mage(['elemental-conversion', 'arcane-dominion', 'arcane-overload'], { nrg: 9 }), rec: { powers: ['elemental-conversion', 'arcane-dominion', 'arcane-overload'].map(p), lvl: 5, items: [{ e: 'wpn.quarterstaff', q: 1 }] } }, B: foe({ rules: [COLD] }) }).start('A');
    t.say('Fire').dice(OK).act(cast('elemental-conversion')).dice(OK).act(cast('arcane-dominion'));
    t.dice(OK, [8, 2], [8, 2], [8, 2], [6, 5], [4, 1]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), lost(t, 'A'), t.left]).toEqual([0, 1, 0]);
    t.free().act('attack:0', 'B');
    expect(lost(t, 'B')).toBeGreaterThan(0);
  });
  it('audit pow.arcane.elemental-conversion (5760): closer: a second casting in the round takes the place of the first, for both parts of a roll', () => {
    const t = put(['A.......', '..B.....', '........'], { A: mage(['elemental-conversion', 'meteor-impact']), B: foe({ rules: [COLD] }) }).start('A');
    t.say('Fire').dice(OK).act(cast('elemental-conversion')).say('Ice').dice(OK).act(cast('elemental-conversion'));
    t.dice(OK, ...Array.from({ length: 6 }, (): [number, number] => [6, 1])).act(cast('meteor-impact'), at(3, 1));
    // 4 + INT 2 + 2, all of it ice.
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
    expect(JSON.stringify(t.evs('damage').at(-1))).not.toMatch(/"(fire|arcane)"/);
  });
  it('audit pow.arcane.elemental-conversion (5760): closer: a Sorcery is no Arcane Spell, and it all ends with the round', () => {
    const t = put(['A.......', '..B.....', '........'], { A: mage(['elemental-conversion', 'meteor-impact']), B: foe({ rules: [COLD] }) }).start('A').say('Fire').dice(OK).act(cast('elemental-conversion')).end().round().start('A');
    t.dice(OK, ...Array.from({ length: 6 }, (): [number, number] => [6, 1])).act(cast('meteor-impact'), at(3, 1));
    expect([lost(t, 'B'), t.left]).toEqual([2, 0]);
    const bolt = [...C.powers.entries()].find(([k, v]) => k.startsWith('pow.sorcery.') && v.spec.target?.[0]?.t === 'unit' && v.spec.do?.[0]?.op === 'damage' && (v.spec.do[0] as { type?: string }).type !== 'fire')?.[0];
    expect(bolt).toBeDefined();
    const m = mage('elemental-conversion', { ap: 9 }), s = put(['A.B'], { A: { ...m, rec: { ...m.rec, powers: [p('elemental-conversion'), bolt!] } }, B: foe({ rules: [COLD] }) }).start('A').say('Fire').dice(OK).act(cast('elemental-conversion')).free().act(`power:${bolt}`, 'B');
    expect(lost(s, 'B')).toBeGreaterThan(0);
  });
});

describe('sweep 2: Elemental Conversion', () => {
  it('sweep pow.arcane.elemental-conversion (5764): the 1d4 that Arcane Overload makes you suffer keeps its type (D-551, owner)', () => {
    const t = put(['A.B'], { A: mage(['elemental-conversion', 'arcane-overload'], { rules: [COLD] }), B: foe() }).start('A').say('Fire').dice(OK).act(cast('elemental-conversion'));
    t.dice(OK, [8, 2], [8, 2], [8, 2], [4, 3]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), lost(t, 'A'), t.left]).toEqual([8, 3, 0]);
  });
});
