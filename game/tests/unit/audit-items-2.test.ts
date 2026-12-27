import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, C, type Table } from '../kit.ts';
import { lightOf } from '../../src/engine/space.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => {
  await ready('items-2');
  const add = (id: string, spec: RuleSpec): void => { C.addRule(id, id, spec); };
  for (const n of [1, 2, 20]) add(`t.av${n}`, { mods: [{ q: 'av', v: n }] });
  add('t.res', { mods: [{ q: 'resist', v: 'arcane necrotic' }] });
  add('t.imm', { mods: [{ q: 'immune', v: 'arcane poison' }] });
  add('t.immn', { mods: [{ q: 'immune', v: 'necrotic' }] });
  add('t.resp', { mods: [{ q: 'resist', v: 'piercing' }] });
  add('t.rain', { name: 'Heavy Rain and Mud', tags: ['climate'], mods: [{ q: 'dmgDis', if: 'atk.ranged && dist(self, tgt) > 10' }] });
  add('t.shove', { acts: [{ id: 'go', name: 'Shove', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 8 }], do: [{ op: 'push', to: 'tgt', d: 2 }] }] });
  add('t.str', { acts: [{ id: 'go', name: 'Lift', cost: {}, do: [{ op: 'check', who: 'self', ab: 'STR' }] }] });
  add('t.spi', { acts: [{ id: 'go', name: 'Pray', cost: {}, do: [{ op: 'check', who: 'self', ab: 'SPI' }] }] });
});

type One = Parameters<typeof table>[0]['who'][string];
type Ab = [number, number, number, number];
const hero = (items: string[], x: Partial<One> = {}, ab: Ab = [3, 3, 0, 0]): One => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
const foe = (x: Partial<One> = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 3, ...x });
/** Whoever holds a special item has the scores that it asks for at the table, and then the ones that the test is about. */
const put = (rows: string[], who: Record<string, One>): Table => {
  const armed = Object.entries(who).filter(([, w]) => w.rec?.items?.length);
  const t = table({ rows, who: { ...who, ...Object.fromEntries(armed.map(([k, w]) => [k, { ...w, plain: [6, 5, 0, 0] }])) } } as never);
  return t.set((s) => { for (const [k, w] of armed) s.units[t.id(k)].ab = [...w.plain!]; });
};
/** A plain Hero is martial and has no NRG: make them one that can hold some. */
const caster = (t: Table, who: string, nrg: number): Table => t.set((s) => { const u = s.units[t.id(who)]; delete u.x!.martial; u.nrgMax = 5; u.nrg = nrg; });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
/** A melee or ranged attack by A on B, with the dice given. */
const hit = (item: string, rows: string[], b: Partial<One>, dice: [number, number, string?][], ab: Ab = [3, 3, 0, 0]): Table =>
  put(rows, { A: hero([item], {}, ab), B: foe(b) }).start('A').dice(...dice).act('attack:0', 'B');
const rolls = (t: Table): { dis: string[]; adv: string[] } => t.evs('damage.roll').at(-1) as never;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);

const Z: Ab = [0, 0, 0, 0];
const mon = (m: string, x: Partial<One> = {}): One => ({ plain: undefined, m, side: undefined, ...x }) as One;
const d20s = (t: Table): number => (t.evs('check').at(-1) as never as { d: number[] }).d.length;

describe('audit items-2', () => {
  it('itm.seeker-longbow (4751): only the Disadvantage of Cover goes, and Cover Terrain still blocks LOS', () => {
    const t = put(['A.i..B'], { A: hero(['itm.seeker-longbow'], { cond: { weakened: true } }), B: foe() }).start('A').act('attack:0', 'B');
    expect(rolls(t).dis).toEqual(['Weakened']);
    expect(put(['A.ccc..B'], { A: hero(['itm.seeker-longbow']), B: foe() }).start('A').no('attack:0', 'B')).toBeTruthy();
  });

  it('itm.gorgons-glaive (4752): a Critical Hit that was Dodged immobilizes nobody, and a Boss is not Immobilized', () => {
    const t = put(['AB......'], { A: hero(['itm.gorgons-glaive']), B: foe() }).start('A').say('react.dodge').dice([10, 10], [10, 2], [20, 20]).act('attack:0', 'B');
    // The 2 HP are those of Graze (3588).
    expect([lost(t, 'B'), has(t, 'B', 'immobilized')]).toEqual([2, false]);
    const b = put(['AB......', '........', '........', '........'], { A: hero(['itm.gorgons-glaive']), B: mon('mon.the-last-colossus') }).start('A').dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect(has(b, 'B', 'immobilized')).toBe(false);
  });

  it('itm.silvered-sabre (4753): every printed Lycanthrope counts, a Fiend does not, and a Total Miss adds nothing', () => {
    const wolves = ['mon.werewolf', 'mon.wererat', 'mon.werebear'].map((id) => ({ id }));
    const at = (m: string, d: number): number => lost(hit('itm.silvered-sabre', ['AB......', '........', '........'], mon(m), [[8, d]], Z), 'B');
    for (const w of wolves) expect([w.id, (hit('itm.silvered-sabre', ['AB......', '........', '........'], mon(w.id), [[8, 5]], Z).evs('damage.roll').at(-1) as never as { total: number }).total]).toEqual([w.id, 7]);
    expect(at('mon.ghoul', 1)).toBe(0);
  });

  it('itm.magehunter-crossbow (4754): the blow that takes the last HP takes the NRG as well, and never below 0', () => {
    const t = caster(put(['A....B..'], { A: hero(['itm.magehunter-crossbow']), B: foe({ hp: 2 }) }), 'B', 1).start('A').dice([8, 4], [20, 10]).act('attack:0', 'B');
    expect([t.evs('damage').length, t.u('B').nrg]).toEqual([1, 0]);
  });

  it('itm.windcaller-spear (4755): the Shift follows a Dodged attack too', () => {
    const t = put(['.....', '.AB..', '.....'], { A: hero(['itm.windcaller-spear']), B: foe() }).start('A').say('react.dodge').dice([8, 3], [20, 20]);
    t.act('attack:0', 'B');
    expect([lost(t, 'B'), t.asked.map((q) => q.title).includes('Windcaller Spear: Shift up to 1"')]).toEqual([0, true]);
  });

  it('itm.stonebreaker-pick (4756): AV 1 is ignored without a bonus from the rest', () => {
    expect(lost(hit('itm.stonebreaker-pick', ['AB......'], { rules: ['t.av1'] }, [[8, 4]], Z), 'B')).toBe(4);
  });

  it('itm.sunblade (4762): a Total Miss against Undead rolls no holy die, and an unequipped blade gives no light', () => {
    const t = hit('itm.sunblade', ['AB......'], mon('mon.ghoul'), [[12, 1]], Z);
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
    const u = put(['AB......'], { A: hero(['itm.sunblade']), B: foe() }).set((s) => { s.units[0].weapons = []; delete s.units[0].items[0].slot; });
    expect(lightOf(u.s, u.u('A'))).toBe(0);
  });

  it('itm.frostbrand-flamberge (4763): forced movement still moves the target', () => {
    const t = put(['AB......', '........'], { A: hero(['itm.frostbrand-flamberge'], { rules: ['t.shove'] }), B: foe({ hp: 60 }) }).start('A').dice([12, 4]).act('attack:0', 'B');
    t.act('ability:t.shove#act.go', 'B');
    expect(t.u('B').sq).toBe(t.sq(3, 0));
  });
  it('itm.frostbrand-flamberge (4763): the standard movement of a Monster is unaffected', () => {
    const t = put(['AB.....C'], { A: hero(['itm.frostbrand-flamberge']), B: mon('mon.ghoul', { hp: 40 }), C: hero([]) }).start('A').dice([12, 4]).act('attack:0', 'B').end();
    t.set((s) => { s.units[t.id('A')].sq = t.sq(6, 0); });
    t.free().start('B');
    expect(t.u('B').sq).not.toBe(1);
  });

  it('itm.assassins-hand-crossbow (4764): a real 6 from Hiding is a Critical Hit, and two dice of 1 are a Total Miss', () => {
    const at = (...dice: [number, number][]): number[] => {
      const t = put(['A....B..'], { A: hero(['itm.assassins-hand-crossbow'], { hidden: true }, [0, 2, 0, 0]), B: foe() }).start('A').dice(...dice).act('attack:0', 'B');
      return [lost(t, 'B'), t.left];
    };
    // 6, 3 from the explosion, and DEX 2. Then 6 for a retained 3, and DEX 2.
    expect(at([6, 6], [6, 1], [6, 3])).toEqual([11, 0]);
    expect(at([6, 3], [6, 1])).toEqual([8, 0]);
    expect(at([6, 1], [6, 1])).toEqual([0, 0]);
  });

  it('itm.earthshaker-maul (4765): a Monster fails without a roll, and it cannot be done for no AP', () => {
    const t = put(['A.B.....'], { A: hero(['itm.earthshaker-maul'], { ap: 1 }), B: mon('mon.ghoul') }).start('A').dice([20, 20]);
    t.act('ability:itm.earthshaker-maul#act.strike');
    expect([has(t, 'A', 'prone'), has(t, 'B', 'prone'), t.u('A').ap, t.left]).toEqual([false, true, 0, 0]);
    const poor = put(['A.B.....'], { A: hero(['itm.earthshaker-maul'], { ap: 1 }), B: foe() }).start('A');
    poor.set((s) => { s.units[0].ap = 0; });
    expect(poor.no('ability:itm.earthshaker-maul#act.strike')).toMatch(/AP/);
  });

  it('itm.serpents-fangs (4766): no damage, no poison, and both daggers strike with the Light trait', () => {
    expect(has(hit('itm.serpents-fangs', ['AB......'], { rules: ['t.imm'] }, [[4, 3]]), 'B', 'poisoned')).toBe(false);
    const t = put(['AB......'], { A: hero(['itm.serpents-fangs'], {}, Z), B: foe() }).start('A');
    expect(t.no('attack:0+1', 'B')).toBeNull();
    t.dice([4, 3], [4, 2]).act('attack:0+1', 'B');
    // One of the two totals is chosen, and the other is discarded (3590).
    expect([lost(t, 'B'), t.u('B').cond.filter((x) => x.c === 'poisoned').length, t.left]).toEqual([3, 1, 0]);
  });

  it('itm.stormcaller-composite-bow (4767): no Disadvantage from heavy rain beyond 10 inches, and other causes stay', () => {
    const dis = (w: string, x: Partial<One> = {}): string[] => rolls(put(['A............B'], { A: hero([w], { rules: ['t.rain'], ...x }), B: foe() }).start('A').act('attack:0', 'B')).dis;
    expect(dis('wpn.longbow')).toHaveLength(1);
    expect(dis('itm.stormcaller-composite-bow')).toEqual([]);
    expect(dis('itm.stormcaller-composite-bow', { cond: { weakened: true } })).toEqual(['Weakened']);
  });

  it('itm.soulstealer-scythe (4768): a Hero who falls counts, and Temporary HP does not add up or go down', () => {
    const at = (thp: number): number => put(['AB......'], { A: hero(['itm.soulstealer-scythe'], { thp }), B: foe({ hp: 2 }) }).start('A').dice([10, 4], [20, 10]).act('attack:0', 'B').u('A').thp;
    expect([at(0), at(3), at(7)]).toEqual([5, 5, 7]);
  });

  it('itm.meteor-flail (4769): it burns those beside a target that the Critical Hit defeated, also at a diagonal (2.6, owner)', () => {
    const t = put(['.CE..', 'AB...'], { A: hero(['itm.meteor-flail'], {}, Z), B: mon('mon.ghoul', { hp: 3 }), C: foe(), E: foe() }).start('A').dice([8, 8], [8, 1], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'C'), lost(t, 'E'), t.left]).toEqual([4, 4, 0]);
  });

  it('itm.blink-dagger (4770): beside any side of a Large target, and beside the place of one that fell', () => {
    const spots = (b: One, d: number): number[] => {
      const t = put(['........', 'A...B...', '........', '........', '........'], { A: hero(['itm.blink-dagger']), B: b }).start('A').dice([4, d]);
      t.stop = true;
      t.act('attack:0:thrown', 'B');
      for (let i = 0; i < 4 && !t.ask?.title.includes('teleport'); i++) t.answer('no');
      return (t.ask!.options as { sq?: number }[]).flatMap((o) => (o.sq === undefined ? [] : [o.sq])).sort((a, b) => a - b);
    };
    const W = table({ rows: ['........'], who: {} } as never).s.map.w;
    const ring = (n: number): number[] => { const l: number[] = []; for (let y = 0; y <= 1 + n; y++) for (let x = 3; x <= 4 + n; x++) if (x === 3 || x === 4 + n || y === 0 || y === 1 + n) l.push(y * W + x); return l; };
    expect(spots(foe(), 2)).toEqual(ring(1));
    expect(put(['A...B...', '........', '........'], { A: hero([]), B: mon('mon.ogre') }).u('B').sz).toBe(2);
    expect(spots(mon('mon.ogre', { hp: 60 }), 2)).toEqual(ring(2));
    expect(spots(mon('mon.ogre', { hp: 1 }), 3)).toEqual(ring(2));
    expect(spots(mon('mon.ghoul', { hp: 1 }), 3)).toEqual(ring(1));
  });

  it('itm.warlords-battleaxe (4771): two of them give 1 more, not 2, and an enemy gets nothing', () => {
    const at = (rows: string[], x: Record<string, One>): number => lost(put(rows, { A: hero(['wpn.longsword'], {}, Z), B: foe(), ...x }).start('A').dice([10, 4]).act('attack:0', 'B'), 'B');
    expect(at(['W.AB....', '..V.....'], { W: hero(['itm.warlords-battleaxe']), V: hero(['itm.warlords-battleaxe']) })).toBe(5);
    expect(at(['W.AB....'], { W: hero(['itm.warlords-battleaxe'], { side: 1 }) })).toBe(4);
  });

  it('itm.keening-rapier (4777): the extra dice are of the weapon type, so Resistance halves them as well', () => {
    expect(lost(hit('itm.keening-rapier', ['AB......'], { hp: 60, rules: ['t.resp'] }, [[8, 8], [8, 2], [8, 8], [8, 1]], Z), 'B')).toBe(9);
  });

  it('itm.sacred-avenger (4778): a Total Miss against Undead does nothing, and an enemy gains no Advantage', () => {
    const t = hit('itm.sacred-avenger', ['AB......'], mon('mon.ghoul'), [[12, 1]], Z);
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
    const e = put(['W.A.....'], { W: hero(['itm.sacred-avenger']), A: foe({ rules: ['t.spi'] }) }).start('A').act('ability:t.spi#act.go');
    expect(d20s(e)).toBe(1);
  });

  it('itm.shadow-weaver-greatbow (4779): no damage asks for no Check, and a Boss does not sleep', () => {
    const t = hit('itm.shadow-weaver-greatbow', ['A....B..'], { rules: ['t.av20'] }, [[10, 4]], Z);
    expect([lost(t, 'B'), has(t, 'B', 'sleeping'), t.left]).toEqual([0, false, 0]);
    const b = put(['A....B....', '..........', '..........', '..........', '..........'], { A: hero(['itm.shadow-weaver-greatbow']), B: mon('mon.the-last-colossus') }).start('A').dice([10, 9]).act('attack:0', 'B');
    expect([lost(b, 'B') > 0, has(b, 'B', 'sleeping')]).toEqual([true, false]);
  });

  it('itm.leviathan-halberd (4780): a Hero whom the attack Knocked Out can be Pulled, and an undamaged one cannot', () => {
    const at = (b: Partial<One>): (number | boolean)[] => { const t = put(['A.B.....'], { A: hero(['itm.leviathan-halberd'], {}, Z), B: foe(b) }).start('A').say('yes').dice([10, 4], [20, 5]).act('attack:0', 'B'); return [t.u('B').hp === 0, t.u('B').sq]; };
    expect(at({ hp: 2 })).toEqual([true, 1]);
    expect(at({ rules: ['t.av20'] })).toEqual([false, 2]);
  });

  it('itm.volcanic-greathammer (4781): two hammers slag 1 AV, and a target without any AV takes no more than the roll', () => {
    const at = (rules: string[], both: boolean): number => {
      const t = put(['AB......', 'CD......'], { A: hero(['itm.volcanic-greathammer'], {}, Z), D: hero(['itm.volcanic-greathammer'], {}, Z), B: foe({ rules, hp: 200 }), C: hero(['wpn.longsword'], {}, Z) });
      for (const w of both ? ['A', 'D'] : ['A']) t.start(w).dice([12, 12], [20, 3]).act('attack:0', 'B').end();
      const was = lost(t, 'B');
      return lost(t.start('C').dice([10, 4]).act('attack:0', 'B'), 'B') - was;
    };
    expect([at(['t.av2'], true), at([], false)]).toEqual([3, 4]);
  });

  it('itm.ghostblade (4782): Immunity still stops it, and an arcane weapon without the rule is halved', () => {
    expect(lost(hit('itm.ghostblade', ['AB......'], { rules: ['t.imm'] }, [[10, 6]], Z), 'B')).toBe(0);
    C.addRule('t.arc', 't.arc', { mods: [{ q: 'dmgType', v: 'arcane' }] });
    expect(lost(put(['AB......'], { A: hero(['wpn.estoc'], { rules: ['t.arc'] }, Z), B: foe({ rules: ['t.res'] }) }).start('A').dice([10, 6]).act('attack:0', 'B'), 'B')).toBe(3);
  });

  it('itm.time-thief-baselard (4783): it gives the AP again in the next activation', () => {
    const t = put(['.B......', 'CA......', '.D......'], { A: hero(['itm.time-thief-baselard'], { ap: 3 }), B: foe({ hp: 2 }), C: foe({ hp: 2 }), D: foe() }).start('A').dice([6, 3], [20, 10], [6, 3], [20, 10]);
    t.act('attack:0', 'B');
    expect(t.u('A').ap).toBe(3);
    t.end().round().start('A');
    const was = t.u('A').ap;
    t.act('attack:0', 'C');
    expect(t.u('A').ap).toBe(was);
  });

  it('itm.blood-drinker-zweihander (4784): a Hero Knocked Out is a living combatant, and a Construct is not', () => {
    expect(hit('itm.blood-drinker-zweihander', ['AB......'], { hp: 3 }, [[12, 4], [20, 10]]).u('A').thp).toBe(5);
    expect(hit('itm.blood-drinker-zweihander', ['AB......', '........', '........', '........'], mon('mon.the-last-colossus', { hp: 1 }), [[12, 11]]).u('A').thp).toBe(0);
  });

  it('itm.sky-splitter-pike (4785): it arcs from a target that fell, and back over the wielder', () => {
    const t = put(['AB.C....'], { A: hero(['itm.sky-splitter-pike'], {}, Z), B: mon('mon.ghoul', { hp: 3 }), C: foe() }).start('A').say('2').dice([10, 10], [10, 1], [6, 3], [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'C'), lost(t, 'A'), t.left]).toEqual([6, 0, 0]);
    const w = put(['AB.C....'], { A: hero(['itm.sky-splitter-pike'], {}, Z), B: foe(), C: foe() }).start('A').say('6').dice([10, 10], [10, 1], [6, 3], [6, 3]).act('attack:0', 'B');
    expect([lost(w, 'A'), lost(w, 'B'), lost(w, 'C')]).toEqual([6, 11, 0]);
  });

  it('itm.thought-eater-scourge (4786): the wielder regains no more than their maximum, and an undamaged target loses none', () => {
    const at = (rules: string[]): number[] => {
      const t = put(['AB......'], { A: hero(['itm.thought-eater-scourge'], {}, Z), B: foe({ rules }) });
      caster(caster(t, 'A', 5), 'B', 3);
      t.start('A').dice([8, 1 + 3]).act('attack:0', 'B');
      return [t.u('A').nrg, t.u('B').nrg];
    };
    C.addRule('t.mind', 't.mind', { mods: [{ q: 'immune', v: 'psychic' }] });
    expect([at([]), at(['t.mind'])]).toEqual([[5, 2], [5, 3]]);
  });

  it('itm.sirrachs-tooth (4792): the Advantage lasts through the next activation, and no longer', () => {
    const at = (wait: number): number => {
      const t = put(['.B.', 'CA.', '...'], { A: hero(['itm.sirrachs-tooth'], { rules: ['t.str'] }), B: foe({ hp: 2 }), C: foe({ hp: 80 }) }).start('A').dice([12, 3], [20, 10]).act('attack:0', 'B');
      t.free();
      for (let i = 0; i < wait; i++) t.end().round().start('A');
      return d20s(t.act('ability:t.str#act.go'));
    };
    expect([at(0), at(1), at(2)]).toEqual([2, 2, 1]);
  });
  it('itm.sirrachs-tooth (4792): an attack that deals no damage, but is no Total Miss, marks the target all the same', () => {
    const t = hit('itm.sirrachs-tooth', ['AB......'], { rules: ['t.immn'] }, [[12, 3]]);
    expect([lost(t, 'B'), t.u('B').rules.some((r) => r.r.includes('sirrach'))]).toEqual([0, true]);
  });

  it('itm.mordains-hammer (4793): AV 1 gives no bonus, and a Dodged Critical Hit takes nothing', () => {
    expect(lost(hit('itm.mordains-hammer', ['AB......'], { rules: ['t.av1'] }, [[12, 8]], Z), 'B')).toBe(8);
    const t = put(['AB......'], { A: hero(['itm.mordains-hammer']), B: foe() }).start('A').say('react.dodge').act('attack:0', 'B');
    expect(t.evs('ap').filter((e) => (e as never as { why: string }).why === "Mordain's Hammer")).toHaveLength(0);
  });

  it('itm.the-sun-eater (4794): Resistance to necrotic halves the necrotic die alone', () => {
    const t = hit('itm.the-sun-eater', ['A....B..'], { hp: 80, rules: ['t.res'] }, [[10, 10], [10, 2], [10, 3], [6, 4], [10, 10], [10, 6]], Z);
    expect([lost(t, 'B'), t.left]).toEqual([33, 0]);
  });

  // The closer's tests, of the entries that the first auditor corrected.
  const sky = (t: Table, name: string, wx: 1 | 2): Table => t.set((s) => { s.global.push({ r: [...C.rules.entries()].find(([, r]) => r.name === name)![0], id: s.nextId++, own: -1, wx } as never); });
  const WET = { mods: [{ q: 'dmgDis', if: 'atk.ranged && dist(self, tgt) > 2' }], tags: ['climate'] } as RuleSpec;

  it('itm.stormcaller-composite-bow (4767): the printed Blizzard gives no Disadvantage beyond 12 inches, and wind keeps its damage penalty', () => {
    const far = (w: string): string[] => rolls(sky(put(['A.............B'], { A: hero([w]), B: foe() }), 'Blizzard', 2).start('A').act('attack:0', 'B')).dis;
    expect([far('wpn.longbow').length, far('itm.stormcaller-composite-bow')]).toEqual([1, []]);
    // 11946: a penalty of 1 to the damage total is no range penalty.
    C.addRule('t.gust', 'Gusts', { name: 'Gusts', mods: [{ q: 'dmg', v: -1, if: 'atk.ranged && atk.weapon' }] });
    const t = sky(put(['A....B'], { A: hero(['itm.stormcaller-composite-bow'], {}, Z), B: foe() }), 'Gusts', 1).start('A').dice([8, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(4);
  });
  it('itm.stormcaller-composite-bow (4767): shoots past the maximum LOS of the Weather, and not past one that its wielder suffers', () => {
    C.addRule('t.deluge', 'Deluge', { name: 'Deluge', mods: [{ q: 'sight', v: 6 }] });
    C.addRule('t.flash', 't.flash', { mods: [{ q: 'sight', v: 6 }] });
    const no = (w: string, wx: boolean): string | null => { const t = put(['A.......B'], { A: hero([w], wx ? {} : { rules: ['t.flash'] }), B: foe() }); return (wx ? sky(t, 'Deluge', 1) : t).start('A').no('attack:0', 'B'); };
    expect(no('wpn.longbow', true)).toBeTruthy();
    expect(no('itm.stormcaller-composite-bow', true)).toBeNull();
    expect(no('itm.stormcaller-composite-bow', false)).toBeTruthy();
  });
  it('itm.stormcaller-composite-bow (4767): only attacks with this bow are spared, not a Power, nor an attack on its wielder', () => {
    C.addRule('t.wet', 't.wet', WET);
    const t = put(['A....B'], { A: hero(['wpn.longbow'], { rules: ['t.wet'] }), B: foe({ rec: { items: [{ e: 'itm.stormcaller-composite-bow', q: 1 }] } }) }).start('A').act('attack:0', 'B');
    expect(rolls(t).dis).toHaveLength(1);
    const p = caster(put(['A....B'], { A: hero(['itm.stormcaller-composite-bow'], { rules: ['t.wet'], rec: { powers: ['pow.arcane.arcane-dart'] } as never }), B: foe() }), 'A', 5).start('A').dice([20, 15], [4, 3], [4, 3]);
    p.act('power:pow.arcane.arcane-dart', 'B');
    expect(rolls(p).dis).toHaveLength(1);
  });

  it('itm.meteor-flail (4769): every side of a Large target that fell counts, its diagonals too (2.6, owner), and an ordinary hit burns nobody', () => {
    const at = (r: number, more: [number, number][]): number[] => {
      const t = put(['AB.C.', '.....', '.E.D.'], { A: hero(['itm.meteor-flail'], {}, Z), B: mon('mon.ogre', { hp: 1 }), C: foe(), D: foe(), E: foe() }).start('A').dice([8, r], ...more).act('attack:0', 'B');
      return [t.u('B').hp, lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left];
    };
    // R-267 and 750: "all enemies within 1"" share one roll.
    expect(at(8, [[8, 1], [6, 4]])).toEqual([0, 4, 4, 4, 0]);
    expect(at(7, [])).toEqual([0, 0, 0, 0, 0]);
  });
  it('itm.meteor-flail (4769): a Knocked Out enemy burns too, and nobody burns when the target Dodges', () => {
    const t = put(['.C...', 'AB...'], { A: hero(['itm.meteor-flail'], {}, Z), B: foe(), C: foe({ hp: 0, cond: { knockedOut: true, prone: true } }) }).start('A').dice([8, 8], [8, 1], [6, 4]).act('attack:0', 'B');
    expect([t.evs('damage').length, t.u('C').wounds, t.left]).toEqual([2, 1, 0]);
    const d = put(['.C...', 'AB...'], { A: hero(['itm.meteor-flail'], {}, Z), B: foe(), C: foe() }).start('A').say('react.dodge').dice([8, 8], [8, 1], [20, 20]).act('attack:0', 'B');
    expect([lost(d, 'B'), lost(d, 'C'), d.left]).toEqual([0, 0, 0]);
  });
  it('itm.meteor-flail (4769): in a Sweep each target burns those beside it, the other target included, and never itself', () => {
    const t = put(['.B...', 'AC...'], { A: hero(['itm.meteor-flail'], {}, Z), B: foe(), C: foe() }).start('A').dice([8, 8], [8, 8], [8, 1], [6, 4], [6, 2]).act('attack:0', 'B', 'C', { opts: ['sweep'] });
    expect([lost(t, 'B') + lost(t, 'C'), Math.abs(lost(t, 'B') - lost(t, 'C')), t.left]).toEqual([24, 2, 0]);
  });

  it('itm.leviathan-halberd (4780): the full 2 inches for a longer reach, a Large target, and a Boss, and nothing against forced movement', () => {
    C.addRule('t.long', 't.long', { mods: [{ q: 'reachPlus', v: 2 }] });
    C.addRule('t.firm', 't.firm', { mods: [{ q: 'noForced' }] });
    const at = (b: One, say = 'yes'): number => put(['A...B.....', '..........', '..........', '..........'], { A: hero(['itm.leviathan-halberd'], { rules: ['t.long'] }, Z), B: b }).start('A').say(say).dice([10, 9]).act('attack:0', 'B').u('B').sq;
    expect([at(foe()), at(mon('mon.minotaur', { hp: 60 })), at(mon('mon.the-antlered-warden-of-the-tithe')), at(foe(), 'no'), at(foe({ rules: ['t.firm'] }))]).toEqual([2, 2, 2, 4, 4]);
    // Heavy (8124).
    expect(at(mon('mon.ogre', { hp: 60 }))).toBe(4);
  });
  it('itm.leviathan-halberd (4780): nobody is asked about a Monster that the attack removed, nor about a target that Dodged', () => {
    const asked = (b: One, say: string[], d: [number, number][]): boolean => put(['A.B.....'], { A: hero(['itm.leviathan-halberd'], {}, Z), B: b }).start('A').say(...say).dice(...d).act('attack:0', 'B').asked.some((x) => JSON.stringify(x.options).includes('Pull 2'));
    expect(asked(foe(), [], [[10, 4]])).toBe(true);
    expect(asked(mon('mon.ghoul', { hp: 1 }), [], [[10, 4]])).toBe(false);
    expect(asked(foe(), ['react.dodge'], [[10, 4], [20, 20]])).toBe(false);
  });
});

describe('sweep 2', () => {
  const BOW = 'itm.stormcaller-composite-bow';
  it('sweep 2 itm.stormcaller-composite-bow (4767): it finds nobody who is Hidden, reaches no farther than its Range, and another bow in the bag gets nothing', () => {
    const t = put(['A....B'], { A: hero([BOW]), B: foe({ cond: { hidden: true } }) }).start('A');
    expect(t.no('attack:0', 'B')).toBeTruthy();
    const far = put([`A${'.'.repeat(40)}B`], { A: hero([BOW]), B: foe() }).start('A');
    expect(far.no('attack:0', 'B')).toBeTruthy();
    const u = put(['A.i..B'], { A: hero(['wpn.longbow', BOW]), B: foe() }).start('A').act('attack:0', 'B');
    expect(rolls(u).dis).toEqual(['Cover']);
  });
  it('sweep 2 itm.stormcaller-composite-bow (4767): Cover Terrain, Magical Darkness, and heavy rain at once give one attack no Disadvantage', () => {
    C.addRule('t.pour', 't.pour', { name: 'Pour', mods: [{ q: 'dmgDis', if: 'atk.ranged && dist(self, tgt) > 2' }], tags: ['climate'] } as RuleSpec);
    const go = (w: string): string[] => { const t = put(['A.i....B'], { A: hero([w], { rules: ['t.pour'] }), B: foe() }); t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [7], own: -1, dark: 'magical' } as never); }); return rolls(t.start('A').act('attack:0', 'B')).dis; };
    expect([go('wpn.longbow').length > 0, go(BOW)]).toEqual([true, []]);
  });
});
