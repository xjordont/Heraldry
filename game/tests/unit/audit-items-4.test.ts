import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { maxLuck, sum } from '../../src/engine/query.ts';
import type { Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const ID = 'tal.audititems4.';
const rule = (name: string, spec: RuleSpec, id = ID + name): string => { C.rules.delete(id); C.addRule(id, id, { name, ...spec }); return id; };
const act = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const HELD = ['itm.chime-of-the-quiet-hour', 'itm.lantern-of-ultimate-nullification', 'itm.chime-of-ultimate-warding'];
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 99 }];
const zap = (name: string, type: string, roll: string): string => act(name, FOE, { op: 'damage', to: 'tgt', roll, type });
const hero = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [9, 9, 9, 9], ap: 9, hp: 60, ...x, rec: { items: items.map((e) => ({ e, q: 1, ...(HELD.includes(e) ? { slot: 'off' } : {}) })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((y) => y.c === c);
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const col = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
const at = (t: Table, who: string, x: number, y = 0): Table => t.set((s) => { s.units[t.id(who)].sq = t.sq(x, y); });
const check = (t: Table): any => t.evs('check').at(-1);
const give = (t: Table, who: string, c: string, o: Record<string, unknown> = {}): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c as never, o as never); }); return has(t, who, c); };
const lay = (t: Table, who: string, r: string, own = who): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(own), { t: 'roundEnd', r: g.s.round }); });
const asked = (t: Table, word: string): number => t.asked.filter((a) => JSON.stringify(a).includes(word)).length;
const SWORD = 'wpn.longsword', BOW = 'wpn.shortbow', MACE = 'wpn.mace', DART = 'pow.arcane.arcane-dart', FLAME = 'pow.divine.sacred-flame';
const blast = (): string => act('blast', [{ t: 'area', shape: { burst: 2 }, range: 24, hits: 'enemy' }], { op: 'damage', to: 'area', roll: '6', type: 'fire' });

beforeAll(async () => { await ready('items-4', 'arcane-1', 'divine-1'); });

describe('audit of items-4: Tier 1', () => {
  it('audit itm.deadhand-gauntlets (4833): a failed Push moves nobody, and the added inch is not taken from a Pull or for the wearer', () => {
    const t = put(['.AB.......'], { A: hero(['itm.deadhand-gauntlets']), B: foe({ plain: [9, 9, 9, 9] }) }).start('A').dice([20, 1], [20, 20]);
    t.act('push', 'B');
    expect(col(t, 'B')).toBe(2);
    const drag = act('drag', FOE, { op: 'pull', to: 'tgt', d: 1 });
    expect(col(put(['A....B....'], { A: hero(['itm.deadhand-gauntlets'], { rules: [drag] }), B: foe() }).start('A').act(go('drag'), 'B'), 'B')).toBe(4);
  });
  it('audit itm.gravebell-gorget (4834): the first blunt Critical Hit neither costs AP nor halves AV, the exploding die still counts, and a second enemy finds it used', () => {
    const crit = (x: Table, who: string): [number, number] => { const before = x.u('B').hp, ap = x.u('B').ap; x.start(who).dice([6, 6], [6, 1]).act('attack:0', 'B').free(); const r: [number, number] = [before - x.u('B').hp, ap - x.u('B').ap]; x.end(); return r; };
    const x = put(['.C........', 'AB........'], { A: hero([MACE]), C: hero([MACE]), B: foe({ av: 4, hp: 200, rec: { items: [{ e: 'itm.gravebell-gorget', q: 1 }] } }) });
    // 6 + 1 + STR 9 = 16, less AV 4. The second: AV 2, and 1 AP lost.
    expect(crit(x, 'A')).toEqual([12, 0]);
    expect(crit(x, 'C')).toEqual([14, 1]);
  });
  it('audit itm.grave-step-anklets (4835): only in the wearer\'s own activation, also after a miss, and the Shift happens', () => {
    const t = put(['..AB......'], { A: hero(['itm.grave-step-anklets', SWORD]), B: foe() }).start('A').say('Shift 1').dice([10, 1]);
    t.act('attack:0', 'B');
    expect([lost(t, 'B'), asked(t, 'Shift 1')]).toEqual([0, 1]);
    const swing = act('swing', undefined, { op: 'attack', who: 'enemies(self, 9)', at: 'self', how: 'melee', free: true });
    const o = put(['..AB......'], { A: hero(['itm.grave-step-anklets', SWORD]), B: foe({ rules: [swing] }) }).start('B').act(go('swing'));
    expect([o.evs('damage.roll').length, asked(o, 'Shift 1')]).toEqual([1, 0]);
  });
  it('audit itm.cinder-nail-clasp (4836): a Critical Hit that AV stops does not burn, and an ability that is no weapon attack does not either', () => {
    const t = put(['AB........'], { A: hero(['itm.cinder-nail-clasp', SWORD]), B: foe({ av: 90 }) }).start('A').dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([lost(t, 'B'), has(t, 'B', 'burning')]).toEqual([0, false]);
    const p = put(['A...B.....'], { A: hero(['itm.cinder-nail-clasp'], { nrg: 9, rules: [zap('spark', 'fire', '1d4')] }), B: foe() }).start('A').dice([4, 4]).act(go('spark'), 'B');
    expect(has(p, 'B', 'burning')).toBe(false);
  });
  it('audit itm.frost-bailiffs-signet (4837): no question after a blow that dealt no damage, and a Monster is pushed without a Check', () => {
    const t = put(['AB........'], { A: hero(['itm.frost-bailiffs-signet', SWORD]), B: foe({ av: 90 }) }).start('A').act('attack:0', 'B');
    expect(asked(t, 'Push or Pull')).toBe(0);
    const x = put(['AW........'], { A: hero(['itm.frost-bailiffs-signet', SWORD], { plain: [3, 0, 0, 0] }), W: { m: 'mon.dire-wolf' } }).start('A').say('Push or Pull', 'Push 1').dice([10, 2]);
    expect(col(x.act('attack:0', 'W'), 'W')).toBe(2);
  });
  it('audit itm.chime-of-the-quiet-hour (4910): a wall stops it (RC532 772), a Monster fails without a roll, and Silenced lasts through its next activation', () => {
    // RC532 772: "An effect on each enemy or combatant within a distance of its source is an Area of Effect. Find who is affected as for an Aura of that size".
    const shut = put(['A.#.W.....', '..#.......', '..#.......', '..#.......', '..#.......', '..#.......'], { A: hero(['itm.chime-of-the-quiet-hour'], { ap: 3 }), W: { m: 'mon.dire-wolf' } }).start('A').dice().act('ability:itm.chime-of-the-quiet-hour#act.quiet');
    expect(has(shut, 'W', 'silenced')).toBe(false);
    const t = put(['A...W.....', '..........', '..........', '..........', '..........', '..........'], { A: hero(['itm.chime-of-the-quiet-hour'], { ap: 3 }), W: { m: 'mon.dire-wolf' } }).start('A').dice();
    t.act('ability:itm.chime-of-the-quiet-hour#act.quiet');
    expect(has(t, 'W', 'silenced')).toBe(true);
    t.free().end().round();
    expect(has(t, 'W', 'silenced')).toBe(true);
    t.start('W');
    expect(has(t, 'W', 'silenced')).toBe(false);
  });
  it('audit itm.hanged-mans-knucklebone (4839): beside the Charm of Epic Luck only the higher bonus to maximum Luck counts (7.4)', () => {
    const t = put(['A........B'], { A: hero(['itm.hanged-mans-knucklebone', 'itm.charm-of-epic-luck']), C: hero(), B: foe() });
    expect(maxLuck(t.s, t.u('A')) - maxLuck(t.s, t.u('C'))).toBe(2);
  });
  it('audit itm.wode-iron-pilgrim-badge (4840): Resistant halves, once, and a second type cannot be had beside the first', () => {
    const t = put(['A........B'], { A: hero(['itm.wode-iron-pilgrim-badge', 'itm.ring-of-invincibility']), B: foe({ rules: [zap('fire', 'fire', '9'), zap('ice', 'ice', '9')] }) }).say('fire', 'fire').round();
    t.start('B').act(go('fire'), 'A');
    expect(lost(t, 'A')).toBe(4);
    expect(lost(t.act(go('ice'), 'A'), 'A')).toBe(13);
  });
  it('audit itm.last-tithe-cord (4841): it answers HP loss too, once for two allies, and not for an enemy', () => {
    const bleed = act('bleed', [{ t: 'area', shape: { burst: 3 }, range: 24, hits: 'enemy' }], { op: 'lose', to: 'area', roll: '30' });
    const t = put(['A..D......', '...E......', '..........', '..........', 'B.........'], { A: hero(['itm.last-tithe-cord'], { hp: 60 }), D: hero([], { hp: 5 }), E: hero([], { hp: 5 }), B: foe({ rules: [bleed] }) }).start('B').act(go('bleed'), { at: [5, 1] });
    expect([t.u('D').hp, t.u('E').hp].sort()).toEqual([0, 1]);
    const f = put(['AB........'], { A: hero(['itm.last-tithe-cord'], { rules: [zap('end', 'arcane', '30')] }), B: foe({ hp: 5 }) }).start('A').act(go('end'), 'B');
    expect(f.u('B').hp).toBe(0);
  });
});

describe('audit of items-4: Tier 5', () => {
  it('audit itm.boots-of-the-infinite-gale (4847): the cost of a Jump is no Difficult Terrain, and is paid in full', () => {
    const w = (n: number): Table => put([`A${'o'.repeat(n - 1)}.......B`, '#'.repeat(24)], { A: hero(['itm.boots-of-the-infinite-gale'], { spd: 4 }), B: foe() }).start('A');
    // Speed 4" and 4" more: 4" jumped cost 8", and 5" cost 10".
    expect(col(w(4).move(4, 0), 'A')).toBe(4);
    expect(() => w(5).move(5, 0)).toThrow(/No legal/);
  });
  it('audit itm.ring-of-invincibility (4848): the AV counts against a shot, and slashing is not among the types', () => {
    const t = put(['A...B.....'], { A: hero(['itm.ring-of-invincibility']), B: foe({ plain: [0, 3, 0, 0], rec: { items: [{ e: BOW, q: 1 }] } }) }).say('slashing', 'arcane').round();
    const q = t.asked.find((a) => a.title.includes('Ring of Invincibility'))!;
    expect(q.options!.map((o) => o.label).sort()).toEqual(['acid', 'arcane', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'poison', 'psychic']);
    t.start('B').dice([6, 4]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(4 + 3 - 1);
  });
  it('audit itm.amulet-of-transcendence (4849): a Casting Check that uses SPI is a SPI Check, and one that uses INT is not', () => {
    const t = put(['A...B.....'], { A: hero(['itm.amulet-of-transcendence'], { nrg: 9, rec: { powers: [DART, FLAME] } }), B: foe() }).start('A').act(`power:${DART}`, 'B');
    expect([check(t).ab, check(t).adv]).toEqual(['INT', []]);
    t.act(`power:${FLAME}`, 'B');
    expect([check(t).ab, check(t).mod, check(t).adv.length]).toEqual(['SPI', 11, 1]);
  });
  it('audit itm.belt-of-the-titans (4850), itm.bracers-of-annihilation (4852): the damage of the Belt and of the Bracers adds up (5.4), and a Pull of 3" moves 1"', () => {
    const drag = act('drag3', FOE, { op: 'pull', to: 'tgt', d: 3 });
    const t = put(['AB........'], { A: hero(['itm.belt-of-the-titans', 'itm.bracers-of-annihilation', SWORD]), B: foe({ rules: [drag] }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 10 + 1 + 2);
    at(t.end(), 'B', 6).start('B').act(go('drag3'), 'A');
    expect(col(t, 'A')).toBe(1);
  });
  it('audit itm.cloak-of-supreme-invisibility (4851): a harmful Power and a harmful ability end it, a harmless ability and a Move do not', () => {
    const calm = act('calm', undefined, { op: 'heal', to: 'self', roll: '1' }), hurt = zap('hurt', 'fire', '1');
    const w = (): Table => put(['A...B.....'], { A: hero(['itm.cloak-of-supreme-invisibility'], { nrg: 9, rules: [calm, hurt], rec: { powers: [DART] } }), B: foe() }).start('A').act('ability:itm.cloak-of-supreme-invisibility#act.vanish');
    expect(has(w().act(go('calm')).move(1, 0), 'A', 'invisible')).toBe(true);
    expect(has(w().act(go('hurt'), 'B'), 'A', 'invisible')).toBe(false);
    expect(has(w().act(`power:${DART}`, 'B'), 'A', 'invisible')).toBe(false);
  });
  it('audit itm.lenses-of-true-vision (4853): Magical Darkness, fog, and smoke do not hinder at 20", and a wall of Blocking Terrain in a zone still does', () => {
    const eye = zap('eye2', 'arcane', '1');
    const no = (items: string[], z: Record<string, unknown>): string | null => {
      const lay2 = act('lay', undefined, { op: 'zone', at: 'map', where: 'dist($sq, self) >= 5 && dist($sq, self) <= 8', until: 'roundEnd', ...z });
      const t = put([`A${'.'.repeat(19)}B`], { A: hero(items, { rules: [eye, lay2] }), B: foe() }).start('A').act(go('lay'));
      return t.no(go('eye2'), 'B');
    };
    const L = ['itm.lenses-of-true-vision'];
    expect([no([], { veil: 'opaque' }) === null, no(L, { veil: 'opaque' })]).toEqual([false, null]);
    expect([no([], { veil: 'wall' }) === null, no(L, { veil: 'wall' }) === null]).toEqual([false, false]);
    const far = (items: string[], z: Record<string, unknown>): string | null => {
      const all = act('all', undefined, { op: 'zone', at: 'map', until: 'roundEnd', ...z });
      return put([`A${'.'.repeat(19)}B`], { A: hero(items, { rules: [eye, all] }), B: foe() }).start('A').act(go('all')).no(go('eye2'), 'B');
    };
    expect([far([], { dim: 6 }) === null, far(L, { dim: 6 })]).toEqual([false, null]);
    expect([far([], { dark: 'magical', dim: 6 }) === null, far(L, { dark: 'magical', dim: 6 })]).toEqual([false, null]);
  });
  it('audit itm.amulet-of-immortality (4854): at 0 HP an effect may remove them, and a Critical Hit of an ability is no attack', () => {
    const banish = act('banish', FOE, { op: 'remove', who: 'tgt', how: 'banished', until: 'roundEnd' });
    const t = put(['AB........'], { A: hero([SWORD], { rules: [banish] }), B: foe({ rec: { items: [{ e: 'itm.amulet-of-immortality', q: 1 }] }, plain: [9, 9, 9, 9] }) }).set((s) => { s.units[1].hp = 0; s.units[1].cond.push({ c: 'knockedOut', by: -1 } as never); }).start('A').act(go('banish'), 'B');
    expect(t.u('B').at).toBe('banished');
  });
  it('audit itm.gloves-of-legendary-evasion (4855): a Dodge of an area that succeeds offers the Shift, one that fails does not, and the Shift does not feed itself', () => {
    const w = (): Table => put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [blast()] }) }).start('B').say('react.dodge', 'Shift 2');
    expect(asked(w().dice([20, 2], [20, 15]).act(go('blast'), { at: [0, 0] }), 'Shift 2')).toBe(1);
    expect(asked(w().dice([20, 1], [20, 1]).act(go('blast'), { at: [0, 0] }), 'Shift 2')).toBe(0);
    const s = put(['A.....B...'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe() }).start('A').say('Shift 2', 'Shift 2').shift(1, 0);
    expect(asked(s, 'Shift 2')).toBe(1);
  });
  it('audit itm.gloves-of-legendary-evasion (4855): the DEX Check that a zone asks for is one against an Area of Effect', () => {
    const pool = act('pool', [{ t: 'area', shape: { burst: 2 }, range: 24 }], { op: 'zone', at: 'area', until: 'roundEnd', rule: { name: 'Pool', on: [{ at: 'enters', who: 'any', do: [{ op: 'check', who: 'self', ab: 'DEX', fail: [{ op: 'cond', to: 'self', c: 'slowed' }] }] }] } });
    const t = put(['A........B'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [pool] }) }).start('B').act(go('pool'), { at: [5, 0] }).end().start('A').move(4, 0);
    expect([check(t).mod, check(t).adv.length]).toEqual([13, 1]);
    // The same words from an effect on one target, while they stand in the pool, are no area.
    const dart = act('dart5', FOE, { op: 'check', who: 'tgt', ab: 'DEX' });
    const o = put(['A........B'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [pool, dart] }) }).start('B').act(go('pool'), { at: [1, 0] }).act(go('dart5'), 'A');
    expect([check(o).mod, check(o).adv.length]).toEqual([9, 0]);
    // A passed Check there offers the Shift.
    const s = put(['A........B'], { A: hero(['itm.gloves-of-legendary-evasion']), B: foe({ rules: [pool] }) }).start('B').act(go('pool'), { at: [5, 0] }).end().start('A').dice([20, 9], [20, 9]).move(4, 0);
    expect(asked(s, 'Shift 2')).toBe(1);
  });
  it('audit itm.lantern-of-ultimate-nullification (4856): it ends the effect of a special item, not of a potion, and spares Hidden at 9" and an ally', () => {
    const lamp = 'ability:itm.lantern-of-ultimate-nullification#act.nullify';
    const ward = rule('Item ward', { mods: [{ q: 'av', v: 1 }] }, 'itm.audititems4.ward'), brew = rule('Brew', { mods: [{ q: 'av', v: 1 }] }, 'pot.audititems4.brew');
    const w = (): Table => put(['A.......BC..........', 'D...................'], { A: hero(['itm.lantern-of-ultimate-nullification']), B: foe({ cond: { invisible: 1 } }), C: foe({ cond: { invisible: 1 } }), D: hero([], { cond: { invisible: 1 } }) }).start('A');
    expect(lay(w(), 'C', brew).no(lamp)).not.toBe(null);
    const t = lay(w(), 'C', ward).act(lamp);
    expect([sum(t.s, 'av', t.id('C')), has(t, 'B', 'invisible'), has(t, 'C', 'invisible'), has(t, 'D', 'invisible')]).toEqual([0, false, true, true]);
  });
  it('audit itm.lantern-of-ultimate-nullification (4856): of two effects only the chosen one ends', () => {
    const lamp = 'ability:itm.lantern-of-ultimate-nullification#act.nullify';
    const one = rule('One', { mods: [{ q: 'av', v: 1 }] }, 'pow.audititems4.one'), two = rule('Two', { mods: [{ q: 'speed', v: 1 }] }, 'pow.audititems4.two');
    const t = put(['A...B.....'], { A: hero(['itm.lantern-of-ultimate-nullification']), B: foe() }).start('A');
    lay(lay(t, 'B', one), 'B', two).say('Two').act(lamp);
    expect([sum(t.s, 'av', t.id('B')), sum(t.s, 'speed', t.id('B'))]).toEqual([1, 0]);
  });
  it('audit itm.chime-of-ultimate-warding (4857): a second ringing adds no AV, and a Knocked Out ally stays Knocked Out', () => {
    const ward = 'ability:itm.chime-of-ultimate-warding#act.ward';
    const t = put(['AD.....B..'], { A: hero(['itm.chime-of-ultimate-warding']), D: hero([], { cond: { slowed: 1 } }), B: foe() }).set((s) => { s.units[1].hp = 0; s.units[1].cond.push({ c: 'knockedOut', by: -1 } as never); }).start('A').act(ward).act(ward);
    expect([sum(t.s, 'av', t.id('D')), has(t, 'D', 'knockedOut'), has(t, 'D', 'slowed'), t.u('A').ap]).toEqual([1, true, false, 7]);
  });
  it('audit itm.chime-of-ultimate-warding (4857): no Advantage on a Check that an ally\'s Power asks for, nor on the ally\'s own Casting Check', () => {
    const curse = rule('Curse', { acts: [{ id: 'go', name: 'Curse', cost: {}, target: [{ t: 'unit', who: 'any', range: 99 }], do: [{ op: 'check', who: 'tgt', ab: 'SPI' }] }] }, 'itm.audititems4.curse');
    const t = put(['AD.E...B..'], { A: hero(['itm.chime-of-ultimate-warding']), D: hero([], { nrg: 9, rec: { powers: [DART] } }), E: hero([], { rules: [curse] }), B: foe() }).start('A').act('ability:itm.chime-of-ultimate-warding#act.ward').end().start('E').act('ability:itm.audititems4.curse#act.go', 'D');
    expect(check(t).adv).toEqual([]);
    t.end().start('D').act(`power:${DART}`, 'B');
    expect(check(t).adv).toEqual([]);
  });
  it('audit itm.brooch-of-supreme-invulnerability (4858): a piercing Critical Hit does not pass AV', () => {
    const t = put(['A...B.....'], { A: hero([BOW]), B: foe({ av: 3, plain: [9, 9, 9, 9], rec: { items: [{ e: 'itm.brooch-of-supreme-invulnerability', q: 1 }] } }) }).start('A').dice([6, 6]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([6 + 9 - 3, 0]);
  });
  it('audit itm.anklet-of-true-freedom (4859): Slippery Terrain, weather that slows, and a fall do not hinder, but a Trip does', () => {
    const slow = rule('Gale', { tags: ['climate'], mods: [{ q: 'speed', v: -2 }] }, 'wea.audititems4.gale');
    const run = (items: string[]): Table => put(['Asssss....'], { A: hero(items, { plain: [0, 0, 0, 0] }), B: foe() }).start('A').dice([20, 2]);
    expect(has(run([]).move(1, 0), 'A', 'prone')).toBe(true);
    const free = put(['Asssss....'], { A: hero(['itm.anklet-of-true-freedom']), B: foe({ plain: [9, 9, 9, 9], rec: { items: [{ e: 'wpn.flail', q: 1 }] } }) });
    expect(give(free, 'A', 'prone', { ent: 'rule.2-9-5' })).toBe(false);
    expect(give(free, 'A', 'prone', { ent: 'rule.4-4-10' })).toBe(false);
    expect(give(free, 'A', 'prone', { ent: 'act.trip', by: 1 })).toBe(true);
    const wind = (items: string[]): number => { const t = put(['A.........'], { A: hero(items), B: foe() }).set((s) => { s.global.push({ r: slow, id: 901, own: -1, wx: 1 } as never); }); return sum(t.s, 'speed', t.id('A')); };
    expect([wind([]), wind(['itm.anklet-of-true-freedom'])]).toEqual([-2, 0]);
  });
  it('audit itm.lenses-of-apex-mastery (4860): a Casting Check with INT has Advantage and +2, and Cover still hinders', () => {
    const t = put(['A.C.B.....'], { A: hero(['itm.lenses-of-apex-mastery', BOW], { nrg: 9, rec: { powers: [DART], items: [{ e: 'itm.lenses-of-apex-mastery', q: 1 }, { e: BOW, q: 1 }] } }), C: hero(), B: foe() }).start('A').act(`power:${DART}`, 'B');
    expect([check(t).mod, check(t).adv.length]).toEqual([11, 1]);
    expect(t.act('attack:0', 'B').evs('damage.roll').at(-1)!.dis).toEqual(['Cover']);
  });
  it('audit itm.charm-of-epic-luck (4861): a Luck reroll of damage has Advantage and no Disadvantage', () => {
    const t = put(['A.C.B.....'], { A: hero(['itm.charm-of-epic-luck', BOW]), C: hero(), B: foe() }).set((s) => { s.rules.luck = true; s.units[0].luck = 2; }).start('A').say('reroll').dice([6, 5], [6, 1], [6, 2], [6, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([4 + 9, 0]);
  });
  it('audit itm.ring-of-perfect-will (4862): it wards off psychic damage alone, not the HP loss or the other damage of the same effect', () => {
    const both = act('both', FOE, { op: 'damage', to: 'tgt', roll: '6', type: 'psychic' }, { op: 'damage', to: 'tgt', roll: '4', type: 'arcane' }, { op: 'lose', to: 'tgt', roll: '3' }, { op: 'cond', to: 'tgt', c: 'frightened' }, { op: 'cond', to: 'tgt', c: 'weakened' });
    const t = put(['A........B'], { A: hero(['itm.ring-of-perfect-will']), B: foe({ rules: [both] }) }).start('B').act(go('both'), 'A');
    expect([lost(t, 'A'), has(t, 'A', 'frightened'), has(t, 'A', 'weakened')]).toEqual([7, false, true]);
  });
  it('audit itm.sash-of-ultimate-mastery (4863): Advantage does not reach a Check that is no casting, and +1 is not added to the +2 of the Lenses (7.4)', () => {
    const think = act('muse', undefined, { op: 'check', who: 'self', ab: 'SPI' });
    const t = put(['A...B.....'], { A: hero(['itm.sash-of-ultimate-mastery', 'itm.lenses-of-apex-mastery'], { nrg: 9, rules: [think], rec: { powers: [DART], items: [{ e: 'itm.sash-of-ultimate-mastery', q: 1 }, { e: 'itm.lenses-of-apex-mastery', q: 1 }] } }), B: foe() }).start('A').say('Sash').act(go('muse'));
    expect([check(t).adv, check(t).mod]).toEqual([[], 9]);
    expect(check(t.act(`power:${DART}`, 'B')).mod).toBe(11);
  });
  it('audit itm.amulet-of-perfect-endurance (4864): no Pull or Slide moves them, a Trip does not fell them, and weather costs neither AP nor Speed', () => {
    const drag = act('drag4', FOE, { op: 'pull', to: 'tgt', d: 3 }), slip = act('slide4', FOE, { op: 'slide', to: 'tgt', d: 3 });
    const t = put(['A....B....'], { A: hero(['itm.amulet-of-perfect-endurance']), B: foe({ rules: [drag, slip] }) }).start('B').act(go('drag4'), 'A').act(go('slide4'), 'A');
    expect(col(t, 'A')).toBe(0);
    expect(give(t, 'A', 'prone', { ent: 'act.trip', by: 1 })).toBe(false);
    const numb = rule('Numb', { tags: ['climate', 'fatigue'], mods: [{ q: 'speed', v: -2 }], on: [{ at: 'actStart', who: 'any', do: [{ op: 'ap', to: 'self', n: -1 }] }] }, 'scn.audititems4.numb');
    const w = (items: string[]): number[] => { const x = put(['A....B....'], { A: hero(items, { ap: 3 }), B: foe() }).set((s) => { s.global.push({ r: numb, id: 902, own: -1 } as never); }).start('A'); return [x.u('A').ap, sum(x.s, 'speed', x.id('A'))]; };
    expect([w([]), w(['itm.amulet-of-perfect-endurance'])]).toEqual([[2, -2], [3, 0]]);
  });
  it('audit itm.boots-of-the-limitless-leap (4865): a declared Jump of 4" over open ground counts, one of 3" does not', () => {
    const jump = (n: number, how = 'j'): Table => { const t = put(['A.....B...'], { A: hero(['itm.boots-of-the-limitless-leap', SWORD, BOW], { spd: 24 }), B: foe() }).start('A').dice(); return t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(n, 0), how as 'j']] } }); };
    const t = jump(4).move(5, 0).dice([10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(5 + 9 + 3);
    expect(lost(jump(3).move(5, 0).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(14);
  });
  it('audit itm.boots-of-the-limitless-leap (4865): a Jump of 10" needs no Check, and one of 11" does', () => {
    const go2 = (n: number): Table => put([`A${'o'.repeat(n - 1)}.B..`, '#'.repeat(24)], { A: hero(['itm.boots-of-the-limitless-leap'], { spd: 30 }), B: foe() }).start('A').move(n, 0);
    expect(go2(10).evs('check')).toHaveLength(0);
    expect(go2(11).evs('check')).toHaveLength(1);
  });
  it('audit itm.ring-of-absolute-regeneration (4866): it brings a Knocked Out wearer round at the end of the round (RC532 2001)', () => {
    const t = put(['A........B'], { A: hero(['itm.ring-of-absolute-regeneration'], { hp: 5 }), B: foe({ rules: [zap('fell', 'arcane', '9')] }) }).start('B').act(go('fell'), 'A').end();
    expect([t.u('A').hp, has(t, 'A', 'knockedOut')]).toEqual([0, true]);
    t.round();
    expect([t.u('A').hp, has(t, 'A', 'knockedOut')]).toEqual([2, false]);
  });
});

describe('closing of items-4: Gloves of Legendary Evasion', () => {
  const G = 'itm.gloves-of-legendary-evasion', DEX = { op: 'check', ab: 'DEX' };
  const got = (t: Table): unknown[] => [check(t).ab, check(t).mod, check(t).adv.length];
  it('closing itm.gloves-of-legendary-evasion (4855): an area that throws them out of itself before they roll is still an Area of Effect (4219)', () => {
    // The oil's Aura 3" slides whoever enters it 2" away from the centre, so A rolls outside it.
    const t = put(['...A.....B'], { A: hero([G]), B: foe({ rec: { items: [{ e: 'pot.t2.oil-of-slipperiness', q: 1 }] } }) }).start('B').act('item:0').end().start('A').move(6, 0);
    expect(t.evs('check')).toHaveLength(1);
    expect(col(t, 'A')).toBeLessThan(6);
    expect([check(t).ent, ...got(t)]).toEqual(['pot.t2.oil-of-slipperiness', 'DEX', 13, 1]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): an area that a trigger lays for a moment counts, and a success offers the Shift once', () => {
    const boom = rule('boom', { on: [{ at: 'roundEnd', do: [{ op: 'area', at: 'self', shape: { aura: 3 } }, { ...DEX, who: 'area', as: 'ok' }] as Op[] }] });
    const w = (): Table => put(['A..B.....'], { A: hero([G]), B: foe({ rules: [boom] }) }).start('B').end();
    const t = w().dice([20, 2], [20, 9]).round();
    expect([got(t), asked(t, 'Shift 2')]).toEqual([['DEX', 13, 1], 1]);
    const out = put(['A....B...'], { A: hero([G]), B: foe({ rules: [boom] }) }).start('B').end().round();
    expect(out.evs('check')).toEqual([]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): a printed Aura is an Area of Effect (475), and a mere "within 3 inches" is not', () => {
    const w = (area: boolean): Table => put(['A..B.....'], { A: hero([G]), B: foe({ rules: [rule(`dread${area}`, { aura: [{ r: 3, who: 'enemy', ...(area ? { area } : {}), on: [{ at: 'actStart', do: [{ ...DEX, who: 'it' }] as Op[] }] }] })] }) }).start('A');
    expect(got(w(true))).toEqual(['DEX', 13, 1]);
    expect(got(w(false))).toEqual(['DEX', 9, 0]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): one ability of an entry with an Aura that aims at one target gets nothing', () => {
    const both = rule('both', { aura: [{ r: 3, who: 'enemy', area: true, mods: [{ q: 'av', v: 0 }] }], acts: [{ id: 'go', name: 'both', cost: {}, target: FOE, do: [{ ...DEX, who: 'tgt' }] as Op[] }] });
    expect(got(put(['A..B.....'], { A: hero([G]), B: foe({ rules: [both] }) }).start('B').act(go('both'), 'A'))).toEqual(['DEX', 9, 0]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): their own DEX Check to throw something at an area neither escapes nor avoids it', () => {
    const lob = act('lob', [{ t: 'area', shape: { burst: 1 }, range: 24 }], { ...DEX, who: 'self' });
    const t = put(['A........B'], { A: hero([G], { rules: [lob] }), B: foe() }).start('A').act(go('lob'), { at: [9, 0] });
    expect([got(t), asked(t, 'Shift 2')]).toEqual([['DEX', 9, 0], 0]);
    // Caught in their own area, they do avoid it.
    const own = act('own', [{ t: 'area', shape: { burst: 2 }, range: 24 }], { ...DEX, who: 'area' });
    expect(got(put(['A........B'], { A: hero([G], { rules: [own] }), B: foe() }).start('A').act(go('own'), { at: [0, 0] }))).toEqual(['DEX', 13, 1]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): the action that escapes from a zone counts, and a Check of another ability does not', () => {
    const net = (ab: string): string => act(`net${ab}`, [{ t: 'area', shape: { burst: 2 }, range: 24 }], { op: 'zone', at: 'area', until: 'roundEnd', rule: { name: 'Net', acts: [{ id: 'free', name: 'Free', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab }] }] } });
    const w = (ab: string): Table => {
      const t = put(['A........B'], { A: hero([G]), B: foe({ rules: [net(ab)] }) }).start('B').act(go(`net${ab}`), { at: [0, 0] }).end().start('A');
      return t.act(`ability:${ID}net${ab}#act.go.do.0.rule#act.free`);
    };
    expect(got(w('DEX'))).toEqual(['DEX', 13, 1]);
    expect(got(w('STR'))).toEqual(['STR', 9, 0]);
  });
  it('closing itm.gloves-of-legendary-evasion (4855): the Shift after a success goes 2" at most, costs no AP, and may be declined', () => {
    const w = (): Table => put(['...A......B'], { A: hero([G]), B: foe({ rules: [blast()] }) }).start('B').dice([20, 2], [20, 15]);
    const no = w().say('react.dodge').act(go('blast'), { at: [3, 0] });
    expect([col(no, 'A'), asked(no, 'Shift 2'), no.u('A').ap]).toEqual([3, 1, 8]);
    // Both squares of a Shift of 2" away from B are legal, and a third is not.
    const shift = (n: number): Table => {
      const t = w(); t.stop = true; t.act(go('blast'), { at: [3, 0] });
      for (let i = 0; i < 6 && t.ask && t.ask.domain !== 'path'; i++) t.answer((t.ask.options.find((o) => /dodge/i.test(o.id)) ?? t.ask.options.find((o) => o.id === 'yes') ?? t.ask.options[0]).id);
      return t.decide({ n: t.ask!.n, act: { k: 'shift', path: Array.from({ length: n }, (_, i) => [t.sq(2 - i, 0), 'w']) } as never });
    };
    const t = shift(2);
    expect([col(t, 'A'), t.u('A').ap]).toEqual([1, 8]);
    expect(() => shift(3)).toThrow(/more than|far|movement|inches|2"/i);
  });
});

describe('sweep 2', () => {
  const GLOVES = 'itm.gloves-of-legendary-evasion';
  it('sweep 2 itm.gloves-of-legendary-evasion (4855): a Dodge of a cone and of a line gets both bonuses, an ally in the same area none, and the gloves in the bag nothing', () => {
    for (const [n, shape] of [['cone', { cone: 6 }], ['line', { line: [8, 1] }]] as const) {
      const r = act(`sw-${n}`, [{ t: 'area', shape: shape as never, hits: 'enemy' }], { op: 'damage', to: 'area', roll: '6', type: 'fire' });
      const t = put(['B..A....'], { A: hero([GLOVES]), B: foe({ rules: [r] }) }).start('B').say('react.dodge').dice([20, 2], [20, 11]).act(`ability:${r}#act.go`, { dir: 2 });
      const c = check(t);
      expect([c.kind, c.nat, c.parts.find((y: { ent: string }) => y.ent === GLOVES)?.n], n).toEqual(['dodge', 11, 4]);
    }
  });
});
