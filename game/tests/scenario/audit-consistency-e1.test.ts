// The audit of consistency-d1 and of the rows that scenario-fix-3 corrected. Every expected result comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { ready } from '../kit.ts';
import { C } from '../../src/engine/index.ts';
import { moverOf } from '../../src/engine/move.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { placeAt } from '../../src/engine/place.ts';
import { distHalf, grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';
import type { Coin } from '../../src/scenarios/types.ts';
import { TAG, type Side } from '../../src/engine/types.ts';

beforeAll(async () => { await load(); await ready('monsters-basic', 'druidic-2', 'druidic-3'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const go = (scn: string, sec: string, o: SceneOpts = {}): Scene => scene(scn, { size: 2, lvl: 1, sec, rec: bare, ...o }).clear(true).set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') u.hp = u.hpMax = 60; /* No objective marker blocks the way (1333). */ for (const o of s.objs) (o.x ??= {}).pass = true; });
const flat = (t: Scene, high: Record<number, number> = {}, walls: number[] = []): Scene => t.set((s) => { s.map = { ...s.map, type: s.map.type.map((_, i) => (walls.includes(i) ? 3 : 0)), tags: s.map.tags.map(() => 0), elev: s.map.elev.map((_, i) => high[i] ?? 0), feat: s.map.feat.map(() => -1) }; s.patches = []; for (const u of s.units) if (u.kind === 'hero') u.sq = 0; s.terrKey = `e1:${JSON.stringify([high, walls])}`; });
const sit = (t: Scene, q: number, up = 0, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const field = (rule: unknown, high: (q: number) => Record<number, number> = () => ({}), x = {}): [Scene, number, number] => {
  const t = go('scn.mire-1', 'none'), w = t.s.map.w, m = 18 * w + 18; flat(t);
  t.ops('A2', [{ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule, name: 'e1', at: '$q', ...x } as never], { q: placeAt(m) });
  const q = Math.min(...t.s.zones.find((z) => z.name === 'e1')!.cells); flat(t, high(q)); return [t, q, w];
};
const walk = (t: Scene, path: number[], id = t.id('A1'), how = 'w', mode = 'walk'): Scene => t.run((g) => { g.push('move', { u: id, mode, path: path.map((q) => [q, how]), max: 48, move: 1 } as never); });
const port = (t: Scene, sq: number, k = 'teleport'): Scene => t.run((g) => { g.push('place', { u: t.id('A1'), sq, by: t.id('A1'), k } as never); });
const shove = (t: Scene, d: number, dir = 3, id = t.id('A1')): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: id });
const count = (t: Scene, k: string, id = t.id('A1')): number => t.evs(k as never).filter((e) => (e as unknown as { u: number }).u === id).length;
const beast = (t: Scene, m: string, q: number): number => { t.ops('', [{ op: 'arrive', key: 'e1', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(q) }); const u = t.s.units.at(-1)!; sit(t, q, 0, u.id); return u.id; };
/** Inches from the nearest square of a combatant, as large as they are. */
const distFrom = (t: Scene, u: number, sq: number): number => { const x = t.s.units[u]; return distHalf(t.s.map.w, x.sq, x.sz, sq, 1) / 2; };
const nested = (part: string): string => [...C.rules.keys()].filter((k) => k.includes(part) && k !== part).join(' ');
const WEB = 'fx.scn-greenmark-2.web', MUCK = 'scn.mire-4.corrupted-muck', RUBBLE = 'fx.clock.rubble';

describe('rule.9-5.movement-priorities (7698, R-331)', () => {
  /** Does a Wolf walk through the area, although another way is as short? `down`: from above it into its first row, and otherwise the other way round. */
  const through = (rule: unknown, x = {}): boolean[] => [true, false].map((down) => {
    const [t, q, w] = field(rule, undefined, x), z = t.s.zones.find((y) => y.name === 'e1')!.cells;
    const id = beast(t, 'mon.dire-wolf', q - 3); sit(t, q - 3 - (down ? w : 0), 0, id); t.set((s) => { s.units[t.id('A2')].at = 'gone'; s.zones = s.zones.filter((y) => y.name === 'e1'); }); sit(t, q + 6 + (down ? w : -2 * w));
    t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: id }); });
    const steps = t.evs('step').filter((e) => (e as unknown as { u: number }).u === id).map((e) => (e as unknown as { sq: number }).sq);
    if (!steps.some((y) => y % w > q % w + 2)) throw new Error('did not pass'); return steps.some((y) => z.includes(y));
  });
  it('e1 rule.9-5.movement-priorities (7698): a web is gone round, and Muck that tests Heroes alone may be walked through', () => { expect(through(WEB)).toEqual([false, false]); expect(through(MUCK)).toContain(true); });
  for (const [p, line] of [['spike-growth', 6925], ['wildfire-ring', 7141]] as const) it(`e1 rule.9-5.movement-priorities (7698, ${line}, R-331): the area of ${p} harms each enemy who enters it, so a Monster takes another way that is as short`, () => {
    expect(through(nested(`pow.druidic.${p}#`), { v: { spi: 1, die: 0 } })).toEqual([false, false]);
  });
});

describe('clock.collapse', () => {
  const lay = (walls: (m: number, w: number) => number[], before: (t: Scene, m: number, w: number) => void = () => {}): [Scene, number, number] => {
    const t = scene('scn.ashlands-1', { size: 2 }).clear(true) as Scene, w = t.s.map.w, m = t.cells('centre')[0]; flat(t, {}, walls(m, w)); before(t, m, w);
    t.set((s) => { for (const o of s.objs) if (o.x?.primary) { o.sq = m + 2; delete o.cells; (o.x ??= {}).pass = true; } s.round = 4; }); return [t, m, w];
  };
  /** A Hero's Wall of Vines (6934) beside the centre. */
  const wall = (t: Scene, m: number): void => { t.ops('A1', [{ op: 'zone', shape: { rect: [1, 3] }, at: '$q', until: 'roundEnd', name: 'Wall', terrain: { type: 3 }, rule: { name: 'Wall' } } as never], { q: placeAt(m + 1) }); };
  it('e1 clock.collapse (14793, 706, R-329): a wall that lasts until the end of the round hides nothing once it is gone', () => {
    const [t, m] = lay(() => [], wall); if (G2(t.s).type[m + 1] !== 3) throw new Error('no wall'); t.round(); const z = t.s.zones.find((x) => x.r === RUBBLE)!;
    expect([t.s.zones.some((x) => x.name === 'Wall'), z.cells.includes(m + 2)]).toEqual([false, true]);
  });
  it('e1 clock.collapse (14793, 706, R-329): once a wall beside a marker has been broken, the ground behind it is Dangerous', () => {
    const [t, m] = lay((c, w) => [-1, 0, 1].map((r) => c + 1 + r * w)); t.fire('roundEnd'); flat(t); sit(t, m + 4); walk(t, [m + 3, m + 2]); expect(count(t, 'damage')).toBe(1);
  });
  it('e1 clock.collapse (905, R-330): walked, pushed, and teleported in it, they suffer it each time, and once each', () => {
    const [t, q] = field(RUBBLE, undefined, { hazard: true }); walk(sit(t, q - 1), [q, q + 1]); const a = count(t, 'damage'); shove(t, 1); const b = count(t, 'damage'); port(t, q); const c = count(t, 'damage'); port(t, q - 3); expect([a, b, c, count(t, 'damage')]).toEqual([1, 2, 3, 3]);
  });
});

describe('areas that test whoever enters (R-327)', () => {
  for (const [id, line, rule] of [['scn.greenmark-4.webbed-sections-movement-penalty', 12289, WEB], ['scn.mire-4.corrupted-muck', 14529, MUCK]] as const) {
    it(`e1 ${id} (${line}): who walks out and comes back enters again, and who is pushed on inside does not`, () => {
      const [t, q] = field(rule); walk(sit(t, q), [q - 1]); const a = count(t, 'check'); walk(t, [q]); const b = count(t, 'check'); shove(t, 1); expect([a, b, count(t, 'check')]).toEqual([0, 1, 1]);
    });
    it(`e1 ${id} (${line}, 1405): a failed Jump over it by a Hero ends before it`, () => {
      const [t, q] = field(rule); sit(t, q - 1); const u = t.u('A1'); expect(jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), q - 1, q + 3).sq).toBe(q - 1);
    });
  }
});

describe('Secondary Objectives beside the scenarios', () => {
  it('e1 sec.greenmark.entangling-bramble-patch (11227): in every scenario the 4x4 Brambles lie round the Lost Satchel', () => {
    for (let n = 1; n <= 6; n++) for (const mode of ['pve', 'pvpve'] as const) { const t = scene(`scn.greenmark-${n}`, { mode, size: 2, sec: 'sec.greenmark.entangling-bramble-patch' }), o = t.s.objs.find((x) => x.name === 'the Lost Satchel')!, z = t.s.zones.find((x) => x.name === 'Dense Brambles')!; expect([z.cells.includes(o.sq), z.cells.length], `${n} ${mode}`).toEqual([true, 16]); }
  });
  it('e1 sec.sun-drowned.scorched-earth-scar (11751): in every scenario the ground round the Heart of Cinder is Difficult and burns 1 whoever ends there, Monsters too', () => {
    for (let n = 1; n <= 6; n++) {
      const t = scene(`scn.sun-drowned-${n}`, { size: 2, sec: 'sec.sun-drowned.scorched-earth-scar', rec: bare }).clear(true), o = t.s.objs.find((x) => x.name === 'Heart of Cinder')!, z = t.s.zones.find((x) => x.name === 'Scorched Ground')!;
      expect(z.cells.includes(o.sq), `${n}`).toBe(true); const q = z.cells.find((c) => G2(t.s).type[c] === 0 && c !== o.sq && t.s.units.every((u) => u.sq !== c))!; expect(G2(t.s).tags[q] & TAG.difficult, `difficult ${n}`).toBeTruthy();
      sit(t, q).run((g) => { g.fire('actEnd', { u: t.id('A1') }); }); expect(t.evs('damage').filter((e) => (e as never as { u: number }).u === t.id('A1')).length, `${n}`).toBe(1);
    }
  });
});

describe('who wins', () => {
  const board = (id: string): Scene => scene(id, { mode: 'pvpve', size: 2 }).clear(true) as Scene;
  const give = (t: Scene, side: Side, n: number, kind: Coin['kind']): void => { t.set((s) => { (s.parties[side]!.coins as unknown[]).push({ n, why: 'x', kind, banked: false }); }); };
  const last = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const x of who) s.units[t.id(x)].at = 'escaped'; s.round = t.j.def.rounds; }).round() as Scene;
  it('e1 scn.ashlands-4 (12747, 12749): loot beats Monster CV, and Monster CV breaks a tie', () => {
    const t = board('scn.ashlands-4'); give(t, 0, 40, 'cv'); give(t, 1, 3, 'loot'); last(t); const u = board('scn.ashlands-4'); give(u, 0, 3, 'loot'); give(u, 0, 1, 'cv'); give(u, 1, 3, 'loot'); last(u);
    expect([t.end_!.winner, u.end_!.winner]).toEqual([1, 0]);
  });
  it('e1 scn.greenmark-5 (12381), scn.pale-city-6 (13811), scn.sun-drowned-6 (14239): with no objective done, all Coins count, also Monster CV', () => {
    for (const id of ['scn.greenmark-5', 'scn.pale-city-6', 'scn.sun-drowned-6']) { const t = board(id); give(t, 0, 40, 'cv'); give(t, 1, 30, 'loot'); last(t); expect(t.end_, id).toMatchObject({ winner: 0 }); }
  });
  it('e1 scn.mire-2 (14387, 14389): equal escaped Coin Value goes to the most Monster CV', () => {
    const t = board('scn.mire-2'); give(t, 0, 10, 'loot'); give(t, 1, 5, 'loot'); give(t, 1, 5, 'cv'); last(t, 'A1', 'B1'); expect(t.end_).toMatchObject({ winner: 1 });
  });
  it('e1 scn.greenmark-5 (12357, 12358, 12329): beside the Footprints of a Secondary Objective, the two Groups still wait within 4" of two of its own Clues, and reading the Footprints finds nothing', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene('scn.greenmark-5', { size: 4, seed, sec: 'sec.greenmark.lost-childs-trail' }), own = t.s.objs.filter((o) => o.kind === 'clue' && !o.x?.sec);
      const near = [0, 1].map((i) => own.filter((o) => t.s.groups[i].units.every((u) => distFrom(t, u, o.sq) <= 4)).map((o) => o.id));
      expect(near.every((l) => l.length > 0), `${seed}`).toBe(true); expect(new Set(near.flat()).size, `${seed}`).toBeGreaterThan(1);
      t.set((s) => { for (const o of s.objs) if (o.x?.sec) o.x = { ...o.x, read: 1 }; }).judge(); expect(t.s.units.some((u) => u.key === 'mon.forest-road-reeve' && u.at === 'in')).toBe(false);
    }
  });
  it('e1 scn.sun-drowned-6 (14234): one intact Stone that is not Reinforced keeps the Jailers from winning, and once it is shattered the two others hold the prison', () => {
    const t = scene('scn.sun-drowned-6', { mode: 'pvpve', size: 2 }).clear() as Scene, l = t.s.objs.filter((o) => o.kind === 'stone');
    t.set((s) => { s.objs[l[0].id].x = { ...s.objs[l[0].id].x, reinforced: 1 }; s.objs[l[1].id].x = { ...s.objs[l[1].id].x, reinforced: 1 }; }).until(4).round(); expect(t.end_).toBeNull();
    t.hurt(l[2].body![0] as never, 'B1', 999); t.round(); expect(t.end_).toMatchObject({ why: 'The prison holds.' });
  });
});
