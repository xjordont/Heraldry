import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, canReact } from '../../src/engine/unit.ts';
import { mods } from '../../src/engine/query.ts';

const FULL = 'fx.divine-3.full';
beforeAll(async () => {
  await ready('divine-3', 'divine-1', 'divine-2', 'arcane-1', 'scroll-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 30 }] });
});
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`);
const cast = (s: string): string => `power:${id(s)}`;
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 30, luck: 0, hp: 60, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ...x });
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 60, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }], ...x.rec } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const set = (t: Table, who: string, f: Record<string, unknown>): Table => t.set((s) => { Object.assign(s.units[t.id(who)], f); });
const boss = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].mon!.boss = true; });
const afflict = (t: Table, who: string, ...c: ('knockedOut' | 'prone' | 'cursed')[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(who)], x, {}); });
const OK: [number, number] = [20, 15];
const n = <T>(k: number, x: T): T[] => Array.from({ length: k }, () => x);

describe('divine Tier 3', () => {
  it('pow.divine.divine-wrath (6209): 4d8 + SPI holy, one roll for every enemy in a 6" square, and no ally', () => {
    const t = put(['A.B.C.D....E'], { A: priest('divine-wrath'), B: foe(), C: pal(), D: foe(), E: foe() }).start('A');
    t.dice(OK, ...n(4, [8, 3] as [number, number])).act(cast('divine-wrath'), { at: [4, 0] });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left, t.u('A').ap, t.u('A').nrg]).toEqual([14, 0, 14, 0, 0, 6, 23]);
  });
  it('pow.divine.heavens-spear (6215): 5d6 + SPI holy to every enemy on a 1" wide line of 24"', () => {
    const t = put(['AB.C.D', '..E...'], { A: priest('heavens-spear'), B: foe(), C: pal(), D: foe(), E: foe() }).start('A');
    t.dice(OK, ...n(5, [6, 2] as [number, number])).act(cast('heavens-spear'), { dir: t.sq(1, 0) } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left, t.u('A').nrg]).toEqual([12, 0, 12, 0, 0, 20]);
  });
  const guardians = (rows: string[], who: Record<string, Who>): Table => put(rows, who).start('A').dice(OK).act(cast('spirit-guardians'));
  it('pow.divine.spirit-guardians (6221): 2d6 + SPI of the caster when an enemy starts in the Aura, once, not for allies', () => {
    const t = guardians(['AB.C'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }), C: pal() }).end();
    expect(lost(t, 'B')).toBe(0);
    t.dice([6, 4], [6, 3]).start('B');
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
    t.move(5, 0).move(9, 0).move(5, 0);
    expect(lost(t, 'B')).toBe(9);
    t.end().start('C');
    expect(lost(t, 'C')).toBe(0);
  });
  it('pow.divine.spirit-guardians (6221): an enemy that enters takes it, within 6" and not beyond, until the end of the round', () => {
    const t = guardians(['A...........B'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }) }).end().start('B');
    t.move(7, 0);
    expect(lost(t, 'B')).toBe(0);
    t.dice([6, 1], [6, 1]).move(6, 0);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
    const later = guardians(['AB'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }) }).end().round().start('B');
    expect(lost(later, 'B')).toBe(0);
  });
  it('pow.divine.spirit-guardians (6221, R-202): the caster moving the Aura onto an enemy does nothing', () => {
    const t = guardians(['A.........B'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }) });
    t.move(5, 0);
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
  });
  it('pow.divine.mass-heal (6227): up to 4 allies each regain 2d8 + SPI HP', () => {
    const t = put(['ABCDEF'], { A: priest('mass-heal'), B: pal(), C: pal(), D: pal(), E: pal(), F: pal() }).set((s) => { for (const u of s.units) u.hp = 10; }).start('A');
    expect(t.no(cast('mass-heal'), ['B', 'C', 'D', 'E', 'F'])).not.toBeNull();
    expect(t.no(cast('mass-heal'), 'A')).not.toBeNull();
    t.dice(OK, [8, 5], [8, 4]).act(cast('mass-heal'), ['B', 'C', 'D', 'E']);
    expect(['A', 'B', 'C', 'D', 'E', 'F'].map((w) => t.u(w).hp)).toEqual([10, 21, 21, 21, 21, 10]);
    expect([t.left, t.u('A').nrg]).toEqual([0, 28]);
  });
  const downed = (cursed = false): Table => {
    const t = set(put(['AB....', '......'], { A: priest('resurrection-light'), B: pal(), C: foe() }), 'B', { hp: 0, wounds: 1 });
    return afflict(t, 'B', 'knockedOut', 'prone', ...(cursed ? ['cursed' as const] : [])).start('A');
  };
  it('pow.divine.resurrection-light (6233): 1 HP, no longer Knocked Out or Prone, may Shift 2", and the Wound stays', () => {
    const t = downed().dice(OK).act(cast('resurrection-light'), 'B');
    expect([t.u('B').hp, conds(t, 'B'), t.u('B').wounds, t.u('A').ap, t.u('A').nrg]).toEqual([1, [], 1, 6, 27]);
    expect(t.asked.some((q) => /Shift|Resurrection/i.test(q.title))).toBe(true);
    const full = put(['AB'], { A: priest('resurrection-light'), B: pal({ hp: 5 }) }).start('A');
    expect(full.no(cast('resurrection-light'), 'B')).not.toBeNull();
  });
  it('pow.divine.resurrection-light (6233, R-203): nothing happens for a Cursed target', () => {
    const t = downed(true).dice(OK).act(cast('resurrection-light'), 'B');
    expect([t.u('B').hp, conds(t, 'B').includes('knockedOut'), conds(t, 'B').includes('prone')]).toEqual([0, true, true]);
  });
  const chained = (nat: number): Table => put(['A...B'], { A: priest('judgement-of-chains'), B: foe() }).start('A').dice(OK, ...n(4, [8, 4] as [number, number]), [20, nat]).act(cast('judgement-of-chains'), 'B');
  it('pow.divine.judgement-of-chains (6239): 4d8 + SPI holy, and a failed STR Check Immobilizes', () => {
    const t = chained(2);
    expect([lost(t, 'B'), conds(t, 'B'), t.left]).toEqual([18, ['immobilized'], 0]);
    expect(conds(chained(18), 'B')).toEqual([]);
  });
  const burn = (who: Who): Table => put(['A...B'], { A: priest('purifying-inferno'), B: who }).start('A').dice(OK, ...n(4, [4, 3] as [number, number])).act(cast('purifying-inferno'), { at: [4, 0] });
  it('pow.divine.purifying-inferno (6245): 4d4 + SPI fire, and each other enemy loses 1 AP, to a minimum of 0', () => {
    const t = burn(foe({ ap: 2 }));
    expect([lost(t, 'B'), t.u('B').ap, t.left]).toEqual([14, 1, 0]);
    expect(burn(foe({ ap: 0 })).u('B').ap).toBe(0);
    expect(mods(t.s, 'noAiSteps', t.id('B'))).toEqual([]);
  });
  it('pow.divine.purifying-inferno (6245): a Monster, a Boss too, uses no AI Step before the end of their next activation', () => {
    for (const b of [false, true]) {
      const t = put(['A...B'], { A: priest('purifying-inferno'), B: { m: 'mon.gorebeak-bear', ap: 2 } });
      if (b) boss(t, 'B');
      t.start('A').dice(OK, ...n(4, [4, 1] as [number, number])).act(cast('purifying-inferno'), { at: [4, 0] });
      expect([mods(t.s, 'noAiSteps', t.id('B')).length, t.u('B').ap]).toEqual([1, 2]);
      // A Boss has activated by the end of the round, and that was their next activation.
      if (b) continue;
      t.free().end().round();
      expect(mods(t.s, 'noAiSteps', t.id('B'))).toHaveLength(1);
      t.start('B');
      expect(mods(t.s, 'noAiSteps', t.id('B'))).toHaveLength(0);
    }
  });
  it('pow.divine.holy-cathedra (6251): +2 AV for allies in a 4" square, not for the caster, until the end of the round', () => {
    const go = (): Table => put(['AB...', '.C...'], { A: priest('holy-cathedra'), B: pal(), C: swing({ side: 1 }) }).start('A').dice(OK).act(cast('holy-cathedra'), { at: [1, 0] }).end().start('C');
    expect(lost(go().dice([10, 8]).act('attack:0', 'B'), 'B')).toBe(9);
    expect(lost(go().dice([10, 8]).act('attack:0', 'A'), 'A')).toBe(11);
    expect(lost(go().end().round().start('C').dice([10, 8]).act('attack:0', 'B'), 'B')).toBe(11);
  });
  it('pow.divine.holy-cathedra (6251): +2 to Checks, a Casting Check too', () => {
    const t = put(['AB...C'], { A: priest('holy-cathedra'), B: priest('sacred-spark', {}, 0), C: foe() }).start('A').dice(OK).act(cast('holy-cathedra'), { at: [1, 0] }).end().start('B');
    t.dice([20, 10], [4, 3]).act(cast('sacred-spark'), 'C');
    expect([lost(t, 'C'), t.left]).toEqual([3, 0]);
  });
  const mercy = (say = true, hp = 5, rows = 'CBA'): Table => {
    const t = put([rows], { A: priest('miraculous-intercession'), B: pal(), C: swing({ side: 1 }) });
    return set(t, 'B', { hp }).start('C').say(...(say ? ['Miraculous Intercession'] : []));
  };
  it('pow.divine.miraculous-intercession (6257): an ally who would fall is on 1 HP with Temporary HP 12, declared before the dice', () => {
    const t = mercy().dice([10, 8], OK).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('A').ap, t.u('A').nrg, t.left]).toEqual([1, 12, 7, 24, 0]);
    t.end().round();
    expect(t.u('B').thp).toBe(0);
  });
  it('pow.divine.miraculous-intercession (6257): nothing is spent when they would not fall', () => {
    const t = mercy(true, 40).dice([10, 8]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('A').ap, t.u('A').nrg]).toEqual([29, 0, 9, 30]);
  });
  it('pow.divine.miraculous-intercession (6257): not for the caster, and not beyond 12"', () => {
    const me = set(put(['C.A'], { A: priest('miraculous-intercession'), C: swing({ side: 1 }) }), 'A', { hp: 3 }).start('C').say('Miraculous Intercession');
    me.move(1, 0).dice([10, 8], [20, 2]).act('attack:0', 'A');
    expect([me.u('A').hp, me.u('A').nrg]).toEqual([0, 30]);
    const far = mercy(true, 5, 'CB............A').dice([10, 8], [20, 2]).act('attack:0', 'B');
    expect([far.u('B').hp, far.u('A').nrg]).toEqual([0, 30]);
  });
  it('pow.divine.miraculous-intercession (6257): against a damaging Power too', () => {
    const t = put(['A...B', 'C....'], { A: priest('miraculous-intercession'), B: pal(), C: priest('searing-lance', { side: 1 }) });
    set(t, 'B', { hp: 5 }).start('C').say('Miraculous Intercession').dice(OK, ...n(3, [6, 4] as [number, number]), OK).act(cast('searing-lance'), 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('A').nrg]).toEqual([1, 12, 24]);
  });
  it('pow.divine.atonement (6263): rerolls your own failed d20 Check, and the second result stands', () => {
    const t = put(['A...B'], { A: priest(['atonement', 'sacred-spark'], {}, 0), B: foe() }).start('A').say('Atonement');
    t.dice([20, 3], OK, [20, 14], [4, 2]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([2, 6, 27, 0]);
    const worse = put(['A...B'], { A: priest(['atonement', 'sacred-spark'], {}, 0), B: foe() }).start('A').say('Atonement');
    worse.dice([20, 8], OK, [20, 2]).act(cast('sacred-spark'), 'B');
    expect([lost(worse, 'B'), worse.left]).toEqual([0, 0]);
  });
  it('pow.divine.atonement (6263): not offered after a success', () => {
    const t = put(['A...B'], { A: priest(['atonement', 'sacred-spark'], {}, 0), B: foe() }).start('A').say('Atonement').dice([20, 15], [4, 2]).act(cast('sacred-spark'), 'B');
    expect([t.u('A').nrg, t.left]).toEqual([30, 0]);
  });
  it('pow.divine.atonement (6263): rerolls a natural 20 of an enemy whose Casting Check targets you', () => {
    const t = put(['A...B'], { A: priest('sacred-spark', {}, 0), B: priest('atonement', { side: 1 }, 0) }).start('A').say('Atonement');
    t.dice([20, 20], OK, [20, 2]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.left]).toEqual([0, 7, 0]);
  });
  it('pow.divine.atonement (6263, R-191): not for a natural 20 of a Power that only catches them in its area', () => {
    const t = put(['A...B'], { A: priest('radiant-burst', {}, 0), B: priest('atonement', { side: 1 }, 0) });
    t.start('A').say('Atonement').dice([20, 20], ...n(3, [4, 2] as [number, number])).act(cast('radiant-burst'), { at: [4, 0] });
    expect(t.u('B').ap).toBe(9);
  });
  const sun = (b: Who, nat: number): Table => put(['AB...'], { A: priest('sunburst'), B: b }).start('A').dice(OK, ...(b.m ? [OK] : []), ...n(4, [4, 2] as [number, number]), ...(b.m ? [] : [[20, nat] as [number, number]])).act(cast('sunburst'), { at: [3, 0] });
  it('pow.divine.sunburst (6269): 4d4 + SPI holy, and a failed SPI Check forbids Attack, Push, and Trip until the end of the round', () => {
    const t = sun(swing({ side: 1 }), 2).end().start('B');
    expect(lost(t, 'B')).toBe(10);
    expect([t.no('attack:0', 'A') !== null, t.no('push', 'A') !== null, t.no('trip:0', 'A') !== null]).toEqual([true, true, true]);
    expect(sun(swing({ side: 1 }), 18).end().start('B').no('attack:0', 'A')).toBeNull();
    expect(sun(swing({ side: 1 }), 2).end().round().start('B').no('attack:0', 'A')).toBeNull();
  });
  it('pow.divine.sunburst (6269): a Monster uses no AI Step, and their first attack damage roll alone has Disadvantage', () => {
    const t = sun({ m: 'mon.gorebeak-bear', ap: 9 }, 0);
    expect([t.left, mods(t.s, 'noAiSteps', t.id('B')).length, mods(t.s, 'noUse', t.id('B')).length]).toEqual([0, 1, 0]);
    t.free().end().start('B');
    const rolls = t.evs('damage.roll').filter((e) => e.u === t.id('B'));
    expect(rolls.map((e) => (e.dis as unknown[]).length > 0)).toEqual([true, false]);
  });
  it('pow.divine.banish-the-profane (6275): a non-Boss Undead Monster is gone until the end of the round, and comes back to their space', () => {
    const t = put(['A..B'], { A: priest('banish-the-profane'), B: { m: 'mon.undead-warrior' } }).start('A');
    const was = t.u('B').sq;
    t.dice(OK).act(cast('banish-the-profane'), 'B');
    expect([t.u('B').at, t.u('A').nrg]).toEqual(['banished', 25]);
    t.end().round();
    expect([t.u('B').at, t.u('B').sq]).toEqual(['in', was]);
  });
  it('pow.divine.banish-the-profane (6275): only a Monster that is Undead or a Fiend, and a Boss stays', () => {
    const t = put(['ABC'], { A: priest('banish-the-profane'), B: { m: 'mon.gorebeak-bear' }, C: foe() }).start('A');
    expect([t.no(cast('banish-the-profane'), 'B') !== null, t.no(cast('banish-the-profane'), 'C') !== null]).toEqual([true, true]);
    const u = boss(put(['A..B'], { A: priest('banish-the-profane'), B: { m: 'mon.undead-warrior' } }), 'B').start('A').dice(OK).act(cast('banish-the-profane'), 'B');
    expect([u.u('B').at, mods(u.s, 'noAiSteps', u.id('B')).length, u.u('B').rules.filter((r) => r.r.includes('banish')).length, u.left]).toEqual(['in', 1, 1, 0]);
  });
  const dominion = (s: string[]): Table => put(['A...B'], { A: priest(['radiant-dominion', ...s], {}, 0), B: foe() }).start('A').dice(OK).act(cast('radiant-dominion'));
  it('pow.divine.radiant-dominion (6281): Divine Prayers cost 1 less AP, to a minimum of 1, and their damage adds 1d6 holy', () => {
    const t = dominion(['sacred-flame', 'sacred-spark']);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 27]);
    t.dice(OK, [10, 5], [6, 4]).act(cast('sacred-flame'), 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([9, 6, 0]);
    t.dice(OK, [4, 2], [6, 1]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.u('A').ap]).toEqual([12, 5]);
  });
  it('pow.divine.radiant-dominion (6281): not for an Arcane Spell, and it ends with the round', () => {
    const t = dominion(['pow.arcane.arcane-bolt']);
    const ap = t.u('A').ap;
    t.dice(OK, [12, 5]).act(cast('pow.arcane.arcane-bolt'), 'B');
    expect([lost(t, 'B'), ap - t.u('A').ap, t.left]).toEqual([5, 2, 0]);
    const later = dominion(['sacred-flame']).end().round().start('A').dice(OK, [10, 5]).act(cast('sacred-flame'), 'B');
    expect([lost(later, 'B'), later.left]).toEqual([5, 0]);
  });
  const vow = (): Table => put(['CAB....'], { A: pal({ ap: 3 }), B: foe({ ap: 9, nrg: 30, rules: [FULL], rec: { powers: ['pow.divine.banish-weakness'] } }), C: priest('unbreakable-vow') }).start('C').dice(OK).act(cast('unbreakable-vow'), 'A').end();
  it('pow.divine.unbreakable-vow (6286): no forced movement, and no AP is taken, until the end of the round', () => {
    const t = vow().start('B').dice([20, 20], [20, 2]).act('push', 'A');
    expect([t.u('A').sq, t.left]).toEqual([1, 0]);
    t.dice(OK, [20, 2]).act(cast('banish-weakness'), 'A');
    expect([t.u('A').ap, t.left]).toEqual([3, 0]);
    t.end().round();
    expect([mods(t.s, 'noForced', t.id('A')).length, mods(t.s, 'noLose', t.id('A')).length]).toEqual([0, 0]);
  });
  it('pow.divine.seraphic-strike (6292): teleport to a space within 1" of the target, then 5d6 + SPI holy', () => {
    const t = put(['A.......B..'], { A: priest('seraphic-strike'), B: foe() }).start('A');
    expect(t.no(cast('seraphic-strike'), 'B', [5, 0])).not.toBeNull();
    expect(t.no(cast('seraphic-strike'), 'B', [8, 0])).not.toBeNull();
    t.dice(OK, ...n(5, [6, 3] as [number, number])).act(cast('seraphic-strike'), 'B', [7, 0]);
    expect([t.u('A').sq, lost(t, 'B'), t.left, t.u('A').nrg]).toEqual([7, 17, 0, 24]);
  });
  it('pow.divine.seraphic-strike (6292): the destination must be in LOS of the caster', () => {
    const t = put(['A...#B..', '.....#..'], { A: priest('seraphic-strike'), B: foe() }).start('A');
    expect(t.no(cast('seraphic-strike'), 'B', [6, 0])).not.toBeNull();
  });
  const edict = (): Table => put(['AB.....C'], { A: priest('edict-of-silence'), B: priest(['sacred-spark', 'sacred-flame', 'searing-lance'], { side: 1 }), C: priest(['sacred-flame'], { side: 1 }) }).start('A').dice(OK).act(cast('edict-of-silence'), { at: [0, 0] }).end().start('B');
  it('pow.divine.edict-of-silence (6298): enemies in the square cast no Tier 1 to 3 Power, but Tier 0, until the end of the round', () => {
    const t = edict();
    expect([t.no(cast('sacred-flame'), 'A') !== null, t.no(cast('sacred-spark'), 'A')]).toEqual([true, null]);
    expect(t.end().start('C').no(cast('sacred-flame'), 'A')).toBeNull();
    expect(edict().end().round().start('B').no(cast('sacred-flame'), 'A')).toBeNull();
  });
  it('pow.divine.edict-of-silence (6298, R-196): a scroll of a Tier 1 Power is casting it too', () => {
    const go = (): Table => put(['AB..'], { A: priest('edict-of-silence'), B: pal({ side: 1, ap: 9, rec: { items: [{ e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 }] } }) });
    expect(go().start('B').no('item:0', 'A', 'A', 'A')).toBeNull();
    const t = go().start('A').dice(OK).act(cast('edict-of-silence'), { at: [0, 0] }).end().start('B');
    expect(t.no('item:0', 'A', 'A', 'A')).not.toBeNull();
  });
  const hammer = (b: Who, dice: number): Table => put(['A...B'], { A: priest('hammer-of-dawn'), B: b }).start('A').dice(OK, ...n(dice, [6, 2] as [number, number])).act(cast('hammer-of-dawn'), 'B');
  it('pow.divine.hammer-of-dawn (6304): 6d6 + SPI holy, and 1d6 more against a Monster', () => {
    const t = hammer(foe(), 6);
    expect([lost(t, 'B'), t.left, t.u('A').nrg]).toEqual([14, 0, 21]);
    const m = hammer({ m: 'mon.gorebeak-bear' }, 7);
    expect([m.u('B').hpMax - m.u('B').hp, m.left]).toEqual([16, 0]);
  });
  it('pow.divine.angelic-bulwark (6310): up to 2 allies gain +3 AV and Temporary HP 8 until the end of the round', () => {
    const go = (): Table => put(['CAB.D'], { A: pal(), B: swing({ side: 1 }), C: priest('angelic-bulwark'), D: pal() }).start('C').dice(OK).act(cast('angelic-bulwark'), ['A', 'D']).end().start('B');
    const t = go();
    expect([t.u('A').thp, t.u('D').thp, t.u('C').thp]).toEqual([8, 8, 0]);
    t.dice([10, 8]).act('attack:0', 'A');
    expect([t.u('A').thp, lost(t, 'A')]).toEqual([0, 0]);
    t.dice([10, 8], [10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(8);
    const later = go().end().round();
    expect(later.u('A').thp).toBe(0);
    later.start('B').dice([10, 8]).act('attack:0', 'A');
    expect(lost(later, 'A')).toBe(11);
  });
  const chains = (nat: number): Table => put(['A..BC'], { A: priest('chains-of-mercy'), B: foe({ ap: 9 }), C: pal() }).set((s) => { s.units[2].hp = 10; }).start('A').dice(OK, [20, nat], [6, 4]).act(cast('chains-of-mercy'), { at: [3, 0] });
  it('pow.divine.chains-of-mercy (6316): a failed SPI Check Immobilizes enemies until the end of the round, and allies regain 1d6 + SPI HP', () => {
    const t = chains(2);
    expect([conds(t, 'B'), conds(t, 'C'), t.u('C').hp, t.u('B').hp, t.left]).toEqual([['immobilized'], [], 16, 60, 0]);
    t.end().round();
    expect(conds(t, 'B')).toEqual([]);
    expect(conds(chains(18), 'B')).toEqual([]);
  });
  const verdict = (hp: number): Table => set(put(['A...B'], { A: priest('final-verdict'), B: foe({ ap: 3 }) }), 'B', { hp }).start('A').dice(OK, ...n(4, [8, 4] as [number, number])).act(cast('final-verdict'), 'B');
  it('pow.divine.final-verdict (6322): 4d8 + SPI holy, and 1 AP lost if they are below half their Max HP after it', () => {
    const half = (hp: number): [number, number] => { const t = verdict(hp); return [t.u('B').hp, t.u('B').ap]; };
    const max = put(['B'], { B: foe() }).u('B').hpMax;
    const at = Math.ceil(max / 2);
    expect(half(at + 18)).toEqual([at, max % 2 ? 3 : 3]);
    expect(half(at + 17)).toEqual([at - 1, 2]);
  });
});
