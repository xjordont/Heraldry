// The owner's settled rulings on scenarios and the campaign (chapters 10 and 11), docs/owner/open-rulings.md, section 7.
import { beforeAll, describe, expect, it } from 'vitest';
import { step } from '../../src/engine/index.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { EXITS } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { TAG, type State } from '../../src/engine/types.ts';
import { picker } from '../../src/ai/random.ts';
import { wayOpen } from '../../src/scenarios/index.ts';
import { isEnemy } from '../../src/engine/unit.ts';
import { newGame } from '../../tools/load.ts';
import { define, load, ready, scene, type Scene, type SceneOpts } from './kit.ts';

let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready(); await load('scn-greenmark-1', 'scn-pale-city-1', 'scn-undermarches-2', 'sec-undermarches', 'sec-ashlands'); });

const M = 'scn.greenmark-2';
const made = (def: Parameters<typeof define>[1], o: SceneOpts = {}): Scene => { define(M, def); return scene(M, { size: 2, ...o }).clear(true) as Scene; };
const idol = { at: 's1', kind: 'objective', key: 'idol', name: 'Idol', carry: true, cv: '5 * coin', primary: true } as const;

describe('R-44 and R-59: Defeated Heroes', () => {
  it('a party of which every Hero is Knocked Out has fallen at once', () => {
    const t = made({}); t.fell('A1').fell('A2').judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe', why: 'Every Hero has fallen.' });
  });
  it('all surviving Heroes have escaped only when no living Hero is left, Knocked Out or not', () => {
    const t = made({}, { mode: 'pvpve' }).leave('A1') as Scene;
    expect(t.fell('A2').j.fled(0)).toBe(false);
    t.set((s) => { s.units[t.id('A2')].at = 'dead'; });
    expect([t.j.fled(0), t.j.fled(1)]).toEqual([true, false]);
  });
});

describe('R-53: Collapse (14800)', () => {
  const at = (t: Scene): number[] => t.s.zones.filter((z) => z.r === 'fx.clock.rubble').map((z) => z.v!.at as number);
  const tick = (t: Scene, r: number): Scene => t.set((s) => { s.round = r; }).fire('roundEnd').judge() as Scene;
  it('an advance has no effect when no marker has room beside it', () => {
    const t = made({ rounds: 20, clock: 'clock.collapse' as never, objects: () => [idol] }), w = t.s.map.w;
    tick(t, 4);
    const c = at(t)[0];
    expect(at(t)).toHaveLength(1);
    // A wall all around the only marker.
    t.set((s) => { s.map = { ...s.map, type: s.map.type.map((x, q) => (q !== c && Math.max(Math.abs((q % w) - (c % w)), Math.abs(((q / w) | 0) - ((c / w) | 0))) === 1 ? 3 : x)) }; s.terrKey += 'x'; });
    tick(t, 5);
    expect([at(t), t.end_]).toEqual([[c], null]);
  });
});

describe('R-58: extraction routes (14820)', () => {
  it('without any route every edge is a legal one, and the objective stays behind', () => {
    const t = made({ exits: undefined, objects: () => [idol], judge: { done: () => true } }).use('A1', 'idol') as Scene;
    t.leave('A1');
    expect([t.j.out(0).length, t.obj('idol').held, t.end_?.winner]).toEqual([1, -1, 0]);
  });
  it('a route that opens during play is the only one, and nobody leaves before', () => {
    const t = made({ exits: (s) => (s.scen.open ? s.map.zones.A : null) });
    expect([EXITS.of(t.s, t.u('A1')), wayOpen(t.s)]).toEqual([null, false]);
    t.set((s) => { s.scen.open = 1; });
    expect([EXITS.of(t.s, t.u('A1'))?.kind, wayOpen(t.s)]).toEqual(['core', true]);
  });
});

describe('R-61 and R-264: who places, and where', () => {
  const asks = (o: { scenario: string; mode: 'pve' | 'pvpve'; seed: number }): { side: number; title: string; at: number[]; s: State }[] => {
    let s = newGame(db, { size: 2, ...o } as never, picker(o.seed)).state;
    const l: { side: number; title: string; at: number[]; s: State }[] = [];
    for (let i = 0; i < 300 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) { l.push({ side: s.ask.side, title: s.ask.title, at: s.ask.options.map((x) => x.sq ?? -1), s }); s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? [s.ask.options[0].id] }).state; }
    return l;
  };
  it('in solo play the allied party makes every alternating placement', () => {
    const l = asks({ scenario: 'scn.pale-city-1', mode: 'pve', seed: 3, }).filter((x) => /^Place (Monster Group|.*Treasure Chest)/.test(x.title));
    expect(l.length).toBeGreaterThan(2);
    expect(l.every((x) => x.side === 0)).toBe(true);
  });
  it('the Emergency Clearance (13210): the second Group stands 8" or more from every deployment zone', () => {
    const l = asks({ scenario: 'scn.undermarches-4', mode: 'pvpve', seed: 3 }).filter((x) => /^Place Monster Group/.test(x.title));
    expect(l.length).toBeGreaterThan(0);
    for (const { at, s } of l) { const z = (s.scen.zones as string[]).flatMap((k) => s.map.zones[k]); for (const q of at) expect(Math.min(...z.map((c) => distHalf(s.map.w, q, 1, c, 1)))).toBeGreaterThanOrEqual(16); }
  });
});

describe('Secondary Objectives', () => {
  const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, sec, ...o }).clear(true) as Scene;
  it('R-231 (11546): Slippery Terrain is a hazard too, and the nearest one draws the current', () => {
    const t = go('scn.undermarches-3', 'sec.undermarches.flooded-section-with-hidden-current', { lvl: 1 }), l = t.s.scen.flood as unknown as number[], w = t.s.map.w;
    t.set((s) => { s.patches.push({ id: s.nextId++, cells: [l[3] + 3], name: 'Ice', addTags: TAG.slippery } as never); s.terrKey += 'f'; });
    t.put('A2', 0).put('A1', l[0] - 1).start('A1').dice([20, 1], [4, 4]).move(l[0] % w, (l[0] / w) | 0);
    expect(t.u('A1').sq).toBe(l[0] + 2);
  });
  it('R-237 (11358): damage by a combatant of the other party makes the spirits their enemy as well', () => {
    const t = go('scn.ashlands-1', 'sec.ashlands.restless-grave-spirit', { mode: 'pvpve' });
    t.ops('A1', [{ op: 'arrive', key: 'ash-spirit', units: [{ m: 'mon.spectre', n: '1' }], at: 'self', within: 3, hostile: 'party' } as never]);
    const u = t.s.units.find((x) => x.key === 'mon.spectre' && x.at === 'in')!, foe = (): boolean => isEnemy(t.s, t.s.units[u.id], t.u('B1'));
    expect([isEnemy(t.s, t.s.units[u.id], t.u('A1')), foe()]).toEqual([true, false]);
    t.hurt(u.id as never, 'B1', 1);
    expect(foe()).toBe(true);
  });
  it('R-313 (11525, 7626): a call into the chasm is no longer loud, and wakes nobody', () => {
    // RC532 11625 has the Hero call and listen, and says nothing of a noise; 9.4 wakes a Group for "an effect that a rule describes as loud".
    for (const [d, awake] of [[5, false], [8, false]] as const) {
      const t = go('scn.undermarches-3', 'sec.undermarches.chasm-echoes-of-warning', { lvl: 1 });
      t.put('A2', 0).put('A1', 'echo');
      const q = Array.from({ length: t.s.map.type.length }, (_, i) => i).find((i) => t.gap(i, t.u('A1').sq) === d && t.s.map.type[i] === 0 && !t.s.units.some((x) => x.sq === i))!;
      t.ops('', [{ op: 'arrive', key: 'sleeper', units: [{ m: 'mon.skeleton-warrior', n: '1' }], at: '$q', within: 3 } as never], { q: placeAt(q) });
      const g = t.s.units.find((x) => x.key === 'mon.skeleton-warrior' && x.at === 'in')!.group;
      t.set((s) => { for (const x of s.groups) x.awake = x.n !== g; s.units.find((x) => x.group === g)!.sq = q; for (const x of s.units) if (x.side === 0) x.ap = 3; });
      // The approach itself is over: the Group looks elsewhere until the call.
      t.start('A1'); t.set((s) => { s.groups[g - 1].awake = false; }).act(t.way('echo', 'shout'));
      expect([d, t.s.groups[g - 1].awake]).toEqual([d, awake]);
    }
  });
});
