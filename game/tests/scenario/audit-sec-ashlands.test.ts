// The audit of the Secondary Objectives of the Ashlands (11312-11440). Expected values come from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import type { State } from '../../src/engine/types.ts';

const ID = (k: string): string => `sec.ashlands.${k}`, FX = (k: string): string => `fx.sec-ashlands.${k}`;
beforeAll(async () => { await load('scn-ashlands-1', 'sec-ashlands', 'monsters-15'); });
const go = (k: string, o: SceneOpts = {}): Scene => scene('scn.ashlands-1', { size: 2, sec: ID(k), ...o }).clear(true);
const paid = (t: Scene, k: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === ID(k)).reduce((n, c) => n + c.n, 0);
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const has = (t: Scene, who: string | number, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const conds = (t: Scene, who: string | number): string[] => t.u(who).cond.map((c) => c.c);
const mons = (t: Scene) => t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in');
const lost = (t: Scene, who: string | number): number => t.u(who).hpMax - t.u(who).hp;
const free = (t: Scene, q: number, z?: number): boolean => q >= 0 && q < t.s.map.w * t.s.map.h && t.s.map.type[q] === 0 && (z === undefined || t.s.map.elev[q] === z) && !t.s.units.some((u) => u.at === 'in' && u.sq === q) && !t.s.objs.some((o) => !o.gone && (o.cells ?? [o.sq]).includes(q));
/** A free open square at this distance from an object. */
const at = (t: Scene, key: string, min: number, max: number, test: (q: number) => boolean = () => true): number => {
  const o = obj(t, key)!;
  for (let q = 0; q < t.s.map.w * t.s.map.h; q++) if (free(t, q, t.s.map.elev[o.sq])) { const d = t.gap(key, q); if (d >= min && d <= max && test(q)) return q; }
  throw new Error(`no square ${min} to ${max} from ${key}`);
};
const stand = (t: Scene, who: string | number, q: number): Scene => t.set((s: State) => { const u = s.units[t.id(who)]; u.at = 'in'; u.sq = q; u.z = s.map.elev[q]; });
const fresh = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
const act = (t: Scene, who: string, key: string, how: string, ...dice: [number, number][]): Scene => { if (t.s.ask?.point === 'act') t.end(); stand(fresh(t, who), who, at(t, key, 1, 1.5)).start(who); t.dice(...dice); return t.act(t.way(key, how)); };
const bring = (t: Scene, m: string, q: number, n = '1'): number => { const was = t.s.units.length; t.ops('', [{ op: 'arrive', key: `x${was}`, units: [{ m, n }], at: '$x' }], { x: placeAt(q) }); return was; };

describe('1: the Reliquary', () => {
  it('sec.ashlands.warm-reliquary (11318): the same Hero may not try again in this activation, but another may in theirs', () => {
    const t = act(go('warm-reliquary'), 'A1', 'reliquary', 'claim', [20, 1], [6, 2]);
    expect(t.u('A1').ap).toBeGreaterThan(0);
    expect(t.no(t.way('reliquary', 'claim'))).toBeTruthy();
    act(t, 'A2', 'reliquary', 'claim', [20, 20]);
    expect(has(t, 'A2', FX('reliquary'))).toBe(true);
  });
  it('sec.ashlands.warm-reliquary (11317): nothing that ends curses takes it away', () => {
    const t = act(go('warm-reliquary'), 'A1', 'reliquary', 'claim', [20, 20]); t.end();
    t.free().ops('A2', [{ op: 'dispel', of: 'curse', to: '$x', all: true }], { x: t.id('A1') });
    expect(has(t, 'A1', FX('reliquary'))).toBe(true);
  });
});

it('sec.ashlands.sealed-sarcophagus-chamber (11326): 1d2 of 1 is one Undead Warrior, which counts no Coin Value (11037)', () => {
  const t = act(go('sealed-sarcophagus-chamber'), 'A1', 'sealed-door', 'force', [20, 20], [6, 1], [2, 1]);
  expect([mons(t).map((u) => [u.key, !!u.mon!.noCv]), t.left]).toEqual([[['mon.undead-warrior', true]], 0]);
});

it('sec.ashlands.animated-statue-hazard (11331): exactly 2" is within 2", and 2.5" is not; a Monster beside it wakes nothing', () => {
  const t = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => go('animated-statue-hazard', { seed })).find((x) => { try { return at(x, 'statue', 2.5, 2.5) + at(x, 'statue', 2, 2) + at(x, 'statue', 1, 1) > 0; } catch { return false; } })!;
  stand(t, 'A1', at(t, 'statue', 2.5, 2.5)).start('A1').end();
  expect(mons(t).length).toBe(0);
  const n = bring(t, 'mon.dire-wolf', at(t, 'statue', 1, 1)); t.free().start(n);
  expect(mons(t).length).toBe(1);
  t.set((s) => { s.units[n].at = 'dead'; });
  stand(t, 'A2', at(t, 'statue', 2, 2)).start('A2').end();
  expect(mons(t).map((u) => u.key)).toEqual(['mon.undead-warrior']);
});

describe('4: the Plates', () => {
  const plate = (): { t: Scene; q: number; x: number; y: number } => {
    for (let seed = 1; seed < 40; seed++) { const t = go('pressure-plate-alarm', { seed }), q = obj(t, 'plate1')!.sq, z = t.s.map.elev[q]; if (q % t.s.map.w > 2 && free(t, q - 1, z) && free(t, q + 1, z)) return { t: stand(t, 'A1', q - 1), q, x: q % t.s.map.w, y: (q / t.s.map.w) | 0 }; }
    throw new Error('no plate');
  };
  it('sec.ashlands.pressure-plate-alarm (11337): walking over a plate sounds it, and a plate can be walked on', () => {
    const { t, q, x, y } = plate(); t.free().start('A1').move(x + 1, y, [x, y]);
    expect([t.s.scen.ashAlarm, t.s.objs.some((o) => o.sq === q && o.kind === 'plate' && !o.gone)]).toEqual([1, false]);
  });
  it('sec.ashlands.pressure-plate-alarm (11337): so does whoever is pushed onto it', () => {
    const { t, q } = plate();
    t.ops('A2', [{ op: 'push', to: '$x', d: 1, dir: '3' }], { x: t.id('A1') });
    expect([t.u('A1').sq === q, t.s.scen.ashAlarm]).toEqual([true, 1]);
  });
});

describe('5: the Prophecy against Powers and abilities', () => {
  const S = 'pow.arcane.arcane-bolt', SALVO = 'pow.arcane.arcane-salvo';
  const stage = (): Scene => {
    const t = go('prophetic-mural-fragment', { mode: 'pvpve', rec: { B1: { powers: [S, SALVO], items: [] } } });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('prophecy') }]);
    const w = t.s.map.w, open = (q: number) => [-1, 0, 1, 2, 3, 4, 5].every((x) => [0, 1, 2].every((y) => free(t, q + x + y * w, t.s.map.elev[q])));
    const q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => i % w > 0 && i % w < w - 6 && open(i))!;
    stand(t, 'A1', q); stand(t, 'A2', q + 2 * w); stand(t, 'B1', q + 4);
    t.set((s) => { for (const u of s.units) { u.hp = u.hpMax = 60; u.nrg = 20; } });
    return t.free();
  };
  const notes = (t: Scene, k: string): number => t.ev.filter((e) => e.t === 'note' && (e as { k?: string }).k === k).length;
  const hurt = (t: Scene): boolean[] => ['A1', 'A2'].map((x) => lost(t, x) > 0);
  const salvo = (t: Scene, who: string): Scene => { t.start('B1'); t.act(`power:${S}`, who); return t; };
  it('sec.ashlands.prophetic-mural-fragment (11342): an enemy that targets the Hero with a harmful Power has to choose another, once', () => {
    let seen = 0;
    for (let i = 0; i < 8 && !seen; i++) {
      const t = stage(); for (let k = 0; k < i; k++) t.run((g) => { g.d(20, 'x'); });
      t.say('Prophecy'); salvo(t, 'A1');
      if (!hurt(t).some(Boolean)) continue;
      seen++;
      expect([hurt(t), notes(t, 'rejected'), notes(t, 'redirect')]).toEqual([[false, true], 1, 1]);
      const before = t.asked.length;
      t.end(); fresh(t, 'B1').say('Prophecy'); salvo(t, 'A1');
      expect(t.asked.slice(before).filter((a) => a.options.some((o) => /Prophecy/.test(o.label))).length).toBe(0);
      expect(notes(t, 'rejected')).toBe(1);
    }
    expect(seen).toBe(1);
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): with no other valid target the Power is lost', () => {
    const t = stage(); t.set((s) => { s.units[t.id('A2')].at = 'gone'; });
    t.say('Prophecy'); salvo(t, 'A1');
    expect([lost(t, 'A1'), notes(t, 'redirect')]).toEqual([0, 0]);
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): every instance of an Arcane Salvo at the Hero goes elsewhere, to an ally whom it had chosen too', () => {
    let seen = 0;
    for (let i = 0; i < 8 && !seen; i++) {
      const t = stage(); for (let k = 0; k < i; k++) t.run((g) => { g.d(20, 'x'); });
      t.set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => r.r !== FX('prophecy') || u.id === t.id('A1')); });
      t.say('Prophecy').start('B1').act(`power:${SALVO}`, 'A1', 'A2', 'A1');
      if (!hurt(t).some(Boolean)) continue;
      seen++;
      expect([lost(t, 'A1'), t.evs('damage').length]).toEqual([0, 3]);
    }
    expect(seen).toBe(1);
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): a Special Ability is turned as well', () => {
    const t = stage();
    t.ops('B1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('reliquary') }]);
    stand(t, 'A2', t.u('B1').sq - 1); stand(t, 'A1', t.u('B1').sq + t.s.map.w);
    t.say('Prophecy').start('B1').act(`ability:${FX('reliquary')}#act.open`, 'A1');
    expect([lost(t, 'A1'), conds(t, 'A1'), lost(t, 'A2') > 0]).toEqual([0, [], true]);
  });
});

it('sec.ashlands.rigged-offering-urn (11349): 1" is orthogonal: a Hero 1.5" away is not hurt, a Monster 1" away is', () => {
  const room = (x: Scene): boolean => { const c = obj(x, 'urn')!.sq; return [1, -1, x.s.map.w, -x.s.map.w].filter((d) => free(x, c + d, x.s.map.elev[c])).length > 2; };
  const t = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => go('rigged-offering-urn', { seed })).find(room)!, o = obj(t, 'urn')!, z = t.s.map.elev[o.sq], w = t.s.map.w;
  const m = bring(t, 'mon.dire-wolf', at(t, 'urn', 4, 60)), side = [1, -1, w, -w].filter((d) => free(t, o.sq + d, z));
  stand(t, m, o.sq + side[0]); stand(t, 'A2', at(t, 'urn', 1.5, 1.5)); stand(t, 'A1', o.sq + side[1]);
  const hp = t.u(m).hp;
  t.start('A1').dice([20, 1], [6, 6], [4, 2]).act(t.way('urn', 'neutralize'));
  // The amounts before anybody's resistance: the Hero of this seed is an Ashborn.
  expect([t.evs('damage').map((e) => [e.u, e.raw]), lost(t, 'A2'), hp - t.u(m).hp]).toEqual([[[t.id('A1'), 6], [m, 2]], 0, 2]);
});

describe('forced movement is a way in', () => {
  /** The Hero stands `d` east or west of the object, and is pushed one square toward it. */
  const shove = (k: string, key: string, from: number, o: SceneOpts = {}, dice: [number, number][] = [], before: (t: Scene) => void = () => {}): Scene => {
    for (let seed = 1; seed < 40; seed++) {
      const t = go(k, { seed, ...o }); before(t);
      const c = obj(t, key)!.sq, w = t.s.map.w, z = t.s.map.elev[c];
      for (const s of [1, -1]) if ([from, from - 1].every((d) => (((c % w) + s * d) >= 0 && ((c % w) + s * d) < w && free(t, c + s * d, z)))) {
        stand(t, 'A1', c + s * from); if (dice.length) t.dice(...dice);
        return t.ops('A2', [{ op: 'push', to: '$x', d: 1, dir: s > 0 ? '7' : '3' }], { x: t.id('A1') });
      }
    }
    throw new Error('no line');
  };
  it('sec.ashlands.restless-grave-spirit (11358): a Hero who is pushed to 3" raises the spirit', () => {
    expect(mons(shove('restless-grave-spirit', 'grave', 4)).map((u) => u.key)).toEqual(['mon.possessed-corpse']);
  });
  it('sec.ashlands.the-bell-beneath (11383): "enters within 3"" by a push calls for the SPI Check', () => {
    const t = shove('the-bell-beneath', 'bell', 4, {}, [[20, 20]]);
    expect([paid(t, 'the-bell-beneath'), obj(t, 'bell')]).toEqual([18, undefined]);
  });
  it('sec.ashlands.vultures-prize (11378): a Hero pushed beside the Fallen Adventurer has reached them', () => {
    expect(paid(shove('vultures-prize', 'fallen', 2, {}, [], (t) => { t.set((s) => { s.round = 2; }).fire('roundStart'); }), 'vultures-prize')).toBe(12);
  });
});

it('sec.ashlands.restless-grave-spirit (11358): walking to exactly 3" raises it', () => {
  for (let seed = 1; seed < 40; seed++) {
    const t = go('restless-grave-spirit', { seed }), c = obj(t, 'grave')!.sq, w = t.s.map.w, x = c % w, z = t.s.map.elev[c];
    if (x + 4 >= w || !free(t, c + 4, z) || !free(t, c + 3, z)) continue;
    stand(t, 'A1', c + 4).start('A1'); expect(mons(t).length).toBe(0);
    t.move(x + 3, (c / w) | 0); expect(mons(t).length).toBe(1); return;
  }
  throw new Error('no line');
});

it('sec.ashlands.oracle-heads-cryptic-clue (11193): asked again it names another Group, but the Coins are paid once', () => {
  const t = go('oracle-heads-cryptic-clue'); const a = bring(t, 'mon.undead-warrior', at(t, 'oracle', 5, 60)), b = bring(t, 'mon.dire-wolf', at(t, 'oracle', 5, 60));
  t.set((s) => { for (const g of s.groups) g.awake = false; });
  const told = (): string[] => t.ev.filter((e) => e.t === 'note' && /names/.test(String((e as { text?: string }).text))).map((e) => String((e as { text?: string }).text));
  act(t.free(), 'A1', 'oracle', 'ask'); act(t, 'A2', 'oracle', 'ask');
  expect(told().length).toBe(2);
  expect(told().join().includes(t.u(a).name) && told().join().includes(t.u(b).name)).toBe(true);
  expect(paid(t, 'oracle-heads-cryptic-clue')).toBe(6);
});

describe('10: the Levers', () => {
  it('sec.ashlands.twin-levers-puzzle (11374): the other party pulling a lever in between changes nothing', () => {
    const t = go('twin-levers-puzzle', { mode: 'pvpve' });
    act(t, 'A1', 'lever1', 'pull'); act(t, 'B1', 'lever1', 'pull');
    expect(obj(t, 'compartment')).toBeUndefined();
    act(t, 'A2', 'lever2', 'pull');
    expect(obj(t, 'compartment')).toBeDefined();
  });
});

it('sec.ashlands.rigged-pedestal (11393): the gas reaches 2" and no farther, a Monster in it is not asked, and the other Hero checks too', () => {
  const t = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => go('rigged-pedestal', { seed })).find((x) => { try { return at(x, 'pedestal', 2, 2) + at(x, 'pedestal', 1, 1.5) > 0; } catch { return false; } })!; const m = bring(t, 'mon.dire-wolf', at(t, 'pedestal', 4, 60));
  stand(t, m, at(t, 'pedestal', 1, 1)); stand(t, 'A2', at(t, 'pedestal', 2, 2)); stand(t, 'A1', at(t, 'pedestal', 1, 1.5)).start('A1');
  t.dice([20, 1], [20, 1], [20, 1]).act(t.way('pedestal', 'take'));
  expect([conds(t, 'A1'), conds(t, 'A2'), conds(t, m), t.left]).toEqual([['immobilized'], ['immobilized'], [], 0]);
});

describe('2.9.1 (876, 878): what these things are', () => {
  for (const [k, key, type] of [['rigged-pedestal', 'pedestal', 2], ['haunted-sarcophagus', 'sarcophagus', 2], ['weathered-obelisk-of-omens', 'obelisk', 3]] as const) it(`${ID(k)} (${type === 3 ? 878 : 876}): ${key} is terrain of type ${type}, and nobody walks through it`, () => {
    const t = go(k), o = obj(t, key)!;
    expect([t.s.patches.find((p) => p.obj === o.id)?.type, o.x?.pass]).toEqual([type, false]);
  });
});

it('sec.ashlands.illusory-treasure-pile (11399): the real Chest is never offered a square that nobody can use, nor one beyond 3"', () => {
  for (const seed of [1, 2, 3]) {
    const t = go('illusory-treasure-pile', { seed }), pile = [...obj(t, 'pile')!.cells!];
    stand(t, 'A1', at(t, 'pile', 1, 1)).start('A1'); t.dice([20, 20]).act(t.way('pile', 'test'));
    const q = obj(t, 'real-chest')!.sq;
    expect(Math.min(...pile.map((c) => t.gap(c, q)))).toBeLessThanOrEqual(3);
    expect(t.s.map.type[q] < 2).toBe(true);
    const ask = t.asked.find((a) => /real Treasure Chest/.test(a.title)) as unknown as { options?: { sq?: number; id: string }[] } | undefined;
    for (const x of ask?.options ?? []) expect(t.s.map.type[x.sq ?? Number(x.id)]).toBeLessThan(2);
  }
});

it('sec.ashlands.sand-covered-map-stone (11407): 2 AP of one party alone uncover nothing, and pay 1 x the unit', () => {
  const t = go('sand-covered-map-stone', { mode: 'pvpve' });
  act(t, 'A1', 'stone', 'uncover'); t.act(t.way('stone', 'uncover')); act(t, 'B1', 'stone', 'uncover');
  expect([paid(t, 'sand-covered-map-stone', 0), paid(t, 'sand-covered-map-stone', 1), !!t.no(t.way('stone', 'uncover'))]).toEqual([6, 6, false]);
});

describe('16: the Skull', () => {
  const S = 'pow.arcane.arcane-salvo';
  const cast = (d: [number, number], move: number | null, seed = 1): Scene => {
    const t = go('resonant-crystal-skull', { mode: 'pvpve', seed, rec: { A1: { powers: [S], items: [] } } });
    stand(t, 'A1', at(t, 'skull', d[0], d[1])); t.set((s) => { for (const u of s.units) { u.nrg = 20; u.hp = u.hpMax = 80; } });
    stand(t, 'B1', at(t, 'skull', d[0], d[1] + 2, (q) => q !== t.u('A1').sq));
    // The caster is somewhere else by the time that the Power is over.
    if (move !== null) { const to = at(t, 'skull', move, move + 1.5); t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Blink', on: [{ at: 'dealtDamage', once: 'adventure', do: [{ op: 'teleport', who: 'self', d: 99, los: false, where: `$sq == ${placeAt(to)}` }] }] } }]).say(String(to)); }
    t.free().ops('A1', [{ op: 'cast', p: `'${S}'` }]);
    return t;
  };
  it('sec.ashlands.resonant-crystal-skull (11412): a caster who has left by the end of the Power still cast it within 3"', () => {
    let n = 0;
    for (let seed = 1; seed < 12 && !n; seed++) { const t = cast([1, 2], 8, seed); if (!t.evs('damage').length || t.gap('skull', t.u('A1').sq) <= 3) continue; n++; expect(paid(t, 'resonant-crystal-skull')).toBe(12); }
    expect(n).toBe(1);
  });
  it('sec.ashlands.resonant-crystal-skull (11412): one who cast it 5" away and ends beside the Skull did not', () => {
    let n = 0;
    for (let seed = 1; seed < 12 && !n; seed++) { const t = cast([5, 6], 1, seed); if (!t.evs('damage').length || t.gap('skull', t.u('A1').sq) > 3) continue; n++; expect(paid(t, 'resonant-crystal-skull')).toBe(0); }
    expect(n).toBe(1);
  });
});

it('sec.ashlands.tomb-guardians-test (11418): the next Initiative roll is 2d20, and the one after it 1d20', () => {
  const t = go('tomb-guardians-test');
  act(t, 'A1', 'riddle-door', 'answer', [20, 20]); t.end().free();
  t.dice([20, 3], [20, 15]).run((g) => g.push('initiative', {}));
  expect(t.left).toBe(0);
  t.dice([20, 3]).run((g) => g.push('initiative', {}));
  expect(t.left).toBe(0);
});

it('sec.ashlands.weathered-obelisk-of-omens (11429): each party has its own attempt, and each success is paid', () => {
  const t = go('weathered-obelisk-of-omens', { mode: 'pvpve', wea: 'wea.ashlands.dust-haze' });
  for (const who of ['A1', 'B1']) { t.say('End the Weather'); act(t, who, 'obelisk', 'read', [20, 20]); }
  expect([paid(t, 'weathered-obelisk-of-omens', 0), paid(t, 'weathered-obelisk-of-omens', 1)]).toEqual([24, 24]);
  t.end(); stand(fresh(t, 'A2'), 'A2', at(t, 'obelisk', 1, 1.5)).start('A2');
  expect(t.no(t.way('obelisk', 'read'))).toBeTruthy();
});

it('sec.ashlands.sudden-sand-burial (11437): partial burial holds although something else ends Immobilized', () => {
  const t = go('sudden-sand-burial', { size: 1, rec: { A1: { items: [] } } }); t.set((s) => { s.round = 3; }).dice([20, 1], [4, 1]).fire('roundStart');
  t.ops('A1', [{ op: 'uncond', to: 'self', c: 'immobilized' }]);
  expect(conds(t, 'A1')).toEqual(['immobilized']);
  expect(t.start('A1').no(`ability:${ID('sudden-sand-burial')}#act.escape`)).toBeNull();
});

it('sec.ashlands.the-bell-beneath (11384): a Casting Check that adds SPI is no SPI Check, and leaves the Luck Point for the next one', () => {
  const t = go('the-bell-beneath', { rec: { A1: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.sign-of-warding'], items: [] } as never } });
  t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('bell-luck') }]);
  t.set((s) => { const u = s.units[t.id('A1')]; u.x = { ...u.x, bellLuck: 1 }; u.luck = 0; u.nrg = 20; u.hp = 1; }).free();
  t.start('A1').act('power:pow.divine.sign-of-warding', 'A1');
  expect(t.ev.filter((e) => e.t === 'check').map((e) => [e.kind, e.ab])).toEqual([['cast', 'SPI']]);
  expect(t.u('A1').x!.bellSpent).toBeUndefined();
  t.ops('A1', [{ op: 'check', who: 'self', ab: 'SPI' }]);
  expect(t.u('A1').x!.bellSpent).toBe(1);
});

it('sec.ashlands.scattered-legionnaires-gear (11368): each marker is rolled for by itself, so two of them can give two Daggers', () => {
  const t = go('scattered-legionnaires-gear'), n = (): number => ['A1', 'A2'].reduce((k, w) => k + t.u(w).items.filter((x) => x.e === 'wpn.dagger').reduce((m, x) => m + x.q, 0), 0), was = n();
  act(t, 'A1', 'gear1', 'examine', [6, 3]); act(t, 'A2', 'gear2', 'examine', [6, 3]);
  expect(n() - was).toBe(2);
});

it('sec.ashlands.haunted-sarcophagus (11425): what comes out has no Coin Value (11037), and there is one at APL 6 too', () => {
  const t = act(go('haunted-sarcophagus', { lvl: 6 }), 'A1', 'sarcophagus', 'open', [20, 20]);
  expect(mons(t).map((u) => [u.key, !!u.mon!.noCv])).toEqual([['mon.spectre', true]]);
});
