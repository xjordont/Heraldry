import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addObj } from '../../src/scenarios/objects.ts';

const FULL = 'fx.arcane-2.full';
beforeAll(async () => { await ready('arcane-2', 'arcane-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });
const p = (s: string): string => `pow.arcane.${s}`;
const cast = (s: string): string => `power:pow.arcane.${s}`;
const mage = (s: string | string[], x: Partial<Who> = {}, int = 2): Who => ({ plain: [0, 0, int, 0], ap: 9, nrg: 9, hp: 40, luck: 0, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(p), lvl: 5, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ap: 9, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const row = (n: number): string[] => ['.'.repeat(n)];

describe('arcane Tier 2', () => {
  it('pow.arcane.fireball (5648): 3d6 + INT fire to the enemies in a 4x4 square, one roll, and no ally', () => {
    const t = put(['A.......', '..BC....', '..P.....', '.......D'], { A: mage('fireball'), B: foe(), C: foe(), D: foe(), P: pal() }).start('A');
    t.dice([20, 15], [6, 1], [6, 2], [6, 3]).act(cast('fireball'), { at: [3, 1] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'P'), lost(t, 'D'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([8, 8, 0, 0, 7, 4, 0]);
  });
  it('pow.arcane.fireball (5648): Empower 2 NRG makes it 4d6 + INT', () => {
    const t = put(['A.......', '..B.....'], { A: mage('fireball'), B: foe() }).start('A');
    t.dice([20, 15], [6, 1], [6, 2], [6, 3], [6, 4]).act(cast('fireball'), { at: [3, 1] } as never, { opts: ['emp:0'] });
    expect([lost(t, 'B'), t.u('A').nrg, t.left]).toEqual([12, 2, 0]);
  });
  it('pow.arcane.lightning-line (5655): 2d6 + INT to the enemies on a line 1" wide and 20" long', () => {
    const t = put(['A.........B.........C.D', '.....P.................', '.....E.................'], { A: mage('lightning-line'), B: foe(), C: foe(), D: foe(), E: foe(), P: pal() }).start('A');
    t.dice([20, 15], [6, 2], [6, 3]).act(cast('lightning-line'), { at: [0, 0], dir: 1 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.u('A').nrg]).toEqual([7, 7, 0, 0, 5]);
  });
  it('pow.arcane.lightning-line (5655): Empower makes the line 24"', () => {
    const t = put(['A.......................B.C'], { A: mage('lightning-line'), B: foe(), C: foe() }).start('A');
    t.dice([20, 15], [6, 2], [6, 3]).act(cast('lightning-line'), { at: [0, 0], dir: 1 } as never, { opts: ['emp:0'] });
    expect([lost(t, 'B'), lost(t, 'C'), t.u('A').nrg]).toEqual([7, 0, 4]);
  });
  it('pow.arcane.ice-prison (5662): a failed STR Check Immobilizes, and the first AP spent costs 1d8 + INT ice, once', () => {
    const t = put(['AB'], { A: mage('ice-prison'), B: swing() }).start('A').dice([20, 15], [20, 2]).act(cast('ice-prison'), 'B');
    expect([conds(t, 'B'), t.u('B').ap, t.u('A').ap, t.u('A').nrg]).toEqual([['immobilized'], 9, 7, 6]);
    t.end().start('B').dice([8, 5], [10, 3]).act('attack:0', 'A');
    expect(lost(t, 'B')).toBe(7);
    t.dice([10, 3], [10, 3]).act('attack:0', 'A');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pow.arcane.ice-prison (5662): a passed Check does nothing, and nothing carries into the next round', () => {
    const t = put(['AB'], { A: mage('ice-prison'), B: swing() }).start('A').dice([20, 15], [20, 19]).act(cast('ice-prison'), 'B');
    expect(conds(t, 'B')).toEqual([]);
    const later = put(['AB'], { A: mage('ice-prison'), B: swing() }).start('A').dice([20, 15], [20, 2]).act(cast('ice-prison'), 'B').end().round().start('B');
    later.dice([10, 3]).act('attack:0', 'A');
    expect([lost(later, 'B'), later.left]).toEqual([0, 0]);
  });
  it('pow.arcane.ice-prison (5662): Empower takes 1 AP at once, only on a failure', () => {
    const t = put(['AB'], { A: mage('ice-prison'), B: foe() }).start('A').dice([20, 15], [20, 2]).act(cast('ice-prison'), 'B', { opts: ['emp:0'] });
    expect([t.u('B').ap, t.u('A').nrg, lost(t, 'B')]).toEqual([8, 5, 0]);
    const no = put(['AB'], { A: mage('ice-prison'), B: foe() }).start('A').dice([20, 15], [20, 19]).act(cast('ice-prison'), 'B', { opts: ['emp:0'] });
    expect([no.u('B').ap, no.u('A').nrg]).toEqual([9, 5]);
  });
  it('pow.arcane.ice-prison (5662): a Monster is Immobilized without a roll, and its AP never costs it damage (R-11)', () => {
    const t = put(['A.W'], { A: mage('ice-prison'), W: { m: 'mon.dire-wolf' } }).start('A').dice([20, 15], [20, 14]).act(cast('ice-prison'), 'W');
    expect(conds(t, 'W')).toEqual(['immobilized']);
  });
  it('pow.arcane.web-field (5669): Difficult Terrain, and a STR Check for whoever starts an activation there, ally or not', () => {
    const t = put(['A.........', '..........', '....B.P...', '.........C'], { A: mage('web-field'), B: foe(), C: foe(), P: pal() }).start('A');
    t.dice([20, 15]).act(cast('web-field'), { at: [5, 2] } as never).end();
    expect([t.u('A').ap, t.u('A').nrg, t.s.zones.length, conds(t, 'B')]).toEqual([8, 9, 1, []]);
    t.dice([20, 2]).start('B');
    expect(conds(t, 'B')).toEqual(['immobilized']);
    t.end().dice([20, 19]).start('P');
    expect(conds(t, 'P')).toEqual([]);
    t.end().start('C').end();
    expect(t.left).toBe(0);
    t.round();
    expect([conds(t, 'B'), t.s.zones.length]).toEqual([[], 0]);
  });
  it('pow.arcane.web-field (5669): no Disadvantage against a Monster of a higher Level (R-199)', () => {
    const t = put(['A.....W...'], { A: mage('web-field', { rec: { lvl: 1 } }), W: { m: 'mon.dire-wolf', lvl: 9 } }).start('A').dice([20, 15]).act(cast('web-field'), { at: [6, 0] } as never);
    expect([t.left, t.s.zones.length]).toEqual([0, 1]);
  });
  const WARD = 'pow.arcane.arcane-ward#fx.arcane-2.ward', SKIN = 'pot.t2.potion-of-stoneskin#fx.arcane-2.skin';
  const warded = (): Table => {
    C.addRule(WARD, 'pow.arcane.arcane-ward', { name: 'Ward', mods: [{ q: 'av', v: 2 }] });
    C.addRule(SKIN, 'pot.t2.potion-of-stoneskin', { name: 'Skin', mods: [{ q: 'av', v: 2 }] });
    return put(['A.B.C'], { A: mage('dispel'), B: foe(), C: foe() }).start('A');
  };
  const grant = (t: Table, who: string, r: string): Table => t.set((s) => { s.units[t.id(who)].rules.push({ r, id: 900 + t.id(who) * 10 + r.length, own: t.id(who), until: { t: 'roundEnd', r: s.round } } as never); });
  it('pow.arcane.dispel (5675): ends one ongoing Power effect, and nothing where there is none', () => {
    expect(warded().no(cast('dispel'))).not.toBeNull();
    const only = grant(warded(), 'B', SKIN);
    expect(only.no(cast('dispel'))).not.toBeNull();
    const t = grant(grant(grant(warded(), 'B', WARD), 'C', WARD), 'B', SKIN).dice([20, 15]).act(cast('dispel'));
    expect([t.u('B').rules.some((r) => r.r === WARD) && t.u('C').rules.some((r) => r.r === WARD), t.u('B').rules.some((r) => r.r === SKIN), t.u('A').ap, t.u('A').nrg]).toEqual([false, true, 8, 9]);
    expect([t.u('B'), t.u('C')].filter((u) => u.rules.some((r) => r.r === WARD))).toHaveLength(1);
  });
  it('pow.arcane.dispel (5675): Empower ends two, within 20"', () => {
    const t = grant(grant(warded(), 'B', WARD), 'C', WARD).dice([20, 15]).act(cast('dispel'), { opts: ['emp:0'] });
    expect([t.u('B'), t.u('C')].filter((u) => u.rules.some((r) => r.r === WARD))).toHaveLength(0);
    expect(t.u('A').nrg).toBe(8);
    const far = put(['A....................B'], { A: mage('dispel'), B: foe() }).start('A');
    grant(far, 'B', WARD);
    expect(far.no(cast('dispel'))).not.toBeNull();
  });
  it('pow.arcane.arcane-barrier (5682): a 6" wall blocks movement and LOS until the end of the round, where nobody stands', () => {
    const t = put(['.........', 'A...B....', '.........', '.........', '.........', '.........', '.........'], { A: mage(['arcane-barrier', 'arcane-dart']), B: foe() }).start('A');
    expect(t.no(cast('arcane-barrier'), { at: [4, 0], dir: t.sq(4, 1) } as never)).not.toBeNull();
    t.dice([20, 15]).act(cast('arcane-barrier'), { at: [2, 0], dir: t.sq(2, 1) } as never);
    expect([t.s.zones.length, t.s.zones[0].cells.length, t.u('A').ap, t.u('A').nrg]).toEqual([1, 6, 7, 7]);
    expect(t.no(cast('arcane-dart'), 'B')).not.toBeNull();
    expect(t.no('move', [2, 1])).not.toBeNull();
    t.end().round().start('A');
    expect([t.s.zones.length, t.no(cast('arcane-dart'), 'B')]).toEqual([0, null]);
  });
  it('pow.arcane.arcane-barrier (5682): Empower makes it 8"', () => {
    const t = put(Array.from({ length: 10 }, (_, i) => (i === 0 ? 'A........' : '.........')), { A: mage('arcane-barrier') }).start('A');
    t.dice([20, 15]).act(cast('arcane-barrier'), { at: [4, 0], dir: t.sq(4, 1) } as never, { opts: ['emp:0'] });
    expect([t.s.zones[0].cells.length, t.u('A').nrg]).toEqual([8, 6]);
  });
  it('pow.arcane.haste (5689): an ally, not the caster, gains +2" Speed and 1 AP until the end of the round', () => {
    const t = put(['AP...........B'], { A: mage('haste'), P: pal({ ap: 3 }), B: foe() }).start('A');
    expect(t.no(cast('haste'), 'A')).not.toBeNull();
    const was = speedOf(t.s, t.u('P'), 'walk');
    t.dice([20, 15]).act(cast('haste'), 'P');
    expect([speedOf(t.s, t.u('P'), 'walk') - was, t.u('P').ap, t.u('A').ap, t.u('A').nrg]).toEqual([4, 4, 8, 8]);
    t.end().round();
    expect([speedOf(t.s, t.u('P'), 'walk'), t.u('P').ap]).toEqual([was, 3]);
  });
  it('pow.arcane.haste (5689): Empower makes the Speed bonus +4"', () => {
    const t = put(['AP'], { A: mage('haste'), P: pal({ ap: 3 }) }).start('A');
    const was = speedOf(t.s, t.u('P'), 'walk');
    t.dice([20, 15]).act(cast('haste'), 'P', { opts: ['emp:0'] });
    expect([speedOf(t.s, t.u('P'), 'walk') - was, t.u('A').nrg]).toEqual([8, 7]);
  });
  it('pow.arcane.shatter (5696): 2d8 + INT to every combatant in the square, and 3d8 + INT to an object with HP', () => {
    const t = put(['A.......', '..B.....', '..P.....', '.......C'], { A: mage('shatter'), B: foe(), C: foe(), P: pal() });
    t.run((g) => { addObj(g, { at: t.sq(3, 2), kind: 'crate', name: 'Crate', key: 'crate', hp: 40 }); });
    t.start('A').dice([20, 15], [8, 2], [8, 3], [8, 1], [8, 1], [8, 2]).act(cast('shatter'), { at: [3, 1] } as never);
    const body = t.s.units[t.s.objs[0].body![0]];
    expect([lost(t, 'B'), lost(t, 'P'), lost(t, 'C'), 40 - body.hp, t.u('B').sq, t.u('A').nrg, t.left]).toEqual([7, 7, 0, 6, t.sq(2, 1), 5, 0]);
  });
  it('pow.arcane.shatter (5696): Empower Pushes the combatants 2" directly away from the centre', () => {
    const t = put(['A.........', '..........', '.....B....', '..........'], { A: mage('shatter'), B: foe() }).start('A');
    t.dice([20, 15], [8, 2], [8, 3]).act(cast('shatter'), { at: [4, 2] } as never, { opts: ['emp:0'] });
    expect([t.u('B').sq, t.u('A').nrg]).toEqual([t.sq(7, 2), 4]);
  });
  it('pow.arcane.phantom-strike (5703): teleport beside the target, within 1", then 2d8 + INT arcane', () => {
    const t = put(['A.....B.....', '............'], { A: mage('phantom-strike'), B: foe() }).start('A');
    expect(t.no(cast('phantom-strike'), 'B', [4, 0])).not.toBeNull();
    expect(t.no(cast('phantom-strike'), 'B', [6, 0])).not.toBeNull();
    t.dice([20, 15], [8, 2], [8, 3]).act(cast('phantom-strike'), 'B', [7, 0]);
    expect([t.u('A').sq, lost(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([t.sq(7, 0), 7, 7, 7]);
  });
  it('pow.arcane.invisibility-veil (5709): Invisible until the end of the round', () => {
    const t = put(['AB'], { A: mage('invisibility-veil'), B: swing() }).start('A').dice([20, 15]).act(cast('invisibility-veil'));
    expect([conds(t, 'A'), t.u('A').ap, t.u('A').nrg]).toEqual([['invisible'], 8, 7]);
    t.end().round();
    expect(conds(t, 'A')).toEqual([]);
  });
  it('pow.arcane.invisibility-veil (5709): it ends once the first attack, harmful Power, or Push resolves, not before', () => {
    const veil = (): Table => put(['AB', '..'], { A: mage(['invisibility-veil', 'arcane-dart'], { plain: [9, 0, 2, 0] as never, rec: { items: [{ e: 'wpn.quarterstaff', q: 1, slot: 'main' }] } }), B: foe() }).start('A').dice([20, 15]).act(cast('invisibility-veil'));
    const hit = veil().dice([6, 2]).act('attack:0', 'B');
    expect(conds(hit, 'A')).toEqual([]);
    const spell = veil().dice([20, 15], [4, 2]).act(cast('arcane-dart'), 'B');
    expect(conds(spell, 'A')).toEqual([]);
    const shove = veil().free().act('push', 'B');
    expect(conds(shove, 'A')).toEqual([]);
    const walk = veil().move(0, 1);
    expect(conds(walk, 'A')).toEqual(['invisible']);
  });
  const duel = (caster: string, a: Partial<Who> = {}): Table => put(['A...B', '.....'], { A: mage(caster, a), B: { ...mage('spellbreak', { side: 1 }) } }).start('A');
  it('pow.arcane.spellbreak (5714): cancels a Tier 2 Arcane Spell before its Casting Check, and the caster gets nothing back', () => {
    const t = duel('arcane-overload').say('Spellbreak').dice([20, 15]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), lost(t, 'A'), t.u('A').ap, t.u('A').nrg, t.u('B').ap, t.u('B').nrg, t.left]).toEqual([0, 0, 7, 6, 8, 6, 0]);
  });
  it('pow.arcane.spellbreak (5714): not a Tier 3 Spell, not a Divine Prayer, and not beyond 18"', () => {
    const offered = (t: Table): boolean => t.asked.some((a) => a.options.some((o) => o.label.includes('Spellbreak')));
    if (!C.powers.has(p('meteor-impact'))) C.addPower(p('meteor-impact'), { id: p('meteor-impact'), target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }] });
    const three = put(['A...B'], { A: mage('meteor-impact'), B: mage('spellbreak', { side: 1 }) }).start('A').free();
    if (!three.no(cast('meteor-impact'), 'B')) { three.act(cast('meteor-impact'), 'B'); expect(offered(three)).toBe(false); }
    const holy = put(['A...B'], { A: { ...mage([], {}), rec: { powers: ['pow.divine.sacred-spark'], lvl: 5 } }, B: mage('spellbreak', { side: 1 }) }).set((s) => { s.units[0].hp = 10; }).start('A').free();
    holy.act('power:pow.divine.sacred-spark', 'B');
    expect(offered(holy)).toBe(false);
    const far = put(['A..................B'], { A: mage('arcane-overload'), B: mage('spellbreak', { side: 1 }) }).start('A').free();
    expect(far.no(cast('arcane-overload'), 'B')).not.toBeNull();
  });
  it('pow.arcane.arcane-aegis (5720): reduces the damage against you by 1d8 + INT, to no less than 0', () => {
    const go = (die: number, say = 'Arcane Aegis'): Table => { const t = put(['AB'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }) }).start('A'); return t.say(say).dice([20, 15], [10, 6], [8, die]).act('attack:0', 'B'); };
    const t = go(3);
    expect([lost(t, 'B'), t.u('B').ap, t.u('B').nrg, t.left]).toEqual([4, 8, 6, 0]);
    expect(lost(go(8), 'B')).toBe(0);
  });
  it('pow.arcane.arcane-aegis (5720): Empower gives +1 AV after the reduction, for the rest of the round', () => {
    const t = put(['AB'], { A: swing({ side: 0 }), B: mage('arcane-aegis', { side: 1 }) }).start('A');
    t.say('Then +1 AV').dice([20, 15], [10, 6], [8, 3]).act('attack:0', 'B');
    // 9 damage less 5: the new AV is not yet worth anything against this blow.
    expect([lost(t, 'B'), t.u('B').nrg]).toEqual([4, 5]);
    t.dice([10, 6], [10, 6]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(4 + 8);
  });
  it('pow.arcane.blink (5727): a teleport out of the melee distance, and the attack cannot affect you', () => {
    const t = put(['AB......', '........'], { A: swing({ side: 0 }), B: mage('blink', { side: 1 }) }).start('A').say('Blink', 'yes');
    t.stop = true;
    t.dice([20, 15]).act('attack:0', 'B');
    t.answer(t.ask!.options.find((o) => o.label.includes('Blink'))!.id);
    while (t.ask && !t.ask.title.includes('teleport')) t.answer(t.ask.options[0].id);
    t.answer(String(t.sq(5, 0)));
    expect([t.u('B').sq, lost(t, 'B'), t.u('B').ap, t.u('B').nrg]).toEqual([t.sq(5, 0), 0, 8, 8]);
  });
  it('pow.arcane.chain-spark (5733): 2d6 + INT to the first, and one roll of 2d4 + INT for two more, each within 4" of the one before', () => {
    const t = put(['A....B...C...D....'], { A: mage('chain-spark'), B: foe(), C: foe(), D: foe() }).start('A');
    expect(t.no(cast('chain-spark'), 'B', 'D')).not.toBeNull();
    t.dice([20, 15], [20, 15], [6, 3], [6, 4], [4, 1], [4, 2], [4, 3]).act(cast('chain-spark'), 'B', ['C', 'D']);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), t.u('A').nrg, t.left]).toEqual([9, 5, 5, 7, 0]);
  });
  it('pow.arcane.chain-spark (5733): "up to": one target will do, and Empower adds a third secondary target', () => {
    const solo = put(['A....B'], { A: mage('chain-spark'), B: foe() }).start('A').dice([20, 15], [6, 3], [6, 4]).act(cast('chain-spark'), 'B');
    expect([lost(solo, 'B'), solo.left]).toEqual([9, 0]);
    const t = put(['A....B.C.D.E.F'], { A: mage('chain-spark'), B: foe(), C: foe(), D: foe(), E: foe(), F: foe() }).start('A');
    expect(t.no(cast('chain-spark'), 'B', ['C', 'D', 'E'])).not.toBeNull();
    t.dice([20, 15], [20, 15], [6, 3], [6, 4], [4, 1], [4, 2], [4, 3]).act(cast('chain-spark'), 'B', ['C', 'D', 'E'], { opts: ['emp:0'] });
    expect([lost(t, 'C'), lost(t, 'E'), lost(t, 'F'), t.u('A').nrg]).toEqual([5, 5, 0, 6]);
  });
  it('pow.arcane.sleep (5740): a failed SPI Check puts the target to sleep', () => {
    const t = put(['AB'], { A: mage('sleep'), B: foe() }).start('A').dice([20, 15], [20, 2]).act(cast('sleep'), 'B');
    expect([conds(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([['sleeping', 'prone'], 7, 6]);
    const no = put(['AB'], { A: mage('sleep'), B: foe() }).start('A').dice([20, 15], [20, 19]).act(cast('sleep'), 'B');
    expect(conds(no, 'B')).toEqual([]);
  });
  it('pow.arcane.sleep (5740): Empower adds a second target within 4" of the first, with its own Check', () => {
    const t = put(['A.B...C.D'], { A: mage('sleep'), B: foe(), C: foe(), D: foe() }).start('A');
    expect(t.no(cast('sleep'), 'B', 'D', { opts: ['emp:0'] })).not.toBeNull();
    t.dice([20, 15], [20, 15], [20, 2], [20, 19]).act(cast('sleep'), 'B', 'C', { opts: ['emp:0'] });
    expect([conds(t, 'B'), conds(t, 'C'), t.u('A').nrg, t.left]).toEqual([['sleeping', 'prone'], [], 5, 0]);
  });
  it('pow.arcane.mana-shield (5747): an ally gains 12 Temporary HP until the end of the round, whatever the Casting Check shows', () => {
    const t = put(['AP'], { A: mage('mana-shield'), P: pal() }).start('A');
    expect(t.no(cast('mana-shield'), 'A')).not.toBeNull();
    t.dice([20, 20]).act(cast('mana-shield'), 'P');
    expect([t.u('P').thp, t.u('A').ap, t.u('A').nrg]).toEqual([12, 7, 6]);
    t.end().round();
    expect(t.u('P').thp).toBe(0);
  });
  it('pow.arcane.gravity-knot (5753): Slows those in a 2x2 square, and leaving it costs 1d6 + INT arcane, once each', () => {
    const t = put(['A.........', '..........', '....BC....', '..........'], { A: mage('gravity-knot'), B: foe(), C: foe() }).start('A');
    t.dice([20, 15]).act(cast('gravity-knot'), { at: [4, 2] } as never);
    expect([conds(t, 'B'), conds(t, 'C'), t.u('A').nrg, lost(t, 'B')]).toEqual([['slowed'], ['slowed'], 7, 0]);
    t.end().start('B').dice([6, 3]).move(2, 2);
    expect(lost(t, 'B')).toBe(5);
    t.move(4, 2).move(2, 2);
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    t.end().start('C').dice([6, 4]).move(7, 2);
    expect(lost(t, 'C')).toBe(6);
  });
  it('pow.arcane.gravity-knot (5753): Empower makes it 4x4, and it is gone in the next round', () => {
    const t = put(['A.........', '..........', '...B..C...', '..........'], { A: mage('gravity-knot'), B: foe(), C: foe() }).start('A');
    t.dice([20, 15]).act(cast('gravity-knot'), { at: [4, 2] } as never, { opts: ['emp:0'] });
    expect([conds(t, 'B'), conds(t, 'C'), t.u('A').nrg]).toEqual([['slowed'], ['slowed'], 6]);
    t.end().round().start('B').move(2, 2).move(1, 2);
    expect(lost(t, 'B')).toBe(0);
  });
  it('pow.arcane.elemental-conversion (5760): your Arcane Spell damage takes the chosen type until the end of the round', () => {
    const t = put(['A...B'], { A: mage(['elemental-conversion', 'arcane-dart']), B: foe() }).start('A');
    t.say('Fire').dice([20, 15]).act(cast('elemental-conversion'));
    t.dice([20, 15], [4, 2]).act(cast('arcane-dart'), 'B');
    expect([t.evs('damage').at(-1)!.types ?? t.evs('damage').at(-1)!.type, t.u('A').nrg]).toEqual(['fire', 8]);
    t.say('Ice').dice([20, 15]).act(cast('elemental-conversion'));
    t.dice([20, 15], [4, 2]).act(cast('arcane-dart'), 'B');
    expect(JSON.stringify(t.evs('damage').at(-1))).toContain('ice');
    t.end().round().start('A').dice([20, 15], [4, 2]).act(cast('arcane-dart'), 'B');
    expect(JSON.stringify(t.evs('damage').at(-1))).toContain('arcane"');
  });
  it('pow.arcane.arcane-overload (5765): 3d8 + INT arcane to one combatant, and 1d4 arcane to yourself', () => {
    const t = put(['AB'], { A: mage('arcane-overload'), B: foe() }).start('A').dice([20, 15], [8, 2], [8, 3], [8, 1], [4, 3]).act(cast('arcane-overload'), 'B');
    expect([lost(t, 'B'), lost(t, 'A'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([8, 3, 7, 6, 0]);
  });
  const dart = (emp: boolean): Table => {
    const t = put(['A...B'], { A: mage(['arcane-momentum', 'burning-hands', 'arcane-bolt']), B: foe() }).start('A');
    return t.dice([20, 15]).act(cast('arcane-momentum'), ...(emp ? [{ opts: ['emp:0'] }] : []));
  };
  it('pow.arcane.arcane-momentum (5771): the next Tier 1 Arcane Spell costs 1 less AP, to a minimum of 1, and keeps its NRG cost', () => {
    const t = dart(false);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([9, 8]);
    const ap = t.u('A').ap, nrg = t.u('A').nrg;
    t.dice([20, 15], [12, 2]).act(cast('arcane-bolt'), 'B');
    expect([ap - t.u('A').ap, nrg - t.u('A').nrg]).toEqual([1, 1]);
    const next = t.u('A').ap;
    t.dice([20, 15], [12, 2]).act(cast('arcane-bolt'), 'B');
    expect(next - t.u('A').ap).toBe(2);
  });
  it('pow.arcane.arcane-momentum (5771): Empower takes 1 NRG off as well, down to 0, and only this round', () => {
    const t = dart(true);
    expect(t.u('A').nrg).toBe(7);
    t.dice([20, 15], [12, 2]).act(cast('arcane-bolt'), 'B');
    expect([t.u('A').nrg, t.u('A').ap]).toEqual([7, 8]);
    const late = dart(false).end().round().start('A');
    const ap = late.u('A').ap;
    late.dice([20, 15], [12, 2]).act(cast('arcane-bolt'), 'B');
    expect(ap - late.u('A').ap).toBe(2);
  });
  it('pow.arcane.blink (5727): an attack that still reaches the new space goes on', () => {
    const t = put(['A.B.....', '........'], { A: { ...foe({ side: 0 }), rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'main' }] } }, B: mage('blink', { side: 1 }) }).start('A').say('Blink', 'yes', 'E1');
    t.dice([20, 15], [8, 5]).act('attack:0', 'B');
    expect([t.u('B').sq, lost(t, 'B'), t.u('B').nrg]).toEqual([t.sq(4, 0), 5, 8]);
  });
  it('pow.arcane.dispel (5675): ends a conjured wall', () => {
    const t = put(['...........', 'A.........B'], { A: mage(['arcane-barrier', 'dispel']), B: foe() }).start('A');
    t.dice([20, 15]).act(cast('arcane-barrier'), { at: [5, 0], dir: t.sq(5, 1) } as never);
    expect(t.s.zones).toHaveLength(1);
    t.dice([20, 15]).act(cast('dispel'));
    expect(t.s.zones).toHaveLength(0);
  });
  it('pow.arcane.gravity-knot (5753): a Critical Cast adds a die to its one damage roll, when it comes', () => {
    const t = put(['A.........', '..........', '....B.....', '..........'], { A: mage('gravity-knot'), B: foe() }).start('A');
    t.dice([20, 20]).act(cast('gravity-knot'), { at: [4, 2] } as never).end().start('B').dice([6, 3], [6, 2]).move(2, 2);
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pow.arcane.gravity-knot (5753): the die of the Critical Cast is for one roll only', () => {
    const t = put(['A.........', '..........', '....BC....', '..........'], { A: mage('gravity-knot'), B: foe(), C: foe() }).start('A');
    t.dice([20, 20]).act(cast('gravity-knot'), { at: [4, 2] } as never).end().start('B').dice([6, 3], [6, 2]).move(2, 2).end().start('C').dice([6, 4]).move(7, 2);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([7, 6, 0]);
  });
  it('pow.arcane.ice-prison (5662): a Critical Cast adds a die to the damage that comes later', () => {
    const t = put(['AB'], { A: mage('ice-prison'), B: swing() }).start('A').dice([20, 20], [20, 2]).act(cast('ice-prison'), 'B');
    t.end().start('B').dice([8, 3], [8, 2], [10, 1]).act('attack:0', 'A');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pow.arcane.mana-shield (5747): a Critical Cast lengthens nothing, and there is no Temporary HP in the next round (1588)', () => {
    const t = put(['AP'], { A: mage('mana-shield'), P: pal() }).start('A').dice([20, 20]).act(cast('mana-shield'), 'P');
    expect(t.asked).toHaveLength(0);
    t.end().round();
    expect(t.u('P').thp).toBe(0);
  });
});
