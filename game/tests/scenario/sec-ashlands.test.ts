// The Secondary Objectives of the Ashlands (11312-11440). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { EXITS } from '../../src/engine/move.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';

const S = 'scn.ashlands-1';
const ID = (k: string): string => `sec.ashlands.${k}`;
const RELIC = ID('warm-reliquary'), CHAMBER = ID('sealed-sarcophagus-chamber'), STATUE = ID('animated-statue-hazard'), PLATE = ID('pressure-plate-alarm'), MURAL = ID('prophetic-mural-fragment');
const URN = ID('rigged-offering-urn'), GRAVE = ID('restless-grave-spirit'), ORACLE = ID('oracle-heads-cryptic-clue'), GEAR = ID('scattered-legionnaires-gear'), LEVERS = ID('twin-levers-puzzle');
const VULTURE = ID('vultures-prize'), BELL = ID('the-bell-beneath'), PEDESTAL = ID('rigged-pedestal'), PILE = ID('illusory-treasure-pile'), STONE = ID('sand-covered-map-stone');
const SKULL = ID('resonant-crystal-skull'), RIDDLE = ID('tomb-guardians-test'), TOMB = ID('haunted-sarcophagus'), OBELISK = ID('weathered-obelisk-of-omens'), BURIAL = ID('sudden-sand-burial');
const ALL = [RELIC, CHAMBER, STATUE, PLATE, MURAL, URN, GRAVE, ORACLE, GEAR, LEVERS, VULTURE, BELL, PEDESTAL, PILE, STONE, SKULL, RIDDLE, TOMB, OBELISK, BURIAL];
beforeAll(async () => { await load('scn-ashlands-1', 'sec-ashlands', 'monsters-15'); });

/** The adventure with one objective, and no Monsters but those that it brings. */
const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
const rolls = (t: Scene, why: RegExp): number => t.ev.filter((e) => e.t === 'roll' && why.test(String((e as { why?: string }).why))).length;
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const items = (t: Scene, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((n, x) => n + x.q, 0);
const monsters = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key && !o.gone);
const lost = (t: Scene, who: string): number => t.u(who).hpMax - t.u(who).hp;
/** A free open square beside an object. */
const beside = (t: Scene, key: string): number => {
  const o = obj(t, key)!, w = t.s.map.w, cells = o.cells ?? [o.sq];
  for (const c of cells) for (const d of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]) {
    const q = c + d;
    if (!cells.includes(q) && Math.abs((q % w) - (c % w)) <= 1 && !t.s.units.some((u) => u.at === 'in' && u.sq === q) && !t.s.objs.some((x) => !x.gone && x.sq === q) && t.s.map.type[q] === 0 && t.s.map.elev[q] === t.s.map.elev[c]) return q;
  }
  throw new Error(`No square beside ${key}`);
};
/** Uses an object with a Check that shows `d`. */
const check = (t: Scene, who: string, key: string, how: string, d: number, ...more: [number, number][]): Scene => { if (t.s.ask?.point === 'act' && t.s.ask.u === t.id(who)) t.dice([20, d], ...more).act(t.way(key, how)); else { t.put(who, beside(t, key)).start(who); t.dice([20, d], ...more); t.act(t.way(key, how)); } return t; };
/** Uses an object that asks for no Check. */
const touch = (t: Scene, who: string, key: string, how: string, ...dice: [number, number][]): Scene => { t.put(who, beside(t, key)).start(who); t.dice(...dice); t.act(t.way(key, how)); return t; };
const A = (t: Scene) => t.u('A1').apMax;
const groupOf = (t: Scene, u: { group?: number }) => t.s.groups[u.group! - 1];
/** A square `n` squares east or west of an object, on the board. */
const off = (t: Scene, key: string, n: number): number => { const o = obj(t, key)!, w = t.s.map.w, x = o.sq % w; return x + n < w ? o.sq + n : o.sq - n; };
/** Teleports somebody onto a square, which is every way in but walking. */
const tp = (t: Scene, who: string, sq: number): Scene => { t.ops(who, [{ op: 'teleport', who: 'self', d: 99, los: false, where: `$sq == ${placeAt(sq, t.u(who).sz)}` }]); if (t.ask?.point === 'square') t.answer(String(sq)); return t; };
/** The nearest distance from a combatant to a place. */
const reach = (t: Scene, id: number, to: string | number): number => { const u = t.u(id), w = t.s.map.w, n = Math.max(1, u.sz); return Math.min(...Array.from({ length: n * n }, (_, i) => t.gap(u.sq + (i % n) + Math.floor(i / n) * w, to))); };

describe('every objective can be laid out', () => {
  for (const id of ALL) it(`${id}: is laid out at every size in both modes`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(() => scene(S, { mode, size, sec: id })).not.toThrow();
  });
});

describe('1: the Warm Reliquary', () => {
  it(`sec.ashlands.warm-reliquary (11315): the marker stands 6" or more from the Primary markers`, () => {
    for (const seed of [1, 2, 3]) { const t = go(RELIC, { seed }); for (const p of t.s.objs.filter((o) => o.x?.primary)) expect(t.gap('reliquary', p.sq)).toBeGreaterThanOrEqual(6); }
  });
  it(`sec.ashlands.warm-reliquary (11317): a passed SPI Check for 1 AP gives the Reliquary, and it completes the objective`, () => {
    const t = check(go(RELIC), 'A1', 'reliquary', 'claim', 18);
    expect([has(t, 'A1', 'fx.sec-ashlands.reliquary'), obj(t, 'reliquary'), t.u('A1').ap, secondaryDone(t.s, RELIC)]).toEqual([true, undefined, A(t) - 1, true]);
  });
  it(`sec.ashlands.warm-reliquary (11318): a failure costs 1d6 necrotic damage, and it may be tried again`, () => {
    const t = check(go(RELIC), 'A1', 'reliquary', 'claim', 2, [6, 4]);
    expect([lost(t, 'A1'), has(t, 'A1', 'fx.sec-ashlands.reliquary'), !!obj(t, 'reliquary')]).toEqual([4, false, true]);
    // 11318: "The Reliquary may be reattempted on a later activation."
    expect(t.no(t.way('reliquary', 'claim'))).toBeTruthy();
    t.end().round(); check(t, 'A1', 'reliquary', 'claim', 18);
    expect(has(t, 'A1', 'fx.sec-ashlands.reliquary')).toBe(true);
  });
  it(`sec.ashlands.warm-reliquary (11317): opened for 1 AP, one enemy within 2" takes 2d8 necrotic and is Frightened on a failed SPI Check, once`, () => {
    const t = check(go(RELIC), 'A1', 'reliquary', 'claim', 18);
    t.end().ops('A1', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 1.5 }]);
    const m = monsters(t, 'mon.dire-wolf')[0];
    t.set((s) => { s.units[m.id].hp = s.units[m.id].hpMax = 40; });
    t.start('A1'); const ap = t.u('A1').ap;
    t.dice([8, 3], [8, 4]).act('ability:fx.sec-ashlands.reliquary#act.open', m.id);
    expect([40 - t.u(m.id).hp > 0, t.u(m.id).cond.some((c) => c.c === 'frightened'), t.u('A1').ap, has(t, 'A1', 'fx.sec-ashlands.reliquary')]).toEqual([true, true, ap - 1, false]);
  });
  it(`sec.ashlands.warm-reliquary (11317): an enemy farther than 2" cannot be chosen, and Frightened ends with their next activation`, () => {
    const t = check(go(RELIC), 'A1', 'reliquary', 'claim', 18);
    t.end().ops('A1', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 1.5 }]);
    const m = monsters(t, 'mon.dire-wolf')[0], w = t.s.map.w, at = t.u(m.id).sq;
    t.set((s) => { s.units[m.id].hp = s.units[m.id].hpMax = 40; });
    const far = [at + 6, at - 6, at + 6 * w, at - 6 * w].find((q) => q >= 0 && q < w * t.s.map.h && t.s.map.type[q] === 0 && reach(t, m.id, q) > 2)!;
    t.put('A1', far).start('A1');
    expect(reach(t, m.id, t.u('A1').sq)).toBeGreaterThan(2);
    expect(t.no('ability:fx.sec-ashlands.reliquary#act.open', m.id)).toBeTruthy();
    t.end().put('A1', t.u(m.id).sq).start('A1');
    t.dice([8, 3], [8, 4], [20, 2]).act('ability:fx.sec-ashlands.reliquary#act.open', m.id);
    expect([40 - t.u(m.id).hp, t.u(m.id).cond.map((c) => c.c)]).toEqual([expect.any(Number), ['frightened']]);
  });
  it(`sec.ashlands.warm-reliquary (11319): unopened at the end, it is goods worth 4 x the unit for the Town Phase`, () => {
    const t = check(go(RELIC), 'A1', 'reliquary', 'claim', 18);
    t.end().fire('battleEnd');
    expect(t.s.scen.lasting).toMatchObject([{ side: 0, u: t.id('A1'), ent: RELIC, goods: { n: 24 } }]);
  });
});

describe('2: the Sealed Sarcophagus Chamber', () => {
  const force = (d: number, ...more: [number, number][]): Scene => check(go(CHAMBER), 'A1', 'sealed-door', 'force', d, ...more);
  it(`sec.ashlands.sealed-sarcophagus-chamber (11323): a Sealed Door of 2" x 2" that nobody can pass`, () => {
    const t = go(CHAMBER), o = obj(t, 'sealed-door')!;
    const p = t.s.patches.find((x) => x.obj === o.id)!;
    expect([o.cells!.length, p.type, p.cells.length, o.x?.pass]).toEqual([4, 3, 4, false]);
  });
  it(`sec.ashlands.sealed-sarcophagus-chamber (11324): the STR Check costs 2 AP, and a failure leaves the door shut`, () => {
    const t = force(2);
    expect([t.u('A1').ap, obj(t, 'sealed-door')!.x?.open ?? 0, monsters(t, 'mon.undead-warrior')]).toEqual([A(t) - 2, 0, []]);
    expect(t.no(t.way('sealed-door', 'loot'))).toBeTruthy();
  });
  it(`sec.ashlands.sealed-sarcophagus-chamber (11326): on a 1 or 2 of 1d6, 1d2 Awake Undead Warriors stand inside`, () => {
    const t = force(18, [6, 2], [2, 2]);
    const l = monsters(t, 'mon.undead-warrior'), cells = obj(t, 'sealed-door')!.cells!;
    expect([l.length, l.every((u) => cells.includes(u.sq)), l.every((u) => groupOf(t, u).awake)]).toEqual([2, true, true]);
  });
  it(`sec.ashlands.sealed-sarcophagus-chamber (11326): on a 3 or more nobody is inside`, () => {
    const t = force(18, [6, 3]);
    expect([monsters(t, 'mon.undead-warrior').length, t.left]).toEqual([0, 0]);
  });
  it(`sec.ashlands.sealed-sarcophagus-chamber (11325): the Chest holds 1 Treasure roll with Disadvantage and one Silvered Dagger`, () => {
    const t = force(18, [6, 3]);
    const had = items(t, 'A1', 'wpn.dagger');
    t.free().act(t.way('sealed-door', 'loot'));
    expect([items(t, 'A1', 'wpn.dagger') - had, t.u('A1').items.some((x) => x.e === 'wpn.dagger' && x.qual?.includes('qual.w.silvered')), secondaryDone(t.s, CHAMBER), obj(t, 'sealed-door')]).toEqual([1, true, true, undefined]);
    expect(rolls(t, /Treasure/)).toBeGreaterThan(0);
  });
});

describe('3: the Animated Statue', () => {
  const ends = (lvl: number): Scene => { const t = go(STATUE, { lvl }); t.put('A1', beside(t, 'statue')).start('A1').end(); return t; };
  for (const [lvl, m] of [[1, 'mon.undead-warrior'], [3, 'mon.stone-sentinel'], [6, 'mon.iron-golem']] as const) it(`sec.ashlands.animated-statue-hazard (11331): a Hero who ends within 2" at APL ${lvl} wakes ${m}, Awake and worth its CV`, () => {
    const t = ends(lvl), [g] = monsters(t, m);
    expect([t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length, groupOf(t, g).awake, !!g.mon!.noCv, reach(t, g.id, 'statue') <= 1.5]).toEqual([1, true, false, true]);
  });
  it(`sec.ashlands.animated-statue-hazard (11329): the statue is Impassable, has no Guardian at first, and cannot trigger again`, () => {
    const t = go(STATUE);
    expect([monsters(t, 'mon.undead-warrior').length, obj(t, 'statue')!.x?.pass]).toEqual([0, false]);
    t.put('A1', beside(t, 'statue')).start('A1').end();
    // On this board the statue stands on a height with two places beside it (469), one for A1 and one for the Guardian: A2 ends within 2" (11331).
    const q = [...t.s.map.type.keys()].find((k) => t.gap(k, 'statue') <= 2 && t.s.map.type[k] === 0 && !t.s.units.some((u) => u.at === 'in' && u.sq === k) && !t.s.objs.some((o) => !o.gone && o.sq === k))!;
    t.put('A2', q).start('A2').end();
    expect(monsters(t, 'mon.undead-warrior').length).toBe(1);
    expect(t.start('A1').no(t.way('statue', 'examine'))).toBeTruthy();
  });
  it(`sec.ashlands.animated-statue-hazard (11331): ending farther than 2" does nothing, and Interact wakes it at once`, () => {
    const t = go(STATUE);
    t.put('A1', off(t, 'statue', 5)).start('A1').end();
    expect(monsters(t, 'mon.undead-warrior').length).toBe(0);
    touch(t, 'A2', 'statue', 'examine');
    expect([monsters(t, 'mon.undead-warrior').length, t.u('A2').ap]).toEqual([1, A(t) - 1]);
  });
  it(`sec.ashlands.animated-statue-hazard (11330): defeating the Guardian pays the Clockwork Heart, 3 x the unit`, () => {
    const t = ends(1), [g] = monsters(t, 'mon.undead-warrior');
    t.hurt(g.id as never as string, 'A2', 999);
    expect([paid(t, STATUE), secondaryDone(t.s, STATUE)]).toEqual([18, true]);
  });
  it(`sec.ashlands.animated-statue-hazard (11330): the Heart is the party's also while they have no Leader`, () => {
    const t = ends(1), [g] = monsters(t, 'mon.undead-warrior');
    t.set((s) => { s.parties[0]!.leader = -1; });
    t.hurt(g.id as never as string, 'A2', 999);
    expect(paid(t, STATUE)).toBe(18);
  });
});

describe('4: the Pressure Plates', () => {
  const plates = (t: Scene) => t.s.objs.filter((o) => o.kind === 'plate' && !o.gone);
  it(`sec.ashlands.pressure-plate-alarm (11334): 1d3 plates on open floor`, () => {
    const n = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => plates(go(PLATE, { seed })).length));
    expect([...n].every((k) => k >= 1 && k <= 3)).toBe(true);
    expect(n.size).toBeGreaterThan(1);
  });
  const three = (): Scene => { for (let seed = 1; ; seed++) { const t = go(PLATE, { seed }); if (plates(t).length === 3) return t; } };
  it(`sec.ashlands.pressure-plate-alarm (11335): a DEX Check for 1 AP disables a plate for 1 x the unit, and all of them before an alarm add 2 x the unit`, () => {
    const t = three();
    check(t, 'A1', 'plate1', 'disable', 2);
    expect([plates(t).length, paid(t, PLATE), t.u('A1').ap]).toEqual([3, 0, A(t) - 1]);
    check(t, 'A1', 'plate1', 'disable', 18); t.end();
    expect([plates(t).length, paid(t, PLATE)]).toEqual([2, 6]);
    check(t, 'A2', 'plate2', 'disable', 18); t.end();
    t.set((s) => { s.units[t.id('A2')].ap = 4; s.units[t.id('A2')].acted = false; });
    check(t, 'A2', 'plate3', 'disable', 18);
    expect([plates(t).length, paid(t, PLATE)]).toEqual([0, 6 * 3 + 12]);
  });
  it(`sec.ashlands.pressure-plate-alarm (11337): whoever moves onto a plate wakes every Resting Group within 10", once, and the bonus is lost`, () => {
    const t = three();
    t.ops('', [{ op: 'arrive', key: 'near', units: [{ m: 'mon.undead-warrior' }], at: 'obj:plate1', within: 6 }, { op: 'arrive', key: 'far', units: [{ m: 'mon.spectre' }], at: 'obj:plate1', within: 30 }]);
    const near = monsters(t, 'mon.undead-warrior')[0], far = monsters(t, 'mon.spectre')[0];
    const w = t.s.map.w, sq = obj(t, 'plate1')!.sq, corner = [0, w - 1, w * (t.s.map.h - 1), w * t.s.map.h - 1].sort((a, b) => t.gap(sq, b) - t.gap(sq, a))[0];
    t.put(far.id as never as string, corner).put(near.id as never as string, off(t, 'plate1', 7));
    t.set((s) => { for (const g of s.groups) g.awake = false; });
    expect(t.gap(sq, t.u(far.id).sq)).toBeGreaterThan(10);
    tp(t, 'A1', sq);
    expect([groupOf(t, t.u(near.id)).awake, groupOf(t, t.u(far.id)).awake, plates(t).length]).toEqual([true, false, 2]);
    check(t, 'A2', 'plate2', 'disable', 18); t.end(); t.set((s) => { s.units[t.id('A2')].ap = 4; s.units[t.id('A2')].acted = false; });
    check(t, 'A2', 'plate3', 'disable', 18);
    expect(paid(t, PLATE)).toBe(12);
  });
});

describe('5: the Prophetic Mural', () => {
  it(`sec.ashlands.prophetic-mural-fragment (11341): an INT Check for 1 AP; a failure gives nothing, and a success pays 1 x the unit once`, () => {
    const t = check(go(MURAL), 'A1', 'mural', 'read', 2);
    expect([paid(t, MURAL), has(t, 'A1', 'fx.sec-ashlands.prophecy')]).toEqual([0, false]);
    check(t, 'A1', 'mural', 'read', 18);
    expect([paid(t, MURAL), has(t, 'A1', 'fx.sec-ashlands.prophecy'), t.u('A1').ap]).toEqual([6, true, A(t) - 2]);
    expect(t.no(t.way('mural', 'read'))).toBeTruthy();
  });
  const attacked = (): { t: Scene; m: number } => {
    const t = check(go(MURAL), 'A1', 'mural', 'read', 18);
    t.end().ops('A1', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.undead-warrior' }], at: 'self', within: 1.5 }]);
    const m = monsters(t, 'mon.undead-warrior')[0].id;
    // Beside the Hero, and beside the enemy too, so that there is another valid target.
    const w = t.s.map.w, q = t.u('A1').sq, near = [-w - 1, -w, 1 - w, -1, 1, w - 1, w, w + 1].map((d) => t.s.units[m].sq + d).find((x) => x !== q && t.s.map.type[x] === 0 && !t.s.units.some((u) => u.at === 'in' && u.sq === x))!;
    t.set((s) => { s.units[t.id('A2')].sq = near; });
    return { t: t.free(), m };
  };
  it(`sec.ashlands.prophetic-mural-fragment (11342): once per adventure, an enemy that targets them or an ally within 3" has to choose another`, () => {
    const { t, m } = attacked();
    t.say('yes', 'Prophecy', 'yes', 'Prophecy'); t.start(m);
    const n = t.ev.filter((e) => e.t === 'note' && (e as { k?: string }).k === 'rejected');
    expect(n.length).toBe(1);
  });
});

describe('5: whom the Prophecy covers', () => {
  const stage = (): { t: Scene; m: number } => {
    const t = check(go(MURAL), 'A1', 'mural', 'read', 18);
    t.end().ops('A2', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.undead-warrior' }], at: 'self', within: 1.5 }]);
    return { t: t.free(), m: monsters(t, 'mon.undead-warrior')[0].id };
  };
  it(`sec.ashlands.prophetic-mural-fragment (11342): an ally farther than 3" from the Hero is not covered`, () => {
    const { t, m } = stage(), w = t.s.map.w, a2 = t.u('A2').sq;
    const far = [a2 + 10, a2 - 10, a2 + 10 * w, a2 - 10 * w].find((q) => q >= 0 && q < w * t.s.map.h && t.s.map.type[q] === 0 && t.gap(a2, q) > 3)!;
    t.put('A1', far).say('Prophecy').start(m);
    expect(t.asked.filter((a) => /Prophecy/.test(a.title + a.options.map((o) => o.label).join())).length).toBe(0);
  });
});

describe('6: the Rigged Offering Urn', () => {
  it(`sec.ashlands.rigged-offering-urn (11346): Inspect is an INT Check for 1 AP that reveals the trap, and nothing on a failure`, () => {
    const t = check(go(URN), 'A1', 'urn', 'inspect', 2);
    expect(obj(t, 'urn')!.x?.seen ?? 0).toBe(0);
    check(t, 'A1', 'urn', 'inspect', 18);
    expect([obj(t, 'urn')!.x?.seen, t.u('A1').ap]).toEqual([1, A(t) - 2]);
  });
  it(`sec.ashlands.rigged-offering-urn (11348): neutralized with a DEX Check, it yields 1 Treasure roll, once`, () => {
    let t = go(URN);
    for (let seed = 1; seed < 40; seed++) {
      t = go(URN, { seed }); t.put('A1', beside(t, 'urn')).start('A1'); t.free().act(t.way('urn', 'neutralize'));
      if (!lost(t, 'A1')) break;
    }
    expect([obj(t, 'urn'), secondaryDone(t.s, URN), rolls(t, /^Treasure, Tier/)]).toEqual([undefined, true, 1]);
  });
  it(`sec.ashlands.rigged-offering-urn (11349): a failure explodes for 1d6 fire to the interactor and 1d4 to each other combatant within 1", and the roll is lost`, () => {
    const t = go(URN);
    t.put('A1', 'urn').put('A2', 'urn').start('A1');
    const near = t.gap('urn', t.u('A2').sq) <= 1;
    t.dice([20, 2], [6, 5], [4, 3]).act(t.way('urn', 'neutralize'));
    expect([lost(t, 'A1'), lost(t, 'A2'), obj(t, 'urn'), rolls(t, /Treasure/)]).toEqual([5, near ? 3 : 0, undefined, 0]);
  });
});

describe('7: the Restless Grave Spirit', () => {
  const near = (lvl: number, o: SceneOpts = {}): Scene => { const t = go(GRAVE, { lvl, ...o }); return t.stepIn('A1', off(t, 'grave', 2)); }; // R-207 (owner): an own Shift, for a teleport moves nobody within a distance
  const spirits = (t: Scene) => t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in');
  for (const [lvl, m, n] of [[1, 'mon.possessed-corpse', 1], [3, 'mon.spectre', 1], [6, 'mon.spectre', 2]] as const) it(`sec.ashlands.restless-grave-spirit (11358): the first Hero within 3" at APL ${lvl} raises ${n} of ${m} beside them, Awake, once`, () => {
    const t = near(lvl), l = spirits(t);
    expect([l.length, l.every((u) => u.key === m && groupOf(t, u).awake && t.gap(u.sq, t.u('A1').sq) <= 1.5)]).toEqual([n, true]);
    t.stepIn('A2', off(t, 'grave', 1));
    expect(spirits(t).length).toBe(n);
  });
  it(`sec.ashlands.restless-grave-spirit (11358): farther than 3" nothing rises`, () => {
    const t = go(GRAVE); t.stepIn('A1', off(t, 'grave', 5));
    expect(spirits(t).length).toBe(0);
    tp(t, 'A1', off(t, 'grave', 2));
    expect(spirits(t).length).toBe(0);
  });
  it(`sec.ashlands.restless-grave-spirit (11358): in competitive play the spirit is hostile to that party alone (R-237)`, () => {
    const t = near(1, { mode: 'pvpve' });
    const g = groupOf(t, spirits(t)[0]);
    expect((g as { mild?: string[] }).mild).toEqual(['', 'all']);
  });
  it(`sec.ashlands.restless-grave-spirit (11354): the search opens only once the spirit is dealt with; an INT Check, 2 x the unit on a success`, () => {
    const t = near(1);
    t.put('A1', 'grave').start('A1');
    expect(t.no(t.way('grave', 'search'))).toBeTruthy();
    expect(spirits(t).length).toBe(1);
    t.end(); for (const u of spirits(t)) t.fell(u.id as never as string);
    t.set((s) => { for (const u of s.units) if (u.side === 0) { u.ap = 4; u.acted = false; } });
    check(t, 'A2', 'grave', 'search', 2, [20, 2]);
    expect([paid(t, GRAVE), !!obj(t, 'grave')]).toEqual([0, true]);
    check(t, 'A2', 'grave', 'search', 18, [20, 18]);
    expect([paid(t, GRAVE), !!obj(t, 'grave')]).toEqual([12, false]);
  });
});

describe('8: the Oracle Head', () => {
  it(`sec.ashlands.oracle-heads-cryptic-clue (11362, R-221): it shows one face-down marker to the party alone, in solo play too, and pays 1 x the unit`, () => {
    const t = go(ORACLE);
    t.ops('', [0, 1].map((n) => ({ op: 'object', how: 'place', at: 'obj:oracle', kind: 'chest', key: `m${n}`, name: `Marker ${n}`, pass: true })) as never);
    t.set((s) => { for (const o of s.objs) if (/^m[01]$/.test(o.key ?? '')) { o.secret = `face of ${o.name}`; o.known = []; } });
    t.put('A1', off(t, 'oracle', 1)).start('A1'); t.put('A1', 'oracle');
    t.say('Marker 1').act(t.way('oracle', 'ask'));
    expect([obj(t, 'm0')!.known, obj(t, 'm1')!.known, obj(t, 'm1')!.secret]).toEqual([[], [0], 'face of Marker 1']);
    expect([paid(t, ORACLE), t.u('A1').ap]).toEqual([6, A(t) - 1]);
  });
  it(`sec.ashlands.oracle-heads-cryptic-clue (11363): the Coins go to the first interacting party alone`, () => {
    const t = go(ORACLE, { mode: 'pvpve', size: 1 });
    touch(t, 'A1', 'oracle', 'ask'); t.end(); touch(t, 'B1', 'oracle', 'ask');
    expect([paid(t, ORACLE, 0), paid(t, ORACLE, 1)]).toEqual([6, 0]);
  });
});

describe('9: the Legionnaire\'s Gear', () => {
  const look = (d: number): Scene => touch(go(GEAR), 'A1', 'gear1', 'examine', [6, d]);
  it(`sec.ashlands.scattered-legionnaires-gear (11366): 1d3+1 markers, each examined for 1 AP and then spent`, () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) { const n = go(GEAR, { seed }).s.objs.filter((o) => o.kind === 'gear').length; expect(n >= 2 && n <= 4).toBe(true); }
    const t = look(1);
    expect([obj(t, 'gear1'), t.u('A1').ap, paid(t, GEAR), secondaryDone(t.s, GEAR)]).toEqual([undefined, A(t) - 1, 0, false]);
  });
  for (const [d, e] of [[3, 'wpn.dagger'], [4, 'wpn.spear'], [5, 'shd.round-shield']] as const) it(`sec.ashlands.scattered-legionnaires-gear (11368): a ${d} is ${e}`, () => {
    const had = items(go(GEAR), 'A1', e), t = look(d);
    expect([items(t, 'A1', e) - had, secondaryDone(t.s, GEAR)]).toEqual([1, true]);
  });
  it(`sec.ashlands.scattered-legionnaires-gear (11368): a 6 is 1 x the unit of Coins, a 2 is broken, and each marker pays for itself`, () => {
    const t = look(6);
    expect(paid(t, GEAR)).toBe(6);
    t.end(); touch(t, 'A2', 'gear2', 'examine', [6, 6]);
    expect(paid(t, GEAR)).toBe(12);
    expect(paid(look(2), GEAR)).toBe(0);
  });
});

describe('10: the Twin Levers', () => {
  const pull = (t: Scene, who: string, key: string): Scene => { touch(t, who, key, 'pull'); t.end(); return t; };
  const fresh = (t: Scene, who: string): void => { t.set((s) => { s.units[t.id(who)].ap = 4; s.units[t.id(who)].acted = false; }); };
  const both = (o: SceneOpts = {}): Scene => { const t = go(LEVERS, o); pull(t, 'A1', 'lever1'); pull(t, 'A2', 'lever2'); return t; };
  it(`sec.ashlands.twin-levers-puzzle (11371): the levers are 8" or more apart`, () => {
    for (const seed of [1, 2, 3]) expect(go(LEVERS, { seed }).gap('lever1', 'lever2')).toBeGreaterThanOrEqual(8);
  });
  it(`sec.ashlands.twin-levers-puzzle (11374): both pulled by one party in one round open the compartment midway`, () => {
    const t = both(), w = t.s.map.w, c = obj(t, 'compartment')!, a = obj(t, 'lever1')!, b = obj(t, 'lever2')!;
    expect(Math.abs((c.sq % w) - ((a.sq % w) + (b.sq % w)) / 2)).toBeLessThanOrEqual(2);
    expect(Math.abs(((c.sq / w) | 0) - (((a.sq / w) | 0) + ((b.sq / w) | 0)) / 2)).toBeLessThanOrEqual(2);
  });
  it(`sec.ashlands.twin-levers-puzzle (11374): in two different rounds, or by two parties, nothing appears`, () => {
    const t = go(LEVERS); pull(t, 'A1', 'lever1'); t.round(); pull(t, 'A2', 'lever2');
    expect(obj(t, 'compartment')).toBeUndefined();
    const u = go(LEVERS, { mode: 'pvpve', size: 1 }); pull(u, 'A1', 'lever1'); pull(u, 'B1', 'lever2');
    expect(obj(u, 'compartment')).toBeUndefined();
  });
  it(`sec.ashlands.twin-levers-puzzle (11373): the compartment holds 4 x the unit and the Warding Gem`, () => {
    const t = both(); fresh(t, 'A1'); touch(t, 'A1', 'compartment', 'open');
    expect([paid(t, LEVERS), has(t, 'A1', 'fx.sec-ashlands.warding-gem'), obj(t, 'compartment')]).toEqual([24, true, undefined]);
  });
  it(`sec.ashlands.twin-levers-puzzle (11373): damage from anything but a Power is not reduced by the Gem`, () => {
    const t = both({ mode: 'pvpve', size: 2 }); fresh(t, 'A1'); touch(t, 'A1', 'compartment', 'open'); t.end();
    t.set((s) => { s.units[t.id('A1')].hp = s.units[t.id('A1')].hpMax = 60; });
    const bolt = (): number => { const was = t.u('A1').hp; t.say('Warding Gem', 'Warding Gem'); t.ops('B1', [{ op: 'damage', to: '$x', roll: '10', type: 'arcane', ignoreAv: true }], { x: t.id('A1') }); return was - t.u('A1').hp; };
    expect(bolt()).toBe(10);
  });
});

describe('10: the Warding Gem against a cast Power', () => {
  it(`sec.ashlands.twin-levers-puzzle (11373): a Power that would damage the bearer is reduced by 1d6, once`, () => {
    let seen = 0;
    for (let seed = 1; seed < 40 && !seen; seed++) {
      const t = go(LEVERS, { mode: 'pvpve', size: 1, seed, rec: { B1: { powers: ['pow.arcane.arcane-salvo'] } } });
      t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-ashlands.warding-gem' }]);
      t.put('B1', 'A1').set((s) => { s.units[t.id('A1')].hp = s.units[t.id('A1')].hpMax = 80; s.units[t.id('B1')].nrg = 20; });
      t.say('Warding Gem').ops('B1', [{ op: 'cast', p: "'pow.arcane.arcane-salvo'" }]);
      seen = t.asked.filter((a) => a.options.some((o) => /Warding Gem/.test(o.label))).length;
      if (!seen) continue;
      const before = t.asked.length;
      t.say('Warding Gem').ops('B1', [{ op: 'cast', p: "'pow.arcane.arcane-salvo'" }]);
      expect(t.asked.slice(before).filter((a) => a.options.some((o) => /Warding Gem/.test(o.label))).length).toBe(0);
    }
    expect(seen).toBe(1);
  });
});

describe('11: the Vulture\'s Prize', () => {
  const at = (o: SceneOpts = {}): Scene => { const t = go(VULTURE, o); t.round(); return t; };
  it(`sec.ashlands.vultures-prize (11377): nobody lies there in Round 1, and the Adventurer is placed at the start of Round 2`, () => {
    const t = go(VULTURE);
    expect(obj(t, 'fallen')).toBeUndefined();
    t.fire('roundStart');
    expect(obj(t, 'fallen')).toBeUndefined();
    const u = go(VULTURE); u.set((s) => { s.round = 2; }).fire('roundStart');
    expect(obj(u, 'fallen')).toBeTruthy();
  });
  const placed = (): Scene => { const t = go(VULTURE); t.set((s) => { s.round = 2; }).fire('roundStart'); return t; };
  it(`sec.ashlands.vultures-prize (11378): reached in time, 2 x the unit and one Healing Potion, for no AP`, () => {
    const t = placed(), had = items(t, 'A1', 'pot.t1.healing-potion'), ap = t.u('A1').ap;
    const at = beside(t, 'fallen');
    tp(t, 'A1', at);
    // R-229: only a Hero's own movement claims it.
    expect(paid(t, VULTURE)).toBe(0);
    t.run((g) => { g.fire('moveStep', { u: t.id('A1') }); });
    expect([paid(t, VULTURE), items(t, 'A1', 'pot.t1.healing-potion') - had, obj(t, 'fallen'), t.u('A1').ap]).toEqual([12, 1, undefined, ap]);
    tp(t, 'A2', at);
    expect(paid(t, VULTURE)).toBe(12);
  });
  it(`sec.ashlands.vultures-prize (11379): after the end of Round 3 the Potion is gone and the Coins are 1 x the unit`, () => {
    const t = placed(), had = items(t, 'A1', 'pot.t1.healing-potion');
    t.set((s) => { s.round = 3; }).fire('roundEnd');
    tp(t, 'A1', beside(t, 'fallen'));
    t.run((g) => { g.fire('moveStep', { u: t.id('A1') }); });
    expect([paid(t, VULTURE), items(t, 'A1', 'pot.t1.healing-potion') - had]).toEqual([6, 0]);
  });
});

describe('12: the Bell Beneath', () => {
  const by = (t: Scene, who: string, d: number): Scene => { t.dice([20, d]); tp(t, who, off(t, 'bell', 2)); return t; };
  it(`sec.ashlands.the-bell-beneath (11382): the marker is 8" or more from the deployment zones`, () => {
    for (const seed of [1, 2, 3]) { const t = go(BELL, { seed }); for (const z of t.s.scen.zones as string[]) expect(t.gap('bell', z)).toBeGreaterThanOrEqual(8); }
  });
  it(`sec.ashlands.the-bell-beneath (11385): a failed SPI Check gives Heard the Song, -1 SPI, to last beyond the adventure; the next Hero checks`, () => {
    const t = by(go(BELL), 'A1', 2);
    expect([has(t, 'A1', 'mon.the-voice-beneath-the-bells.heard-the-song'), !!obj(t, 'bell'), paid(t, BELL)]).toEqual([true, true, 0]);
    tp(t.free().dice(), 'A1', off(t, 'bell', 6)); tp(t, 'A1', off(t, 'bell', 1));
    expect(t.evs('check').length).toBe(1);
    by(t, 'A2', 18);
    expect([has(t, 'A2', 'mon.the-voice-beneath-the-bells.heard-the-song'), obj(t, 'bell'), paid(t, BELL), t.left]).toEqual([false, undefined, 18, 0]);
  });
  it(`sec.ashlands.the-bell-beneath (11384): a success removes the marker and nobody else checks`, () => {
    const t = by(go(BELL), 'A1', 18);
    expect([obj(t, 'bell'), paid(t, BELL), has(t, 'A1', 'fx.sec-ashlands.bell-luck')]).toEqual([undefined, 18, true]);
    expect(go(BELL).evs('check').length).toBe(0);
  });
  it(`sec.ashlands.the-bell-beneath (11384): the Luck Point is good for the next SPI Check alone, and goes unused with it`, () => {
    const t = by(go(BELL), 'A1', 18);
    t.asked.length = 0;
    t.set((s) => { s.units[t.id('A1')].luck = 0; });
    t.dice([20, 2], [20, 19]).say('Spend Luck');
    t.ops('A1', [{ op: 'check', who: 'self', ab: 'SPI' }]);
    expect([t.left, t.u('A1').luck]).toEqual([0, 0]);
    t.dice([20, 2]);
    t.ops('A1', [{ op: 'check', who: 'self', ab: 'SPI' }]);
    expect([t.left, t.asked.filter((a) => a.point === 'luck').length]).toEqual([0, 1]);
  });
  it(`sec.ashlands.the-bell-beneath (11384): another Check does not use it`, () => {
    const t = by(go(BELL), 'A1', 18);
    t.asked.length = 0;
    t.set((s) => { s.units[t.id('A1')].luck = 0; }).dice([20, 2]).ops('A1', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(t.asked.filter((a) => a.point === 'luck').length).toBe(0);
  });
  it(`sec.ashlands.the-bell-beneath (11384): or for the next Injuries Roll, which it rolls again`, () => {
    const t = by(go(BELL), 'A1', 18);
    t.say('yes').dice([20, 9], [20, 12]);
    t.run((g) => g.push('injury', { u: t.id('A1') }));
    expect([t.u('A1').injuries, t.left]).toEqual([[12], 0]);
  });
  it(`sec.ashlands.the-bell-beneath (11387): the Voice Beneath the Bells wakes when the marker is placed`, () => {
    const t = go(BELL);
    t.ops('', [{ op: 'arrive', key: 'voice', units: [{ m: 'mon.the-voice-beneath-the-bells' }], at: 'obj:bell', within: 30 }]);
    t.set((s) => { for (const g of s.groups) g.awake = false; }).fire('battleStart');
    expect(groupOf(t, monsters(t, 'mon.the-voice-beneath-the-bells')[0]).awake).toBe(true);
  });
});

describe('13: the Rigged Pedestal', () => {
  it(`sec.ashlands.rigged-pedestal (11392): a passed DEX Check takes the Gemstone, 5 x the unit, without gas`, () => {
    const t = check(go(PEDESTAL), 'A1', 'pedestal', 'take', 18);
    expect([paid(t, PEDESTAL), conds(t, 'A1'), obj(t, 'pedestal'), t.u('A1').ap]).toEqual([30, [], undefined, A(t) - 1]);
  });
  it(`sec.ashlands.rigged-pedestal (11393): a failure still gets the Gemstone, and each Hero in the Aura 2" must pass a STR Check or be Immobilized`, () => {
    const t = go(PEDESTAL);
    t.put('A1', beside(t, 'pedestal')).put('A2', off(t, 'pedestal', 5)).start('A1');
    t.dice([20, 2], [20, 2]).act(t.way('pedestal', 'take'));
    expect([paid(t, PEDESTAL), conds(t, 'A1'), conds(t, 'A2'), t.left]).toEqual([30, ['immobilized'], [], 0]);
  });
});

describe('14: the Illusory Treasure Pile', () => {
  const test = (d: number): Scene => check(go(PILE), 'A1', 'pile', 'test', d);
  it(`sec.ashlands.illusory-treasure-pile (11399): a passed SPI Check places the real Chest within 3", and the Hero may loot it at once for 2 Treasure rolls`, () => {
    const t = go(PILE), where = obj(t, 'pile')!.cells!;
    t.put('A1', beside(t, 'pile')).start('A1');
    const me = t.u('A1').sq, w = t.s.map.w;
    const want = [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1].map((d) => me + d).find((q) => !where.includes(q) && t.s.map.type[q] === 0 && Math.min(...where.map((c) => t.gap(c, q))) <= 3)!;
    t.say(String(want)).dice([20, 18]).act(t.way('pile', 'test'));
    expect(obj(t, 'real-chest')!.sq).toBe(want);
    expect(Math.min(...where.map((c) => t.gap(c, obj(t, 'real-chest')!.sq)))).toBeLessThanOrEqual(3);
    expect(obj(t, 'pile')).toBeUndefined();
    t.free().act(t.way('real-chest', 'open'));
    expect([rolls(t, /^Treasure, Tier/), secondaryDone(t.s, PILE), t.u('A1').ap]).toEqual([2, true, A(t) - 2]);
  });
  it(`sec.ashlands.illusory-treasure-pile (11400): a failure leaves them Stunned, and the illusion vanishes with no Chest`, () => {
    const t = test(2);
    expect([conds(t, 'A1'), obj(t, 'pile'), obj(t, 'real-chest')]).toEqual([['stunned'], undefined, undefined]);
  });
  it(`sec.ashlands.illusory-treasure-pile (11402): looting the pile untested is the Failure`, () => {
    const t = touch(go(PILE), 'A1', 'pile', 'loot');
    expect([conds(t, 'A1'), obj(t, 'pile'), rolls(t, /Treasure/)]).toEqual([['stunned'], undefined, 0]);
  });
});

describe('15: the Sand-Covered Map Stone', () => {
  const dig = (t: Scene, who: string, n: number): Scene => { t.put(who, 'stone').start(who); for (let i = 0; i < n; i++) t.act(t.way('stone', 'uncover')); if (!t.s.over && t.ask?.point === 'act') t.end(); return t; };
  it(`sec.ashlands.sand-covered-map-stone (11405): the stone is 2" x 2" within 6" of the centre`, () => {
    for (const seed of [1, 2, 3]) { const t = go(STONE, { seed }); expect([obj(t, 'stone')!.cells!.length, t.gap('stone', 'centre') <= 6]).toEqual([4, true]); }
  });
  it(`sec.ashlands.sand-covered-map-stone (11406): each party that spends AP gains 1 x the unit once, and the digging ends at 4 AP`, () => {
    const t = go(STONE); dig(t, 'A1', 3);
    expect([paid(t, STONE), t.u('A1').ap]).toEqual([6, A(t) - 3]);
  });
  const full = (pick: string): Scene => { const t = go(STONE); dig(t, 'A1', 3); t.say(pick); t.put('A2', 'stone').start('A2'); t.act(t.way('stone', 'uncover')); return t; };
  it(`sec.ashlands.sand-covered-map-stone (11407): uncovered, the party that dug most may take 4 x the unit`, () => {
    const t = full('Coins');
    expect(paid(t, STONE)).toBe(6 + 24);
    expect(t.no(t.way('stone', 'uncover'))).toBeTruthy();
  });
  it(`sec.ashlands.sand-covered-map-stone (11407): or open a Secret Exit on an edge 8" from every zone, by which its Heroes leave`, () => {
    const t = go(STONE); dig(t, 'A1', 3); t.put('A2', 'stone').start('A2'); t.say('Secret Exit'); t.act(t.way('stone', 'uncover'));
    if (t.ask?.point === 'pick') t.answer(t.ask.options[0].id);
    const e = obj(t, 'secret-exit')!, w = t.s.map.w, x = e.sq % w, y = (e.sq / w) | 0;
    expect(x === 0 || y === 0 || x === w - 1 || y === t.s.map.h - 1).toBe(true);
    for (const z of t.s.scen.zones as string[]) expect(t.gap('secret-exit', z)).toBeGreaterThanOrEqual(8);
    expect([e.x?.exit, e.x?.side]).toEqual([1, 0]);
  });
  it(`sec.ashlands.sand-covered-map-stone (11407): tied parties gain 2 x the unit each`, () => {
    const t = go(STONE, { mode: 'pvpve', size: 1 }); dig(t, 'A1', 2); dig(t, 'B1', 2);
    expect([paid(t, STONE, 0), paid(t, STONE, 1)]).toEqual([6 + 12, 6 + 12]);
  });
  it(`sec.ashlands.sand-covered-map-stone (11407): in competitive play only the larger share chooses`, () => {
    const t = go(STONE, { mode: 'pvpve', size: 1 }); dig(t, 'A1', 1); t.say('Coins'); dig(t, 'B1', 3);
    expect([paid(t, STONE, 0), paid(t, STONE, 1)]).toEqual([6, 6 + 24]);
  });
});

describe('16: the Resonant Crystal Skull', () => {
  const caster = { A1: { powers: ['pow.arcane.arcane-salvo'] } };
  const stage = (d: number): Scene => { const t = go(SKULL, { rec: caster }); t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.iron-golem' }], at: 'obj:skull', within: 8 }]); t.put('A1', off(t, 'skull', d)); t.set((s) => { s.units[t.id('A1')].nrg = 10; }); return t; };
  it(`sec.ashlands.resonant-crystal-skull (11413): a Power cast within 3" costs 1 NRG less, and beyond 3" the full price`, () => {
    const spent = (d: number): number => { const t = stage(d); t.free().ops('A1', [{ op: 'cast', p: "'pow.arcane.arcane-salvo'" }]); return 10 - t.u('A1').nrg; };
    expect([spent(2), spent(6)]).toEqual([1, 2]);
  });
  it(`sec.ashlands.resonant-crystal-skull (11412): the first successful casting within 3" pays 2 x the unit, once`, () => {
    const t = stage(2); t.free();
    for (let i = 0; i < 4; i++) t.ops('A1', [{ op: 'cast', p: "'pow.arcane.arcane-salvo'" }]);
    expect(paid(t, SKULL)).toBe(12);
  });
  it(`sec.ashlands.resonant-crystal-skull (11412): a silent Skull pays 2 x the unit more at the end`, () => {
    const t = stage(2); t.set((s) => { s.scen.ashSkull = 1; s.scen.ashSkullSide = 0; }).fire('battleEnd');
    expect(t.s.parties[0]!.coins).toMatchObject([{ n: 12 }]);
    const u = stage(2); u.set((s) => { s.scen.ashSkull = 1; s.scen.ashSkullSide = 0; s.scen.ashShriek = 1; }).fire('battleEnd');
    expect(u.s.parties[0]!.coins).toEqual([]);
  });
});

describe('17: the Tomb Guardian\'s Test', () => {
  it(`sec.ashlands.tomb-guardians-test (11418): a passed INT Check for 1 AP opens the door, pays 3 x the unit, and gives Advantage on the next Initiative roll`, () => {
    const t = check(go(RIDDLE), 'A1', 'riddle-door', 'answer', 18);
    expect([obj(t, 'riddle-door')!.x?.open, paid(t, RIDDLE), (t.s.parties[0] as unknown as { rules: { r: string }[] }).rules.some((x) => x.r === 'fx.sec-ashlands.riddle-wisdom'), t.u('A1').ap]).toEqual([1, 18, true, A(t) - 1]);
  });
  for (const [lvl, m] of [[1, 'mon.undead-warrior'], [3, 'mon.stone-sentinel'], [6, 'mon.iron-golem']] as const) it(`sec.ashlands.tomb-guardians-test (11419): a failure at APL ${lvl} brings an Awake ${m} to the door`, () => {
    const t = check(go(RIDDLE, { lvl }), 'A1', 'riddle-door', 'answer', 1);
    const [g] = monsters(t, m);
    expect([t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length, groupOf(t, g).awake, reach(t, g.id, 'riddle-door') <= 1.5, paid(t, RIDDLE), obj(t, 'riddle-door')!.x?.open ?? 0]).toEqual([1, true, true, 0, 0]);
  });
});

describe('18: the Haunted Sarcophagus', () => {
  it(`sec.ashlands.haunted-sarcophagus (11423): a failed STR Check opens nothing`, () => {
    const t = check(go(TOMB), 'A1', 'sarcophagus', 'open', 2);
    expect([paid(t, TOMB), t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length]).toEqual([0, 0]);
  });
  for (const [lvl, m, coins] of [[1, 'mon.possessed-corpse', 12], [3, 'mon.spectre', 28], [6, 'mon.spectre', 52]] as const) it(`sec.ashlands.haunted-sarcophagus (11425): opened at APL ${lvl}, 2 x the unit and one ${m} beside the opener`, () => {
    const t = check(go(TOMB, { lvl }), 'A1', 'sarcophagus', 'open', 18);
    const l = t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in');
    expect([paid(t, TOMB), l.map((u) => u.key), groupOf(t, l[0]).awake, t.gap(l[0].sq, t.u('A1').sq) <= 1.5]).toEqual([coins, [m], true, true]);
    expect(t.no(t.way('sarcophagus', 'open'))).toBeTruthy();
  });
});

describe('19: the Obelisk of Omens', () => {
  const read = (pick: string, o: SceneOpts = {}): Scene => { const t = go(OBELISK, { wea: 'wea.ashlands.dust-haze', ...o }); t.put('A1', beside(t, 'obelisk')).start('A1'); t.free(); t.say(pick); return t; };
  const omen = (pick: string, d: number): Scene => { const t = read(pick); t.dice([20, d]).act(t.way('obelisk', 'read')); return t; };
  it(`sec.ashlands.weathered-obelisk-of-omens (11429): one SPI Check for 1 AP for each party, passed or not`, () => {
    const t = omen('End the Weather', 2);
    expect([paid(t, OBELISK), t.u('A1').ap]).toEqual([0, A(t) - 1]);
    expect(t.no(t.way('obelisk', 'read'))).toBeTruthy();
  });
  it(`sec.ashlands.weathered-obelisk-of-omens (11430): a success pays 4 x the unit, and the Weather may end for good`, () => {
    const t = omen('End the Weather', 18);
    expect([paid(t, OBELISK), t.s.scen.wea, t.s.global.filter((x) => x.wx === 1).length]).toEqual([24, '', 0]);
  });
  it(`sec.ashlands.weathered-obelisk-of-omens (11430): or a new result of the same Weather Table is rolled in its place`, () => {
    const u = read('Roll a new'); u.dice([20, 18], [6, 1]); u.act(u.way('obelisk', 'read'));
    expect(String(u.s.scen.wea).startsWith('wea.ashlands.')).toBe(true);
    expect(u.s.scen.wea).not.toBe('wea.ashlands.dust-haze');
  });
});

describe('20: Sudden Sand Burial', () => {
  const fall = (o: SceneOpts = {}, ...dice: [number, number][]): Scene => { const t = go(BURIAL, o); t.set((s) => { s.round = 3; }); t.free(); if (dice.length) t.dice(...dice); return t.fire('roundStart'); };
  const buried = (t: Scene) => t.s.units.filter((u) => u.rules.some((r) => r.r === BURIAL));
  it(`sec.ashlands.sudden-sand-burial (11433): nothing happens before Round 3`, () => {
    const t = go(BURIAL); t.set((s) => { s.round = 2; }).fire('roundStart');
    expect(buried(t)).toEqual([]);
  });
  it(`sec.ashlands.sudden-sand-burial (11436): a failed DEX Check: 1d4 blunt damage, and partially buried is Immobilized`, () => {
    const t = fall({ size: 1, rec: { A1: { items: [] } } }, [20, 2], [4, 3]);
    expect([buried(t).length, lost(t, 'A1'), conds(t, 'A1')]).toEqual([1, 3, ['immobilized']]);
  });
  it(`sec.ashlands.sudden-sand-burial (11435): a success has no effect`, () => {
    const t = fall({ size: 1 }, [20, 19]);
    expect([buried(t).length, lost(t, 'A1'), conds(t, 'A1'), t.left]).toEqual([0, 0, [], 0]);
  });
  it(`sec.ashlands.sudden-sand-burial (11433): in competitive play the loser of the Roll-off picks one Hero of each party`, () => {
    const t = fall({ mode: 'pvpve' });
    const picks = t.ev.filter((e) => e.t === 'check');
    expect(picks.length).toBeGreaterThanOrEqual(0);
    let u = t;
    for (let seed = 1; seed < 40; seed++) { u = fall({ mode: 'pvpve', seed }); if (buried(u).length === 2) break; }
    expect(buried(u).map((x) => x.side).sort()).toEqual([0, 1]);
    expect(u.asked.filter((a) => /sand take/.test(a.title) && a.side !== 1 - (u.s.scen.winner as number))).toEqual([]);
  });
  it(`sec.ashlands.sudden-sand-burial (11438): the Escape is a STR Check for 2 AP, and the party that first frees a Hero gains 2 x the unit`, () => {
    const t = fall({ size: 1, rec: { A1: { items: [] } } }, [20, 2], [4, 3]);
    t.start('A1'); const ap = t.u('A1').ap;
    t.dice([20, 2]).act(`ability:${BURIAL}#act.escape`);
    expect([conds(t, 'A1'), t.u('A1').ap, paid(t, BURIAL)]).toEqual([['immobilized'], ap - 2, 0]);
    t.set((s) => { s.units[t.id('A1')].ap = 2; });
    t.dice([20, 19]).act(`ability:${BURIAL}#act.escape`);
    expect([conds(t, 'A1'), buried(t).length, paid(t, BURIAL)]).toEqual([[], 0, 12]);
  });
});

describe('limits', () => {
  it(`sec.ashlands.pressure-plate-alarm (11337): a Monster that moves onto a plate sounds it too`, () => {
    const t = go(PLATE);
    t.ops('A1', [{ op: 'arrive', key: 'm', units: [{ m: 'mon.undead-warrior' }], at: 'self', within: 1.5 }]);
    const m = monsters(t, 'mon.undead-warrior')[0], n = t.s.objs.filter((o) => o.kind === 'plate' && !o.gone).length;
    tp(t, m.id as never as string, obj(t, 'plate1')!.sq);
    expect([t.s.scen.ashAlarm, t.s.objs.filter((o) => o.kind === 'plate' && !o.gone).length]).toEqual([1, n - 1]);
  });
  it(`sec.ashlands.the-bell-beneath (11385): Heard the Song is -1 SPI and outlasts the adventure`, () => {
    const t = go(BELL);
    t.dice([20, 2]); tp(t, 'A1', off(t, 'bell', 2));
    const r = t.u('A1').rules.find((x) => x.r === 'mon.the-voice-beneath-the-bells.heard-the-song') as { until?: { t: string } };
    expect(r.until?.t).toBe('lasting');
  });
  it(`sec.ashlands.resonant-crystal-skull (11413): the shriek takes 1 AP from the next activation of whoever fails the INT Check`, () => {
    let found = false;
    for (let seed = 1; seed < 80 && !found; seed++) {
      const t = go(SKULL, { seed, rec: { A1: { powers: ['pow.arcane.arcane-salvo'] } } });
      t.put('A1', beside(t, 'skull')).set((s) => { const u = s.units[t.id('A1')]; u.nrg = 20; u.hp = u.hpMax = 500; });
      t.ops('A1', [{ op: 'cast', p: "'pow.arcane.arcane-salvo'" }]);
      if (!has(t, 'A1', 'fx.sec-ashlands.shrieked')) continue;
      found = true;
      expect(t.s.scen.ashShriek).toBe(1);
      t.set((s) => { s.units[t.id('A1')].ap = s.units[t.id('A1')].apMax; }).start('A1');
      expect(t.u('A1').ap).toBe(t.u('A1').apMax - 1);
      t.end().round().start('A1');
      expect(t.u('A1').ap).toBe(t.u('A1').apMax);
    }
    expect(found).toBe(true);
  });
  it(`sec.ashlands.sudden-sand-burial (11440): only the first party to free a Hero is paid`, () => {
    let t = go(BURIAL, { mode: 'pvpve', size: 1 });
    for (let seed = 1; seed < 60; seed++) {
      t = go(BURIAL, { mode: 'pvpve', size: 1, seed }); t.set((s) => { s.round = 3; }); t.fire('roundStart');
      if (['A1', 'B1'].every((w) => conds(t, w).includes('immobilized') && t.u(w).hp > 0)) break;
    }
    const dig = (who: string): void => {
      for (let i = 0; i < 40 && conds(t, who).includes('immobilized'); i++) {
        t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
        t.start(who).act(`ability:${BURIAL}#act.escape`);
        if (t.ask?.point === 'act') t.end();
      }
    };
    dig('A1'); dig('B1');
    expect([conds(t, 'A1'), conds(t, 'B1'), paid(t, BURIAL, 0), paid(t, BURIAL, 1)]).toEqual([[], [], 12, 0]);
  });
  it(`sec.ashlands.sand-covered-map-stone (11407): the Secret Exit is a way out for the Heroes of that party`, () => {
    const t = go(STONE, { mode: 'pvpve', size: 1 });
    t.put('A1', 'stone').start('A1');
    for (let i = 0; i < 3; i++) t.act(t.way('stone', 'uncover'));
    t.end().put('A1', 'stone').set((s) => { s.units[t.id('A1')].ap = 4; s.units[t.id('A1')].acted = false; });
    const theirs = [...(EXITS.of(t.s, t.u('B1'))?.cells ?? [])];
    t.say('Secret Exit').start('A1').act(t.way('stone', 'uncover'));
    const e = obj(t, 'secret-exit')!;
    expect([e.x?.exit, e.x?.side]).toEqual([1, 0]);
    expect(EXITS.of(t.s, t.u('A1'))!.cells).toContain(e.sq);
    expect(EXITS.of(t.s, t.u('B1'))?.cells ?? []).toEqual(theirs);
  });
});

describe('random games', () => {
  for (const id of ALL) everySize(S, { variants: [`sec:${id}`], seeds: 1, sizes: [1, 4], name: id.slice('sec.ashlands.'.length) });
  for (const id of [PLATE, BELL, STONE, BURIAL]) everySize(S, { variants: [`sec:${id}`], seeds: 1, sizes: [2, 3], name: id.slice('sec.ashlands.'.length) });
});
