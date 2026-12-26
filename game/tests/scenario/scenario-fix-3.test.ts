// What a second look at the 36 scenarios found: things of a Secondary Objective counted as the scenario's own, and two scenarios that named the wrong winner.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { J, objectiveMet, progress } from '../../src/scenarios/judge.ts';
import { DEF, SCN } from '../../src/scenarios/registry.ts';
import type { Coin } from '../../src/scenarios/types.ts';
import type { Side } from '../../src/engine/types.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

beforeAll(async () => { await load(); });
const CAIRNS = 'sec.sun-drowned.nomads-hidden-water-stash', MONOLITH = 'sec.sun-drowned.sunstone-monoliths-blessing-curse', PRINTS = 'sec.greenmark.lost-childs-trail';
const give = (t: Scene, side: Side, n: number, kind: Coin['kind']): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
const board = (id: string, more: SceneOpts = {}): Scene => scene(id, { mode: 'pvpve', size: 2, ...more }).clear(true) as Scene;
const last = (t: Scene): Scene => t.set((s) => { s.round = t.j.def.rounds; }).round() as Scene;
const flee = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const x of who) s.units[t.id(x)].at = 'escaped'; }) as Scene;

describe('scn.sun-drowned-6 counts the Glyphic Stones alone', () => {
  const C6 = 'scn.sun-drowned-6';
  const lord = (t: Scene) => t.s.units.find((u) => u.key === 'mon.bound-cinder-lord' && u.at === 'in');
  const shatter = (t: Scene, key: string): Scene => t.hurt(t.obj(key).body![0] as never, 'A1', 999) as Scene;
  // 10.6.9 and 14173: solo and cooperative parties of 1 and 2 have 1 and 2 Stones, and rivals always 3. The number is a majority of them.
  for (const [sec, what] of [[CAIRNS, 'the Cairns'], [MONOLITH, 'the Monolith']] as const) for (const [mode, size, placed, most] of [['pve', 1, 1, 1], ['pve', 2, 2, 2], ['pvpve', 2, 3, 2]] as const)
    it(`(14228) ${most} of ${placed} Stones free the Cinder Lord beside ${what}, ${mode}, size ${size}`, () => {
      const t = scene(C6, { mode, size, sec }).clear() as Scene, keys = t.s.objs.filter((o) => o.kind === 'stone' && !o.x?.sec).map((o) => o.key!);
      expect(keys).toHaveLength(placed);
      expect(t.s.objs.filter((o) => o.x?.sec === sec).length).toBeGreaterThan(0);
      expect(progress(t.s).find((x) => x.label === 'Glyphic Stones shattered')).toMatchObject({ n: 0, of: most });
      for (const k of keys.slice(0, most)) { expect(lord(t)).toBeUndefined(); shatter(t, k); }
      expect(lord(t)).toBeDefined();
    });
  it('(14234) the Jailers hold the prison with every Stone Reinforced, whatever stands or is dismantled beside them', () => {
    for (const sec of [CAIRNS, MONOLITH]) for (const gone of [false, true]) {
      const t = scene(C6, { mode: 'pvpve', size: 2, sec }).clear() as Scene;
      t.set((s) => { for (const o of s.objs) if (o.kind === 'stone') { if (!o.x?.sec) o.x = { ...o.x, reinforced: 1 }; else if (gone) o.gone = true; } });
      t.until(4).round();
      expect(t.end_).toMatchObject({ winner: (t.s.scen.roles as string[]).indexOf('Jailers'), why: 'The prison holds.' });
    }
  });
});

describe('scn.greenmark-5 counts its own Clues alone', () => {
  // 12319, 12365: more than half of the placed Clues.
  for (const [mode, size, placed, most] of [['pve', 1, 1, 1], ['pve', 2, 2, 2], ['pve', 3, 3, 2], ['pve', 4, 4, 3], ['pvpve', 2, 4, 3]] as const)
    it(`(12365) ${most} of ${placed} Clues find the Camp beside the Footprints, ${mode}, size ${size}`, () => {
      const t = scene('scn.greenmark-5', { mode, size, sec: PRINTS }).clear() as Scene, reeve = () => t.s.units.find((u) => u.key === 'mon.forest-road-reeve' && u.at === 'in');
      expect(t.s.objs.filter((o) => o.x?.sec === PRINTS)).toHaveLength(2);
      expect(progress(t.s).find((x) => x.label === 'Clues deciphered')).toMatchObject({ n: 0, of: most });
      for (let i = 1; i <= most; i++) {
        expect(reeve()).toBeUndefined();
        t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; });
        t.put('A1', `k${i}`).start('A1').dice([20, 20]).act(t.way(`k${i}`)).end().free();
      }
      expect(reeve()).toBeDefined();
    });
});

describe('no Secondary Objective changes what a scenario counts', () => {
  // Set out, and again once all that belongs to it is gone from the board: the same names, the same numbers, and the same goals of the scenario itself.
  const counts = (t: Scene): string[] => progress(t.s).filter((x) => !/Coin Value/.test(x.label)).map((x) => `${x.label}: ${x.n} of ${x.of ?? '-'}`).sort();
  const own = (t: Scene): number => { const j = new J(t.s, DEF.of(t.s)!); return j.sides().flatMap((side) => j.def.goals?.(j, side) ?? []).filter((g) => 'obj' in g && t.s.objs[g.obj!]?.x?.sec && !['chest', 'loot'].includes(t.s.objs[g.obj!].kind)).length; };
  for (const id of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'].flatMap((c) => [1, 2, 3, 4, 5, 6].map((n) => `scn.${c}-${n}`)))
    it(`${id}: beside each Secondary Objective of its Climate, in both modes`, () => {
      const secs = [...SCN.secondaries.keys()].filter((x) => x.startsWith(`sec.${id.slice(4, -2)}.`));
      expect(secs).toHaveLength(20);
      for (const mode of ['pve', 'pvpve'] as const) {
        const o: SceneOpts = { mode, size: 2, seed: 3 }, bare = counts(scene(id, o));
        for (const sec of secs) {
          const t = scene(id, { ...o, sec });
          expect(counts(t), `${sec} ${mode}`).toEqual(bare);
          expect(own(t), `${sec} ${mode}: goals`).toBe(0);
          t.set((s) => { for (const x of s.objs) if (x.x?.sec) { x.gone = true; } });
          expect(counts(t), `${sec} ${mode}, gone`).toEqual(bare);
        }
      }
    }, 240000);
});

describe('a thing of a Secondary Objective is never taken for one of the scenario', () => {
  // A scenario finds its things by their keys, also those that appear only later, and so the keys must differ.
  for (const c of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire']) it(`${c}: no key is used twice`, () => {
    const core = new Set<string>(['shard', 'staff']);
    for (const n of [1, 2, 3]) for (const m of readFileSync(new URL(`../../src/scenarios/scn-${c}-${n}.scn.ts`, import.meta.url), 'utf8').matchAll(/\bkey: '(\w+)'/g)) core.add(m[1]);
    for (let n = 1; n <= 6; n++) for (const o of scene(`scn.${c}-${n}`, { mode: 'pvpve', size: 4 }).s.objs) core.add(o.key!);
    for (const sec of [...SCN.secondaries.keys()].filter((x) => x.startsWith(`sec.${c}.`))) for (const o of scene(`scn.${c}-1`, { size: 2, sec }).s.objs) if (o.x?.sec) expect(core.has(o.key!), `${sec}: ${o.key}`).toBe(false);
  }, 240000);
  it('scn.greenmark-5 (12369): the Lost Satchel of the Bramble Patch, once retrieved, is not the Diplomatic Satchel lost', () => {
    const t = scene('scn.greenmark-5', { mode: 'pve', size: 2, sec: 'sec.greenmark.entangling-bramble-patch' }).clear() as Scene, o = t.s.objs.find((x) => x.name === 'the Lost Satchel')!;
    t.set((s) => { s.objs[o.id].gone = true; }).judge();
    expect(t.end_).toBeNull();
  });
  it('scn.pale-city-6 (13809): the Frozen Scrying Shard, once used, does not hide the Heartfrost Shard', () => {
    const t = scene('scn.pale-city-6', { mode: 'pve', size: 1, sec: 'sec.pale-city.oracles-frozen-scrying-shard' }).clear() as Scene, o = t.s.objs.find((x) => x.name === 'Frozen Scrying Shard')!;
    t.set((s) => { s.objs[o.id].gone = true; }).fell(t.s.units.find((u) => u.key === 'mon.frost-bailiff-magistrate')!.id as never, 'A1');
    t.use('A1', 'shard').leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.sun-drowned-5: the Scorched Ground lies around the Heart of Cinder, and not around the Heartstone', () => {
    const t = scene('scn.sun-drowned-5', { mode: 'pve', size: 2, sec: 'sec.sun-drowned.scorched-earth-scar' }).clear() as Scene, z = t.s.zones.find((x) => x.name === 'Scorched Ground')!;
    const o = t.s.objs.find((x) => x.name === 'Heart of Cinder')!;
    expect(z.cells).toContain(o.sq);
    // 11753: burned, it is gone, and the Heartstone is not.
    t.put('A1', o.sq).start('A1').dice([20, 20]).act(t.way(o.key!, 'claim'));
    expect(t.s.objs[o.id].held).toBe(t.id('A1'));
    t.act('ability:sec.sun-drowned.scorched-earth-scar#act.claim.do.0.pass.0.bear#act.burn');
    expect([!!t.s.objs[o.id].gone, !!t.obj('heart').gone, t.end_]).toEqual([true, false, null]);
  });
});

describe('scn.ashlands-5 (12821): the most total extracted Coin Value wins', () => {
  const R = 'scn.ashlands-5';
  it('Monster CV does not beat loot, and the Coins of a Secondary Objective or a Ritual Step do not either', () => {
    for (const kind of ['cv', 'secondary', 'primary'] as const) {
      const t = board(R); give(t, 0, 10, kind); give(t, 1, 8, 'loot'); last(t);
      expect(t.end_, kind).toMatchObject({ winner: 1, coins: [10, 8], detail: { by: 'count', count: [0, 8] } });
    }
  });
  it('a Bone Fragment carried off counts like loot, and Monster CV breaks a tie', () => {
    const t = board(R); give(t, 0, 10, 'objective'); give(t, 1, 8, 'loot'); last(t);
    expect(t.end_).toMatchObject({ winner: 0 });
    const u = board(R); give(u, 0, 8, 'objective'); give(u, 1, 8, 'loot'); give(u, 1, 1, 'cv'); last(u);
    expect(u.end_).toMatchObject({ winner: 1, detail: { by: 'tie' } });
  });
  for (const id of [R, 'scn.ashlands-4']) it(`${id}: the panel shows the count that decides, beside all Coins`, () => {
    const t = board(id); give(t, 0, 10, 'cv'); give(t, 1, 8, 'loot');
    const of = (label: string) => progress(t.s).filter((x) => x.label === label).map((x) => x.n);
    expect([of('Extracted Coin Value'), of('Coin Value')]).toEqual([[0, 8], [10, 8]]);
    expect(progress(scene(id, { mode: 'pve', size: 2 }).s).some((x) => x.label === 'Extracted Coin Value')).toBe(false);
  });
});

describe('scn.mire-2 (14387): the most total escaped Coin Value wins', () => {
  const M = 'scn.mire-2';
  it('a party with a Hero who escaped beats a richer one of which nobody did', () => {
    for (const [rich, out] of [[0, 'B1'], [1, 'A1']] as const) { const t = board(M); give(t, rich, 10, 'cv'); give(t, (1 - rich) as Side, 8, 'cv'); flee(t, out); last(t); expect(t.end_).toMatchObject({ winner: 1 - rich }); }
  });
  it('with somebody of both out, or with nobody (12015), all Coin Value is compared', () => {
    for (const out of [['A1', 'B1'], []]) { const t = board(M); give(t, 0, 10, 'cv'); give(t, 1, 8, 'loot'); flee(t, ...out); last(t); expect(t.end_).toMatchObject({ winner: 0 }); }
  });
});

describe('what the printed objective asks is met only by doing it', () => {
  it('a battle won on Coins leaves the role unmet', () => {
    for (const id of ['scn.ashlands-5', 'scn.ashlands-6', 'scn.pale-city-6', 'scn.mire-2', 'scn.greenmark-3', 'scn.greenmark-4', 'scn.mire-6', 'scn.undermarches-4']) {
      const t = board(id); give(t, 0, 10, 'loot'); last(t);
      expect(t.end_, id).toMatchObject({ winner: 0 });
      expect([objectiveMet(t.s, 0), objectiveMet(t.s, 1)], id).toEqual([false, false]);
    }
  });
  it('where the objective is the Coin Value itself, the winner has met it', () => {
    for (const id of ['scn.ashlands-1', 'scn.ashlands-3', 'scn.pale-city-1', 'scn.pale-city-3', 'scn.sun-drowned-3']) { const t = board(id); give(t, 0, 10, 'loot'); last(t); expect([objectiveMet(t.s, 0), objectiveMet(t.s, 1)], id).toEqual([true, false]); }
  });
  it('the party that did it has met it: every Binding Point Sealed at the end of a round', () => {
    const t = board('scn.ashlands-6', { variants: ['role:Sealers,Openers'] });
    t.set((s) => { for (const o of s.objs) if (o.kind === 'seal') o.x = { ...o.x, state: 1 }; }).round();
    expect(t.end_).toMatchObject({ winner: 0, detail: { by: 'objective' } });
    expect(objectiveMet(t.s, 0)).toBe(true);
  });
});
