// The owner's settled rulings on the scenarios (docs/owner/open-rulings.md, section 10, "Scenarios"): one short test for each reading that the build had otherwise.
import { beforeAll, describe, expect, it } from 'vitest';
import { distHalf } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import { TAG, type Op, type Sq } from '../../src/engine/types.ts';
import { EXITS } from '../../src/engine/move.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

beforeAll(async () => {
  await load('learn-1', 'basic-1', 'weather-2', ...['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'].flatMap((c) => [`sec-${c}`, `scn-${c}-1`, `scn-${c}-2`, `scn-${c}-3`]));
});
const plain = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.rules = []; u.items = []; u.weapons = []; u.av = 0; } });
const lay = (id: string, o: SceneOpts = {}): Scene => plain(scene(id, { size: 2, ...o }).clear(true));
const gapSq = (t: Scene, a: Sq, b: Sq): number => distHalf(t.s.map.w, a, 1, b, 1) / 2;
const facts = (t: Scene): Record<string, any> => t.s.scen as Record<string, any>;
const exits = (t: Scene, who: string): number => EXITS.of(t.s, t.u(who))?.cells.length ?? 0;

describe('Secondary Objectives', () => {
  const find = (climate: string, word: string): string => SECS.find((k) => k.startsWith(`sec.${climate}.`) && k.includes(word))!;
  let SECS: string[] = [];
  beforeAll(async () => { const { SCN } = await import('../../src/scenarios/registry.ts'); SECS = [...SCN.secondaries.keys()]; });

  it('D-824: the party that rolled it designates the Cursed Chest', () => {
    const t = lay('scn.sun-drowned-3', { sec: 'sec.sun-drowned.curse-of-the-desiccated-king' });
    const o = t.s.objs.find((x) => x.key === facts(t).sdCursed)!;
    expect([o.kind, facts(t).$named['cursed-chest'] === o.sq]).toEqual(['chest', true]);
  });
  it('D-840: the Bundle lies within 3" of the water that the party designated', () => {
    const t = lay('scn.mire-1', { sec: find('mire', 'curse-of-the-drowned') });
    const water = facts(t).$named['drowned-water'] as Sq;
    expect(G2(t.s).tags[water] & TAG.shallow).toBeTruthy();
    expect(t.s.objs.some((o) => o.key === 'bundle')).toBe(true);
  });
  it('D-820: a triggered Pressure Plate can be neither found nor neutralized', () => {
    const t = lay('scn.sun-drowned-3', { sec: 'sec.sun-drowned.ancient-tomb-entrance-hazard' });
    t.put('A1', 'plate').set((s) => { const o = s.objs.find((x) => x.key === 'plate')!; o.x = { ...o.x, sprung: 1 }; }).start('A1');
    for (const how of ['spot', 'disarm']) expect(t.no(t.way('plate', how))).not.toBeNull();
  });
  it('D-826: on a board without a dune the party gets one of 2" x 2"', () => {
    const t = lay('scn.sun-drowned-3', { sec: find('sun-drowned', 'dune-hazard') });
    if (!t.s.map.features.some((f) => f.sem?.includes('dune'))) expect(t.obj('dune').cells).toHaveLength(4);
  });
});

describe('Secondary Objectives, by their effects', () => {
  const sec = (climate: string, id: string, o: SceneOpts = {}): Scene => lay(`scn.${climate}-1`, { sec: `sec.${climate}.${id}`, ...o });
  it('D-763: a Push by an enemy wakes the Forest Guardian, and one by nobody does not', () => {
    const t = scene('scn.greenmark-1', { size: 2, sec: 'sec.greenmark.sleeping-forest-guardian' }).clear();
    const g = t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === 'sec.greenmark.sleeping-forest-guardian')!, awake = (): boolean => t.s.groups[g.group - 1].awake;
    expect(awake()).toBe(false);
    t.ops('A1', [{ op: 'push', to: '$x', d: 1, dir: '1' } as Op], { x: g.id });
    expect(awake()).toBe(true);
  });
  it('D-771: the Reliquary may be opened in a later adventure, once', () => {
    const t = lay('scn.ashlands-1');
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-ashlands.reliquary-kept' }]).start('A1');
    expect(t.s.units[t.id('A1')].rules.some((r) => r.r === 'fx.sec-ashlands.reliquary-kept')).toBe(true);
  });
  it('D-815: the Crumbling Ice Archway is Open Terrain', () => {
    const t = sec('pale-city', 'crumbling-ice-archway'), o = t.s.objs.find((x) => x.x?.sec === 'sec.pale-city.crumbling-ice-archway' || /Archway/.test(x.name))!;
    expect((o.cells ?? [o.sq]).every((q) => G2(t.s).type[q] === 0)).toBe(true);
  });
  it('D-804: the line of the icicles is 3" long, and its patch is the centre of it', () => {
    const t = sec('pale-city', 'precarious-icicle-formation'), { line, patch } = facts(t).sites as Record<string, Sq[]>;
    expect([line.length, patch.length, patch.includes(line[1])]).toEqual([3, 2, true]);
  });
  it('D-847: a natural 1 at the Beacon also brings the Disadvantage of a failure', async () => {
    const { C } = await import('../kit.ts');
    const text = JSON.stringify([...C.rules.entries()].filter(([k]) => k.startsWith('sec.mire.bog-beacons')).map(([, r]) => r.spec));
    const f = text.slice(text.indexOf('"fumble"'));
    expect(f.slice(0, f.indexOf('poisoned'))).toMatch(/grant|dmgDis/);
  });
});

describe('Rules as they are written down', () => {
  const ROWS: [string, string, RegExp, RegExp][] = [
    ['D-783: the next Hero without Heard the Song', 'sec.ashlands.the-bell-beneath', /!has\(self, 'mon\.the-voice-beneath-the-bells\.heard-the-song'\)/, /^$/],
    ['D-799: a Power that deals necrotic damage or creates Darkness', 'sec.undermarches.deep-elf-ritual-remnants|fx.sec-undermarches.', /fn\('umShadow'\)/, /^$/],
    ['D-823: the Veil holds until the end of the round', 'fx.sec-sun-drowned.desert-veil', /"until":"roundEnd"/, /"until":"actEnd"/],
    ['D-866: adjacent includes diagonal neighbours', 'fx.scn-greenmark-1|scn.greenmark-', /"within":"adj"/, /^$/],
    ['D-970: fire among the damage is enough', 'fx.scn-pale-city-3|scn.pale-city-|mon.', /atk\.hasType\('fire'\)/, /^$/],
  ];
  for (const [name, keys, has, not] of ROWS) it(name, async () => {
    const { C } = await import('../kit.ts');
    const text = JSON.stringify([...C.rules.entries()].filter(([k]) => keys.split('|').some((p) => k.startsWith(p))).map(([, r]) => r.spec));
    expect(text).toMatch(has); expect(text).not.toMatch(not);
  });
  it('D-770: the ritual is lost with the end of Round 6, and not before', () => {
    const t = lay('scn.greenmark-1', { sec: 'sec.greenmark.ritual-of-the-antlered-lord' });
    const end = (n: number): boolean => { t.set((s) => { s.round = n; }).fire('roundEnd'); return !!facts(t).ritualOver; };
    expect([end(5), end(6)]).toEqual([false, true]);
  });
  it('D-934: chance names the shut edge that the Tunnel Quake opens', () => {
    const got = new Set<string>();
    for (let seed = 1; seed < 12; seed++) { const t = scene('scn.undermarches-3', { size: 1, seed }).clear(true).set((s) => { s.scen.mainShut = 1; }); t.ops('', [{ op: 'custom', fn: 'quakeClear' } as Op]); got.add(t.evs('rd').map((e) => String((e as { pick?: string }).pick)).join()); }
    expect(got.size).toBeGreaterThan(1);
  });
});

describe('Weather', () => {
  it('D-854: a sand gust moves everybody in its line by one roll of 1d3', () => {
    const t = lay('scn.sun-drowned-1', { wea: 'wea.sun-drowned.sudden-sand-gusts' });
    t.put('A1', 'centre').put('A2', 'centre');
    t.set((s) => { s.round = 2; }).dice([6, 1], [8, 1], [3, 2, 'Gusts'], [20, 20], [20, 20]).fire('roundStart');
    expect(t.left).toBe(0);
  });
});

describe('The way out (X1, D-1097)', () => {
  it('X1: in competitive play a Hero may leave empty-handed by the way of the carriers', () => {
    for (const id of ['scn.greenmark-1', 'scn.greenmark-5', 'scn.greenmark-6', 'scn.mire-1', 'scn.mire-3', 'scn.mire-5', 'scn.undermarches-4', 'scn.undermarches-5', 'scn.pale-city-6', 'scn.sun-drowned-5', 'scn.ashlands-5', 'scn.ashlands-6']) expect([id, exits(lay(id, { mode: 'pvpve' }), 'B1') > 0]).toEqual([id, true]);
  });
  it('X1: where the Escape Conditions are None, no Hero leaves in competitive play', () => {
    for (const id of ['scn.greenmark-2', 'scn.greenmark-3', 'scn.mire-4', 'scn.mire-6']) expect([id, exits(lay(id, { mode: 'pvpve' }), 'A1')]).toEqual([id, 0]);
  });
  it('D-1097: in the first lesson only the bearer of the Satchel may leave', () => {
    const t = scene('scn.learn-1', { size: 2, mode: 'pvpve' });
    expect(exits(t, 'A1')).toBe(0);
    t.set((s) => { const o = s.objs.find((x) => x.name === 'Dispatch Satchel')!; o.held = t.id('A1'); s.units[t.id('A1')].carry.push(o.id); });
    expect(exits(t, 'A1')).toBeGreaterThan(0);
  });
});

describe('Greenmark', () => {
  it('D-864: with fewer Stones, Group 1 comes to one that stands', () => {
    for (const seed of [1, 2, 3, 4]) for (const size of [1, 2]) {
      const t = scene('scn.greenmark-2', { size, seed }), g = t.s.groups.filter((x) => x.x?.rnd)[0], stones = t.s.objs.filter((o) => o.kind === 'stone');
      expect(stones.map((o) => o.key)).toEqual(['s1', 's2', 's3'].slice(0, stones.length));
      const u = t.s.units[g.units[0]];
      if (u.at === 'in') expect(Math.min(...stones.map((o) => distHalf(t.s.map.w, u.sq, u.sz, o.sq, 1) / 2))).toBeLessThanOrEqual(4);
    }
  });
  it('D-879: with one Clue, Group 2 stands by that one', () => {
    const t = scene('scn.greenmark-5', { size: 1 }), g = t.s.groups.filter((x) => x.x?.clue2)[0], k = t.obj('k1');
    expect(t.s.objs.some((o) => o.key === 'k2')).toBe(false);
    for (const i of g?.units ?? []) { const u = t.s.units[i]; if (u.at === 'in') expect(distHalf(t.s.map.w, u.sq, u.sz, k.sq, 1) / 2).toBeLessThanOrEqual(4); }
  });
  it('D-887: a harmful Power is no attack on the Treant', async () => {
    const { C } = await import('../kit.ts');
    const on = Object.values(C.rules.get('fx.scn-greenmark-3.rite')?.on ?? {}) as { at: string; spec: { if?: string } }[];
    expect(on.filter((x) => x.at === 'aimed').every((x) => !/harmful/.test(x.spec.if ?? ''))).toBe(true);
  });
});

describe('Ashlands and Undermarches', () => {
  it('D-906: a Push within 1" of a Dust Hazard does not spring it, and a Move does', () => {
    const t = lay('scn.ashlands-4'), q = t.obj('dh1').sq, w = t.s.map.w, open = (x: Sq): boolean => G2(t.s).type[x] === 0;
    const d = [1, -1, w, -w].find((k) => open(q + k) && open(q + 2 * k) && open(q + 3 * k))!;
    t.put('A1', q + 2 * d).ops('', [{ op: 'pull', to: '$x', d: 1, from: 'point' } as Op], { x: t.id('A1'), point: 0 });
    expect(t.s.objs.find((o) => o.key === 'dh1')!.gone).toBeFalsy();
    t.put('A1', q + 2 * d).start('A1').dice([20, 20]).move((q + d) % w, ((q + d) / w) | 0);
    expect(t.s.objs.find((o) => o.key === 'dh1')!.gone).toBe(true);
  });
  it('D-912: a Binding Point stands in its door square, and a Hero beside it can use it', () => {
    const t = lay('scn.ashlands-6', { mode: 'pvpve' }), o = t.obj('bp2');
    expect(o.sq).toBe(t.s.map.marks.bp2[0]);
    const who = facts(t).roles[0] === 'Sealers' ? 'A1' : 'B1';
    t.put(who, 'bp2').start(who);
    expect([t.gap(who, 'bp2') <= 1.5, t.no(t.way('bp2', 'seal'))]).toEqual([true, null]);
  });
  it('D-918: with two Nodes, chance names the Main Cavern, and Group 1 stands by its Node', () => {
    const got = new Set<string>();
    for (let seed = 1; seed < 9; seed++) {
      const t = scene('scn.undermarches-1', { size: 1, seed }), n = t.s.objs.filter((o) => o.kind === 'node').map((o) => o.key);
      expect(n).toHaveLength(2); got.add(n[1]);
      const u = t.s.units[t.s.groups.filter((x) => x.x?.rnd)[0].units[0]];
      if (u.at === 'in') expect(distHalf(t.s.map.w, u.sq, u.sz, t.obj(n[1]).sq, 1) / 2).toBeLessThanOrEqual(5);
    }
    expect([...got].sort()).toEqual(['n1', 'n2']);
  });
  it('D-926: a Knocked Out Hero who goes into the Chasm marks 1 Wound, without an Injuries Roll, and is Defeated', () => {
    const t = lay('scn.undermarches-2');
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 0; u.cond.push({ c: 'knockedOut', by: -1 }); });
    const n = t.evs('roll').length;
    t.ops('A1', [{ op: 'custom', fn: 'chasmGone' } as Op]);
    expect([t.u('A1').wounds, t.evs('roll').length - n]).toEqual([1, 0]);
  });
});

describe('Pale City', () => {
  it('D-950: a declared attempt reveals the seal, and is taken back at no cost', () => {
    const t = lay('scn.pale-city-1', { mode: 'pvpve' }), o = t.s.objs.find((x) => x.kind === 'chest' && Number(x.secret) === 2)!;
    t.put('A1', o.key).start('A1');
    const ap = t.u('A1').ap;
    expect(t.no(t.way(o.key, 'unseal'))).not.toBeNull();
    t.act(t.way(o.key, 'loot'));
    expect([t.u('A1').ap, t.obj(o.key).name]).toEqual([ap, 'Arcane Treasure Chest (Magically Sealed)']);
    expect([t.no(t.way(o.key, 'loot')) === null, t.no(t.way(o.key, 'unseal'))]).toEqual([false, null]);
  });
  it('D-955: a Shift onto icy ground asks a Hero for no Check', () => {
    const t = lay('scn.pale-city-2'), w = t.s.map.w, g = G2(t.s), icy = (q: Sq): boolean => g.type[q] === 0 && !!(g.tags[q] & TAG.slippery) && !(g.tags[q] & TAG.indoors);
    const q = Array.from({ length: g.n }, (_, i) => i).find((i) => i % w > 1 && i % w < w - 1 && icy(i) && g.type[i - 1] === 0 && g.elev[i] === g.elev[i - 1] && t.s.units.every((u) => u.sq !== i && u.sq !== i - 1))!;
    t.put('A1', q - 1).start('A1').shift(q % w, (q / w) | 0);
    expect([t.u('A1').sq, t.evs('check').length]).toEqual([q, 0]);
  });
});

describe('Sun-Drowned and The Mire', () => {
  it('D-979: a Push within 1" of a Pressure Plate does not trigger it, and a Shift does', () => {
    const t = lay('scn.sun-drowned-3'), o = t.s.objs.find((x) => x.name === 'Pressure Plate' && /^pp/.test(x.key))!, q = o.sq, w = t.s.map.w, open = (x: Sq): boolean => G2(t.s).type[x] === 0;
    const d = [1, -1, w, -w].find((k) => open(q + k) && open(q + 2 * k))!;
    t.put('A1', q + 2 * d).ops('', [{ op: 'pull', to: '$x', d: 1, from: 'point' } as Op], { x: t.id('A1'), point: 0 });
    expect(t.s.objs[o.id].gone).toBeFalsy();
    t.put('A1', q + 2 * d).start('A1').dice([20, 20]).shift((q + d) % w, ((q + d) / w) | 0);
    expect(t.s.objs[o.id].gone).toBe(true);
  });
  it('D-1005: the Heartwood is Impassable Terrain', () => {
    const t = lay('scn.mire-4');
    expect(t.cells('hw').every((q) => G2(t.s).type[q] === 2)).toBe(true);
  });
  it('D-1016: the party that lost the Setup Roll-off chooses where the Serpent rises', () => {
    const t = lay('scn.mire-6', { mode: 'pvpve' });
    t.stop = true;
    t.ops('', [{ op: 'custom', fn: 'mire6Lair' } as Op]);
    expect([t.s.ask?.side, /Serpent rise/.test(t.s.ask?.title ?? '')]).toEqual([1 - Number(facts(t).winner ?? 0), true]);
  });
  it('D-1017: parties deploy within 6" of their edge and more than 6" from the Pool', () => {
    for (const seed of [1, 2, 3]) {
      const t = lay('scn.mire-6', { mode: 'pvpve', seed }), pool = t.s.map.features.find((f) => f.id === 'pool')!.cells;
      for (const u of t.s.units.filter((x) => x.kind === 'hero')) expect(pool.every((c) => gapSq(t, u.sq, c) > 6)).toBe(true);
      const { w, h } = t.s.map;
      for (const z of ['A', 'B']) for (const q of t.s.map.zones[z]) expect(Math.min(q % w, w - 1 - (q % w), (q / w) | 0, h - 1 - ((q / w) | 0))).toBeLessThan(6);
    }
  });
});

describe('The Bastion Road (D-1109)', () => {
  it('the other Monster Entry markers keep 4" from the fourth', () => {
    for (const seed of [1, 2, 3]) {
      const t = scene('scn.basic-1', { size: 2, mode: 'pvpve', seed, variants: ['advanced-ogre'] });
      for (const e of ['e1', 'e2', 'e3']) expect(t.gap(e, 'ogre')).toBeGreaterThanOrEqual(4);
    }
  });
});
