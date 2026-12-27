import { beforeAll, describe, expect, it } from 'vitest';
import { addObj } from '../../src/scenarios/objects.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { inZone } from '../../src/engine/space.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-3', 'arcane-1', 'monsters-basic'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
/** A plain Hero [STR, DEX, INT, SPI] with these things. Without a class, every Casting Check has Disadvantage (4466). */
const hero = (items: string[] = [], x: X = {}, ab: [number, number, number, number] = [3, 3, 0, 2]): Who => ({ plain: ab, rec: { items: bag(items) }, ...x });
const foe = (x: X = {}, items: string[] = []): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 20, rec: { items: bag(items) }, ...x });
const mon = (m: string, x: X = {}): Who => ({ m, side: 1, ...x });
const S = (n: string, tier = 1): string => `scr.divine.t${tier}.scroll-of-${n}`;
/** The Casting Check: two d20, both 15, and SPI 2 (4463, 4467). */
const OK: [number, number][] = [[20, 15], [20, 15]];
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], a: X = {}): Table =>
  table({ rows, who: { A: hero(items, { ap: 9, ...a }), B: foe(), ...who } }).start('A');
const hp = (t: Table, k: string): number => t.u(k).hp;
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c).sort();
const av = (t: Table, k: string, by = 'B'): number => sum(t.s, 'av', t.id(k), { by: t.id(by) });
const give = (t: Table, k: string, ...c: string[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(k)], x as never, {}); });
const at = (w: number, marks: Record<number, string>): string => Array.from({ length: w }, (_, i) => marks[i] ?? '.').join('');
/** A Hero of A's side who has died, in the current round unless said otherwise. */
const kill = (t: Table, k: string, ago = 0): Table => t.set((s) => { const u = s.units[t.id(k)]; u.hp = 0; u.at = 'dead'; (u.x ??= {}).died = s.round - ago; });
const check = (t: Table, k: string, q: 'checkAdv' | 'checkDis', e: Record<string, unknown> = {}, by?: string): boolean => flag(t.s, q, t.id(k), { ...(by ? { by: t.id(by) } : {}), e, ab: 'SPI' } as never);
/** B attacks, and A may answer with this scroll. */
const struck = (scroll: string, who: Record<string, Who> = {}, rows = ['AB......'], a: X = {}): Table =>
  table({ rows, who: { A: hero([scroll], a), B: foe({}, ['wpn.shortsword']), ...who } }).start('B').say(C.name(scroll));

describe('Tier 1 divine scrolls', () => {
  it('scr.divine.t1.scroll-of-cure-wounds (4562): 2d4 HP to a Hero within 6", with no SPI, and the scroll is gone', () => {
    const t = open([S('cure-wounds')], { C: hero([], { hp: 5 }) }, [at(10, { 0: 'A', 6: 'C', 2: 'B' })]);
    t.dice(...OK, [4, 3], [4, 4]).act('item:0', 'C');
    expect([hp(t, 'C'), t.left, t.u('A').ap, t.u('A').items[0].q]).toEqual([12, 0, 8, 0]);
    expect(open([S('cure-wounds')], { C: hero() }, [at(10, { 0: 'A', 7: 'C', 2: 'B' })]).no('item:0', 'C')).toBeTruthy();
    expect(open([S('cure-wounds')], { C: mon('mon.imp') }, ['A.C.B']).no('item:0', 'C')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-bless (4563): up to 3 Heroes within 6" gain +1 to all Checks until the end of the round, and not only the next', () => {
    const t = open([S('bless')], { C: hero(), D: hero(), E: hero() }, ['A.CDEB..']);
    expect(t.no('item:0', ['A', 'C', 'D', 'E'])).toBeTruthy();
    t.dice(...OK).act('item:0', ['A', 'C', 'D']);
    for (const k of ['A', 'C', 'D']) expect([sum(t.s, 'check', t.id(k), { ab: 'STR' } as never), sum(t.s, 'check', t.id(k), { ab: 'SPI' } as never)]).toEqual([1, 1]);
    expect(sum(t.s, 'check', t.id('E'), { ab: 'STR' } as never)).toBe(0);
    t.free().end().round();
    expect(sum(t.s, 'check', t.id('C'), { ab: 'STR' } as never)).toBe(0);
  });
  it('scr.divine.t1.scroll-of-armour-of-faith (4564): a Reaction when an ally within 6" is chosen for an attack: +2 AV until the end of the round', () => {
    const t = table({ rows: ['ACB.....'], who: { A: hero([S('armour-of-faith')]), C: hero(), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('armour-of-faith')));
    t.dice(...OK, [6, 5]).act('attack:0', 'C');
    expect([lost(t, 'C'), av(t, 'C'), t.u('A').items[0].q]).toEqual([5 + 3 - 2, 2, 0]);
    t.free().end().round();
    expect(av(t, 'C')).toBe(0);
  });
  it('scr.divine.t1.scroll-of-armour-of-faith (4564): not for the reader, who is no ally of their own, nor for an ally farther than 6"', () => {
    const t = struck(S('armour-of-faith'));
    t.dice([6, 5]).act('attack:0', 'A');
    expect([t.u('A').items[0].q, lost(t, 'A')]).toEqual([1, 8]);
    const f = table({ rows: [at(10, { 0: 'A', 7: 'C', 8: 'B' })], who: { A: hero([S('armour-of-faith')]), C: hero(), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('armour-of-faith')));
    f.dice([6, 5]).act('attack:0', 'C');
    expect(f.u('A').items[0].q).toBe(1);
  });
  it('scr.divine.t1.scroll-of-guiding-bolt (4565): 2d6 holy at up to 12", and only the next attack damage roll against them has Advantage', () => {
    const t = open([S('guiding-bolt'), 'wpn.longsword'], {}, ['AB......']);
    t.dice(...OK, [6, 4], [6, 3]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
    expect(flag(t.s, 'defAdv', t.id('B'), { by: t.id('A'), src: { k: 'attack' } } as never)).toBe(true);
    t.dice([10, 2], [10, 7]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7 + 7 + 3, 0]);
    expect(flag(t.s, 'defAdv', t.id('B'), { by: t.id('A'), src: { k: 'attack' } } as never)).toBe(false);
    expect(open([S('guiding-bolt')], {}, [at(14, { 0: 'A', 13: 'B' })]).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): the attacker fails the SPI Check and must choose another target, keeping nothing of the AP', () => {
    const t = struck(S('sanctuary'), { C: hero() }, ['AB......', '.C......']);
    t.dice(...OK, [20, 2], [6, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), lost(t, 'C'), t.u('B').ap, t.left]).toEqual([0, 8, 2, 0]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): a pass lets the attack through, the ward asks again of the next attack, and it ends with the round', () => {
    const t = struck(S('sanctuary'));
    t.dice(...OK, [20, 19], [6, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([8, 0]);
    t.dice([20, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([8, 0]);
    t.free().end().round();
    expect(t.u('A').rules.filter((r) => r.r.startsWith('fx.'))).toEqual([]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): it ends when the warded one attacks', () => {
    const t = table({ rows: ['AB......'], who: { A: hero([S('sanctuary'), 'wpn.dagger']), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('sanctuary')));
    t.dice(...OK, [20, 2]).act('attack:0', 'A');
    t.free().end().start('A').set((s) => { s.units[t.id('A')].ap = 3; });
    t.act('attack:0', 'B');
    expect(t.u('A').rules.filter((r) => r.r.startsWith('fx.'))).toEqual([]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): a Boss keeps the target, and rolls its damage with Disadvantage', () => {
    // SPI 20 passes the Casting Check whatever the die shows but a 1.
    const t = table({ rows: ['AB......', '........', '........', '........'], who: { A: hero([S('sanctuary')], { hp: 200 }, [0, 0, 0, 20]), B: mon('mon.captain-veyr-of-the-forsaken') } }).say(C.name(S('sanctuary'))).start('B');
    const rolls = t.ev.filter((e) => e.t === 'damage.roll').map((e) => JSON.stringify(e));
    expect(t.u('A').items[0].q).toBe(0);
    expect(rolls.length).toBeGreaterThan(0);
    for (const r of rolls) expect(r).toContain('Sanctuary Doubt');
    expect(lost(t, 'A')).toBeGreaterThan(0);
  });
  it('scr.divine.t1.scroll-of-create-water (4567): puts out a fire or fills a vessel within 6", and does nothing else', () => {
    const t = open([S('create-water')], {}, ['A...........']);
    t.run((g) => { addObj(g, { at: t.sq(6, 0), kind: 'other', name: 'Fire', key: 'fire', x: { fire: 1, lit: 1 } }); addObj(g, { at: t.sq(3, 0), kind: 'other', name: 'Barrel', key: 'barrel', x: { vessel: 1 } }); addObj(g, { at: t.sq(8, 0), kind: 'other', name: 'Far', key: 'far', x: { fire: 1 } }); });
    expect(t.no('item:0', {}, { o: [2] } as never)).toBeTruthy();
    const zones = t.s.zones.length;
    t.dice(...OK).act('item:0', {}, { o: [0] } as never);
    expect([t.s.objs[0].x?.fire, t.s.objs[0].x?.lit, t.s.objs[1].x?.full ?? 0, t.s.zones.length]).toEqual([0, 0, 0, zones]);
    const u = open([S('create-water')], {}, ['A...........']);
    u.run((g) => { addObj(g, { at: u.sq(3, 0), kind: 'other', name: 'Barrel', key: 'barrel', x: { vessel: 1 } }); });
    u.dice(...OK).act('item:0', {}, { o: [0] } as never);
    expect(u.s.objs[0].x?.full).toBe(1);
  });
  it('scr.divine.t1.scroll-of-detect-evil-and-good (4568): Undead and Fiends within 12" lose Hidden and Invisible, and nobody else', () => {
    const t = open([S('detect-evil-and-good')], { C: mon('mon.imp'), D: mon('mon.undead-warrior'), E: foe(), F: mon('mon.undead-warrior') }, [at(16, { 0: 'A', 2: 'C', 12: 'D', 4: 'E', 13: 'F', 14: 'B' })]);
    for (const k of ['C', 'D', 'E', 'F']) give(t, k, 'hidden', 'invisible');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'C'), conds(t, 'D')]).toEqual([[], []]);
    expect([conds(t, 'E'), conds(t, 'F')].map((c) => c.includes('invisible'))).toEqual([true, true]);
  });
  it('scr.divine.t1.scroll-of-healing-word (4569): declared before the damage dice, and 1d4 HP comes back after the attack resolves', () => {
    const t = table({ rows: ['ACB.....'], who: { A: hero([S('healing-word')]), C: hero([], { hp: 15 }), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('healing-word')));
    t.dice([6, 5], ...OK, [4, 3]).act('attack:0', 'C');
    expect([hp(t, 'C'), t.left, t.u('A').items[0].q]).toEqual([15 - 8 + 3, 0, 0]);
  });
  it('scr.divine.t1.scroll-of-healing-word (4569): the scroll is kept when nothing was lost, and a Hero farther than 10" is out of reach', () => {
    const t = table({ rows: ['ACB.....'], who: { A: hero([S('healing-word')]), C: hero([], { av: 30 }), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('healing-word')));
    t.dice([6, 5]).act('attack:0', 'C');
    expect([t.u('A').items[0].q, t.left]).toEqual([1, 0]);
    const f = table({ rows: [at(14, { 0: 'A', 11: 'C', 12: 'B' })], who: { A: hero([S('healing-word')]), C: hero(), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('healing-word')));
    f.dice([6, 5]).act('attack:0', 'C');
    expect(f.u('A').items[0].q).toBe(1);
  });
  it('scr.divine.t1.scroll-of-protection-from-evil (4570): Undead and Fiends roll damage against them with Disadvantage, and their effects are resisted with Advantage', () => {
    const t = open([S('protection-from-evil')], { C: hero(), D: mon('mon.undead-warrior') }, ['AC.B...D']);
    t.dice(...OK).act('item:0', 'C');
    expect([flag(t.s, 'defDis', t.id('C'), { by: t.id('D'), src: { k: 'attack' } } as never), flag(t.s, 'defDis', t.id('C'), { by: t.id('B'), src: { k: 'attack' } } as never)]).toEqual([true, false]);
    for (const r of ['power', 'ability', 'frightened', 'prone']) expect(check(t, 'C', 'checkAdv', { resists: [r] }, 'D'), r).toBe(true);
    expect([check(t, 'C', 'checkAdv', { resists: ['move'] }, 'D'), check(t, 'C', 'checkAdv', { resists: ['power'] }, 'B')]).toEqual([false, false]);
    t.free().end().round();
    expect(check(t, 'C', 'checkAdv', { resists: ['power'] }, 'D')).toBe(false);
  });
  it('scr.divine.t1.scroll-of-bane (4571): up to 3 enemies within 10" suffer -2 on their next Check alone', () => {
    const t = open([S('bane')], { C: foe(), D: foe(), E: foe() }, [at(14, { 0: 'A', 2: 'B', 3: 'C', 10: 'D', 11: 'E' })]);
    expect(t.no('item:0', 'E')).toBeTruthy();
    t.dice(...OK).act('item:0', ['B', 'C', 'D']);
    for (const k of ['B', 'C', 'D']) expect(sum(t.s, 'check', t.id(k), { ab: 'SPI' } as never)).toBe(-2);
    t.free().end().round();
    expect(sum(t.s, 'check', t.id('B'), { ab: 'SPI' } as never)).toBe(0);
  });
  it('scr.divine.t1.scroll-of-divine-favour (4572): the held weapon deals 1d4 holy more, and 1d4 more against a Fiend (Sacred), for the round', () => {
    const t = open([S('divine-favour'), 'wpn.longsword'], {}, ['AB......']);
    t.dice(...OK).act('item:0');
    t.dice([10, 5], [4, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5 + 3 + 3, 0]);
    const f = open([S('divine-favour'), 'wpn.longsword'], { B: mon('mon.gelid-fiend') }, ['AB......', '........']);
    f.dice(...OK).act('item:0');
    f.dice([10, 8], [4, 3], [4, 2]).act('attack:0', 'B');
    expect(f.left).toBe(0);
    expect(open([S('divine-favour')], {}, ['AB......'], {}).no('item:0')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-lesser-restoration (4573): removes one negative condition from a Hero within 6"', () => {
    const t = open([S('lesser-restoration')], { C: hero() }, ['A.....C.B']);
    give(t, 'C', 'weakened', 'slowed');
    t.dice(...OK).say('weakened', 'Weakened').act('item:0', 'C');
    expect(conds(t, 'C')).toHaveLength(1);
    expect(open([S('lesser-restoration')], { C: hero() }, ['A......CB']).no('item:0', 'C')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-inflict-wounds (4574): 2d4 necrotic at up to 6"', () => {
    const t = open([S('inflict-wounds')], {}, ['A.....B']);
    t.dice(...OK, [4, 3], [4, 2]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    expect(open([S('inflict-wounds')], {}, ['A......B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-spiritual-weapon (4575): 1d6 + SPI holy to one combatant within 6"', () => {
    const t = open([S('spiritual-weapon')], {}, ['A.....B']);
    t.dice(...OK, [6, 4]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left, t.s.units.length]).toEqual([6, 0, 2]);
    expect(open([S('spiritual-weapon')], {}, ['A......B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-calm-emotions (4576): all Heroes within 8" end Frightened and cannot become it until the end of the round', () => {
    const t = open([S('calm-emotions')], { C: hero(), D: hero(), E: foe({ rec: { items: [] } }), M: mon('mon.ghoul') }, [at(14, { 0: 'A', 8: 'C', 9: 'D', 2: 'M', 12: 'B', 13: 'E' })]);
    give(t, 'C', 'frightened'); give(t, 'D', 'frightened'); give(t, 'M', 'weakened');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'C'), conds(t, 'D')]).toEqual([[], ['frightened']]);
    give(t, 'C', 'frightened'); give(t, 'A', 'frightened');
    expect([conds(t, 'C'), conds(t, 'A')]).toEqual([[], []]);
    t.free().end().round();
    give(t, 'C', 'frightened');
    expect(conds(t, 'C')).toEqual(['frightened']);
  });
  it('scr.divine.t1.scroll-of-command (4577): a failed SPI Check is Slid up to 3" where the reader likes, and may stop short', () => {
    const t = open([S('command')], {}, ['A.B.......']);
    t.dice(...OK, [20, 2]).say('East, 3"').act('item:0', 'B');
    expect(t.u('B').sq).toBe(t.sq(5, 0));
    const u = open([S('command')], {}, ['A.B.......']);
    u.dice(...OK, [20, 19]).act('item:0', 'B');
    expect([u.u('B').sq, u.left]).toEqual([u.sq(2, 0), 0]);
    expect(open([S('command')], {}, ['A......B']).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-holy-light (4578): a Light Source with Aura 4" on the reader, which goes along, until the end of the round', () => {
    const t = open([S('holy-light')], {}, ['A.....B...']);
    t.dice(...OK).act('item:0');
    expect(t.s.zones).toEqual([expect.objectContaining({ name: 'Holy Light', light: true })]);
    expect(inZone(t.s, t.u('B'), t.s.zones[0])).toBe(false);
    t.move(3, 0);
    expect(inZone(t.s, t.u('B'), t.s.zones[0])).toBe(true);
    t.free().end().round();
    expect(t.s.zones).toEqual([]);
  });
  it('scr.divine.t1.scroll-of-silence (4579): no Power can be cast in the 4" square until the round ends, but a scroll can be read (R-101)', () => {
    const who = { B: foe({ rec: { powers: ['pow.arcane.arcane-dart'], items: bag([S('inflict-wounds')]) }, nrg: 9 }), C: foe({ rec: { powers: ['pow.arcane.arcane-dart'] }, nrg: 9 }) };
    const t = open([S('silence')], who, ['A.....B.....C', '.............', '.............']);
    t.dice(...OK).act('item:0', { at: [6, 0] } as never);
    t.free().end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBeTruthy();
    expect(t.no('item:0', 'A')).toBeNull();
    t.end().start('C');
    expect(t.no('power:pow.arcane.arcane-dart', 'A')).toBeNull();
    t.end().round();
    expect(t.s.zones).toEqual([]);
  });
  it('scr.divine.t1.scroll-of-aid (4580): up to 3 Heroes within 6" gain 5 Temporary HP and +1 AV until the end of the round', () => {
    const t = open([S('aid')], { C: hero(), D: hero(), E: hero() }, ['A.CDEB..']);
    expect(t.no('item:0', ['A', 'C', 'D', 'E'])).toBeTruthy();
    t.dice(...OK).act('item:0', ['A', 'C', 'D']);
    for (const k of ['A', 'C', 'D']) expect([t.u(k).thp, av(t, k)]).toEqual([5, 1]);
    expect([t.u('E').thp, av(t, 'E')]).toEqual([0, 0]);
    t.free().end().round();
    expect([t.u('C').thp, av(t, 'C')]).toEqual([0, 0]);
  });
  it('scr.divine.t1.scroll-of-turn-undead (4581): each Undead within 6" suffers 1d6 holy, and a failure pushes them 6" and stops their Reactions', () => {
    const t = open([S('turn-undead')], { U: mon('mon.undead-warrior'), V: mon('mon.undead-warrior'), B: foe() }, [at(20, { 0: 'A', 2: 'U' }), at(20, { 1: 'B' }), at(20, { 7: 'V' })]);
    t.dice(...OK, [6, 2]).act('item:0');
    expect([lost(t, 'U'), lost(t, 'V'), lost(t, 'B'), t.u('U').sq, t.left]).toEqual([2, 0, 0, t.sq(8, 0), 0]);
    expect(flag(t.s, 'noReact', t.id('U'))).toBe(true);
    t.free().end().round();
    expect(flag(t.s, 'noReact', t.id('U'))).toBe(false);
  });
});

describe('Tier 2 divine scrolls', () => {
  it('scr.divine.t2.scroll-of-revivify (4587): an ally who died this round returns Prone with 1 HP and 2 Wounds, at any distance (R-113)', () => {
    const t = open([S('revivify', 2)], { C: hero() }, [at(30, { 0: 'A', 2: 'B', 29: 'C' })]);
    kill(t, 'C');
    t.dice(...OK).act('item:0', 'C');
    expect([t.u('C').at, hp(t, 'C'), t.u('C').wounds, conds(t, 'C').includes('prone')]).toEqual(['in', 1, 2, true]);
  });
  it('scr.divine.t2.scroll-of-revivify (4587): not one who died in an earlier round, a living Hero, or an enemy', () => {
    const t = open([S('revivify', 2)], { C: hero(), D: hero() }, ['A.BCD']);
    t.set((s) => { s.round = 2; });
    kill(t, 'C', 1); kill(t, 'B');
    expect([t.no('item:0', 'C'), t.no('item:0', 'B'), t.no('item:0', 'D')].every(Boolean)).toBe(true);
  });
  it('scr.divine.t2.scroll-of-spiritual-guardians (4588): 2d6 holy the first time each enemy enters the square, once', () => {
    const t = open([S('spiritual-guardians', 2)], { B: foe(), C: hero() }, ['A......C..B...', '..............']);
    t.dice(...OK).act('item:0', { at: [5, 0] } as never);
    t.free().end().start('C').dice().move(5, 0);
    expect(lost(t, 'C')).toBe(0);
    t.end().start('B').dice([6, 3], [6, 4]).move(6, 0);
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
    t.dice().move(8, 0);
    t.move(6, 0);
    expect(lost(t, 'B')).toBe(7);
  });
  it('scr.divine.t2.scroll-of-mass-healing-word (4589): up to 3 Heroes within 6" regain 2d4 HP', () => {
    const t = open([S('mass-healing-word', 2)], { C: hero([], { hp: 2 }), D: hero([], { hp: 3 }), E: hero([], { hp: 4 }) }, ['A.CDEB..'], { hp: 1 });
    expect(t.no('item:0', ['A', 'C', 'D', 'E'])).toBeTruthy();
    t.dice(...OK, [4, 3], [4, 2]).act('item:0', ['A', 'C', 'D']);
    expect([hp(t, 'A'), hp(t, 'C'), hp(t, 'D'), hp(t, 'E'), t.left]).toEqual([6, 7, 8, 4, 0]);
  });
  it('scr.divine.t2.scroll-of-flame-strike (4590): 2d6 holy to all enemies in a 2" square, and no ally', () => {
    const t = open([S('flame-strike', 2)], { B: foe(), C: hero() }, ['A...BC..', '........']);
    t.dice(...OK, [6, 4], [6, 5]).act('item:0', { at: [4, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([9, 0, 0]);
  });
  it('scr.divine.t2.scroll-of-beacon-of-hope (4591): all allies within 6" have Advantage on all Checks for the round, not the reader', () => {
    const t = open([S('beacon-of-hope', 2)], { C: hero(), D: hero() }, [at(12, { 0: 'A', 6: 'C', 7: 'D', 9: 'B' })]);
    t.dice(...OK).act('item:0');
    expect(['A', 'C', 'D', 'B'].map((k) => check(t, k, 'checkAdv'))).toEqual([false, true, false, false]);
    t.free().end().round();
    expect(check(t, 'C', 'checkAdv')).toBe(false);
  });
  it('scr.divine.t2.scroll-of-holy-smite (4592): the next melee attack deals holy instead, and 2d8 holy more, once', () => {
    const t = open([S('holy-smite', 2), 'wpn.longsword'], { B: foe({ av: 0, hp: 60 }) }, ['AB......']);
    t.dice(...OK).act('item:0');
    t.dice([10, 5], [8, 4], [8, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5 + 3 + 7, 0]);
    expect((t.evs('damage')[0] as never as { type?: string }).type ?? JSON.stringify(t.evs('damage')[0])).toMatch(/holy/);
    t.dice([10, 5], [10, 9]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([15 + 8, 0]);
  });
  it('scr.divine.t2.scroll-of-divine-shield (4593): you or an adjacent Hero, chosen for an attack, gains +4 AV for the round', () => {
    const t = struck(S('divine-shield', 2));
    t.dice(...OK, [6, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), av(t, 'A')]).toEqual([4, 4]);
    const u = table({ rows: ['AC......', '.B......'], who: { A: hero([S('divine-shield', 2)]), C: hero(), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('divine-shield', 2)));
    u.dice(...OK, [6, 5]).act('attack:0', 'C');
    expect([lost(u, 'C'), av(u, 'C')]).toEqual([4, 4]);
    const f = table({ rows: ['A.CB....'], who: { A: hero([S('divine-shield', 2)]), C: hero(), B: foe({}, ['wpn.shortsword']) } }).start('B').say(C.name(S('divine-shield', 2)));
    f.dice([6, 5]).act('attack:0', 'C');
    expect(f.u('A').items[0].q).toBe(1);
  });
  it('scr.divine.t2.scroll-of-zone-of-truth (4594): nobody in the square can become Hidden or Invisible, and a disguise there ends at once', () => {
    const t = open([S('zone-of-truth', 2)], { B: foe(), C: foe() }, [at(24, { 0: 'A', 6: 'B', 22: 'C' })]);
    // 4594: "Effects from Powers, scrolls, or special items that disguise a combatant", so no potion.
    const mask = 'itm.mask#scroll-3.mask';
    C.addRule(mask, 'itm.mask', { name: 'Mask', tags: ['disguise'] });
    t.run((g) => { for (const k of ['B', 'C']) attach(g, g.s.units[t.id(k)], mask, t.id(k), { t: 'roundEnd', r: g.s.round }); });
    t.dice(...OK).act('item:0', { at: [6, 0] } as never);
    expect([t.u('B').rules.length, t.u('C').rules.length]).toEqual([0, 1]);
    give(t, 'B', 'hidden', 'invisible'); give(t, 'C', 'invisible');
    expect([conds(t, 'B'), conds(t, 'C')]).toEqual([[], ['invisible']]);
    t.free().end().round();
    give(t, 'B', 'invisible');
    expect(conds(t, 'B')).toEqual(['invisible']);
  });
  it('scr.divine.t2.scroll-of-dispel-evil-and-good (4595): ends one curse within 10", and may end Frightened caused by an Undead enemy', () => {
    const t = open([S('dispel-evil-and-good', 2)], { C: hero(), D: hero(), U: mon('mon.undead-warrior') }, [at(16, { 0: 'A', 2: 'C', 3: 'D', 5: 'U', 14: 'B' })]);
    give(t, 'C', 'cursed');
    t.run((g) => { addCond(g, g.s.units[t.id('D')], 'frightened', { by: t.id('U') }); });
    t.dice(...OK).act('item:0', {}, 'D');
    expect([conds(t, 'C'), conds(t, 'D')]).toEqual([[], []]);
    const u = open([S('dispel-evil-and-good', 2)], { D: hero() }, ['A.D.B']);
    u.run((g) => { addCond(g, g.s.units[u.id('D')], 'frightened', { by: u.id('B') }); });
    u.dice(...OK).act('item:0', {}, 'D');
    expect(conds(u, 'D')).toEqual(['frightened']);
  });
  it('scr.divine.t2.scroll-of-life-transference (4596): lose up to 5 HP, past AV and Temporary HP, and one Hero within 6" regains twice that', () => {
    const t = open([S('life-transference', 2)], { C: hero([], { hp: 1 }) }, ['A.....C.B'], { av: 9, hp: 20 });
    t.set((s) => { s.units[t.id('A')].thp = 4; });
    t.dice(...OK).say('Lose 4 HP').act('item:0', 'C');
    expect([hp(t, 'A'), t.u('A').thp, hp(t, 'C')]).toEqual([16, 4, 9]);
    const u = open([S('life-transference', 2)], { C: hero([], { hp: 1 }) }, ['A.C.B'], { hp: 3 });
    u.dice(...OK, [20, 15]).say('Lose 5 HP').act('item:0', 'C');
    // Only the 3 HP that there were to lose are doubled.
    expect(hp(u, 'C')).toBe(7);
  });
  it('scr.divine.t2.scroll-of-death-ward (4597): the first blow of the round that would take them to 0 HP leaves 1, and the second does not', () => {
    const t = open([S('death-ward', 2)], { B: foe({}, ['wpn.shortsword']) }, ['AB......'], { hp: 4 });
    t.dice(...OK).act('item:0');
    t.free().end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect([hp(t, 'A'), t.left]).toEqual([1, 0]);
    expect(t.u('A').wounds).toBe(0);
    t.free().act('attack:0', 'A').act('attack:0', 'A');
    expect(t.u('A').wounds).toBeGreaterThan(0);
  });
  it('scr.divine.t2.scroll-of-guardian-of-faith (4598): a Guardian Summon with the printed profile within 6"', () => {
    const t = open([S('guardian-of-faith', 2)], {}, ['A......B', '........']);
    t.dice(...OK).say('1,0').act('item:0');
    const g = t.s.units.at(-1)!;
    expect([g.name, g.hpMax, g.av, g.side, g.sz]).toEqual(['Guardian Summon', 10, 3, t.u('A').side, 1]);
  });
  it('scr.divine.t2.scroll-of-sanctuary-aura (4599): the reader and allies within 4" gain +3 AV, and enemies farther than 4" cannot choose them until they attack', () => {
    const t = open([S('sanctuary-aura', 2)], { C: hero(['wpn.dagger']), D: hero(), B: foe({}, ['wpn.shortbow']), E: foe({}, ['wpn.shortsword']) }, [at(14, { 0: 'A', 4: 'C', 5: 'D', 12: 'B', 3: 'E' })]);
    t.dice(...OK).act('item:0');
    expect(['A', 'C', 'D'].map((k) => av(t, k))).toEqual([3, 3, 0]);
    t.free().end().start('B');
    expect([t.no('attack:0', 'C'), t.no('attack:0', 'D')].map(Boolean)).toEqual([true, false]);
    t.end().start('E');
    expect(t.no('attack:0', 'C')).toBeNull();
    t.end().start('C').act('attack:0', 'E');
    t.end().start('B');
    expect([t.no('attack:0', 'C'), av(t, 'C')]).toEqual([null, 3]);
  });
  it('scr.divine.t2.scroll-of-searing-radiance (4600): a Line 4" of 2d6 holy, 4d6 against Undead', () => {
    const t = open([S('searing-radiance', 2)], { C: mon('mon.undead-sentinel'), B: foe(), D: foe() }, ['ABC..D..']);
    t.dice(...OK, [6, 1], [6, 2], [6, 3], [6, 3], [6, 3], [6, 3]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), t.left]).toEqual([3, 12, 0, 0]);
  });
  it('scr.divine.t2.scroll-of-cleansing-light (4601): removes all negative conditions from all Heroes within 6"', () => {
    const t = open([S('cleansing-light', 2)], { C: hero(), D: hero() }, [at(12, { 0: 'A', 6: 'C', 7: 'D', 9: 'B' })]);
    give(t, 'C', 'weakened', 'slowed', 'prone'); give(t, 'D', 'weakened'); give(t, 'A', 'poisoned'); give(t, 'B', 'weakened');
    t.dice(...OK).act('item:0');
    expect(['A', 'C', 'D', 'B'].map((k) => conds(t, k).length)).toEqual([0, 0, 1, 1]);
  });
  it('scr.divine.t2.scroll-of-planar-ally (4602): a Celestial Summon with the printed profile', () => {
    const t = open([S('planar-ally', 2)], {}, ['A......B', '........']);
    t.dice(...OK).say('1,0').act('item:0');
    const g = t.s.units.at(-1)!;
    expect([g.name, g.hpMax, g.av, g.side]).toEqual(['Celestial Summon', 14, 4, t.u('A').side]);
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): Undead inside suffer 2d6 holy and are slid out, and cannot come back in; others stay', () => {
    const t = open([S('magic-circle', 2)], { U: mon('mon.undead-sentinel'), B: foe() }, [at(14, { 0: 'A', 5: 'U', 6: 'B' }), '..............', '..............', '..............']);
    t.dice(...OK, [6, 4], [6, 5]).act('item:0', { at: [5, 1] } as never);
    const z = t.s.zones.find((x) => x.name === 'Magic Circle')!;
    expect(z).toBeTruthy();
    expect([lost(t, 'U'), lost(t, 'B'), t.u('B').sq, t.left]).toEqual([9, 0, t.sq(6, 0), 0]);
    expect(t.u('U').sq).not.toBe(t.sq(5, 0));
    t.free().end().start('U');
    const x = t.u('U').sq % t.s.map.w;
    expect(legal.path(t.s, t.id('U'), 'walk', t.sq(5, 0))).toBeNull();
    expect(x < 4 || x > 7 || t.u('U').sq >= t.sq(0, 3)).toBe(true);
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): forced movement cannot bring a Fiend in either, while it can bring anybody else', () => {
    // The square covers columns 4 to 7. On the bottom row, so that no way south is offered to the Slide of 3".
    const go = (who: Who, from: number): number => {
      const t = table({ rows: [...Array.from({ length: 11 }, () => at(14, {})), at(14, { 0: 'A', [from]: 'U', 13: 'C' })], who: { A: hero([S('magic-circle', 2)]), C: hero([S('command')]), U: who } }).start('A');
      t.dice(...OK).act('item:0', { at: [5, 10] } as never);
      t.end().start('C').dice(...OK, ...(who.m ? [] : [[20, 2] as [number, number]])).say('West, 3"').act('item:0', 'U');
      return t.u('U').sq % t.s.map.w;
    };
    expect([go(foe(), 9), go(foe(), 10)]).toEqual([6, 7]);
    // Whether the first square inside is in the middle of the way, or its last.
    expect([go(mon('mon.imp'), 9), go(mon('mon.imp'), 10)]).toEqual([8, 8]);
  });
  it('scr.divine.t2.scroll-of-sanctified-strike (4604): the next melee attack alone deals holy damage, with nothing added', () => {
    const t = open([S('sanctified-strike', 2), 'wpn.longsword'], { B: foe({ hp: 40 }) }, ['AB......']);
    t.dice(...OK).act('item:0');
    t.dice([10, 5]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
    expect(JSON.stringify(t.evs('damage')[0])).toMatch(/holy/);
    t.dice([10, 5], [10, 9]).act('attack:0', 'B');
    expect(JSON.stringify(t.evs('damage')[1])).toMatch(/slashing/);
  });
  it('scr.divine.t2.scroll-of-find-hazards (4605): reveals the hazards within 6", and may Interact with one of them from there', () => {
    const t = open([S('find-hazards', 2)], {}, [at(14, { 0: 'A', 12: 'B' })]);
    const lever = 'sec.scroll-3#lever';
    C.addRule(lever, 'sec.scroll-3', { name: 'Trap', acts: [{ id: 'disarm', name: 'Disarm', cost: { ap: 1 }, do: [{ op: 'object', how: 'set', of: 'obj', x: { disarmed: 1 } }] }] });
    t.run((g) => { for (const [x, key] of [[5, 'near'], [8, 'far']] as const) { const o = addObj(g, { at: t.sq(x, 0), kind: 'trap', name: key, key, secret: 'pit', known: [] } as never); o.acts = [`${lever}#act.disarm`]; } });
    expect(t.no('item:0', {}, { o: [1] } as never)).toBeTruthy();
    t.dice(...OK).act('item:0', {}, { o: [0] } as never);
    expect(t.s.objs.map((o) => [o.known === undefined, o.x?.disarmed ?? 0])).toEqual([[true, 1], [false, 0]]);
    expect(t.u('A').ap).toBe(8);
    const u = open([S('find-hazards', 2)]);
    expect(u.no('item:0')).toBeNull();
  });
  it('scr.divine.t2.scroll-of-greater-turn-undead (4606): 2d6 holy to each Undead within 8", and a failure pushes 8" and Frightens', () => {
    const t = open([S('greater-turn-undead', 2)], { U: mon('mon.undead-sentinel'), V: mon('mon.undead-sentinel'), B: foe() }, [at(24, { 0: 'A', 2: 'U' }), at(24, { 1: 'B' }), at(24, { 9: 'V' })]);
    t.dice(...OK, [6, 4], [6, 3]).act('item:0');
    expect([lost(t, 'U'), lost(t, 'V'), lost(t, 'B'), t.u('U').sq, t.left]).toEqual([7, 0, 0, t.sq(10, 0), 0]);
  });
});

describe('Tier 3 divine scrolls', () => {
  it('scr.divine.t3.scroll-of-heal (4612): a Hero within 6" goes to full HP and loses all negative conditions', () => {
    const t = open([S('heal', 3)], { C: hero([], { hp: 1 }) }, ['A.....C.B']);
    give(t, 'C', 'weakened', 'slowed', 'poisoned');
    t.dice(...OK).act('item:0', 'C');
    expect([hp(t, 'C'), conds(t, 'C'), t.left]).toEqual([t.u('C').hpMax, [], 0]);
    expect(open([S('heal', 3)], { C: hero() }, ['A......CB']).no('item:0', 'C')).toBeTruthy();
  });
  it('scr.divine.t3.scroll-of-supreme-flame-strike (4613): 7d6 holy to all enemies in a 4" square', () => {
    const t = open([S('supreme-flame-strike', 3)], { B: foe({ hp: 60 }), C: hero() }, ['A...B.C..', '.........']);
    t.dice(...OK, ...Array.from({ length: 7 }, () => [6, 4] as [number, number])).act('item:0', { at: [5, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([28, 0, 0]);
  });
  it('scr.divine.t3.scroll-of-resurrection (4614): an ally who died in any round returns with half their maximum HP, rounded down, and 1 Wound', () => {
    const t = open([S('resurrection', 3)], { C: hero() }, ['A.BC']);
    t.set((s) => { s.round = 3; s.units[t.id('C')].hpMax = 21; });
    kill(t, 'C', 2);
    t.dice(...OK).act('item:0', 'C');
    expect([hp(t, 'C'), t.u('C').wounds, conds(t, 'C').includes('prone')]).toEqual([10, 1, true]);
  });
  it('scr.divine.t3.scroll-of-mass-sanctuary (4615): +3 AV to the reader and allies within 6", and no enemy farther than 6" can choose them until they cast', () => {
    const t = open([S('mass-sanctuary', 3)], { C: hero([], { rec: { powers: ['pow.arcane.arcane-dart'] }, nrg: 9 }), D: hero(), B: foe({}, ['wpn.shortbow']), E: foe({}, ['wpn.shortsword']) }, [at(16, { 0: 'A', 6: 'C', 7: 'D', 14: 'B', 5: 'E' })]);
    t.dice(...OK).act('item:0');
    expect(['A', 'C', 'D'].map((k) => av(t, k))).toEqual([3, 3, 0]);
    t.free().end().start('B');
    expect([t.no('attack:0', 'C'), t.no('attack:0', 'D')].map(Boolean)).toEqual([true, false]);
    t.end().start('C').act('power:pow.arcane.arcane-dart', 'E');
    t.end().start('B');
    expect([t.no('attack:0', 'C'), av(t, 'C')]).toEqual([null, 3]);
  });
  it('scr.divine.t3.scroll-of-mass-cure-wounds (4616): all allied Heroes within 6" regain 4d6 HP', () => {
    const t = open([S('mass-cure-wounds', 3)], { C: hero([], { hp: 1 }), D: hero([], { hp: 1 }), B: foe({ hp: 1 }) }, [at(12, { 0: 'A', 6: 'C', 7: 'D', 2: 'B' })], { hp: 2 });
    t.dice(...OK, [6, 1], [6, 2], [6, 3], [6, 4]).act('item:0');
    // "All Heroes" are the reader and allied Heroes (D-438, owner).
    expect([hp(t, 'A'), hp(t, 'C'), hp(t, 'D'), hp(t, 'B'), t.left]).toEqual([12, 11, 1, 1, 0]);
  });
  it('scr.divine.t3.scroll-of-divine-retribution (4617): the next enemy damage this round is 0 and its source suffers 4d6 holy; the one after is not', () => {
    const t = open([S('divine-retribution', 3)], { B: foe({ hp: 40 }, ['wpn.shortsword']) }, ['AB......'], { hp: 20 });
    t.dice(...OK).act('item:0');
    t.free().end().start('B').dice([6, 5], [6, 1], [6, 2], [6, 3], [6, 4]).act('attack:0', 'A');
    expect([lost(t, 'B'), hp(t, 'A'), t.left]).toEqual([10, 20, 0]);
    t.dice([6, 5], [6, 6]).act('attack:0', 'A');
    expect([lost(t, 'B'), hp(t, 'A'), t.left]).toEqual([10, 12, 0]);
  });
  it('scr.divine.t3.scroll-of-divine-retribution (4617): a blow that AV stops whole is no damage suffered, and does not use it up', () => {
    const t = open([S('divine-retribution', 3)], { B: foe({ hp: 40 }, ['wpn.shortsword']) }, ['AB......'], { hp: 20, av: 7 });
    t.dice(...OK).act('item:0');
    t.free().end().start('B').dice([6, 2]).act('attack:0', 'A');
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
    t.dice([6, 5], [6, 5], [6, 1], [6, 1], [6, 1], [6, 1]).act('attack:0', 'A');
    expect([lost(t, 'B'), hp(t, 'A'), t.left]).toEqual([4, 20, 0]);
  });
  it('scr.divine.t3.scroll-of-sunbeam (4618): everybody on a Line 12" suffers 4d6 holy and becomes Blinded', () => {
    const t = open([S('sunbeam', 3)], { B: foe({ hp: 40 }), C: hero([], { hp: 40 }), D: foe({ hp: 40 }) }, [at(16, { 0: 'A', 2: 'B', 12: 'C', 13: 'D' })]);
    t.dice(...OK, [6, 1], [6, 2], [6, 3], [6, 4]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), conds(t, 'B'), conds(t, 'C'), conds(t, 'D')]).toEqual([10, 10, 0, ['blinded'], ['blinded'], []]);
  });
  it('scr.divine.t3.scroll-of-holy-aura (4619): allies within 6" gain +4 AV, Advantage on Checks, and Immunity to Frightened for the round', () => {
    const t = open([S('holy-aura', 3)], { C: hero(), D: hero() }, [at(12, { 0: 'A', 6: 'C', 7: 'D', 9: 'B' })]);
    t.dice(...OK).act('item:0');
    expect(['A', 'C', 'D'].map((k) => [av(t, k), check(t, k, 'checkAdv')])).toEqual([[0, false], [4, true], [0, false]]);
    give(t, 'C', 'frightened'); give(t, 'D', 'frightened');
    expect([conds(t, 'C'), conds(t, 'D')]).toEqual([[], ['frightened']]);
    t.free().end().round();
    expect([av(t, 'C'), check(t, 'C', 'checkAdv')]).toEqual([0, false]);
  });
  it('scr.divine.t3.scroll-of-destruction (4620): 8d6 necrotic at up to 8"', () => {
    const t = open([S('destruction', 3)], { B: foe({ hp: 60 }) }, [at(10, { 0: 'A', 8: 'B' })]);
    t.dice(...OK, ...Array.from({ length: 8 }, () => [6, 3] as [number, number])).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([24, 0]);
    expect(open([S('destruction', 3)], {}, [at(10, { 0: 'A', 9: 'B' })]).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t3.scroll-of-mass-revivify (4621): every allied Hero who died this round returns with 1 HP and 2 Wounds, and no other', () => {
    const t = open([S('mass-revivify', 3)], { C: hero(), D: hero(), E: hero(), F: foe() }, ['A.BCDEF']);
    t.set((s) => { s.round = 2; });
    kill(t, 'C'); kill(t, 'D'); kill(t, 'E', 1); kill(t, 'F');
    t.dice(...OK).act('item:0');
    expect(['C', 'D', 'E', 'F'].map((k) => [t.u(k).at, hp(t, k)])).toEqual([['in', 1], ['in', 1], ['dead', 0], ['dead', 0]]);
    expect([t.u('C').wounds, t.u('D').wounds]).toEqual([2, 2]);
  });
  it('scr.divine.t3.scroll-of-greater-guardian-of-faith (4622): a Greater Guardian Summon with the printed profile', () => {
    const t = open([S('greater-guardian-of-faith', 3)], {}, ['A......B', '........']);
    t.dice(...OK).say('1,0').act('item:0');
    const g = t.s.units.at(-1)!;
    expect([g.name, g.hpMax, g.av, g.side]).toEqual(['Greater Guardian Summon', 20, 5, t.u('A').side]);
  });
  it('scr.divine.t3.scroll-of-pillar-of-light (4623): 5d6 holy to enemies in a 2" square within 24"', () => {
    const t = open([S('pillar-of-light', 3)], { B: foe({ hp: 40 }), C: hero() }, [at(30, { 0: 'A', 24: 'B', 25: 'C' }), at(30, {})]);
    t.dice(...OK, ...Array.from({ length: 5 }, () => [6, 2] as [number, number])).act('item:0', { at: [24, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([10, 0, 0]);
    expect(open([S('pillar-of-light', 3)], {}, [at(30, { 0: 'A', 2: 'B' })]).no('item:0', { at: [27, 0] } as never)).toBeTruthy();
  });
  it('scr.divine.t3.scroll-of-avatar (4624): +4 AV, melee reach 3", and +2 AP, until the end of the round', () => {
    const t = open([S('avatar', 3), 'wpn.longsword'], {}, ['A..B....'], { ap: 3 });
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:0');
    expect([t.u('A').ap, av(t, 'A')]).toEqual([4, 4]);
    expect(t.no('attack:0', 'B')).toBeNull();
    t.free().end().round();
    expect([av(t, 'A'), t.u('A').ap]).toEqual([0, 3]);
    expect(t.start('A').no('attack:0', 'B')).toBeTruthy();
  });
  it('scr.divine.t3.scroll-of-spirit-host (4625): up to two Spirit Summons with the printed profile', () => {
    const t = open([S('spirit-host', 3)], {}, ['A......B', '........']);
    t.dice(...OK).say('1,0', '1,1').act('item:0');
    const l = t.s.units.filter((u) => u.name.startsWith('Spirit Summon'));
    expect(l.map((u) => [u.hpMax, u.av])).toEqual([[6, 2], [6, 2]]);
    const u = open([S('spirit-host', 3)], {}, ['A......B', '........']);
    u.dice(...OK).say('1,0').act('item:0', { opts: ['one'] });
    expect(u.s.units.filter((x) => x.name.startsWith('Spirit Summon'))).toHaveLength(1);
  });
  it('scr.divine.t3.scroll-of-divine-word (4626): up to 3 Monsters of 6 HP or less drop, and other Undead, Fiends, and Cursed in range suffer 2d8 holy and are Frightened', () => {
    const t = open([S('divine-word', 3)], { M: mon('mon.undead-warrior'), N: mon('mon.imp', { hp: 9 }), C: foe(), D: foe() }, [at(16, { 0: 'A', 2: 'M', 3: 'N', 4: 'C', 5: 'D', 12: 'B' }), at(16, {})]);
    give(t, 'C', 'cursed');
    expect(t.no('item:0', {}, 'N')).toBeTruthy();
    expect(t.no('item:0', {}, 'D')).toBeTruthy();
    t.dice(...OK, [8, 3], [8, 4]).act('item:0', {}, 'M');
    expect([hp(t, 'M'), lost(t, 'N'), lost(t, 'C'), lost(t, 'D'), conds(t, 'C'), conds(t, 'D'), t.left]).toEqual([0, 7, 7, 0, ['cursed', 'frightened'], [], 0]);
  });
  it('scr.divine.t3.scroll-of-circle-of-power (4627): allies within 8" gain +3 AV, resist Powers, scrolls, and special items, and end one condition', () => {
    const t = open([S('circle-of-power', 3)], { C: hero(), D: hero() }, [at(14, { 0: 'A', 8: 'C', 9: 'D', 12: 'B' })]);
    give(t, 'C', 'weakened'); give(t, 'D', 'weakened');
    t.dice(...OK).act('item:0');
    const res = (k: string, kind: string) => flag(t.s, 'resist', t.id(k), { by: t.id('B'), src: { k: kind }, e: { k: 'fire' } } as never);
    expect([av(t, 'C'), av(t, 'D'), av(t, 'A'), conds(t, 'C'), conds(t, 'D')]).toEqual([3, 0, 0, [], ['weakened']]);
    expect([res('C', 'power'), res('C', 'scroll'), res('C', 'attack'), res('D', 'power')]).toEqual([true, true, false, false]);
  });
  it('scr.divine.t3.scroll-of-hallowed-ground (4628): Undead in the 8" square suffer 4d6 holy at once, and another on first entering, once', () => {
    const t = open([S('hallowed-ground', 3)], { U: mon('mon.undead-sentinel', { hp: 60 }), V: foe({ hp: 60 }), B: foe() }, [at(24, { 0: 'A', 5: 'U', 6: 'B', 13: 'V' }), at(24, {})]);
    t.set((s) => { s.units[t.id('V')].tags.push('undead'); });
    t.dice(...OK, ...Array.from({ length: 4 }, () => [6, 3] as [number, number])).act('item:0', { at: [5, 0] } as never);
    const u = 60, hit = 12;
    expect([u - hp(t, 'U'), lost(t, 'B'), hp(t, 'V'), t.left]).toEqual([hit, 0, 60, 0]);
    t.free().end().start('V');
    const before = hp(t, 'V');
    t.dice(...Array.from({ length: 4 }, () => [6, 3] as [number, number])).move(9, 0);
    expect([before - hp(t, 'V'), t.left]).toEqual([hit, 0]);
    t.dice().move(11, 0).move(9, 0);
    expect(before - hp(t, 'V')).toBe(hit);
  });
  it('scr.divine.t3.scroll-of-true-resurrection (4629): an ally returns at Max HP with 0 Wounds', () => {
    const t = open([S('true-resurrection', 3)], { C: hero() }, ['A.BC']);
    t.set((s) => { s.units[t.id('C')].wounds = 2; });
    kill(t, 'C');
    t.dice(...OK).act('item:0', 'C');
    expect([t.u('C').at, hp(t, 'C'), t.u('C').wounds]).toEqual(['in', t.u('C').hpMax, 0]);
  });
  it('scr.divine.t3.scroll-of-blinding-glory (4630): each enemy within 12" suffers 2d8 holy, and a failure Blinds them with LOS 2" for the round', () => {
    const t = open([S('blinding-glory', 3)], { B: foe({ hp: 40 }), C: foe({ hp: 40 }), D: hero() }, [at(16, { 0: 'A', 12: 'B', 13: 'C', 2: 'D' })]);
    t.dice(...OK, [8, 3], [8, 4], [20, 2]).act('item:0');
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), conds(t, 'B'), sum(t.s, 'sight', t.id('B')), t.left]).toEqual([7, 0, 0, ['blinded'], 2, 0]);
    t.free().end().round();
    expect([conds(t, 'B'), sum(t.s, 'sight', t.id('B'))]).toEqual([[], 0]);
  });
  it('scr.divine.t3.scroll-of-judgement (4631): 8d6 holy to one enemy within 8", or straight to 0 HP at 12 HP or less', () => {
    const t = open([S('judgement', 3)], { B: mon('mon.undead-sentinel', { hp: 12 }) }, [at(10, { 0: 'A', 8: 'B' })]);
    t.dice(...OK).act('item:0', 'B');
    expect([hp(t, 'B'), t.left]).toEqual([0, 0]);
    const u = open([S('judgement', 3)], { B: foe({ hp: 13 }), C: hero() }, ['A.B.C']);
    expect(u.no('item:0', 'C')).toBeTruthy();
    u.dice(...OK, ...Array.from({ length: 8 }, () => [6, 1] as [number, number])).act('item:0', 'B');
    expect([hp(u, 'B'), u.left]).toEqual([5, 0]);
  });
});
