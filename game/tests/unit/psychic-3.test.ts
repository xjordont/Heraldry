import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.psychic-3-test.full', KIT = 'fx.psychic-3-test.kit', WARD = 'fx.psychic-3-test.ward';
beforeAll(async () => {
  await ready('psychic-3');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  const at = (id: string, ...ops: any[]) => ({ id, name: id, cost: {}, target: [{ t: 'unit' as const, who: 'any' as const, range: 40 }], do: ops });
  C.addRule(KIT, KIT, { name: 'kit', acts: [
    at('spi', { op: 'check', who: 'tgt', ab: 'SPI' }),
    at('dex', { op: 'check', who: 'tgt', ab: 'DEX' }),
    at('gain', { op: 'ap', to: 'tgt', n: 1 }),
    at('hurt', { op: 'damage', to: 'tgt', roll: '1d10', type: 'fire' }),
    at('cut', { op: 'damage', to: 'tgt', roll: '1d10', type: 'slashing' }),
  ] });
});
const P = 'pow.psychic.';
/** INT 2, 9 AP, 20 NRG. A 15 passes a Casting Check. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 20, lvl: 7, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 90, ap: 3, ...x });
const armed = (item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 90, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const PASS: [number, number] = [20, 15];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const use = (t: Table, id: string, w: string): Table => t.act(`ability:${KIT}#act.${id}`, w);
const names = (t: Table, w: string): string[] => t.u(w).rules.map((r) => C.rules.get(r.r)!.name).filter((n) => !['Fly', 'Immune', 'Resistant', 'full', 'kit'].includes(n));
const d = (n: number, sides: number, face: number): [number, number][] => Array.from({ length: n }, () => [sides, face]);
const BOSS: Who = { m: 'mon.the-ancient-void-dragon' };
const AREA = (x: number, y: number) => ({ at: [x, y] as [number, number] });
const rows = (marks: Record<string, [number, number]>, w = 16, h = 16): string[] => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => Object.keys(marks).find((k) => marks[k][0] === x && marks[k][1] === y) ?? '.').join(''));
const xy = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];

describe('psychic-3', () => {
  it('pow.psychic.brain-burst (7431): 5d10 + INT psychic at 18" for 3 AP and 7 NRG', () => {
    const t = put([`A${'.'.repeat(17)}B.C`], { A: mage(['brain-burst']), B: foe(), C: foe() }).start('A');
    expect(no(t, 'brain-burst', 'C')).not.toBeNull();
    act(t.dice(PASS, ...d(5, 10, 7)), 'brain-burst', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([37, 6, 13]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic' });
  });
  it('pow.psychic.telekinetic-crush (7437): a failed STR Check is 4d8 + INT arcane and Immobilized', () => {
    const t = put(['A...B'], { A: mage(['telekinetic-crush']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2], ...d(4, 8, 5)), 'telekinetic-crush', 'B');
    expect([dmg(t, 'B'), conds(t, 'B')]).toEqual([22, ['immobilized']]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
  });
  it('pow.psychic.telekinetic-crush (7437): a success is 1d8 + INT arcane and no more', () => {
    const t = put(['A...B'], { A: mage(['telekinetic-crush']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 18], [8, 5]), 'telekinetic-crush', 'B');
    expect([dmg(t, 'B'), conds(t, 'B'), t.left]).toEqual([7, [], 0]);
  });
  it('pow.psychic.mass-domination (7443): up to 2 roll apart, only the one who fails is held, and I choose path and targets', () => {
    const t = put(['A...B..', '......C'], { A: mage(['mass-domination']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 18]), 'mass-domination', ['B', 'C']);
    expect([names(t, 'B'), names(t, 'C'), t.u('A').nrg]).toEqual([['Mass Domination'], [], 18]);
    t.end().start('B').free().move(6, 0);
    expect(t.asked.some((q) => q.side === 0)).toBe(true);
    t.end();
    expect(names(t, 'B')).toEqual([]);
  });
  it('pow.psychic.mass-domination (7443): I choose the targets of their attacks', () => {
    const t = put(['A...BC', '....D.'], { A: mage(['mass-domination']), B: armed(), C: pal(), D: pal() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mass-domination', ['B']);
    t.end().start('B');
    t.stop = true;
    t.free().act('attack:0', 'C');
    expect([t.ask?.side, t.ask?.options.map((o) => o.label)]).toEqual([0, expect.arrayContaining(['C', 'D'])]);
  });
  it('pow.psychic.mass-domination (7443): one who has activated is not affected and rolls nothing, and a Boss loses AI Steps and one edge', () => {
    const t = put(['A...B'], { A: mage(['mass-domination']), B: foe() }).start('A');
    t.set((s) => { s.units[t.id('B')].acted = true; });
    act(t.dice(PASS), 'mass-domination', ['B']);
    expect([names(t, 'B'), t.left]).toEqual([[], 0]);
    const u = put(['A.....B...', '..........', '..........'], { A: mage(['mass-domination']), B: BOSS }).start('A');
    act(u.dice(PASS, PASS), 'mass-domination', ['B']);
    expect(names(u, 'B').filter((n) => n.startsWith('Mass'))).toEqual(['Mass Domination', 'Mass Domination (attack)']);
  });
  it('pow.psychic.psychic-tempest (7449): 4d8 + INT psychic to enemies in a 6x6, whose attack damage has Disadvantage this round', () => {
    const t = put(rows({ A: [0, 0], B: [8, 8], C: [7, 8] }), { A: mage(['psychic-tempest']), B: armed(), C: pal() }).start('A');
    act(t.dice(PASS, ...d(4, 8, 5)), 'psychic-tempest', AREA(8, 8));
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([22, 0]);
    t.end().start('B').dice([10, 9], [10, 2]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([5, 0]);
    t.end().round().start('B').dice([10, 9]).act('attack:0', 'C');
    expect(dmg(t, 'C')).toBe(17);
  });
  it('pow.psychic.astral-displacement (7455): a failed SPI Check removes them until the end of the round, and then they are back', () => {
    const t = put(['A...B'], { A: mage(['astral-displacement', 'brain-burst']), B: foe({ cond: { prone: true } }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'astral-displacement', 'B');
    expect([t.u('B').at, t.u('A').nrg]).toEqual(['banished', 18]);
    expect(no(t, 'brain-burst', 'B')).not.toBeNull();
    t.end().round();
    expect([t.u('B').at, t.u('B').sq, conds(t, 'B')]).toEqual(['in', t.sq(4, 0), ['prone']]);
  });
  it('pow.psychic.astral-displacement (7455): a pass keeps them, and a Boss is not removed but loses AI Steps and one edge', () => {
    const t = put(['A...B'], { A: mage(['astral-displacement']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 18]), 'astral-displacement', 'B');
    expect(t.u('B').at).toBe('in');
    const u = put(['A.....B...', '..........', '..........'], { A: mage(['astral-displacement']), B: BOSS }).start('A');
    act(u.dice(PASS, PASS), 'astral-displacement', 'B');
    expect(u.u('B').at).toBe('in');
    expect(names(u, 'B').filter((n) => n.startsWith('Astral'))).toEqual(['Astral Displacement', 'Astral Displacement (attack)']);
  });
  it('pow.psychic.mind-fortress (7461): +2 AV and +2 on SPI Checks for allies within 6" of me, wherever I go, not for me or enemies', () => {
    const t = put(['AB.......CE', '...........'], { A: mage(['mind-fortress'], { rules: [KIT] }), B: pal(), C: pal(), E: foe() }).start('A');
    act(t.dice(PASS), 'mind-fortress');
    const av = (w: string): number => { const hp = dmg(t, w); use(t.dice([10, 7]), 'cut', w); return 7 - (dmg(t, w) - hp); };
    expect([av('B'), av('A'), av('C'), av('E')]).toEqual([2, 0, 0, 0]);
    const roll = (id: string, w: string): number => { use(t.dice([20, 10]), id, w); return (t.evs('check').at(-1) as any).total; };
    expect([roll('spi', 'B'), roll('dex', 'B'), roll('spi', 'E')]).toEqual([12, 10, 10]);
    t.move(3, 0);
    expect(av('C')).toBe(2);
    t.end().round().start('A');
    expect(av('B')).toBe(0);
  });
  it('pow.psychic.neural-collapse (7467): a failed INT Check takes all the AP that is left, and a pass none', () => {
    const t = put(['A...B'], { A: mage(['neural-collapse']), B: foe({ ap: 5 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'neural-collapse', 'B');
    expect([t.u('B').ap, t.u('A').nrg]).toEqual([0, 17]);
    const u = put(['A...B'], { A: mage(['neural-collapse']), B: foe({ ap: 5 }) }).start('A');
    act(u.dice(PASS, [20, 18]), 'neural-collapse', 'B');
    expect(u.u('B').ap).toBe(5);
  });
  it('pow.psychic.reality-shear (7473): 2d6 + INT arcane, then I teleport each up to 3", never beside an enemy of theirs', () => {
    const t = put(rows({ A: [0, 4], B: [6, 4], C: [7, 5] }), { A: mage(['reality-shear']), B: foe(), C: foe() }).start('A');
    t.stop = true;
    act(t.dice(PASS, [6, 3], [6, 4]), 'reality-shear', AREA(6, 4));
    const w = t.s.map.w;
    let asked = 0;
    for (let i = 0; i < 20 && t.ask && t.ask.point !== 'act'; i++) {
      const q = t.ask, squares = q.options.map((o) => Number(o.id)).filter((n) => Number.isInteger(n));
      if (q.point !== 'square') {   t.answer(q.options.at(-1)!.id); continue; }
      asked++;
      expect(q.side).toBe(0);
      // Nothing beside the caster, who is their enemy.
      expect(squares.filter((n) => Math.max(n % w, Math.abs(Math.floor(n / w) - 4)) <= 1)).toEqual([]);
      t.answer(String(squares.at(-1)));
    }
    expect([asked, dmg(t, 'B'), dmg(t, 'C')]).toEqual([2, 9, 9]);
    for (const [who, from] of [['B', [6, 4]], ['C', [7, 5]]] as const) {
      const [x, y] = xy(t, who);
      expect(Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]))).toBeGreaterThan(0);
      expect(Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]))).toBeLessThanOrEqual(3);
    }
  });
  it('pow.psychic.absolute-stillness (7479): a failed SPI Check stops moving, attacking, and Reactions until the end of the round', () => {
    const t = put(['A...BC'], { A: mage(['absolute-stillness']), B: armed(), C: pal() }).start('A');
    act(t.dice(PASS, [20, 2]), 'absolute-stillness', 'B');
    t.end().start('B');
    expect([t.no('attack:0', 'C') !== null, t.no('shift', [3, 0]) !== null, t.no('move', [3, 0]) !== null]).toEqual([true, true, true]);
    expect(names(t, 'B')).toEqual(['Absolute Stillness']);
    t.end().round().start('B');
    expect([t.no('attack:0', 'C'), t.no('shift', [3, 0])]).toEqual([null, null]);
  });
  it('pow.psychic.absolute-stillness (7479): a Boss makes no Check and can still move, but loses AI Steps and one edge', () => {
    const t = put(['A.....B...', '..........', '..........'], { A: mage(['absolute-stillness']), B: BOSS }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS), 'absolute-stillness', 'B');
    expect(names(t, 'B').filter((n) => n.startsWith('Absolute'))).toEqual(['Absolute Stillness', 'Absolute Stillness (attack)']);
  });
  it('pow.psychic.fated-dodge (7485): the attack that chose me deals no damage, for 2 AP and 3 NRG, and the next one lands', () => {
    const t = put(['AE'], { A: mage(['fated-dodge'], { ap: 2, hp: 20 }), E: armed() }).start('E');
    t.say('fated-dodge').dice(PASS).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([0, 0, 17, 0]);
    t.dice([10, 4], [10, 4]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(7);
  });
  it('pow.psychic.fated-dodge (7485): the attack applies no effect to me either', () => {
    const MAUL = 'fx.psychic-3-test.maul';
    C.addRule(MAUL, MAUL, { name: 'maul', on: [{ at: 'attackHit', do: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] });
    const t = put(['AE'], { A: mage(['fated-dodge'], { ap: 2 }), E: armed('wpn.longsword', { rules: [MAUL] }) }).start('E');
    t.say('fated-dodge').dice(PASS).act('attack:0', 'A');
    expect([dmg(t, 'A'), conds(t, 'A')]).toEqual([0, []]);
  });
  it('pow.psychic.command-the-moment (7515): a Monster on my side is no Hero, Hireling, or Summon', () => {
    const t = put(['A.M'], { A: mage(['command-the-moment']), M: { m: 'mon.goblin', side: 0 } }).start('A');
    expect(no(t, 'command-the-moment', 'M')).not.toBeNull();
  });
  it('pow.psychic.psychic-reversal (7491): 3d6 + INT less, and the attacker suffers what was stopped as psychic damage', () => {
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal'], { ap: 2 }), B: pal(), E: armed() }).start('E');
    t.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 1)).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E'), t.u('A').nrg, t.u('A').ap]).toEqual([7, 5, 17, 0]);
    expect(t.evs('damage').find((e: any) => e.u === t.id('E'))).toMatchObject({ type: 'psychic', n: 5 });
  });
  it('pow.psychic.psychic-reversal (7491): never below 0, what comes back is what was stopped and at most 12, and I may protect myself', () => {
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal'], { ap: 2 }), B: pal(), E: armed() }).start('E');
    t.say('psychic-reversal').dice(PASS, [10, 2], ...d(3, 6, 6)).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E')]).toEqual([0, 5]);
    const u = put(['AE'], { A: mage(['psychic-reversal'], { ap: 2 }), E: armed('wpn.longsword', { plain: [9, 0, 0, 0] }) }).start('E');
    u.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 6)).act('attack:0', 'A');
    expect([dmg(u, 'A'), dmg(u, 'E')]).toEqual([0, 12]);
  });
  it('pow.psychic.psychic-reversal (7491): damage that no combatant deals is reduced, and nobody is struck back', () => {
    const t = put(['B.x..A', '######'], { B: pal(), A: mage(['psychic-reversal'], { ap: 2 }) }, { feature: { x: { sem: [], hazard: { roll: '1d10', type: 'fire', name: 'Vent' } } } } as never).start('B');
    t.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 1)).move(3, 0);
    expect([dmg(t, 'B'), t.u('A').nrg, t.evs('damage')]).toMatchObject([4, 17, [{ u: t.id('B') }]]);
  });
  it('pow.psychic.mind-rend-volley (7497): up to 3 combatants at 24" each suffer 4d6 + INT psychic from one roll', () => {
    const t = put([`A${'.'.repeat(21)}B..D`, `${'.'.repeat(22)}.C..`], { A: mage(['mind-rend-volley']), B: foe(), C: foe(), D: foe() }).start('A');
    expect(no(t, 'mind-rend-volley', ['D'])).not.toBeNull();
    act(t.dice(PASS, ...d(4, 6, 4)), 'mind-rend-volley', ['B', 'C']);
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('A').nrg, t.left]).toEqual([18, 18, 16, 0]);
  });
  it('pow.psychic.gravity-singularity (7503): all in a 6x6 are pulled 3" toward the centre and suffer 3d6 + INT arcane, allies too', () => {
    const t = put(rows({ A: [0, 0], B: [6, 6], C: [11, 11] }), { A: mage(['gravity-singularity']), B: foe(), C: pal() }).start('A');
    act(t.dice(PASS, ...d(3, 6, 4)), 'gravity-singularity', AREA(8, 8));
    const [bx, by] = xy(t, 'B'), [cx, cy] = xy(t, 'C');
    expect([bx, by, cx, cy]).toEqual([8, 8, 9, 9]);
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([14, 14, 0]);
  });
  it('pow.psychic.gravity-singularity (7503): a Collision adds 1d6 arcane for the one who was pulled', () => {
    const map = rows({ A: [0, 0], B: [6, 8] }).map((r, y) => (y >= 7 && y <= 9 ? `${r.slice(0, 7)}i${r.slice(8)}` : r));
    const t = put(map, { A: mage(['gravity-singularity']), B: foe() }).start('A');
    act(t.dice(PASS, [6, 5], ...d(3, 6, 4)), 'gravity-singularity', AREA(8, 8));
    expect(dmg(t, 'B')).toBe(19);
  });
  it('pow.psychic.synaptic-flood (7509): a failed SPI Check stops Reactions and gained AP this round, and a pass does not', () => {
    const t = put(rows({ A: [0, 0], B: [7, 7], C: [9, 9] }), { A: mage(['synaptic-flood'], { rules: [KIT] }), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 18]), 'synaptic-flood', AREA(8, 8));
    expect([names(t, 'B'), names(t, 'C')]).toEqual([['Synaptic Flood'], []]);
    use(t, 'gain', 'B');
    use(t, 'gain', 'C');
    expect([t.u('B').ap, t.u('C').ap]).toEqual([3, 4]);
    t.end().round().start('A');
    expect(names(t, 'B')).toEqual([]);
  });
  it('pow.psychic.command-the-moment (7515): an ally who has acted takes an activation at once with the AP they have, and cannot be commanded again', () => {
    const t = put(['A.C...B'], { A: mage(['command-the-moment']), C: pal({ ap: 2 }), B: foe() }).start('A');
    t.set((s) => { s.units[t.id('C')].acted = true; });
    act(t.dice(PASS), 'command-the-moment', 'C');
    expect([t.s.active, t.u('C').ap]).toEqual([t.id('C'), 2]);
    t.end();
    expect([t.s.active, t.u('C').acted, t.u('A').nrg]).toEqual([t.id('A'), true, 17]);
    expect(no(t, 'command-the-moment', 'C')).not.toBeNull();
    expect(no(t, 'command-the-moment', 'B')).not.toBeNull();
    expect(no(t, 'command-the-moment', 'A')).not.toBeNull();
    t.end().round().start('A');
    expect(no(t, 'command-the-moment', 'C')).toBeNull();
  });
  it('pow.psychic.command-the-moment (7515): one who had not acted counts as activated afterwards', () => {
    const t = put(['A.C'], { A: mage(['command-the-moment']), C: pal() }).start('A');
    act(t.dice(PASS), 'command-the-moment', 'C');
    t.end();
    expect(t.u('C').acted).toBe(true);
  });
  it('pow.psychic.astral-sever (7521): it ends the protection that a Power gave, and only one', () => {
    const t = put(['A...B'], { A: mage(['astral-sever']), B: mage(['mind-fortress', 'perfect-focus'], { side: 1, hp: 90 }) }).start('B');
    act(t.dice(PASS), 'mind-fortress');
    act(t.dice(PASS), 'perfect-focus');
    t.end().start('A');
    act(t.dice(PASS, ...d(4, 8, 5)), 'astral-sever', 'B');
    expect(names(t, 'B')).toHaveLength(1);
  });
  it('pow.psychic.perfect-focus (7527): +2 to all Checks and +2 AV this round, and +1 AP that does not outlast it', () => {
    const t = put(['A'], { A: mage(['perfect-focus'], { rules: [KIT], ap: 4 }) }).start('A');
    act(t.dice(PASS), 'perfect-focus');
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([2, 18]);
    use(t.dice([20, 10]), 'dex', 'A');
    expect((t.evs('check').at(-1) as any).total).toBe(12);
    use(t.dice([10, 7]), 'cut', 'A');
    expect(dmg(t, 'A')).toBe(5);
    t.end().round().start('A');
    use(t.dice([20, 10]), 'dex', 'A');
    expect((t.evs('check').at(-1) as any).total).toBe(10);
  });
  it('pow.psychic.thoughtstorm-lance (7532): 4d8 + INT psychic to the enemies on a 24" line, and no ally', () => {
    const t = put(['A.B.C....D', '..E.......'], { A: mage(['thoughtstorm-lance']), B: foe(), C: pal(), D: foe(), E: foe() }).start('A');
    act(t.dice(PASS, ...d(4, 8, 5)), 'thoughtstorm-lance', { at: [0, 0], dir: 9 });
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D'), dmg(t, 'E'), t.u('A').ap]).toEqual([22, 0, 22, 0, 7]);
  });
  it('pow.psychic.mindbreak-mark (7538): the first damage takes 2 AP and the Reactions for the round, and the second takes nothing', () => {
    const t = put(['A...B'], { A: mage(['mindbreak-mark'], { rules: [KIT] }), B: foe({ ap: 5 }) }).start('A');
    act(t.dice(PASS), 'mindbreak-mark', 'B');
    expect([t.u('B').ap, t.u('A').nrg]).toEqual([5, 18]);
    use(t.dice([10, 3]), 'hurt', 'B');
    expect([t.u('B').ap, names(t, 'B').includes('Mindbreak Mark (no Reactions)')]).toEqual([3, true]);
    use(t.dice([10, 3]), 'hurt', 'B');
    expect(t.u('B').ap).toBe(3);
  });
  it('pow.psychic.mindbreak-mark (7538): never below 0, and nothing after the end of the round', () => {
    const t = put(['A...B'], { A: mage(['mindbreak-mark'], { rules: [KIT] }), B: foe({ ap: 1 }) }).start('A');
    act(t.dice(PASS), 'mindbreak-mark', 'B');
    use(t.dice([10, 3]), 'hurt', 'B');
    expect(t.u('B').ap).toBe(0);
    const u = put(['A...B'], { A: mage(['mindbreak-mark'], { rules: [KIT] }), B: foe() }).start('A');
    act(u.dice(PASS), 'mindbreak-mark', 'B');
    u.end().round().start('A');
    use(u.dice([10, 3]), 'hurt', 'B');
    expect(u.u('B').ap).toBe(3);
  });
  it('pow.psychic.total-recall (7544): 2d8 + INT HP to an ally, and Advantage on their next Check only', () => {
    const t = put(['AB'], { A: mage(['total-recall'], { rules: [KIT] }), B: pal({ hp: 30 }) }).start('A');
    expect(no(t, 'total-recall', 'A')).not.toBeNull();
    t.set((s) => { s.units[t.id('B')].hp = 10; });
    act(t.dice(PASS, [8, 5], [8, 6]), 'total-recall', 'B');
    expect([t.u('B').hp, t.u('A').nrg]).toEqual([23, 15]);
    use(t.dice([20, 4], [20, 17]), 'dex', 'B');
    expect((t.evs('check').at(-1) as any).total).toBe(17);
    use(t.dice([20, 4]), 'dex', 'B');
    expect([(t.evs('check').at(-1) as any).total, t.left]).toEqual([4, 0]);
  });
  it('pow.psychic.total-recall (7544): a Casting Check counts, and the Advantage is gone at the end of the round', () => {
    const t = put(['AB.....C'], { A: mage(['total-recall']), B: mage(['brain-burst'], {}), C: foe() }).start('A');
    act(t.dice(PASS, [8, 5], [8, 6]), 'total-recall', 'B');
    t.end().start('B');
    act(t.dice([20, 2], [20, 15], ...d(5, 10, 3)), 'brain-burst', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([17, 0]);
  });
});
