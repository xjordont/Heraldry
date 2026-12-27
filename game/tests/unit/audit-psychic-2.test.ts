import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.audit-psychic-2.full', KIT = 'fx.audit-psychic-2.kit';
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
    at('stride', { op: 'move', who: 'tgt', d: 2 }),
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
/** The names of the effects that are on somebody. */
const names = (t: Table, w: string): string[] => t.u(w).rules.map((r) => C.rules.get(r.r)!.name);
const BOSS: Who = { m: 'mon.the-ancient-void-dragon' };
const total = (t: Table): number => (t.evs('check').at(-1) as any).total;
const AREA = (x: number, y: number) => ({ at: [x, y] as [number, number] });


describe('audit of psychic-2', () => {
  it('pow.psychic.psychic-lance (7306): AV does nothing, and a Monster of a higher Level rolls no Check, so I cast without Disadvantage', () => {
    const t = put(['A...B', '.....'], { A: mage(['psychic-lance'], { lvl: 1 }), B: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS, [8, 4], [8, 5], [8, 6]), 'psychic-lance', 'B');
    expect([(t.evs('damage')[0] as any).n, t.left]).toEqual([17, 0]);
  });
  it('pow.psychic.telekinetic-slam (7312): a stop against another combatant hurts only the one who was slid, and the battlefield edge is no Collision', () => {
    const t = put(['AB.C...'], { A: mage(['telekinetic-slam']), B: foe(), C: foe() }).start('A');
    t.say('East');
    act(t.dice(PASS, [8, 5], [8, 6]), 'telekinetic-slam', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([13, 0]);
    const u = put([`${'.'.repeat(20)}A.B.`], { A: mage(['telekinetic-slam']), B: foe() }).start('A');
    u.say('East');
    act(u.dice(PASS), 'telekinetic-slam', 'B');
    expect([u.u('B').sq, dmg(u, 'B')]).toEqual([u.sq(23, 0), 0]);
  });
  it('pow.psychic.telekinetic-slam (7312): I may choose a direction that is blocked at once, and that is a Collision (1373)', () => {
    const t = put(['A...B#......'], { A: mage(['telekinetic-slam']), B: foe() }).start('A');
    t.say('East,');
    act(t.dice(PASS, [8, 5], [8, 6]), 'telekinetic-slam', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(4, 0), 13]);
  });
  it('pow.psychic.mass-push (7318): a Collision costs nothing here, and the caster in the square stays', () => {
    const t = put(['........', '........', '..A.B#..', '........', '........'], { A: mage(['mass-push']), B: foe() }).start('A');
    act(t.dice(PASS), 'mass-push', AREA(1, 1));
    expect([t.u('A').sq, t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(2, 2), t.sq(4, 2), 0]);
  });
  it('pow.psychic.waking-dream (7324): a Monster fails without a roll, and a Boss does not fall asleep', () => {
    const t = put(['A...B', '.....'], { A: mage(['waking-dream']), B: { m: 'mon.goblin' } }).start('A');
    act(t.dice(PASS), 'waking-dream', 'B');
    expect(conds(t, 'B')).toContain('sleeping');
    const u = put(['A...B....', '.........', '.........'], { A: mage(['waking-dream'], { lvl: 10 }), B: BOSS }).start('A');
    u.free().dice(PASS, PASS);
    act(u, 'waking-dream', 'B');
    expect(conds(u, 'B')).not.toContain('sleeping');
  });
  it('pow.psychic.clairvoyant-sweep (7330): the Aura goes with me, and gives my allies nothing', () => {
    const t = put([`A${'.'.repeat(13)}B`, 'D.............C'], { A: mage(['clairvoyant-sweep', 'psychic-lance']), D: mage(['psychic-lance']), B: foe({ cond: { invisible: true } }), C: foe({ cond: { invisible: true } }) }).start('A');
    act(t.dice(PASS), 'clairvoyant-sweep');
    expect([no(t, 'psychic-lance', 'B') === null, no(t, 'psychic-lance', 'C') === null]).toEqual([false, false]);
    t.move(4, 0);
    expect([no(t, 'psychic-lance', 'B'), no(t, 'psychic-lance', 'C')]).toEqual([null, null]);
    t.end().start('D');
    expect(no(t, 'psychic-lance', 'C')).not.toBeNull();
  });
  it('pow.psychic.neural-drain (7336): 5334: only one Power gives AP to the same combatant in a round', () => {
    const t = put(['A...B'], { A: mage(['neural-drain']), B: foe() }).start('A');
    act(t.dice(PASS, [10, 1], [10, 1]), 'neural-drain', 'B');
    expect(t.u('A').ap).toBe(8);
    act(t.dice(PASS, [10, 1], [10, 1]), 'neural-drain', 'B');
    expect([t.u('A').ap, dmg(t, 'B')]).toEqual([6, 8]);
  });
  it('pow.psychic.ego-whip (7342): a Monster fails without a roll and loses its AI Steps instead (7582)', () => {
    const t = put(['A...B', '.....'], { A: mage(['ego-whip']), B: { m: 'mon.goblin' } }).start('A');
    expect(!!t.u('B').mon!.shaken).toBe(false);
    act(t.dice(PASS), 'ego-whip', 'B');
    expect([t.left, !!t.u('B').mon!.shaken]).toEqual([0, true]);
  });
  it('pow.psychic.shared-reflex (7348): a thrown weapon is a ranged attack, and a second casting does not add up', () => {
    const t = put(['A.BE'], { A: mage(['shared-reflex']), B: pal(), E: armed('wpn.handaxe') }).start('A');
    act(t.dice(PASS), 'shared-reflex', ['B']);
    act(t.dice(PASS), 'shared-reflex', ['B']);
    t.end().start('E');
    t.dice([6, 3]).act('attack:0:thrown', 'B');
    expect(dmg(t, 'B')).toBe(4);
  });
  it('pow.psychic.temporal-skew (7354): the next activation of a Boss, its Relentless Assault (10171), has no AI Step and Disadvantage on one attack, and then it is over', () => {
    const go = (cast: boolean): { mine: number; none: string[]; dis: number } => {
      const t = put(['A.....B...', '..........', '..........'], { A: mage(['temporal-skew'], { hp: 200 }), B: BOSS }).start('A');
      // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
      if (cast) act(t.dice(PASS, PASS), 'temporal-skew', 'B');
      expect(names(t, 'B').filter((n) => n.startsWith('Temporal'))).toHaveLength(cast ? 2 : 0);
      t.free().end();
      return { mine: names(t, 'B').filter((n) => n.startsWith('Temporal')).length, none: t.last.filter((e: any) => e.t === 'ai').map((e: any) => e.none), dis: t.last.filter((e: any) => e.t === 'damage.roll' && e.u === t.id('B') && e.dis.length > 0).length };
    };
    expect(go(true)).toEqual({ mine: 0, none: ['rule'], dis: 1 });
    expect(go(false)).toEqual({ mine: 0, none: [''], dis: 0 });
  });
  it('pow.psychic.temporal-skew (7354): a Monster still to act is skipped without a roll', () => {
    const t = put(['A...B', '.....'], { A: mage(['temporal-skew']), B: { m: 'mon.goblin' } }).start('A');
    act(t.dice(PASS), 'temporal-skew', 'B');
    expect([t.left, t.u('B').acted]).toEqual([0, true]);
  });
  it('pow.psychic.psychic-field (7360): it stays on one who walks out, also for Casting Checks, and does not take one who walks in (R-210)', () => {
    const t = put(['A..........', '....B.....C', '...........', '...........'], { A: mage(['psychic-field'], { rules: [KIT] }), B: mage(['psychic-lance'], { side: 1 }), C: foe() }).start('A');
    act(t.dice(PASS), 'psychic-field', AREA(3, 0));
    t.set((s) => { s.units[t.id('B')].sq = t.sq(9, 3); s.units[t.id('C')].sq = t.sq(4, 1); });
    use(t.dice([20, 13]), 'test', 'C');
    expect(total(t)).toBe(13);
    t.end().start('B');
    act(t.dice([20, 15], [20, 3]), 'psychic-lance', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([0, 0]);
  });
  it('pow.psychic.reflex-override (7366): an attack that still reaches me goes on', () => {
    const t = put(['A......', '.......', '...E...'], { A: mage(['reflex-override'], { ap: 2 }), E: armed('wpn.shortbow') }).start('E');
    t.say('reflex-override', String(t.sq(6, 0))).dice(PASS, [6, 3]).act('attack:0', 'A');
    expect([t.u('A').sq, dmg(t, 'A')]).toEqual([t.sq(6, 0), 6]);
  });
  it('pow.psychic.reflex-override (7366): a harmful Power is no attack', () => {
    const t = put(['A...E'], { A: mage(['reflex-override'], { ap: 2 }), E: mage(['psychic-lance'], { side: 1 }) }).start('E');
    t.say('reflex-override');
    act(t.dice(PASS, [8, 1], [8, 1], [8, 1]), 'psychic-lance', 'A');
    expect([dmg(t, 'A'), t.u('A').ap]).toEqual([5, 2]);
  });
  it('pow.psychic.counterthrust (7372): a Shift that ends within 1" sets it off, and a Push that ends there too (D-619)', () => {
    const t = put(['A.B...'], { A: mage(['counterthrust'], { ap: 2 }), B: foe() }).start('B');
    t.say('counterthrust').dice(PASS, [6, 1], [6, 1]).shift(1, 0);
    expect([dmg(t, 'B'), t.u('B').sq]).toEqual([4, t.sq(3, 0)]);
    const u = put(['A...BC'], { A: mage(['counterthrust'], { ap: 2 }), B: foe(), C: foe({ rules: [KIT] }) }).start('C');
    u.say('counterthrust').dice(PASS, [6, 1], [6, 1]);
    use(u, 'shove', 'B');
    expect([dmg(u, 'B'), u.u('A').ap < 2, u.u('B').sq > u.sq(1, 0)]).toEqual([4, true, true]);
  });
  it('pow.psychic.astral-anchor (7378): one who is Invisible already stays so, and cannot teleport by their own Power', () => {
    const t = put(['A...B.....'], { A: mage(['astral-anchor']), B: foe({ cond: { invisible: true } }) }).start('A');
    t.set((s) => { s.units[t.id('A')].sq = t.sq(3, 0); });
    act(t.dice(PASS), 'astral-anchor', 'B');
    expect(conds(t, 'B')).toEqual(['invisible']);
    const u = put(['AE........'], { A: mage(['reflex-override'], { ap: 2 }), E: mage(['astral-anchor'], { side: 1, plain: [3, 0, 2, 0], rec: { powers: [P + 'astral-anchor'], items: [{ e: 'wpn.longsword', q: 1 }] } }) }).start('E');
    act(u.dice(PASS), 'astral-anchor', 'A');
    u.say('reflex-override').free().act('attack:0', 'A');
    expect(u.u('A').sq).toBe(u.sq(0, 0));
  });
  it('pow.psychic.mind-control (7384): "their next activation this round": nothing is left of it in the next round', () => {
    const t = put(['A...B.....'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    t.end().round().start('B');
    const n = t.asked.length;
    t.move(6, 0);
    expect([t.asked.slice(n).filter((q) => q.side === 0), names(t, 'B')]).toEqual([[], []]);
  });
  it('pow.psychic.mind-control (7384): the caster walks a Monster, which rolls no Check, and only once', () => {
    const t = put(['A......B..', '..........'], { A: mage(['mind-control']), B: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS), 'mind-control', 'B');
    expect(names(t, 'B')).toContain('Mind Control');
    t.end().free();
    const n = t.asked.length;
    t.start('B');
    expect(t.asked.slice(n).some((q) => q.side === 0 && !/react/.test(q.point))).toBe(true);
    expect(names(t, 'B')).not.toContain('Mind Control');
  });
  it('pow.psychic.kinetic-barrier (7390): HP loss does not use it up, and two casters give one barrier', () => {
    const t = put(['A.BC'], { A: mage(['kinetic-barrier'], { rules: [KIT] }), C: mage(['kinetic-barrier']), B: pal() }).start('A');
    act(t.dice(PASS), 'kinetic-barrier', 'B');
    t.end().start('C');
    act(t.dice(PASS), 'kinetic-barrier', 'B');
    t.end().set((s) => { s.units[t.id('A')].acted = false; }).start('A');
    use(t, 'burn', 'B');
    use(t.dice([10, 9], [8, 1], [8, 1]), 'hurt', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
  });
  it('pow.psychic.psychometric-surge (7396): one roll for an area gains one 1d6, cast twice too, and arcane damage none', () => {
    const t = put(['A.........', '....C.....', '..........', '....B.....', '..........'], { A: mage(['psychometric-surge', 'mind-scour', 'telekinetic-slam']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'psychometric-surge');
    act(t.dice(PASS), 'psychometric-surge');
    act(t.dice(PASS, [10, 1], [10, 1], [6, 3]), 'mind-scour', AREA(4, 2));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([7, 7, 0]);
    t.say('North,');
    act(t.dice(PASS, [8, 1], [8, 1]), 'telekinetic-slam', 'B');
    // B is slid into C.
    expect([dmg(t, 'B'), t.left]).toEqual([11, 0]);
  });
  it('pow.psychic.mind-scour (7401): one who was hit cannot Dodge the next Power, and can again next round', () => {
    const t = put(['A.........', '....B.....', '..........'], { A: mage(['mind-scour', 'psychic-lance']), B: foe() }).start('A');
    act(t.dice(PASS, [10, 1], [10, 1]), 'mind-scour', AREA(3, 0));
    const n = t.asked.filter((q) => q.side === 1).length;
    act(t.dice(PASS, [8, 1], [8, 1], [8, 1]), 'psychic-lance', 'B');
    expect(t.asked.filter((q) => q.side === 1)).toHaveLength(n);
    t.end().round().start('A');
    act(t.dice(PASS, [8, 1], [8, 1], [8, 1]), 'psychic-lance', 'B');
    expect(t.asked.filter((q) => q.side === 1).length).toBeGreaterThan(n);
  });
  it('pow.psychic.grav-shift (7407): each enemy pays once, by teleport too, and a step inside the square costs nothing', () => {
    const t = put(['A.........', '..B.C.....', '..........', '..........'], { A: mage(['grav-shift'], { rules: [KIT] }), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'grav-shift', AREA(3, 0));
    t.say(String(t.sq(3, 2)));
    use(t.dice(), 'blink', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(3, 2), 0]);
    t.say(String(t.sq(1, 2)));
    use(t.dice([8, 3]), 'blink', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(1, 2), 5]);
    use(t.dice([8, 1]), 'shove', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.psychic.pain-mirror (7413): a friend\'s damage does not spend it, and the blow that fells the ally is answered', () => {
    const t = put(['A.BE'], { A: mage(['pain-mirror'], { rules: [KIT] }), B: pal({ hp: 12 }), E: armed() }).start('A');
    act(t.dice(PASS), 'pain-mirror', 'B');
    use(t.dice([10, 5]), 'hurt', 'B');
    expect(dmg(t, 'A')).toBe(0);
    t.end().start('E');
    // 9 + 3 fells B, who had 7 left. 10 on the Injuries Roll.
    t.dice([10, 9], [20, 10], [8, 5]).act('attack:0', 'B');
    expect(dmg(t, 'E')).toBe(7);
  });
  it('pow.psychic.psychic-renewal (7419): Temporary HP do not add up, and an enemy is no target', () => {
    const t = put(['A.BC'], { A: mage(['psychic-renewal']), B: pal({ thp: 5 }), C: foe() }).start('A');
    expect(no(t, 'psychic-renewal', 'C')).not.toBeNull();
    act(t.dice(PASS), 'psychic-renewal', 'B');
    expect(t.u('B').thp).toBe(12);
  });

  // The closer's tests.
  it('pow.psychic.telekinetic-slam (7312): a wall beside one half of a Large target is a Collision at once, and a battlefield edge is offered as none (1375)', () => {
    const t = put(['A...B.#...', '..........'], { A: mage(['telekinetic-slam'], { lvl: 10 }), B: { m: 'mon.dire-bear' } }).start('A');
    expect(t.u('B').sz).toBe(2);
    const at = t.u('B').sq, hp = t.u('B').hp;
    t.stop = true;
    act(t.dice(PASS, [8, 1], [8, 2]), 'telekinetic-slam', 'B');
    const l = t.ask!.options.map((o) => o.label).filter((x) => /Collision/.test(x));
    expect([l.some((x) => x.startsWith('East')), l.filter((x) => x.startsWith('North'))]).toEqual([true, []]);
    t.answer(t.ask!.options.find((o) => o.label.startsWith('East, 0'))!.id);
    expect([t.u('B').sq, hp - t.u('B').hp, t.left]).toEqual([at, 5, 0]);
  });
  it('pow.psychic.telekinetic-slam (7312): a Critical Cast adds one d8 to the one roll of the Collision (5323), and whoever is struck suffers nothing', () => {
    const t = put(['A..BC....'], { A: mage(['telekinetic-slam']), B: foe(), C: foe() }).start('A');
    t.say('East, 0');
    act(t.dice([20, 20], [8, 1], [8, 2], [8, 3]), 'telekinetic-slam', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([8, 0, 7, 18, 0]);
  });
  it('pow.psychic.mind-control (7384): my path never enters Dangerous Terrain, though they wished to go there', () => {
    const t = put(['A...B.x...', '##########'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    t.end().start('B');
    t.stop = true;
    t.move(8, 0);
    const why = (...x: number[]): string | null => legal.check(t.s, { n: t.ask!.n, act: { k: 'move', mode: 'walk', path: x.map((i) => [t.sq(i, 0), 'w']) } } as never);
    expect([t.ask!.side, why(5), why(3)]).toEqual([0, null, null]);
    expect([why(5, 6), why(5, 6, 7)].every((x) => x !== null)).toBe(true);
  });
  it('pow.psychic.mind-control (7384): "during their next activation": movement before it is their own, and leaves the hold in place', () => {
    const t = put(['A...B.....'], { A: mage(['mind-control'], { rules: [KIT] }), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    const n = t.asked.length;
    use(t, 'stride', 'B');
    expect([t.asked.slice(n).filter((q) => q.side === 0), names(t, 'B')]).toEqual([[], ['Mind Control']]);
  });
  it('pow.psychic.mind-control (7384): a Shift is the voluntary movement too, and the Move after it is their own', () => {
    const t = put(['A...B.....'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    t.end().start('B');
    let n = t.asked.length;
    t.shift(5, 0);
    expect([t.asked.slice(n).some((q) => q.side === 0), names(t, 'B')]).toEqual([true, []]);
    n = t.asked.length;
    t.move(8, 0);
    expect([t.asked.slice(n).filter((q) => q.side === 0), t.u('B').sq]).toEqual([[], t.sq(8, 0)]);
  });
  it('pow.psychic.mind-control (7384): it is over at the end of the round for one who is Knocked Out as well', () => {
    const t = put(['A...B.....'], { A: mage(['mind-control']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mind-control', 'B');
    t.set((s) => { const u = s.units[t.id('B')]; u.hp = 0; u.cond.push({ c: 'knockedOut' } as never, { c: 'prone' } as never); });
    t.end().round();
    expect(names(t, 'B')).toEqual([]);
  });
  it('pow.psychic.mind-control (7384): a Boss that has activated already keeps its burden into the next round, for no "this round" is said of it', () => {
    const t = put(['A.....B...', '..........', '..........'], { A: mage(['mind-control']), B: BOSS });
    t.set((s) => { s.units[t.id('B')].acted = true; }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS), 'mind-control', 'B');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    const on = (): number => names(t, 'B').filter((x) => x.startsWith('Mind Control')).length;
    expect(on()).toBe(2);
    t.set((s) => { s.units[t.id('A')].at = 'gone' as never; });
    t.run((g) => { g.s.active = -1; g.s.units[t.id('A')].acting = false; });
    t.free().round();
    expect(on()).toBe(2);
  });
});
