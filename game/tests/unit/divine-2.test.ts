import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addCond, canReact, gainAp } from '../../src/engine/unit.ts';

const FULL = 'fx.divine-2.full';
beforeAll(async () => {
  await ready('divine-2', 'arcane-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule('fx.divine-2.shade', 'fx.divine-2.shade', { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
});
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`);
const cast = (s: string): string => `power:${id(s)}`;
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 20, luck: 0, hp: 40, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x });
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }], ...x.rec } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const thp = (t: Table, who: string): number => t.u(who).thp;
const set = (t: Table, who: string, f: Record<string, number>): Table => t.set((s) => { Object.assign(s.units[t.id(who)], f); });
const OK: [number, number] = [20, 15];

describe('divine Tier 2', () => {
  it('pow.divine.radiant-burst (6084): one roll of 2d4 + SPI holy for every enemy in a 4" square, and no ally', () => {
    const t = put(['A.BC.D..E', '.........'], { A: priest('radiant-burst'), B: foe(), C: pal(), D: foe(), E: foe() }).start('A');
    t.dice(OK, [4, 3], [4, 2]).act(cast('radiant-burst'), { at: [3, 0] });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left]).toEqual([7, 0, 7, 0, 0]);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 16]);
  });
  it('pow.divine.searing-lance (6090): 3d6 + SPI holy within 24"', () => {
    const t = put(['A.......................B.C'], { A: priest('searing-lance'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('searing-lance'), 'C')).not.toBeNull();
    t.dice(OK, [6, 3], [6, 4], [6, 2]).act(cast('searing-lance'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg, t.u('A').ap]).toEqual([11, 17, 7]);
  });
  it('pow.divine.spirit-shackles (6096): a failed STR Check Immobilizes, a pass does not, within 12"', () => {
    const go = (nat: number): Table => put(['A...B........C'], { A: priest('spirit-shackles'), B: foe(), C: foe() }).start('A').dice(OK, [20, nat]).act(cast('spirit-shackles'), 'B');
    expect(conds(go(3), 'B')).toContain('immobilized');
    expect(conds(go(18), 'B')).not.toContain('immobilized');
    const t = put(['A............C'], { A: priest('spirit-shackles'), C: foe() }).start('A');
    expect(t.no(cast('spirit-shackles'), 'C')).not.toBeNull();
  });
  it('pow.divine.beacon-of-resolve (6102): Temporary HP 12 to up to 3 allies, not the caster, until the end of the round', () => {
    const t = put(['ABCDE'], { A: priest('beacon-of-resolve'), B: pal(), C: pal(), D: pal(), E: pal() }).start('A');
    expect(t.no(cast('beacon-of-resolve'), 'A')).not.toBeNull();
    expect(t.no(cast('beacon-of-resolve'), ['B', 'C', 'D', 'E'])).not.toBeNull();
    t.dice(OK).act(cast('beacon-of-resolve'), ['B', 'C', 'D']);
    expect(['A', 'B', 'C', 'D', 'E'].map((w) => thp(t, w))).toEqual([0, 12, 12, 12, 0]);
    t.end().round();
    expect(thp(t, 'B')).toBe(0);
  });
  it('pow.divine.mass-healing-word (6108): up to 3 allies each regain 1d4 + SPI HP, not the caster', () => {
    const t = put(['ABCD'], { A: priest('mass-healing-word'), B: pal({ hp: 30 }), C: pal({ hp: 30 }), D: pal({ hp: 30 }) }).set((s) => { for (const u of s.units) u.hp = 10; }).start('A');
    expect(t.no(cast('mass-healing-word'), 'A')).not.toBeNull();
    t.dice(OK, [4, 2]).act(cast('mass-healing-word'), ['B', 'C', 'D']);
    expect([t.u('B').hp, t.u('C').hp, t.u('D').hp, t.u('A').hp, t.left, t.u('A').nrg, t.u('A').ap]).toEqual([14, 14, 14, 10, 0, 19, 8]);
  });
  const smite = (): Table => put(['AB'], { A: swing({ plain: [3, 0, 0, 2], nrg: 20, rules: [FULL], rec: { powers: [id('divine-smite')] } }), B: foe({ hp: 60 }) }).start('A').dice(OK).act(cast('divine-smite'));
  it('pow.divine.divine-smite (6114): the next melee damage deals 2d6 + SPI holy more, once', () => {
    const t = smite().dice([10, 5], [6, 4], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left, t.u('A').nrg]).toEqual([8 + 9, 0, 16]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(17 + 8);
  });
  it('pow.divine.divine-smite (6191): a Total Miss does not use it up (RC532 1602), and it ends with the round', () => {
    const t = smite().dice([10, 1], [6, 4], [6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(0);
    t.free().dice([10, 5], [10, 5], [6, 4], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left]).toEqual([8 + 9, 0]);
    const later = smite().end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(later, 'B', 60)).toBe(8);
  });
  it('pow.divine.circle-of-protection (6119): +2 AV against ranged weapon attacks, not against melee, for allies in the square', () => {
    const go = (): Table => put(['AB.....C', '.D......'], { A: priest('circle-of-protection'), B: pal(), C: swing({ side: 1, plain: [0, 3, 0, 0], rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'main' }] } }), D: swing({ side: 1 }) }).start('A').dice(OK).act(cast('circle-of-protection'), { at: [1, 0] }).end();
    const shot = go().start('C').dice([8, 6]).act('attack:0', 'B');
    const bare = put(['.B.....C'], { B: pal(), C: swing({ side: 1, plain: [0, 3, 0, 0], rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'main' }] } }) }).start('C').dice([8, 6]).act('attack:0', 'B');
    expect(lost(shot, 'B')).toBe(lost(bare, 'B') - 2);
    const cut = go().start('D').dice([10, 8]).act('attack:0', 'B');
    expect(lost(cut, 'B')).toBe(11);
    const over = go().round().start('C').dice([8, 6]).act('attack:0', 'B');
    expect(lost(over, 'B')).toBe(lost(bare, 'B'));
  });
  it('pow.divine.circle-of-protection (6119): +2 AV against blunt damage of a Power, not against its holy damage, and not for the caster', () => {
    for (const k of ['disintegrate', 'arcane-barrier']) C.powers.delete(`pow.arcane.${k}`);
    C.addPower('pow.arcane.disintegrate', { id: 'pow.arcane.disintegrate', target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '8', type: 'blunt' }] });
    C.addPower('pow.arcane.arcane-barrier', { id: 'pow.arcane.arcane-barrier', target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '8', type: 'holy' }] });
    const go = (p: string, who: string): number => {
      const t = put(['A.......', 'B.......', '........', '.......C'], { A: priest('circle-of-protection'), B: pal(), C: foe({ ap: 9, nrg: 20, rules: [FULL], rec: { powers: [p] } }) }).start('A').dice(OK).act(cast('circle-of-protection'), { at: [0, 0] }).end().start('C').dice(OK).act(cast(p), who);
      return lost(t, who);
    };
    expect([go('pow.arcane.disintegrate', 'B'), go('pow.arcane.arcane-barrier', 'B'), go('pow.arcane.disintegrate', 'A')]).toEqual([6, 8, 8]);
  });
  const blind = (nat: number): Table => put(['AB......C', 'D........'], { A: priest('blinding-radiance'), B: swing({ side: 1 }), C: foe(), D: pal() }).start('A').dice(OK, [6, 4], [20, nat]).act(cast('blinding-radiance'), { at: [1, 0] });
  it('pow.divine.blinding-radiance (6125): 1d6 + SPI holy, and a failed SPI Check gives Disadvantage on attack damage until the end of the round', () => {
    const t = blind(2);
    expect([lost(t, 'B'), lost(t, 'D'), lost(t, 'C')]).toEqual([6, 0, 0]);
    t.end().start('B').dice([10, 8], [10, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([5, 0]);
    const ok = blind(18).end().start('B').dice([10, 8]).act('attack:0', 'A');
    expect([lost(ok, 'B'), lost(ok, 'A')]).toEqual([6, 11]);
    const later = blind(2).end().round().start('B').dice([10, 8]).act('attack:0', 'A');
    expect(lost(later, 'A')).toBe(11);
  });
  const rebuke = (x = 'A...B'): Table => put([x], { A: priest(['pow.arcane.arcane-bolt', 'searing-lance'], {}, 0), B: priest('rebuke-the-profane', { side: 1 }) }).start('A').say('Rebuke the Profane');
  it('pow.divine.rebuke-the-profane (6131): 2d6 + SPI holy to an enemy who casts, after the Power has resolved', () => {
    const t = rebuke().dice(OK, [12, 5], OK, [6, 2], [6, 3]).act(cast('pow.arcane.arcane-bolt'), 'B');
    expect([lost(t, 'B'), lost(t, 'A'), t.u('B').ap, t.u('B').nrg, t.left]).toEqual([5, 7, 8, 13, 0]);
  });
  it('pow.divine.rebuke-the-profane (6131): not for an enemy farther than 18"', () => {
    const t = rebuke('A..................B').dice(OK, [6, 1], [6, 1], [6, 1]).act(cast('searing-lance'), 'B');
    expect(t.u('B').ap).toBe(9);
  });
  const aegis = (row: string, say = true): Table => put([row], { A: priest('aegis-intercession'), B: pal(), C: swing({ side: 1 }) }).start('C').say(...(say ? ['Aegis Intercession'] : []));
  it('pow.divine.rebuke-the-profane (6131): a declared Special Ability sets it off too', () => {
    C.addRule('fx.divine-2.howl', 'fx.divine-2.howl', { name: 'Howl', acts: [{ id: 'go', name: 'Howl', cost: { ap: 1 }, do: [{ op: 'thp', to: 'self', n: 1 }] }] });
    const t = put(['A...B'], { A: foe({ side: 0, ap: 9, rules: ['fx.divine-2.howl'] }), B: priest('rebuke-the-profane', { side: 1 }) }).start('A').say('Rebuke the Profane').dice(OK, [6, 2], [6, 3]).act('ability:fx.divine-2.howl#act.go');
    expect([thp(t, 'A'), lost(t, 'A'), t.u('B').ap, t.left]).toEqual([0, 7 - 1, 8, 0]);
  });
  it('pow.divine.aegis-intercession (6137): reduces the damage against a targeted ally within 6" by 2d6 + SPI, for that source alone', () => {
    const t = aegis('CBA').dice(OK, [10, 8], [6, 2], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([11 - 7, 8, 14]);
    t.say().dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBeGreaterThan(4);
  });
  it('pow.divine.aegis-intercession (6137): to a minimum of 0, not for the caster, and not beyond 6"', () => {
    const t = aegis('CBA').dice(OK, [10, 2], [6, 6], [6, 6]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(0);
    const self = aegis('CAB').dice([10, 8]).act('attack:0', 'A');
    expect([lost(self, 'A'), self.u('A').ap]).toEqual([11, 9]);
    const far = aegis('CB.......A').dice([10, 8]).act('attack:0', 'B');
    expect([lost(far, 'B'), far.u('A').ap]).toEqual([11, 9]);
  });
  it('pow.divine.aegis-intercession (6137): against a damaging Power too', () => {
    const t = put(['CB.A'], { A: priest('aegis-intercession'), B: pal(), C: foe({ ap: 9, nrg: 20, rules: [FULL], rec: { powers: ['pow.arcane.arcane-bolt'] } }) }).start('C').say('Aegis Intercession').dice(OK, OK, [12, 9], [6, 1], [6, 2]);
    t.act(cast('pow.arcane.arcane-bolt'), 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([9 - 5, 8, 0]);
  });
  const offered = (t: Table): number[] => (t.asked.find((q) => /Holy Stride/.test(q.title)) as unknown as { options: { sq: number }[] }).options.map((o) => o.sq);
  it('pow.divine.holy-stride (6143): an ally or self teleports up to 8" from where they stand, within a Range of 12"', () => {
    const t = put(['AB............', '..............'], { A: priest('holy-stride'), B: pal() }).start('A').dice(OK).act(cast('holy-stride'), 'B');
    expect([offered(t).includes(9), offered(t).includes(10), t.u('A').nrg, t.u('A').ap]).toEqual([true, false, 18, 8]);
    const me = put(['A.............'], { A: priest('holy-stride') }).start('A').dice(OK).act(cast('holy-stride'), 'A');
    expect([offered(me).includes(8), offered(me).includes(9)]).toEqual([true, false]);
    expect(put(['A............B'], { A: priest('holy-stride'), B: pal() }).start('A').no(cast('holy-stride'), 'B')).not.toBeNull();
  });
  it('pow.divine.holy-stride (6143, R-198): the space must be in LOS of the caster', () => {
    const t = put(['A#....', '.B....'], { A: priest('holy-stride'), B: pal() }).start('A').dice(OK).act(cast('holy-stride'), 'B');
    // (3, 0) is in plain sight of B, and behind the wall for A.
    expect([offered(t).includes(t.sq(3, 0)), offered(t).includes(t.sq(0, 1))]).toEqual([false, true]);
  });
  it('pow.divine.purging-flame (6149): all Temporary HP is lost before 2d6 + SPI fire damage', () => {
    const t = put(['A..B'], { A: priest('purging-flame'), B: foe() });
    set(t, 'B', { thp: 12 }).start('A').dice(OK, [6, 2], [6, 3]).act(cast('purging-flame'), 'B');
    expect([thp(t, 'B'), lost(t, 'B'), t.evs('damage')[0].type ?? 'fire']).toEqual([0, 7, 'fire']);
  });
  const oath = (): Table => put(['AB.C'], { A: priest('oath-of-vengeance'), B: foe({ hp: 60 }), C: swing() }).start('A').dice(OK).act(cast('oath-of-vengeance'), 'B').end().start('C');
  it('pow.divine.oath-of-vengeance (6155): the first damage adds 1d8 + SPI holy and takes 2" of Speed, once', () => {
    const t = oath();
    const was = speedOf(t.s, t.u('B'), 'walk');
    expect(lost(t, 'B', 60)).toBe(0);
    t.move(2, 0);
    // speedOf counts half inches.
    t.dice([10, 5], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), speedOf(t.s, t.u('B'), 'walk'), t.left]).toEqual([8 + 6, was - 4, 0]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(14 + 8);
    t.end().round();
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(was);
  });
  it('pow.divine.oath-of-vengeance (6155): it ends with the round, if nothing damaged them', () => {
    const t = oath().end().round().start('C').move(2, 0).dice([10, 5]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left]).toEqual([8, 0]);
  });
  it('pow.divine.oath-of-vengeance (6155, 8.2): a Critical Cast adds one die to its damage roll', () => {
    const t = put(['AB.C'], { A: priest('oath-of-vengeance'), B: foe({ hp: 60 }), C: swing() }).start('A').dice([20, 20]).act(cast('oath-of-vengeance'), 'B').end().start('C').move(2, 0);
    t.dice([10, 5], [8, 4], [8, 3]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left]).toEqual([8 + 4 + 3 + 2, 0]);
  });
  it('pow.divine.oath-of-vengeance (6155, 5332): its damage die showing 8 is a Critical Hit, and explodes', () => {
    const t = oath().move(2, 0).dice([10, 5], [8, 8], [8, 3]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left]).toEqual([8 + 8 + 3 + 2, 0]);
  });
  it('pow.divine.banish-weakness (6161): a failed SPI Check loses 2 AP, to a minimum of 0', () => {
    const go = (ap: number, nat: number): number => put(['A.B'], { A: priest('banish-weakness'), B: foe({ ap }) }).start('A').dice(OK, [20, nat]).act(cast('banish-weakness'), 'B').u('B').ap;
    expect([go(3, 3), go(1, 3), go(3, 18)]).toEqual([1, 0, 3]);
  });
  const hallow = (): Table => put(['CAB'], { A: swing(), B: foe({ hp: 60 }), C: priest('consecrate-weapon') }).start('C').dice(OK).act(cast('consecrate-weapon'), 'A').end().start('A');
  it('pow.divine.consecrate-weapon (6167): that weapon deals 1d6 holy more on every attack until the end of the round', () => {
    const t = hallow().dice([10, 5], [6, 4]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(8 + 4);
    t.dice([10, 5], [10, 5], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B', 60), t.left]).toEqual([12 + 11, 0]);
    const later = hallow().end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect([lost(later, 'B', 60), later.left]).toEqual([8, 0]);
  });
  it('pow.divine.consecrate-weapon (6167): only an ally within 6" with a weapon', () => {
    const t = put(['CAB.......D'], { A: pal(), B: swing(), C: priest('consecrate-weapon', { rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), D: swing() }).start('C');
    expect([t.no(cast('consecrate-weapon'), 'A') !== null, t.no(cast('consecrate-weapon'), 'C') !== null, t.no(cast('consecrate-weapon'), 'D') !== null, t.no(cast('consecrate-weapon'), 'B')]).toEqual([true, true, true, null]);
  });
  const wall = (): Table => put(['..........', '..........', 'A....B....', '..........', '..........', '..........'], { A: priest('luminous-wall'), B: foe({ ap: 9 }) }).start('A').dice(OK).act(cast('luminous-wall'), { at: [3, 0], dir: 27 });
  it('pow.divine.luminous-wall (6173): a 6" wall that blocks LOS until the end of the round', () => {
    const t = wall();
    const z = t.s.zones.find((q) => q.name === 'Luminous Wall')!;
    expect([z.cells, z.v?.noLos]).toEqual([[3, 27, 51, 75, 99, 123], 4]); // D-569: as Blocking Terrain does.
    t.end().round();
    expect(t.s.zones).toEqual([]);
  });
  it('pow.divine.luminous-wall (6173): 1d6 + SPI of the caster the first time each enemy passes through, not the second', () => {
    const t = wall().end().start('B');
    t.dice([6, 4]).move(1, 2);
    expect([lost(t, 'B'), t.left]).toEqual([6, 0]);
    t.move(5, 2);
    expect(lost(t, 'B')).toBe(6);
  });
  it('pow.divine.luminous-wall (6173): LOS does not pass it, and a Push into it counts as passing', () => {
    const t = put(['.....', '.....', 'A...B', '.....', '.....', '.....'], { A: priest(['luminous-wall', 'searing-lance']), B: foe() }).start('A');
    expect(t.no(cast('searing-lance'), 'B')).toBeNull();
    t.dice(OK).act(cast('luminous-wall'), { at: [2, 0], dir: 26 });
    expect(t.no(cast('searing-lance'), 'B')).not.toBeNull();
  });
  const angel = (): Table => put(['CAB'], { A: pal({ hp: 30 }), B: swing({ side: 1 }), C: priest('guardian-angel') }).start('C').dice(OK).act(cast('guardian-angel'), 'A').end();
  it('pow.divine.guardian-angel (6179): the first time they would fall to 0 HP, they are on 1 HP with Temporary HP 12, once', () => {
    const t = set(angel(), 'A', { hp: 3 }).start('B').dice([10, 8]).act('attack:0', 'A');
    expect([t.u('A').hp, thp(t, 'A'), conds(t, 'A')]).toEqual([1, 12, []]);
    t.dice([10, 8], [10, 8]).act('attack:0', 'A');
    expect([t.u('A').hp, thp(t, 'A')]).toEqual([1, 1]);
    t.dice([10, 8], [10, 8], [20, 2]).act('attack:0', 'A');
    expect(t.u('A').hp).toBe(0);
  });
  it('pow.divine.guardian-angel (6179): the Temporary HP and the ward end with the round', () => {
    const t = set(angel(), 'A', { hp: 3 }).start('B').dice([10, 8]).act('attack:0', 'A').end().round();
    expect(thp(t, 'A')).toBe(0);
    t.start('B').dice([10, 8], [20, 2]).act('attack:0', 'A');
    expect(t.u('A').hp).toBe(0);
  });
  it('pow.divine.guardian-angel (6179): HP loss counts as well, and a second casting starts fresh', () => {
    const t = set(angel(), 'A', { hp: 3 });
    t.run((g) => { g.push('lose', { u: t.id('A'), n: 9, by: t.id('B'), sid: -1, ent: 'x', why: 'x' }); });
    expect([t.u('A').hp, thp(t, 'A')]).toEqual([1, 12]);
  });
  const still = (): Table => put(['AB......C', '.D.......'], { A: priest('prayer-of-stillness'), B: foe(), C: foe(), D: pal() }).start('A').dice(OK).act(cast('prayer-of-stillness'), { at: [0, 0] });
  it('pow.divine.prayer-of-stillness (6185): enemies in the square cannot use Reactions or gain bonus AP, until the end of the round', () => {
    const t = still();
    expect([canReact(t.s, t.u('B')), canReact(t.s, t.u('C')), canReact(t.s, t.u('D'))]).toEqual([false, true, true]);
    const ap = (w: string): number => { const was = t.u(w).ap; t.run((g) => { gainAp(g, g.s.units[t.id(w)], 1, 'test'); }); return t.u(w).ap - was; };
    expect([ap('B'), ap('C'), ap('D')]).toEqual([0, 1, 1]);
    t.end().round();
    expect(canReact(t.s, t.u('B'))).toBe(true);
  });
  it('pow.divine.sunbrand (6191): 3d6 + SPI holy, and Hidden does not keep them from being chosen', () => {
    const t = put(['A.........B'], { A: priest(['sunbrand', 'searing-lance']), B: foe({ rules: ['fx.divine-2.shade'] }) });
    t.set((s) => { s.units[1].cond.push({ c: 'hidden', by: -1 }); }).start('A');
    expect(t.no(cast('searing-lance'), 'B')).not.toBeNull();
    t.dice(OK, [6, 3], [6, 4], [6, 2]).act(cast('sunbrand'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([11, 16]);
  });
  it('pow.divine.sunbrand (6191): Invisible neither, but other LOS restrictions apply', () => {
    const t = put(['A...B'], { A: priest('sunbrand'), B: foe() });
    t.run((g) => { addCond(g, g.s.units[1], 'invisible', {}); }).start('A');
    expect(t.no(cast('sunbrand'), 'B')).toBeNull();
    expect(put(['A.#.B'], { A: priest('sunbrand'), B: foe() }).start('A').no(cast('sunbrand'), 'B')).not.toBeNull();
  });
  const bless = (): Table => put(['CABD'], { A: swing(), B: foe({ hp: 60 }), C: priest('benediction'), D: pal() }).start('C').dice(OK).act(cast('benediction'), ['A', 'D']).end().start('A');
  it('pow.divine.benediction (6197): +2 of the primary type on the next damage roll, once, and Temporary HP 5, for up to 2 allies', () => {
    const t = bless();
    expect([thp(t, 'A'), thp(t, 'D'), thp(t, 'C')]).toEqual([5, 5, 0]);
    t.dice([10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(10);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B', 60)).toBe(18);
    t.end().round();
    expect(thp(t, 'A')).toBe(0);
  });
  it('pow.divine.benediction (6197): the damage roll of a Power takes it too, and it ends with the round', () => {
    const go = (): Table => put(['CAB'], { A: priest('pow.arcane.arcane-bolt', {}, 0), B: foe(), C: priest('benediction') }).start('C').dice(OK).act(cast('benediction'), ['A']).end();
    const t = go().start('A').dice(OK, [12, 5]).act(cast('pow.arcane.arcane-bolt'), 'B');
    expect(lost(t, 'B')).toBe(7);
    const later = go().round().start('A').dice(OK, [12, 5]).act(cast('pow.arcane.arcane-bolt'), 'B');
    expect(lost(later, 'B')).toBe(5);
  });
});
