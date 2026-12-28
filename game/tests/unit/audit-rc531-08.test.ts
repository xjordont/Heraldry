// RC531 audit, job 08: core rules of 2.1 to 2.7, Ashlands Secondary Objectives, the Pale City Magistrate, and Spectral Chains, each where its text
// changed from RC529. Every expected result is worked out by hand from the RC531 line in the test's name.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { C, table, type Table, type Who } from '../kit.ts';
import { buildOcc, isFree, markerBlocks } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { dirChoices } from '../../src/engine/target.ts';
import { addCond, endCond, speed } from '../../src/engine/unit.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { Ev, Obj, RuleSpec, State } from '../../src/engine/types.ts';

beforeAll(async () => { await load('heroes', 'arcane-1', 'scn-ashlands-1', 'sec-ashlands', 'monsters-15', 'scn-pale-city-2'); });

const FX = 'fx.audit-rc531-08.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${FX}${name}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const item = (e: string, slot?: 'main' | 'off' | 'both') => ({ e, q: 1, ...(slot ? { slot } : {}) });
const H = (more: Partial<Who> = {}): Who => ({ plain: [3, 2, 0, 0], rec: { items: [item('wpn.longsword')] }, ...more });
const T = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const lastRoll = (t: Table): Ev => t.evs('damage.roll').at(-1)!;

/* ------------------------------------------------ 2.1 and 2.1.2 */

describe('2.1 and 2.1.2', () => {
  it('rule.2-1 (477): what stands on the battlefield and on each Hero record is open: the other side sees HP, AP, conditions, scores, and items', () => {
    const t = T(['A.B'], { A: H({ hp: 13, cond: { prone: true } }), B: H({ side: 1 }) });
    const v = viewFor(t.s, 1), a = v.units[t.id('A')], o = t.u('A');
    expect([a.hp, a.ap, a.cond.map((c) => c.c), a.ab, a.items.map((i) => [i.e, i.slot])]).toEqual([o.hp, o.ap, ['prone'], o.ab, o.items.map((i) => [i.e, i.slot])]);
  });
  it('rule.2-1-2 (504): of two same-named limits, the one that restricts more applies, in either order', () => {
    // Speed limited to 3" and to 2" under one name: 2" holds, whichever came first, as it does alone.
    const three = rule('Mire', { mods: [{ q: 'speedMax', v: 3 }] }), two = rule('Mire', { mods: [{ q: 'speedMax', v: 2 }] });
    const go = (...rules: string[]): number => { const t = T(['A'], { A: H({ rules }) }); return speed(t.s, t.u('A')); };
    expect(go(two)).toBeLessThan(go(three));
    expect([go(three, two), go(two, three)]).toEqual([go(two), go(two)]);
  });
});

/* ------------------------------------------------ 2.6 */

describe('2.6', () => {
  it('rule.2-6 (608): a marker blocks its square, and a placed light, a dropped item, or a marker whose rule lets it be entered does not', () => {
    const at = (o: Partial<Obj>): Obj => ({ id: 0, key: 'm', name: 'm', kind: 'objective', sq: 3, z: 0, held: -1, ...o }) as Obj;
    // A dropped item is laid with `pass` (the Drop action), and a light with its own kind.
    expect([markerBlocks(at({})), markerBlocks(at({ kind: 'light' })), markerBlocks(at({ kind: 'item', x: { pass: true } as never })), markerBlocks(at({ held: 0 }))]).toEqual([true, false, false, false]);
    const t = T(['A......'], { A: H() }).set((s) => { s.objs.push(at({ id: s.objs.length })); });
    expect(isFree(t.s.map.w, buildOcc(t.s), 3, 1)).toBe(false);
  });
  it('rule.2-6.size-and-footprints (635): with no floor between them, two at different heights on one square overlap', () => {
    // The map has one surface on each square, so nothing solid stands between a flier and whoever is under them.
    const t = T(['A.B'], { A: H(), B: H({ side: 1 }) }).set((s) => { s.units[1].z = 6; });
    const o = buildOcc(t.s);
    expect([isFree(t.s.map.w, o, t.u('B').sq, 1, t.id('A')), isFree(t.s.map.w, o, t.sq(1, 0), 1, t.id('A'))]).toEqual([false, true]);
  });
  it('rule.2-6.small (639): a War Maul already held when its Hero becomes Small stays held, and attacks', () => {
    // The War Maul is Heavy and needs STR 4 (3643). A becomes Small with it in both hands.
    const t = T(['AB'], { A: H({ plain: [5, 2, 0, 0], rec: { items: [item('wpn.war-maul', 'both')] } }), B: H({ side: 1, hp: 40 }) }).set((s) => { s.units[0].sz = 0; });
    expect(t.u('A').items.find((i) => i.e === 'wpn.war-maul')?.slot).toBe('both');
    t.start('A');
    expect(t.no('attack:0', 'B')).toBeNull();
    t.free().act('attack:0', 'B');
    expect(t.evs('attack').length).toBe(1);
  });
  it('rule.2-6-1 (658): a mover stopped inside the space of a Large enemy ends on the last legal position of the path', () => {
    // The Cinder Imp (Small) passes the Ogre on (2, 0) to (3, 1). B on (1, 1) has it in reach until it leaves column 2, inside the Ogre's space,
    // and a damaging Reflex Attack makes it Immobilized there. (2, 0) is no place to end, so it stands on (1, 0), the last legal square it passed.
    const snare = rule('Audit Snare', { on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] });
    const t = put(T(['S.........', '.B........'], { S: { m: 'mon.summon.cinder-imp', side: 0, hp: 60 }, B: H({ side: 1, rules: [snare] }), X: { m: 'mon.ogre' } }), 'X', 2, 0);
    t.start('S').say('react.reflex').free().move(5, 0);
    expect(t.u('S').cond.some((c) => c.c === 'immobilized')).toBe(true);
    expect(xy(t, 'S')).toEqual([1, 0]);
  });
});

/* ------------------------------------------------ 2.7.3 */

describe('2.7.3', () => {
  it('rule.2-7-3 (768): what hinders a shared roll applies if it holds for any target: a Sweep at two, Frightened of one of them', () => {
    // 3595: a Sweep has Disadvantage. Frightened gives Disadvantage on attacks against its source; here it holds for W alone, and still counts.
    const go = (afraid: boolean): string[] => {
      const t = T(['A.W', '..X'], { A: H({ rec: { items: [item('wpn.glaive')] } }), W: { m: 'mon.dire-wolf' }, X: { m: 'mon.dire-wolf' } });
      if (afraid) t.run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', { of: t.id('W'), by: t.id('W'), until: { t: 'roundEnd', r: t.s.round } }); });
      t.start('A').free().act('attack:0', ['W', 'X'], { opts: ['sweep'] });
      return lastRoll(t).dis as string[];
    };
    expect(go(false)).not.toContain('Frightened');
    expect(go(true)).toContain('Frightened');
  });
});

/* ------------------------------------------------ Pale City: the Magistrate and Spectral Chains */

describe('the Pale Court Magistrate', () => {
  it('mon.pale-court-magistrate (13666): Speed 7", which is a Fly 7"', () => {
    const t = T(['A..M'], { A: H(), M: { m: 'mon.pale-court-magistrate' } });
    expect(speed(t.s, t.u('M'), 'fly')).toBe(speed(t.s, t.u('M'), 'walk'));
    expect(speed(t.s, t.u('M'), 'fly')).toBe(t.u('M').spd);
  });
  it('mon.pale-court-magistrate.spectral-chains (13672): the 1d4 ice comes only while Immobilized this way: whatever ends it ends the chains', () => {
    const t = T(['A..'], { A: H({ hp: 20, rules: ['fx.scn-pale-city-2.chains'] }) });
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'immobilized', { until: { t: 'adventure' } }); });
    t.dice([4, 3]).start('A');
    expect(20 - t.u('A').hp).toBe(3);
    t.end().round().run((g) => { endCond(g, g.s.units[t.id('A')], 'immobilized', { explicit: true }); });
    t.dice().start('A');
    expect([20 - t.u('A').hp, t.u('A').rules.some((r) => r.r === 'fx.scn-pale-city-2.chains'), t.left]).toEqual([3, false, 0]);
  });
});

/* ------------------------------------------------ Ashlands Secondary Objectives */

const ID = (k: string): string => `sec.ashlands.${k}`, AFX = (k: string): string => `fx.sec-ashlands.${k}`;
const go = (k: string, o: Parameters<typeof scene>[1] = {}): Scene => scene('scn.ashlands-1', { size: 2, sec: ID(k), ...o }).clear(true);
const lost = (t: Scene, who: string): number => t.u(who).hpMax - t.u(who).hp;
const free = (t: Scene, q: number, z: number): boolean => q >= 0 && q < t.s.map.w * t.s.map.h && t.s.map.type[q] === 0 && t.s.map.elev[q] === z && !t.s.units.some((u) => u.at === 'in' && u.sq === q) && !t.s.objs.some((o) => !o.gone && o.sq === q);
const standAt = (t: Scene, who: string, q: number): Scene => t.set((s: State) => { const u = s.units[t.id(who)]; u.at = 'in'; u.sq = q; u.z = s.map.elev[q]; });

describe('Ashlands', () => {
  it('sec.ashlands.prophetic-mural-fragment (11443): it cannot redirect an Area of Effect: a Cone of Burning Hands at the Hero is not turned', () => {
    const BH = 'pow.arcane.burning-hands';
    let seen = 0;
    for (let tries = 0; tries < 12 && !seen; tries++) {
      const t = go('prophetic-mural-fragment', { mode: 'pvpve', rec: { B1: { powers: [BH], items: [] } } });
      t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: AFX('prophecy') }]);
      const w = t.s.map.w, open = (q: number) => [-1, 0, 1, 2, 3].every((x) => [0, 1, 2].every((y) => free(t, q + x + y * w, t.s.map.elev[q])));
      const q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => i % w > 0 && i % w < w - 4 && open(i))!;
      standAt(t, 'A1', q); standAt(t, 'A2', q + 2 * w); standAt(t, 'B1', q + 2);
      t.set((s) => { for (const u of s.units) { u.hp = u.hpMax = 60; u.nrg = 20; } });
      // The Cone runs West from B1 through the square between them: A1 stands 2" away, inside it.
      const d = q + 1;
      expect(dirChoices(t.s, q + 2, { cone: 3 })).toContain(d);
      for (let k = 0; k < tries; k++) t.run((g) => { g.d(20, 'x'); });
      t.free().say('Prophecy').start('B1');
      try { t.act(`power:${BH}`, { at: [(q + 2) % w, Math.floor((q + 2) / w)], dir: d }); } catch { continue; }
      if (lost(t, 'A1') === 0) continue;
      seen++;
      expect(t.asked.some((a) => a.options.some((o) => /Prophecy/.test(o.label)))).toBe(false);
      expect(t.ev.filter((e) => e.t === 'note' && (e as { k?: string }).k === 'redirect').length).toBe(0);
    }
    expect(seen).toBe(1);
  });
  it('sec.ashlands.sudden-sand-burial (11534): solo, the sand takes a Hero above 0 HP: never one who is Knocked Out', () => {
    // A1 is Knocked Out, so A2 is the only Hero the sand can take: a failed DEX Check (2) and 3 of 1d4 blunt fall on A2.
    const t = go('sudden-sand-burial', { rec: { A2: { items: [] } } });
    t.set((s) => { s.units[t.id('A1')].hp = 0; s.round = 3; }).run((g) => { addCond(g, g.s.units[t.id('A1')], 'knockedOut', {}); });
    t.dice([20, 2], [4, 3]).fire('roundStart');
    const buried = t.s.units.filter((u) => u.rules.some((r) => r.r === ID('sudden-sand-burial'))).map((u) => u.id);
    expect([buried, lost(t, 'A2'), t.left]).toEqual([[t.id('A2')], 3, 0]);
  });
  it('sec.ashlands.sudden-sand-burial (11534): in competitive play the choice offers no Hero at 0 HP, of either party', () => {
    const t = go('sudden-sand-burial', { mode: 'pvpve', seed: 3 });
    const ko = [t.id('A1'), t.id('B1')];
    t.set((s) => { for (const k of ko) s.units[k].hp = 0; s.round = 3; }).run((g) => { for (const k of ko) addCond(g, g.s.units[k], 'knockedOut', {}); });
    t.free().fire('roundStart');
    // One Hero is left standing in each party, so the sand takes those two, and each makes the DEX Check.
    const checks = t.evs('check').map((e) => (e as { u: number }).u);
    expect([...new Set(checks)].sort()).toEqual([t.id('A2'), t.id('B2')].sort());
  });
});
