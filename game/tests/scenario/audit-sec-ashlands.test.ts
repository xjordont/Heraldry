// The audit of the Secondary Objectives of the Ashlands (11312-11440). Expected values come from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { losSq } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import { isEnemy } from '../../src/engine/unit.ts';
import { SCN } from '../../src/scenarios/registry.ts';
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
  // RC532 11442: "If there is no other valid target, that attack rolls its base damage dice with Disadvantage instead."
  it('sec.ashlands.prophetic-mural-fragment (11442): with no other valid target the Power stays, and its base damage dice have Disadvantage', () => {
    const t = stage(); t.set((s) => { s.units[t.id('A2')].at = 'gone'; });
    // The Casting Check, and what the base damage dice show.
    t.dice([20, 19], [12, 11], [12, 2]).say('Prophecy'); salvo(t, 'A1');
    const r = t.evs('damage.roll')[0] as unknown as { dice: { r: number; kept: boolean }[]; dis: string[] };
    expect([t.left, lost(t, 'A1'), notes(t, 'redirect'), notes(t, 'rejected'), r.dis, r.dice.map((x) => [x.r, x.kept])]).toEqual([0, 2, 0, 0, ['Prophecy of the Mural'], [[11, false], [2, true]]]);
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

it('sec.ashlands.rigged-offering-urn (11349): a Hero 2" away is not hurt (a diagonal neighbour would be: 2.6, owner), a Monster 1" away is', () => {
  const room = (x: Scene): boolean => { const c = obj(x, 'urn')!.sq; return [1, -1, x.s.map.w, -x.s.map.w].filter((d) => free(x, c + d, x.s.map.elev[c])).length > 2; };
  const t = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => go('rigged-offering-urn', { seed })).find(room)!, o = obj(t, 'urn')!, z = t.s.map.elev[o.sq], w = t.s.map.w;
  const m = bring(t, 'mon.dire-wolf', at(t, 'urn', 4, 60)), side = [1, -1, w, -w].filter((d) => free(t, o.sq + d, z));
  stand(t, m, o.sq + side[0]); stand(t, 'A2', at(t, 'urn', 2, 2)); stand(t, 'A1', o.sq + side[1]);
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
  it('sec.ashlands.restless-grave-spirit (11358): a Hero who is pushed to 3" raises them too', () => {
    // "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it." (RC532 1505)
    expect(mons(shove('restless-grave-spirit', 'grave', 4)).length).toBeGreaterThan(0);
  });
  it('sec.ashlands.the-bell-beneath (11383): "enters within 3"" by a push calls for the SPI Check', () => {
    const t = shove('the-bell-beneath', 'bell', 4, {}, [[20, 20]]);
    expect([paid(t, 'the-bell-beneath'), obj(t, 'bell')]).toEqual([18, undefined]);
  });
  it('sec.ashlands.vultures-prize (11378, R-229): a Hero pushed beside the Fallen Adventurer has not moved there, and claims nothing', () => {
    expect(paid(shove('vultures-prize', 'fallen', 2, {}, [], (t) => { t.set((s) => { s.round = 2; }).fire('roundStart'); }), 'vultures-prize')).toBe(0);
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

/** Face-down markers beside the Head. */
const faces = (t: Scene, n: number): Scene => {
  t.ops('', Array.from({ length: n }, (_, i) => ({ op: 'object', how: 'place', at: `$m${i}`, kind: 'chest', key: `m${i}`, name: `Marker ${i}`, pass: true })) as never, Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, placeAt(i)])));
  return t.set((s) => { for (const o of s.objs) if (/^m\d$/.test(o.key ?? '')) { o.secret = `face of ${o.name}`; o.known = []; } }) as Scene;
};
it('sec.ashlands.oracle-heads-cryptic-clue (11362, R-221): it shows one marker, once per party (D-780)', () => {
  const t = faces(go('oracle-heads-cryptic-clue'), 2);
  act(t.free(), 'A1', 'oracle', 'ask'); t.free().end();
  t.put('A2', 'oracle').start('A2');
  expect(t.no(t.way('oracle', 'ask'))).toBeTruthy();
  expect([0, 1].map((i) => obj(t, `m${i}`)!.known)).toEqual([[0], []]);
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
  const t = go('weathered-obelisk-of-omens', { mode: 'pvpve', wea: 'wea.ashlands.dust-haze', seed: 3 });
  for (const who of ['A1', 'B1']) { t.say('End the Weather'); act(t, who, 'obelisk', 'read', [20, 20]); }
  expect([paid(t, 'weathered-obelisk-of-omens', 0), paid(t, 'weathered-obelisk-of-omens', 1)]).toEqual([24, 24]);
  // The obelisk may stand at an edge with only two open squares beside it, and A1 and B1 hold them: A2 takes A1's.
  t.end(); const beside = t.u('A1').sq; stand(t, 'A1', at(t, 'obelisk', 6, 12)); stand(fresh(t, 'A2'), 'A2', beside).start('A2');
  expect(t.gap('obelisk', beside)).toBeLessThanOrEqual(1.5);
  expect(t.no(t.way('obelisk', 'read'))).toBeTruthy();
});

it('sec.ashlands.sudden-sand-burial (11437): partial burial holds although something else ends Immobilized', () => {
  const t = go('sudden-sand-burial', { size: 1, rec: { A1: { items: [] } } }); t.set((s) => { s.round = 3; }).dice([20, 1], [4, 1]).fire('roundStart');
  t.ops('A1', [{ op: 'uncond', to: 'self', c: 'immobilized' }]);
  expect(conds(t, 'A1')).toEqual(['immobilized']);
  expect(t.start('A1').no(`ability:${ID('sudden-sand-burial')}#act.escape`)).toBeNull();
});

it('sec.ashlands.the-bell-beneath (11384, R-278): a Casting Check of SPI is the next SPI Check, and uses up the Luck Point', () => {
  const t = go('the-bell-beneath', { rec: { A1: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.sign-of-warding'], items: [] } as never } });
  t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('bell-luck') }]);
  t.set((s) => { const u = s.units[t.id('A1')]; u.x = { ...u.x, bellLuck: 1 }; u.luck = 0; u.nrg = 20; u.hp = 1; }).free();
  t.start('A1').act('power:pow.divine.sign-of-warding', 'A1');
  expect(t.ev.filter((e) => e.t === 'check').map((e) => [e.kind, e.ab])).toEqual([['cast', 'SPI']]);
  expect(t.u('A1').x!.bellSpent).toBe(1);
  t.ops('A1', [{ op: 'check', who: 'self', ab: 'SPI' }]);
  expect(t.evs('luck').filter((e) => Number(e.now) > Number(e.was))).toHaveLength(1);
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

/* ------------------------------------------------------------------ the closer */

const placeTo = (t: Scene, who: string, q: number, op: 'teleport' | 'place' = 'teleport'): Scene => { t.ops(who, [op === 'place' ? { op, who: 'self', where: `$sq == ${placeAt(q, t.u(who).sz)}` } : { op, who: 'self', d: 99, los: false, where: `$sq == ${placeAt(q, t.u(who).sz)}` }]); if (t.ask?.point === 'square') t.answer(String(q)); expect(t.u(who).sq).toBe(q); return t; };
const noted = (t: Scene, k: string): number => t.ev.filter((e) => e.t === 'note' && (e as { k?: string }).k === k).length;
/** The first seed for which `f` finds what it needs. */
const some = <T>(f: (seed: number) => T | undefined): T => { for (let seed = 1; seed < 60; seed++) { let r: T | undefined; try { r = f(seed); } catch (e) { if (!/^no square/.test((e as Error).message)) throw e; } if (r !== undefined) return r; } throw new Error('no seed fits'); };

describe('closer, 1: the Reliquary', () => {
  it('sec.ashlands.warm-reliquary (11318): the Hero who failed may try again in their own next activation', () => {
    const t = act(go('warm-reliquary'), 'A1', 'reliquary', 'claim', [20, 1], [6, 1]); t.end().free().round();
    act(t, 'A1', 'reliquary', 'claim', [20, 20]);
    expect([has(t, 'A1', FX('reliquary')), obj(t, 'reliquary')]).toEqual([true, undefined]);
  });
  it('sec.ashlands.warm-reliquary (11317): exactly 2" is within 2", 2.5" is not, and once opened there is nothing left to open or to sell', () => {
    const t = go('warm-reliquary', { mode: 'pvpve' }); t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('reliquary') }]);
    const w = t.s.map.w, q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => i % w < w - 4 && ((i / w) | 0) < t.s.map.h - 2 && [0, 1, 2, w, w + 1, w + 2].every((d) => free(t, i + d, t.s.map.elev[i])))!;
    stand(t, 'A1', q); stand(t, 'B1', q + w + 2); const open = `ability:${FX('reliquary')}#act.open`;
    t.set((s) => { s.units[t.id('B1')].hp = s.units[t.id('B1')].hpMax = 60; });
    expect(t.start('A1').no(open, 'B1')).toBeTruthy(); t.end();
    stand(fresh(t, 'A1'), 'B1', q + 2); t.start('A1').act(open, 'B1');
    expect([lost(t, 'B1') > 0, has(t, 'A1', FX('reliquary')), !!t.no(open, 'B1')]).toEqual([true, false, true]);
    t.end().fire('battleEnd');
    expect(JSON.stringify(t.s.scen)).not.toContain('Warm Reliquary');
  });
});

describe('closer, 5: the Prophecy against a Push and a Trip', () => {
  const stage = (o: { a2?: boolean; far?: boolean } = {}): { t: Scene; q: number } => some((seed) => {
    const t = go('prophetic-mural-fragment', { mode: 'pvpve', seed, rec: { B1: { items: [] } } }), w = t.s.map.w;
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('prophecy') }]);
    const q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => i % w > 2 && i % w < w - 3 && [-2, -1, 0, 1, 2].every((x) => [0, 1, 2].every((y) => free(t, i + x + y * w, t.s.map.elev[i]))));
    if (q === undefined) return undefined;
    stand(t, 'B1', q + w); stand(t, 'A1', q + w + 1); if (o.a2 !== false) stand(t, 'A2', q + w - 1); else t.set((s) => { s.units[t.id('A2')].at = 'gone'; });
    t.set((s) => { for (const u of s.units) { u.hp = u.hpMax = 60; } });
    return { t: t.free(), q: q + w };
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): a Push at the Hero has to go to another, the Hero stays where they are, and a second Push is not asked about', () => {
    const { t, q } = stage();
    t.start('B1').dice([20, 20], [20, 20]).say('Prophecy').act('push', 'A1');
    expect([t.u('A1').sq, t.u('A2').sq !== q - 1, noted(t, 'rejected'), noted(t, 'redirect')]).toEqual([q + 1, true, 1, 1]);
    t.dice([20, 20], [20, 20]).say('Prophecy').act('push', 'A1');
    expect([t.u('A1').sq !== q + 1, noted(t, 'rejected')]).toEqual([true, 1]);
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): a Trip at an ally within 3" with nobody else to choose goes on: it has no damage dice for the Disadvantage of RC532 11442', () => {
    const { t } = stage();
    // The Hero is 3" away and out of reach, and the ally alone stands beside the enemy.
    stand(t, 'A1', t.u('A2').sq + 3); t.start('B1'); const ap = t.u('B1').ap; t.dice([20, 20], [20, 19]).say('Prophecy');
    const trip = ['trip:-1', 'trip:0'].find((k) => { try { return t.no(k, 'A2') === null; } catch { return false; } })!;
    t.act(trip, 'A2');
    // "If there is no other valid target, that attack rolls its base damage dice with Disadvantage instead." A Trip has none, and nobody is asked.
    expect([conds(t, 'A2').includes('prone'), noted(t, 'rejected'), t.u('B1').ap < ap]).toEqual([true, 0, true]);
  });
  it('sec.ashlands.prophetic-mural-fragment (11342): an ally who Pushes the Hero is no enemy, and nobody is asked', () => {
    const { t, q } = stage({ a2: false }); t.set((s) => { s.units[t.id('A2')].at = 'in'; }); stand(t, 'B1', q + 3 * t.s.map.w < t.s.map.w * t.s.map.h && free(t, q + t.s.map.w) ? q + t.s.map.w : q - t.s.map.w); stand(t, 'A2', q);
    const was = t.asked.length; t.start('A2').say('Prophecy');
    expect(t.no('push', 'A1')).toBeNull(); t.dice([20, 20], [20, 20]).act('push', 'A1'); expect(t.u('A1').sq).not.toBe(q + 1);
    expect(t.asked.slice(was).filter((a) => a.options.some((o) => /Prophecy/.test(o.label))).length).toBe(0);
  });
});

it('sec.ashlands.restless-grave-spirit (11358): the spirits stand beside that Hero and are hostile to that Hero\'s party alone; the next Hero raises nothing', () => {
  const t = some((seed) => {
    const x = go('restless-grave-spirit', { seed, mode: 'pvpve', lvl: 6 }), c = obj(x, 'grave')!.sq, z = x.s.map.elev[c];
    return (c % x.s.map.w) + 5 < x.s.map.w && [3, 4, 5].every((d) => free(x, c + d, z)) ? x : undefined;
  }), c = obj(t, 'grave')!.sq;
  // R-207 (owner): an own Shift, from 5" to 3".
  stand(t, 'A1', c + 5).glide('A1', 2, 7);
  const l = mons(t);
  expect([l.map((u) => u.key), l.every((u) => t.gap(u.sq, 'A1') <= 1.5), l.every((u) => isEnemy(t.s, u, t.u('A2'))), l.some((u) => isEnemy(t.s, u, t.u('B2')))]).toEqual([['mon.spectre', 'mon.spectre'], true, true, false]);
  t.stepIn('B2', at(t, 'grave', 2, 3));
  expect(mons(t).length).toBe(2);
});

it('sec.ashlands.oracle-heads-cryptic-clue (11362, R-221): in competitive play each party looks for itself, and only the first is paid', () => {
  const t = faces(go('oracle-heads-cryptic-clue', { mode: 'pvpve' }), 1).free() as Scene;
  act(t, 'A1', 'oracle', 'ask'); expect(obj(t, 'm0')!.known).toEqual([0]);
  act(t, 'B1', 'oracle', 'ask'); expect(obj(t, 'm0')!.known).toEqual([0, 1]);
  expect([paid(t, 'oracle-heads-cryptic-clue', 0), paid(t, 'oracle-heads-cryptic-clue', 1)]).toEqual([6, 0]);
});

describe('closer, 10: the Levers', () => {
  it('sec.ashlands.twin-levers-puzzle (11374): the later party can still be the first to have pulled both, and one lever twice is not both', () => {
    const t = go('twin-levers-puzzle', { mode: 'pvpve' });
    act(t, 'A1', 'lever1', 'pull'); t.end(); stand(fresh(t, 'A2'), 'A2', at(t, 'lever1', 1, 1.5)).start('A2');
    expect(t.no(t.way('lever1', 'pull'))).toBeTruthy();
    act(t, 'B1', 'lever2', 'pull'); expect(obj(t, 'compartment')).toBeUndefined();
    act(t, 'B2', 'lever1', 'pull'); expect(obj(t, 'compartment')).toBeDefined();
  });
  it('sec.ashlands.twin-levers-puzzle (11374, 11037): wherever the levers stand, a Hero can get beside the compartment', () => {
    for (let seed = 1; seed <= 8; seed++) { const t = go('twin-levers-puzzle', { seed }); act(t, 'A1', 'lever1', 'pull'); act(t, 'A2', 'lever2', 'pull'); expect(t.s.map.type[obj(t, 'compartment')!.sq], `seed ${seed}`).toBeLessThan(2); act(t, 'A1', 'compartment', 'open'); expect(paid(t, 'twin-levers-puzzle')).toBe(24); }
  });
});

describe('closer, 11: reaching the Fallen Adventurer', () => {
  /** R-229: they have moved to where they stand. */
  const came = (t: Scene, who: string): Scene => t.run((g) => { g.fire('moveStep', { u: t.id(who) }); }) as Scene;
  const lies = (o: SceneOpts = {}): Scene => { const t = go('vultures-prize', { mode: 'pvpve', ...o }); return t; };
  /** The marker on a chosen square, as it appears at the start of Round 2. */
  const appear = (t: Scene, q: number): Scene => t.ops('', [{ op: 'object', how: 'place', at: '$x', kind: 'fallen', key: 'fallen', name: 'Fallen Adventurer', rule: FX('fallen'), pass: true }], { x: placeAt(q) });
  const ring = (t: Scene): number => { const w = t.s.map.w; return Array.from({ length: w * t.s.map.h }, (_, i) => i).find((i) => i % w > 1 && i % w < w - 2 && [-1, 0, 1].every((x) => [-1, 0, 1].every((y) => free(t, i + x + y * w, t.s.map.elev[i]))))!; };
  it('sec.ashlands.vultures-prize (961): a Hero on a ledge 4" above the marker is not adjacent to it', () => {
    const t = lies(), q = ring(t); appear(t, q);
    t.ops('', [{ op: 'terrain', at: '$x', h: t.s.map.elev[q] + 4 }], { x: placeAt(q + 1) });
    placeTo(t, 'A1', q + 1); came(t, 'A1'); expect([t.u('A1').z - t.s.map.elev[q], paid(t, 'vultures-prize')]).toEqual([4, 0]);
    placeTo(t, 'A2', q - 1); expect(paid(t, 'vultures-prize')).toBe(0);
    came(t, 'A2'); expect(paid(t, 'vultures-prize')).toBe(12);
  });
  it('sec.ashlands.vultures-prize (11378, R-229): whoever stands beside it when it appears has not moved there, and the first who moves claims it', () => {
    const t = lies(), q = ring(t); stand(t, 'A1', q + 1); stand(t, 'B1', q - 1); appear(t, q);
    expect([paid(t, 'vultures-prize', 0), paid(t, 'vultures-prize', 1)]).toEqual([0, 0]);
    came(t, 'B1');
    expect([paid(t, 'vultures-prize', 0), paid(t, 'vultures-prize', 1)]).toEqual([0, 12]);
  });
  it('sec.ashlands.vultures-prize (11379): a Knocked Out Hero beside it reaches nothing', () => {
    const t = lies(), q = ring(t); stand(t, 'A1', q + 1); t.set((s) => { s.units[t.id('A1')].hp = 0; }); appear(t, q);
    expect([paid(t, 'vultures-prize'), !!obj(t, 'fallen')]).toEqual([0, true]);
  });
});

it('sec.ashlands.the-bell-beneath (11383, 11385): 3.5" calls for nothing, being placed at 3" does; whoever failed is not asked again, and the next Hero is', () => {
  const t = some((seed) => { const x = go('the-bell-beneath', { seed }); return at(x, 'bell', 3.5, 3.5) + at(x, 'bell', 3, 3) > 0 ? x : undefined; }), far = at(t, 'bell', 3.5, 3.5), near = at(t, 'bell', 3, 3);
  t.dice(); placeTo(t, 'A1', far);
  expect(t.evs('check').length).toBe(0);
  t.dice([20, 1]); placeTo(t, 'A1', near, 'place');
  expect([t.left, has(t, 'A1', 'mon.the-voice-beneath-the-bells.heard-the-song'), !!obj(t, 'bell'), paid(t, 'the-bell-beneath')]).toEqual([0, true, true, 0]);
  placeTo(t, 'A1', far); placeTo(t, 'A1', near); expect(t.evs('check').length).toBe(1);
  placeTo(t, 'A1', far); t.dice([20, 20]); placeTo(t, 'A2', near);
  expect([t.left, obj(t, 'bell'), paid(t, 'the-bell-beneath')]).toEqual([0, undefined, 18]);
});

it('sec.ashlands.rigged-pedestal (876, 11391): the Gemstone is taken and the pedestal stays, Impassable, with nothing more to take', () => {
  for (const d of [20, 1]) {
    const t = go('rigged-pedestal'), q = obj(t, 'pedestal')!.sq; stand(t, 'A2', at(t, 'pedestal', 5, 60)); stand(t, 'A1', at(t, 'pedestal', 1, 1)).start('A1');
    t.dice([20, d], ...(d === 1 ? [[20, 20] as [number, number]] : [])).act(t.way('pedestal', 'take'));
    const o = t.s.objs.find((x) => x.sq === q && !x.gone)!;
    expect([G2(t.s).type[q], o.kind, o.acts ?? [], t.s.map.type[q]]).toEqual([2, 'pedestal', [], 0]);
    expect(() => t.free().move(q % t.s.map.w, (q / t.s.map.w) | 0)).toThrow();
  }
});

it('sec.ashlands.resonant-crystal-skull (11412, 11413): exactly 3" is within 3" and 3.5" is not, for the Coins, the price, and the roll', () => {
  const S = 'pow.arcane.arcane-salvo', got: Record<string, number>[] = [];
  for (const d of [3, 3.5]) got.push(some((seed) => {
    const t = go('resonant-crystal-skull', { mode: 'pvpve', seed, rec: { A1: { powers: [S], items: [], talents: [] } } });
    stand(t, 'A1', at(t, 'skull', d, d)); stand(t, 'B1', at(t, 'skull', 4, 7, (q) => t.gap(q, 'A1') <= 6)); t.set((s) => { for (const u of s.units) { u.nrg = 20; u.hp = u.hpMax = 80; } });
    t.free().ops('A1', [{ op: 'cast', p: `'${S}'` }]);
    // A casting that fails is paid nothing, wherever it is made.
    if (!t.evs('cast.result').some((e) => e.ok)) { expect(paid(t, 'resonant-crystal-skull')).toBe(0); return undefined; }
    return { nrg: 20 - t.u('A1').nrg, coins: paid(t, 'resonant-crystal-skull'), d6: t.ev.filter((e) => e.t === 'roll' && (e as { ent?: string }).ent === ID('resonant-crystal-skull')).length };
  }));
  expect(got[1].nrg - got[0].nrg).toBe(1);
  expect(got.map((x) => [x.coins, x.d6 > 0])).toEqual([[12, true], [0, false]]);
});

it('sec.ashlands.haunted-sarcophagus (876): nobody enters it, neither closed nor open, and it does not block sight', () => {
  const t = go('haunted-sarcophagus'), q = obj(t, 'sarcophagus')!.sq, w = t.s.map.w, into = (): unknown => t.move(q % w, (q / w) | 0);
  stand(t, 'A1', at(t, 'sarcophagus', 1, 1)).start('A1'); expect(into).toThrow();
  t.dice([20, 20]).act(t.way('sarcophagus', 'open')); t.free();
  expect([obj(t, 'sarcophagus')?.x?.open, G2(t.s).type[q]]).toEqual([1, 2]); expect(into).toThrow();
  const x = some((seed) => { const y = go('haunted-sarcophagus', { seed }), c = obj(y, 'sarcophagus')!.sq, z = y.s.map.elev[c]; return free(y, c - 1, z) && free(y, c + 1, z) && c % w > 0 && c % w < w - 1 ? { y, c } : undefined; });
  expect(losSq(G2(x.y.s), x.c - 1, x.c + 1)).toBe(true);
});

describe('closer, 19: the obelisk', () => {
  it('sec.ashlands.weathered-obelisk-of-omens (878, 11428): it blocks sight from one side to the other, and it can be read from a diagonal', () => {
    const x = some((seed) => { const y = go('weathered-obelisk-of-omens', { seed }), c = obj(y, 'obelisk')!.sq, w = y.s.map.w, z = y.s.map.elev[c]; return c % w > 0 && c % w < w - 1 && [c - 1, c + 1, c + w + 1].every((q) => free(y, q, z)) ? { y, c, w } : undefined; });
    expect(losSq(G2(x.y.s), x.c - 1, x.c + 1)).toBe(false);
    stand(x.y, 'A1', x.c + x.w + 1).start('A1'); expect(x.y.no(x.y.way('obelisk', 'read'))).toBeNull();
  });
  it('sec.ashlands.weathered-obelisk-of-omens (11428): on ground 2" up its top is 5" up', () => {
    const t = go('weathered-obelisk-of-omens'), q = obj(t, 'obelisk')!.sq, def = SCN.secondaries.get(ID('weathered-obelisk-of-omens'))!;
    expect(t.s.patches.find((p) => p.obj === obj(t, 'obelisk')!.id)!.elev! - t.s.map.elev[q]).toBe(3);
    t.set((s) => { s.map.elev[q] = 2; for (const p of s.patches) if (p.obj === obj(t, 'obelisk')!.id) p.elev = 3; });
    def.prepare!({ s: t.s } as never, { obelisk: q });
    expect(t.s.patches.find((p) => p.obj === obj(t, 'obelisk')!.id)!.elev).toBe(5);
  });
});

describe('sweep 3', () => {
  it('sec.ashlands.prophetic-mural-fragment (11342, 17797): a Hero who is Knocked Out forces nobody, and has the Prophecy still', () => {
    const t = some((seed) => { const x = go('prophetic-mural-fragment', { mode: 'pvpve', seed, rec: { B1: { items: [] } } }), w = x.s.map.w, q = Array.from({ length: w * x.s.map.h }, (_, i) => i).find((i) => i % w > 2 && i % w < w - 5 && [-2, -1, 0, 1, 2, 3, 4].every((d) => free(x, i + d, x.s.map.elev[i]))); if (q === undefined) return undefined; stand(x, 'B1', q); stand(x, 'A2', q - 1); stand(x, 'A1', q + 2); return x; });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('prophecy') }]);
    t.set((s) => { for (const u of s.units) u.hp = u.hpMax = 60; s.units[t.id('A1')].hp = 0; }).free();
    const was = t.asked.length, q = t.u('A2').sq;
    t.start('B1').say('Prophecy').dice([20, 20], [20, 20]).act('push', 'A2');
    expect([noted(t, 'rejected'), t.u('A2').sq !== q, has(t, 'A1', FX('prophecy'))]).toEqual([0, true, true]);
    expect(t.asked.slice(was).filter((a) => a.options.some((o) => /Prophecy/.test(o.label)))).toEqual([]);
  });
  it('sec.ashlands.oracle-heads-cryptic-clue (11362, R-221): without a face-down marker it shows nothing further, and pays all the same', () => {
    const t = go('oracle-heads-cryptic-clue');
    act(t, 'A1', 'oracle', 'ask');
    expect([t.ask?.point === 'pick', paid(t, 'oracle-heads-cryptic-clue')]).toEqual([false, 6]);
    expect(t.no(t.way('oracle', 'ask'))).toBeTruthy();
  });
  it('sec.ashlands.vultures-prize (11378, 11379): the last activation of Round 3 is before the Vultures, and one square past adjacency is not there yet', () => {
    const t = go('vultures-prize'); t.until(2); const c = obj(t, 'fallen')!.sq; stand(t, 'A2', 0); t.until(3);
    const had = t.u('A1').items.filter((x) => x.e === 'pot.t1.healing-potion').reduce((k, x) => k + x.q, 0);
    const to = (d: number): void => { placeTo(t, 'A1', at(t, 'fallen', d, d)); t.run((g) => { g.fire('moveStep', { u: t.id('A1') }); }); };
    to(2); expect(paid(t, 'vultures-prize')).toBe(0);
    to(1.5);
    expect([paid(t, 'vultures-prize'), t.u('A1').items.filter((x) => x.e === 'pot.t1.healing-potion').reduce((k, x) => k + x.q, 0) - had, obj(t, 'fallen'), c >= 0]).toEqual([12, 1, undefined, true]);
    t.round(); expect(paid(t, 'vultures-prize')).toBe(12);
  });
  it('sec.ashlands.vultures-prize (961): a Hero who flies past 5" above the Fallen Adventurer has not reached them', () => {
    const t = some((seed) => { const x = go('vultures-prize', { seed }); x.until(2); const o = obj(x, 'fallen'); if (!o) return undefined; const z = x.s.map.elev[o.sq]; return o.sq % x.s.map.w > 0 && free(x, o.sq - 1, z) ? x : undefined; }), q = obj(t, 'fallen')!.sq - 1, z = t.s.map.elev[q];
    const over = (h: number): number => { t.set((s) => { const u = s.units[t.id('A1')]; u.at = 'in'; u.sq = q; u.z = z + h; }).run((g) => { g.fire('moveStep', { u: t.id('A1'), e: { trail: [q - 1, q], kind: 'fly' } }); }); return paid(t, 'vultures-prize'); };
    expect([over(5), over(1)]).toEqual([0, 12]);
  });
  it('sec.ashlands.rigged-pedestal (11393, 1924): the gas asks a Hero of the other party too; a pass resists it, and Immobilized ends with the next activation', () => {
    const t = some((seed) => { const x = go('rigged-pedestal', { mode: 'pvpve', seed }); return at(x, 'pedestal', 2, 2) >= 0 && at(x, 'pedestal', 1, 1) >= 0 ? x : undefined; });
    for (const u of ['A2', 'B2']) stand(t, u, at(t, 'pedestal', 6, 99));
    stand(t, 'B1', at(t, 'pedestal', 2, 2)); stand(t, 'A1', at(t, 'pedestal', 1, 1)).start('A1');
    t.dice([20, 1], [20, 20], [20, 1]).act(t.way('pedestal', 'take'));
    const l = ['A1', 'B1'].map((u) => conds(t, u).includes('immobilized'));
    expect([t.left, l.filter(Boolean).length, paid(t, 'rigged-pedestal', 0), paid(t, 'rigged-pedestal', 1)]).toEqual([0, 1, 30, 0]);
    const who = l[0] ? 'A1' : 'B1'; t.end(); if (who === 'A1') t.round(); fresh(t, who).start(who).end();
    expect(conds(t, who)).not.toContain('immobilized');
  });
  it('sec.ashlands.weathered-obelisk-of-omens (11430): the ended Weather stays away in later rounds, and a new result stays in its place', () => {
    const wx = (t: Scene): string[] => t.s.global.filter((x) => (x as { wx?: number }).wx === 1).map((x) => x.r);
    const e = go('weathered-obelisk-of-omens', { wea: 'wea.ashlands.dust-haze' }); expect(wx(e).length).toBeGreaterThan(0);
    e.say('End the Weather'); act(e, 'A1', 'obelisk', 'read', [20, 20]); e.free().end().round().round(); expect([wx(e), e.s.scen.wea]).toEqual([[], '']);
    const n = go('weathered-obelisk-of-omens', { wea: 'wea.ashlands.dust-haze' }); n.say('Roll a new'); act(n, 'A1', 'obelisk', 'read', [20, 20], [6, 1]);
    const now = wx(n); expect([now.length, now.some((r) => /dust-haze/.test(r)), n.left]).toEqual([1, false, 0]);
    n.free().end().round().round(); expect(wx(n)).toEqual(now);
  });
});
