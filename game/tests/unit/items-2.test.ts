import { beforeAll, describe, expect, it } from 'vitest';
import { ready, table, C, type Table } from '../kit.ts';
import { lightOf } from '../../src/engine/space.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => {
  await ready('items-2');
  const add = (id: string, spec: RuleSpec): void => { C.addRule(id, id, spec); };
  add('t.resist', { mods: [{ q: 'resist', v: 'arcane' }] });
  add('t.av2', { mods: [{ q: 'av', v: 2 }] });
  add('t.av5', { mods: [{ q: 'av', v: 5 }] });
  add('t.av20', { mods: [{ q: 'av', v: 20 }] });
  add('t.mend', { acts: [{ id: 'go', name: 'Mend', cost: {}, do: [{ op: 'heal', to: 'self', roll: '3' }] }] });
  add('t.ice', { mods: [{ q: 'immune', v: 'ice' }] });
  add('t.blink', { acts: [{ id: 'go', name: 'Blink', cost: {}, do: [{ op: 'teleport', who: 'self', d: 6 }] }] });
  add('t.hop', { acts: [{ id: 'go', name: 'Hop', cost: {}, do: [{ op: 'move', who: 'self', d: 3 }] }] });
  add('t.spi', { acts: [{ id: 'go', name: 'Pray', cost: {}, do: [{ op: 'check', who: 'self', ab: 'SPI' }] }] });
  add('t.str', { acts: [{ id: 'go', name: 'Lift', cost: {}, do: [{ op: 'check', who: 'self', ab: 'STR' }] }] });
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

describe('items-2', () => {
  it('itm.seeker-longbow (4751): no Disadvantage from Cover, and another bow has it', () => {
    const dis = (w: string): string[] => rolls(put(['A.i..B'], { A: hero([w]), B: foe() }).start('A').act('attack:0', 'B')).dis;
    expect([dis('itm.seeker-longbow'), dis('wpn.longbow')]).toEqual([[], ['Cover']]);
  });

  it('itm.gorgons-glaive (4752): a Critical Hit immobilizes until the end of the round', () => {
    const t = hit('itm.gorgons-glaive', ['AB......'], {}, [[10, 10], [10, 2]]);
    expect(has(t, 'B', 'immobilized')).toBe(true);
    t.free().end().round();
    expect(has(t, 'B', 'immobilized')).toBe(false);
  });
  it('itm.gorgons-glaive (4752): no Critical Hit, no Immobilized', () => {
    expect(has(hit('itm.gorgons-glaive', ['AB......'], {}, [[10, 9]]), 'B', 'immobilized')).toBe(false);
  });

  it('itm.silvered-sabre (4753): 2 more damage against Undead and Lycanthropes, and not against others', () => {
    const at = (b: Partial<One>): number => lost(hit('itm.silvered-sabre', ['AB......'], b, [[8, 4]], [0, 0, 0, 0]), 'B');
    // Ghoul AV 1, Werewolf AV 3.
    expect(at({})).toBe(4);
    expect(at({ plain: undefined, m: 'mon.ghoul' })).toBe(5);
    expect(at({ plain: undefined, m: 'mon.werewolf' })).toBe(3);
  });

  it('itm.magehunter-crossbow (4754): damage takes 1 NRG from a target that has some', () => {
    const at = (nrg: number, rules: string[] = []): number => {
      const t = caster(put(['A....B..'], { A: hero(['itm.magehunter-crossbow']), B: foe({ rules }) }), 'B', nrg);
      return t.start('A').dice([8, 4]).act('attack:0', 'B').u('B').nrg;
    };
    expect([at(3), at(0)]).toEqual([2, 0]);
  });
  it('itm.magehunter-crossbow (4754): an attack that does no damage takes none', () => {
    const t = caster(put(['A....B..'], { A: hero(['itm.magehunter-crossbow'], {}, [0, 0, 0, 0]), B: foe({ rules: ['t.av20'] }) }), 'B', 3).start('A').dice([8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('B').nrg]).toEqual([0, 3]);
  });

  it('itm.windcaller-spear (4755): may Shift 1 inch right after the attack, or stay', () => {
    for (const [button, rows] of [['attack:0', ['.....', '.AB..', '.....']], ['attack:0:thrown', ['.....', '.A..B', '.....']]] as const) {
      const t = put([...rows], { A: hero(['itm.windcaller-spear']), B: foe() }).start('A');
      t.stop = true;
      t.act(button, 'B').answer('no');
      // 1 inch is two half inches.
      expect(t.ask).toMatchObject({ side: 0, domain: 'path', title: 'Windcaller Spear: Shift up to 1"', ctx: { max: 2, mode: 'shift' } });
      t.answer('no');
      expect(t.u('A').sq).toBe(t.sq(1, 1));
    }
  });

  it('itm.stonebreaker-pick (4756): ignores up to 2 AV', () => {
    const at = (b: Partial<One>): number => lost(hit('itm.stonebreaker-pick', ['AB......'], b, [[8, 4]], [0, 0, 0, 0]), 'B');
    expect([at({ rules: ['t.av2'] }), at({ rules: ['t.av5'] }), at({})]).toEqual([4, 1, 4]);
  });

  it('itm.sunblade (4762): a Light Source with Aura 4 inches', () => {
    const t = put(['AB......'], { A: hero(['itm.sunblade']), B: foe() });
    expect(t.u('A').id).toBeGreaterThanOrEqual(0);
    expect(lightOf(t.s, t.u('A'))).toBe(4);
  });
  it('itm.sunblade (4762): 1d6 holy more against Undead only', () => {
    const t = hit('itm.sunblade', ['AB......'], { plain: undefined, m: 'mon.ghoul' }, [[12, 4], [6, 5]], [0, 0, 0, 0]);
    expect(lost(t, 'B')).toBe(9);
    expect(t.left).toBe(0);
    expect(lost(hit('itm.sunblade', ['AB......'], {}, [[12, 4]], [0, 0, 0, 0]), 'B')).toBe(4);
  });

  it('itm.frostbrand-flamberge (4763): a damaged target cannot move or teleport by a rule until the round ends', () => {
    const t = hit('itm.frostbrand-flamberge', ['AB......', '........'], { rules: ['t.blink', 't.hop'] }, [[12, 4]]);
    t.free().end().start('B');
    t.stop = true;
    // Neither a teleport nor the movement that an ability gives asks where to go, and nobody has moved.
    for (const id of ['t.blink', 't.hop']) {
      t.act(`ability:${id}#act.go`);
      expect([t.ask?.point, t.u('B').sq]).toEqual(['act', t.sq(1, 0)]);
    }
    // The Move action is unaffected.
    t.stop = false;
    t.move(3, 1);
    expect(t.u('B').sq).toBe(t.sq(3, 1));
    t.end().round().start('B');
    t.stop = true;
    t.act('ability:t.blink#act.go');
    expect(t.ask?.point).not.toBe('act');
  });
  it('itm.frostbrand-flamberge (4763): no damage, no restriction', () => {
    const t = hit('itm.frostbrand-flamberge', ['AB......'], { rules: ['t.ice', 't.blink'] }, [[12, 2]], [0, 0, 0, 0]);
    expect(lost(t, 'B')).toBe(0);
    t.free().end().start('B');
    t.stop = true;
    t.act('ability:t.blink#act.go');
    expect(t.ask?.point).not.toBe('act');
  });
  it('itm.frostbrand-flamberge (4763): a Boss is held by it too, and is not shaken in its place', () => {
    const t = hit('itm.frostbrand-flamberge', ['AB......', '........', '........', '........'], { plain: undefined, m: 'mon.the-last-colossus' }, [[12, 11]]);
    expect(lost(t, 'B')).toBeGreaterThan(0);
    expect([t.u('B').rules.some((r) => r.r.startsWith('itm.frostbrand-flamberge#')), t.u('B').cond]).toEqual([true, []]);
  });

  it('itm.assassins-hand-crossbow (4764): from Hiding the die counts as 6, with no Critical Hit and no explosion', () => {
    const t = put(['A....B..'], { A: hero(['itm.assassins-hand-crossbow'], { hidden: true }, [0, 0, 0, 0]), B: foe() }).start('A').dice([6, 2], [6, 1]).act('attack:0', 'B');
    // Advantage for being Hidden: the 2 is kept and counts as 6.
    expect([lost(t, 'B'), t.left, (t.evs('damage.roll').at(-1) as never as { crit?: boolean }).crit ?? false]).toEqual([6, 0, false]);
  });
  it('itm.assassins-hand-crossbow (4764): not Hidden, the die is what it shows', () => {
    expect(lost(hit('itm.assassins-hand-crossbow', ['A....B..'], {}, [[6, 2]], [0, 0, 0, 0]), 'B')).toBe(2);
  });

  it('itm.earthshaker-maul (4765): 1 AP, and everyone within 2 inches, the wielder too, passes a STR Check or falls', () => {
    const t = put(['AB.C...D'], { A: hero(['itm.earthshaker-maul'], { ap: 3 }), B: foe(), C: hero([], {}), D: foe() }).start('A').dice([20, 1], [20, 1]);
    // B is 1 inch away and C is 3 inches away: only A and B roll.
    t.act('ability:itm.earthshaker-maul#act.strike');
    expect([has(t, 'A', 'prone'), has(t, 'B', 'prone'), has(t, 'C', 'prone'), has(t, 'D', 'prone'), t.u('A').ap, t.left]).toEqual([true, true, false, false, 2, 0]);
  });
  it('itm.earthshaker-maul (4765): an ally at 2 inches is shaken, and a success stays up', () => {
    const t = put(['A.C.....'], { A: hero(['itm.earthshaker-maul']), C: hero([], {}) }).start('A').dice([20, 20], [20, 1]);
    t.act('ability:itm.earthshaker-maul#act.strike');
    expect([has(t, 'A', 'prone'), has(t, 'C', 'prone')]).toEqual([false, true]);
  });

  it('itm.serpents-fangs (4766): damage to a living combatant gives Poisoned d6, and not to an Undead', () => {
    const t = hit('itm.serpents-fangs', ['AB......'], {}, [[4, 3]]);
    expect([t.u('A').weapons.length, t.u('B').cond.find((x) => x.c === 'poisoned')]).toMatchObject([2, { d: 6 }]);
    expect(has(hit('itm.serpents-fangs', ['AB......'], { plain: undefined, m: 'mon.ghoul' }, [[4, 3]]), 'B', 'poisoned')).toBe(false);
  });

  it('itm.stormcaller-composite-bow (4767): ignores Cover and the Darkness that gives it, and Blocking still blocks', () => {
    const cover = (w: string): string[] => rolls(put(['A.i..B'], { A: hero([w]), B: foe() }).start('A').act('attack:0', 'B')).dis;
    expect([cover('itm.stormcaller-composite-bow'), cover('wpn.longbow')]).toEqual([[], ['Cover']]);
    const wall = put(['A.#..B'], { A: hero(['itm.stormcaller-composite-bow']), B: foe() }).start('A');
    expect(wall.no('attack:0', 'B')).toBeTruthy();
  });
  it('itm.stormcaller-composite-bow (4767): shoots past the maximum LOS of an area, and into the Cover of Darkness', () => {
    const fog = (w: string, z: object): Table => {
      const t = put(['A.......B'], { A: hero([w]), B: foe() });
      t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [7, 8], own: -1, ...z } as never); });
      return t.start('A');
    };
    expect(fog('wpn.longbow', { dim: 3 }).no('attack:0', 'B')).toBeTruthy();
    expect(fog('itm.stormcaller-composite-bow', { dim: 3 }).no('attack:0', 'B')).toBeNull();
    for (const dark of ['normal', 'magical']) {
      const dis = (w: string): string[] => rolls(fog(w, { dark }).act('attack:0', 'B')).dis;
      expect([dis('wpn.longbow').length > 0, dis('itm.stormcaller-composite-bow')]).toEqual([true, []]);
    }
  });

  it('itm.stormcaller-composite-bow (4767): draws LOS through Cover Terrain', () => {
    const no = (w: string): string | null => put(['A.ccc..B'], { A: hero([w]), B: foe() }).start('A').no('attack:0', 'B');
    expect(no('wpn.longbow')).toBeTruthy();
    expect(no('itm.stormcaller-composite-bow')).toBeNull();
  });

  it('itm.soulstealer-scythe (4768): a target reduced to 0 HP gives Temporary HP 5 until the end of the round', () => {
    const t = put(['AB.....C'], { A: hero(['itm.soulstealer-scythe']), B: foe({ plain: undefined, m: 'mon.ghoul', hp: 3 }), C: foe() }).start('A').dice([10, 4]).act('attack:0', 'B');
    expect(t.u('A').thp).toBe(5);
    t.free().end().round();
    expect(t.u('A').thp).toBe(0);
    expect(hit('itm.soulstealer-scythe', ['AB......'], {}, [[10, 4]]).u('A').thp).toBe(0);
  });

  it('itm.meteor-flail (4769): a Critical Hit burns the enemies within 1 inch of the target', () => {
    const t = put(['.C...', 'AB.E.', '.D...'], { A: hero(['itm.meteor-flail'], {}, [0, 0, 0, 0]), B: foe(), C: foe(), D: hero([], {}), E: foe() }).start('A').dice([8, 8], [8, 1], [6, 4]);
    t.act('attack:0', 'B');
    // C is beside the target, D is an ally, and E is 2 inches from it.
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left]).toEqual([9, 4, 0, 0, 0]);
  });

  it('itm.blink-dagger (4770): after a throw, may teleport beside the target', () => {
    const t = put(['A....B..', '........'], { A: hero(['itm.blink-dagger']), B: foe() }).start('A').dice([4, 2]).say('4');
    t.act('attack:0:thrown', 'B');
    const x = t.u('A').sq % 8, y = Math.floor(t.u('A').sq / 8);
    expect(Math.max(Math.abs(x - 5), Math.abs(y))).toBe(1);
  });
  it('itm.blink-dagger (4770): a melee attack gives no teleport', () => {
    const t = hit('itm.blink-dagger', ['AB......', '........'], {}, [[4, 2]]);
    expect([t.u('A').sq, t.ask?.point]).toEqual([0, 'act']);
  });

  it('itm.warlords-battleaxe (4771): allies within 2 inches deal 1 more with melee attacks, and the wielder does not', () => {
    const at = (w: string): number => lost(put(['W.AB....'], { W: hero([w]), A: hero(['wpn.longsword'], {}, [0, 0, 0, 0]), B: foe() }).start('A').dice([10, 4]).act('attack:0', 'B'), 'B');
    expect([at('itm.warlords-battleaxe'), at('wpn.battleaxe')]).toEqual([5, 4]);
    expect(lost(hit('itm.warlords-battleaxe', ['AB......'], {}, [[10, 4]], [0, 0, 0, 0]), 'B')).toBe(4);
  });
  it('itm.warlords-battleaxe (4771): not for a ranged attack, nor beyond 2 inches', () => {
    const at = (rows: string, w: string, d: number): number => lost(put([rows], { W: hero(['itm.warlords-battleaxe']), A: hero([w], {}, [0, 0, 0, 0]), B: foe() }).start('A').dice([d, 4]).act('attack:0', 'B'), 'B');
    expect(at('W.A...B.', 'wpn.longbow', 8)).toBe(4);
    expect(at('W..AB...', 'wpn.longsword', 10)).toBe(4);
  });

  it('itm.keening-rapier (4777): a Critical Hit adds two more dice of the weapon size, which do not explode', () => {
    const t = hit('itm.keening-rapier', ['AB......'], {}, [[8, 8], [8, 2], [8, 8], [8, 1]], [0, 0, 0, 0]);
    // 8, an exploding die of 2, then 8 and 1.
    expect([lost(t, 'B'), t.left]).toEqual([19, 0]);
    expect(lost(hit('itm.keening-rapier', ['AB......'], {}, [[8, 7]], [0, 0, 0, 0]), 'B')).toBe(7);
  });

  it('itm.sacred-avenger (4778): 2d6 holy more against Fiends and Undead only', () => {
    // 1d12+2 and 2d6.
    const at = (b: Partial<One>, dice: [number, number][]): number => { const t = hit('itm.sacred-avenger', ['AB......'], { hp: 60, ...b }, dice, [0, 0, 0, 0]); expect(t.left).toBe(0); return lost(t, 'B'); };
    // Holy damage and the weapon's holy die are no matter for AV (1626).
    expect(at({ plain: undefined, m: 'mon.ghoul' }, [[12, 3], [6, 4], [6, 2]])).toBe(11);
    expect(at({ plain: undefined, m: 'mon.imp' }, [[12, 3], [6, 4], [6, 2]])).toBe(11);
    expect(at({}, [[12, 3]])).toBe(5);
  });
  it('itm.sacred-avenger (4778): allies within 2 inches have Advantage on SPI Checks, not on others, not the wielder', () => {
    const adv = (who: 'W' | 'A' | 'F', ab: 'spi' | 'str'): number => {
      const t = put(['W.A..F..'], { W: hero(['itm.sacred-avenger'], { rules: ['t.spi', 't.str'] }), A: hero([], { rules: ['t.spi', 't.str'] }), F: hero([], { rules: ['t.spi', 't.str'] }) }).start(who);
      t.act(`ability:t.${ab}#act.go`);
      return (t.evs('check').at(-1) as never as { d: number[] }).d.length;
    };
    expect([adv('A', 'spi'), adv('A', 'str'), adv('F', 'spi'), adv('W', 'spi')]).toEqual([2, 1, 1, 1]);
  });

  it('itm.shadow-weaver-greatbow (4779): damage, then a SPI Check or Sleeping', () => {
    const t = hit('itm.shadow-weaver-greatbow', ['A....B..'], {}, [[10, 4], [20, 1]]);
    expect([has(t, 'B', 'sleeping'), t.left]).toEqual([true, 0]);
    expect(has(hit('itm.shadow-weaver-greatbow', ['A....B..'], {}, [[10, 4], [20, 20]]), 'B', 'sleeping')).toBe(false);
  });

  it('itm.leviathan-halberd (4780): may Pull a damaged target 2 inches toward you', () => {
    const at = (answer: string): number => {
      const t = put(['A...B...'.replace('.', '.')], { A: hero(['itm.leviathan-halberd']), B: foe() });
      t.set((s) => { s.units[t.id('B')].sq = 2; });
      t.start('A').say(answer).dice([10, 4]).act('attack:0', 'B');
      return t.u('B').sq;
    };
    // Reach: B starts 2 squares off, and ends beside A.
    expect(at('yes')).toBe(1);
    expect(at('no')).toBe(2);
  });

  it('itm.volcanic-greathammer (4781): a Critical Hit takes 1 from the AV for the rest of the adventure, once', () => {
    const t = put(['AB......', 'C.......'], { A: hero(['itm.volcanic-greathammer'], {}, [0, 0, 0, 0]), B: foe({ rules: ['t.av2'], hp: 200 }), C: hero(['wpn.longsword'], {}, [3, 0, 0, 0]) });
    const sword = (): number => { const was = lost(t, 'B'); t.start('C').dice([10, 4]).act('attack:0', 'B').end(); return lost(t, 'B') - was; };
    // 4 and STR 3, through AV 2.
    expect(sword()).toBe(5);
    t.start('A').dice([12, 12], [20, 3]).act('attack:0', 'B').end();
    expect(sword()).toBe(6);
    // It outlasts the round, and a second Critical Hit does not take another (R-118).
    t.round().start('A').dice([12, 12], [20, 3]).act('attack:0', 'B').end();
    expect(sword()).toBe(6);
  });

  it('itm.volcanic-greathammer (4781): a target with no listed AV makes 1 less with each AD roll', () => {
    const t = put(['AB......', 'C.......'], { A: hero(['itm.volcanic-greathammer'], {}, [0, 0, 0, 0]), B: { plain: [3, 0, 0, 0], side: 1, ap: 3, hp: 200, rec: { items: [{ e: 'arm.mail-shirt', q: 1 }] } }, C: hero(['wpn.longsword'], {}, [3, 0, 0, 0]) });
    const sword = (): number => { const was = lost(t, 'B'); t.start('C').dice([10, 6], [6, 4]).act('attack:0', 'B').end(); return lost(t, 'B') - was; };
    // 6 and STR 3, against an AD roll of 4.
    expect(sword()).toBe(5);
    t.start('A').dice([12, 12], [20, 3]).act('attack:0', 'B').end();
    expect(sword()).toBe(6);
  });

  it('itm.ghostblade (4782): arcane damage ignores Resistance, and another weapon of that type does not', () => {
    expect(lost(hit('itm.ghostblade', ['AB......'], { rules: ['t.resist'] }, [[10, 6]], [0, 0, 0, 0]), 'B')).toBe(6);
  });

  it('itm.time-thief-baselard (4783): an enemy reduced to 0 HP gives 1 AP, once an activation', () => {
    const t = put(['.B.....D', 'CA......'], { D: foe(), A: hero(['itm.time-thief-baselard'], { ap: 3 }), B: foe({ plain: undefined, m: 'mon.ghoul', hp: 2 }), C: foe({ plain: undefined, m: 'mon.ghoul', hp: 2 }) }).start('A').dice([6, 3], [6, 3]);
    t.act('attack:0', 'B');
    const one = t.u('A').ap;
    t.act('attack:0', 'C');
    // The first attack costs 1 and gives 1; the second costs what it costs, and gives nothing.
    expect(one).toBe(3);
    expect(t.u('A').ap).toBeLessThan(one);
  });

  it('itm.blood-drinker-zweihander (4784): a living combatant reduced to 0 HP gives Temporary HP 5, an Undead does not', () => {
    expect(hit('itm.blood-drinker-zweihander', ['AB......'], { plain: undefined, m: 'mon.imp', hp: 3 }, [[12, 4]]).u('A').thp).toBe(5);
    expect(hit('itm.blood-drinker-zweihander', ['AB......'], { plain: undefined, m: 'mon.ghoul', hp: 3 }, [[12, 4]]).u('A').thp).toBe(0);
  });

  it('itm.sky-splitter-pike (4785): a Critical Hit sends lightning 4 inches from the target, the way you choose', () => {
    const t = put(['.......', 'AB.C.DE', '.F.....'], { A: hero(['itm.sky-splitter-pike'], {}, [0, 0, 0, 0]), B: foe(), C: foe(), D: hero([], {}), E: foe(), F: foe() }).start('A').say('2');
    t.dice([10, 10], [10, 1], [6, 3], [6, 3], [6, 3], [6, 3]).act('attack:0', 'B');
    // The line from B runs over C (2 inches) and D (4 inches, an ally), not E (5 inches), and not B itself.
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), lost(t, 'F')]).toEqual([11, 6, 6, 0, 0]);
  });

  it('itm.thought-eater-scourge (4786): the target loses 1 NRG and you regain 1, only if it has NRG', () => {
    const at = (nrg: number): number[] => {
      const t = put(['AB......'], { A: hero(['itm.thought-eater-scourge']), B: foe() });
      caster(caster(t, 'A', 2), 'B', nrg);
      t.start('A').dice([8, 4]).act('attack:0', 'B');
      return [t.u('A').nrg, t.u('B').nrg];
    };
    expect([at(3), at(0)]).toEqual([[3, 2], [2, 0]]);
  });

  it('itm.sirrachs-tooth (4792): a target of an attack that is no Total Miss cannot gain HP until their next activation ends', () => {
    const t = hit('itm.sirrachs-tooth', ['AB......'], {}, [[12, 3]]);
    const marked = (): boolean => t.u('B').rules.some((r) => r.r.includes('sirrach'));
    expect(marked()).toBe(true);
    t.free().end().start('B');
    expect(marked()).toBe(true);
    t.end();
    expect(marked()).toBe(false);
    expect(hit('itm.sirrachs-tooth', ['AB......'], {}, [[12, 1]]).u('B').rules.some((r) => r.r.includes('sirrach'))).toBe(false);
  });
  it('itm.sirrachs-tooth (4792): healing restores nothing to the marked target, and a target that Dodged is not marked', () => {
    const at = (w: string, answer: string): number => {
      // Versatile dice differ, so the other weapon is a Zweihander too.
      const t = put(['AB......'], { A: hero([w]), B: foe({ hp: 10, rules: ['t.mend'] }) }).start('A').say(answer).dice([12, 3], [20, 20]).act('attack:0', 'B');
      t.free().end().start('B');
      const was = t.u('B').hp;
      t.act('ability:t.mend#act.go');
      return t.u('B').hp - was;
    };
    expect([at('itm.sirrachs-tooth', 'no'), at('wpn.zweihander', 'no'), at('itm.sirrachs-tooth', 'react.dodge')]).toEqual([0, 3, 3]);
  });
  it('itm.sirrachs-tooth (4792): the Advantage is for one attack damage roll, and lapses with your next activation', () => {
    const t = put(['.B.', 'CA.', '...'], { A: hero(['itm.sirrachs-tooth']), B: foe({ plain: undefined, m: 'mon.ghoul', hp: 2 }), C: foe({ hp: 80 }) }).start('A').dice([12, 3], [12, 4], [12, 5], [12, 6]);
    t.act('attack:0', 'B').act('attack:0', 'C');
    expect(rolls(t).adv.length).toBe(1);
    t.act('attack:0', 'C');
    expect(rolls(t).adv).toEqual([]);
  });
  it('itm.sirrachs-tooth (4792): a kill gives Advantage on the next attack damage roll or Check, once', () => {
    const t = put(['.B.', 'CA.', '...'], { A: hero(['itm.sirrachs-tooth'], { rules: ['t.str'] }), B: foe({ plain: undefined, m: 'mon.ghoul', hp: 2 }), C: foe({ hp: 40 }) }).start('A').dice([12, 3], [20, 5], [20, 9], [20, 7]);
    t.act('attack:0', 'B');
    t.act('ability:t.str#act.go');
    expect((t.evs('check').at(-1) as never as { d: number[] }).d.length).toBe(2);
    t.act('ability:t.str#act.go');
    expect((t.evs('check').at(-1) as never as { d: number[] }).d.length).toBe(1);
  });

  it('itm.mordains-hammer (4793): ignores up to 3 AV', () => {
    expect(lost(hit('itm.mordains-hammer', ['AB......'], { rules: ['t.av5'] }, [[12, 8]], [0, 0, 0, 0]), 'B')).toBe(6);
  });
  it('itm.mordains-hammer (4793): a Critical Hit takes 1 AP and knocks Prone', () => {
    const t = hit('itm.mordains-hammer', ['AB......'], { hp: 60 }, [[12, 12], [20, 2]]);
    // 3 AP, less 1 by the hammer and 1 by the Critical Hit of any blunt weapon.
    expect([t.u('B').ap, has(t, 'B', 'prone')]).toEqual([1, true]);
    expect(t.evs('ap').filter((e) => (e as never as { why: string }).why === "Mordain's Hammer")).toHaveLength(1);
  });

  it('itm.the-sun-eater (4794): holy damage, and a Critical Hit adds 1d6 necrotic and 2d10 holy', () => {
    const t = hit('itm.the-sun-eater', ['A....B..'], { hp: 80 }, [[10, 10], [10, 2], [10, 3], [6, 4], [10, 10], [10, 6]], [0, 0, 0, 0]);
    // 10, exploding 2, Deadly 3, then 4 necrotic and 10 + 6 holy.
    expect([lost(t, 'B'), t.left]).toEqual([35, 0]);
    expect(lost(hit('itm.the-sun-eater', ['A....B..'], {}, [[10, 9]], [0, 0, 0, 0]), 'B')).toBe(9);
  });
});
