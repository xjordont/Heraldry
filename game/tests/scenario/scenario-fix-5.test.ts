// What a fifth look at the 36 scenarios found: a Pressure Clock that woke a statue, Monsters that took scenario objects for enemies, a doubled article,
// a panel between rivals that did not say how the Hoard is looted, and a mover who stopped where they no longer were.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { on, view } from '../../src/engine/space.ts';
import type { Ev, Op, State } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log, the } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); await load(); });
const end = (t: Scene, round: number): Scene => t.set((s) => { s.round = round; }).fire('roundEnd') as Scene;
const colossus = (t: Scene) => t.s.groups[t.u('colossus').group - 1];
const clocks = (t: Scene) => t.evs('clock') as unknown as { group: number; k: string }[];
const told = (evs: Ev[], s: State): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of evs) l.add(e, s); return l.lines.map((x) => x.text); };

describe('the Swarm clock and the inert Cursed Colossus (14126, 14794, R-340)', () => {
  const five = (o: SceneOpts = {}): Scene => scene('scn.sun-drowned-5', { size: 2, ...o });
  it('wakes a Resting Group of Monsters on every board, and never the statue', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const t = end(five({ seed }).free() as Scene, 3), c = clocks(t);
      expect(c, `seed ${seed}`).toHaveLength(1);
      expect([c[0].k, c[0].group === t.u('colossus').group, colossus(t).awake, t.u('colossus').still], `seed ${seed}`).toEqual(['wakes', false, false, 1]);
    }
  });
  it('alone on the board it takes no advance of the clock, and with no other Group left the Swarm is beaten (Q21)', () => {
    const t = end(five().clear() as Scene, 3);
    expect([clocks(t).length, t.evs('wake').length, colossus(t).awake, t.end_]).toEqual([0, 0, false, null]);
    end(t, 8).judge();
    expect([colossus(t).awake, t.evs('wake').length]).toEqual([false, 0]);
    expect(t.end_).toBeNull();
  });
  it('animated by its own rule, its Group is Awake, and the clock gives it the bonus', () => {
    const t = five().clear() as Scene;
    t.hurt(t.obj('statue').body![0] as never, 'A1', 15);
    expect([t.u('colossus').still, colossus(t).awake]).toEqual([undefined, true]);
    end(t, 3);
    expect(clocks(t)).toMatchObject([{ k: 'bonus', group: t.u('colossus').group }]);
  });
  it('no other rule that wakes Resting Groups wakes the statue', () => {
    const t = five().clear() as Scene;
    t.ops('A1', [{ op: 'wake', who: 'all' }, { op: 'wake', who: 'nearest', at: 'self' }] as Op[]);
    expect([t.evs('wake').length, colossus(t).awake]).toEqual([0, false]);
  });
  it('the panel counts only the Groups that the clock counts', () => {
    const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.sun-drowned-5', mode: 'pve', size: 2, variants: ['auto-setup'] }), s = begin(plan).state;
    expect(s.units.some((u) => u.key === 'mon.cursed-colossus' && u.still)).toBe(true);
    expect(briefing(db, s, plan, []).clock!.of).toBe(s.groups.filter((g) => g.units.some((i) => s.units[i].at === 'in' && !s.units[i].still)).length);
  });
});

describe('no scenario object is the enemy of a Monster (7612, 15883, R-341)', () => {
  const foe = (t: Scene): number => t.s.units.find((u) => u.mon && u.kind === 'monster' && on(u) && !u.still)!.id;
  const gap = (t: Scene): number => distHalf(t.s.map.w, t.s.units[foe(t)].sq, t.s.units[foe(t)].sz, t.u('A1').sq, 1);
  /** One Monster beside or near an object with HP, and A1 farther off but in sight, or nobody in sight. */
  const staged = (id: string, key: string, mon: string, hero: boolean): Scene => {
    const t = scene(id, { size: 1 }).clear(true) as Scene, w = t.s.map.w, near = t.cells(key)[0];
    t.put('A1', 0).ops('', [{ op: 'arrive', units: [{ m: mon }], at: `obj:${key}`, key: 'foe' }] as unknown as Op[]);
    const m = t.s.units.find((u) => u.mon?.m === mon && on(u))!;
    if (!m) throw new Error(JSON.stringify([t.s.units.filter((u) => u.kind === 'monster' && u.at !== 'gone').map((u) => [u.name, u.at, u.mon?.m]), t.ev.slice(-6)]));
    // R-224 (13331): no Monster sees a Hero without a light in the Deep Darkness, whatever its Darkvision, so that is lifted here.
    t.set((s) => { s.zones = s.zones.filter((z) => z.name !== 'Deep Darkness'); });
    if (hero) {
      // The nearest square from 3.5" to 5.5" away, in sight, with the object nearer to the Monster than the Hero.
      const spot = Array.from({ length: w * t.s.map.h }, (_, q) => q).filter((q) => { const d = distHalf(w, q, 1, m.sq, m.sz); return d >= 7 && d <= 11 && distHalf(w, near, 1, m.sq, m.sz) < d; });
      for (const q of spot) { t.put('A1', q); if (t.u('A1').sq === q && view(t.s, t.s.units[foe(t)], t.u('A1'), 12, true).ok) return t; }
      throw new Error('no square in sight');
    }
    t.set((s) => { s.units[t.id('A1')].at = 'reserve'; });
    return t;
  };
  const act = (t: Scene): Scene => { t.set((s) => { const u = s.units[foe(t)]; s.groups[u.group - 1].awake = true; u.acted = false; }).free().start(foe(t)); return t; };
  const CASES: [string, string, string, string][] = [
    ['scn.ashlands-6', 'bp2', 'mon.stone-sentinel', 'Guard Post (8405)'],
    ['scn.sun-drowned-6', 'gs1', 'mon.medusa', 'Petrifying Gaze'],
    ['scn.sun-drowned-6', 'gs1', 'mon.skeletal-beast', 'Run Down (9519)'],
    ['scn.undermarches-6', 'o1', 'mon.vault-ooze', 'Creep and Engulf'],
    ['scn.pale-city-2', 'rc1', 'mon.fallen-paladin', "Oathbreaker's Charge"],
  ];
  const things = (t: Scene): Set<number> => new Set(t.s.units.filter((u) => u.still || u.kind === 'thing').map((u) => u.id));
  const named = (t: Scene): number[] => t.ev.flatMap((e) => { const x = e as unknown as Record<string, unknown>; return ['tgt', 'to', 't2', 'tg', 'targets'].flatMap((k) => (Array.isArray(x[k]) ? x[k] as number[] : typeof x[k] === 'number' && k !== 'to' ? [x[k] as number] : [])); });
  for (const [id, key, mon, step] of CASES) {
    it(`${id}: ${step} turns to the Hero in sight, though the object is nearer`, () => {
      const t = staged(id, key, mon, true), was = gap(t);
      t.ev = [];
      act(t);
      const text = told(t.ev, t.s).join('\n'), o = t.s.units.find((u) => things(t).has(u.id))!.name;
      // The slow Vault Ooze does not reach them yet, and comes closer.
      if (!text.includes(t.u('A1').name)) expect(gap(t)).toBeLessThan(was);
      expect(text).not.toMatch(new RegExp(`\\bon ${o}`));
      expect(named(t).filter((x) => things(t).has(x))).toEqual([]);
    });
    it(`${id}: ${step} is not used when only the object is there`, () => {
      const t = staged(id, key, mon, false);
      t.ev = [];
      act(t);
      const text = told(t.ev, t.s).join('\n'), o = t.s.units.find((u) => things(t).has(u.id))!.name;
      expect(text).not.toMatch(new RegExp(`\\bon ${o}`));
      expect(named(t).filter((x) => things(t).has(x))).toEqual([]);
    });
  }
});

describe('the log', () => {
  it('writes one article before a name that has its own', () => {
    expect(['the Lost Satchel', 'The Bell', "Kest's Reliquary", 'Star Lens'].map(the)).toEqual(['the Lost Satchel', 'the Bell', "Kest's Reliquary", 'the Star Lens']);
    const t = scene('scn.greenmark-1', { size: 2, sec: 'sec.greenmark.entangling-bramble-patch' }).clear(true) as Scene;
    t.ev = [];
    t.free().use('A1', 'lostsatchel');
    const text = told(t.ev, t.s).join('\n');
    expect(text).toMatch(/\*\*Interact\*\*/);
    expect(text).not.toMatch(/\bthe the\b/i);
  });
  it('tells the way of whoever falls on it before their fall, and does not say that they stop', () => {
    const t = scene('scn.mire-4', { size: 1 }), m = t.s.units.find((u) => u.kind === 'monster' && on(u))!, ev = (e: object): Ev => e as unknown as Ev;
    const way = [ev({ t: 'move.start', u: m.id, mode: 'walk' }), ev({ t: 'step', u: m.id, cost: 4, sq: m.sq + 2 })], stop = ev({ t: 'move.end', u: m.id, sq: m.sq + 2, from: m.sq, why: 'gone' });
    for (const [k, says] of [['defeat', /is defeated/], ['ko', /Knocked Out/], ['death', /dies|removed/]] as const) {
      const l = told([...way, ev({ t: k, u: m.id }), stop], t.s);
      expect(l.join(' '), k).toMatch(/^\S.* moves 2" to [A-Z]+\d+\. .+\.$/);
      expect(l.join(' '), k).toMatch(says);
      expect(l.join(' '), k).not.toMatch(/stop there|no longer there/);
    }
    // Whoever is taken off the board in another way is told to have moved, and no more.
    expect(told([...way, stop], t.s)).toEqual([expect.stringMatching(/moves 2" to [A-Z]+\d+\.$/)]);
  });
});

describe('scn.sun-drowned-4 between rivals', () => {
  for (const mode of ['pve', 'pvpve'] as const) it(`(14020, 14068): the panel says how the Hoard is looted, once, ${mode}`, () => {
    const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.sun-drowned-4', mode: mode as Plan['mode'], size: 2, variants: ['auto-setup'] }), l = briefing(db, begin(plan).state, plan, []).goals.map((g) => g.text ?? '').filter((x) => /Sandwyrm.*Interact \[2 AP\]/.test(x));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatch(/^Defeat the Great Sandwyrm first\..*beside (it|the Hoard): Interact \[2 AP\]\./);
  });
});
