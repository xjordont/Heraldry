// The Shadowed Under Passage (13233) and The Ritual of Shadow Binding (13306), with their Monsters.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { table, type Table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ability } from '../../src/engine/query.ts';
import { G2, darkAt, occ, view } from '../../src/engine/space.ts';
import { moverOf, speedOf } from '../../src/engine/move.ts';
import { reach } from '../../src/engine/path.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { progress } from '../../src/scenarios/index.ts';
import { DEF } from '../../src/scenarios/registry.ts';
import { J } from '../../src/scenarios/judge.ts';

const P = 'scn.undermarches-5', R = 'scn.undermarches-6';
const ROLES = [`role:Seekers of Darkness,Light's Wardens`], ROLES6 = ['role:Disruptors,Usurpers'];
beforeAll(async () => { await load('scn-undermarches-3'); });

/** Without anything that gives light. */
const unlit = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.items = []; u.weapons = []; u.powers = []; u.rules = []; } });
const under = (o: object = {}): Scene => unlit(scene(P, o)).clear();
const ritual = (o: object = {}): Scene => scene(R, o).clear();
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const spirit = (t: Scene) => t.s.units.find((u) => u.key === 'mon.bound-shadow-spirit');
const name = (t: Scene, id: number): void => { (t as unknown as { names: Record<string, number> }).names.spirit = id; };
const rounds = (t: Scene, n: number): Scene => { for (let i = 0; i < n; i++) t.round(); return t; };
/** Six Rounds of the Ritual: the Spirit stands there. */
const bound = (o: object = {}): Scene => { const t = rounds(ritual({ mode: 'pvpve', variants: ROLES6, ...o }), 6); name(t, spirit(t)!.id); return t; };
const orb = (t: Scene, key: string, by = 'A1'): Scene => t.ops(by, [{ op: 'damage', to: '$x', roll: '99', type: 'blunt', ignoreAv: true }], { x: t.obj(key).body![0] });
const bind = (t: Table): string => `ability:${R}.binding-the-spirit#act.bind@${t.id('spirit')}`;
/** Interact is with an "adjacent and visible battlefield element" (1222), and visible needs LOS (479), which the Deep Darkness gives only within a Light Source (13331). */
const lamps = (t: Scene): Scene => t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure', name: 'Lamps' }]);
const dark = (t: Scene): Scene => t.set((s) => { s.zones = s.zones.filter((z) => z.name !== 'Lamps'); });
const beside = (t: Scene, who: string): Scene => t.put(who, spirit(t)!.sq);
const steps = (t: Scene): number => Number(t.s.scen.um6Steps ?? 0);

describe('scn.undermarches-5: the board', () => {
  it('scn.undermarches-5 (13233): Party A starts farther from the Heart, the Heart at least 12" from their edge, and the Shade within 1" of it', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(P, { seed, mode: 'pvpve', size: 2, variants: ROLES });
      expect(t.gap('hs', 'A')).toBeGreaterThanOrEqual(12);
      expect(t.gap('hs', 'A')).toBeGreaterThan(t.gap('hs', 'B'));
      expect(t.gap('heart', 'shade')).toBeLessThanOrEqual(1.5);
      for (const h of ['A1', 'A2']) expect(t.gap(h, 'A')).toBe(0);
      for (const h of ['B1', 'B2']) expect(t.gap(h, 'B')).toBe(0);
      expect(t.s.groups[t.u('shade').group - 1].awake).toBe(true);
      expect(t.s.groups.filter((g) => g.x?.rnd).every((g) => !g.awake)).toBe(true);
      expect(t.s.scen.clock).toBeUndefined();
    }
  });
  it('scn.undermarches-5 (13250): Fonts scale by 10.6.9, two Chests stand, and solo play has the Swarm clock', () => {
    for (const [mode, size, fonts] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3]] as const) {
      const t = scene(P, { mode, size });
      expect(t.s.objs.filter((o) => o.kind === 'font')).toHaveLength(fonts);
      expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      if (mode === 'pve') expect(t.s.scen.clock).toBe('clock.swarm');
    }
  });
  it('scn.undermarches-5 (13258): the Passage and its alcoves are dark, and no LOS reaches an unlit point, even beside', () => {
    const t = under({ size: 2 }).put('A1', 'hs').put('A2', 'A1');
    expect(darkAt(t.s, t.u('A1').sq)).toBeGreaterThan(0);
    for (const o of t.s.objs) if (o.kind === 'font') expect(darkAt(t.s, o.sq)).toBeGreaterThan(0);
    expect(view(t.s, t.u('A1'), t.u('A2')).ok).toBe(false);
  });
});

describe('scn.undermarches-5: the Heart and the Fonts', () => {
  it('scn.undermarches-5.picking-up-the-heart-of-shadow (13289): Interact [1 AP], -1 SPI while carried, and none once set down', () => {
    const t = lamps(under({ size: 2 })).put('A1', 'heart').start('A1');
    const spi = ability(t.s, t.u('A1'), 'SPI'), ap = t.u('A1').ap;
    t.act(t.way('heart'));
    expect([t.obj('heart').held, t.u('A1').ap, ability(t.s, t.u('A1'), 'SPI')]).toEqual([t.id('A1'), ap - 1, spi - 1]);
    t.act('ability:core.bearer#act.place');
    expect([t.obj('heart').held, ability(t.s, t.u('A1'), 'SPI')]).toEqual([-1, spi]);
  });
  it('scn.undermarches-5.picking-up-the-heart-of-shadow (13289): from beside it in the dark it cannot be seen, and by a light it can', () => {
    const t = under({ size: 2 }), w = t.s.map.w, at = t.obj('heart').sq;
    t.set((s) => { s.units[t.id('A1')].sq = [at - 1, at + 1, at - w, at + w].find((q) => s.map.type[q] === 0 && s.units.every((u) => u.at !== 'in' || u.sq !== q))!; }).start('A1');
    expect(t.no(t.way('heart'))).toBe('It must be visible.');
    t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
    expect(t.no(t.way('heart'))).toBeNull();
  });
  it('scn.undermarches-5.picking-up-the-heart-of-shadow (13289): a defeated bearer drops it, and the penalty goes', () => {
    const t = lamps(under({ size: 2 })), spi = ability(t.s, t.u('A1'), 'SPI');
    t.use('A1', 'heart').end().fell('A1');
    expect([t.obj('heart').held, ability(t.s, t.u('A1'), 'SPI')]).toEqual([-1, spi]);
  });
  it('scn.undermarches-5.shadows-pull (13291): 1 ice damage to a Hero who ends an activation in the dark, and none in the light of a Font', () => {
    const t = under({ size: 2 }).put('A1', 'hs');
    const hp = t.u('A1').hp;
    t.start('A1').end();
    expect(t.u('A1').hp).toBe(hp - 1);
    expect(t.evs('damage').at(-1)).toMatchObject({ n: 1 });
    t.set((s) => { const f = s.objs.find((o) => o.kind === 'font')!; (f.x ??= {}).light = 3; }).put('A2', t.s.objs.find((o) => o.kind === 'font')!.key);
    const h2 = t.u('A2').hp;
    t.start('A2').end();
    expect(t.u('A2').hp).toBe(h2);
  });
  it('scn.undermarches-5.consecrating-fonts (13293): Interact [2 AP] and a SPI Check, and only a success lights it with 3"', () => {
    const t = lamps(under({ mode: 'pvpve', size: 1, variants: ROLES })), f = t.s.objs.find((o) => o.kind === 'font')!;
    t.put('B1', f.key).start('B1');
    const ap = t.u('B1').ap;
    t.dice([20, 2]).act(t.way(f.key, 'consecrate'));
    dark(t);
    expect([t.u('B1').ap, f.x?.lit, t.obj(f.key).x?.lit, darkAt(t.s, f.sq) > 0]).toEqual([ap - 2, undefined, undefined, true]);
    lamps(t).end().set((s) => { s.units[t.id('B1')].ap = 3; s.units[t.id('B1')].acted = false; }).dice([20, 19]).start('B1').act(t.way(f.key, 'consecrate'));
    dark(t);
    expect([t.obj(f.key).x?.lit, t.obj(f.key).x?.light, darkAt(t.s, t.obj(f.key).sq)]).toEqual([1, 3, 0]);
    expect(t.no(t.way(f.key, 'consecrate'))).toBeTruthy();
    // 3", and no farther.
    const w = t.s.map.w;
    for (let q = 0; q < t.s.map.w * t.s.map.h; q++) if (distHalf(w, q, 1, t.obj(f.key).sq, 1) > 8 && t.s.map.zones.shadow.includes(q)) expect(darkAt(t.s, q)).toBeGreaterThan(0);
  });
  it('scn.undermarches-5.consecrating-fonts (13293): not for a Hero of Party A', () => {
    const t = under({ mode: 'pvpve', size: 1, variants: ROLES }), f = t.s.objs.find((o) => o.kind === 'font')!;
    t.put('A1', f.key).start('A1');
    expect(t.no(t.way(f.key, 'consecrate'))).toBeTruthy();
  });
});

describe('scn.undermarches-5: won and lost', () => {
  it('scn.undermarches-5 (13254): solo, the Heart and half the party out is the victory, with 10 x (2 + 4 x APL) Coins', () => {
    const t = lamps(under({ size: 2 }));
    t.use('A1', 'heart').leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [60, 0] });
  });
  it('scn.undermarches-5 (13254): solo with four, one Hero out is not yet half', () => {
    const t = lamps(under({ size: 4 }));
    t.use('A1', 'heart').leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.undermarches-5 (13297): solo, lost after Round 8', () => {
    expect(under({ size: 2 }).until(9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.undermarches-5 (13295, X1): in competitive play anybody may leave by any edge, and when the Heart does, Party A wins', () => {
    const t = lamps(under({ mode: 'pvpve', size: 1, variants: ROLES }));
    const exits = (who: string) => DEF.of(t.s)!.exits!(t.s, t.u(who));
    expect([exits('A1'), exits('B1')]).toEqual([t.s.map.zones.x, t.s.map.zones.x]);
    t.use('B1', 'heart').end();
    t.fell('B1');
    t.set((s) => { const u = s.units[t.id('B1')]; u.hp = 5; u.cond = []; }).put('B1', 'B');
    t.use('A1', 'heart').leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win', coins: [60, 0] });
  });
  it('scn.undermarches-5 (13300): every Font consecrated wins for Party B, with 8 x (2 + 4 x APL) Coins', () => {
    const t = lamps(under({ mode: 'pvpve', size: 1, variants: ROLES }));
    for (const f of t.s.objs.filter((o) => o.kind === 'font')) {
      expect(t.end_).toBeNull();
      t.set((s) => { const u = s.units[t.id('B1')]; u.ap = 3; u.acted = false; u.hp = u.hpMax; });
      t.put('B1', f.key).start('B1').dice([20, 19]).act(t.way(f.key, 'consecrate')).free();
      if (!t.end_) t.end();
    }
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win', coins: [0, 48] });
  });
  it('scn.undermarches-5 (13301): with neither objective, each lit Font is worth 2 x (2 + 4 x APL) to Party B', () => {
    const t = under({ mode: 'pvpve', size: 1, variants: ROLES });
    t.set((s) => { (s.objs.find((o) => o.kind === 'font')!.x ??= {}).lit = 1; }).until(9);
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 12] });
  });
  it('scn.undermarches-5 (13304): nothing gained by either is a draw, and a defeated Party A leaves the Fonts to Party B', () => {
    expect(under({ mode: 'pvpve', size: 1, variants: ROLES }).until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    const t = under({ mode: 'pvpve', size: 1, variants: ROLES });
    t.fell('A1');
    expect(t.end_).toBeNull();
  });
});

describe('mon.guardian-shade', () => {
  it('mon.guardian-shade (13262): the statistics follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(P, { size, lvl }).u('shade'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([10, 1, 7, 3, 12, 1]);
    expect(of(4, 1)).toEqual([40, 1, 7, 3, 12, 1]);
    expect(of(2, 8)).toEqual([55, 3, 7, 7, 68, 1]);
  });
  const claw = (rows = ['GA'], x: object = {}): Table => table({ rows, who: { G: { m: 'mon.guardian-shade' }, A: { plain: [0, 0, 0, 0], hp: 60, ...x } } });
  it('mon.guardian-shade.shadow-claw (13269): 1d8 + APL/2 necrotic, and no Check without a Critical Hit', () => {
    const t = claw().dice([8, 5, 'Shadow Claw']).start('G');
    expect([t.u('A').hp, t.left]).toEqual([55, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'necrotic' });
  });
  it('mon.guardian-shade.shadow-claw (13269): a Critical Hit asks a SPI Check, and a failure brings Frightened', () => {
    const t = claw().dice([8, 8, 'Shadow Claw'], [8, 2], [20, 2]).start('G');
    expect([conds(t, 'A').includes('frightened'), t.left]).toEqual([true, 0]);
    const ok = claw().dice([8, 8, 'Shadow Claw'], [8, 2], [20, 19]).start('G');
    expect([conds(ok, 'A').includes('frightened'), ok.left]).toEqual([false, 0]);
  });
  it('mon.guardian-shade.incorporeal (13273): Resistant to attacks that are not magical', () => {
    const t = table({ rows: ['AG'], who: { G: { m: 'mon.guardian-shade' }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } });
    t.start('A').dice([8, 7], [10, 7]).act('attack:0', 'G');
    // AV 1, then half.
    expect(t.u('G').hpMax - t.u('G').hp).toBeLessThanOrEqual(3);
  });
  it('mon.guardian-shade.undead (13274): no Poisoned, Bleeding, Frightened, or Sleeping', () => {
    const t = claw();
    for (const c of ['poisoned', 'bleeding', 'frightened', 'sleeping'] as const) t.run((g) => addCond(g, g.s.units[t.id('G')], c, {}));
    expect(conds(t, 'G')).toEqual([]);
  });
  it('mon.guardian-shade.shadow-meld (13275): Hidden at the start of an activation in Deep Shadow, until it moves where a Hero in the light sees it', () => {
    const t = under({ size: 2 }).put('A1', 'A').put('A2', 'A');
    t.start('shade').end();
    expect(conds(t, 'shade')).toContain('hidden');
    // Dark Heroes see nothing: it stays.
    t.run((g) => g.fire('moveStep', { u: t.id('shade') }));
    expect(conds(t, 'shade')).toContain('hidden');
    // A Hero in the light with LOS to where it now is.
    t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]).put('A1', 'shade');
    expect(view(t.s, t.u('A1'), t.u('shade')).ok).toBe(true);
    t.run((g) => g.fire('moveStep', { u: t.id('shade') }));
    expect(conds(t, 'shade')).not.toContain('hidden');
  });
  it('mon.guardian-shade.shadow-meld (13275): an attack ends it', () => {
    const t = under({ size: 2 }).put('A1', 'A').put('A2', 'A');
    t.start('shade').end();
    expect(conds(t, 'shade')).toContain('hidden');
    t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]).put('A1', 'shade');
    t.start('shade');
    expect(t.evs('attack').length).toBeGreaterThan(0);
    expect(conds(t, 'shade')).not.toContain('hidden');
  });
  it('mon.guardian-shade.shadow-meld (13275): not while Engaged, nor in the light', () => {
    const t = under({ size: 2 }).put('A1', 'shade');
    t.start('shade').end();
    expect(conds(t, 'shade')).not.toContain('hidden');
    const l = under({ size: 2 }).ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]).put('A1', 'A').put('A2', 'A');
    l.start('shade');
    expect(conds(l, 'shade')).not.toContain('hidden');
  });
  it('mon.guardian-shade.bound-to-heart (13276): it moves no farther than 8" from the Heart, also from a bearer', () => {
    const t = under({ size: 2 });
    const far = (): number => { const u = t.u('shade'), r = reach(G2(t.s), occ(t.s), moverOf(t.s, u, 'fly'), speedOf(t.s, u, 'fly')), h = t.obj('heart'), at = h.held >= 0 ? t.s.units[h.held].sq : h.sq; let m = 0; r.cost.forEach((c, q) => { if (c >= 0) m = Math.max(m, distHalf(t.s.map.w, q, 1, at, 1)); }); return m; };
    // 5" from the Heart, with 7" of flight.
    t.set((s) => { s.units[t.id('A1')].at = 'gone'; s.units[t.id('A2')].at = 'gone'; });
    t.set((s) => { const o = s.objs.find((x) => x.key === 'heart')!, open = s.map.zones.shadow.filter((q) => { const d = distHalf(s.map.w, q, 1, o.sq, 1); return d >= 10 && d <= 14 ; }); s.units[t.id('shade')].sq = open[0]; });
    expect(far()).toBeLessThanOrEqual(16);
    // With the Heart out of play nothing holds them.
    t.set((s) => { s.objs.find((x) => x.key === 'heart')!.gone = true; });
    expect(far()).toBeGreaterThan(16);
  });
});

describe('scn.undermarches-6: the board and the Ritual', () => {
  it('scn.undermarches-6 (13306): Orbs within 2" of the Circle, the Caller in it, Group 1 Awake, and Group 2 Resting', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(R, { seed, mode: 'pvpve', size: 2 });
      for (const o of t.s.objs.filter((x) => x.kind === 'orb')) expect(t.gap(o.key, 'bc')).toBeLessThanOrEqual(2);
      expect(t.gap('caller', 'bc')).toBe(0);
      expect(t.s.groups.filter((g) => g.x?.rnd).slice(0, 2).map((g) => !!g.awake)).toEqual([true, false]);
      expect(t.s.objs.filter((o) => o.kind === 'chest')).toHaveLength(2);
      expect(darkAt(t.s, t.u('caller').sq)).toBeGreaterThan(0);
    }
  });
  it('scn.undermarches-6 (13323): the Orbs scale by 10.6.9, with HP 10 and AV 1 + APL/4', () => {
    for (const [size, n] of [[1, 1], [2, 2], [3, 3], [4, 3]] as const) {
      const t = ritual({ size }), l = t.s.objs.filter((o) => o.kind === 'orb');
      expect(l).toHaveLength(n);
      expect(l.map((o) => [t.s.units[o.body![0]].hpMax, t.s.units[o.body![0]].av])).toEqual(Array(n).fill([10, 1]));
    }
    const t = ritual({ size: 4, lvl: 8 });
    expect(t.s.units[t.s.objs.find((o) => o.kind === 'orb')!.body![0]].av).toBe(3);
  });
  it('mon.shadow-caller (13337): the statistics follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(R, { size, lvl }).u('caller'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(1, 1)).toEqual([7, 1, 5, 3, 12, 1]);
    expect(of(4, 1)).toEqual([30, 1, 5, 3, 12, 1]);
    expect(of(2, 8)).toEqual([50, 3, 5, 7, 68, 1]);
  });
  it('scn.undermarches-6.ritual-step-tracker (13333): it starts at 0 and the Ritual completes at 6', () => {
    const t = ritual({ size: 4 });
    expect(steps(t)).toBe(0);
    rounds(t, 5);
    expect([steps(t), !!spirit(t)]).toEqual([5, false]);
    t.round();
    expect([steps(t), !!spirit(t)]).toEqual([6, true]);
    expect(progress(t.s)[0]).toMatchObject({ n: 6, of: 6 });
  });
  it('scn.undermarches-6.the-ritual (13368): no Step with the Caller outside the Circle, dead, or with too few Orbs', () => {
    const out = ritual({ size: 4 }).put('caller', 'A');
    expect(steps(rounds(out, 1))).toBe(0);
    const dead = ritual({ size: 4 }).fell('caller', 'A1');
    expect(steps(rounds(dead, 1))).toBe(0);
    // Three Orbs: two must stand.
    const t = ritual({ size: 4 });
    orb(t, 'o1');
    expect(steps(rounds(t, 1))).toBe(1);
    orb(t, 'o2');
    expect(steps(rounds(t, 1))).toBe(0);
  });
  it('scn.undermarches-6.shadow-orbs (13390): a destroyed Orb takes 1 Step back, never below 0', () => {
    const t = ritual({ size: 4 });
    orb(t, 'o1');
    expect([steps(t), t.obj('o1').gone]).toEqual([0, true]);
    const u = rounds(ritual({ size: 4 }), 3);
    orb(u, 'o2');
    expect(steps(u)).toBe(2);
  });
  it('mon.shadow-caller.summon-shadow-wisp (13353): a Wisp at Step 2 and at Step 4, within 3" of the Circle, hostile to all, and only the first time', () => {
    const t = ritual({ size: 4 }), wisps = () => t.s.units.filter((u) => u.key === 'mon.shadow-wisp');
    rounds(t, 1);
    expect(wisps()).toHaveLength(0);
    rounds(t, 1);
    expect(wisps()).toHaveLength(1);
    expect(t.gap(wisps()[0].sq, 'bc')).toBeLessThanOrEqual(3);
    expect(t.s.groups[wisps()[0].group - 1].hostileToAll).toBe(true);
    orb(t, 'o1');
    expect(steps(t)).toBe(1);
    rounds(t, 1);
    expect(wisps()).toHaveLength(1);
    rounds(t, 2);
    expect([steps(t), wisps().length]).toEqual([4, 2]);
  });
  it('scn.undermarches-6.the-ritual (13370): the Bound Shadow Spirit appears in the middle of the Circle, hostile to all', () => {
    const t = bound({ size: 1 });
    const u = spirit(t)!;
    expect(t.gap(u.sq, 'bc')).toBe(0);
    expect(t.s.groups[u.group - 1].hostileToAll).toBe(true);
    expect([u.hpMax, u.av, u.lvl, u.mon!.cv, u.spd / 2]).toEqual([14, 1, 3, 0, 6]);
    rounds(t, 1);
    expect(t.s.units.filter((x) => x.key === 'mon.bound-shadow-spirit')).toHaveLength(1);
  });
  it('mon.bound-shadow-spirit (13372): 10 + 4 x APL HP, and LVL APL + 2', () => {
    const t = bound({ size: 1, lvl: 5 });
    expect([spirit(t)!.hpMax, spirit(t)!.lvl]).toEqual([30, 7]);
  });
});

describe('scn.undermarches-6: the Monsters', () => {
  const lit = (o: object = {}): Scene => ritual(o).ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
  it('mon.shadow-caller.channel-ritual (13345): inside the Circle with the Orbs, one Shadow Bolt at the Primary Target without moving', () => {
    const t = lit({ size: 1 }).put('A1', 'o1'), at = t.u('caller').sq;
    t.start('caller');
    expect(t.u('caller').sq).toBe(at);
    expect(t.evs('attack').filter((e) => JSON.stringify(e).includes('shadow-bolt'))).toHaveLength(1);
    expect(t.evs('attack')).toHaveLength(1);
  });
  it('mon.shadow-caller.channel-ritual (13345): without half of the Orbs they act by the normal script', () => {
    const t = lit({ size: 4 });
    for (const k of ['o1', 'o2']) orb(t, k);
    t.put('A1', 'caller').start('caller');
    expect(t.evs('ai')[0]).toMatchObject({ by: 'engaged', skip: [expect.objectContaining({ id: 'mon.shadow-caller.channel-ritual' })] });
    expect(t.evs('attack')[0]).toMatchObject({ ent: 'mon.shadow-caller.ritual-dagger' });
  });
  const two = (m: string, x: object = {}): Table => table({ rows: ['GA'], who: { G: { m }, A: { plain: [0, 0, 0, 0], hp: 60, ...x } } });
  it('mon.shadow-caller.ritual-dagger (13348): 1d4 + APL/2 piercing', () => {
    const t = two('mon.shadow-caller').dice([4, 3, 'Ritual Dagger']).start('G');
    expect(t.u('A').hp).toBe(57);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('mon.shadow-caller.shadow-bolt (13349): 1d8 + APL/2 necrotic, at Range 10"', () => {
    const t = table({ rows: ['G.........A'], who: { G: { m: 'mon.shadow-caller' }, A: { plain: [0, 0, 0, 0], hp: 60 } } });
    t.dice([8, 6, 'Shadow Bolt']).start('G');
    expect(t.u('A').hp).toBe(54);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'necrotic' });
  });
  const shoot = (t: Scene): void => { t.set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; }).start('A1'); };
  it('mon.shadow-caller.umbral-defence (13355): a ranged attack rolls its base dice with Disadvantage beside an intact Orb, and not away from one', () => {
    const bow = { rec: { A1: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' as const }] } } };
    const run = (near: boolean): string => {
      const t = ritual({ size: 1, ...bow }).ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
      t.put('caller', near ? 'o1' : 'A').put('A1', 'caller');
      t.set((s) => { const u = s.units[t.id('A1')], c = s.units[t.id('caller')]; u.sq = s.map.type.findIndex((ty, q) => ty === 0 && distHalf(s.map.w, q, 1, c.sq, 1) === 8 && view(s, { ...u, sq: q }, c).ok); });
      shoot(t);
      t.act('attack:0', 'caller');
      return (t.evs('damage.roll')[0] as unknown as { dis: string[] }).dis.join();
    };
    expect([run(true), run(false)]).toEqual(['Umbral Defence', '']);
  });
  it('mon.shadow-caller.umbral-defence (13355): the base dice of a damaging Power too, and not away from an Orb', () => {
    const run = (near: boolean): string => {
      const t = ritual({ size: 1, rec: { A1: { powers: ['pow.arcane.arcane-salvo'] } } }).ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
      t.put('caller', near ? 'o1' : 'A').put('A1', 'caller').set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.nrg = 20; }).start('A1');
      t.dice([20, 15], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2]).say('+').act('power:pow.arcane.arcane-salvo', 'caller', 'caller', 'caller');
      return JSON.stringify(t.evs('damage.roll')).includes('Umbral Defence') ? 'yes' : 'no';
    };
    expect([run(true), run(false)]).toEqual(['yes', 'no']);
  });
  it('mon.shadow-wisp (13354): HP 5, AV 0, SPD 6", Small, LVL 1, and CV 1c', () => {
    const t = two('mon.shadow-wisp'), u = t.u('G');
    expect([u.hpMax, u.av, u.spd / 2, u.sz, u.lvl, u.mon!.cv]).toEqual([5, 0, 6, 0, 1, 1]);
  });
  it('mon.shadow-wisp.chilling-touch (13354): 1d4 necrotic', () => {
    const t = two('mon.shadow-wisp').dice([4, 3, 'Chilling Touch']).start('G');
    expect(t.u('A').hp).toBe(57);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'necrotic' });
  });
  it('mon.shadow-wisp.small (13354): Size Small', () => {
    expect(two('mon.shadow-wisp').u('G').sz).toBe(0);
  });
  it('mon.shadow-wisp.incorporeal (13354): half from an attack that is not magical', () => {
    const t = table({ rows: ['AG'], who: { G: { m: 'mon.shadow-wisp' }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } });
    t.start('A').dice([8, 6], [10, 6]).act('attack:0', 'G');
    expect(t.u('G').hp).toBe(2);
  });
  it('mon.shadow-wisp.darkvision (13354): they see 9" into the dark, and no farther', () => {
    const t = table({ rows: ['G........A.........B'], who: { G: { m: 'mon.shadow-wisp' }, A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 0, 0] } } });
    t.set((s) => { s.map.dark = true; });
    expect([view(t.s, t.u('G'), t.u('A')).cover, view(t.s, t.u('G'), t.u('B')).cover]).toEqual([false, true]);
  });
  it('mon.bound-shadow-spirit.umbral-rend (13383): 1d10 + APL/2 necrotic', () => {
    const t = two('mon.bound-shadow-spirit').dice([10, 7, 'Umbral Rend']).start('G');
    expect(t.u('A').hp).toBe(53);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'necrotic' });
  });
  it('mon.bound-shadow-spirit.incorporeal (13387): half from an attack that is not magical', () => {
    const t = table({ rows: ['AG'], who: { G: { m: 'mon.bound-shadow-spirit' }, A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } });
    const hp = t.u('G').hp;
    // 7, less AV 1, halved: 3.
    t.start('A').dice([8, 7], [10, 7]).act('attack:0', 'G');
    expect(hp - t.u('G').hp).toBe(3);
  });
  it('mon.bound-shadow-spirit.undead (13388): undead', () => {
    expect(two('mon.bound-shadow-spirit').u('G').tags).toContain('undead');
  });
  it('mon.bound-shadow-spirit.target-priority (13380): whoever failed to bind them most recently this Round, else the nearest', () => {
    // Nobody Engaged: A1 stands nearest, B1 and B2 farther off, all in the light.
    const off = (t: Scene, who: string, inches: number): void => { t.set((s) => { const u = s.units[t.id(who)], m = s.units[t.id('spirit')]; u.sq = s.map.type.findIndex((ty, q) => ty === 0 && distHalf(s.map.w, q, 1, m.sq, 1) === inches * 2 && view(s, m, { ...u, sq: q }).ok && s.units.every((x) => x.at !== 'in' || x.sq !== q)); }); };
    const go = (fail: string[], roundAfter = false): string => {
      const t = bound({ size: 2 }).ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
      t.set((s) => { for (const u of s.units) if (u.kind === 'monster' && u.key !== 'mon.bound-shadow-spirit') u.at = 'gone'; });
      for (const who of fail) { beside(t, who).set((s) => { s.units[t.id(who)].ap = 3; }).start(who).dice([20, 2], [6, 1]).act(bind(t)).free().end(); off(t, who, 8); }
      off(t, 'A1', 3); off(t, 'A2', 5); off(t, 'B1', 4); off(t, 'B2', 6);
      if (roundAfter) t.round();
      t.start('spirit');
      const p = t.u('spirit').mon!.primary;
      return ['A1', 'A2', 'B1', 'B2'].find((k) => t.id(k) === p) ?? '';
    };
    expect(go([])).toBe('A1');
    expect(go(['B1', 'B2'])).toBe('B2');
    expect(go(['B2', 'B1'])).toBe('B1');
    expect(go(['B1'], true)).toBe('A1');
  });
});

describe('scn.undermarches-6: binding, winning, and losing', () => {
  it('scn.undermarches-6.binding-the-spirit (13392): Interact [3 AP] and a SPI Check, and a failure costs 1d6 psychic', () => {
    const t = lamps(bound({ size: 1 }));
    beside(t, 'B1').set((s) => { s.units[t.id('B1')].ap = 3; }).start('B1');
    const hp = t.u('B1').hp;
    t.dice([20, 2], [6, 4]).act(bind(t));
    expect([hp - t.u('B1').hp, t.u('B1').ap, spirit(t)!.at, t.end_]).toEqual([4, 0, 'in', null]);
  });
  it('scn.undermarches-6.binding-the-spirit (13394): a success removes them, Party B wins 8 x (2 + 4 x APL), and the Hero bears the Shadow Brand', () => {
    const t = lamps(bound({ size: 1 }));
    beside(t, 'A1').start('A1');
    expect(t.no(bind(t))).toBeTruthy();
    t.end();
    beside(t, 'B1').set((s) => { s.units[t.id('B1')].ap = 3; }).start('B1').dice([20, 19]).act(bind(t));
    expect(spirit(t)!.at).toBe('gone');
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
    expect(t.j.worth(1, 'primary')).toBe(48);
    expect(t.s.scen.lasting).toEqual([expect.objectContaining({ side: 1, u: t.id('B1'), name: 'Shadow Brand', boon: 'fx.scn-undermarches-3.shadow-brand' })]);
  });
  it('scn.undermarches-6.binding-the-spirit (13396): the Brand places one allied Spectre at the start of a later adventure, with 2 AP and no AI, gone after Round 2', () => {
    const t = table({ rows: ['A....', '.....'], who: { A: { plain: [0, 0, 0, 0], rules: ['fx.scn-undermarches-3.shadow-brand'] } } });
    t.say('yes');
    t.run((g) => g.fire('battleStart', { u: -1 }));
    if (t.ask) t.answer(t.ask.options[0].id);
    const x = t.s.units.find((u) => u.key === 'mon.spectre')!;
    expect([x.kind, x.side, x.apMax, x.hpMax, x.av, x.mon, x.spd / 2, x.sz]).toEqual(['summon', t.u('A').side, 2, 18, 0, null, 4, 1]);
    expect(x.nat.length).toBeGreaterThan(0);
    t.round();
    expect(x.at === 'in' || t.s.units[x.id].at === 'in').toBe(true);
    t.round();
    expect(t.s.units[x.id].at).not.toBe('in');
    t.run((g) => g.fire('battleStart', { u: -1 }));
    expect(t.s.units.filter((u) => u.key === 'mon.spectre')).toHaveLength(1);
  });
  it('scn.undermarches-6 (13327): solo, the Caller, a majority of the Orbs, and half the party out, with 8 x (2 + 4 x APL)', () => {
    const t = ritual({ size: 2 });
    t.fell('caller', 'A1');
    orb(t, 'o1');
    expect(t.end_).toBeNull();
    orb(t, 'o2');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(t.j.worth(0, 'primary')).toBe(48);
  });
  it('scn.undermarches-6 (13327): solo, lost after Round 8', () => {
    expect(ritual({ size: 2 }).until(9).end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('scn.undermarches-6 (13403): in competitive play the Caller and two of three Orbs win for the Disruptors at once, and one Orb is no majority', () => {
    const t = ritual({ mode: 'pvpve', size: 1, variants: ROLES6 });
    t.fell('caller', 'A1');
    orb(t, 'o1');
    expect(t.end_).toBeNull();
    orb(t, 'o2');
    expect(t.judge().end_).toMatchObject({ winner: 0, grade: 'win' });
    expect(t.j.worth(0, 'primary')).toBe(48);
  });
  it('scn.undermarches-6 (13405): an unclaimed Spirit pays 4 x (2 + 4 x APL) to whoever hurt them most, and nobody on a tie', () => {
    const t = bound({ size: 1 });
    t.hurt('spirit', 'A1', 5).hurt('spirit', 'B1', 3).until(9);
    expect([t.j.worth(0), t.j.worth(1), t.end_!.winner]).toEqual([24, 0, 0]);
    const e = bound({ size: 1 });
    e.hurt('spirit', 'A1', 3).hurt('spirit', 'B1', 3).until(9);
    expect([e.j.worth(0), e.j.worth(1), e.end_!.winner]).toEqual([0, 0, -1]);
  });
  it('scn.undermarches-6 (13408): the Tiebreaker is damage to the Spirit, or else Monster CV', () => {
    const t = bound({ size: 1 }), def = DEF.of(t.s)!;
    t.hurt('spirit', 'B1', 2);
    expect([def.judge.tie(new J(t.s, def), 0), def.judge.tie(new J(t.s, def), 1)]).toEqual([0, 2]);
    const n = ritual({ mode: 'pvpve', size: 1, variants: ROLES6 });
    n.fell('caller', 'B1');
    expect(def.judge.tie(n.j, 1)).toBe(12);
    expect(def.judge.tie(n.j, 0)).toBe(0);
  });
  it('scn.undermarches-6 (13399): no way out in competitive play, and any edge in solo play', () => {
    const t = ritual({ mode: 'pvpve', size: 1 });
    expect(DEF.of(t.s)!.exits!(t.s, t.u('A1'))).toBeNull();
    const s = ritual({ size: 1 });
    expect(DEF.of(s.s)!.exits!(s.s, s.u('A1'))!.length).toBeGreaterThan(0);
  });
});

describe('the rival', () => {
  it('scn.undermarches-5 (13239): carry the Heart, then leave with it, while Party B lights the Fonts', () => {
    const t = lamps(under({ mode: 'pvpve', size: 1, variants: ROLES })), goals = (side: 0 | 1) => DEF.of(t.s)!.goals!(t.j, side);
    expect(goals(0)).toContainEqual(expect.objectContaining({ k: 'carry', obj: t.obj('heart').id }));
    expect(goals(1).filter((g) => g.k === 'use').length).toBeGreaterThanOrEqual(3);
    t.put('A1', 'heart').use('A1', 'heart');
    expect(goals(0)).toContainEqual(expect.objectContaining({ k: 'exit', who: t.id('A1') }));
    expect(goals(1)).toContainEqual(expect.objectContaining({ k: 'deny', u: t.id('A1') }));
    t.set((s) => { (s.objs.find((o) => o.kind === 'font')!.x ??= {}).lit = 1; });
    expect(progress(t.s)[0]).toMatchObject({ n: 1, of: 3 });
  });
  it('scn.undermarches-6 (13312): the Disruptors go for the Caller and the Orbs, and the Usurpers guard the Caller, then stand by the Spirit', () => {
    const t = ritual({ mode: 'pvpve', size: 1, variants: ROLES6 }), goals = (side: 0 | 1) => DEF.of(t.s)!.goals!(t.j, side);
    expect(goals(0).filter((g) => g.k === 'kill')).toHaveLength(4);
    expect(goals(1)).toContainEqual(expect.objectContaining({ k: 'guard', sq: t.u('caller').sq }));
    rounds(t, 6);
    expect(goals(1)).toContainEqual(expect.objectContaining({ k: 'hold', sq: spirit(t)!.sq }));
  });
});

everySize(P);
everySize(R);
