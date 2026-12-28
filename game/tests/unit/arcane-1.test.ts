import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addObj } from '../../src/scenarios/objects.ts';

const FULL = 'fx.arcane-1.full';
beforeAll(async () => { await ready('arcane-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });
const p = (s: string): string => `pow.arcane.${s}`;
const cast = (s: string): string => `power:pow.arcane.${s}`;
const mage = (s: string | string[], x: Partial<Who> = {}, int = 2): Who => ({ plain: [0, 0, int, 0], ap: 9, nrg: 9, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(p), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });

describe('arcane Tier 0', () => {
  it('pow.arcane.arcane-dart (5470): 1d4 arcane, within 12"', () => {
    const t = put(['A...........B.C'], { A: mage('arcane-dart'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('arcane-dart'), 'C')).not.toBeNull();
    t.dice([20, 15], [4, 3]).act(cast('arcane-dart'), 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([3, 8, 9]);
  });
  it('pow.arcane.arcane-dart (5470): a Critical Cast is a Shift of 1", and no extra die', () => {
    const t = put(['.A..B'], { A: mage('arcane-dart'), B: foe() }).start('A');
    t.stop = true;
    t.dice([20, 20], [4, 3]).act(cast('arcane-dart'), 'B');
    t.answer('no').shift(0, 0);
    expect([lost(t, 'B'), t.u('A').sq, t.left]).toEqual([3, 0, 0]);
  });
  it('pow.arcane.mage-hand (5477): Interacts with an unlocked thing within 8", not a locked one or one farther, and completes no objective', () => {
    C.addRule('fx.arcane-1.lever', 'fx.arcane-1.lever', { name: 'Lever', acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, do: [{ op: 'tally', key: 'pulled' }] }] });
    const go = (x: number, more: Record<string, unknown> = {}): Table => {
      const t = put(['A.........'], { A: mage('mage-hand') });
      t.run((g) => { addObj(g, { at: t.sq(x, 0), kind: 'lever', name: 'Lever', key: 'lever', rule: 'fx.arcane-1.lever', ...more }); });
      return t.start('A');
    };
    const t = go(8).dice([20, 15]).act(cast('mage-hand'), { o: [0] });
    expect([t.evs('interact').length, t.u('A').ap]).toEqual([1, 8]);
    expect(go(9).no(cast('mage-hand'), { o: [0] })).not.toBeNull();
    expect(go(3, { x: { locked: 1 } }).no(cast('mage-hand'), { o: [0] })).not.toBeNull();
    expect(go(3, { primary: true }).dice([20, 15]).act(cast('mage-hand'), { o: [0] }).evs('interact')).toHaveLength(0);
    // A lever is not loose: it cannot be set down somewhere else.
    expect(go(3).no(cast('mage-hand'), { o: [0] }, [5, 0])).not.toBeNull();
  });
  it('pow.arcane.mage-hand (5477): lifts a loose object and places it, within 8"', () => {
    const t = put(['A.........'], { A: mage('mage-hand') });
    t.run((g) => { addObj(g, { at: t.sq(3, 0), kind: 'loot', name: 'Crate', key: 'crate', carry: true }); });
    t.start('A').dice([20, 15]).act(cast('mage-hand'), { o: [0] }, [6, 0]);
    expect(t.s.objs[0].sq).toBe(t.sq(6, 0));
  });
  it('pow.arcane.spark-ward (5483): +3 AV the next time AV is applied, once, this round', () => {
    const t = put(['AB'], { A: mage('spark-ward', { av: 1 }), B: swing() }).start('A').dice([20, 15]).act(cast('spark-ward')).end().start('B');
    t.dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A', t.u('A').hpMax)).toBe(11 - 4);
    t.dice([10, 8], [10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A', t.u('A').hpMax)).toBe(7 + 10);
    const later = put(['AB'], { A: mage('spark-ward'), B: swing() }).start('A').dice([20, 15]).act(cast('spark-ward')).end().round().start('B');
    later.dice([10, 3]).act('attack:0', 'A');
    expect(lost(later, 'A', later.u('A').hpMax)).toBe(6);
  });
  it('pow.arcane.glamour-shard (5491): 1d6 + INT arcane within 2", and then a Shift of up to 2"', () => {
    const t = put(['..A.B..', 'C......'], { A: mage('glamour-shard'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('glamour-shard'), 'C')).not.toBeNull();
    t.stop = true;
    t.dice([20, 15], [6, 4]).act(cast('glamour-shard'), 'B');
    t.answer('no');
    expect(lost(t, 'B')).toBe(6);
    t.shift(1, 0);
    expect(t.u('A').sq).toBe(1);
  });
  it('pow.arcane.false-footing (5497): an enemy within 2" becomes Prone, and an ally cannot be chosen', () => {
    const t = put(['AB.C'], { A: mage('false-footing'), B: foe(), C: pal() }).start('A');
    expect(t.no(cast('false-footing'), 'C')).not.toBeNull();
    t.dice([20, 15]).act(cast('false-footing'), 'B');
    expect(conds(t, 'B')).toContain('prone');
  });
  it('pow.arcane.stage-smoke (5503): an Aura 2" of Cover around a point within 6", until the end of the round', () => {
    const t = put(['A.......', '........', '........', '........', '........'], { A: mage('stage-smoke') }).start('A');
    expect(t.no(cast('stage-smoke'), [7, 0])).not.toBeNull();
    t.dice([20, 15]).act(cast('stage-smoke'), [4, 2]);
    const z = t.s.zones.find((x) => x.name === 'Stage Smoke')!;
    expect([!!z, z.cover]).toEqual([true, true]);
    t.end().round();
    expect(t.s.zones.some((x) => x.name === 'Stage Smoke')).toBe(false);
  });
});

describe('arcane Tier 1', () => {
  it('pow.arcane.arcane-salvo (5513): three instances of 1d4 + 2, with the INT points shared among them', () => {
    const t = put(['A...B...', '....C...'], { A: mage('arcane-salvo', {}, 3), B: foe(), C: foe() }).start('A');
    t.dice([20, 15], [4, 1], [4, 2], [4, 3]).say('B +2, B +1, C +0').act(cast('arcane-salvo'), 'B', 'B', 'C');
    // 1 + 2 + 3 on the dice, 2 for each instance, and 3 INT in all.
    expect([lost(t, 'B') + lost(t, 'C'), t.u('A').nrg, t.left]).toEqual([6 + 6 + 3, 7, 0]);
  });
  it('pow.arcane.arcane-salvo (5513): Empower gives a fourth instance, for 1 NRG', () => {
    const t = put(['A...B'], { A: mage('arcane-salvo', {}, 0), B: foe() }).start('A');
    t.dice([20, 15], [4, 1], [4, 1], [4, 1], [4, 1]).act(cast('arcane-salvo'), 'B', 'B', 'B', 'B', { opts: ['emp:0'] });
    expect([lost(t, 'B'), t.u('A').nrg, t.left]).toEqual([12, 6, 0]);
  });
  it('pow.arcane.arcane-salvo (5592) with react.dodge (1491): "Dodge and Parry each answer one damage instance": a Dodge of the first instance leaves the other two', () => {
    const t = put(['A...B'], { A: mage('arcane-salvo', {}, 0), B: foe({ ap: 3 }) }).start('A');
    // The first instance: 1d4 shows 2, and the Dodge passes (12 against 12). The second and third, which B does not Dodge: 3 + 2 and 2 + 2.
    t.say('react.dodge').dice([20, 15], [4, 2], [20, 12], [4, 3], [4, 2]).act(cast('arcane-salvo'), 'B', 'B', 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.evs('dodge').map((e) => e.ok), t.evs('damage').map((e) => e.n), t.left]).toEqual([9, 2, [true], [5, 4], 0]);
  });
  it('pow.arcane.arcane-bolt (5520): 1d12 + INT lightning, or 2d8 with Empower', () => {
    const t = put(['A...B'], { A: mage('arcane-bolt'), B: foe() }).start('A').dice([20, 15], [12, 7]).act(cast('arcane-bolt'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([9, 8]);
    t.dice([20, 15], [8, 3], [8, 4]).act(cast('arcane-bolt'), 'B', { opts: ['emp:0'] });
    expect([lost(t, 'B'), t.u('A').nrg, t.left]).toEqual([9 + 9, 6, 0]);
  });
  it('pow.arcane.burning-hands (5527): 1d6 + INT fire to the enemies in a Cone 3", and no ally', () => {
    const t = put(['.......', 'AB.C..D', '..E....'], { A: mage('burning-hands'), B: foe(), C: foe(), D: foe(), E: pal() }).start('A');
    t.dice([20, 15], [6, 4]).act(cast('burning-hands'), { at: [0, 1], dir: 3 });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E', 20)]).toEqual([6, 6, 0, 0]);
  });
  it('pow.arcane.burning-hands (5527): Empower makes it a Cone 6"', () => {
    const t = put(['.......', 'AB.C..D', '.......'], { A: mage('burning-hands'), B: foe(), C: foe(), D: foe() }).start('A');
    t.dice([20, 15], [6, 4]).act(cast('burning-hands'), { at: [0, 1], dir: 3 }, { opts: ['emp:0'] });
    expect([lost(t, 'D'), t.u('A').nrg]).toEqual([6, 6]);
  });
  it('pow.arcane.ice-ray (5534): 1d10 + INT ice, and Speed 3" less until the end of the round, or 5" with Empower', () => {
    for (const [opts, less] of [[[], 3], [['emp:0'], 5]] as const) {
      const t = put(['A...B'], { A: mage('ice-ray'), B: foe() }).start('A');
      const was = speedOf(t.s, t.u('B'), 'walk');
      t.dice([20, 15], [10, 5]).act(cast('ice-ray'), 'B', { opts: [...opts] });
      expect([lost(t, 'B'), was - speedOf(t.s, t.u('B'), 'walk')]).toEqual([7, less * 2]);
      t.end().round();
      expect(speedOf(t.s, t.u('B'), 'walk')).toBe(was);
    }
  });
  it('pow.arcane.force-push (5541): Pushes 2" (4" with Empower), and 1d4 + INT only on a Collision', () => {
    const open = put(['AB......'], { A: mage('force-push'), B: foe() }).start('A').dice([20, 15]).act(cast('force-push'), 'B');
    expect([open.u('B').sq, lost(open, 'B'), open.left]).toEqual([3, 0, 0]);
    const far = put(['AB......'], { A: mage('force-push'), B: foe() }).start('A').dice([20, 15]).act(cast('force-push'), 'B', { opts: ['emp:0'] });
    expect(far.u('B').sq).toBe(5);
    const wall = put(['###.....', 'AB#.....', '###.....'], { A: mage('force-push'), B: foe() }).start('A').dice([20, 15], [4, 3]).act(cast('force-push'), 'B');
    const src = wall.evs('damage').filter((e) => e.u === wall.id('B'));
    expect([wall.u('B').sq, src.some((e) => String(e.type) === 'arcane')]).toEqual([wall.sq(1, 1), true]);
  });
  it('pow.arcane.arcane-mark (5548): the next damage against them deals 2 arcane more, once', () => {
    const t = put(['A...B'], { A: mage(['arcane-mark', 'arcane-dart']), B: foe() }).start('A').dice([20, 15]).act(cast('arcane-mark'), 'B');
    t.dice([20, 15], [4, 3]).act(cast('arcane-dart'), 'B');
    expect(lost(t, 'B')).toBe(5);
    t.dice([20, 15], [4, 3]).act(cast('arcane-dart'), 'B');
    expect(lost(t, 'B')).toBe(8);
  });
  it('pow.arcane.arcane-mark (5548): Empower makes it 1d4 instead of 2, and the mark ends with the round', () => {
    const t = put(['A...B'], { A: mage(['arcane-mark', 'arcane-dart']), B: foe() }).start('A').dice([20, 15]).act(cast('arcane-mark'), 'B', { opts: ['emp:0'] });
    t.dice([20, 15], [4, 3], [4, 4]).act(cast('arcane-dart'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
    const old = put(['A...B'], { A: mage(['arcane-mark', 'arcane-dart']), B: foe() }).start('A').dice([20, 15]).act(cast('arcane-mark'), 'B').end().round().start('A');
    old.dice([20, 15], [4, 3]).act(cast('arcane-dart'), 'B');
    expect(lost(old, 'B')).toBe(3);
  });
  const against = (power: string, int: number, say: string[], dice: [number, number][]): Table => {
    const t = put(['A...B'], { A: mage('arcane-bolt', {}, 0), B: mage(power, { side: 1, hp: 40, luck: 0 }, int) }).start('A').say(...say);
    return t.dice(...dice).act(cast('arcane-bolt'), 'B');
  };
  it('pow.arcane.spell-shield (5555): reduces a Power that targets them by 2 x INT, to no less than 0', () => {
    const t = against('spell-shield', 2, ['Spell Shield'], [[20, 15], [20, 15], [12, 9]]);
    expect([lost(t, 'B'), t.u('B').ap, t.u('B').nrg]).toEqual([5, 8, 8]);
    expect(lost(against('spell-shield', 3, ['Spell Shield'], [[20, 15], [20, 15], [12, 2]]), 'B')).toBe(0);
  });
  it('pow.arcane.spell-shield (5555): not offered to whoever is only inside an area (R-191), or for a weapon attack', () => {
    const t = put(['.....', 'AB...', '.....'], { A: mage('burning-hands'), B: mage('spell-shield', { side: 1, hp: 40 }) }).start('A').say('Spell Shield');
    t.dice([20, 15], [6, 4]).act(cast('burning-hands'), { at: [0, 1], dir: 3 });
    expect([lost(t, 'B'), t.u('B').ap]).toEqual([6, 9]);
    const w = put(['AB'], { A: swing({ side: 0 }), B: mage('spell-shield', { side: 1, hp: 40, luck: 0 }) }).start('A').say('Spell Shield').dice([10, 4]).act('attack:0', 'B');
    expect([lost(w, 'B'), w.u('B').ap]).toEqual([7, 9]);
  });
  it('pow.arcane.feather-fall (5561): prevents the HP loss and the Prone of a fall within 12"', () => {
    C.addRule('fx.arcane-1.shove', 'fx.arcane-1.shove', { name: 'Shove', acts: [{ id: 'go', name: 'Shove', cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'push', to: 'tgt', d: 3 }] }] });
    const go = (say: string[]): Table => {
      const t = put(['.....AB......', '........C....'], { A: pal({ rules: ['fx.arcane-1.shove'] }), B: foe(), C: mage('feather-fall', { side: 1 }) });
      t.set((s) => { s.patches.push({ id: 900, cells: [5, 6], elev: 4 } as never); s.terrKey = 'ledge'; for (const u of ['A', 'B']) s.units[t.id(u)].z = 4; });
      return t.start('A').say(...say).dice([20, 15]).act('ability:fx.arcane-1.shove#act.go', 'B');
    };
    const no = go([]), yes = go(['Feather Fall']);
    expect([lost(no, 'B') > 0, conds(no, 'B').includes('prone')]).toEqual([true, true]);
    expect([lost(yes, 'B'), conds(yes, 'B').includes('prone'), yes.u('C').ap, yes.u('C').nrg]).toEqual([0, false, 8, 8]);
  });
  it('pow.arcane.grease (5567): a 2" by 2" square is Slippery Terrain until the end of the round', () => {
    const t = put(['A.......', '........'], { A: mage('grease') }).start('A').dice([20, 15]).act(cast('grease'), { at: [3, 0] });
    const z = t.s.zones.find((x) => x.name === 'Grease')!;
    expect(z).toBeTruthy();
    expect(t.s.patches.length + t.s.zones.length).toBeGreaterThan(0);
    expect(JSON.stringify(t.s.patches) + JSON.stringify(z)).toContain('cells');
    t.end().round();
    expect(t.s.zones.some((x) => x.name === 'Grease')).toBe(false);
  });
  it('pow.arcane.energize (5573): +1 AP to an ally or self, +2 with Empower, and only one such Power in a round', () => {
    const t = put(['AB.C'], { A: mage('energize'), B: pal({ ap: 0 }), C: pal({ ap: 0 }) }).start('A');
    t.dice([20, 15]).act(cast('energize'), 'B');
    expect(t.u('B').ap).toBe(1);
    t.dice([20, 15]).act(cast('energize'), 'C', { opts: ['emp:0'] });
    expect(t.u('C').ap).toBe(2);
    t.dice([20, 15]).act(cast('energize'), 'B');
    expect(t.u('B').ap).toBe(1);
  });
  it('pow.arcane.static-field (5580): 1d4 + INT lightning, and no Reactions after a failed INT Check, until the end of the round', () => {
    const go = (nat: number): Table => put(['A...B'], { A: mage('static-field'), B: mage('spell-shield', { side: 1, hp: 40, luck: 0 }, 0) }).start('A').dice([20, 15], [4, 3], [20, nat]).act(cast('static-field'), 'B');
    expect(lost(go(2), 'B')).toBe(5);
    // A second casting: B may answer it only if they passed the first Check. A failed one offers nothing, so no d20 is rolled for Spell Shield.
    const banned = go(2).dice([20, 15], [4, 3], [20, 18]).say('Spell Shield').act(cast('static-field'), 'B');
    const free = go(18).dice([20, 15], [20, 15], [4, 3], [20, 18]).say('Spell Shield').act(cast('static-field'), 'B');
    expect([banned.u('B').ap, banned.left, free.u('B').ap, free.left]).toEqual([9, 0, 8, 0]);
  });
  it('pow.arcane.lull (5586): a SPI Check, and Sleeping on a failure', () => {
    const t = put(['AB'], { A: mage('lull'), B: foe() }).start('A').dice([20, 15], [20, 3]).act(cast('lull'), 'B');
    expect([conds(t, 'B').includes('sleeping'), t.u('A').nrg, t.u('A').ap]).toEqual([true, 6, 7]);
    const ok = put(['AB'], { A: mage('lull'), B: foe() }).start('A').dice([20, 15], [20, 18]).act(cast('lull'), 'B');
    expect(conds(ok, 'B')).not.toContain('sleeping');
  });
  it('pow.arcane.lull (5586): Empower takes a second enemy within 3" of the first, who rolls on their own, and who is in Range (R-189)', () => {
    const t = put(['.B...', '.A...', '.C...'], { A: mage('lull'), B: foe(), C: foe() }).start('A').dice([20, 15], [20, 3], [20, 18]).act(cast('lull'), 'B', 'C', { opts: ['emp:0'] });
    expect([conds(t, 'B').includes('sleeping'), conds(t, 'C').includes('sleeping'), t.u('A').nrg]).toEqual([true, false, 5]);
    expect(put(['AB.C'], { A: mage('lull'), B: foe(), C: foe() }).start('A').no(cast('lull'), 'B', 'C', { opts: ['emp:0'] })).not.toBeNull();
  });
  it('pow.arcane.shield-pulse (5593): reduces the source by 1d6 + INT, and only then gives +1 AV', () => {
    const t = put(['AB'], { A: swing({ side: 0 }), B: mage('shield-pulse', { side: 1, hp: 40, luck: 0 }) }).start('A').say('Shield Pulse');
    t.dice([20, 15], [10, 8], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.u('B').nrg, t.left]).toEqual([11 - 5, 8, 7, 0]);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(6 + 10);
  });
  it('pow.arcane.shield-pulse (5593): an area that would deal damage to them can be answered', () => {
    const t = put(['.....', 'AB...', '.....'], { A: mage('burning-hands'), B: mage('shield-pulse', { side: 1, hp: 40, luck: 0 }) }).start('A').say('Shield Pulse');
    t.dice([20, 15], [20, 15], [6, 4], [6, 1]).act(cast('burning-hands'), { at: [0, 1], dir: 3 });
    expect([lost(t, 'B'), t.u('B').ap]).toEqual([3, 8]);
  });
  it('pow.arcane.mana-siphon (5599): the target loses 1 NRG and the caster gains 1, or 2 and 2 with Empower', () => {
    const go = (opts: string[], had: number): Table => put(['A...B'], { A: mage('mana-siphon', { nrg: 3 }), B: foe({ nrg: had, rules: [FULL] }) }).start('A').dice([20, 15]).act(cast('mana-siphon'), 'B', { opts });
    const a = go([], 5), b = go(['emp:0'], 5), c = go(['emp:0'], 1);
    expect([a.u('B').nrg, a.u('A').nrg]).toEqual([4, 4]);
    expect([b.u('B').nrg, b.u('A').nrg]).toEqual([3, 3 - 1 + 2]);
    expect([c.u('B').nrg, c.u('A').nrg]).toEqual([0, 3 - 1 + 2]);
    expect(put(['A...B'], { A: mage('mana-siphon'), B: foe({ nrg: 0 }) }).start('A').no(cast('mana-siphon'), 'B')).not.toBeNull();
  });
  it('pow.arcane.phase-step (5606): teleports up to 6", but never beside an enemy', () => {
    const t = put(['A....B'], { A: mage('phase-step'), B: foe() }).start('A');
    t.stop = true;
    t.dice([20, 15]).act(cast('phase-step'));
    const ids = t.ask!.options.map((o) => Number(o.id.replace(/\D+/g, '')));
    expect([ids.includes(3), ids.includes(4), ids.includes(6)]).toEqual([true, false, false]);
  });
  it('pow.arcane.arcane-ward (5611): +2 AV until the end of the round, or +3 with Empower', () => {
    for (const [opts, n] of [[[], 2], [['emp:0'], 3]] as const) {
      const t = put(['AB.C'], { A: mage('arcane-ward'), B: pal({ hp: 40 }), C: swing() }).start('A').dice([20, 15]).act(cast('arcane-ward'), 'B', { opts: [...opts] }).end().start('C');
      t.move(2, 0).dice([10, 8], [10, 8], [10, 8]).act('attack:0', 'B').act('attack:0', 'B');
      expect(lost(t, 'B')).toBe((11 - n) * 2);
    }
  });
  it('pow.arcane.disrupt-focus (5618): anybody else passes an INT Check or loses 1 AP', () => {
    const t = put(['A...B'], { A: mage('disrupt-focus'), B: foe({ ap: 3 }) }).start('A').dice([20, 15], [20, 3]).act(cast('disrupt-focus'), 'B');
    expect(t.u('B').ap).toBe(2);
    t.dice([20, 15], [20, 18]).act(cast('disrupt-focus'), 'B');
    expect(t.u('B').ap).toBe(2);
  });
  it('pow.arcane.disrupt-focus (5618): a Monster uses no AI Step until the end of its next activation, and makes no Check', () => {
    const t = put(['A...B'], { A: mage('disrupt-focus'), B: { m: 'mon.gorebeak-bear' } }).start('A').dice([20, 15]).act(cast('disrupt-focus'), 'B');
    expect([t.left, t.u('B').rules.some((r) => r.r.includes('disrupt'))]).toEqual([0, true]);
    t.free().end().start('B');
    expect(t.u('B').rules.some((r) => r.r.includes('disrupt'))).toBe(false);
  });
  it('pow.arcane.arcane-snare (5624): Immobilized', () => {
    const t = put(['A...B'], { A: mage('arcane-snare'), B: foe() }).start('A').dice([20, 15]).act(cast('arcane-snare'), 'B');
    expect(conds(t, 'B')).toContain('immobilized');
  });
  it('pow.arcane.mage-armour (5630): +2 AV, and with Empower 5 Temporary HP, both until the end of the round', () => {
    const t = put(['AB'], { A: mage('mage-armour', { hp: 20, luck: 0 }), B: swing() }).start('A').dice([20, 15]).act(cast('mage-armour'), { opts: ['emp:0'] });
    expect([t.u('A').thp, t.u('A').nrg]).toEqual([5, 8]);
    t.end().start('B').dice([10, 8]).act('attack:0', 'A');
    expect([t.u('A').thp, t.u('A').hp]).toEqual([0, 20 - 4]);
    const plain = put(['AB'], { A: mage('mage-armour'), B: swing() }).start('A').dice([20, 15]).act(cast('mage-armour'));
    expect([plain.u('A').thp, plain.u('A').nrg]).toEqual([0, 9]);
    const old = put(['AB'], { A: mage('mage-armour'), B: swing() }).start('A').dice([20, 15]).act(cast('mage-armour'), { opts: ['emp:0'] }).end().round();
    expect(old.u('A').thp).toBe(0);
  });
  it('pow.arcane.spell-lance (5636): 1d12 + INT arcane, and Cover does nothing against it', () => {
    const t = put(['A.C.B'], { A: mage('spell-lance'), B: foe(), C: foe() }).start('A').dice([20, 15], [12, 7]).act(cast('spell-lance'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
    // The same shot with an Arcane Bolt meets the Cover: two d20s for the Casting Check, and two dice for the damage.
    const bolt = put(['A.C.B'], { A: mage('arcane-bolt'), B: foe(), C: foe() }).start('A').dice([20, 15], [20, 15], [12, 7], [12, 7]).act(cast('arcane-bolt'), 'B');
    expect(bolt.left).toBe(0);
    expect(put(['A...#B'], { A: mage('spell-lance'), B: foe() }).start('A').no(cast('spell-lance'), 'B')).not.toBeNull();
  });
});
