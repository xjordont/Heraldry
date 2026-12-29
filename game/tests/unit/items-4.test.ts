import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

import { addCond, attach, speed } from '../../src/engine/unit.ts';
import { flag, maxHp, maxLuck, sum } from '../../src/engine/query.ts';
import type { Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const ID = 'tal.items4test.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const act = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
/** The items that are held, which the test puts in the off hand. */
const HELD = ['itm.chime-of-the-quiet-hour', 'itm.lantern-of-ultimate-nullification', 'itm.chime-of-ultimate-warding'];
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 99 }];
const zap = (name: string, type: string, roll: string): string => act(name, FOE, { op: 'damage', to: 'tgt', roll, type });
/** A Hero with every score 9, so that every requirement is met. */
const hero = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [9, 9, 9, 9], ap: 9, hp: 60, ...x, rec: { items: items.map((e) => ({ e, q: 1, ...(HELD.includes(e) ? { slot: 'off' } : {}) })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((y) => y.c === c);
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const col = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
const check = (t: Table): any => t.evs('check').at(-1);
const addc = (t: Table, who: string, c: string, o: Record<string, unknown> = {}): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c as never, o as never); }); return has(t, who, c); };
const asked = (t: Table, word: string): number => t.asked.filter((a) => JSON.stringify(a).includes(word)).length;
const SWORD = 'wpn.longsword', BOW = 'wpn.shortbow';
/** Under weather that hinders the eyes, how many causes of Disadvantage has a shot? */
const murk = (items: string[]): number => {
  C.rules.delete('wea.items4.murk');
  C.addRule('wea.items4.murk', 'wea.items4.murk', { name: 'Murk', tags: ['climate'], mods: [{ q: 'dmgDis', if: 'atk.ranged' }] });
  const t = put(['A....B'], { A: hero([...items, BOW]), B: foe() }).set((s) => { s.global.push({ r: 'wea.items4.murk', id: 900, own: -1, wx: 1 } as never); });
  return (t.start('A').act('attack:0', 'B').evs('damage.roll')[0].dis as string[]).length;
};

beforeAll(async () => { await ready('items-4'); });

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
describe('Tier 1 special items', () => {
  it('itm.deadhand-gauntlets (4833): a Push goes 1" farther, an ability\'s push does not, and Trip reaches one Size up', () => {
    const shove = act('shove', FOE, { op: 'push', to: 'tgt', d: 1 });
    const push = (items: string[]): number => col(put(['AB........'], { A: hero(items, { rules: [shove] }), B: foe() }).start('A').dice([20, 19], [20, 19]).act('push', 'B'), 'B');
    expect(push(['itm.deadhand-gauntlets'])).toBe(push([]) + 1);
    const t = put(['AB........'], { A: hero(['itm.deadhand-gauntlets'], { rules: [shove] }), B: foe() }).start('A').act(go('shove'), 'B');
    expect(col(t, 'B')).toBe(2);
    const trip = (items: string[], m: string): string | null => put(['AW........'], { A: hero([...items, 'wpn.flail']), W: { m } }).start('A').no('trip:0', 'W');
    expect([trip([], 'mon.ogre'), trip(['itm.deadhand-gauntlets'], 'mon.ogre') === null]).toEqual([expect.any(String), true]);
  });
  it('itm.gravebell-gorget (4834): the first Critical Hit of a round has no rider, the second has, and the next round it works again', () => {
    const t = put(['AB........'], { A: hero([SWORD]), B: foe({ plain: [9, 9, 9, 9], hp: 200, rec: { items: [{ e: 'itm.gravebell-gorget', q: 1 }] } }) }).start('A');
    t.dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect([lost(t, 'B', 200), has(t, 'B', 'bleeding')]).toEqual([23, false]);
    t.dice([10, 10], [10, 10], [10, 4]).act('attack:0', 'B');
    expect(has(t, 'B', 'bleeding')).toBe(true);
    t.set((s) => { s.units[1].cond = []; }).end().round().start('A').dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect(has(t, 'B', 'bleeding')).toBe(false);
  });
  it('itm.grave-step-anklets (4835): a Shift of 1" may follow a melee attack, once in each activation, and no ranged one', () => {
    const t = put(['....AB....'], { A: hero(['itm.grave-step-anklets', SWORD]), B: foe() }).start('A').say('Shift 1');
    t.dice([10, 2]).act('attack:0', 'B');
    expect(asked(t, 'Shift 1')).toBe(1);
    t.dice([10, 2]).free().act('attack:0', 'B');
    expect(asked(t, 'Shift 1')).toBe(1);
    t.end().round().start('A').act('attack:0', 'B');
    expect(asked(t, 'Shift 1')).toBe(2);
    const b = put(['A...B.....'], { A: hero(['itm.grave-step-anklets', BOW]), B: foe() }).start('A').act('attack:0', 'B');
    expect(asked(b, 'Shift 1')).toBe(0);
  });
  it('itm.grave-step-anklets (4835): a declined Shift does not use it up', () => {
    const t = put(['AB........'], { A: hero(['itm.grave-step-anklets', SWORD]), B: foe() }).start('A').act('attack:0', 'B').act('attack:0', 'B');
    expect(asked(t, 'Shift 1')).toBe(2);
  });
  // RC532 4908: "you may give that enemy Burning".
  it('itm.cinder-nail-clasp (4836): a weapon Critical Hit that damages gives Burning, once per round, and no plain hit', () => {
    const t = glad(['.A........', 'CB........'], { A: hero(['itm.cinder-nail-clasp', SWORD]), B: foe(), C: foe() }).start('A');
    t.dice([10, 4]).act('attack:0', 'B');
    expect(has(t, 'B', 'burning')).toBe(false);
    t.dice([10, 10], [10, 10], [10, 1]).act('attack:0', 'B');
    expect(has(t, 'B', 'burning')).toBe(true);
    t.dice([10, 10], [10, 10], [10, 1]).act('attack:0', 'C');
    expect(has(t, 'C', 'burning')).toBe(false);
    t.end().round().start('A').dice([10, 10], [10, 1]).act('attack:0', 'C');
    expect(has(t, 'C', 'burning')).toBe(true);
  });
  it('itm.frost-bailiffs-signet (4837): after weapon damage, Push or Pull that enemy 1", once per round', () => {
    const t = put(['AB........'], { A: hero(['itm.frost-bailiffs-signet', SWORD]), B: foe() }).start('A').say('Push or Pull', 'Push 1');
    t.dice([10, 4]).act('attack:0', 'B');
    expect(col(t, 'B')).toBe(2);
    t.set((s) => { s.units[1].sq = 1; }).say('Push or Pull').free().act('attack:0', 'B');
    expect([col(t, 'B'), asked(t, 'Push or Pull')]).toEqual([1, 1]);
    // Declining does not use it up.
    const d = put(['AB........'], { A: hero(['itm.frost-bailiffs-signet', SWORD]), B: foe() }).start('A').act('attack:0', 'B').act('attack:0', 'B');
    expect(asked(d, 'Push or Pull')).toBe(2);
    const b = put(['A....B....'], { A: hero(['itm.frost-bailiffs-signet', BOW]), B: foe() }).start('A').say('Push or Pull', 'Pull 1');
    b.dice([6, 4]).act('attack:0', 'B');
    expect(col(b, 'B')).toBe(4);
  });
  it('itm.chime-of-the-quiet-hour (4838): 1 AP, enemies within 4" make a SPI Check or are Silenced, not those at 5" or allies', () => {
    const t = put(['AD..B.C...'], { A: hero(['itm.chime-of-the-quiet-hour'], { ap: 3 }), D: hero(), B: foe(), C: foe() });
    t.set((s) => { s.units[3].sq = 5; }).start('A').dice([20, 1]).act('ability:itm.chime-of-the-quiet-hour#act.quiet');
    expect([has(t, 'B', 'silenced'), has(t, 'C', 'silenced'), has(t, 'D', 'silenced'), t.u('A').ap, t.left]).toEqual([true, false, false, 2, 0]);
    // Only while it is held.
    const bag = put(['A...B'], { A: { plain: [9, 9, 9, 9], rec: { items: [{ e: 'itm.chime-of-the-quiet-hour', q: 1 }] } }, B: foe() }).start('A');
    expect(bag.no('ability:itm.chime-of-the-quiet-hour#act.quiet')).not.toBe(null);
  });
  it('itm.hanged-mans-knucklebone (4839): maximum Luck is 1 more', () => {
    const t = put(['A........B'], { A: hero(['itm.hanged-mans-knucklebone']), C: hero(), B: foe() });
    expect(maxLuck(t.s, t.u('A'))).toBe(maxLuck(t.s, t.u('C')) + 1);
  });
  it('itm.wode-iron-pilgrim-badge (4840): at the start of each round choose a type to Resist until the round ends', () => {
    const fire = zap('flame', 'fire', '10'), bolt = zap('bolt', 'lightning', '10');
    const t = put(['A........B'], { A: hero(['itm.wode-iron-pilgrim-badge']), B: foe({ rules: [fire, bolt] }) }).say('fire').round();
    t.start('B').act(go('flame'), 'A').act(go('bolt'), 'A');
    expect(lost(t, 'A')).toBe(5 + 10);
    t.say('lightning').end().round().start('B').act(go('flame'), 'A').act(go('bolt'), 'A');
    expect(lost(t, 'A')).toBe(15 + 10 + 5);
    expect(asked(t, 'acid')).toBe(0);
  });
  // RC532 4913: "you may have them remain at 1 HP instead".
  it('itm.last-tithe-cord (4841): an ally within 6" stays at 1 HP, once per adventure, not one at 7" nor the wearer', () => {
    const big = zap('kill', 'arcane', '30');
    const world = (items: string[] = ['itm.last-tithe-cord']): Table => glad(['A.....D.E.....B'], { A: hero(items, { hp: 10 }), D: hero([], { hp: 10 }), E: hero([], { hp: 10 }), B: foe({ rules: [big] }) });
    const t = world().start('B').act(go('kill'), 'D');
    expect(t.u('D').hp).toBe(1);
    t.act(go('kill'), 'D');
    expect(t.u('D').hp).toBe(0);
    expect(world().start('B').act(go('kill'), 'E').u('E').hp).toBe(0);
    expect(world().start('B').act(go('kill'), 'A').u('A').hp).toBe(0);
    expect(world([]).start('B').act(go('kill'), 'D').u('D').hp).toBe(0);
  });
});

describe('Tier 5 special items', () => {
  it('itm.boots-of-the-infinite-gale (4847): Speed 4" more, and the first 2" of Difficult Terrain costs nothing in each Move', () => {
    const t = put(['Adddddddddddddddd', '#################'], { A: hero(['itm.boots-of-the-infinite-gale']), B: foe() }), u = put(['A...'], { A: hero(), B: foe() });
    const s = speed(u.s, u.u('A')) / 2;
    expect(speed(t.s, t.u('A')) / 2).toBe(s + 4);
    // Each Difficult square costs 2", and 2" of that is free.
    const n = Math.floor((s + 4 + 2) / 2);
    expect(() => t.start('A').move(n + 1, 0)).toThrow();
    t.move(n, 0);
    expect(col(t, 'A')).toBe(n);
    t.move(n * 2, 0);
    expect(col(t, 'A')).toBe(n * 2);
  });
  it('itm.ring-of-invincibility (4848): +1 AV against attacks only, and one chosen type is Resisted until the round ends', () => {
    const cut = zap('cut', 'slashing', '8'), holy = zap('smite', 'holy', '10');
    const t = put(['AB........'], { A: hero(['itm.ring-of-invincibility']), B: foe({ plain: [3, 0, 0, 0], rec: { items: [{ e: SWORD, q: 1 }] }, rules: [cut, holy] }) }).say('holy').round();
    t.start('B').dice([10, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(7);
    t.act(go('cut'), 'A');
    expect(lost(t, 'A')).toBe(15);
    t.act(go('smite'), 'A');
    expect(lost(t, 'A')).toBe(20);
    t.end().round().start('B').act(go('smite'), 'A');
    expect(lost(t, 'A')).toBe(30);
  });
  it('itm.amulet-of-transcendence (4849): +2 and Advantage on SPI Checks, and on no other', () => {
    const spi = act('pray', undefined, { op: 'check', who: 'self', ab: 'SPI' }), str = act('lift', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const t = put(['A........B'], { A: hero(['itm.amulet-of-transcendence'], { rules: [spi, str] }), B: foe() }).start('A').dice([20, 3], [20, 12]).act(go('pray'));
    expect([check(t).mod, check(t).nat, check(t).total]).toEqual([11, 12, 23]);
    t.dice([20, 3]).act(go('lift'));
    expect([check(t).mod, check(t).total, t.left]).toEqual([9, 12, 0]);
  });
  it('itm.belt-of-the-titans (4850): STR 1 more, 2" less forced movement, and 1 more damage in melee alone', () => {
    const t = put(['AB........'], { A: hero(['itm.belt-of-the-titans', SWORD]), B: foe() }).start('A').dice([10, 5]).act('attack:0', 'B');
    // 5, and STR 10, and the belt's 1.
    expect(lost(t, 'B')).toBe(16);
    const b = put(['A....B....'], { A: hero(['itm.belt-of-the-titans', BOW]), B: foe() }).start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lost(b, 'B')).toBe(4 + 9);
    const far = act('heave', FOE, { op: 'push', to: 'tgt', d: 3 }), near = act('nudge', FOE, { op: 'push', to: 'tgt', d: 1 });
    const p = put(['BA........'], { A: hero(['itm.belt-of-the-titans']), B: foe({ rules: [far, near] }) }).start('B').act(go('heave'), 'A');
    expect(col(p, 'A')).toBe(2);
    p.act(go('nudge'), 'A');
    expect(col(p, 'A')).toBe(2);
  });
  it('itm.cloak-of-supreme-invisibility (4851): 1 AP for Invisible, which an attack or a Push ends, and so does the end of the round', () => {
    const go1 = 'ability:itm.cloak-of-supreme-invisibility#act.vanish';
    const world = (): Table => put(['AB........'], { A: hero(['itm.cloak-of-supreme-invisibility', SWORD], { ap: 3 }), B: foe() }).start('A').act(go1);
    const t = world();
    expect([has(t, 'A', 'invisible'), t.u('A').ap]).toEqual([true, 2]);
    expect(has(t.act('attack:0', 'B'), 'A', 'invisible')).toBe(false);
    expect(has(world().act('push', 'B'), 'A', 'invisible')).toBe(false);
    const u = world().end();
    expect(has(u, 'A', 'invisible')).toBe(true);
    expect(has(u.round(), 'A', 'invisible')).toBe(false);
  });
  it('itm.bracers-of-annihilation (4852): 2 more damage in melee, none at range', () => {
    const t = put(['AB........'], { A: hero(['itm.bracers-of-annihilation', SWORD]), B: foe() }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(16);
    const b = put(['A....B....'], { A: hero(['itm.bracers-of-annihilation', BOW]), B: foe() }).start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lost(b, 'B')).toBe(13);
  });
  it('itm.lenses-of-true-vision (4853): Cover and Darkness do not hinder the holder', () => {
    const adv = (items: string[], rows: string[], x: Partial<TableOpts> = {}): string[] => (put(rows, { A: hero([...items, BOW]), B: foe() }, x).start('A').act('attack:0', 'B').evs('damage.roll')[0].dis as string[]);
    // A combatant in the way gives Cover, and Cover Terrain blocks the line without the Lenses.
    const screened = (items: string[]): string[] => (put(['A.C..B....'], { A: hero([...items, BOW]), C: hero(), B: foe() }).start('A').act('attack:0', 'B').evs('damage.roll')[0].dis as string[]);
    expect([screened([]), screened(['itm.lenses-of-true-vision'])]).toEqual([['Cover'], []]);
    expect(put(['A...cB....'], { A: hero([BOW]), B: foe() }).start('A').no('attack:0', 'B')).not.toBe(null);
    expect(adv(['itm.lenses-of-true-vision'], ['A...cB....'])).toEqual([]);
    expect([adv([], ['A......B..'], { dark: true }), adv(['itm.lenses-of-true-vision'], ['A......B..'], { dark: true })]).toEqual([['Cover'], []]);
  });
  it('itm.lenses-of-true-vision (4853): the visual penalties of the weather do not reach the holder', () => {
    expect([murk([]), murk(['itm.lenses-of-true-vision'])]).toEqual([1, 0]);
  });
  it('itm.lenses-of-true-vision (4853): Invisible and Hidden enemies can be targeted within 36" and not beyond, and Blocking Terrain still blocks', () => {
    const bolt = zap('eye', 'arcane', '1'), row = (n: number): string => `A${'.'.repeat(n - 1)}B`;
    const no = (items: string[], rows: string[], c: 'invisible' | 'hidden'): boolean => put(rows, { A: hero(items, { rules: [bolt] }), B: foe({ cond: { [c]: 1 } }) }).start('A').no(go('eye'), 'B') === null;
    for (const c of ['invisible', 'hidden'] as const) {
      expect([no([], [row(10)], c), no(['itm.lenses-of-true-vision'], [row(36)], c), no(['itm.lenses-of-true-vision'], [row(37)], c)]).toEqual([false, true, false]);
    }
    expect(no(['itm.lenses-of-true-vision'], ['A..#..B...', '###########'], 'invisible')).toBe(false);
  });
  it('itm.amulet-of-immortality (4854): 5 more Max HP, no Critical Hit of an attack against them, and nothing removes them above 0 HP', () => {
    const banish = act('banish', FOE, { op: 'remove', who: 'tgt', how: 'banished', until: 'roundEnd' });
    const t = put(['AB.C......'], { A: hero([SWORD], { rules: [banish] }), B: foe({ plain: [9, 9, 9, 9], rec: { items: [{ e: 'itm.amulet-of-immortality', q: 1 }] } }), C: foe() });
    expect(maxHp(t.s, t.u('B'))).toBe(maxHp(t.s, t.u('C')) + 5);
    t.start('A').dice([10, 10]).act('attack:0', 'B');
    expect([lost(t, 'B'), has(t, 'B', 'bleeding'), t.left]).toEqual([19, false, 0]);
    expect(t.free().act(go('banish'), 'B').u('B').at).toBe('in');
    expect(t.act(go('banish'), 'C').u('C').at).toBe('banished');
  });
  it('itm.gloves-of-legendary-evasion (4855): +4 and Advantage on DEX Checks against areas and on Dodges, not on other DEX Checks', () => {
    const blast = act('blast', [{ t: 'area', shape: { burst: 2 }, range: 24 }], { op: 'check', who: 'area', ab: 'DEX' });
    const plain = act('balance', undefined, { op: 'check', who: 'self', ab: 'DEX' });
    const t = put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion'], { rules: [plain] }), B: foe({ rules: [blast] }) }).start('B').dice([20, 2], [20, 9]).act(go('blast'), { at: [0, 0] });
    expect([check(t).mod, check(t).nat]).toEqual([13, 9]);
    t.end().start('A').dice([20, 2]).act(go('balance'));
    expect([check(t).mod, t.left]).toEqual([9, 0]);
    const x = put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [act('wave', [{ t: 'area', shape: { burst: 2 }, range: 24, hits: 'enemy' }], { op: 'damage', to: 'area', roll: '6', type: 'fire' })] }) }).start('B').say('react.dodge').dice([20, 2], [20, 15]).act(go('wave'), { at: [0, 0] });
    expect([check(x).kind, check(x).nat, check(x).adv.length, check(x).parts.find((y: any) => y.ent === 'itm.gloves-of-legendary-evasion')?.n, lost(x, 'A')]).toEqual(['dodge', 15, 1, 4, 0]);
    // A Dodge against an attack at one target gets nothing.
    const y = put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [zap('fireball', 'fire', '6')] }) }).start('B').say('react.dodge').dice([20, 15]).act(go('fireball'), 'A');
    expect([check(y).kind, check(y).adv, check(y).parts.filter((z: any) => z.ent.startsWith('itm.'))]).toEqual(['dodge', [], []]);
  });
  it('itm.gloves-of-legendary-evasion (4855): a Shift of 2" may follow a Shift, a Hide, and a passed Check against an area, not a failed one', () => {
    const blast = act('blast2', [{ t: 'area', shape: { burst: 2 }, range: 24 }], { op: 'check', who: 'area', ab: 'DEX' });
    const world = (): Table => put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [blast] }) });
    expect(asked(world().start('A').shift(1, 0), 'Shift 2')).toBe(1);
    expect(asked(world().start('A').move(1, 0), 'Shift 2')).toBe(0);
    const hide = put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion'], { rules: [rule('cloaked', { mods: [{ q: 'hideAnywhere' }] })] }), B: foe() }).start('A').act('hide');
    expect(asked(hide, 'Shift 2')).toBe(1);
    expect(asked(world().start('B').dice([20, 2], [20, 19]).act(go('blast2'), { at: [0, 0] }), 'Shift 2')).toBe(1);
    expect(asked(world().start('B').dice([20, 1], [20, 1]).act(go('blast2'), { at: [0, 0] }), 'Shift 2')).toBe(0);
  });
  it('itm.lantern-of-ultimate-nullification (4856): end an effect within 18", then Hidden and Invisible within 8" end and stay gone for the round', () => {
    C.addRule('pow.items4.ward', 'pow.items4.ward', { name: 'Ward', mods: [{ q: 'av', v: 1 }] });
    const lamp = 'ability:itm.lantern-of-ultimate-nullification#act.nullify';
    const world = (): Table => put(['A.B...........C.........'], { A: hero(['itm.lantern-of-ultimate-nullification'], { ap: 3 }), B: foe({ cond: { invisible: 1 } }), C: foe({ cond: { invisible: 1 } }) }).start('A');
    expect(world().no(lamp)).not.toBe(null);
    // An effect at 19" is out of reach.
    const away = put([`A${'.'.repeat(18)}B`], { A: hero(['itm.lantern-of-ultimate-nullification']), B: foe() }).start('A');
    away.run((g) => { attach(g, g.s.units[away.id('B')], 'pow.items4.ward', away.id('B'), { t: 'roundEnd', r: g.s.round }); });
    expect(away.no(lamp)).not.toBe(null);
    const t = world();
    t.run((g) => { attach(g, g.s.units[t.id('C')], 'pow.items4.ward', t.id('C'), { t: 'roundEnd', r: g.s.round }); }).act(lamp);
    expect([sum(t.s, 'av', t.id('C')), has(t, 'B', 'invisible'), has(t, 'C', 'invisible'), t.u('A').ap]).toEqual([0, false, true, 2]);
    expect(addc(t, 'B', 'invisible')).toBe(false);
    const h = world();
    h.run((g) => { attach(g, g.s.units[h.id('C')], 'pow.items4.ward', h.id('C'), { t: 'roundEnd', r: g.s.round }); addCond(g, g.s.units[h.id('B')], 'hidden', {}); });
    expect(has(h, 'B', 'hidden')).toBe(true);
    expect(has(h.act(lamp), 'B', 'hidden')).toBe(false);
    expect(addc(h, 'B', 'hidden')).toBe(false);
    t.end().round();
    expect(addc(t, 'B', 'invisible')).toBe(true);
  });
  it('itm.chime-of-ultimate-warding (4857): allies within 10" gain +1 AV and end 1 negative condition, not the holder or one at 11"', () => {
    const ward = 'ability:itm.chime-of-ultimate-warding#act.ward';
    const t = put(['A.........D.E.........B'], { A: hero(['itm.chime-of-ultimate-warding'], { ap: 3, cond: { slowed: 1 } }), D: hero([], { cond: { slowed: 1, weakened: 1 } }), E: hero(), B: foe() });
    t.set((s) => { s.units[1].sq = 10; s.units[2].sq = 11; }).start('A').act(ward);
    expect([sum(t.s, 'av', t.id('D')), sum(t.s, 'av', t.id('E')), sum(t.s, 'av', t.id('A'))]).toEqual([1, 0, 0]);
    expect([t.u('D').cond.length, t.u('A').cond.length, t.u('A').ap]).toEqual([1, 1, 2]);
    t.end().round();
    expect(sum(t.s, 'av', t.id('D'))).toBe(0);
  });
  it('itm.chime-of-ultimate-warding (4857): Advantage on a Check against an enemy Power or special item, not on a Dodge or a Check against anything else', () => {
    C.addRule('itm.items4.curse', 'itm.items4.curse', { name: 'Curse Bell', acts: [{ id: 'go', name: 'Bell', cost: {}, target: FOE, do: [{ op: 'check', who: 'tgt', ab: 'SPI' }] }] });
    const other = act('glare', FOE, { op: 'check', who: 'tgt', ab: 'SPI' });
    const t = put(['AD.B......'], { A: hero(['itm.chime-of-ultimate-warding']), D: hero(), B: foe({ rules: ['itm.items4.curse', other] }) }).start('A').act('ability:itm.chime-of-ultimate-warding#act.ward').end().start('B');
    t.dice([20, 3], [20, 12]).act('ability:itm.items4.curse#act.go', 'D');
    expect(check(t).nat).toBe(12);
    t.dice([20, 3]).act(go('glare'), 'D');
    expect([check(t).nat, t.left]).toEqual([3, 0]);
  });
  it('itm.brooch-of-supreme-invulnerability (4858): no Critical Hit of an attack, and Immune to Bleeding and Burning', () => {
    const t = put(['AB........'], { A: hero([SWORD]), B: foe({ plain: [9, 9, 9, 9], rec: { items: [{ e: 'itm.brooch-of-supreme-invulnerability', q: 1 }] } }) }).start('A').dice([10, 10]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([19, 0]);
    expect([addc(t, 'B', 'bleeding'), addc(t, 'B', 'burning'), addc(t, 'B', 'prone')]).toEqual([false, false, true]);
  });
  it('itm.anklet-of-true-freedom (4859): Difficult Terrain costs nothing, and a push into somebody brings no Prone or Immobilized, though a blow does', () => {
    const t = put(['Adddddddd'], { A: hero(['itm.anklet-of-true-freedom']), B: foe() }), u = put(['A........'], { A: hero(), B: foe() });
    const n = speed(u.s, u.u('A')) / 2;
    t.start('A').move(n, 0);
    expect(col(t, 'A')).toBe(n);
    const shove = act('ram', FOE, { op: 'push', to: 'tgt', d: 2, collide: [{ op: 'cond', to: 'tgt', c: 'prone' }, { op: 'cond', to: 'tgt', c: 'immobilized' }] });
    const floor = act('floor', FOE, { op: 'cond', to: 'tgt', c: 'immobilized' });
    const x = put(['BA#C......', '###.......'], { A: hero(['itm.anklet-of-true-freedom'], { hp: 60 }), B: foe({ rules: [shove, floor] }), C: foe() }).start('B').act(go('ram'), 'A');
    expect([has(x, 'A', 'prone'), has(x, 'A', 'immobilized')]).toEqual([false, false]);
    const bare = put(['BA#C......', '###.......'], { A: hero([], { hp: 60 }), B: foe({ rules: [shove] }), C: foe() }).start('B').act(go('ram'), 'A');
    expect([has(bare, 'A', 'prone'), has(bare, 'A', 'immobilized')]).toEqual([true, true]);
    // A Power or a weapon still does (R-133).
    expect(has(x.act(go('floor'), 'A'), 'A', 'immobilized')).toBe(true);
    expect([addc(x, 'A', 'prone', { ent: 'wea.items4' })]).toEqual([false]);
  });
  it('itm.lenses-of-apex-mastery (4860): Advantage on INT Checks, +2 to Casting Checks, and Darkness hinders sight no more, but gives its Cover (R-122); Invisible still does', () => {
    const think = act('think', undefined, { op: 'check', who: 'self', ab: 'INT' }), str = act('heft', undefined, { op: 'check', who: 'self', ab: 'STR' });
    const t = put(['A......B..'], { A: hero(['itm.lenses-of-apex-mastery', BOW], { rules: [think, str] }), B: foe() }, { dark: true }).start('A').dice([20, 3], [20, 12]).act(go('think'));
    expect(check(t).nat).toBe(12);
    t.dice([20, 3]).act(go('heft'));
    expect([check(t).nat, t.left]).toEqual([3, 0]);
    expect(sum(t.s, 'cast', t.id('A'))).toBe(2);
    expect(t.free().act('attack:0', 'B').evs('damage.roll').at(-1)!.dis).toEqual(['Cover']);
    expect([murk([]), murk(['itm.lenses-of-apex-mastery'])]).toEqual([1, 0]);
    addc(t, 'B', 'invisible');
    expect(t.no('attack:0', 'B')).not.toBe(null);
  });
  it('itm.charm-of-epic-luck (4861): 2 more maximum Luck, and a Luck reroll has Advantage and no Disadvantage', () => {
    const lift = act('try', undefined, { op: 'check', who: 'self', ab: 'STR' }), dim = rule('dim', { mods: [{ q: 'checkDis' }] });
    const t = put(['A........B'], { A: hero(['itm.charm-of-epic-luck'], { rules: [lift, dim] }), C: hero(), B: foe() });
    expect(maxLuck(t.s, t.u('A'))).toBe(maxLuck(t.s, t.u('C')) + 2);
    t.set((s) => { s.rules.luck = true; s.units[0].luck = 2; }).start('A').say('reroll').dice([20, 9], [20, 4], [20, 5], [20, 14]).act(go('try'));
    expect([check(t).dis, check(t).nat, t.left]).toEqual([[], 14, 0]);
  });
  it('itm.ring-of-perfect-will (4862): Immune to Frightened, Sleeping, and psychic damage, and to nothing else', () => {
    const mind = zap('mind', 'psychic', '10'), fire = zap('burn', 'fire', '10');
    const t = put(['A........B'], { A: hero(['itm.ring-of-perfect-will']), B: foe({ rules: [mind, fire] }) }).start('B').act(go('mind'), 'A');
    expect(lost(t, 'A')).toBe(0);
    expect(lost(t.act(go('burn'), 'A'), 'A')).toBe(10);
    expect([addc(t, 'A', 'frightened'), addc(t, 'A', 'sleeping'), addc(t, 'A', 'stunned')]).toEqual([false, false, true]);
  });
  // RC532 4935: "you may roll one Casting Check with Advantage".
  it('itm.sash-of-ultimate-mastery (4863): +1 to Casting Checks, and Advantage on the one of them in each round that you choose', () => {
    const DART = 'pow.arcane.arcane-dart';
    const t = glad(['A...B.....'], { A: hero(['itm.sash-of-ultimate-mastery'], { nrg: 9, rec: { powers: [DART] } }), B: foe() }).start('A');
    expect(sum(t.s, 'cast', t.id('A'))).toBe(1);
    t.act(`power:${DART}`, 'B');
    expect(check(t).adv.length).toBe(1);
    t.act(`power:${DART}`, 'B');
    expect(check(t).adv).toEqual([]);
    t.end().round().start('A').act(`power:${DART}`, 'B');
    expect(check(t).adv.length).toBe(1);
  });
  it('itm.amulet-of-perfect-endurance (4864): forced movement cannot move them, no Prone or Bleeding, and weather and fatigue do nothing', () => {
    const shove = act('heave2', FOE, { op: 'push', to: 'tgt', d: 3 });
    const t = put(['BA........'], { A: hero(['itm.amulet-of-perfect-endurance'], { hp: 60 }), B: foe({ rules: [shove] }), C: foe() }).start('B').act(go('heave2'), 'A');
    expect(col(t, 'A')).toBe(1);
    expect([addc(t, 'A', 'prone'), addc(t, 'A', 'bleeding'), addc(t, 'A', 'burning')]).toEqual([false, false, true]);
    const tired = (tags: RuleSpec['tags'], items: string[]): number => {
      const id = `scn.items4.${tags!.join('-')}`;
      C.rules.delete(id);
      C.addRule(id, id, { name: id, tags, on: [{ at: 'actEnd', who: 'any', do: [{ op: 'lose', to: 'self', roll: '2' }] }] });
      const x = put(['A...B'], { A: hero(items, { hp: 60 }), B: foe() }).set((s) => { s.global.push({ r: id, id: 900, own: -1 } as never); }).start('A').end();
      return lost(x, 'A');
    };
    for (const tags of [['climate'], ['climate', 'fatigue']] as RuleSpec['tags'][]) expect([tired(tags, []), tired(tags, ['itm.amulet-of-perfect-endurance'])]).toEqual([2, 0]);
  });
  it('itm.boots-of-the-limitless-leap (4865): jumps without a Check, and after 4" the next melee attack this round deals 3 more', () => {
    const wall = '#'.repeat(24), pit = (k: number): string[] => [`A${'o'.repeat(k)}.B...`, wall];
    const jump = (k: number): Table => put(pit(k), { A: hero(['itm.boots-of-the-limitless-leap', SWORD], { spd: 24 }), B: foe() }).start('A').dice().move(k + 1, 0);
    const t = jump(3).dice([10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 9 + 3);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(17 + 14);
    expect(lost(jump(2).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(14);
    const later = jump(3).end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(later, 'B')).toBe(14);
  });
  it('itm.ring-of-absolute-regeneration (4866): 2 HP at the end of each round, up to the maximum', () => {
    const t = put(['A........B'], { A: hero(['itm.ring-of-absolute-regeneration'], { hp: 10 }), B: foe() }).round();
    expect(t.u('A').hp).toBe(12);
    expect(t.round().u('A').hp).toBe(14);
    t.set((s) => { s.units[0].hp = maxHp(s, s.units[0]) - 1; }).round();
    expect(t.u('A').hp).toBe(maxHp(t.s, t.u('A')));
  });
});
