import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.psychic-2-test.full', KIT = 'fx.psychic-2-test.kit';
beforeAll(async () => {
  await ready('psychic-2');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  // Free abilities that teleport, hide, burn, check, and shove.
  const at = (id: string, ...ops: any[]) => ({ id, name: id, cost: {}, target: [{ t: 'unit' as const, who: 'any' as const, range: 40, unseen: true }], do: ops });
  C.addRule(KIT, KIT, { name: 'kit', acts: [
    at('blink', { op: 'teleport', who: 'tgt', d: 2 }),
    at('vanish', { op: 'cond', to: 'tgt', c: 'invisible' }),
    at('burn', { op: 'lose', to: 'tgt', roll: '1' }),
    at('hurt', { op: 'damage', to: 'tgt', roll: '1d10', type: 'fire' }),
    at('test', { op: 'check', who: 'tgt', ab: 'STR' }),
    at('shove', { op: 'push', to: 'tgt', d: 6 }),
    at('gain', { op: 'ap', to: 'tgt', n: 1, bonus: true }),
  ] });
});
const P = 'pow.psychic.';
/** INT 2, 9 AP, 20 NRG. A 15 passes a Casting Check. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 20, lvl: 5, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ap: 3, ...x });
const armed = (item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 60, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const PASS: [number, number] = [20, 15];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const use = (t: Table, id: string, w: string): Table => t.act(`ability:${KIT}#act.${id}`, w);
const kit = (x: Who): Who => ({ ...x, rules: [...(x.rules ?? []), KIT] });
/** The names of the effects that are on somebody. */
const names = (t: Table, w: string): string[] => t.u(w).rules.map((r) => C.rules.get(r.r)!.name);
const BOSS: Who = { m: 'mon.the-ancient-void-dragon' };
const AREA = (x: number, y: number) => ({ at: [x, y] as [number, number] });

describe('psychic-2', () => {
  it('pow.psychic.psychic-lance (7306): 3d8 + INT psychic at 24", for 2 AP and 3 NRG', () => {
    const t = put([`A${'.'.repeat(23)}B.C`], { A: mage(['psychic-lance']), B: foe(), C: foe() }).start('A');
    expect(no(t, 'psychic-lance', 'C')).not.toBeNull();
    act(t.dice(PASS, [8, 4], [8, 5], [8, 6]), 'psychic-lance', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([17, 7, 17]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic' });
  });
  it('pow.psychic.telekinetic-slam (7312): a 4" Slide in the direction I choose, and nothing more without a Collision', () => {
    const t = put(['.........', '.........', '.........', '.........', '..AB.....', '.........', '.........', '.........', '.........'], { A: mage(['telekinetic-slam']), B: foe() }).start('A');
    t.say('North');
    act(t.dice(PASS), 'telekinetic-slam', 'B');
    expect(dmg(t, 'B')).toBe(0);
    expect(t.u('B').sq).toBe(t.sq(3, 0));
  });
  it('pow.psychic.telekinetic-slam (7312): 2d8 + INT arcane on a Collision', () => {
    const t = put(['AB.#.....'], { A: mage(['telekinetic-slam']), B: foe() }).start('A');
    t.say('East');
    act(t.dice(PASS, [8, 5], [8, 6]), 'telekinetic-slam', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(2, 0), 13]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
  });
  it('pow.psychic.mass-push (7318): enemies in a 4x4 go 3" away from the centre, and allies stay', () => {
    const rows = Array.from({ length: 16 }, () => '................');
    rows[0] = 'A...............';
    rows[6] = '......B.........';
    rows[8] = '......D.C.......';
    const t = put(rows, { A: mage(['mass-push']), B: foe(), C: foe(), D: pal() }).start('A');
    const from = ['B', 'C', 'D'].map((w) => t.u(w).sq);
    act(t.dice(PASS), 'mass-push', AREA(6, 6));
    expect(t.u('D').sq).toBe(from[2]);
    const w = t.s.map.w, xy = (s: number) => [s % w, Math.floor(s / w)];
    for (const [i, u] of (['B', 'C'] as const).entries()) {
      const [x0, y0] = xy(from[i]), [x1, y1] = xy(t.u(u).sq), far = (x: number, y: number) => Math.hypot(x - 7.5, y - 7.5);
      expect(far(x1, y1)).toBeGreaterThan(far(x0, y0) + 2);
    }
    expect([dmg(t, 'B'), t.u('A').nrg]).toEqual([0, 19]);
  });
  it('pow.psychic.waking-dream (7324): a failed SPI Check puts them to sleep, and a pass does nothing', () => {
    const t = put(['A...B'], { A: mage(['waking-dream']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'waking-dream', 'B');
    expect(conds(t, 'B')).toContain('sleeping');
    const u = put(['A...B'], { A: mage(['waking-dream']), B: foe() }).start('A');
    act(u.dice(PASS, [20, 18]), 'waking-dream', 'B');
    expect(conds(u, 'B')).toEqual([]);
  });
  it('pow.psychic.clairvoyant-sweep (7330): Hidden and Invisible within 12" can be seen and targeted, also when hidden again, but not past 12"', () => {
    const t = put([`A${'.'.repeat(11)}B.C`], { A: mage(['clairvoyant-sweep', 'psychic-lance']), B: foe({ hidden: true }), C: foe({ cond: { invisible: true } }) }).start('A');
    expect(no(t, 'psychic-lance', 'B')).not.toBeNull();
    act(t.dice(PASS), 'clairvoyant-sweep');
    expect([no(t, 'psychic-lance', 'B'), t.u('A').nrg]).toEqual([null, 20]);
    expect(no(t, 'psychic-lance', 'C')).not.toBeNull();
    t.set((s) => { s.units[t.id('B')].cond.push({ c: 'invisible' } as never); });
    expect(no(t, 'psychic-lance', 'B')).toBeNull();
    t.end().round().start('A');
    expect(no(t, 'psychic-lance', 'B')).not.toBeNull();
  });
  it('pow.psychic.clairvoyant-sweep (7330): Blocking terrain still stops LOS', () => {
    const t = put(['A..#.B'], { A: mage(['clairvoyant-sweep', 'psychic-lance']), B: foe({ cond: { invisible: true } }) }).start('A');
    act(t.dice(PASS), 'clairvoyant-sweep');
    expect(no(t, 'psychic-lance', 'B')).not.toBeNull();
  });
  it('pow.psychic.neural-drain (7336): 2d10 + INT psychic, and +1 AP at once', () => {
    const t = put(['A...B'], { A: mage(['neural-drain'], { ap: 3 }), B: foe() }).start('A');
    act(t.dice(PASS, [10, 7], [10, 3]), 'neural-drain', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([12, 2, 16]);
  });
  it('pow.psychic.ego-whip (7342): a failed INT Check loses 2 AP, never below 0, and a pass loses none', () => {
    const go = (ap: number, roll: number): number[] => {
      const t = put(['A.B'], { A: mage(['ego-whip']), B: foe({ ap }) }).start('A');
      act(t.dice(PASS, [20, roll]), 'ego-whip', 'B');
      return [t.u('B').ap, t.u('A').ap, t.u('A').nrg];
    };
    expect([go(3, 2), go(1, 2), go(3, 18)]).toEqual([[1, 8, 18], [0, 8, 18], [3, 8, 18]]);
  });
  it('pow.psychic.shared-reflex (7348): up to 2 allies, +2 AV against ranged attacks and not melee, until the end of the round', () => {
    const t = put(['A.B.C.', '....F.', '..E...'], { A: mage(['shared-reflex']), B: pal(), C: pal(), E: armed('wpn.shortbow'), F: armed() }).start('A');
    expect(no(t, 'shared-reflex', 'A')).not.toBeNull();
    act(t.dice(PASS), 'shared-reflex', ['B', 'C']);
    const hp = (w: string) => dmg(t, w);
    t.end().start('E');
    t.dice([6, 5]).act('attack:0', 'B');
    expect(hp('B')).toBe(6);
    t.end().start('F');
    t.dice([10, 5]).act('attack:0', 'C');
    expect(hp('C')).toBe(8);
  });
  it('pow.psychic.temporal-skew (7354): a Hero still to act loses the activation, and one who has acted loses nothing', () => {
    const t = put(['A.B.C'], { A: mage(['temporal-skew']), B: foe(), C: foe() }).start('A');
    t.set((s) => { s.units[t.id('C')].acted = true; });
    act(t.dice(PASS, [20, 2]), 'temporal-skew', 'B');
    act(t.dice(PASS, [20, 2]), 'temporal-skew', 'C');
    expect([t.u('B').acted, t.u('C').acted, t.u('A').nrg]).toEqual([true, true, 14]);
    expect(t.evs('note').filter((e) => (e as any).k === 'skipped')).toHaveLength(1);
    const u = put(['A.B'], { A: mage(['temporal-skew']), B: foe() }).start('A');
    act(u.dice(PASS, [20, 18]), 'temporal-skew', 'B');
    expect(u.u('B').acted).toBeFalsy();
  });
  it('pow.psychic.temporal-skew (7354): one who is activating has that activation ended at once', () => {
    const t = put(['A.B'], { A: mage(['temporal-skew']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'temporal-skew', 'A');
    expect([t.s.active === t.id('A'), t.u('A').acted]).toEqual([false, true]);
  });
  it('pow.psychic.temporal-skew (7354): a Boss makes no Check, uses no AI Step, and rolls its first attack damage with Disadvantage', () => {
    const t = put(['A.....B...', '..........', '..........'], { A: mage(['temporal-skew']), B: BOSS }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS), 'temporal-skew', 'B');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    expect(t.u('B').acted).toBeFalsy();
    expect(names(t, 'B').filter((n) => n.startsWith('Temporal'))).toEqual(['Temporal Skew', 'Temporal Skew (attack)']);
    expect(t.evs('check').filter((e: any) => e.u === t.id('B'))).toHaveLength(0);
  });
  it('pow.psychic.psychic-field (7360): enemies in a 4x4 roll Checks with Disadvantage this round, and allies do not', () => {
    const t = put(['A........', '....B.C..', '.........'], { A: mage(['psychic-field'], { rules: [KIT] }), B: foe(), C: pal() }).start('A');
    act(t.dice(PASS), 'psychic-field', AREA(3, 0));
    use(t.dice([20, 15], [20, 4]), 'test', 'B');
    use(t.dice([20, 15]), 'test', 'C');
    expect(t.left).toBe(0);
    expect(t.evs('check').slice(-2).map((e: any) => e.total)).toEqual([4, 15]);
    t.end().round().start('A');
    use(t.dice([20, 15]), 'test', 'B');
    expect(t.left).toBe(0);
  });
  it('pow.psychic.reflex-override (7366): teleport up to 6" when targeted, and an attacker who can no longer reach does nothing', () => {
    const t = put(['AE..........'], { A: mage(['reflex-override'], { ap: 2 }), E: armed() }).start('E');
    t.say('reflex-override', String(t.sq(6, 0))).dice(PASS).act('attack:0', 'A');
    expect(t.u('A').sq).toBe(t.sq(6, 0));
    expect([dmg(t, 'A'), t.u('A').ap, t.u('A').nrg]).toEqual([0, 1, 19]);
    expect(t.left).toBe(0);
  });
  it('pow.psychic.counterthrust (7372): an enemy that ends a Move within 1" suffers 2d6 + INT psychic and is Pushed 2" away', () => {
    const t = put(['A.....B..'], { A: mage(['counterthrust'], { ap: 2 }), B: foe({ ap: 3 }) }).start('B');
    t.say('counterthrust', 'Counterthrust').dice(PASS, [6, 3], [6, 4]).move(1, 0);
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('B').sq]).toEqual([0, 9, t.sq(3, 0)]);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([1, 18]);
  });
  it('pow.psychic.counterthrust (7372): a diagonal stop is within 1" (2.6, owner), and an ally never sets it off', () => {
    const t = put(['A.....', '.....B'], { A: mage(['counterthrust'], { ap: 2 }), B: foe({ ap: 3 }) }).start('B');
    t.say('counterthrust', 'Counterthrust').dice(PASS, [6, 3], [6, 4]).move(1, 1);
    expect([dmg(t, 'B'), t.u('A').ap]).toEqual([9, 1]);
    const u = put(['A.....B'], { A: mage(['counterthrust'], { ap: 2 }), B: pal() }).start('B');
    u.say('counterthrust').move(1, 0);
    expect([dmg(u, 'B'), u.u('A').ap]).toEqual([0, 2]);
  });
  it('pow.psychic.astral-anchor (7378): no teleport and no becoming Invisible until the end of the round', () => {
    const t = put(['A...B....'], { A: mage(['astral-anchor'], { rules: [KIT] }), B: foe() }).start('A');
    act(t.dice(PASS), 'astral-anchor', 'B');
    const at = t.u('B').sq;
    use(t, 'blink', 'B');
    use(t, 'vanish', 'B');
    expect([t.u('B').sq, conds(t, 'B'), t.u('A').nrg]).toEqual([at, [], 19]);
    t.end().round().start('A');
    use(t, 'vanish', 'B');
    expect(conds(t, 'B')).toContain('invisible');
  });
  it('pow.psychic.mind-control (7384): I choose the path of their next voluntary movement, once', () => {
    const t = put(['A...B.....'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    expect(names(t, 'B')).toEqual(['Mind Control']);
    t.end().start('B');
    const mine = (): number => t.asked.filter((q) => q.side === 0 && /Mind Control|path|move/i.test(q.title)).length;
    t.move(5, 0);
    expect([mine() > 0, names(t, 'B')]).toEqual([true, []]);
  });
  it('pow.psychic.mind-control (7384): a pass changes nothing, one who has acted is not held, and an unused hold ends with their activation', () => {
    const t = put(['A...B'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 18]), 'mind-control', 'B');
    expect(names(t, 'B')).toEqual([]);
    const u = put(['A...B'], { A: mage(['mind-control']), B: foe() }).start('A');
    u.set((s) => { s.units[u.id('B')].acted = true; });
    act(u.dice(PASS, [20, 2]), 'mind-control', 'B');
    expect(names(u, 'B')).toEqual([]);
    const v = put(['A...B'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(v.dice(PASS, [20, 2]), 'mind-control', 'B');
    v.end().start('B').end();
    expect(names(v, 'B')).toEqual([]);
  });
  it('pow.psychic.mind-control (7384): a Hero with no AP left is not affected, and the NRG is spent', () => {
    const t = put(['A...B'], { A: mage(['mind-control']), B: foe({ ap: 0 }) }).start('A');
    act(t.dice(PASS), 'mind-control', 'B');
    expect([t.left, t.u('A').nrg]).toEqual([0, 19]);
    expect(names(t, 'B')).toEqual([]);
  });
  it('pow.psychic.mind-control (7384): a Boss makes no Check, and loses its AI Steps and one damage roll\'s edge', () => {
    const t = put(['A.....B...', '..........', '..........'], { A: mage(['mind-control']), B: BOSS }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS), 'mind-control', 'B');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    expect(names(t, 'B').filter((n) => n.startsWith('Mind'))).toEqual(['Mind Control', 'Mind Control (attack)']);
  });
  it('pow.psychic.kinetic-barrier (7390): the first damage is less by 2d8 + the caster\'s INT, and the second is not', () => {
    const t = put(['A.B'], { A: mage(['kinetic-barrier'], { rules: [KIT] }), B: pal() }).start('A');
    expect(no(t, 'kinetic-barrier', 'A')).not.toBeNull();
    act(t.dice(PASS), 'kinetic-barrier', 'B');
    use(t.dice([10, 9], [8, 2], [8, 3]), 'hurt', 'B');
    expect(dmg(t, 'B')).toBe(2);
    use(t.dice([10, 6]), 'hurt', 'B');
    expect(dmg(t, 'B')).toBe(8);
  });
  it('pow.psychic.kinetic-barrier (7390): never below 0, and gone at the end of the round', () => {
    const t = put(['A.B'], { A: mage(['kinetic-barrier'], { rules: [KIT] }), B: pal() }).start('A');
    act(t.dice(PASS), 'kinetic-barrier', 'B');
    use(t.dice([10, 1], [8, 8], [8, 8]), 'hurt', 'B');
    expect(dmg(t, 'B')).toBe(0);
    act(t.dice(PASS), 'kinetic-barrier', 'B');
    t.end().round().start('A');
    use(t.dice([10, 6]), 'hurt', 'B');
    expect(dmg(t, 'B')).toBe(6);
  });
  it('pow.psychic.psychometric-surge (7396): my psychic damage rolls gain 1d6 psychic until the end of the round', () => {
    const t = put(['A...B'], { A: mage(['psychometric-surge', 'psychic-lance']), B: foe() }).start('A');
    act(t.dice(PASS), 'psychometric-surge');
    act(t.dice(PASS, [8, 1], [8, 1], [8, 1], [6, 4]), 'psychic-lance', 'B');
    expect(dmg(t, 'B')).toBe(9);
    t.end().round().start('A');
    act(t.dice(PASS, [8, 1], [8, 1], [8, 1]), 'psychic-lance', 'B');
    expect(dmg(t, 'B')).toBe(14);
  });
  it('pow.psychic.psychometric-surge (7396): other damage gains nothing, and Pain Mirror\'s damage does', () => {
    const t = put(['A..B.E'], { A: mage(['psychometric-surge', 'telekinetic-slam', 'pain-mirror']), B: pal(), E: armed('wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'psychometric-surge');
    act(t.dice(PASS), 'pain-mirror', 'B');
    t.end().start('E');
    t.dice([6, 4], [8, 5], [6, 3]).act('attack:0', 'B');
    expect(dmg(t, 'E')).toBe(10);
  });
  it('pow.psychic.mind-scour (7401): 2d10 + INT psychic to enemies in a 3x3, who cannot use Reactions this round', () => {
    const t = put(['A........', '....BC...', '.........'], { A: mage(['mind-scour']), B: foe(), C: pal() }).start('A');
    act(t.dice(PASS, [10, 4], [10, 5]), 'mind-scour', AREA(3, 0));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('A').nrg]).toEqual([11, 0, 17]);
    expect([names(t, 'B'), names(t, 'C')]).toEqual([['Mind Scour'], []]);
  });
  it('pow.psychic.grav-shift (7407): enemies are Slowed, and the first time one leaves it suffers 1d8 + the caster\'s INT arcane', () => {
    const t = put(['A.........', '....B.....', '..........'], { A: mage(['grav-shift'], { rules: [KIT] }), B: foe({ plain: [0, 0, 7, 0] }) }).start('A');
    act(t.dice(PASS), 'grav-shift', AREA(3, 0));
    expect([conds(t, 'B'), dmg(t, 'B'), t.u('A').nrg]).toEqual([['slowed'], 0, 18]);
    use(t.dice([8, 5]), 'shove', 'B');
    expect(dmg(t, 'B')).toBe(7);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
    t.set((s) => { s.units[t.id('B')].sq = t.sq(4, 1); }).dice();
    use(t, 'shove', 'B');
    expect(dmg(t, 'B')).toBe(7);
  });
  it('pow.psychic.grav-shift (7407): an ally in the square is left alone, and the square is gone at the end of the round', () => {
    const t = put(['A.........', '....B.....', '..........'], { A: mage(['grav-shift'], { rules: [KIT] }), B: pal() }).start('A');
    act(t.dice(PASS), 'grav-shift', AREA(3, 0));
    use(t.dice(), 'shove', 'B');
    expect([conds(t, 'B'), dmg(t, 'B')]).toEqual([[], 0]);
    const u = put(['A.........', '....B.....', '..........'], { A: mage(['grav-shift'], { rules: [KIT] }), B: foe() }).start('A');
    act(u.dice(PASS), 'grav-shift', AREA(3, 0));
    u.end().round().start('A');
    use(u.dice(), 'shove', 'B');
    expect(dmg(u, 'B')).toBe(0);
  });
  it('pow.psychic.pain-mirror (7413): the first damage from an enemy costs that enemy 1d8 + the caster\'s INT psychic, once', () => {
    const t = put(['A.BE'], { A: mage(['pain-mirror']), B: pal(), E: armed('wpn.longsword', { ap: 3 }) }).start('A');
    act(t.dice(PASS), 'pain-mirror', 'B');
    t.end().start('E');
    t.dice([10, 4], [8, 5]).act('attack:0', 'B');
    expect([dmg(t, 'E'), dmg(t, 'B')]).toEqual([7, 7]);
    t.dice([10, 4], [10, 4]).act('attack:0', 'B');
    expect(dmg(t, 'E')).toBe(7);
  });
  it('pow.psychic.pain-mirror (7413, 500): of two on one ally the one with the higher INT behind it counts, in either order', () => {
    // Found by the arena: which is the stronger asks for INT, and INT asked for the very list that was being made.
    for (const [first, then] of [['A', 'C'], ['C', 'A']]) {
      const t = put(['A.BE', 'C...'], { A: mage(['pain-mirror']), C: mage(['pain-mirror'], { plain: [0, 0, 5, 0] }), B: pal(), E: armed('wpn.longsword', { ap: 3 }) });
      for (const x of [first, then]) { t.start(x); act(t.dice(PASS), 'pain-mirror', 'B'); t.end(); }
      t.start('E').dice([10, 4], [8, 5]).act('attack:0', 'B');
      expect(dmg(t, 'E'), `${first} before ${then}`).toBe(10);
    }
  });
  it('pow.psychic.psychic-renewal (7419): 12 Temporary HP until the end of the round, and Prone is removed, also on myself', () => {
    const t = put(['A.B'], { A: mage(['psychic-renewal']), B: pal({ cond: { prone: true } }) }).start('A');
    act(t.dice(PASS), 'psychic-renewal', 'B');
    expect([t.u('B').thp, conds(t, 'B'), t.u('A').nrg]).toEqual([12, [], 18]);
    act(t.dice(PASS), 'psychic-renewal', 'A');
    expect(t.u('A').thp).toBe(12);
    t.end().round();
    expect([t.u('A').thp, t.u('B').thp]).toEqual([0, 0]);
  });
});
