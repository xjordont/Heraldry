import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { gear } from '../../src/engine/unit.ts';
import type { ActSpec, Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('items-1', 'arcane-1'); });

const ID = 'fx.audit-items-1.';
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

type P = [number, number];
const D = (d: number, r: number): P => [d, r];
/** A swings `w` at B. */
const hit = (w: string, ab: Abs, b: One, dice: P[], rows = ['AB......'], a: One = {}): Table => put(rows, { A: hero([w], { ap: 6, ...a }, ab), B: b }).start('A').dice(...dice).act('attack:0', 'B');
const poked = (item: string, dice: P[]): Table => hit('wpn.mace', [1, 0, 0, 0], bad([item], { hp: 20 }, [5, 3, 0, 0]), dice);
/** What a Chest says: the AD die, DEX Pen, and Max Speed. */
const chest = (item: string): unknown[] => { const t = put(['A.'], { A: hero([item], {}, [5, 0, 0, 0]) }); const c = gear(t.s, t.u('A')); return [c.chest?.dexPen, c.maxSpeed]; };
const undead = (t: Table, ...w: string[]): Table => t.set((s) => { for (const x of w) s.units[t.id(x)].tags = ['undead'] as never; });

const duel = (sh: string, w = 'wpn.mace', row = 'AB......', a: One = {}): Table => put([row], { A: hero([w], a, [3, 3, 0, 0]), B: bad([sh]) }).start('A');

describe('audit: Chest armour', () => {
  it('itm.pilgrims-quilted-coat (4693): d3 AD on every physical hit, and no Advantage against an ability', () => {
    const t = poked('itm.pilgrims-quilted-coat', [D(6, 5), D(3, 2)]);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
    expect(check(hexed('itm.pilgrims-quilted-coat', [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] } as Op]), 'B').adv).toEqual([]);
  });
  it('itm.emberguard-jack (4701): d6 AD, DEX Pen -1, 6", and half of 7 fire is 3', () => {
    const t = poked('itm.emberguard-jack', [D(6, 5), D(6, 2)]);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
    expect(chest('itm.emberguard-jack')).toEqual([-1, 6]);
    expect(lost(hexed('itm.emberguard-jack', [{ op: 'damage', to: 't0', roll: '7', type: 'fire' }]), 'B')).toBe(3);
  });
  it('itm.gravewarden-scale (4709): d8 AD, DEX Pen -3, 5", and Vulnerable cancels Resistant', () => {
    const t = poked('itm.gravewarden-scale', [D(6, 5), D(8, 4)]);
    expect([lost(t, 'B'), t.left]).toEqual([2, 0]);
    expect(chest('itm.gravewarden-scale')).toEqual([-3, 5]);
    const v = rule('weak', { mods: [{ q: 'vulnerable', v: 'necrotic' }] }), r = act('rot', { do: [{ op: 'damage', to: 't0', roll: '7', type: 'necrotic' }] });
    expect(lost(put(['BA'], { A: foe({ rules: [r] }), B: hero(['itm.gravewarden-scale'], { rules: [v] }, [5, 0, 0, 0]) }).start('A').act(press(r), 'B'), 'B')).toBe(7);
  });
  it('itm.stormwrack-plate (4717): d10 AD, DEX Pen -4, 4", a Pull is shorter, and so is a Rime Hatchet Push', () => {
    const t = poked('itm.stormwrack-plate', [D(6, 5), D(10, 3)]);
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
    expect(chest('itm.stormwrack-plate')).toEqual([-4, 4]);
    const r = act('hook', { do: [{ op: 'pull', to: 't0', d: 3 }] });
    expect(at(put(['A.....B.'], { A: foe({ rules: [r] }), B: hero(['itm.stormwrack-plate'], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B'), 'B')).toEqual([4, 0]);
    const h = hit('itm.rime-hatchet', [3, 0, 0, 0], bad(['itm.stormwrack-plate']), [D(6, 2)]);
    expect([lost(h, 'B'), at(h, 'B')[0]]).toEqual([5, 1]);
  });
});

describe('audit: shields', () => {
  it("itm.deflecting-main-gauche (4694): a Monster's ranged natural attack counts, its melee attack rolls the die, and without Block there is nothing", () => {
    const m = put(['AB'], { A: { m: 'mon.goblin', side: 1 }, B: hero(['itm.deflecting-main-gauche'], { ap: 3 }, [0, 2, 0, 0]) }).say('react.block').start('A');
    expect(m.evs('attack').length).toBeGreaterThan(0);
    const s = put(['A.......B'], { A: { m: 'mon.skeleton-archer', side: 1 }, B: hero(['itm.deflecting-main-gauche'], { ap: 3, hp: 60 }, [0, 2, 0, 0]) }).say('react.block').start('A');
    expect(av(s)).toBe(3);
    const r = duel('itm.deflecting-main-gauche', 'wpn.longbow', 'A.....B.').dice([8, 6]).act('attack:0', 'B');
    expect(lost(r, 'B')).toBe(9);
  });
  it('itm.vanguards-targe (4695): exactly 1" of each Move, in a second Move too, and never of a Shift', () => {
    const cost = (l: string[], mode: string, again = false): number | null => {
      const t = put(['A.ddd...'], { A: hero(l, { ap: 6 }) }).start('A');
      if (again) t.move(2, 0);
      const p = legal.path(t.s, 0, mode as never, t.sq(mode === 'shift' ? 2 : again ? 4 : 3, 0)) as unknown as { cost: number } | null;
      return p ? p.cost : null;
    };
    const one = cost(['shd.targe'], 'walk')! - cost(['itm.vanguards-targe'], 'walk')!;
    expect(cost(['shd.targe'], 'walk')).toBe(one * 5); // 1 open and 2 difficult squares: 1 + 4
    expect(cost(['itm.vanguards-targe'], 'walk', true)).toBe(one * 3); // 2 difficult squares: 4 - 1
    expect(cost(['itm.vanguards-targe'], 'shift')).toBe(cost(['shd.targe'], 'shift'));
  });
  it('itm.brawlers-spiked-targe (4702): a third attack has Disadvantage', () => {
    const t = put(['AB'], { A: hero(['itm.brawlers-spiked-targe'], { ap: 6 }, [3, 0, 0, 0]), B: foe({ hp: 60 }) }).start('A').dice([6, 5], [6, 4], [6, 5], [6, 2]).act('attack:0', 'B').act('attack:0', 'B').act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8 + 7 + 5, 0]);
  });
  it('itm.arrow-catcher-round-shield (4703): two of them are one Disadvantage, bonus dice are left alone, a natural bow counts, and 2.5" is too far', () => {
    const cat = bad(['itm.arrow-catcher-round-shield']), bonus = rule('spark', { mods: [{ q: 'bonusDice', v: '1d4', type: 'fire' }] });
    const t = put(['A.....BC', '......D.'], { A: hero(['wpn.longbow'], { rules: [bonus] }, [2, 3, 0, 0]), B: foe({ hp: 60 }), C: cat, D: cat }).start('A').dice([8, 7], [8, 2], [4, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([2 + 3 + 3, 0]);
    const far = put(['A.....B.', '........', '.......C'], { A: hero(['wpn.longbow'], {}, [2, 3, 0, 0]), B: foe({ hp: 60 }), C: cat }).start('A').dice([8, 7]).act('attack:0', 'B');
    expect([lost(far, 'B'), far.left]).toEqual([10, 0]);
    const m = put(['A......B', '.......C'], { A: { m: 'mon.skeleton-archer', side: 1 }, B: { plain: [0, 0, 0, 0], hp: 20 }, C: hero(['itm.arrow-catcher-round-shield'], {}, [2, 0, 0, 0]) }).start('A');
    expect((m.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis).toEqual(['Arrow-Catcher Round Shield']);
  });
  it("itm.spell-guard-heater-shield (4710): the SPI Check of an enemy's Gorgon-Faced Wall Shield is one against a magic item", () => {
    const go = (own: string): Table => put(['AB'], { A: hero(['wpn.mace', own], {}, [3, 0, 0, 0]), B: bad(['itm.gorgon-faced-wall-shield']) }).start('A').say('yes').dice([6, 3], ...(own.startsWith('itm') ? [D(20, 2), D(20, 18)] : [D(20, 2)])).act('attack:0', 'B');
    expect(check(go('itm.spell-guard-heater-shield'), 'A').adv).toHaveLength(1);
    expect(check(go('shd.round-shield'), 'A').adv).toEqual([]);
  });
  it('itm.spell-guard-heater-shield (4710): what an enemy Power has left behind is still its effect, and a mundane weapon is no magic item', () => {
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'any' }], do: [{ op: 'grant', to: 't0', rule: { name: 'Doom', on: [{ at: 'roundEnd', do: [{ op: 'check', who: 'self', ab: 'INT', fail: [{ op: 'cond', to: 'self', c: 'slowed' }] }] }] } }] } as PowerSpec);
    const t = put(['A..B'], { A: hero(['itm.spell-guard-heater-shield'], {}, [5, 0, 0, 0]), B: foe({ ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'] } }) }).start('B').dice([20, 15]).act('power:pow.arcane.arcane-dart', 'A').end().free().round();
    expect(check(t, 'A').adv).toHaveLength(1);
    const scare = rule('scare', { on: [{ at: 'attackDamaged', do: [{ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] }] });
    const u = put(['AB'], { A: foe({ ...hero(['wpn.mace'], { rules: [scare] }), side: 1 }), B: { ...hero(['itm.spell-guard-heater-shield'], {}, [5, 0, 0, 0]) } }).start('A').dice([6, 4], [20, 5]).act('attack:0', 'B');
    expect(check(u, 'B').adv).toEqual([]);
  });
  it('itm.sun-crest-kite-shield (4711): a Dodged attack has targeted the holder, two holders strike once each, and a Resistant attacker takes half', () => {
    const d = undead(put(['AB'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: bad(['itm.sun-crest-kite-shield'], { ap: 3 }) }), 'A').start('A').say('react.dodge').dice([6, 4], [20, 19], [4, 3]).act('attack:0', 'B');
    expect(lost(d, 'A')).toBe(3);
    const s = undead(put(['.B', 'A.', '.C'], { A: hero(['wpn.glaive'], {}, [5, 1, 0, 0]), B: bad(['itm.sun-crest-kite-shield'], { hp: 60 }), C: bad(['itm.sun-crest-kite-shield'], { hp: 60 }) }), 'A').start('A').free().act('attack:0', 'B', { opts: ['sweep'] });
    expect(s.evs('damage').filter((e) => (e as unknown as { u: number }).u === s.id('A'))).toHaveLength(2);
  });
  it('itm.gorgon-faced-wall-shield (4718): one gaze a round for all attackers, a new one the next round, and a passed Check does nothing', () => {
    const t = put(['ABC'], { A: hero(['wpn.mace'], { ap: 6, hp: 60 }, [1, 0, 0, 0]), C: hero(['wpn.mace'], { ap: 6 }, [1, 0, 0, 0]), B: bad(['itm.gorgon-faced-wall-shield'], { hp: 90 }) }).start('A').say('yes').dice([6, 4], [20, 20]).act('attack:0', 'B');
    expect(has(t, 'A', 'immobilized')).toBe(false);
    t.end().start('C').say('yes').dice([6, 4]).act('attack:0', 'B');
    expect(t.evs('check')).toHaveLength(1);
    t.end().round().start('C').dice([6, 4], [20, 1]).act('attack:0', 'B');
    expect(has(t, 'C', 'immobilized')).toBe(true);
  });
  const axe = hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]);
  it('itm.bulwark-of-the-ancients (4719): an attack against a protected ally cannot use Cleave on somebody else', () => {
    const go = (sh: string): number => lost(put(['DB......', '.A......', '..C.....'], { A: axe, B: foe({ hp: 1, ap: 0 }), C: foe({ hp: 60 }), D: bad([sh]) }).start('A').say('C').dice([10, 5], [20, 5], [10, 4], [10, 4]).act('attack:0', 'B'), 'C');
    expect(go('shd.round-shield')).toBeGreaterThan(0);
    expect(go('itm.bulwark-of-the-ancients')).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719): an attack that drops the holder was against them, so it cannot use Cleave', () => {
    const go = (sh: string): number => lost(put(['.B......', '.A......', '..C.....'], { A: axe, B: bad([sh], { hp: 1, ap: 0 }), C: foe({ hp: 60 }) }).start('A').say('C').dice([10, 5], [20, 5], [10, 4], [10, 4]).act('attack:0', 'B'), 'C');
    expect(go('shd.round-shield')).toBeGreaterThan(0);
    expect(go('itm.bulwark-of-the-ancients')).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719): a diagonal neighbour is within 1" (2.6, owner)', () => {
    const t = put(['..B.....', '.A......', '..C.....', '...D....'], { A: axe, B: foe({ hp: 1, ap: 0 }), C: foe({ hp: 60 }), D: bad(['itm.bulwark-of-the-ancients']) }).start('A').say('C').dice([10, 5], [20, 5], [10, 4], [10, 4]).act('attack:0', 'B');
    expect(lost(t, 'C')).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719): only that attack loses Cleave, and the next one has it again', () => {
    const t = put(['DB......', '.A......', 'E.C.....'], { A: hero(['wpn.battleaxe'], { ap: 6 }, [5, 0, 0, 0]), B: foe({ hp: 60, ap: 0 }), C: foe({ hp: 1, ap: 0 }), E: foe({ hp: 60 }), D: bad(['itm.bulwark-of-the-ancients'], { ap: 0 }) }).start('A').say('E');
    t.dice([10, 5]).act('attack:0', 'B').dice([10, 5], [10, 5], [20, 5], [10, 4], [10, 4]).act('attack:0', 'C');
    expect(lost(t, 'E')).toBe(9);
  });
  it("itm.bulwark-of-the-ancients (4719): the Tower Shield's rule stays: ranged dice from beyond 3\" have Disadvantage", () => {
    const t = duel('itm.bulwark-of-the-ancients', 'wpn.longbow', 'A.....B.').dice([8, 6], [8, 2]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('itm.the-aegis (4725): a Fatal weapon explodes with its own die, the first is ignored, and the next in the chain counts', () => {
    const t = hit('wpn.greataxe', [4, 0, 0, 0], bad(['itm.the-aegis'], { hp: 60 }), [D(12, 12), D(12, 12), D(12, 3)]);
    expect([lost(t, 'B'), t.left]).toEqual([12 + 1 + 3 + 4, 0]); // Greataxe 1d12+1 (3661)
  });
  it('itm.wall-of-the-world (4726): a Pull is 2" shorter, and a magical Trip weapon fells nobody either, though it may try (owner, D-157)', () => {
    const r = act('drag', { do: [{ op: 'pull', to: 't0', d: 3 }] });
    expect(at(put(['A.....B.'], { A: foe({ rules: [r] }), B: hero(['itm.wall-of-the-world'], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B'), 'B')).toEqual([5, 0]);
    const f = put(['AB'], { A: hero(['itm.crushing-flail'], {}, [5, 0, 0, 0]), B: bad(['itm.wall-of-the-world']) }).start('A').dice([20, 20], [20, 19]).act('trip:0', 'B', { opts: ['STR'] });
    expect([f.last.length > 0, f.u('B').cond.some((c) => c.c === 'prone')]).toEqual([true, false]);
  });
  it("itm.wall-of-the-world (4726): Deploy places it as Cover Terrain, and it is no longer in hand (4685)", () => {
    const t = put(['A...'], { A: hero(['itm.wall-of-the-world'], { ap: 3 }, [5, 0, 0, 0]) }).start('A').act('ability:shd.pavise#act.deploy', [1, 0]);
    expect(t.s.objs).toHaveLength(1);
    expect(t.u('A').items.filter((x) => x.slot)).toHaveLength(0);
  });
  /** A shoots or casts along the row. H deploys `sh` in column 4 and stands behind it, or with `inside` in its square. */
  const POW = { 0: 'pow.arcane.arcane-dart', 1: 'pow.arcane.arcane-bolt', 2: 'pow.arcane.fireball', 3: 'pow.arcane.meteor-impact' } as const;
  const fort = (sh: string, inside: boolean, area = false, rules: string[] = []): Table => {
    for (const p of Object.values(POW)) C.addPower(p, { target: [area ? { t: 'area', shape: { burst: 2 }, range: 12, hits: 'any' } : { t: 'unit', who: 'any' }], do: [{ op: 'damage', to: area ? 'area' : 't0', roll: '3', type: 'arcane' }] } as PowerSpec);
    const t = put(['A....H..'], { A: { plain: [2, 3, 4, 0], side: 1, ap: 9, nrg: 30, hp: 60, rules, rec: { items: items(['wpn.longbow']), powers: Object.values(POW), lvl: 5 } }, H: hero([sh], { ap: 6, hp: 60 }, [5, 0, 0, 0]) });
    t.start('H').act('ability:shd.pavise#act.deploy', [4, 0]);
    if (inside) t.move(4, 0);
    return t.end().start('A');
  };
  it('itm.wall-of-the-world (4726): once deployed, Tier 1 and 2 Powers alone find a wall on the sight line', () => {
    // The first form of this test expected a bow to have LOS through it. 698: "LOS is blocked if the sight line passes through the interior of a
    // Cover Terrain square that neither the source nor target occupies." Only who sees through Cover Terrain (4767) tells the two Terrain Types apart.
    const all = (t: Table): (string | null)[] => ['attack:0', ...Object.values(POW).map((p) => `power:${p}`)].map((b) => t.no(b, 'H'));
    const plain = all(fort('itm.wall-of-the-world', false));
    for (const why of [plain[0], plain[1], plain[4]]) expect(why).toMatch(/Cover Terrain/);
    for (const why of [plain[2], plain[3]]) expect(why).toMatch(/Blocking/);
    const eyes = rule('eyes', { mods: [{ q: 'ignoreCover', v: 'through' }] });
    const seen = all(fort('itm.wall-of-the-world', false, false, [eyes]));
    expect([seen[0], seen[1], seen[4]]).toEqual([null, null, null]);
    for (const why of [seen[2], seen[3]]) expect(why).toMatch(/Blocking/);
    expect(all(fort('shd.pavise', false, false, [eyes]))).toEqual([null, null, null, null, null]);
    // Whoever stands in its square: "Ignore the space the source occupies", and "Sight-line geometry is mutual" (2.7.1).
    expect(all(fort('itm.wall-of-the-world', true))).toEqual([null, null, null, null, null]);
  });
  it('itm.wall-of-the-world (4726): it stops the areas of Tier 1 and 2 Powers alone, for Cover stops no area (706)', () => {
    const burst = (sh: string, tier: 0 | 1 | 2 | 3): number => lost(fort(sh, false, true).dice([20, 15]).act(`power:${POW[tier]}`, { at: [3, 0] }), 'H') - before(sh);
    const before = (sh: string): number => lost(fort(sh, false, true), 'H');
    expect([0, 1, 2, 3].map((x) => burst('itm.wall-of-the-world', x as 0))).toEqual([3, 0, 0, 3]);
    expect([1, 2].map((x) => burst('shd.pavise', x as 1))).toEqual([3, 3]);
  });
  it('itm.wall-of-the-world (4726): deployed, it protects nobody from a Push, and picked up it is itself again and no wall', () => {
    const r = act('shove', { do: [{ op: 'push', to: 't0', d: 3 }] });
    const t = put(['.H......', '.A......'], { A: foe({ rules: [r], ap: 6 }), H: hero(['itm.wall-of-the-world'], { ap: 6 }, [5, 0, 0, 0]) }).start('H').act('ability:shd.pavise#act.deploy', [2, 0]);
    const o = t.s.objs[0], take = `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take'))}`;
    t.act(take);
    expect(t.u('H').items.filter((x) => x.q > 0).map((x) => x.e)).toEqual(['itm.wall-of-the-world']);
    expect(t.s.patches).toHaveLength(0);
    const p = put(['........', '........', '........', '.H......', '.A......'], { A: foe({ rules: [r], ap: 6 }), H: hero(['itm.wall-of-the-world'], { ap: 6 }, [5, 0, 0, 0]) }).start('H');
    p.act('ability:shd.pavise#act.deploy', [2, 3]).end().start('A').act(press(r), 'H');
    expect(at(p, 'H')).toEqual([1, 0]);
  });
});

describe('closing: the corrections of the first audit', () => {
  const guard = 'itm.spell-guard-heater-shield', ward = 'itm.bulwark-of-the-ancients', ham = 'itm.thunderous-greathammer';
  const self: Op[] = [{ op: 'check', who: 'self', ab: 'SPI', fail: [{ op: 'cond', to: 'self', c: 'slowed' }] }];
  it("itm.spell-guard-heater-shield (4710): the holder's own Power and own magic item are no enemy's, even when they target an enemy", () => {
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'any' }], do: self } as PowerSpec);
    const t = put(['A..B'], { A: { ...hero([guard], { ap: 6, nrg: 5 }, [5, 0, 0, 0]), rec: { items: items([guard]), powers: ['pow.arcane.arcane-dart'] } }, B: foe() }).start('A').dice([20, 15], [20, 5]).act('power:pow.arcane.arcane-dart', 'B');
    expect([check(t, 'A').adv, t.left]).toEqual([[], 0]);
    const r = 'itm.fx-audit-items-1-own';
    C.addRule(r, r, { name: 'Own Orb', acts: [{ id: 'use', name: 'Own Orb', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12 }], do: self }] });
    const u = put(['A..B'], { A: hero([guard], { rules: [r] }, [5, 0, 0, 0]), B: foe() }).start('A').dice([20, 5]).act(press(r), 'B');
    expect([check(u, 'A').adv, u.left]).toEqual([[], 0]);
  });
  it('itm.spell-guard-heater-shield (4710): a magic bow, and the Check of a Potion of Spellward against an enemy Power', () => {
    const t = put(['A.....B.'], { A: hero(['itm.shadow-weaver-greatbow'], { ap: 6 }, [5, 5, 0, 0]), B: { ...bad([guard], { hp: 90 }) } }).start('A').dice([10, 5], [20, 2], [20, 18]).act('attack:0', 'B');
    expect([check(t, 'B').adv.length, has(t, 'B', 'sleeping'), t.left]).toEqual([1, false, 0]);
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'any' }], do: [{ op: 'damage', to: 't0', roll: '1', type: 'arcane' }] } as PowerSpec);
    const u = put(['A..B'], { A: hero([guard, 'pot.t3.potion-of-spellward'], { ap: 6 }, [5, 0, 0, 0]), B: foe({ ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'] } }) }).start('A').act('item:1').end().start('B').dice([20, 15], [20, 2], [20, 18]).act('power:pow.arcane.arcane-dart', 'A');
    expect([check(u, 'A').adv.length, lost(u, 'A'), u.left]).toEqual([1, 0, 0]);
  });
  it('itm.bulwark-of-the-ancients (4719): a Large ally with one square within 1", whom the blow removes, gives no Cleave', () => {
    const go = (sh: string): number => lost(put(['.B.D..', '......', '.A....', '.C....'], { A: hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]), B: { m: 'mon.ogre', hp: 1, side: 1 }, C: foe({ hp: 60 }), D: bad([sh]) }).start('A').say('C').dice([10, 9], [10, 4], [10, 4]).act('attack:0', 'B'), 'C');
    expect(go('shd.round-shield')).toBe(9);
    expect(go(ward)).toBe(0);
  });
  it('itm.bulwark-of-the-ancients (4719): the free attack of Cleave may go to the unprotected only (R-129)', () => {
    const go = (who: string): Table => put(['..B...', '..A...', 'DC.E..'], { A: hero(['wpn.battleaxe'], {}, [5, 0, 0, 0]), B: { m: 'mon.goblin', hp: 1 }, C: foe({ hp: 60 }), E: foe({ hp: 60 }), D: bad([ward]) }).start('A').say(who).dice([10, 5], [10, 4], [10, 4]).act('attack:0', 'B');
    const e = go('E'), q = e.asked.find((x) => /Cleave/.test(x.title))!;
    expect([lost(e, 'E'), lost(e, 'C')]).toEqual([9, 0]);
    expect(q.options.map((o) => o.id).sort()).toEqual([String(e.id('E')), 'no'].sort());
  });
  it('itm.thunderous-greathammer (4748): a Dodge avoids the push with the attack, and a Block does not', () => {
    const go = (b: One, say: string, ...d: P[]): Table => put(['.....', '.AB..', '..C..', '.....'], { A: hero([ham], {}, [5, 0, 0, 0]), B: b, C: foe({ hp: 60 }) }).start('A').say(say).dice([12, 12], [20, 2], ...d).act('attack:0', 'B');
    const d = go(foe({ hp: 60, ap: 3 }, [0, 3, 0, 0]), 'react.dodge', [20, 19]);
    expect([lost(d, 'B'), at(d, 'C')]).toEqual([0, [2, 2]]);
    const k = go(bad(['shd.round-shield'], { hp: 60, ap: 3 }), 'react.block', [6, 3]);
    expect([k.evs('av').length > 0, at(k, 'C')]).toEqual([true, [2, 3]]);
  });
  it('itm.thunderous-greathammer (4748): the push is an enemy\'s forced movement, so the Wall of the World stands, and whoever is 2" away too', () => {
    const t = put(['......', '.AB...', '..C.E.', '......'], { A: hero([ham], {}, [5, 0, 0, 0]), B: foe({ hp: 60 }), C: bad(['itm.wall-of-the-world']), E: foe() }).start('A').dice([12, 12], [20, 2]).act('attack:0', 'B');
    expect([at(t, 'C'), at(t, 'E')]).toEqual([[2, 2], [4, 2]]);
  });
});

describe('audit: weapons', () => {
  const big = (x: One = {}): One => foe({ hp: 60, ...x });
  it('itm.surestrike-sword (4732): a bonus die of 1 is not a base die, and each base die of 1 may go again', () => {
    const t = hit('itm.surestrike-sword', [3, 0, 0, 0], big(), [D(10, 10), D(10, 1)]);
    expect([lost(t, 'B'), t.left]).toEqual([14, 0]);
    const two = rule('two', { mods: [{ q: 'baseDice', v: 1 }] });
    const u = put(['AB'], { A: hero(['itm.surestrike-sword'], { rules: [two] }), B: big() }).start('A').say('yes', 'yes').dice([10, 1], [10, 1], [10, 6], [10, 4]).act('attack:0', 'B');
    expect([lost(u, 'B'), u.left]).toEqual([13, 0]);
  });
  it('itm.ember-dagger (4733): AV does not stop fire', () => {
    expect(lost(hit('itm.ember-dagger', [3, 1, 0, 0], big({ av: 5 }), [D(4, 2)]), 'B')).toBe(2 + 1 + 1);
  });
  it('itm.guardian-mace (4734): two attacks give +1 to one AD roll each, one at a time (R-271), and no more', () => {
    const t = put(['AB'], { A: hero(['itm.guardian-mace', 'arm.breastplate'], { hp: 60, ap: 6 }), B: bad(['wpn.mace'], { hp: 60, ap: 6 }, [1, 0, 0, 0]) }).start('A').dice([6, 3], [6, 4], [6, 3]).act('attack:0', 'B').act('attack:0', 'B').end().start('B');
    const full: number[] = [];
    for (const d of [[D(6, 5), D(6, 3)], [D(6, 5), D(6, 4), D(6, 3)], [D(6, 5), D(6, 4), D(6, 3)]]) { t.dice(...d).act('attack:0', 'A'); full.push(av(t)); }
    expect([full[0] - full[2], full[1] - full[2], t.left]).toEqual([1, 1, 0]);
  });
  it('itm.rime-hatchet (4735): thrown, it pushes away from the thrower, and AV does not stop ice', () => {
    const t = put(['A...B...'], { A: hero(['itm.rime-hatchet']), B: big({ av: 9 }) }).start('A').dice([6, 2]).act('attack:0:thrown', 'B');
    expect([lost(t, 'B'), at(t, 'B')]).toEqual([5, [5, 0]]);
  });
  it('itm.tricksters-rapier (4736): the Parry stops the arrow when it equals the damage', () => {
    const t = put(['A....B'], { A: hero(['wpn.longbow'], {}, [2, 3, 0, 0]), B: bad(['itm.tricksters-rapier'], {}, [0, 3, 0, 0]) }).start('A').say('react.parry').dice([8, 4], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
  });
  it('itm.sentinel-pike (4737): no gain against AV 0, and a Large target beside the wielder is adjacent, not 2" away', () => {
    expect(lost(hit('itm.sentinel-pike', [4, 0, 0, 0], big(), [D(10, 5)], ['A.B']), 'B')).toBe(9);
    const ogre = (rows: string[]): number => lost(hit('itm.sentinel-pike', [4, 0, 0, 0], { m: 'mon.ogre' }, [D(10, 5)], rows), 'B');
    expect(ogre(['AB...', '.....'])).toBe(9 - 3);
    expect(ogre(['A.B..', '.....'])).toBe(9 - 2);
  });
  it('itm.ironbane-maul (4738): it also takes 1 off rolled AD, and its explosion is a d20 (Fatal)', () => {
    const t = hit('itm.ironbane-maul', [4, 0, 0, 0], bad(['arm.breastplate'], { hp: 60 }), [D(12, 5), D(6, 1)]);
    const base = hit('wpn.war-maul', [4, 0, 0, 0], bad(['arm.breastplate'], { hp: 60 }), [D(12, 5), D(6, 1)]);
    expect(lost(t, 'B') - lost(base, 'B')).toBe(1);
    const c = hit('itm.ironbane-maul', [4, 0, 0, 0], big(), [D(12, 12), D(20, 7)]);
    expect([lost(c, 'B'), c.left]).toEqual([23, 0]);
  });
  it('itm.elven-bow (4739): 18" and no farther', () => {
    const row = (n: number): string => `A${'.'.repeat(n - 1)}B..`;
    const no = (n: number): string | null => put([row(n)], { A: hero(['itm.elven-bow'], {}, [2, 2, 0, 0]), B: big() }).start('A').no('attack:0', 'B');
    expect(no(18)).toBe(null);
    expect(no(19)).toBeTruthy();
  });
  it('itm.crushing-flail (4740): not for a Trip with the other weapon in hand', () => {
    const mod = (r: Rolled): number => r.total - r.nat;
    const t = put(['AB'], { A: hero(['itm.crushing-flail', 'itm.bloodletter-sickle'], {}, [3, 2, 0, 0]), B: foe() }).start('A').dice([20, 9], [20, 9]).act('trip:1', 'B');
    expect(mod(check(t, 'A'))).toBe(3);
  });
  it('itm.bloodletter-sickle (4741): the extra damage is slashing, so AV and Resistant work on it', () => {
    const half = rule('tough', { mods: [{ q: 'resist', v: 'slashing' }] });
    const t = put(['AB'], { A: hero(['itm.bloodletter-sickle'], {}, [3, 2, 0, 0]), B: foe({ av: 1, rules: [half] }) }).set((s) => { s.units[1].wounds = 1; }).start('A').dice([6, 2]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(2);
  });
  it('itm.flametongue-shortsword (4747): nothing extra when the other weapon crits, and the die is fire', () => {
    const imm = rule('cool', { mods: [{ q: 'resist', v: 'fire' }] });
    const t = put(['AB'], { A: hero(['wpn.shortsword', 'itm.flametongue-shortsword']), B: big() }).start('A').dice([6, 6], [6, 2]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([11, 0]);
    const r = put(['AB'], { A: hero(['itm.flametongue-shortsword']), B: big({ rules: [imm] }) }).start('A').dice([6, 6], [6, 2], [4, 3]).act('attack:0', 'B');
    expect(lost(r, 'B')).toBe(7);
  });
  it('itm.thunderous-greathammer (4748): enemies beside any square of a Large target, never an ally of the wielder', () => {
    const go = (hp: number): Table => put(['......', 'ABbD..', '.bb...', '.CE...', '......'].map((r) => r.replace(/b/g, '.')), { A: hero(['itm.thunderous-greathammer'], {}, [5, 0, 0, 0]), B: { m: 'mon.ogre', hp }, C: foe({ hp: 60 }), D: foe({ hp: 60 }), E: { plain: [0, 0, 0, 0] } }).start('A').dice([12, 12], [20, 2]).act('attack:0', 'B');
    for (const hp of [46, 1]) {
      const t = go(hp);
      expect([hp, at(t, 'D')[0], at(t, 'C')[1], at(t, 'E')]).toEqual([hp, 4, 4, [2, 3]]);
    }
  });
  it('itm.vampiric-stiletto (4749): 3 does not add to 5, a Hero is living, and another weapon gives nothing', () => {
    const five = put(['AB'], { A: hero(['itm.vampiric-stiletto'], { thp: 5 }, [3, 3, 0, 0]), B: foe({ hp: 1 }) }).start('A').dice([4, 3], [20, 5]).act('attack:0', 'B');
    expect(five.u('A').thp).toBe(5);
    expect(put(['AB'], { A: hero(['itm.vampiric-stiletto'], {}, [3, 3, 0, 0]), B: foe({ hp: 1 }) }).start('A').dice([4, 3], [20, 5]).act('attack:0', 'B').u('A').thp).toBe(3);
    expect(put(['AB'], { A: hero(['wpn.shortsword', 'itm.vampiric-stiletto'], {}, [3, 3, 0, 0]), B: foe({ hp: 1 }) }).start('A').dice([6, 3], [20, 5]).act('attack:0', 'B').u('A').thp).toBe(0);
  });
  it('itm.phasing-rapier (4750): a Total Miss deals nothing, STR is not the modifier, and AV above the die takes only the die', () => {
    expect(lost(hit('itm.phasing-rapier', [5, 3, 0, 0], big(), [D(8, 1)]), 'B')).toBe(0);
    expect(lost(hit('itm.phasing-rapier', [5, 3, 0, 0], big({ av: 6 }), [D(8, 5)]), 'B')).toBe(3);
    expect(lost(hit('itm.phasing-rapier', [5, 3, 0, 0], big({ av: 4 }), [D(8, 5)]), 'B')).toBe(4);
  });
});

describe('sweep 2', () => {
  const SPELL = 'itm.spell-guard-heater-shield', WALL = 'itm.wall-of-the-world';
  it('sweep 2 itm.spell-guard-heater-shield (4710): an INT Check against an enemy scroll and an enemy special item, not a STR Check, and not with the shield stowed', () => {
    const go = (ent: string, ab: string, wear = true, side = 1): string[] => {
      const t = put(['BA..'], { A: { ...foe({}), side }, B: hero(wear ? [SPELL] : [], {}, [5, 0, 0, 0]) });
      const p = `${ent}#sweep-${ab}`;
      C.addProg(p, ent, [{ op: 'check', who: 'tgt', ab, tn: 12 }] as Op[]);
      t.run((g) => g.push('prog', { c: { self: t.id('A'), own: t.id('A'), by: t.id('A'), tgt: t.id('B'), it: -1, ent, names: {} }, ps: [{ p, i: 0 }] } as never));
      return check(t, 'B').adv;
    };
    expect([go('scr.sweep', 'INT').length, go('itm.sweep', 'INT').length, go('pow.arcane.arcane-dart', 'SPI').length]).toEqual([1, 1, 1]);
    expect([go('scr.sweep', 'STR'), go('scr.sweep', 'INT', false), go('scr.sweep', 'INT', true, 0), go('mon.sweep', 'INT')]).toEqual([[], [], [], []]);
  });
  it("sweep 2 itm.wall-of-the-world (4726): 2\" less of any forced movement of an enemy, down to none, and nothing less of an ally's", () => {
    const go = (op: 'push' | 'slide' | 'pull', d: number, side = 1): number => {
      const r = act(`sw-${op}${d}`, { do: [{ op, to: 'tgt', d, ...(op === 'slide' ? { from: 'self' } : {}) } as Op] });
      const t = put(['A...B.......'], { A: { ...foe({ rules: [r] }), side }, B: hero([WALL], {}, [5, 0, 0, 0]) }).start('A').act(press(r), 'B');
      return Math.abs(at(t, 'B')[0] - 4);
    };
    expect([go('push', 2), go('push', 3), go('slide', 4), go('pull', 3)]).toEqual([0, 1, 2, 1]);
    expect(go('push', 3, 0)).toBe(3);
  });
});
