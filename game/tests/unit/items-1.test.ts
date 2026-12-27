import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { gear } from '../../src/engine/unit.ts';
import type { ActSpec, Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('items-1'); });

const ID = 'fx.items-1.';
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const items = (l: string[]): One[] => l.map((e) => ({ e, q: 1 }));
const hero = (l: string[], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => ({ plain: ab, rec: { items: items(l) }, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, side: 1, ...x });
const bad = (l: string[], x: One = {}, ab: Abs = [5, 3, 0, 0]): One => ({ ...hero(l, x, ab), side: 1 });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const act = (name: string, x: Partial<ActSpec> & { do: Op[] }): string => rule(name, { acts: [{ id: 'use', name, cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12 }], ...x }] });
const press = (r: string): string => `ability:${r}#act.use`;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
type Rolled = { u: number; adv: string[]; dis: string[]; total: number; nat: number };
const check = (t: Table, who: string): Rolled => (t.evs('check') as unknown as Rolled[]).filter((e) => e.u === t.id(who)).at(-1)!;
const asked = (t: Table, what: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(what)));
const av = (t: Table): number => (t.evs('av').at(-1) as unknown as { full: number }).full;
const at = (t: Table, who: string): [number, number] => [t.u(who).at === 'in' ? (t.u(who) as unknown as { sq: number }).sq % t.s.map.w : -1, Math.floor((t.u(who) as unknown as { sq: number }).sq / t.s.map.w)];

/** A lets B, who wears `item`, take what `ops` do. */
const hexed = (item: string, ops: Op[], row = 'BA..'): Table => {
  const r = act(`hex-${item}-${JSON.stringify(ops).length}-${row}`, { do: ops });
  return put([row], { A: foe({ rules: [r] }), B: hero([item], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B');
};
const hurt = (item: string, type: string): number => lost(hexed(item, [{ op: 'damage', to: 't0', roll: '8', type } as Op]), 'B');
const gets = (item: string, c: string): boolean => has(hexed(item, [{ op: 'cond', to: 't0', c } as Op]), 'B', c);

describe('Chest armour', () => {
  it("itm.pilgrims-quilted-coat (4693): Advantage against the weather, and against nothing else", () => {
    const w = (ent: string): Rolled => {
      C.addRule(ent, ent, { name: ent, on: [{ at: 'roundEnd', do: [{ op: 'each', of: 'heroes', do: [{ op: 'check', who: 'it', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] }] }] });
      return check(put(['A...'], { A: hero(['itm.pilgrims-quilted-coat']) }).set((s) => { s.global.push({ r: ent, id: s.nextId++, own: -1 }); }).round(), 'A');
    };
    expect(w('wea.items.gale').adv).toHaveLength(1);
    expect(w('sec.items.quake').adv).toEqual([]);
    const t = put(['A...'], { A: hero(['itm.pilgrims-quilted-coat']) });
    expect([gear(t.s, t.u('A')).maxSpeed, gear(t.s, t.u('A')).chest?.dexPen]).toEqual([7, 0]);
  });
  it('itm.emberguard-jack (4701): Resistant to fire, and no Burning', () => {
    expect(hurt('itm.emberguard-jack', 'fire')).toBe(4);
    expect(hurt('itm.emberguard-jack', 'ice')).toBe(8);
    expect(gets('itm.emberguard-jack', 'burning')).toBe(false);
    expect(gets('itm.emberguard-jack', 'slowed')).toBe(true);
  });
  it('itm.gravewarden-scale (4709): Resistant to necrotic, never Cursed or Sleeping', () => {
    expect(hurt('itm.gravewarden-scale', 'necrotic')).toBe(4);
    expect(hurt('itm.gravewarden-scale', 'holy')).toBe(8);
    expect(gets('itm.gravewarden-scale', 'cursed')).toBe(false);
    expect(gets('itm.gravewarden-scale', 'sleeping')).toBe(false);
    expect(gets('itm.gravewarden-scale', 'stunned')).toBe(true);
  });
  it('itm.stormwrack-plate (4717): Resistant to lightning', () => {
    expect(hurt('itm.stormwrack-plate', 'lightning')).toBe(4);
    expect(hurt('itm.stormwrack-plate', 'fire')).toBe(8);
  });
  it("itm.stormwrack-plate (4717): an enemy's forced movement is 1\" shorter, and an ally's is not", () => {
    const go = (side: 0 | 1, d: number): number => {
      const r = act(`shove-${side}-${d}`, { do: [{ op: 'push', to: 't0', d }] });
      const t = put(['AB......'], { A: { plain: [0, 0, 0, 0], side, rules: [r] }, B: hero(['itm.stormwrack-plate'], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B');
      return at(t, 'B')[0] - 1;
    };
    expect(go(1, 3)).toBe(2);
    expect(go(1, 1)).toBe(0);
    expect(go(0, 3)).toBe(3);
  });
});

/** A attacks B with `w`; B holds `sh`. */
const duel = (sh: string, w = 'wpn.mace', row = 'AB......', a: One = {}): Table => put([row], { A: hero([w], a, [3, 3, 0, 0]), B: bad([sh]) }).start('A');

describe('shields', () => {
  it('itm.deflecting-main-gauche (4694): d4 AD against melee, and +3 AV with no die against a ranged weapon', () => {
    const m = duel('itm.deflecting-main-gauche').say('react.block').dice([6, 5], [4, 3]).act('attack:0', 'B');
    expect(m.left).toBe(0);
    expect(av(m)).toBe(3);
    const r = duel('itm.deflecting-main-gauche', 'wpn.longbow', 'A.....B.').say('react.block').dice([8, 6]).act('attack:0', 'B');
    expect(r.left).toBe(0);
    expect(av(r)).toBe(3);
    expect(lost(r, 'B')).toBe(6 + 3 - 3);
    const th = duel('itm.deflecting-main-gauche', 'wpn.throwing-knives', 'A.....B.').say('react.block').dice([4, 3], [4, 2]).act('attack:0:thrown', 'B');
    expect(av(th)).toBe(3);
  });
  it('itm.deflecting-main-gauche (4694): a melee weapon too, and it Parries as a Main-Gauche does', () => {
    const t = put(['AB'], { A: hero(['itm.deflecting-main-gauche'], {}, [0, 3, 0, 0]), B: foe() }).start('A').dice([4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 3);
    const d = duel('itm.deflecting-main-gauche').dice([6, 3]).act('attack:0', 'B');
    expect(asked(d, 'react.parry')).toBe(true);
    expect(asked(d, 'react.block')).toBe(true);
  });
  it("itm.vanguards-targe (4695): 1\" of Difficult Terrain is free in each Move", () => {
    const go = (l: string[]): number | null => { const t = put(['Addd....'], { A: hero(l) }).start('A'); const p = legal.path(t.s, 0, 'walk', t.sq(2, 0)) as unknown as { cost: number } | null; return p ? p.cost : null; };
    expect(go([])! - go(['itm.vanguards-targe'])!).toBeGreaterThan(0);
    expect(go(['shd.targe'])).toBe(go([]));
  });
  it("itm.vanguards-targe (4695): the Targe's own +1 against melee stays (4685)", () => {
    const t = duel('itm.vanguards-targe').say('react.block').dice([6, 5], [4, 2]).act('attack:0', 'B');
    expect(av(t)).toBe(2 + 1);
  });
  it("itm.brawlers-spiked-targe (4702): the spike deals 1d6 piercing and is Agile", () => {
    const t = put(['AB'], { A: hero(['itm.brawlers-spiked-targe'], {}, [3, 0, 0, 0]), B: foe({ hp: 60 }) }).start('A');
    t.dice([6, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 3);
    expect((t.evs('attack').at(-1) as unknown as { types: string[] }).types).toEqual(['piercing']);
    // Agile: the second attack with it has no Disadvantage, so one die.
    t.dice([6, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(8 + 7);
  });
  it("itm.brawlers-spiked-targe (4702): the Spiked Targe's +1 to a Block against melee", () => {
    const t = duel('itm.brawlers-spiked-targe').say('react.block').dice([6, 5], [4, 2]).act('attack:0', 'B');
    expect(av(t)).toBe(2 + 1);
  });
  const shot = (row: [string, string], holder: One = {}, w = 'wpn.longbow'): Table => {
    const t = put(row, { A: hero([w], {}, [2, 3, 0, 0]), B: foe({ hp: 60 }), C: bad(['itm.arrow-catcher-round-shield'], holder) }).start('A');
    return t;
  };
  it('itm.arrow-catcher-round-shield (4703): ranged base dice against an ally within 2" roll with Disadvantage', () => {
    const t = shot(['A.....B.', '......C.']).dice([8, 7], [8, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(2 + 3);
  });
  it('itm.arrow-catcher-round-shield (4703): not beyond 2", not the holder, and not in melee, but still from a holder who is Knocked Out (R-285)', () => {
    const far = shot(['A.....B..C', '..........']).dice([8, 7]).act('attack:0', 'B');
    expect(lost(far, 'B')).toBe(7 + 3);
    expect(lost(shot(['A.....C.B.', '..........']).dice([8, 7]).act('attack:0', 'C'), 'C')).toBe(7 + 3);
    expect(lost(shot(['A.....BC..', '..........'], { hp: 0 }).dice([8, 7], [8, 2]).act('attack:0', 'B'), 'B')).toBe(2 + 3);
    expect(lost(shot(['AB........', '.C........'], {}, 'wpn.mace').dice([6, 5]).act('attack:0', 'B'), 'B')).toBe(5 + 2);
  });
  const guard = (ab: string, ops: { kind: 'power' | 'ability'; side?: 0 | 1 }): Rolled => {
    const fail: Op[] = [{ op: 'cond', to: 'tgt', c: 'slowed' }];
    const ask: Op[] = [{ op: 'check', who: 't0', ab, fail } as Op];
    const who = { plain: [0, 0, 0, 0] as Abs, side: ops.side ?? 1, ap: 3, nrg: 5 };
    if (ops.kind === 'power') {
      C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'any' }], do: ask } as PowerSpec);
      const t = put(['A..B'], { A: hero(['itm.spell-guard-heater-shield'], { ap: 3 }, [5, 0, 0, 0]), B: { ...who, rec: { powers: ['pow.arcane.arcane-dart'] } } }).start('B').dice([20, 15], [20, 5], [20, 7]).act('power:pow.arcane.arcane-dart', 'A');
      return check(t, 'A');
    }
    const r = act(`glare-${ab}`, { do: ask });
    return check(put(['A..B'], { A: hero(['itm.spell-guard-heater-shield'], {}, [5, 0, 0, 0]), B: { ...who, rules: [r] } }).start('B').act(press(r), 'A'), 'A');
  };
  it('itm.spell-guard-heater-shield (4710): Advantage on SPI and INT Checks against an enemy Power', () => {
    expect(guard('SPI', { kind: 'power' }).adv).toHaveLength(1);
    expect(guard('INT', { kind: 'power' }).adv).toHaveLength(1);
  });
  it("itm.spell-guard-heater-shield (4710): not a DEX Check, not an ally's Power, and not a Special Ability", () => {
    expect(guard('DEX', { kind: 'power' }).adv).toEqual([]);
    expect(guard('SPI', { kind: 'power', side: 0 }).adv).toEqual([]);
    expect(guard('SPI', { kind: 'ability' }).adv).toEqual([]);
  });
  const sun = (m: string, x: One = {}, a: One = {}): Table => put(['AB'], { A: { m, ...a }, B: bad(['itm.sun-crest-kite-shield'], x) }).start('B').end().start('A');
  const strikes = (tags: string[], x: One = {}, die = 1): Table => {
    const t = put(['AB'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: bad(['itm.sun-crest-kite-shield'], x) }).set((s) => { s.units[0].tags = tags as never; }).start('A');
    return (die === 1 ? t.dice([6, 1], [4, 3]) : t.dice([6, die], [4, 3])).act('attack:0', 'B');
  };
  it('itm.sun-crest-kite-shield (4711): an Undead or Fiend who attacks in melee suffers 1d4 holy, even on a Total Miss', () => {
    expect(lost(strikes(['undead']), 'A')).toBe(3);
    expect(lost(strikes(['fiend'], {}, 4), 'A')).toBe(3);
  });
  it('itm.sun-crest-kite-shield (4711): not the living, and not when the holder is Knocked Out by it (R-115)', () => {
    const t = put(['AB'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: bad(['itm.sun-crest-kite-shield']) }).start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(0);
    const k = put(['AB'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: bad(['itm.sun-crest-kite-shield'], { hp: 1 }) }).set((s) => { s.units[0].tags = ['undead'] as never; }).start('A').dice([6, 4], [20, 5]).act('attack:0', 'B');
    expect(lost(k, 'A')).toBe(0);
    expect(k.left).toBe(0);
  });
  it("itm.sun-crest-kite-shield (4711): the Kite Shield's +1 against a ranged attack stays", () => {
    const t = duel('itm.sun-crest-kite-shield', 'wpn.longbow', 'A.....B.').say('react.block').dice([8, 6], [8, 2]).act('attack:0', 'B');
    expect(av(t)).toBe(2 + 1);
  });
  const gaze = (die = 4, say = true): Table => {
    const t = put(['AB'], { A: hero(['wpn.mace'], { ap: 6 }, [1, 0, 0, 0]), B: bad(['itm.gorgon-faced-wall-shield']) }).start('A');
    if (say) t.say('yes');
    return t.dice([6, die], ...(die > 1 && say ? [[20, 2] as [number, number]] : [])).act('attack:0', 'B');
  };
  it('itm.gorgon-faced-wall-shield (4718): after a melee attack, a failed SPI Check Immobilizes, once a round', () => {
    const t = gaze();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.say('yes').dice([6, 4], [6, 4]).act('attack:0', 'B');
    expect(t.evs('check')).toHaveLength(1);
    expect(t.left).toBe(0);
  });
  it('itm.gorgon-faced-wall-shield (4718): nothing after a Total Miss, and a declined gaze is not spent', () => {
    expect(gaze(1).evs('check')).toHaveLength(0);
    const t = gaze(4, false);
    expect(t.evs('check')).toHaveLength(0);
    t.say('yes').dice([6, 4], [6, 3], [20, 2]).act('attack:0', 'B');
    expect(t.evs('check')).toHaveLength(1);
  });
  const cleave = (row: string[], shield: string): Table =>
    put(row, { A: hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]), B: { m: 'mon.goblin', hp: 1 }, C: foe({ hp: 60 }), D: bad([shield]) }).start('A').say('C');
  it('itm.bulwark-of-the-ancients (4719): no Cleave against an ally within 1" or against the holder', () => {
    const rows = ['..B.....', '.A......', '..CD....'];
    expect(lost(cleave(rows, 'shd.round-shield').act('attack:0', 'B'), 'C')).toBeGreaterThan(0);
    expect(lost(cleave(rows, 'itm.bulwark-of-the-ancients').act('attack:0', 'B'), 'C')).toBe(0);
    // Two squares away is beyond 1".
    expect(lost(cleave(['..B.....', '.A......', '..C.D...'], 'itm.bulwark-of-the-ancients').act('attack:0', 'B'), 'C')).toBeGreaterThan(0);
    const own = put(['.B......', '.A......', '..D.....'], { A: hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]), B: { m: 'mon.goblin', hp: 1 }, D: bad(['itm.bulwark-of-the-ancients']) }).start('A').say('D').act('attack:0', 'B');
    expect(lost(own, 'D')).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719, R-285): a Knocked Out holder still protects', () => {
    const t = put(['..B.....', '.A......', '..CD....'], { A: hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]), B: { m: 'mon.goblin', hp: 1 }, C: foe({ hp: 60 }), D: bad(['itm.bulwark-of-the-ancients'], { hp: 0 }) }).start('A').say('C');
    expect(lost(t.act('attack:0', 'B'), 'C')).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719): a Sweep cannot take in the protected', () => {
    const sweep = (sh: string): string | null => put(['..B.....', '.A......', '..CD....'], { A: hero(['wpn.glaive'], {}, [5, 1, 0, 0]), B: foe(), C: foe(), D: bad([sh]) }).start('A').no('attack:0', 'B', { opts: ['sweep'] });
    expect(sweep('shd.round-shield')).toBe(null);
    const t = put(['..B.....', '.A......', '..CD....'], { A: hero(['wpn.glaive'], {}, [5, 1, 0, 0]), B: foe(), C: foe(), D: bad(['itm.bulwark-of-the-ancients']) }).start('A');
    expect(t.no('attack:0', 'B', { opts: ['sweep'] })).toBe('Sweep cannot be used there.');
  });
  it('itm.the-aegis (4725): a Critical Hit loses the Deadly dice and the first exploding die', () => {
    // Stiletto: d4, Deadly. Without the Aegis: 4, its explosion 2, a Deadly die 3, and DEX 3.
    const go = (sh: string, ...r: [number, number][]): Table => put(['AB'], { A: hero(['wpn.stiletto'], {}, [3, 3, 0, 0]), B: bad([sh], { hp: 60 }) }).start('A').dice(...r).act('attack:0', 'B');
    expect(lost(go('shd.buckler', [4, 4], [4, 2], [4, 3]), 'B')).toBe(4 + 2 + 3 + 3);
    expect(lost(go('itm.the-aegis', [4, 4], [4, 2]), 'B')).toBe(4 + 3);
  });
  it('itm.the-aegis (4725): +1 AV in a Block, and a Parry as with a Buckler', () => {
    const t = duel('itm.the-aegis').say('react.block').dice([6, 3], [4, 2]).act('attack:0', 'B');
    expect(av(t)).toBe(2 + 1);
    expect(asked(duel('itm.the-aegis').dice([6, 3]).act('attack:0', 'B'), 'react.parry')).toBe(true);
  });
  const wall = (w: string, ops?: Op[]): Table => put(['AB......'], { A: hero([w], { ap: 6 }, [5, 0, 0, 0]), B: bad(['itm.wall-of-the-world']) }).start('A');
  it('itm.wall-of-the-world (4726): no Prone from Trip or Heavy', () => {
    // It may be tried, to no effect (owner, D-157).
    const t = wall('wpn.flail').dice([20, 20], [20, 19]).act('trip:0', 'B', { opts: ['STR'] });
    expect(has(t, 'B', 'prone')).toBe(false);
    const h = wall('wpn.greataxe').set((s) => { s.units[1].hp = s.units[1].hpMax = 60; }).say('prone').dice([12, 12], [20, 5]).act('attack:0', 'B');
    expect(has(h, 'B', 'prone')).toBe(false);
    const p = put(['AB'], { A: hero(['wpn.greataxe'], {}, [5, 0, 0, 0]), B: bad(['shd.round-shield'], { hp: 60 }) }).start('A').say('prone').dice([12, 12], [20, 5]).act('attack:0', 'B');
    expect(has(p, 'B', 'prone')).toBe(true);
  });
  it('itm.wall-of-the-world (4726): a non-magical weapon attack cannot knock Prone, but a Power can', () => {
    const felled = (ops: Op[], w: string): boolean => {
      const r = rule(`fell-${w}-${ops.length}`, { on: [{ at: 'attackDamaged', do: ops }] });
      return has(put(['AB'], { A: hero([w], { rules: [r] }), B: bad(['itm.wall-of-the-world']) }).start('A').dice([6, 5]).act('attack:0', 'B'), 'B', 'prone');
    };
    expect(felled([{ op: 'cond', to: 'tgt', c: 'prone' }], 'wpn.mace')).toBe(false);
    expect(gets('itm.wall-of-the-world', 'prone')).toBe(true);
  });
  it("itm.wall-of-the-world (4726): an enemy's forced movement is 2\" shorter", () => {
    const go = (side: 0 | 1): number => {
      const r = act(`heave-${side}`, { do: [{ op: 'push', to: 't0', d: 3 }] });
      return at(put(['AB......'], { A: { plain: [0, 0, 0, 0], side, rules: [r] }, B: hero(['itm.wall-of-the-world'], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B'), 'B')[0] - 1;
    };
    expect(go(1)).toBe(1);
    expect(go(0)).toBe(3);
  });
});

describe('more limits', () => {
  it('itm.spell-guard-heater-shield (4710): a magic item counts', () => {
    const r = 'itm.fx-items-1-orb';
    C.addRule(r, r, { name: 'Orb', acts: [{ id: 'use', name: 'Orb', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] }] });
    const t = put(['A..B'], { A: hero(['itm.spell-guard-heater-shield'], {}, [5, 0, 0, 0]), B: foe({ rules: [r] }) }).start('B').act(press(r), 'A');
    expect(check(t, 'A').adv).toHaveLength(1);
  });
  it('itm.gorgon-faced-wall-shield (4718): no gaze from a holder whom the blow Knocked Out (R-115), nor after a ranged attack', () => {
    const k = put(['AB'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: bad(['itm.gorgon-faced-wall-shield'], { hp: 1 }) }).start('A').say('yes').dice([6, 4], [20, 5]).act('attack:0', 'B');
    expect(k.evs('check')).toHaveLength(0);
    const t = put(['A.....B.'], { A: hero(['wpn.longbow'], {}, [2, 3, 0, 0]), B: bad(['itm.gorgon-faced-wall-shield'], { hp: 60 }) }).start('A').say('yes').dice([8, 4]).act('attack:0', 'B');
    expect(t.evs('check')).toHaveLength(0);
  });
  it('itm.sun-crest-kite-shield (4711): nothing for a ranged attack', () => {
    const t = put(['A.....B.'], { A: hero(['wpn.longbow'], {}, [2, 3, 0, 0]), B: bad(['itm.sun-crest-kite-shield'], { hp: 60 }) }).set((s) => { s.units[0].tags = ['undead'] as never; }).start('A').dice([8, 4]).act('attack:0', 'B');
    expect(lost(t, 'A')).toBe(0);
  });
  it('itm.wall-of-the-world (4726): a magical weapon can still knock Prone with a plain attack', () => {
    const r = rule('magic-fell', { on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] });
    const t = put(['AB'], { A: hero(['itm.flametongue-shortsword'], { rules: [r] }), B: bad(['itm.wall-of-the-world'], { hp: 60 }) }).start('A').dice([6, 4]).act('attack:0', 'B');
    expect(has(t, 'B', 'prone')).toBe(true);
  });
  it('itm.guardian-mace (4734): an attack with another weapon grants nothing', () => {
    const t = put(['AB'], { A: hero(['wpn.shortsword', 'itm.guardian-mace'], {}, [3, 0, 0, 0]), B: foe({ hp: 60 }) }).start('A').dice([6, 3]).act('attack:0', 'B');
    expect(t.u('A').rules.filter((x) => JSON.stringify(x).includes('guardian'))).toEqual([]);
  });
  it('itm.thunderous-greathammer (4748): a parried Critical Hit still pushes, for the push asks for no damage (1691)', () => {
    const t = put(['.....', '.AB..', '..C..'], { A: hero(['itm.thunderous-greathammer'], {}, [5, 0, 0, 0]), B: bad(['wpn.longsword'], { hp: 60 }, [40, 0, 0, 0]), C: foe({ hp: 60 }) }).start('A');
    t.say('react.parry').dice([12, 12], [20, 2], [10, 3]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(60);
    // 1691: "Effects of that attack that do not require it to damage you resolve normally."
    expect(at(t, 'C')).toEqual([2, 3]);
  });
});

describe('Tier 1 weapons', () => {
  const swing = (w: string, ab: Abs = [3, 3, 0, 0], b: One = {}, row = 'AB......'): Table => put([row], { A: hero([w], { ap: 6 }, ab), B: foe({ hp: 60, ...b }) }).start('A');
  it('itm.surestrike-sword (4732): a base die of 1 may be rolled again, and the second result stands', () => {
    const t = swing('itm.surestrike-sword').say('yes').dice([10, 1], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 3);
    const u = swing('itm.surestrike-sword').say('yes').dice([10, 1], [10, 1]).act('attack:0', 'B');
    expect(u.left).toBe(0);
    const n = swing('wpn.longsword').dice([10, 1]).act('attack:0', 'B');
    expect(n.left).toBe(0);
  });
  it('itm.ember-dagger (4733): fire instead of piercing, d4+1, and it can be thrown', () => {
    const t = swing('itm.ember-dagger').dice([4, 2]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(2 + 1 + 3);
    expect((t.evs('attack').at(-1) as unknown as { types: string[] }).types).toEqual(['fire']);
    expect(swing('itm.ember-dagger', [0, 3, 0, 0], {}, 'A.....B.').no('attack:0:thrown', 'B')).toBe(null);
  });
  it('itm.guardian-mace (4734): +1 to the next AD roll after an attack with it, once', () => {
    const t = put(['AB'], { A: hero(['itm.guardian-mace', 'arm.breastplate'], { hp: 60, ap: 3 }), B: bad(['wpn.mace'], { hp: 60, ap: 3 }, [1, 0, 0, 0]) }).start('A').dice([6, 3]).act('attack:0', 'B').end().start('B');
    t.dice([6, 5], [6, 3], [6, 2]).act('attack:0', 'A');
    const first = av(t);
    t.dice([6, 5], [6, 3], [6, 2]).act('attack:0', 'A');
    expect(first - av(t)).toBe(1);
  });
  it('itm.guardian-mace (4734): one roll gets the +1, and it ends with the round', () => {
    const t = put(['AB'], { A: hero(['itm.guardian-mace', 'arm.breastplate', 'shd.round-shield'], { hp: 60, ap: 3 }), B: bad(['wpn.mace'], { hp: 60, ap: 3 }, [1, 0, 0, 0]) }).start('A').dice([6, 3]).act('attack:0', 'B').end().start('B');
    t.say('react.block').dice([6, 5], [6, 3], [6, 3], [6, 2]).act('attack:0', 'A');
    const first = av(t);
    t.say('react.block').dice([6, 5], [6, 3], [6, 3], [6, 2]).act('attack:0', 'A');
    expect(first - av(t)).toBe(1);
    const u = put(['AB'], { A: hero(['itm.guardian-mace', 'arm.breastplate'], { hp: 60 }), B: bad(['wpn.mace'], { hp: 60 }, [1, 0, 0, 0]) }).start('A').dice([6, 3]).act('attack:0', 'B').end().round().start('B');
    u.dice([6, 5], [6, 3], [6, 2]).act('attack:0', 'A');
    const late = av(u);
    u.dice([6, 5], [6, 3], [6, 2]).act('attack:0', 'A');
    expect(late).toBe(av(u));
  });
  it('itm.rime-hatchet (4735): damage pushes 1" directly away, and no damage does not', () => {
    const t = swing('itm.rime-hatchet').dice([6, 2]).act('attack:0', 'B');
    expect(at(t, 'B')).toEqual([2, 0]);
    expect((t.evs('attack').at(-1) as unknown as { types: string[] }).types).toEqual(['ice']);
    expect(at(swing('itm.rime-hatchet', [3, 3, 0, 0], { rules: [rule('frost', { mods: [{ q: 'immune', v: 'ice' }] })] }).dice([6, 2]).act('attack:0', 'B'), 'B')).toEqual([1, 0]);
  });
  it("itm.tricksters-rapier (4736): Parry against a ranged attack, and an ordinary Rapier cannot", () => {
    const go = (w: string): boolean => asked(put(['A....B'], { A: hero(['wpn.longbow'], {}, [2, 3, 0, 0]), B: bad([w], {}, [0, 3, 0, 0]) }).start('A').dice([8, 4]).act('attack:0', 'B'), 'react.parry');
    expect(go('itm.tricksters-rapier')).toBe(true);
    expect(go('wpn.rapier')).toBe(false);
  });
  it('itm.sentinel-pike (4737): 1 AV ignored at 2" and not against an adjacent target', () => {
    const go = (row: string[]): number => lost(put(row, { A: hero(['itm.sentinel-pike'], {}, [4, 0, 0, 0]), B: foe({ hp: 60, av: 3 }) }).start('A').dice([10, 5]).act('attack:0', 'B'), 'B');
    expect(go(['A.B'])).toBe(5 + 4 - 2);
    expect(go(['A.', '.B'])).toBe(5 + 4 - 3);
    expect(go(['A..', '...', '..B'])).toBe(5 + 4 - 2);
    expect(go(['AB.'])).toBe(5 + 4 - 3);
  });
  it('itm.ironbane-maul (4738): ignores up to 1 AV', () => {
    expect(lost(swing('itm.ironbane-maul', [4, 0, 0, 0], { av: 3 }).dice([12, 5]).act('attack:0', 'B'), 'B')).toBe(5 + 4 - 2);
    expect(lost(swing('itm.ironbane-maul', [4, 0, 0, 0]).dice([12, 5]).act('attack:0', 'B'), 'B')).toBe(9);
  });
  it('itm.elven-bow (4739): 18", Agile, and Elven lowers the DEX requirement to 2', () => {
    const t = swing('itm.elven-bow', [2, 2, 0, 0], {}, 'A.........B.');
    t.dice([8, 5]).act('attack:0', 'B');
    t.dice([8, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(5 + 2 + 4 + 2);
  });
  it('itm.crushing-flail (4740): +2 on the Trip Check with this weapon, and not with another', () => {
    const go = (w: string): number => { const t = put(['AB'], { A: hero([w], {}, [3, 0, 0, 0]), B: foe() }).start('A').dice([20, 9], [20, 9]).act('trip:0', 'B'); const c = check(t, 'A'); return c.total - c.nat; };
    expect(go('itm.crushing-flail') - go('wpn.flail')).toBe(2);
  });
  it('itm.bloodletter-sickle (4741): 1 more damage against a target who has a Wound', () => {
    const go = (wounds: number): number => lost(put(['AB'], { A: hero(['itm.bloodletter-sickle'], {}, [3, 2, 0, 0]), B: bad([], { hp: 20 }) }).set((s) => { s.units[1].wounds = wounds; }).start('A').dice([6, 2]).act('attack:0', 'B'), 'B');
    expect(go(0)).toBe(2 + 3);
    expect(go(1)).toBe(2 + 3 + 1);
    expect(go(2)).toBe(2 + 3 + 1);
  });
});

describe('Tier 2 weapons', () => {
  it('itm.flametongue-shortsword (4747): a Critical Hit adds 1d4 fire that does not explode', () => {
    const go = (...r: [number, number][]): Table => put(['AB'], { A: hero(['itm.flametongue-shortsword']), B: foe({ hp: 60 }) }).start('A').dice(...r).act('attack:0', 'B');
    const t = go([6, 6], [6, 2], [4, 4]);
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(6 + 2 + 3 + 4);
    const n = go([6, 5]);
    expect(lost(n, 'B')).toBe(5 + 3);
  });
  it('itm.thunderous-greathammer (4748): a Critical Hit pushes the enemies beside the target 1" away from it', () => {
    const go = (die: number, b: One = {}): Table => {
      const t = put(['.....', '.AB..', '..CD.', '.....'], { A: hero(['itm.thunderous-greathammer'], {}, [5, 0, 0, 0]), B: foe({ hp: 60, ...b }), C: foe({ hp: 60 }), D: foe({ hp: 60 }) }).start('A').say('no');
      return (die === 12 ? t.dice([12, 12], [20, 2]) : t.dice([12, die])).act('attack:0', 'B');
    };
    const t = go(12);
    expect(at(t, 'B')).toEqual([2, 1]);
    expect(at(t, 'C')).toEqual([2, 3]);
    // Diagonal from B: any square that is farther from it will do (1368).
    expect(at(t, 'D')[0]).toBe(4);
    expect(at(t, 'A')).toEqual([1, 1]);
    expect(at(go(5), 'C')).toEqual([2, 2]);
    // A target that the blow removes: the others are still pushed from where it stood.
    expect(at(go(12, { m: 'mon.goblin', plain: undefined, hp: 1 }), 'C')).toEqual([2, 3]);
  });
  it('itm.vampiric-stiletto (4749): dropping a living target to 0 HP gives 3 Temporary HP until the round ends', () => {
    const go = (b: One): Table => put(['AB'], { A: hero(['itm.vampiric-stiletto'], {}, [1, 3, 0, 0]), B: b }).start('A').dice([4, 3]).act('attack:0', 'B');
    const t = go({ m: 'mon.goblin', hp: 1 });
    expect(t.u('A').thp).toBe(3);
    t.end().round();
    expect(t.u('A').thp).toBe(0);
    expect(go({ m: 'mon.goblin', hp: 60 }).u('A').thp).toBe(0);
    expect(go({ m: 'mon.undead-warrior', hp: 1 }).u('A').thp).toBe(0);
  });
  it('itm.phasing-rapier (4750): AV cannot stop the DEX modifier, and stops the die', () => {
    const go = (w: string, av_: number): number => lost(put(['AB'], { A: hero([w], {}, [0, 3, 0, 0]), B: foe({ hp: 60, av: av_ }) }).start('A').dice([8, 5]).act('attack:0', 'B'), 'B');
    expect(go('itm.phasing-rapier', 20)).toBe(3);
    expect(go('itm.phasing-rapier', 2)).toBe(6);
    expect(go('wpn.rapier', 20)).toBe(0);
  });
});
