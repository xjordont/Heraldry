// Hunt the Wild Beast (12021), with the model of a Secondary Objective (11260) and of a Weather result (11946). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { progress } from '../../src/scenarios/index.ts';
import type { Goal } from '../../src/scenarios/types.ts';

const S = 'scn.greenmark-1', CHIME = 'sec.greenmark.wind-chime-warning-system', WIND = 'wea.greenmark.strong-gusting-winds';
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark', 'weather-1'); });

describe('scn.greenmark-1: the board', () => {
  // 10.6.4: 2, 3, 4, and 4 Groups for 1 to 4 Heroes, and 5 for two parties of 3 or 4. One Group is reserved for the Boar, and 5 still fit under the 6.
  for (const [mode, size, groups] of [['pve', 1, 2], ['pve', 2, 3], ['pve', 3, 4], ['pve', 4, 4], ['pvpve', 1, 3], ['pvpve', 2, 4], ['pvpve', 3, 5], ['pvpve', 4, 5]] as const)
    it(`scn.greenmark-1 (12021): laid out for ${size} a side, ${mode}`, () => {
      const t = scene(S, { mode, size }), rnd = t.s.groups.filter((g) => g.x?.rnd);
      expect(rnd).toHaveLength(groups);
      expect(rnd.every((g) => !g.awake)).toBe(true);
      // 12043: the Boar within 2" of the Mud Wallow, three Chests at least 6" apart. 12065: Awake.
      expect(t.gap('boar', 'wallow')).toBeLessThanOrEqual(2);
      expect(t.s.groups[t.u('boar').group - 1]).toMatchObject({ awake: true, n: groups + 1 });
      expect(t.cells('wallow')).toContain(t.s.groups[t.u('boar').group - 1].guard);
      for (const [a, b] of [['c1', 'c2'], ['c1', 'c3'], ['c2', 'c3']]) expect(t.gap(a, b)).toBeGreaterThanOrEqual(6);
      expect(t.s.objs.map((o) => [o.kind, o.x?.n, o.x?.mode])).toEqual(Array(3).fill(['chest', 1, 'dis']));
      // 12072: opposite long edges, within 6".
      for (const h of t.j.heroes(0)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[0])).toBe(0);
      if (mode === 'pvpve') for (const h of t.j.heroes(1)) expect(t.gap(h.sq, (t.s.scen.zone as string[])[1])).toBe(0);
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.pursuit' : undefined);
    });
  it('mon.great-forest-boar (12045): the statistics follow Party Size and APL', () => {
    // (5 x Party Size x (4 + APL)) / 2, 1 + APL/3, 7", APL + 1 between 3 and 7, no CV, Large.
    const of = (size: number, lvl: number) => { const u = scene(S, { size, lvl }).u('boar'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([12, 1, 7, 3, 0, 2]);
    expect(of(4, 1)).toEqual([50, 1, 7, 3, 0, 2]);
    expect(of(3, 6)).toEqual([75, 3, 7, 7, 0, 2]);
    expect(of(2, 9)).toEqual([65, 4, 7, 7, 0, 2]);
  });
});

describe('scn.greenmark-1: the Boar', () => {
  // Party Size 4 and APL 1: 50 HP, AV 1, and Trample adds 1/2 = 0.
  const field = (rows: string[], who: Record<string, unknown>, x: object = {}): Table => table({ rows, who: { G: { m: 'mon.great-forest-boar' }, ...who }, ...x } as never);
  const plain = { plain: [0, 0, 0, 0] };
  const lose = (t: Table, by: string, who: string, n: number): void => { C.addProg(`fx.scene.lose${n}#do`, 'fx.scene.lose', [{ op: 'damage', to: '$x', roll: String(n), type: 'psychic', ignoreAv: true }]); t.run((g) => g.push('prog', { c: ctx({ self: t.id(by), tgt: t.id(by), by: t.id(by), own: t.id(by), ent: 'fx.scene.lose', names: { x: t.id(who) } }), ps: [{ p: `fx.scene.lose${n}#do`, i: 0 }] })); };
  it('mon.great-forest-boar.target-priority (12053): whoever damaged it last comes before the nearest', () => {
    const go = (by: string | null): number => { const t = field(['G....B....', '..........', '..........', '........A.'], { A: plain, B: plain }); if (by) t.set((s) => { s.units[t.id('G')].mon!.lastHit = t.id(by!); }); t.start('G'); return t.u('G').mon!.primary ?? -1; };
    expect(go(null)).toBe(1 + 1);
    expect(go('A')).toBe(1);
  });
  it('mon.great-forest-boar.trample (12061): straight at the Primary Target, through an enemy, who is hurt and falls Prone, and then a Gore with the Charge', () => {
    const t = field(['G...B...A...'], { A: plain, B: plain });
    t.set((s) => { s.units[t.id('G')].mon!.lastHit = t.id('A'); });
    // B: 1d8 + 0. A: 1d10 + 1 (12056) and 1d6 of the Charge (12060).
    t.dice([8, 5, 'Trample'], [10, 6, 'Gore'], [6, 3]).start('G');
    expect([t.u('B').hp, t.u('A').hp, t.left]).toEqual([15, 10, 0]);
    expect(t.u('B').cond.some((c) => c.c === 'prone')).toBe(true);
    expect(t.u('A').cond.some((c) => c.c === 'prone')).toBe(false);
  });
  it('mon.great-forest-boar.gore (12056): an Engaged Boar stands and deals 1d10 + APL', () => {
    const t = field(['G.A'], { A: plain }).dice([10, 6, 'Gore']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([13, 0]);
    expect(t.evs('step')).toHaveLength(0);
  });
  it('mon.great-forest-boar.ferocious-charge (12060): less than 4" is no charge', () => {
    const t = field(['G....A'], { A: plain }).dice([10, 6, 'Gore']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([13, 0]);
  });
  it('mon.great-forest-boar.enraged-bellow (12062): at a quarter of its HP it wakes everybody, once, and its Gore has Advantage in that activation alone', () => {
    const t = field(['G.A......................W'], { A: { ...plain, hp: 60 }, W: { m: 'mon.dire-wolf', group: 2, asleep: true } });
    const to = (hp: number): void => { t.set((s) => { s.units[t.id('G')].hp = hp + 1; }); lose(t, 'A', 'G', 1); expect(t.u('G').hp).toBe(hp); };
    // 13 is more than a quarter of 50, and 12 is not.
    to(13);
    t.start('G').end();
    expect(t.s.groups[1].awake).toBe(false);
    to(12);
    t.set((s) => { s.units[t.id('G')].hp = 30; });
    const hp = t.u('A').hp;
    t.dice([10, 3, 'Gore'], [10, 8, 'Gore']).start('G').end();
    expect(t.s.groups[1].awake).toBe(true);
    expect([hp - t.u('A').hp, t.left]).toEqual([9, 0]);
    t.set((s) => { s.groups[1].awake = false; });
    t.dice([10, 3, 'Gore']).start('G').end();
    expect(t.s.groups[1].awake).toBe(false);
  });
  it('mon.great-forest-boar.enraged-bellow (12062): the Trample of that activation goes in the direction of a 1d8', () => {
    const t = field(['............', '............', '..G.........', '............', '............', '............', '............', '............', '............', '..A.........'], { A: plain });
    t.set((s) => { s.units[t.id('G')].rules.push({ r: 'fx.scn-greenmark-1.fury', id: s.nextId++, own: -1 }); });
    const from = t.u('G').sq;
    t.dice([8, 3]).start('G');
    const s = t.evs('step').filter((e) => e.u === t.id('G')).map((e) => Number(e.sq));
    // East, its full 7", which takes the place of its normal movement (7790).
    expect(s).toEqual([1, 2, 3, 4, 5, 6, 7].map((k) => from + k));
  });
  it('mon.great-forest-boar.thick-hide (12063): 2 less from a ranged weapon attack, after AV, and nothing less in melee', () => {
    const shot = (e: string, rows: string[], die: number): number => { const t = field(rows, { A: { ...plain, rec: { items: [{ e, q: 1, slot: die === 6 ? 'both' : 'main' }] } } }); t.start('A').dice([die, 5]).act('attack:0', 'G'); return 50 - t.u('G').hp; };
    expect(shot('wpn.shortbow', ['G.....A'], 6)).toBe(5 - 1 - 2);
    expect(shot('wpn.longsword', ['G.A'], 8)).toBe(5 - 1);
  });
});

describe('scn.greenmark-1: the Pelt', () => {
  it('scn.greenmark-1.claiming-the-pelt (12076): it lies where the Boar fell, is picked up for 1 AP by a Hero beside it, and is worth 5 x (2 + 4 x APL)', () => {
    const t = scene(S, { size: 2, lvl: 3 }).clear();
    expect(t.s.objs.some((o) => o.key === 'pelt')).toBe(false);
    const at = t.cells('boar');
    t.fell('boar', 'A1');
    expect(at).toContain(t.obj('pelt').sq);
    expect(t.obj('pelt').cv).toBe(5 * (2 + 4 * 3));
    t.put('A1', 'pelt').start('A1');
    const ap = t.u('A1').ap;
    t.use('A1', 'pelt');
    expect([t.obj('pelt').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
    // 11023: whoever falls drops it.
    t.end().fell('A1');
    expect(t.obj('pelt').held).toBe(-1);
    expect(t.end_).toBeNull();
  });
  it('scn.greenmark-1 (12078): in competitive play only the Hero with the Pelt leaves', () => {
    const t = scene(S, { mode: 'pvpve' }).clear().fell('boar', 'A1');
    expect(() => t.leave('A2')).toThrow(/no way out/);
    t.use('B1', 'pelt');
    expect(() => t.leave('B2')).toThrow(/no way out/);
    t.leave('B1');
    // 12082: the party that escapes with it wins and gains 5 x 6, whoever fought the Boar, and nothing for the damage.
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 30], why: 'The Pristine Boar Pelt has left the battlefield.' });
  });
});

describe('scn.greenmark-1: competitive endings', () => {
  it('scn.greenmark-1 (12083): after Round 8 the most damage to the Boar wins and gains 3 x (2 + 4 x APL), even with less Coin Value', () => {
    const t = scene(S, { mode: 'pvpve' }).clear().hurt('boar', 'A1', 3).hurt('boar', 'B1', 4).ops('A1', [{ op: 'coins', n: 40, kind: 'loot' }]).until(8);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [40, 18], why: 'Round 8 is over.' });
  });
  it('scn.greenmark-1 (12087): with equal damage nobody gains the prize, and Coin Value decides', () => {
    const t = scene(S, { mode: 'pvpve' }).clear().hurt('boar', 'A1', 3).hurt('boar', 'B2', 3).ops('A1', [{ op: 'coins', n: 1, kind: 'loot' }]).until(9);
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [1, 0] });
    // 12017: and a tie after that is a draw.
    expect(scene(S, { mode: 'pvpve' }).clear().until(9).end_).toMatchObject({ winner: -1, grade: 'draw', coins: [0, 0] });
  });
  it('scn.greenmark-1 (12080): it ends when every Hero of both parties is defeated, and not when one party is', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear().hurt('boar', 'A1', 3);
    t.set((s) => { for (const p of s.parties) for (const h of p!.heroes) s.units[h].luck = 0; }).ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: t.id('A1') });
    expect(t.end_).toBeNull();
    t.ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: t.id('B1') }).judge();
    expect(t.end_).toMatchObject({ winner: 0, coins: [18, 0] });
  });
});

describe('scn.greenmark-1: solo and cooperative play', () => {
  it('scn.greenmark-1 (12035): the Pelt and one Hero out is the victory, Costly without the Secondary Objective, which takes a quarter', () => {
    const go = (sec?: string) => scene(S, { size: 4, ...(sec ? { sec } : {}) }).clear().fell('boar', 'A1').use('A2', 'pelt').leave('A2').end_;
    expect(go()).toMatchObject({ winner: 0, grade: 'major', coins: [30, 0] });
    expect(go(CHIME)).toMatchObject({ winner: 0, grade: 'costly', coins: [22, 0] });
  });
  it('scn.greenmark-1 (14829): everybody out without the Pelt is a Withdrawal, and the end of Round 8 a loss', () => {
    const t = scene(S).clear().leave('A1');
    expect(t.end_).toBeNull();
    expect(t.leave('A2').end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
    expect(scene(S).clear().until(9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.greenmark-1 (12037): the Pursuit clock runs, and is lost at the end of Round 8 when nobody is out', () => {
    const t = scene(S).clear().until(5);
    // 14796: from the end of Round 4, 1 more each round.
    expect(t.j.n('pursuit')).toBe(1);
    expect(t.until(7).j.n('pursuit')).toBe(3);
    expect(t.until(9).end_!.why).toBe('No Hero has been extracted by the end of Round 8.');
  });
  it('scn.greenmark-1 (14829): every Hero fallen is a loss', () => {
    const t = scene(S, { size: 1 }).clear().ops('', [{ op: 'remove', who: '$x', how: 'gone' }], { x: 0 }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
});

describe('scn.greenmark-1: what the panel and the rival see', () => {
  it('scn.greenmark-1 (12025): the goals go from the Boar to the Pelt, to whoever carries it', () => {
    const t = scene(S, { mode: 'pvpve' }).clear(), goals = (side: 0 | 1): Goal[] => t.j.def.goals!(t.j, side).filter((g) => g.worth === 30);
    expect(goals(0)).toMatchObject([{ k: 'kill', u: t.id('boar') }]);
    t.fell('boar', 'A1');
    expect(goals(1)).toMatchObject([{ k: 'carry', obj: t.obj('pelt').id }]);
    t.use('A1', 'pelt');
    expect(goals(0)).toMatchObject([{ k: 'exit', who: t.id('A1') }]);
    expect(goals(1)).toMatchObject([{ k: 'deny', u: t.id('A1') }]);
    expect(progress(t.s)).toContainEqual({ label: 'Damage to the Boar', n: 0, side: 1 });
  });
  everySize(S);
});

describe('the model Secondary Objective', () => {
  const quiet = (mode: 'pve' | 'pvpve', seed = 1): Scene => scene(S, { mode, sec: mode === 'pve' ? CHIME : [CHIME, 'sec.greenmark.sunpetal-bloom'], seed }).clear(true);
  /** Moves somebody from two squares beside the chime to another square beside it. */
  const pass = (t: Scene, who: string): Scene => {
    const w = t.s.map.w, c = t.obj('chime1').sq;
    t.put(who, c);
    t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; });
    const from = t.u(who).sq;
    t.start(who);
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const q = c + y * w + x; if (q !== from && t.gap(q, c) <= 2 && t.s.units.every((u) => u.at !== 'in' || u.sq !== q)) try { t.move(q % w, (q / w) | 0).end(); return t; } catch { /* no way there */ } }
    throw new Error('nowhere to go');
  };
  it(`${CHIME} (11263): 1d3 chimes, on trees or ruins, at least 4" apart, and outside the deployment zones`, () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = scene(S, { sec: CHIME, seed }), l = t.j.objs('chime');
      seen.add(l.length);
      for (const a of l) { expect(t.cells('tree')).toContain(a.sq); for (const b of l) if (a !== b) expect(t.gap(a.sq, b.sq)).toBeGreaterThanOrEqual(4); }
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });
  it(`${CHIME} (11264): 1 AP and a DEX Check silence a chime, and a failure changes nothing`, () => {
    const t = quiet('pve').put('A1', 'chime1').start('A1');
    t.dice([20, 1]).act(t.way('chime1'));
    expect([!!t.obj('chime1').gone, t.u('A1').ap]).toEqual([false, 2]);
    t.dice([20, 20]).act(t.way('chime1'));
    expect([t.obj('chime1').gone, t.u('A1').ap]).toEqual([true, 1]);
  });
  it(`${CHIME} (11267): an enemy Hero pays the placing party 2 x (2 + 4 x APL), once, and its own Heroes pay nothing`, () => {
    const t = quiet('pvpve');
    pass(t, 'A1');
    expect([t.coins(0), t.coins(1)]).toEqual([0, 0]);
    pass(t, 'B1');
    expect([t.coins(0), t.coins(1)]).toEqual([12, 0]);
    t.dice([4, 2]);
    pass(t, 'B2');
    expect([t.coins(0), t.left]).toEqual([12, 0]);
  });
  it(`${CHIME} (11268): the next jingle of that chime rolls 1d4 once, and on a 1 an encounter or a Dire Wolf comes at the start of the next Monster Phase`, () => {
    const t = quiet('pvpve');
    pass(t, 'B1');
    t.dice([4, 1]);
    pass(t, 'A1');
    const groups = t.s.groups.length;
    // Spent: no more rolls, or the script would fail.
    pass(t, 'B2');
    expect([t.s.groups.length, t.left]).toEqual([groups, 0]);
    t.free().fire('monsterPhaseStart');
    const g = t.s.groups[groups], us = g.units.map((i) => t.s.units[i]);
    // APL 1: a total LVL of 1 at most, which no Beast or Goblin encounter for 2 Heroes has (9.8), so 1 Dire Wolf, Awake, within 1", and worth nothing.
    expect(us.map((u) => [u.key, u.mon!.noCv])).toEqual([['mon.dire-wolf', true]]);
    expect(g.awake).toBe(true);
    expect(t.gap(t.obj('chime1').sq, us[0].sq)).toBeLessThanOrEqual(1.5);
    t.fire('monsterPhaseStart');
    expect(t.s.groups).toHaveLength(groups + 1);
  });
  it(`${CHIME} (11267): in solo play the first jingle of a Monster grants the reward, and that of a Hero does not`, () => {
    const t = scene(S, { sec: CHIME }).clear();
    pass(t, 'A1');
    expect(t.coins()).toBe(0);
    const w = t.s.map.w, c = t.obj('chime1').sq;
    // A Dire Wolf comes for a Hero beside the chime, from outside its 2".
    t.fell('boar').ops('', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'edge:random', within: 2 }]);
    const wolf = t.s.units.at(-1)!;
    (t as unknown as { names: Record<string, number> }).names.W = wolf.id;
    t.put('A1', c).put('A2', 0);
    const far = t.s.map.type.findIndex((x, q) => x === 0 && t.gap(q, c) >= 5 && t.gap(q, c) <= 6 && q % w > 1 && q % w < w - 2 && q > 2 * w && q < 33 * w);
    t.put('W', far).start('W');
    expect(t.gap('W', c)).toBeLessThanOrEqual(2);
    expect(t.coins()).toBe(12);
  });
  everySize(S, { name: CHIME, variants: [`sec:${CHIME}`], sizes: [2, 4], modes: ['pve'], seeds: 2 });
});

describe('the model Weather', () => {
  const windy = (rows: string[], who: Record<string, unknown>): Table => { const t = table({ rows, who } as never); return t.set((s) => { s.global.push({ r: WIND, id: s.nextId++, own: -1, wx: 1 }); }); };
  const archer = { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } }, sword = { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } };
  it(`${WIND} (11946): 1 less from ranged weapon attacks, and nothing less in melee`, () => {
    const t = windy(['A....BC'], { A: archer, B: { plain: [0, 0, 0, 0], side: 1 }, C: { ...sword } }).start('A').dice([6, 4]).act('attack:0', 'B').end().free();
    expect(t.u('B').hp).toBe(20 - 4 + 1);
    t.start('C').dice([8, 4]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(17 - 4);
  });
  it(`${WIND} (11946): whoever is in the air at the end of the round slides 1" on a 1 to 3, and nobody on the ground is asked`, () => {
    const go = (d: number, z: number): [number, number] => {
      const t = windy(['', '', '', '....A.....B'], { A: { plain: [0, 0, 0, 0], rules: ['fx.scene.hover'] }, B: { plain: [0, 0, 0, 0] } });
      t.set((s) => { s.units[0].z = z; });
      const at = t.u('A').sq;
      t.dice(...(z ? [[6, d] as [number, number], ...(d <= 3 ? [[8, 3] as [number, number]] : [])] : []));
      t.round();
      return [t.u('A').sq - at, t.left];
    };
    expect(go(3, 3)).toEqual([1, 0]);
    expect(go(4, 3)).toEqual([0, 0]);
    expect(go(1, 0)).toEqual([0, 0]);
  });
  it(`${WIND} (11946): it holds for the whole adventure, and the air is Difficult Terrain for those who fly`, () => {
    const t = scene(S, { wea: WIND }).clear(true).until(6);
    expect(t.s.global.filter((x) => x.r === WIND)).toHaveLength(1);
    const fly = (w: boolean): number => { const x = table({ rows: ['A.........'], who: { A: { plain: [0, 0, 0, 0], rules: ['fx.scene.fly'] } } } as never); if (w) x.set((s) => { s.global.push({ r: WIND, id: s.nextId++, own: -1, wx: 1 }); }); x.start('A'); let n = 0; for (let q = 1; q < 10; q++) if (reach(x, q)) n = q; return n; };
    expect([fly(false), fly(true)]).toEqual([6, 3]);
  });
  everySize(S, { name: WIND, variants: [`wea:${WIND}`], sizes: [3], seeds: 2 });
});
const reach = (t: Table, x: number): boolean => { const p = legal.path(t.s, 0, 'fly', t.sq(x, 0), []); return !!p; };
beforeAll(() => {
  C.addRule('fx.scene.hover', 'fx.scene.hover', { name: 'Hover', mods: [{ q: 'fly', v: 6 }, { q: 'custom', if: "e('k') == 'hover'" }] });
  C.addRule('fx.scene.fly', 'fx.scene.fly', { name: 'Fly', mods: [{ q: 'fly', v: 6 }] });
});
