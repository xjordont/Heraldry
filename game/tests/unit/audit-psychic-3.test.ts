import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.audit-psychic-3.full', KIT = 'fx.audit-psychic-3.kit';
beforeAll(async () => {
  await ready('psychic-3', 'psychic-2');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  const at = (id: string, ...ops: any[]) => ({ id, name: id, cost: {}, target: [{ t: 'unit' as const, who: 'any' as const, range: 40 }], do: ops });
  C.addRule(KIT, KIT, { name: 'kit', acts: [
    at('spi', { op: 'check', who: 'tgt', ab: 'SPI' }),
    at('dex', { op: 'check', who: 'tgt', ab: 'DEX' }),
    at('gain', { op: 'ap', to: 'tgt', n: 1 }),
    at('hurt', { op: 'damage', to: 'tgt', roll: '1d10', type: 'fire' }),
    at('burn', { op: 'lose', to: 'tgt', roll: '1' }),
    at('shove', { op: 'push', to: 'tgt', d: 2 }),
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
const total = (t: Table): number => (t.evs('check').at(-1) as any).total;
const AREA = (x: number, y: number) => ({ at: [x, y] as [number, number] });
const rows = (marks: Record<string, [number, number]>, w = 16, h = 16): string[] => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => Object.keys(marks).find((k) => marks[k][0] === x && marks[k][1] === y) ?? '.').join(''));
const xy = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];


describe('audit of psychic-3', () => {
  it('pow.psychic.brain-burst (7431): a total of 11 fails, and AP and NRG are spent', () => {
    const t = put(['A...B'], { A: mage(['brain-burst']), B: foe() }).start('A');
    act(t.dice([20, 9]), 'brain-burst', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([0, 6, 13]);
  });
  it('pow.psychic.telekinetic-crush (7437): a Monster fails without a roll, and one above my Level makes me cast with Disadvantage', () => {
    const t = put(['A...B', '.....'], { A: mage(['telekinetic-crush']), B: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS, ...d(4, 8, 1)), 'telekinetic-crush', 'B');
    expect([dmg(t, 'B'), conds(t, 'B')]).toEqual([6, ['immobilized']]);
    const u = put(['A...B....', '.........', '.........'], { A: mage(['telekinetic-crush'], { lvl: 1 }), B: BOSS }).start('A');
    act(u.dice(PASS, [20, 3]), 'telekinetic-crush', 'B');
    expect([dmg(u, 'B'), u.left]).toEqual([0, 0]);
  });
  it('pow.psychic.mass-domination (7443): "next activation this round": nothing is left of it in the next round, and a Boss is free after its next activation', () => {
    const t = put(['A...B.....'], { A: mage(['mass-domination']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mass-domination', ['B']);
    t.end().round().start('B');
    const n = t.asked.length;
    t.move(6, 0);
    expect([t.asked.slice(n).filter((q) => q.side === 0), names(t, 'B')]).toEqual([[], []]);
    const u = put(['A.....B...', '..........', '..........'], { A: mage(['mass-domination']), B: BOSS }).start('A');
    act(u.dice(PASS, PASS), 'mass-domination', ['B']);
    expect(names(u, 'B').filter((x) => x.startsWith('Mass'))).toHaveLength(2);
    // Its next activation is the Relentless Assault after mine (10171).
    u.free().end();
    expect(names(u, 'B').filter((x) => x.startsWith('Mass'))).toHaveLength(0);
  });
  it('pow.psychic.psychic-tempest (7449): Powers of those hit keep their damage, and one attack roll after another suffers', () => {
    const t = put(rows({ A: [0, 0], B: [8, 8], C: [7, 8] }), { A: mage(['psychic-tempest']), B: mage(['brain-burst'], { side: 1, hp: 90, plain: [3, 0, 2, 0], rec: { powers: [P + 'brain-burst'], items: [{ e: 'wpn.longsword', q: 1 }] } }), C: pal() }).start('A');
    act(t.dice(PASS, ...d(4, 8, 1)), 'psychic-tempest', AREA(8, 8));
    t.end().start('B');
    act(t.dice(PASS, ...d(5, 10, 3)), 'brain-burst', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([17, 0]);
    t.dice([10, 9], [10, 2]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([22, 0]);
  });
  it('pow.psychic.astral-displacement (7455): they return to the nearest space if theirs is taken, and cannot activate meanwhile', () => {
    const t = put(['A...B..', '.......'], { A: mage(['astral-displacement'], { ap: 9 }), B: foe({ ap: 3 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'astral-displacement', 'B');
    t.move(4, 0);
    expect(t.u('A').sq).toBe(t.sq(4, 0));
    t.free().end().round();
    const [x, y] = xy(t, 'B');
    expect([t.u('B').at, t.u('B').sq !== t.u('A').sq, Math.max(Math.abs(x - 4), y)]).toEqual(['in', true, 1]);
  });
  it('pow.psychic.mind-fortress (7461): two casters do not add up, and an ally who walks in gains it', () => {
    const t = put(['A.C........', '.........B.'], { A: mage(['mind-fortress'], { rules: [KIT] }), C: mage(['mind-fortress'], { rules: [KIT] }), B: pal() }).start('A');
    act(t.dice(PASS), 'mind-fortress');
    t.end().start('C');
    act(t.dice(PASS), 'mind-fortress');
    t.set((s) => { s.units[t.id('B')].sq = t.sq(3, 1); });
    use(t.dice([20, 10]), 'spi', 'B');
    expect(total(t)).toBe(12);
    use(t.dice([10, 7]), 'cut', 'B');
    expect(dmg(t, 'B')).toBe(5);
  });
  it('pow.psychic.neural-collapse (7467): a Monster fails without a roll and suffers the substitute of 7582', () => {
    const t = put(['A...B', '.....'], { A: mage(['neural-collapse']), B: { m: 'mon.goblin' } }).start('A');
    act(t.dice(PASS), 'neural-collapse', 'B');
    expect([t.left, !!t.u('B').mon!.shaken]).toEqual([0, true]);
  });
  it('pow.psychic.reality-shear (7473): the squares are in the LOS of the caster (R-208), and an ally in the square is untouched', () => {
    const map = rows({ A: [0, 4], B: [6, 4], C: [6, 7] }, 14, 10).map((r, y) => (y === 2 ? `${r.slice(0, 3)}######${r.slice(9)}` : r));
    const t = put(map, { A: mage(['reality-shear']), B: foe(), C: pal() }).start('A');
    t.stop = true;
    act(t.dice(PASS, [6, 1], [6, 1]), 'reality-shear', AREA(5, 4));
    const w = t.s.map.w;
    for (let i = 0; i < 10 && t.ask && t.ask.point !== 'square'; i++) t.answer(t.ask.options.at(-1)!.id);
    const sq = t.ask!.options.map((o) => Number(o.id)).filter(Number.isInteger);
    expect(sq.length).toBeGreaterThan(5);
    // Not behind the wall on row 2, but beside C, who is an enemy of B and none of the caster (R-208).
    expect(sq.filter((q) => Math.floor(q / w) < 2 && q % w >= 4 && q % w <= 7)).toEqual([]);
    expect(sq.filter((q) => Math.max(Math.abs(q % w - 6), Math.abs(Math.floor(q / w) - 7)) <= 1).length).toBeGreaterThan(0);
    expect(dmg(t, 'C')).toBe(0);
  });
  it('pow.psychic.absolute-stillness (7479): no Dodge either, but a Push still moves them', () => {
    const t = put(['A...B...'], { A: mage(['absolute-stillness', 'brain-burst'], { rules: [KIT] }), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'absolute-stillness', 'B');
    const n = t.asked.filter((q) => q.side === 1).length;
    act(t.dice(PASS, ...d(5, 10, 1)), 'brain-burst', 'B');
    expect(t.asked.filter((q) => q.side === 1)).toHaveLength(n);
    use(t, 'shove', 'B');
    expect(t.u('B').sq).toBe(t.sq(6, 0));
  });
  it('pow.psychic.fated-dodge (7485): a harmful Power is no attack, and another target of a Sweep is still hit', () => {
    const t = put(['A...E'], { A: mage(['fated-dodge']), E: mage(['brain-burst'], { side: 1 }) }).start('E');
    t.say('fated-dodge');
    act(t.dice(PASS, ...d(5, 10, 1)), 'brain-burst', 'A');
    expect([dmg(t, 'A'), t.u('A').nrg]).toEqual([7, 20]);
    const u = put(['AEB'], { A: mage(['fated-dodge']), B: pal(), E: armed('wpn.glaive') }).start('E');
    u.say('fated-dodge').dice(PASS, [10, 9], [10, 2]).act('attack:0', ['A', 'B'], { opts: ['sweep'] });
    expect([dmg(u, 'A'), dmg(u, 'B')]).toEqual([0, 5]);
  });
  it('pow.psychic.psychic-reversal (7491): what comes back equals what was stopped, and Psychometric Surge adds nothing to it', () => {
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal', 'psychometric-surge']), B: pal(), E: armed() }).start('A');
    act(t.dice(PASS), 'psychometric-surge');
    t.end().start('E');
    t.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 1)).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E'), t.left]).toEqual([7, 5, 0]);
  });
  it('pow.psychic.psychic-reversal (7491): it answers a Power as well, not HP loss, and nobody past 12"', () => {
    const t = put(['AB..E'], { A: mage(['psychic-reversal']), B: pal(), E: mage(['brain-burst'], { side: 1, rules: [KIT] }) }).start('E');
    t.say('psychic-reversal');
    act(t.dice(PASS, PASS, ...d(5, 10, 3), ...d(3, 6, 2)), 'brain-burst', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E')]).toEqual([9, 8]);
    t.say('psychic-reversal');
    use(t, 'burn', 'B');
    expect([dmg(t, 'B'), t.u('A').nrg]).toEqual([10, 17]);
    const u = put([`A${'.'.repeat(12)}BE`], { A: mage(['psychic-reversal']), B: pal(), E: armed() }).start('E');
    u.say('psychic-reversal').dice([10, 4]).act('attack:0', 'B');
    expect([dmg(u, 'B'), u.u('A').nrg]).toEqual([7, 20]);
  });
  it('pow.psychic.mind-rend-volley (7497): nobody is chosen twice, and an ally may be', () => {
    const t = put(['A..BC'], { A: mage(['mind-rend-volley']), B: foe(), C: pal() }).start('A');
    expect(no(t, 'mind-rend-volley', ['B', 'B'])).not.toBeNull();
    act(t.dice(PASS, ...d(4, 6, 1)), 'mind-rend-volley', ['B', 'C']);
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([6, 6]);
  });
  it('pow.psychic.gravity-singularity (7503): whoever is run into suffers no Collision', () => {
    const t = put(rows({ A: [0, 0], B: [6, 8], C: [8, 8] }), { A: mage(['gravity-singularity']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [6, 5], ...d(3, 6, 1)), 'gravity-singularity', AREA(8, 8));
    // B stops against C, who stands at the centre: 5 + 3 + 2, and C only 3 + 2.
    expect([t.u('C').sq, dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([t.sq(8, 8), 10, 5, 0]);
  });
  it('pow.psychic.synaptic-flood (7509): those who fail cannot Dodge or gain AP from a Power, and a Monster rolls nothing', () => {
    const t = put(rows({ A: [0, 0], B: [7, 7], C: [9, 9] }), { A: mage(['synaptic-flood']), B: mage(['perfect-focus'], { side: 1, ap: 5 }), C: { m: 'mon.goblin' } }).start('A');
    act(t.dice(PASS, [20, 2]), 'synaptic-flood', AREA(8, 8));
    expect([names(t, 'C').includes('Synaptic Flood'), t.left]).toEqual([true, 0]);
    t.end().start('B');
    act(t.dice(PASS), 'perfect-focus');
    expect(t.u('B').ap).toBe(2);
  });
  it('pow.psychic.command-the-moment (7515): one with no AP still activates and gains none, and cannot activate again this round', () => {
    const t = put(['A.C'], { A: mage(['command-the-moment']), C: pal({ ap: 0 }) }).start('A');
    act(t.dice(PASS), 'command-the-moment', 'C');
    expect(t.evs('act.start').filter((e: any) => e.u === t.id('C'))).toHaveLength(1);
    if (t.s.active === t.id('C')) t.end();
    expect([t.s.active, t.u('C').acted, t.u('C').ap]).toEqual([t.id('A'), true, 0]);
  });
  it('pow.psychic.astral-sever (7521): the caster chooses which effect ends, among those on the target alone', () => {
    const t = put(['A...B.C'], { A: mage(['astral-sever']), B: mage(['mind-fortress', 'perfect-focus'], { side: 1, hp: 90 }), C: mage(['perfect-focus'], { side: 1, hp: 90 }) }).start('C');
    act(t.dice(PASS), 'perfect-focus');
    t.end().start('B');
    act(t.dice(PASS), 'mind-fortress');
    act(t.dice(PASS), 'perfect-focus');
    t.end().start('A');
    t.say('Mind Fortress');
    act(t.dice(PASS, ...d(4, 8, 1)), 'astral-sever', 'B');
    expect(t.asked.at(-1)!.side).toBe(0);
    expect([names(t, 'B'), names(t, 'C')]).toEqual([['Perfect Focus'], ['Perfect Focus']]);
  });
  it('pow.psychic.perfect-focus (7527): a Casting Check counts, and AP from a second Power in the round is ignored (5334)', () => {
    const t = put(['A...B'], { A: mage(['perfect-focus', 'neural-drain', 'brain-burst']), B: foe() }).start('A');
    act(t.dice(PASS), 'perfect-focus');
    expect(t.u('A').ap).toBe(7);
    act(t.dice([20, 8], [10, 1], [10, 1]), 'neural-drain', 'B');
    expect([dmg(t, 'B'), t.u('A').ap]).toEqual([4, 5]);
  });
  it('pow.psychic.thoughtstorm-lance (7532): Blocking Terrain ends the line, and 24" is its length', () => {
    const t = put([`A.B${'.'.repeat(21)}CD`], { A: mage(['thoughtstorm-lance']), B: foe(), C: foe(), D: foe() }).start('A');
    act(t.dice(PASS, ...d(4, 8, 1)), 'thoughtstorm-lance', { at: [0, 0], dir: 9 });
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D')]).toEqual([6, 6, 0]);
    const u = put(['A.B.#.C'], { A: mage(['thoughtstorm-lance']), B: foe(), C: foe() }).start('A');
    act(u.dice(PASS, ...d(4, 8, 1)), 'thoughtstorm-lance', { at: [0, 0], dir: 9 });
    expect([dmg(u, 'B'), dmg(u, 'C')]).toEqual([6, 0]);
  });
  it('pow.psychic.mindbreak-mark (7538): HP loss does not set it off, the damage of the marker\'s own Power does, and no Dodge follows', () => {
    const t = put(['A...B'], { A: mage(['mindbreak-mark', 'brain-burst'], { rules: [KIT], ap: 12 }), B: foe({ ap: 5 }) }).start('A');
    act(t.dice(PASS), 'mindbreak-mark', 'B');
    use(t, 'burn', 'B');
    expect(t.u('B').ap).toBe(5);
    act(t.dice(PASS, ...d(5, 10, 1)), 'brain-burst', 'B');
    expect(t.u('B').ap).toBe(3);
    const n = t.asked.filter((q) => q.side === 1).length;
    act(t.dice(PASS, ...d(5, 10, 1)), 'brain-burst', 'B');
    expect(t.asked.filter((q) => q.side === 1)).toHaveLength(n);
  });
  it('pow.psychic.mindbreak-mark (7538): a Monster suffers the substitute of 7582, once damaged and not before', () => {
    const t = put(['A...B', '.....'], { A: mage(['mindbreak-mark'], { rules: [KIT] }), B: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS), 'mindbreak-mark', 'B');
    expect(!!t.u('B').mon!.shaken).toBe(false);
    use(t.dice([10, 1]), 'hurt', 'B');
    expect(t.u('B').mon!.shaken).toBeTruthy();
  });
  it('pow.psychic.total-recall (7544): the healing stops at Max HP, and an unused Advantage ends with the round', () => {
    const t = put(['AB'], { A: mage(['total-recall'], { rules: [KIT] }), B: pal() }).start('A');
    t.set((s) => { s.units[t.id('B')].hp = 85; });
    act(t.dice(PASS, [8, 5], [8, 6]), 'total-recall', 'B');
    expect(t.u('B').hp).toBe(90);
    t.end().round().start('A');
    use(t.dice([20, 4]), 'dex', 'B');
    expect([total(t), t.left]).toEqual([4, 0]);
  });
  it('pow.psychic.total-recall (7544): a Knocked Out ally regains HP', () => {
    const t = put(['AB'], { A: mage(['total-recall']), B: pal() }).start('A');
    t.set((s) => { const u = s.units[t.id('B')]; u.hp = 0; u.cond.push({ c: 'knockedOut' } as never, { c: 'prone' } as never); });
    act(t.dice(PASS, [8, 5], [8, 6]), 'total-recall', 'B');
    expect([t.u('B').hp, conds(t, 'B').includes('knockedOut')]).toEqual([13, false]);
  });

  // The closer's tests.
  it('pow.psychic.mass-domination (7443): both who fail are held, for every movement of the activation', () => {
    const t = put(['A...B.....', '..........', '......C...'], { A: mage(['mass-domination']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 3]), 'mass-domination', ['B', 'C']);
    expect([names(t, 'B'), names(t, 'C')]).toEqual([['Mass Domination'], ['Mass Domination']]);
    t.end().start('B');
    for (const x of [6, 8]) {
      const n = t.asked.length;
      t.move(x, 0);
      expect(t.asked.slice(n).some((q) => q.side === 0)).toBe(true);
    }
    t.end();
    expect([names(t, 'B'), names(t, 'C')]).toEqual([[], ['Mass Domination']]);
  });
  it('pow.psychic.mass-domination (7443): I choose the targets of their Powers too, only among legal ones', () => {
    const t = put([`A...BC${'.'.repeat(17)}F`, '....D.'], { A: mage(['mass-domination']), B: mage(['brain-burst'], { side: 1, hp: 90 }), C: pal(), D: pal(), F: pal() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mass-domination', ['B']);
    t.end().start('B').dice(PASS, ...d(5, 10, 1));
    t.stop = true;
    act(t, 'brain-burst', 'C');
    const why = (w: string): string | null => legal.check(t.s, { n: t.ask!.n, act: { k: 'sel', sel: [{ u: [t.id(w)] }] } } as never);
    expect([t.ask!.side, why('C'), why('D'), why('F') === null]).toEqual([0, null, null, false]);
    t.stop = false;
    t.decide({ n: t.ask!.n, act: { k: 'sel', sel: [{ u: [t.id('D')] }] } } as never);
    expect([dmg(t, 'C'), dmg(t, 'D'), t.left]).toEqual([0, 7, 0]);
  });
  it('pow.psychic.mass-domination (7443): the path never enters Dangerous Terrain', () => {
    const t = put(['A...B.x...', '##########'], { A: mage(['mass-domination']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mass-domination', ['B']);
    t.end().start('B');
    t.stop = true;
    t.move(8, 0);
    const why = (...x: number[]): string | null => legal.check(t.s, { n: t.ask!.n, act: { k: 'move', mode: 'walk', path: x.map((i) => [t.sq(i, 0), 'w']) } } as never);
    expect([t.ask!.side, why(5), why(3)]).toEqual([0, null, null]);
    expect([why(5, 6), why(5, 6, 7)].every((x) => x !== null)).toBe(true);
  });
  it('pow.psychic.mass-domination (7443): a Boss that has activated this round is left alone, and one Knocked Out is free in the next round', () => {
    const u = put(['A.....B...', '..........', '..........'], { A: mage(['mass-domination']), B: BOSS }).start('A');
    u.set((s) => { s.units[u.id('B')].acted = true; });
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(u.dice(PASS, PASS), 'mass-domination', ['B']);
    expect([names(u, 'B').filter((x) => x.startsWith('Mass')), u.left]).toEqual([[], 0]);
    const t = put(['A...B.....'], { A: mage(['mass-domination']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mass-domination', ['B']);
    t.set((s) => { const b = s.units[t.id('B')]; b.hp = 0; b.cond.push({ c: 'knockedOut' } as never, { c: 'prone' } as never); });
    t.end().round();
    expect(names(t, 'B')).toEqual([]);
  });
  it('pow.psychic.psychic-reversal (7491): one who merely stands in an area is not "chosen as the target" (R-191)', () => {
    const t = put(rows({ A: [0, 8], B: [8, 8], E: [15, 8] }), { A: mage(['psychic-reversal']), B: pal(), E: mage(['psychic-tempest'], { side: 1 }) }).start('E');
    t.say('psychic-reversal');
    act(t.dice(PASS, ...d(4, 8, 2)), 'psychic-tempest', AREA(8, 8));
    expect([dmg(t, 'B'), dmg(t, 'E'), t.u('A').nrg, t.left]).toEqual([10, 0, 20, 0]);
  });
  it('pow.psychic.psychic-reversal (7491): a Critical Cast adds 1d4 to what comes back (5323), and nothing to the reduction', () => {
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal']), B: pal(), E: armed() }).start('E');
    t.say('psychic-reversal').dice([20, 20], [10, 9], ...d(3, 6, 1), [4, 3]).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E'), t.left]).toEqual([7, 8, 0]);
  });
  it('pow.psychic.psychic-reversal (7491): a failed Casting Check stops nothing and returns nothing, and its cost is spent', () => {
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal']), B: pal(), E: armed() }).start('E');
    t.say('psychic-reversal').dice([20, 3], [10, 9]).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([12, 0, 7, 17, 0]);
  });
  it('pow.psychic.psychic-reversal (7491): of several targets only the chosen one is spared, and any combatant may be it, an enemy too', () => {
    const t = put(['AB..E', '.C...'], { A: mage(['psychic-reversal']), B: pal(), C: pal(), E: mage(['mind-rend-volley'], { side: 1 }) }).start('E');
    t.say('psychic-reversal');
    act(t.dice(PASS, PASS, ...d(4, 6, 3), ...d(3, 6, 2)), 'mind-rend-volley', ['B', 'C']);
    expect([dmg(t, 'B') + dmg(t, 'C'), dmg(t, 'E'), t.left]).toEqual([14 + 6, 8, 0]);
    const u = put(['AB...', '.E...'], { A: mage(['psychic-reversal']), B: foe(), E: armed('wpn.longsword', { side: 0 }) }).start('E');
    u.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 1)).act('attack:0', 'B');
    expect([dmg(u, 'B'), dmg(u, 'E'), u.left]).toEqual([7, 5, 0]);
  });
});

describe('sweep 2: Psychic Reversal', () => {
  it('sweep pow.psychic.psychic-reversal (7495): what comes back is psychic damage, so whoever is immune to it suffers none, and it has no range of its own', () => {
    C.addRule('fx.audit-psychic-3.blank', 'fx.audit-psychic-3.blank', { name: 'Blank', mods: [{ q: 'immune', v: 'psychic' }] });
    const t = put(['AB...', '.E...'], { A: mage(['psychic-reversal']), B: pal(), E: armed('wpn.longsword', { rules: ['fx.audit-psychic-3.blank'] }) }).start('E');
    t.say('psychic-reversal').dice(PASS, [10, 9], ...d(3, 6, 1)).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'E'), t.left]).toEqual([7, 0, 0]);
    const u = put([`A${'.'.repeat(11)}B${'.'.repeat(5)}E`], { A: mage(['psychic-reversal']), B: pal(), E: armed('wpn.shortbow') }).start('E');
    u.say('psychic-reversal').dice(PASS, [6, 5], ...d(3, 6, 1)).act('attack:0', 'B');
    // 5 + DEX 3, less 3 + INT 2.
    expect([dmg(u, 'B'), dmg(u, 'E'), u.left]).toEqual([3, 5, 0]);
  });
});
