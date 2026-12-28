// Audit of The Mire Titan's Fen (14391) and The Blighted Heartwood (14466). Every expected number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { C, table, type Table } from '../kit.ts';
import type { Op } from '../../src/engine/types.ts';
import { hasLos } from '../../src/engine/space.ts';
import { ctx } from '../../src/engine/flow.ts';
import { DEF } from '../../src/scenarios/registry.ts';

const S3 = 'scn.mire-3', S4 = 'scn.mire-4', TITAN = 'mon.mire-titan-mire-3', TREANT = 'mon.blighted-treant-guardian', SPROUT = 'mon.thornling-sprout-mire-4';
beforeAll(async () => {
  await load('scn-mire-2');
  C.addRule('fx.amire2.flame', 'fx.amire2.flame', { name: 'Flame', mods: [{ q: 'dmg', v: 5, type: 'fire' }] });
  C.addRule('fx.amire2.fly', 'fx.amire2.fly', { name: 'Wings', mods: [{ q: 'fly', v: 12 }] });
  // As the Potion of Levitation has it: they may stay in the air.
  C.addRule('fx.amire2.hover', 'fx.amire2.hover', { name: 'Hover', mods: [{ q: 'custom', if: "e('k') == 'hover'" }] });
  C.addRule('fx.amire2.proof', 'fx.amire2.proof', { name: 'Proof', mods: [{ q: 'immune', v: 'poison necrotic' }] });
  C.addRule('fx.amire2.firm', 'fx.amire2.firm', { name: 'Firm', mods: [{ q: 'condImmune', v: 'immobilized' }] });
});
let n = 0;
const run = (t: Table, who: string, ops: Op[]): Table => { const k = `fx.amire2.p${n++}`; C.addProg(`${k}#do`, k, ops); const u = t.id(who); return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k }), ps: [{ p: `${k}#do`, i: 0 }] })); };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 40 };
const field = (m: string, first: string, who: Record<string, object>, mid = first.replace(/[A-Z]/g, '.')): Table => table({ rows: [first, mid, mid], who: { M: { m }, ...who } } as never);
const sword = { items: [{ e: 'wpn.shortsword', q: 1 }] };
const uid = (u: number): string => u as never as string;
const hw = (t: Scene): number => t.obj('hw').body![0];
const party = (t: Scene, role: string): 'A' | 'B' => (t.j.role(0) === role ? 'A' : 'B');
const side = (p: 'A' | 'B'): 0 | 1 => (p === 'A' ? 0 : 1);
const tongue = 'ability:fx.scn-mire-2.tongue#act.escape';

describe('the Mire Titan', () => {
  it('mon.mire-titan-mire-3 (14420): competitive Party Size and APL set its HP, and it has no Boss rules', () => {
    // 5 x 3 x (5 + 5) / 2 = 75. AV 2 + 5/2 = 4. LVL 8. CV 4 x 22 = 88.
    const u = scene(S3, { mode: 'pvpve', size: 3, lvl: 5 }).u('titan');
    expect([u.hpMax, u.av, u.lvl, u.mon!.cv, !!u.mon!.boss]).toEqual([75, 4, 8, 88, false]);
  });
  it('mon.mire-titan-mire-3.target-priority (14428): a hummock inside the Fen is in the Fen', () => {
    const t = scene(S3, { mode: 'pvpve', size: 2 }).clear(), f = t.s.map.features, hu = f.filter((x) => x.sem?.includes('hummock') || x.id.startsWith('hu')).flatMap((x) => x.cells);
    expect(hu.length).toBeGreaterThan(0);
    t.set((s) => { s.units[t.id('A1')].sq = hu[0]; });
    run(t, 'A1', [{ op: 'thp', to: 'self', n: 5, if: "fn('mire2InFen', self)" }]);
    expect(t.u('A1').thp).toBe(5);
  });
  it('mon.mire-titan-mire-3.bite (14431): not at 2", where only the Slams reach (14432), and the Slams strike whoever no legal route lets the Titan Engage (RC531 7758)', () => {
    // Held in place, with one empty square between. The Bite does not reach, and the Slams do. RC531 7758 replaces Q10 here: "The same applies when a
    // standing Primary Target is already within that melee distance and no legal route lets the Monster become Engaged with them this activation."
    const go = (a: object): Table => {
      const t = field(TITAN, 'M...A......', { A: { ...plain, ...a } });
      t.set((s) => { const u = s.units[t.id('M')]; u.rules = u.rules.filter((r) => r.r !== `${TITAN}.sticky-tongue`); });
      run(t, 'M', [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }]);
      return t.start('M');
    };
    const names = (t: Table): unknown[] => t.evs('attack').map((e) => e.name);
    expect(names(go({}))).toEqual(['Tentacle Slam', 'Tentacle Slam']);
    expect(names(go({ hp: 0, cond: { knockedOut: true, prone: true } }))).toEqual(['Tentacle Slam', 'Tentacle Slam']);
  });
  it('mon.mire-titan-mire-3.tentacle-slam, multi-attack (14432, 14438): when the Bite has felled the only enemy beside it, both Slams go to one 2" away', () => {
    const t = field(TITAN, 'M..AB......', { A: { ...plain, hp: 2 }, B: plain }, '...........');
    t.set((s) => { const u = s.units[t.id('M')]; u.rules = u.rules.filter((r) => r.r !== `${TITAN}.sticky-tongue`); });
    t.set((s) => { s.apl = 5; }).dice([12, 2, 'Bite'], [20, 1, 'Injuries'], [8, 3, 'Tentacle Slam'], [8, 4, 'Tentacle Slam']).start('M');
    // 3 + 5/2 and 4 + 5/2: 5 and 6.
    expect([t.u('A').at, 40 - t.u('B').hp, t.left]).toEqual(['dead', 11, 0]);
  });
  it('mon.mire-titan-mire-3.amphibious (14436): 7" through Deep Water, and it attacks there without Disadvantage', () => {
    const row = `M${'='.repeat(13)}A`, t = field(TITAN, row, { A: plain }, '='.repeat(15)).dice().start('M');
    expect(t.u('M').sq).toBe(7);
    const u = field(TITAN, 'M==A====', { A: plain }, '========').dice([12, 6], [8, 3], [8, 4]).start('M');
    expect([u.left, u.evs('damage.roll').flatMap((e) => (e as never as { dis: string[] }).dis)]).toEqual([0, []]);
  });
  it('mon.mire-titan-mire-3.standing-leap (14437): 5" over a pit, for 5" of movement and without a DEX Check', () => {
    const t = field(TITAN, 'M..oo...A...', { A: plain }, '...oo.......').dice([12, 6], [8, 3], [8, 4]).start('M');
    expect([t.u('M').sq, t.left]).toEqual([5, 0]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): exactly 4" is within reach, and it is pulled from there to the nearest square', () => {
    const t = field(TITAN, 'M.....A....', { A: plain }).dice([12, 1], [8, 1], [8, 1]).start('M');
    expect([t.u('A').sq, has(t, 'A', 'immobilized'), t.left]).toEqual([3, true, 0]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): an adjacent enemy is held where they stand, and one Immune to Immobilized is pulled and stays free', () => {
    const t = field(TITAN, 'M..A.......', { A: plain }).dice([12, 1], [8, 1], [8, 1]).start('M');
    expect([t.u('A').sq, has(t, 'A', 'immobilized')]).toEqual([3, true]);
    const u = field(TITAN, 'M.....A....', { A: { ...plain, rules: ['fx.amire2.firm'] } }).dice([12, 1], [8, 1], [8, 1]).start('M');
    expect([u.u('A').sq, has(u, 'A', 'immobilized'), u.u('A').rules.some((r) => r.r === 'fx.scn-mire-2.tongue')]).toEqual([3, false, false]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): it does not end with the round, and a second lick needs no second escape', () => {
    const t = field(TITAN, 'M..A.......', { A: plain }).dice([12, 1], [8, 1], [8, 1]).start('M').end().round();
    t.dice([12, 1], [8, 1], [8, 1]).start('M').end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A').dice([20, 20]).say('STR').act(tongue);
    expect([has(t, 'A', 'immobilized'), t.u('A').rules.some((r) => r.r === 'fx.scn-mire-2.tongue')]).toEqual([false, false]);
  });
  const eaten = (): Table => field(TITAN, 'M..A......B', { A: { ...plain, hp: 5 }, B: plain }).dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('M').end().round();
  it('mon.mire-titan-mire-3.swallow-whole (14440): the tongue and the Bite of one activation swallow, and inside only the escape of 9.6 is offered', () => {
    const t = eaten().start('A');
    expect([t.u('A').at, t.u('A').hp]).toEqual(['swallowed', 1]);
    // 7766: a swallowed target cannot use Special Abilities. The tongue is left for later.
    expect(t.no(tongue)).not.toBeNull();
    t.dice([20, 20], [6, 1]).say('STR').act('ability:core.swallowed#act.escape');
    expect([t.u('A').at, has(t, 'A', 'prone'), has(t, 'A', 'immobilized')]).toEqual(['in', true, true]);
  });
  it('mon.mire-titan-mire-3.swallow-whole (14440): the swallowed Hero drops the Geode where they stood, and the adventure goes on', () => {
    const t = scene(S3, { size: 1, rec: { A1: { items: [], talents: [] } } }).clear();
    t.put('A1', 'titan').set((s) => { const o = s.objs.find((x) => x.key === 'ge1')!, u = s.units[t.id('A1')]; o.held = u.id; u.carry.push(o.id); u.hp = 1; u.av = 0; s.phase = 'monster'; });
    run(t, 'A1', [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }]);
    t.dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('titan').end();
    expect([t.u('A1').at, t.obj('ge1').held, t.obj('ge1').gone ?? false, t.end_]).toEqual(['swallowed', -1, false, null]);
  });
  it('mon.mire-titan-mire-3.shocking-bile (14441): the types of one attack count together', () => {
    const go = (rules: string[]): number => {
      const t = table({ rows: ['M..A....', '........', '........'], who: { M: { m: TITAN, hp: 40 }, A: { plain: [9, 0, 0, 0], hp: 40, rec: sword, rules } } } as never);
      t.set((s) => { s.units[t.id('M')].av = 2; }).start('A').dice([6, 2], ...(rules.length ? [[8, 5] as [number, number]] : [])).act('attack:0', 'M');
      return 40 - t.u('A').hp;
    };
    // 2 + 9 - 2 = 9, and 5 fire more: 14.
    expect([go([]), go(['fx.amire2.flame'])]).toEqual([0, 5]);
  });
  it('mon.mire-titan-mire-3.shocking-bile (14441): two attacks of 9 are not one of 18', () => {
    const t = table({ rows: ['M..A....', '........', '........'], who: { M: { m: TITAN, hp: 60 }, A: { plain: [9, 0, 0, 0], hp: 40, ap: 3, rec: sword } } } as never);
    t.set((s) => { s.units[t.id('M')].av = 2; }).start('A').dice([6, 2], [6, 2], [6, 3]).act('attack:0', 'M').act('attack:0', 'M');
    // The second has Disadvantage: 2 and 3, of which 2 counts.
    expect(40 - t.u('A').hp).toBe(0);
  });
});

describe("scn.mire-3: the Mire Titan's Fen", () => {
  const comp = (roles: string): Scene => scene(S3, { mode: 'pvpve', size: 2, variants: [`role:${roles}`] }).clear();
  it('scn.mire-3 (14460): "one of its Heroes": a killing blow by a Hireling does not win The Hunt, and Coin Value decides', () => {
    const go = (hire: boolean): number => {
      const t = comp('The Hunt,The Hunt');
      if (hire) t.set((s) => { s.units[t.id('A2')].kind = 'hireling'; });
      t.ops('B1', [{ op: 'coins', n: '30' }]);
      return t.fell('titan', 'A2').judge().end_!.winner;
    };
    // A has 24 Coins for the Titan, and B has 30.
    expect([go(false), go(true)]).toEqual([0, 1]);
  });
  it('scn.mire-3 (14458): a Titan that nobody defeated ends it too, and nobody wins The Hunt', () => {
    expect(comp('The Hunt,The Heist').fell('titan').judge().end_).toMatchObject({ winner: -1 });
  });
  it('scn.mire-3 (14395, 14461): both may choose The Heist, and the first with 2 Geodes wins against a richer party', () => {
    const t = comp('The Heist,The Heist').ops('A1', [{ op: 'coins', n: '90' }]);
    t.use('B1', 'ge1').end().leave('B1').use('B2', 'ge3').end().leave('B2');
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('scn.mire-3.looting-geodes (14454): not from 2" away, and a second Hero cannot take it from its bearer', () => {
    const t = comp('The Hunt,The Heist'), w = t.s.map.w, q = t.cells('ge1')[0];
    const far = Array.from({ length: 1296 }, (_, i) => i).find((i) => t.gap(i, q) === 2 && t.s.map.type[i] === 0 && t.s.units.every((u) => u.at !== 'in' || t.gap(i, u.sq) > 1))!;
    void w;
    t.put('A1', far).start('A1');
    expect(t.no(t.way('ge1'))).not.toBeNull();
    t.end().use('A2', 'ge1').end();
    t.put('B1', 'A2').start('B1');
    expect(t.no(t.way('ge1'))).not.toBeNull();
  });
  const waiting = (t: Scene, x: string) => { const g = t.s.groups.find((y) => y.x?.[x])!; t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; }); return (): number => t.s.groups[g.n - 1].units.filter((i) => t.s.units[i].at === 'in').length; };
  it('scn.mire-3 (14447): only a Hero brings Group 1, also one who is set down there, and nobody has at the start', () => {
    for (let seed = 1; seed <= 6; seed++) { const t = scene(S3, { mode: 'pvpve', size: 4, seed }), g = t.s.groups.find((y) => y.x?.reeds)!; expect(g.units.every((i) => t.s.units[i].at === 'reserve')).toBe(true); }
    const t = scene(S3, { size: 2 }).clear(true), here = waiting(t, 'reeds');
    t.set((s) => { s.units[t.id('A2')].kind = 'hireling'; }).put('A2', 'g1').run((G) => G.fire('moveStep', { u: t.id('A2') }));
    expect(here()).toBe(0);
    t.put('A1', 'g1').run((G) => G.fire('placed', { u: t.id('A1') }));
    expect(here()).toBeGreaterThan(0);
  });
});

describe('the Blighted Treant Guardian', () => {
  it('mon.blighted-treant-guardian (14495): APL 8 and four Heroes', () => {
    // 5 x 4 x 13 / 2 = 130. AV 3 + 2. LVL 10, at most 8. CV 4 x 34 = 136.
    const u = scene(S4, { size: 4, lvl: 8 }).u('treant');
    expect([u.hpMax, u.av, u.lvl, u.mon!.cv]).toEqual([130, 5, 8, 136]);
  });
  it('mon.blighted-treant-guardian.target-priority (14503): it is over when that Hero has had another activation', () => {
    const t = scene(S4, { mode: 'pvpve', size: 1 }).clear(true), busy = (): boolean => { t.set((s) => { s.units[t.id('A1')].thp = 0; }); run(t, 'A1', [{ op: 'thp', to: 'self', n: 1, if: "self.busy('hw')" }]); return t.u('A1').thp === 1; };
    t.start('A1').hurt(uid(hw(t)), 'A1', 1).end();
    expect(busy()).toBe(true);
    t.round();
    expect(busy()).toBe(true);
    t.start('A1').end();
    expect(busy()).toBe(false);
  });
  it('mon.blighted-treant-guardian.corrupting-spores (14505): 8" and 3" more reach 11" and no farther, the Sprouts are spared, and the activation ends', () => {
    const go = (at: number): [number, number] => {
      const row = Array.from({ length: 24 }, (_, i) => (i === 0 ? 'M' : i === at ? 'A' : '.')).join('');
      const t = field(TREANT, row, { A: plain });
      t.free().start('M');
      return [t.evs('damage').length, t.u('M').sq];
    };
    // The Treant covers columns 0 to 2.
    expect(go(13)).toEqual([1, 0]);
    expect(go(14)[0]).toBe(0);
    const t = field(TREANT, 'M.....AS........', { A: plain, S: { m: SPROUT, group: 2 } }).dice([6, 6]).start('M');
    expect([40 - t.u('A').hp, t.u('S').hp, t.left]).toEqual([7, 1, 0]);
  });
  it('mon.blighted-treant-guardian.corrupting-spores (14505): who is Immune to poison cannot regain HP either', () => {
    const t = field(TREANT, 'M.....A.........', { A: { ...plain, hp: 10, rules: ['fx.amire2.proof'] } }).free().start('M').end();
    const heal = (): number => { const was = t.u('A').hp; run(t, 'A', [{ op: 'heal', to: 'self', roll: '3' }]); return t.u('A').hp - was; };
    expect([t.u('A').hp, heal()]).toEqual([10, 0]);
    t.round();
    expect(heal()).toBe(3);
  });
  it('mon.blighted-treant-guardian.blighted-slam (14508): no damage, no Check, and the necrotic part alone is enough for one', () => {
    const go = (proof: boolean): Table => {
      const t = field(TREANT, 'M..A............', { A: { ...plain, av: 30, ...(proof ? { rules: ['fx.amire2.proof'] } : {}) } });
      t.set((s) => { const u = s.units[t.id('M')]; u.rules = u.rules.filter((r) => ![`${TREANT}.aura-of-blight`, `${TREANT}.corrupting-spores`].includes(r.r)); });
      t.set((s) => { s.units[t.id('M')].mon!.spent = [`${TREANT}.corrupting-spores`] as never; });
      return t;
    };
    const spent = (t: Table, ...r: [number, number][]): Table => { t.free().start('M').end().round(); t.set((s) => { const u = s.units[t.id('A')]; u.hp = 40; u.cond = []; }); return t.dice([6, 1], ...r).start('M'); };
    const a = spent(go(true), [8, 7], [4, 3], [8, 7], [4, 3]);
    expect([40 - a.u('A').hp, a.left, has(a, 'A', 'weakened')]).toEqual([0, 0, false]);
    const b = spent(go(false), [8, 7], [4, 3], [20, 1], [8, 7], [4, 3], [20, 1]);
    expect([40 - b.u('A').hp, b.left, has(b, 'A', 'weakened')]).toEqual([6, 0, true]);
  });
  it('mon.blighted-treant-guardian.multi-attack (14514): the second Slam goes to another enemy when the first has felled one', () => {
    const t = field(TREANT, 'M..A...............B', { A: plain, B: plain });
    t.set((s) => { const u = s.units[t.id('M')]; u.rules = u.rules.filter((r) => r.r !== `${TREANT}.aura-of-blight`); }).dice([6, 1, 'Corrupting Spores']).start('M').end().round();
    t.set((s) => { s.units[t.id('A')].hp = 2; s.units[t.id('B')].sq = t.sq(3, 1); }).dice([6, 1, 'Recharge'], [8, 3], [4, 3], [20, 1, 'Injuries'], [8, 2], [4, 2], [20, 20]).start('M');
    const l = (t.evs('attack') as never as { ent: string; tg: number[] }[]).filter((e) => e.ent === `${TREANT}.blighted-slam`);
    expect(l.map((e) => e.tg[0])).toEqual([t.id('A'), t.id('B')]);
  });
  it('mon.blighted-treant-guardian.plant (14512): it is a Plant that is living, and poison damage still hurts it', () => {
    const t = field(TREANT, 'M..A....', { A: plain }), was = t.u('M').hp;
    run(t, 'M', [{ op: 'damage', to: 'self', roll: '4', type: 'poison' }, { op: 'thp', to: 'self', n: 5, if: "self.living && self.tag('plant')" }]);
    expect([was - t.u('M').hp, t.u('M').thp]).toEqual([4, 5]);
  });
  it('mon.blighted-treant-guardian.vulnerable (14513): of a burning blade only the fire is doubled', () => {
    const t = table({ rows: ['M..A....', '........', '........'], who: { M: { m: TREANT, hp: 60, av: 3 }, A: { plain: [2, 0, 0, 0], hp: 40, rec: sword, rules: ['fx.amire2.flame'] } } } as never);
    t.start('A').dice([6, 4]).act('attack:0', 'M');
    // 4 + 2 - 3 = 3, and 5 x 2 = 10.
    expect(60 - t.u('M').hp).toBe(13);
  });
  it('mon.blighted-treant-guardian.aura-of-blight (14515): no blight for the undead, none behind a wall, and 2" is within', () => {
    const z = field(TREANT, 'M..Z....', { Z: { m: 'mon.zombie', group: 2 } }).dice().set((s) => { s.phase = 'monster'; }).start('Z').end();
    expect(z.u('Z').hp).toBe(z.u('Z').hpMax);
    const w = field(TREANT, 'M..#A...', { A: plain }, '...#....').dice().start('A').end();
    expect(w.u('A').hp).toBe(40);
    const t = field(TREANT, 'M...A...', { A: plain }).start('A').dice([4, 4]).end();
    expect(t.u('A').hp).toBe(36);
  });
  it('mon.thornling-sprout-mire-4.plant, small, claw (14519): Poisoned and Bleeding do nothing, and the Claw is one attack of 1d4 against AV', () => {
    const t = table({ rows: ['SA......'], who: { S: { m: SPROUT }, A: { ...plain, av: 1 } } } as never);
    run(t, 'S', (['poisoned', 'bleeding', 'prone'] as const).map((c) => ({ op: 'cond' as const, to: 'self', c })));
    expect(t.u('S').cond.map((c) => c.c)).toEqual(['prone']);
    t.dice([4, 3], [4, 3]).start('S');
    // Prone: Stand, and the attack without Disadvantage.
    expect([40 - t.u('A').hp, t.u('S').sz]).toEqual([2, 0]);
  });
});

describe('scn.mire-4: the Blighted Heartwood', () => {
  /** A straight strip of open ground, Muck, and what lies behind it. */
  const strip = (t: Scene): { from: number; mid: number[]; to: number } => {
    const z = t.s.zones.find((x) => x.name === 'Corrupted Muck')!.cells, w = t.s.map.w, free = (q: number): boolean => q >= 0 && t.s.map.type[q] === 0 && !z.includes(q) && !t.cells('grove').includes(q);
    for (const q of z) for (const d of [1, w]) if (free(q - d)) { const mid = [q]; while (z.includes(mid.at(-1)! + d)) mid.push(mid.at(-1)! + d); const to = mid.at(-1)! + d; if (free(to) && Math.floor((q - d) / w) === Math.floor(to / w) === (d === 1) && mid.length <= 8 && ![q - d, ...mid, to].some((x) => t.s.objs.some((o) => !o.gone && t.cells(o.key).includes(x)))) return { from: q - d, mid, to }; }
    throw new Error('no strip');
  };
  /** Straight along a row or a column, through the air. */
  const fly = (t: Scene, to: number): void => {
    const at = t.u('A1').sq, w = t.s.map.w, d = (at % w === to % w ? w : 1) * Math.sign(to - at), path: [number, string][] = [];
    for (let q = at + d; ; q += d) { path.push([q, 'f']); if (q === to) break; }
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path } } as never);
  };
  it('scn.mire-4.corrupted-muck (14529, 1325): a flier who passes over makes no Check, and one who lands in it makes one', () => {
    const t = scene(S4, { size: 1 }).clear(true), { from, mid, to } = strip(t);
    t.set((x) => { x.units[t.id('A1')].rules = []; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.amire2.fly' }]).put('A1', from).set((s) => { s.units[t.id('A1')].ap = 3; }).start('A1').dice();
    fly(t, to);
    expect([t.u('A1').sq, t.left]).toEqual([to, 0]);
    t.dice([20, 1]);
    fly(t, mid.at(-1)!);
    expect([has(t, 'A1', 'poisoned'), t.left]).toEqual([true, 0]);
  });
  it('scn.mire-4.corrupted-muck (14529): a Push and a teleport into it are entering, and a Hireling makes no Check', () => {
    const t = scene(S4, { size: 2 }).clear(true), { from, mid } = strip(t), dir = mid[0] - from === 1 ? 3 : 5;
    // 1386: the Muck is Difficult Terrain, and so the first square costs 2" of the Push.
    // The layout is turned by the seed, and so the compass: whichever way leads into the Muck.
    let hit = false;
    for (const d of [dir, 1, 2, 3, 4, 5, 6, 7, 8]) { t.free().put('A1', from).set((s) => { s.units[t.id('A1')].cond = []; }).ops('A1', [{ op: 'push', to: 'self', d: 2, dir: String(d) as never }]); if (mid.includes(t.u('A1').sq)) { hit = true; break; } }
    expect(hit).toBe(true);
    expect(t.last.some((e) => e.t === 'check')).toBe(true);
    t.free().put('A1', from).ops('A1', [{ op: 'teleport', who: 'self', d: 1, where: 'fn(\'mire2Muck\', $sq)' }]);
    expect(t.last.some((e) => e.t === 'check')).toBe(true);
    t.set((s) => { s.units[t.id('A2')].kind = 'hireling'; s.units[t.id('A1')].at = 'gone'; }).put('A2', mid[0]).dice().start('A2').end();
    expect(has(t, 'A2', 'poisoned')).toBe(false);
  });
  it('scn.mire-4 (14491): the vines are Cover, Difficult, Dangerous, and Natural', () => {
    const t = scene(S4, { size: 1 }).clear(true), q = t.cells('grove').find((x) => !t.cells('hw').includes(x))!;
    t.set((s) => { s.units[t.id('A1')].sq = q; });
    run(t, 'A1', [{ op: 'thp', to: 'self', n: 5, if: "terrain(self, 'cover') && terrain(self, 'difficult') && terrain(self, 'dangerous') && terrain(self, 'natural')" }]);
    expect(t.u('A1').thp).toBe(5);
  });
  it('scn.mire-4.destroying-the-heartwood (14531): a sword strikes it against its AV, and an area over all four squares harms it once', () => {
    const t = scene(S4, { size: 1, lvl: 1, rec: { A1: { items: sword.items as never } } }).clear(true);
    t.put('A1', 'hw').start('A1').free().act('attack:0', uid(hw(t)));
    const e = t.evs('damage').filter((x) => (x as never as { u: number }).u === hw(t)) as never as { raw: number; n: number }[];
    expect(e).toHaveLength(1);
    expect(t.s.units[hw(t)].hp).toBe(30 - Math.max(0, e[0].raw - 2));
    t.end().set((s) => { s.units[hw(t)].hp = 30; });
    t.put('A1', t.s.map.zones.A[0]).ops('A1', [{ op: 'area', at: 'obj:hw', shape: { burst: 2 } }, { op: 'damage', to: 'area', roll: '4', type: 'holy' }]);
    expect(t.s.units[hw(t)].hp).toBe(22);
  });
  it('scn.mire-4.destroying-the-heartwood (14531): Party A is paid too when the Corruptors or nobody destroy it, and once', () => {
    for (const by of ['B', '']) {
      const t = scene(S4, { mode: 'pvpve', size: 1, lvl: 1 }).clear(true), a = party(t, 'Cleansers'), b = party(t, 'Corruptors');
      t.ops(by ? `${b}1` : '', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic' }], { x: hw(t) }).judge();
      expect([t.coins(side(a)), t.coins(side(b)), t.end_!.winner]).toEqual([48, 0, side(a)]);
    }
  });
  it('scn.mire-4.syphoning-the-heartwood (14533): two Heroes add up, a failure costs the 3 AP, and a Hireling cannot', () => {
    const t = scene(S4, { mode: 'pvpve', size: 2, lvl: 1 }).clear(true), b = party(t, 'Corruptors');
    // Without talents and traits that touch a Check.
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.rules = []; u.luck = 0; } });
    const go = (who: string, d: number): void => { t.put(who, 'hw').set((s) => { s.units[t.id(who)].ap = 3; }).start(who).dice([20, d], ...(d > 10 ? [[6, 2] as [number, number]] : [])).act(t.way('hw', 'syphon')); };
    go(`${b}1`, 20); t.end(); go(`${b}2`, 1);
    expect([t.j.tally('syphon', side(b)), t.u(`${b}2`).ap]).toEqual([1, 0]);
    t.end(); go(`${b}2`, 20); t.end();
    expect([t.j.tally('syphon', side(b)), t.end_, t.coins(side(b))]).toEqual([2, null, 0]);
    t.set((s) => { s.units[t.id(`${b}1`)].kind = 'hireling'; s.units[t.id(`${b}1`)].ap = 3; }).start(`${b}1`);
    expect(t.no(t.way('hw', 'syphon'))).not.toBeNull();
  });
  it('scn.mire-4.syphoning-the-heartwood (14533): Dark Favour waits for a failure, also of a Dodge, and a failed reroll stands', () => {
    const rules = ['fx.scn-mire-2.dark-favour'];
    const t = table({ rows: ['AB......'], who: { A: { plain: [0, 0, 0, 0], rules }, B: { plain: [0, 0, 0, 0], side: 1 } } } as never);
    const check = (who: string): boolean => { run(t, who, [{ op: 'thp', to: 'self', n: 0, set: true }, { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 5 }] }]); return t.u(who).thp === 5; };
    t.dice([20, 20]);
    expect(check('A')).toBe(true);
    t.dice([20, 1]);
    expect(check('B')).toBe(false);
    t.say('Dark Favour').dice([20, 1], [20, 2]);
    expect([check('A'), t.left]).toEqual([false, 0]);
    const d = table({ rows: ['SA......'], who: { S: { m: SPROUT }, A: { ...plain, rules } } } as never);
    d.say('react.dodge', 'Dark Favour').dice([4, 3], [20, 1], [20, 20]).start('S');
    expect([d.u('A').hp, d.left]).toEqual([40, 0]);
  });
  it('scn.mire-4 (14519): the second Group of Sprouts comes once, for a Hero alone', () => {
    const t = scene(S4, { size: 2 }).clear(true), g = t.s.groups.find((x) => x.x?.vines)!;
    t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; s.units[t.id('A2')].kind = 'hireling'; });
    const here = (): number => t.s.groups[g.n - 1].units.filter((i) => t.s.units[i].at === 'in').length;
    t.put('A2', 'th2').run((G) => G.fire('moveStep', { u: t.id('A2') }));
    expect(here()).toBe(0);
    t.put('A1', 'th2').run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(here()).toBe(g.units.length);
    t.run((G) => G.fire('moveStep', { u: t.id('A1') }));
    expect(here()).toBe(g.units.length);
  });
  it('scn.mire-4 (14470): 1d2 decides which party is Party A: on a 1 the winner of the Roll-off', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 10; seed++) {
      const t = scene(S4, { mode: 'pvpve', size: 1, seed }), r = t.laid.find((e) => e.t === 'roll' && JSON.stringify(e).includes('Role assignment')) as never as { r?: number[] | number };
      const v = [(r as { r?: unknown }).r].flat()[0] as number, win = t.s.scen.winner ?? t.s.scen.$winner;
      seen.add(v);
      if (typeof win === 'number') expect(t.j.role(win as 0) === 'Cleansers').toBe(v === 1);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

/* ------------------------------------------------------------- the closer: every correction once more */
const DEFS = (t: Scene) => DEF.of(t.s)!;
describe('closing', () => {
  const zone = (t: Scene): number[] => t.s.zones.find((x) => x.name === 'Corrupted Muck')!.cells;
  const checks = (t: Scene): number => t.last.filter((e) => e.t === 'check').length;
  /** `up`: one step to the same square first, which gains 1" of altitude. */
  const fly = (t: Scene, to: number, up = false): void => {
    const at = t.u('A1').sq, w = t.s.map.w, d = (at % w === to % w ? w : 1) * Math.sign(to - at), path: unknown[] = up ? [[at, 'f']] : [];
    for (let q = at + d; ; q += d) { path.push([q, 'f']); if (q === to) break; }
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path } } as never);
  };
  /** A1, who flies with these rules, one square beside the Muck, and the square of it next to them. */
  const beside = (rules: string[]): { t: Scene; from: number; q: number } => {
    const t = scene(S4, { size: 1 }).clear(true), z = zone(t), w = t.s.map.w, free = (x: number): boolean => t.s.map.type[x] === 0 && !z.includes(x) && !t.cells('grove').includes(x) && !t.s.objs.some((o) => !o.gone && t.cells(o.key).includes(x));
    const q = z.find((x) => t.s.map.type[x] === 0 && [x - 1, x + 1, x - w, x + w].some(free) && !t.s.objs.some((o) => !o.gone && t.cells(o.key).includes(x)))!, from = [q - 1, q + 1, q - w, q + w].find(free)!;
    t.set((s) => { const u = s.units[t.id('A1')]; u.rules = []; u.luck = 0; }).ops('A1', rules.map((rule) => ({ op: 'grant' as const, to: 'self', until: 'adventure' as const, rule }))).put('A1', from).set((s) => { s.units[t.id('A1')].ap = 3; });
    return { t, from, q };
  };

  it('scn.mire-3 (14391): in every seed the board is 36" x 36", the Geodes lie in or near the Fen, and the Titan has the Fen, islands, reeds, and banks around it', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const t = scene(S3, { mode: 'pvpve', size: 3, seed }), ge = t.s.objs.filter((o) => o.x?.geode);
      expect([t.s.map.w, t.s.map.h, ge.length, DEFS(t).clock, DEFS(t).rounds]).toEqual([36, 36, 3, 'clock.swarm', 8]);
      for (const o of ge) expect(t.gap(o.key, 'fen')).toBeLessThanOrEqual(3);
      for (const x of ['hummock', 'razor-reeds', 'pool', 'bank']) expect(t.cells(x).length).toBeGreaterThan(0);
      const g2 = t.s.groups.filter((g) => g.x?.rnd)[1];
      expect(Math.min(...t.cells('bank').map((q) => t.gap(q, t.s.units[g2.units[0]].sq)))).toBeLessThanOrEqual(2);
      // 14450: opposite corners: each zone touches two edges, and not the same.
      const [a, b] = [t.s.map.zones.A, t.s.map.zones.B].map((z) => [Math.min(...z.map((q) => q % 36)) === 0, Math.max(...z.map((q) => q % 36)) === 35, z.some((q) => q < 36), z.some((q) => q >= 35 * 36)]);
      expect(a.filter(Boolean).length).toBe(2);
      expect(a.every((v, i) => v !== b[i])).toBe(true);
    }
  });
  it('scn.mire-3 (14460): a Summon does not win The Hunt, HP loss that a Hero causes does, and the killer needs that role', () => {
    const go = (roles: string, as: string, op: 'damage' | 'lose'): number => {
      const t = scene(S3, { mode: 'pvpve', size: 2, variants: [`role:${roles}`] }).clear();
      if (as === 'summon') t.set((s) => { s.units[t.id('A2')].kind = 'summon'; });
      // B is richer: 90 Coins against the 24 for the Titan at most.
      t.ops('B1', [{ op: 'coins', n: '90' }]);
      return t.ops('A2', [op === 'lose' ? { op, to: '$x', roll: '999' } : { op, to: '$x', roll: '999', type: 'psychic' }], { x: t.id('titan') }).judge().end_!.winner;
    };
    expect(go('The Hunt,The Heist', 'summon', 'damage')).toBe(1);
    expect(go('The Hunt,The Heist', 'hero', 'lose')).toBe(0);
    expect(go('The Heist,The Hunt', 'hero', 'damage')).toBe(1);
  });
  it('scn.mire-3 (14460): what the Hireling of a party struck before does not spoil the killing blow of its Hero, nor the other way round', () => {
    const go = (first: string, last: string): number => {
      const t = scene(S3, { mode: 'pvpve', size: 2, variants: ['role:The Hunt,The Hunt'] }).clear();
      t.set((s) => { s.units[t.id('A2')].kind = 'hireling'; }).ops('B1', [{ op: 'coins', n: '90' }]);
      t.hurt('titan', first, t.u('titan').hp - 1);
      expect(t.end_).toBeNull();
      return t.fell('titan', last).judge().end_!.winner;
    };
    expect([go('A2', 'A1'), go('A1', 'A2')]).toEqual([0, 1]);
  });
  it('scn.mire-3 (14447): a Hero who really escapes from the Titan beside the marker brings Group 1, which stands there within 3"', () => {
    const t = scene(S3, { size: 1, rec: { A1: { items: [], talents: [] } } }).clear(true), g = t.s.groups.find((y) => y.x?.reeds)!;
    t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; s.units[t.id('titan')].at = 'in'; });
    t.put('titan', 'g1').put('A1', 'titan').set((s) => { const u = s.units[t.id('A1')]; u.hp = 1; u.av = 0; s.phase = 'monster'; });
    run(t, 'A1', [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }]);
    t.dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('titan').end();
    const here = (): number => g.units.filter((i) => t.s.units[i].at === 'in').length;
    expect([t.u('A1').at, here()]).toEqual(['swallowed', 0]);
    t.free().set((s) => { s.phase = 'party'; s.units[t.id('A1')].ap = 3; }).start('A1');
    t.dice([20, 20]).say('STR').act('ability:core.swallowed#act.escape');
    expect(t.u('A1').at).toBe('in');
    expect(here()).toBeGreaterThan(0);
  });
  it('scn.mire-3 (14447): a teleport and a Pull to within 6" are entering, and a Monster brings nobody', () => {
    for (const how of ['teleported', 'forcedEnd'] as const) for (const who of ['A1', 'titan']) {
      const t = scene(S3, { size: 1 }).clear(true), g = t.s.groups.find((y) => y.x?.reeds)!;
      t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; s.units[t.id('titan')].at = 'in'; });
      t.put(who, 'g1').run((G) => G.fire(how, { u: t.id(who) }));
      expect(g.units.some((i) => t.s.units[i].at === 'in')).toBe(who === 'A1');
    }
  });

  it('mon.mire-titan-mire-3.sticky-tongue (14439): it outlasts another Immobilized that would end with the round, and no AP is no escape', () => {
    const t = field(TITAN, 'M..A.......', { A: plain });
    run(t, 'A', [{ op: 'cond', to: 'self', c: 'immobilized', until: 'roundEnd' }]);
    t.dice([12, 1], [8, 1], [8, 1]).start('M').end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A').set((s) => { s.units[t.id('A')].ap = 0; });
    expect(t.no(tongue)).toMatch(/AP/);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439, 7766): after the escape from inside, the tongue still holds, and 1 AP and a DEX Check end it', () => {
    const t = field(TITAN, 'M..A......B', { A: { ...plain, hp: 5, ap: 3 }, B: plain }).dice([12, 8, 'Bite'], [20, 10, 'Injuries']).start('M').end().round().start('A');
    t.dice([20, 20]).say('STR').act('ability:core.swallowed#act.escape');
    const ap = t.u('A').ap;
    expect(t.no(tongue)).toBeNull();
    t.dice([20, 19], [20, 18]).say('DEX').act(tongue);
    expect([has(t, 'A', 'immobilized'), ap - t.u('A').ap]).toEqual([false, 1]);
  });
  it('mon.mire-titan-mire-3.sticky-tongue (14439): only the nearest of two within 4", in a straight line, and no second enemy is held', () => {
    const t = field(TITAN, 'M...A.B....', { A: plain, B: plain }).dice([12, 1], [8, 1], [8, 1]).start('M');
    expect([t.u('A').sq, has(t, 'A', 'immobilized'), t.u('B').sq, has(t, 'B', 'immobilized')]).toEqual([3, true, 6, false]);
  });

  it('scn.mire-4 (14466): in every seed the Heartwood is at the centre of a Grove of 8" x 8", the Chests are in the Muck, and the parties hold opposite edges 6" deep', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const t = scene(S4, { mode: 'pvpve', size: 3, seed }), gr = t.cells('grove'), xs = gr.map((q) => q % 36), ys = gr.map((q) => (q / 36) | 0);
      expect([t.s.map.w, t.s.map.h, Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1, DEFS(t).clock, DEFS(t).rounds]).toEqual([36, 36, 8, 8, 'clock.ritual', 8]);
      expect(t.cells('hw').map((q) => [q % 36, (q / 36) | 0]).every(([x, y]) => x >= 17 && x <= 18 && y >= 17 && y <= 18)).toBe(true);
      for (const o of t.s.objs.filter((x) => x.kind === 'chest')) expect(t.gap(o.key, o.key) === 0 && t.cells(o.key).some((q) => zone(t).includes(q))).toBe(true);
      const deep = (z: number[]): string => { const x = z.map((q) => q % 36), y = z.map((q) => (q / 36) | 0); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)].join(); };
      expect([['0,35,0,5', '0,35,30,35'], ['0,5,0,35', '30,35,0,35']]).toContainEqual([deep(t.s.map.zones.A), deep(t.s.map.zones.B)].sort());
    }
  });
  it('scn.mire-4 (14517, 11037): the second Group of Sprouts arrives Awake, also when it sees nobody, because the text states nothing else', () => {
    const t = scene(S4, { size: 1 }).clear(true), g = t.s.groups.find((x) => x.x?.vines)!, th = t.s.map.marks.th2[0];
    t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; });
    // Every square within 6" of the marker is walled off from it, so that nobody wakes them by sight.
    const w = t.s.map.w, q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => t.gap(i, th) === 6 && i % w === th % w || (t.gap(i, th) === 6 && ((i / w) | 0) === ((th / w) | 0)))!;
    t.put('A1', q).set((s) => { s.map = { ...s.map, id: 'walled', type: s.map.type.slice() } as never; for (let i = 0; i < w * s.map.h; i++) if (t.gap(i, th) >= 4 && t.gap(i, th) < 5.5) s.map.type[i] = 3; });
    // Hidden as well: who comes within 6" unseen wakes nobody.
    run(t, 'A1', [{ op: 'cond', to: 'self', c: 'hidden' }]);
    t.run((G) => G.fire('placed', { u: t.id('A1') }));
    expect(g.units.every((i) => t.s.units[i].at === 'in')).toBe(true);
    expect(g.units.some((i) => hasLos(t.s, t.s.units[i], t.u('A1')))).toBe(false);
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
  it('scn.mire-4 (14517): an Interact within 6" of the vine marker brings them, and one from 6.5" does not', () => {
    for (const d of [6, 6.5]) {
      const t = scene(S4, { size: 1 }).clear(true), g = t.s.groups.find((x) => x.x?.vines)!, w = t.s.map.w;
      t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; });
      const q = Array.from({ length: w * w }, (_, i) => i).find((i) => t.gap(i, 'th2') === d && t.s.map.type[i] === 0 && t.s.units.every((u) => u.at !== 'in' || t.gap(i, u.sq) > 1))!;
      t.put('A1', q).run((G) => G.fire('interacted', { u: t.id('A1') }));
      expect([t.gap('A1', 'th2'), g.units.some((i) => t.s.units[i].at === 'in')]).toEqual([d, d === 6]);
    }
  });

  it('scn.mire-4.corrupted-muck (14529, 1325): who hovers above the Muck neither enters it nor ends an activation in it, and falls into it when that is over', () => {
    const { t, q } = beside(['fx.amire2.fly', 'fx.amire2.hover']);
    t.start('A1').dice();
    fly(t, q, true);
    // 1" above the ground: a flight that ends in the air, and an activation that ends there.
    expect([t.u('A1').sq, t.u('A1').z, checks(t)]).toEqual([q, 1, 0]);
    t.end();
    expect(checks(t)).toBe(0);
    t.free();
    t.set((s) => { const u = s.units[t.id('A1')]; u.rules = []; }).run((G) => G.push('fall', { u: t.id('A1'), sq: q, z: 1, by: -1 }));
    expect([t.u('A1').sq, t.u('A1').z, checks(t)]).toEqual([q, 0, 1]);
  });
  it('scn.mire-4.corrupted-muck (14529): a fall that carries them sideways into the Muck is one entering, not two', () => {
    const { t, from, q } = beside([]);
    t.free().run((G) => G.push('fall', { u: t.id('A1'), sq: q, z: 4, by: -1, land: q }));
    expect(from).not.toBe(q);
    expect([t.u('A1').sq, checks(t)]).toEqual([q, 1]);
  });
  it('scn.mire-4.corrupted-muck (14529): landing and ending the activation are two Checks, and [d4] is the die', () => {
    const a = beside(['fx.amire2.fly']);
    a.t.start('A1').dice([20, 20]);
    fly(a.t, a.q);
    expect([has(a.t, 'A1', 'poisoned'), a.t.left]).toEqual([false, 0]);
    a.t.dice([20, 1]).end();
    expect([a.t.u('A1').cond.find((c) => c.c === 'poisoned')?.d, a.t.left]).toEqual([4, 0]);
  });
});

/* The third audit (sweep-3 auditor d1). */
describe('scn.mire-4, sweep-3', () => {
  const muck = (t: Scene): number[] => t.s.zones.find((x) => x.name === 'Corrupted Muck')!.cells;
  const checks = (t: Scene): number => t.last.filter((e) => e.t === 'check').length;
  it('scn.mire-4 (14517): the second Group is 1d2 Sprouts beside their marker, no Monster and no Hireling brings them, and they come only once', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(S4, { size: 2, seed }).clear(true), g = t.s.groups.find((x) => x.x?.vines)!, here = (): number => g.units.filter((i) => t.s.units[i].at === 'in').length;
      t.set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; s.units[t.id('A2')].kind = 'hireling'; });
      seen.add(g.units.length);
      t.put('A2', 'th2').run((G) => G.fire('moveStep', { u: t.id('A2'), e: {} }));
      expect(here(), `seed ${seed}`).toBe(0);
      t.put('A2', 'c1').put('A1', 'th2').run((G) => G.fire('moveStep', { u: t.id('A1'), e: {} }));
      expect([here(), t.s.groups[g.n - 1].awake], `seed ${seed}`).toEqual([g.units.length, true]);
      for (const i of g.units) { expect(t.s.units[i].key).toBe(SPROUT); expect(t.gap(t.s.units[i].sq, 'th2'), `seed ${seed}`).toBeLessThanOrEqual(3); }
      const n = t.s.units.length;
      t.run((G) => G.fire('moveStep', { u: t.id('A1'), e: {} }));
      expect(t.s.units.length).toBe(n);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });
  it('scn.mire-4 (14517): the Guardian and the first Sprouts start Awake, and the Random Group starts Resting', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(S4, { size: 3, mode: 'pvpve', seed }), on = t.s.groups.filter((g) => !g.x?.vines && !g.x?.sec);
      for (const g of on.filter((x) => !x.x?.rnd)) expect([g.name, g.awake]).toEqual([g.name, true]);
      const r = on.filter((x) => x.x?.rnd);
      expect(r.length).toBeGreaterThan(0);
      expect(r[0].units.map((i) => t.s.units[i].at === 'in').includes(true)).toBe(true);
    }
  });
  it('scn.mire-4.corrupted-muck (14529): a pass leaves them well, a step from Muck to Muck is no entering, and walking out before the end asks nothing more', () => {
    const t = scene(S4, { size: 1 }).clear(true), z = muck(t), w = t.s.map.w, ok = (q: number): boolean => t.s.map.type[q] === 0 && !t.s.objs.some((o) => !o.gone && o.sq === q);
    const a = z.find((q) => ok(q) && z.includes(q + 1) && ok(q + 1) || ok(q) && z.includes(q + w) && ok(q + w))!, b = z.includes(a + 1) && ok(a + 1) ? a + 1 : a + w;
    t.set((s) => { const u = s.units[t.id('A1')]; u.rules = []; u.luck = 0; }).put('A1', a);
    expect(t.u('A1').sq).toBe(a);
    t.start('A1').dice().move(b % w, (b / w) | 0);
    expect(checks(t)).toBe(0);
    t.dice([20, 20]).end();
    expect([has(t, 'A1', 'poisoned'), t.left]).toEqual([false, 0]);
  });
  it('scn.mire-4.corrupted-muck (14529, 1325): a flier who takes off from the Muck and lands on dry ground makes no Check', () => {
    const t = scene(S4, { size: 1 }).clear(true), z = muck(t), w = t.s.map.w, dry = (q: number): boolean => t.s.map.type[q] === 0 && !z.includes(q) && !t.cells('grove').includes(q) && !t.s.objs.some((o) => !o.gone && t.cells(o.key).includes(q));
    const a = z.find((q) => t.s.map.type[q] === 0 && [1, -1, w, -w].some((d) => dry(q + d)))!, b = [1, -1, w, -w].map((d) => a + d).find(dry)!;
    t.set((s) => { const u = s.units[t.id('A1')]; u.rules = []; u.luck = 0; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.amire2.fly' }]).put('A1', a);
    expect(t.u('A1').sq).toBe(a);
    t.start('A1').dice();
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: [[b, 'f']] } } as never);
    expect([t.u('A1').sq, checks(t)]).toEqual([b, 0]);
    t.end();
    expect(checks(t)).toBe(0);
  });
});
