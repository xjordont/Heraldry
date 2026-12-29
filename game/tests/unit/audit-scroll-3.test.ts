// The audit of the divine scrolls (7.15): every result is worked out from the printed line, not from the spec.
import { beforeAll, describe, expect, it } from 'vitest';
import { addObj } from '../../src/scenarios/objects.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { inZone } from '../../src/engine/space.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-3', 'arcane-1', 'divine-1', 'monsters-basic', 'monsters-5'); });

type X = Partial<Who>;
type D = [number, number];
const bag = (l: string[]) => l.map((e) => ({ e, q: 1 }));
const S = (n: string, tier = 1): string => `scr.divine.t${tier}.scroll-of-${n}`;
const hero = (items: string[] = [], x: X = {}, ab: [number, number, number, number] = [3, 3, 0, 2]): Who => ({ plain: ab, ...x, rec: { items: bag(items), ...x.rec } });
const foe = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, ...x, rec: { items: bag(items), ...x.rec } });
const mon = (m: string, x: X = {}): Who => ({ m, side: 1, ...x });
/** No class, so the Casting Check has Disadvantage (4466): two d20. */
const OK: D[] = [[20, 15], [20, 15]];
const dice = (n: number, d: number, r: number): D[] => Array.from({ length: n }, () => [d, r] as D);
const at = (w: number, m: Record<number, string> = {}): string => Array.from({ length: w }, (_, i) => m[i] ?? '.').join('');
const open = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c).sort();
const av = (t: Table, k: string): number => sum(t.s, 'av', t.id(k), {} as never);
const give = (t: Table, k: string, ...c: string[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(k)], x as never, {}); });
const kill = (t: Table, k: string): Table => t.set((s) => { const u = s.units[t.id(k)]; u.hp = 0; u.at = 'dead'; (u.x ??= {}).died = s.round; });
const left = (t: Table, k: string): number => t.u(k).items[0].q;
const NRG = { ap: 9, nrg: 9 };

describe('Tier 1', () => {
  it('scr.divine.t1.scroll-of-cure-wounds (4562): a failed Check destroys the scroll and heals nobody, and a second scroll waits for the next round', () => {
    const t = open(['AC...B'], { A: hero([S('cure-wounds'), S('bless')], { ap: 5 }), C: hero([], { hp: 5 }), B: foe() });
    t.dice([20, 19], [20, 3]).act('item:0', 'C');
    expect([t.u('C').hp, left(t, 'A'), t.u('A').ap, t.left]).toEqual([5, 0, 4, 0]);
    expect(t.no('item:1', ['A'])).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-bless (4563): two copies on one Hero are still +1', () => {
    const t = open(['ACD..B'], { A: hero([S('bless')]), C: hero([S('bless')]), D: hero(), B: foe() });
    t.dice(...OK).act('item:0', ['D']).free().end().start('C').dice(...OK).act('item:0', ['D']);
    expect(sum(t.s, 'check', t.id('D'), { ab: 'DEX' } as never)).toBe(1);
  });
  it('scr.divine.t1.scroll-of-armour-of-faith (4564): the ally at exactly 6" keeps the +2 AV for the second attack', () => {
    const t = table({ rows: ['A.....CB'], who: { A: hero([S('armour-of-faith')]), C: hero(), B: foe(['wpn.shortsword']) } }).start('B').say(C.name(S('armour-of-faith')));
    t.dice(...OK, [6, 5]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(5 + 3 - 2);
    t.set((s) => { s.units[t.id('B')].chain = 0; }).dice([6, 5]).act('attack:0', 'C');
    expect([lost(t, 'C'), left(t, 'A'), t.left]).toEqual([12, 0, 0]);
  });
  it('scr.divine.t1.scroll-of-guiding-bolt (4565): the attack of an ally is the next one too, and the round ends it', () => {
    const go = (round: boolean): number => {
      const t = open(['A.BC'], { A: hero([S('guiding-bolt')]), C: hero(['wpn.longsword']), B: foe([], { hp: 40 }) });
      t.dice(...OK, [6, 1], [6, 1]).act('item:0', 'B').free().end();
      if (round) t.round();
      t.start('C').dice([10, 2], ...(round ? [] : [[10, 7] as D])).act('attack:0', 'B');
      expect(t.left).toBe(0);
      return lost(t, 'B');
    };
    expect([go(false), go(true)]).toEqual([2 + 7 + 3, 2 + 2 + 3]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): when an ally is warded, it is the ally who is taken from the targets, and the ward is theirs', () => {
    const t = table({ rows: ['A.CB....', '...D....'], who: { A: hero([S('sanctuary')]), C: hero(), D: hero(), B: foe(['wpn.shortsword']) } }).start('B').say(C.name(S('sanctuary')));
    t.dice(...OK, [20, 2], [6, 5]).act('attack:0', 'C');
    expect([lost(t, 'C'), lost(t, 'D'), lost(t, 'A'), t.left]).toEqual([0, 8, 0, 0]);
    expect(['A', 'C', 'D'].map((k) => t.u(k).rules.some((r) => r.r === 'fx.scroll-3.sanctuary'))).toEqual([false, true, false]);
    t.set((s) => { s.units[t.id('B')].chain = 0; }).dice([20, 19], [6, 5]).act('attack:0', 'C');
    expect([lost(t, 'C'), t.left]).toEqual([8, 0]);
  });
  it('scr.divine.t1.scroll-of-create-water (4567): may be read with neither fire nor vessel, and changes no terrain', () => {
    const t = open(['A...B'], { A: hero([S('create-water')]), B: foe() });
    const type = [...t.s.map.type ?? []];
    t.dice(...OK).act('item:0');
    expect([left(t, 'A'), t.s.zones.length, [...t.s.map.type ?? []]]).toEqual([0, 0, type]);
  });
  it('scr.divine.t1.scroll-of-detect-evil-and-good (4568): "every" one within 12" counts the reader and a Celestial ally', () => {
    const t = open(['AC..B'], { A: hero([S('detect-evil-and-good')]), C: hero(), B: foe() });
    t.set((s) => { s.units[t.id('A')].tags.push('undead'); s.units[t.id('C')].tags.push('celestial'); });
    give(t, 'A', 'invisible'); give(t, 'C', 'invisible'); give(t, 'B', 'invisible');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'A'), conds(t, 'C'), conds(t, 'B')]).toEqual([[], [], ['invisible']]);
  });
  it('scr.divine.t1.scroll-of-healing-word (4569): the reader is a Hero within 10" too, and HP loss without damage is a trigger', () => {
    const t = table({ rows: ['AB......'], who: { A: hero([S('healing-word')]), B: foe(['wpn.shortsword']) } }).start('B').say(C.name(S('healing-word')));
    t.dice([6, 5], ...OK, [4, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), left(t, 'A'), t.left]).toEqual([8 - 2, 0, 0]);
    const u = table({ rows: ['A.........C.B'], who: { A: hero([S('healing-word')]), C: hero(), B: foe() } }).start('B').say(C.name(S('healing-word')));
    u.dice(...OK, [4, 3]).run((g) => { g.push('lose', { u: u.id('C'), n: 5, by: u.id('B'), sid: -1, ent: 'rule.5-3', why: 'a test' }); });
    expect([lost(u, 'C'), left(u, 'A'), u.left]).toEqual([5 - 3, 0, 0]);
  });
  it('scr.divine.t1.scroll-of-protection-from-evil (4570): the attack of an Undead rolls twice and keeps the lower, and every negative condition of theirs is resisted', () => {
    const t = open(['AB...U'], { A: hero([S('protection-from-evil')]), B: foe(['wpn.shortsword'], { hp: 20 }), U: mon('mon.undead-warrior') });
    t.dice(...OK).act('item:0', 'A');
    t.set((s) => { s.units[t.id('B')].tags.push('undead'); });
    for (const r of ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'poisoned', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened']) expect(flag(t.s, 'checkAdv', t.id('A'), { by: t.id('U'), e: { resists: [r] }, ab: 'STR' } as never), r).toBe(true);
    t.free().end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([2 + 3, 0]);
  });
  it('scr.divine.t1.scroll-of-bane (4571): the first Check has -2, and the second has not', () => {
    const t = open(['A.B.......', 'CD........'], { A: hero([S('bane')]), C: hero([S('command')]), D: hero([S('command')]), B: foe() });
    t.dice(...OK).act('item:0', ['B']).free().end();
    // 13 - 2 fails against 12, and 13 passes.
    t.start('C').dice(...OK, [20, 13]).say('East, 1"').act('item:0', 'B');
    expect(t.u('B').sq).toBe(t.sq(3, 0));
    t.free().end().start('D').dice(...OK, [20, 13]).say('East, 1"').act('item:0', 'B');
    expect([t.u('B').sq, t.left]).toEqual([t.sq(3, 0), 0]);
  });
  it('scr.divine.t1.scroll-of-divine-favour (4572): only the chosen one of two weapons deals more', () => {
    const t = open(['AB......'], { A: hero([S('divine-favour'), 'wpn.shortsword', 'wpn.dagger'], { ap: 9 }), B: foe([], { hp: 60 }) });
    t.dice(...OK).say('Shortsword').act('item:0');
    t.dice([4, 2]).act('attack:1', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([2 + 3, 0]);
    t.set((s) => { s.units[t.id('A')].chain = 0; }).dice([6, 2], [4, 1]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5 + 2 + 3 + 1, 0]);
  });
  it('scr.divine.t1.scroll-of-lesser-restoration (4573): the reader chooses which one goes, and may be the Hero', () => {
    const t = open(['A...B'], { A: hero([S('lesser-restoration')]), B: foe() });
    give(t, 'A', 'poisoned', 'slowed', 'burning');
    t.dice([20, 15], [20, 15]).say('Slowed', 'slowed').act('item:0', 'A');
    expect(conds(t, 'A')).toEqual(['burning', 'poisoned']);
  });
  it('scr.divine.t1.scroll-of-inflict-wounds (4574): the damage is necrotic, with no score added', () => {
    const t = open(['A.B'], { A: hero([S('inflict-wounds')]), B: foe() });
    t.dice(...OK, [4, 1], [4, 1]).act('item:0', 'B');
    expect(lost(t, 'B')).toBe(2);
    expect(JSON.stringify(t.evs('damage')[0])).toMatch(/necrotic/);
  });
  it('scr.divine.t1.scroll-of-spiritual-weapon (4575): SPI is the reader\'s, the damage is holy, and nothing stays behind', () => {
    const t = open(['A.B'], { A: hero([S('spiritual-weapon')], {}, [0, 0, 0, 4]), B: foe() });
    t.dice(...OK, [6, 1]).act('item:0', 'B');
    expect([lost(t, 'B'), t.s.zones.length, t.s.units.length]).toEqual([5, 0, 2]);
    expect(JSON.stringify(t.evs('damage')[0])).toMatch(/holy/);
  });
  it('scr.divine.t1.scroll-of-calm-emotions (4576): a Hero of the other party is none of "all Heroes" (D-438, owner), and other conditions stay', () => {
    const t = open(['AC.B'], { A: hero([S('calm-emotions')]), C: hero(), B: foe() });
    give(t, 'B', 'frightened', 'slowed'); give(t, 'C', 'frightened', 'slowed');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'C'), conds(t, 'B')]).toEqual([['slowed'], ['frightened', 'slowed']]);
  });
  it('scr.divine.t1.scroll-of-command (4577): a Monster fails without a roll, and the reader may stop after 1"', () => {
    const t = open(['A.M.......'], { A: hero([S('command')]), M: mon('mon.imp') });
    t.dice(...OK).say('East, 1"').act('item:0', 'M');
    expect([t.u('M').sq, t.left]).toEqual([t.sq(3, 0), 0]);
  });
  it('scr.divine.t1.scroll-of-holy-light (4578): the Aura reaches 4" and not 5"', () => {
    const t = open(['A...BC'], { A: hero([S('holy-light')]), B: foe(), C: hero() });
    t.dice(...OK).act('item:0');
    expect(['B', 'C'].map((k) => inZone(t.s, t.u(k), t.s.zones[0]))).toEqual([true, false]);
  });
  it('scr.divine.t1.scroll-of-silence (4579): the caster inside is stopped, and one outside may still cast at somebody inside', () => {
    const p = { rec: { powers: ['pow.arcane.arcane-dart'] }, ...NRG };
    const t = open(['A.....B.....C', at(13), at(13), at(13)], { A: hero([S('silence')], p), B: foe([], p), C: foe([], { ...p, side: 0 }) });
    t.dice(...OK).act('item:0', { at: [5, 1] } as never);
    t.free().end().start('C');
    expect(t.no('power:pow.arcane.arcane-dart', 'B')).toBeNull();
    t.end().start('B');
    expect(t.no('power:pow.arcane.arcane-dart', 'C')).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-aid (4580): Temporary HP does not stack, and the higher amount stays (1586)', () => {
    const t = open(['ACD.B'], { A: hero([S('aid')]), C: hero([], { thp: 3 }), D: hero([], { thp: 7 }), B: foe() });
    t.dice(...OK).act('item:0', ['C', 'D']);
    expect([t.u('C').thp, t.u('D').thp, av(t, 'D')]).toEqual([5, 7, 1]);
  });
  it('scr.divine.t1.scroll-of-turn-undead (4581): an Undead of a higher Level gives a Cleric Disadvantage on the Casting Check (4467), and one of the same Level does not', () => {
    const go = (m: string, cast: D[]): void => {
      const t = open([at(16, { 0: 'A', 2: 'U' })], { A: hero([S('turn-undead')], { rec: { items: bag([S('turn-undead')]), cls: 'cls.cleric', lvl: 1 } }), U: mon(m) });
      t.dice(...cast, [6, 1]).act('item:0');
      expect([lost(t, 'U'), t.u('U').sq, t.left], m).toEqual([1, t.sq(8, 0), 0]);
    };
    go('mon.undead-sentinel', [[20, 15], [20, 15]]);
    go('mon.undead-warrior', [[20, 15]]);
  });
});

describe('Tier 2', () => {
  it('scr.divine.t2.scroll-of-revivify (4587): a Hero who is only Knocked Out has not died', () => {
    const t = open(['AC.B'], { A: hero([S('revivify', 2)]), C: hero(), B: foe() });
    t.set((s) => { s.units[t.id('C')].hp = 0; });
    expect(t.no('item:0', 'C')).toBeTruthy();
  });
  it('scr.divine.t2.scroll-of-spiritual-guardians (4588): who stands inside has not entered, but does so when they come back', () => {
    const t = open([at(14, { 0: 'A', 5: 'B' }), at(14)], { A: hero([S('spiritual-guardians', 2)]), B: foe([], { hp: 40, ap: 9 }) });
    t.dice(...OK).act('item:0', { at: [5, 0] } as never);
    expect(lost(t, 'B')).toBe(0);
    t.free().end().start('B').dice().move(9, 0);
    t.dice([6, 2], [6, 2]).move(6, 0);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
  });
  it('scr.divine.t2.scroll-of-mass-healing-word (4589): one roll for all, up to the maximum, and no SPI', () => {
    const t = open(['ACB'], { A: hero([S('mass-healing-word', 2)], { hp: 19 }), C: hero([], { hp: 1 }), B: foe() });
    t.dice(...OK, [4, 1], [4, 2]).act('item:0', ['A', 'C']);
    expect([t.u('A').hp, t.u('C').hp, t.left]).toEqual([20, 4, 0]);
  });
  it('scr.divine.t2.scroll-of-flame-strike (4590): two enemies share one roll, and one beside the square is spared', () => {
    const t = open(['A...BCD.', at(8)], { A: hero([S('flame-strike', 2)]), B: foe(), C: foe(), D: foe() });
    t.dice(...OK, [6, 3], [6, 3]).act('item:0', { at: [4, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), t.left]).toEqual([6, 6, 0, 0]);
  });
  it('scr.divine.t2.scroll-of-beacon-of-hope (4591): the Advantage counts for a Casting Check, where it cancels the Disadvantage', () => {
    const t = open(['AC..B'], { A: hero([S('beacon-of-hope', 2)]), C: hero([S('inflict-wounds')]), B: foe() });
    t.dice(...OK).act('item:0').free().end();
    t.start('C').dice([20, 15], [4, 1], [4, 1]).act('item:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([2, 0]);
  });
  for (const [n, line, extra] of [['holy-smite', 4592, [[8, 1], [8, 1]]], ['sanctified-strike', 4604, []]] as [string, number, D[]][]) {
    it(`scr.divine.t2.scroll-of-${n} (${line}): a ranged attack leaves it alone, and a Dodged melee attack was the next one`, () => {
      const t = open(['AB......'], { A: hero([S(n, 2), 'wpn.longsword', 'wpn.shortbow'], { ap: 9 }), B: foe([], { hp: 60 }) });
      t.dice(...OK).act('item:0');
      expect(t.u('A').rules).toHaveLength(1);
      t.dice([10, 5], ...extra, [20, 20]).say('react.dodge').act('attack:0', 'B');
      expect([lost(t, 'B'), t.left, t.u('A').rules.length]).toEqual([0, 0, 0]);
    });
  }
  it('scr.divine.t2.scroll-of-holy-smite (4592): the 2d8 are holy too, so a Resistant target halves all of it', () => {
    const t = open(['AB......'], { A: hero([S('holy-smite', 2), 'wpn.longsword']), B: foe([], { hp: 60, rules: [] }) });
    const r = 'pot.t1.x#audit-3.holy';
    C.addRule(r, 'pot.t1.x', { name: 'Holy hide', mods: [{ q: 'resist', v: 'holy' }] });
    t.run((g) => { attach(g, g.s.units[t.id('B')], r, t.id('B'), { t: 'roundEnd', r: g.s.round }); });
    t.dice(...OK).act('item:0').dice([10, 5], [8, 4], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]); // (5 + 3 + 8) / 2
  });
  it('scr.divine.t2.scroll-of-divine-shield (4593): the +4 AV holds against the second attack of the round', () => {
    const t = table({ rows: ['AB......'], who: { A: hero([S('divine-shield', 2)]), B: foe(['wpn.shortsword']) } }).start('B').say(C.name(S('divine-shield', 2)));
    t.dice(...OK, [6, 5]).act('attack:0', 'A');
    t.set((s) => { s.units[t.id('B')].chain = 0; }).dice([6, 4]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([4 + 3, 0]);
  });
  it('scr.divine.t2.scroll-of-zone-of-truth (4594): who is Hidden already stays so, and only Powers, scrolls, and special items lose their disguise', () => {
    const t = open([at(24, { 0: 'A', 6: 'B', 7: 'C', 14: 'D' }), at(24)], { A: hero([S('zone-of-truth', 2)]), B: foe(), C: foe(), D: foe([], { ap: 9 }) });
    const rule = (ent: string, x: object) => { const id = `${ent}#audit-3`; C.addRule(id, ent, { name: ent, ...x } as never); return id; };
    const quiet = rule('pot.t2.quiet', { mods: [{ q: 'stayHidden' }] }), potion = rule('pot.t2.face', { tags: ['disguise'] }), item = rule('itm.face', { tags: ['disguise'] });
    const on = (k: string, r: string) => t.run((g) => { attach(g, g.s.units[t.id(k)], r, t.id(k), { t: 'roundEnd', r: g.s.round }); });
    on('B', quiet); give(t, 'B', 'hidden'); on('C', potion); on('D', item);
    expect(conds(t, 'B')).toEqual(['hidden']);
    t.dice(...OK).act('item:0', { at: [6, 0] } as never);
    const has = (k: string, r: string) => t.u(k).rules.some((x) => x.r === r);
    expect([conds(t, 'B'), has('C', potion), has('D', item)]).toEqual([['hidden'], true, true]);
    give(t, 'C', 'hidden');
    expect(conds(t, 'C')).toEqual([]);
    // One that is put on inside ends too, and one that is carried in.
    on('C', item);
    expect(has('C', item)).toBe(false);
    t.free().end().start('D').move(9, 0);
    expect(has('D', item)).toBe(false);
  });
  it('scr.divine.t2.scroll-of-dispel-evil-and-good (4595): one of two curses, and Frightened ends on several, however far its Undead source is (D-441, owner)', () => {
    const t = open([at(16, { 0: 'A', 2: 'C', 3: 'D', 12: 'U' })], { A: hero([S('dispel-evil-and-good', 2)]), C: hero(), D: hero(), U: mon('mon.undead-warrior') });
    give(t, 'C', 'cursed'); give(t, 'D', 'cursed');
    t.run((g) => { for (const k of ['C', 'D']) addCond(g, g.s.units[t.id(k)], 'frightened', { by: t.id('U') }); });
    t.dice(...OK).say('D').act('item:0', {}, { u: [t.id('C'), t.id('D')] } as never);
    expect([...conds(t, 'C'), ...conds(t, 'D')].filter((c) => c === 'cursed')).toHaveLength(1);
    expect([...conds(t, 'C'), ...conds(t, 'D')]).not.toContain('frightened');
  });
  it('scr.divine.t2.scroll-of-life-transference (4596): nobody can choose to lose more HP than they have (1582)', () => {
    const t = open(['AC.B'], { A: hero([S('life-transference', 2)], { hp: 3 }), C: hero([], { hp: 1 }), B: foe() });
    t.dice(...OK).say('Lose 5 HP', 'Lose 2 HP').act('item:0', 'C');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([1, 5]);
  });
  it('scr.divine.t2.scroll-of-death-ward (4597): the first deadly blow leaves 1 HP, and the second does not', () => {
    const t = open(['AB......'], { A: hero([S('death-ward', 2)], { hp: 4 }), B: foe(['wpn.shortsword']) });
    t.dice(...OK).act('item:0').free().end().start('B').dice([6, 5]).act('attack:0', 'A');
    expect(t.u('A').hp).toBe(1);
    t.set((s) => { s.units[t.id('B')].chain = 0; }).dice([20, 10]).free();
    t.run((g) => { g.push('lose', { u: t.id('A'), n: 1, by: t.id('B'), sid: -1, ent: 'rule.5-3', why: 'a test' }); });
    expect(t.u('A').hp).toBe(0);
  });
  for (const [n, tier, line, d] of [['guardian-of-faith', 2, 4598, [[8, 5]]], ['planar-ally', 2, 4602, [[6, 3], [6, 2]]], ['greater-guardian-of-faith', 3, 4622, [[10, 3], [10, 2]]], ['spirit-host', 3, 4625, [[8, 5]]]] as [string, number, number, D[]][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): the Summon has AP 2 and Speed 6", and its blow deals the printed holy dice alone`, () => {
      const t = open(['A.B.....', '........'], { A: hero([S(n, tier)], {}, [3, 3, 0, 5]), B: foe([], { hp: 60 }) });
      t.dice(...OK).say('1,0', '1,1').act('item:0');
      const g = t.s.units.find((u) => u.kind === 'summon')!;
      expect(g.ap).toBe(2);
      expect([g.spd, g.sz]).toEqual([12, 1]); // half inches
      // It activates right after the reader (5342).
      t.end();
      if (t.ask?.point === 'activate') t.answer(String(g.id));
      t.dice(...d).act(`nat:${g.nat[0]}`, 'B');
      expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
      expect(JSON.stringify(t.evs('damage')[0])).toMatch(/holy/);
    });
  }
  for (const [n, tier, line, r] of [['sanctuary-aura', 2, 4599, 4], ['mass-sanctuary', 3, 4615, 6]] as [string, number, number, number][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): only enemies are kept from choosing the ally, one at exactly ${r}" is not, and the reader has it too (4599, owner)`, () => {
      const cast = { rec: { powers: ['pow.arcane.arcane-dart', 'pow.divine.warding-sigil'] }, ...NRG };
      const t = open([at(20, { 0: 'A', 1: 'C', [1 + r]: 'E', [2 + r]: 'B', [3 + r]: 'D' }), at(20)], { A: hero([S(n, tier)]), C: hero(), D: hero([], cast), E: foe([], cast), B: foe([], cast) });
      t.dice(...OK).act('item:0').free().end();
      t.start('E'); expect(t.no('power:pow.arcane.arcane-dart', 'C')).toBeNull();
      t.end().start('B'); expect([t.no('power:pow.arcane.arcane-dart', 'C') !== null, t.no('power:pow.arcane.arcane-dart', 'A') !== null]).toEqual([true, true]);
      t.end().start('D'); expect(t.no('power:pow.divine.warding-sigil', 'C')).toBeNull();
      expect(av(t, 'A')).toBe(3);
    });
  }
  it('scr.divine.t2.scroll-of-searing-radiance (4600): an ally on the line is a target too', () => {
    const t = open(['A.C.U'], { A: hero([S('searing-radiance', 2)]), C: hero(), U: mon('mon.undead-sentinel') });
    t.dice(...OK, [6, 1], [6, 2], ...dice(4, 6, 2)).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'C'), lost(t, 'U'), t.left]).toEqual([3, 8, 0]);
  });
  it('scr.divine.t2.scroll-of-cleansing-light (4601): allied Heroes only (D-438, owner), and what helps them stays', () => {
    const t = open(['A.B.M'], { A: hero([S('cleansing-light', 2)]), B: hero(), M: mon('mon.imp') });
    give(t, 'B', 'slowed', 'invisible'); give(t, 'M', 'slowed');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'B'), conds(t, 'M')]).toEqual([['invisible'], ['slowed']]);
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): it is a Slide, so a Heavy Undead suffers the damage and stays (7742)', () => {
    const t = open([at(14, { 0: 'A', 5: 'U' }), at(14), at(14), at(14)], { A: hero([S('magic-circle', 2)]), U: mon('mon.undead-champion') });
    expect(flag(t.s, 'noForced', t.id('U'))).toBe(true);
    t.dice(...OK, [6, 4], [6, 5]).act('item:0', { at: [5, 1] } as never);
    expect([lost(t, 'U') > 0, t.u('U').sq, t.left]).toEqual([true, t.sq(5, 0), 0]);
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): the user chooses between two places that are equally near', () => {
    const go = (say: string): number => {
      const t = open(Array.from({ length: 13 }, (_, y) => at(16, y === 6 ? { 0: 'A', 5: 'U' } : {})), { A: hero([S('magic-circle', 2)]), U: mon('mon.imp', { hp: 9 }) });
      t.set((s) => { s.units[t.id('U')].hpMax = 40; s.units[t.id('U')].hp = 40; });
      t.dice(...OK, [6, 1], [6, 1]).say(say).act('item:0', { at: [5, 6] } as never);
      const z = t.s.zones.find((x) => x.name === 'Magic Circle')!;
      expect(inZone(t.s, t.u('U'), z)).toBe(false);
      return t.u('U').sq;
    };
    const seen = new Set(['3,5', '3,6', '3,7'].map(go));
    expect(seen.size).toBeGreaterThan(1);
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): a Large Fiend ends with none of its squares inside', () => {
    const t = open(Array.from({ length: 12 }, (_, y) => at(16, y === 5 ? { 0: 'A', 5: 'U' } : {})), { A: hero([S('magic-circle', 2)]), U: mon('mon.gelid-fiend') });
    t.dice(...OK, [6, 1], [6, 1]).act('item:0', { at: [5, 5] } as never);
    expect(inZone(t.s, t.u('U'), t.s.zones.find((x) => x.name === 'Magic Circle')!)).toBe(false);
  });
  it('scr.divine.t2.scroll-of-find-hazards (4605): the Interact is a "may", and a hazard at 6" is found while one at 7" is not', () => {
    const t = open([at(14, { 0: 'A', 12: 'B' })], { A: hero([S('find-hazards', 2)]), B: foe() });
    t.run((g) => { for (const x of [6, 7]) addObj(g, { at: t.sq(x, 0), kind: 'hazard', name: `h${x}`, key: `h${x}`, secret: 'pit', known: [] } as never); });
    t.dice(...OK).act('item:0');
    expect(t.s.objs.map((o) => o.known === undefined)).toEqual([true, false]);
  });
  it('scr.divine.t2.scroll-of-greater-turn-undead (4606): one at exactly 8" goes 8" directly away and is Frightened', () => {
    const t = open([at(24, { 0: 'A', 8: 'U' })], { A: hero([S('greater-turn-undead', 2)]), U: foe() });
    t.set((s) => { s.units[t.id('U')].tags.push('undead'); }); // The printed Undead and Fiends are Immune to Frightened, and this one is not.
    t.dice(...OK, [6, 1], [6, 1], [20, 2]).act('item:0');
    expect([lost(t, 'U'), t.u('U').sq, conds(t, 'U'), t.left]).toEqual([2, t.sq(16, 0), ['frightened'], 0]);
  });
});

describe('Tier 3', () => {
  for (const [n, tier, line, d] of [['greater-turn-undead', 2, 4606, [[6, 1], [6, 1]]], ['blinding-glory', 3, 4630, [[8, 1], [8, 1]]]] as [string, number, number, D[]][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): a Cleric of Level 10 has no Disadvantage against a Monster of Level 4, and one of a lower Level has (4467)`, () => {
      const go = (lvl: number, up: number, cast: D[]): void => {
        const t = open([at(24, { 0: 'A', 2: 'U' })], { A: hero([], { rec: { items: bag([S(n, tier)]), cls: 'cls.cleric', lvl } }), U: mon('mon.undead-sentinel') });
        t.set((s) => { s.units[t.id('U')].lvl += up; });
        t.dice(...cast, ...d).act('item:0');
        expect([lost(t, 'U'), t.left]).toEqual([2, 0]);
      };
      go(10, 0, [[20, 15]]);
      go(10, 7, [[20, 15], [20, 15]]);
    });
  }
  it('scr.divine.t3.scroll-of-heal (4612): all of the HP, however many, and Invisible is no negative condition. A Cursed Hero is rid of it first, and regains them too (RC532 1937)', () => {
    const t = open(['A.C.B'], { A: hero([S('heal', 3)]), C: hero([], { hp: 1 }), B: foe() });
    t.set((s) => { s.units[t.id('C')].hpMax = 46; });
    give(t, 'C', 'bleeding', 'invisible');
    t.dice(...OK).act('item:0', 'C');
    expect([lost(t, 'C'), conds(t, 'C')]).toEqual([0, ['invisible']]);
    const u = open(['A.C.B'], { A: hero([S('heal', 3)]), C: hero([], { hp: 1 }), B: foe() });
    give(u, 'C', 'cursed');
    u.dice(...OK).act('item:0', 'C');
    expect([lost(u, 'C'), conds(u, 'C')]).toEqual([0, []]);
  });
  it('scr.divine.t3.scroll-of-supreme-flame-strike (4613): one roll for all, and the centre is within 6"', () => {
    const t = open([at(16, { 0: 'A', 5: 'B', 6: 'C' }), at(16)], { A: hero([S('supreme-flame-strike', 3)]), B: foe([], { hp: 60 }), C: foe([], { hp: 60 }) });
    expect(t.no('item:0', { at: [9, 0] } as never)).toBeTruthy();
    t.dice(...OK, ...dice(7, 6, 2)).act('item:0', { at: [5, 0] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([14, 14, 0]);
  });
  it('scr.divine.t3.scroll-of-resurrection (4614): never fewer than 1 HP, and no enemy', () => {
    const t = open(['A.BC'], { A: hero([S('resurrection', 3)]), C: hero(), B: foe() });
    t.set((s) => { s.units[t.id('C')].hpMax = 1; }); kill(t, 'C'); kill(t, 'B');
    expect(t.no('item:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:0', 'C');
    expect([t.u('C').hp, t.u('C').wounds]).toEqual([1, 1]);
  });
  it('scr.divine.t3.scroll-of-mass-cure-wounds (4616): Monsters are no Heroes, and nobody goes above the maximum', () => {
    const t = open(['A.M.B'], { A: hero([S('mass-cure-wounds', 3)], { hp: 18 }), M: mon('mon.imp', { hp: 1 }), B: hero([], { hp: 1 }) });
    t.dice(...OK, ...dice(4, 6, 2)).act('item:0');
    expect([t.u('A').hp, t.u('M').hp, t.u('B').hp, t.left]).toEqual([20, 1, 9, 0]);
  });
  it('scr.divine.t3.scroll-of-divine-retribution (4617): an enemy\'s Power sets it off, but a scroll is not an attack, a Power, or a Special Ability', () => {
    const go = (scroll: boolean): Table => {
      const t = open(['A.B'], { A: hero([S('divine-retribution', 3)]), B: foe([S('inflict-wounds')], { hp: 40, ...NRG, rec: { items: bag([S('inflict-wounds')]), powers: ['pow.arcane.arcane-dart'] } }) });
      t.dice(...OK).act('item:0').free().end().start('B');
      if (scroll) t.dice(...OK, [4, 2], [4, 2]).act('item:0', 'A'); else t.dice([20, 15], [4, 2], ...dice(4, 6, 1)).act('power:pow.arcane.arcane-dart', 'A');
      return t;
    };
    const a = go(true), b = go(false);
    expect([lost(a, 'A'), lost(a, 'B')]).toEqual([4, 0]);
    expect([lost(b, 'A'), lost(b, 'B'), b.left]).toEqual([0, 4, 0]);
  });
  it('scr.divine.t3.scroll-of-sunbeam (4618): the reader is not on their own line, and an Undead suffers no more than others', () => {
    const t = open([at(14, { 0: 'A', 1: 'C', 4: 'U' })], { A: hero([S('sunbeam', 3)]), C: hero(), U: mon('mon.undead-sentinel') });
    t.dice(...OK, ...dice(4, 6, 2)).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'A'), conds(t, 'A'), lost(t, 'C'), lost(t, 'U'), t.left]).toEqual([0, [], 8, 8, 0]);
  });
  it('scr.divine.t3.scroll-of-holy-aura (4619): Immunity ends a Frightened that is already there (R-94, owner)', () => {
    const t = open(['AC.B'], { A: hero([S('holy-aura', 3)]), C: hero(), B: foe() });
    give(t, 'C', 'frightened');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'C'), av(t, 'C'), av(t, 'B')]).toEqual([[], 4, 0]);
  });
  it('scr.divine.t3.scroll-of-destruction (4620): necrotic, and nothing is added', () => {
    const t = open(['A.B'], { A: hero([S('destruction', 3)], {}, [3, 3, 3, 5]), B: foe([], { hp: 60 }) });
    t.dice(...OK, ...dice(8, 6, 1)).act('item:0', 'B');
    expect(lost(t, 'B')).toBe(8);
    expect(JSON.stringify(t.evs('damage')[0])).toMatch(/necrotic/);
  });
  it('scr.divine.t3.scroll-of-mass-revivify (4621): at the far end of a 40" board as well, and Prone', () => {
    const t = open([at(40, { 0: 'A', 3: 'B', 39: 'C' })], { A: hero([S('mass-revivify', 3)]), C: hero(), B: foe() });
    kill(t, 'C');
    t.dice(...OK).act('item:0');
    expect([t.u('C').at, t.u('C').hp, t.u('C').wounds, conds(t, 'C').includes('prone')]).toEqual(['in', 1, 2, true]);
  });
  it('scr.divine.t3.scroll-of-pillar-of-light (4623): the centre needs Line of Sight', () => {
    const t = open([at(20, { 0: 'A', 12: 'B', 6: '#' }), at(20, { 6: '#' })], { A: hero([S('pillar-of-light', 3)]), B: foe([], { hp: 40 }) });
    expect(t.no('item:0', { at: [12, 0] } as never)).toBeTruthy();
  });
  it('scr.divine.t3.scroll-of-avatar (4624): a Reflex Attack reaches an archer at 3", and one at 4" is out of reach', () => {
    const go = (x: number): Table => {
      const t = open([at(10, { 0: 'A', [x]: 'B' })], { A: hero([S('avatar', 3), 'wpn.longsword'], { ap: 3 }), B: foe(['wpn.shortbow'], { hp: 40 }) });
      t.dice(...OK).act('item:0').free().end().start('B').say('react.reflex').act('attack:0', 'A');
      return t;
    };
    expect(lost(go(3), 'B')).toBeGreaterThan(0);
    expect(lost(go(4), 'B')).toBe(0);
  });
  it('scr.divine.t3.scroll-of-spirit-host (4625): two at most are kept with an earlier Summon (the normal limit)', () => {
    const t = open(['A......B', '........'], { A: hero([S('guardian-of-faith', 2), S('spirit-host', 3)], { ap: 9 }), B: foe() });
    t.dice(...OK).say('1,0').act('item:0').free().end().end().round().start('A');
    t.dice(...OK).say('0,1', '1,1').act('item:1');
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in')).toHaveLength(2);
  });
  it('scr.divine.t3.scroll-of-divine-word (4626): "up to 3" may be none, and the others in range suffer all the same', () => {
    const t = open(['A.UC'], { A: hero([S('divine-word', 3)]), U: mon('mon.imp'), C: hero() });
    give(t, 'C', 'cursed');
    t.dice(...OK, [8, 2], [8, 3]).act('item:0');
    expect([lost(t, 'U'), lost(t, 'C'), conds(t, 'C'), t.left]).toEqual([5, 5, ['cursed', 'frightened'], 0]);
  });
  it('scr.divine.t3.scroll-of-divine-word (4626): Temporary HP does not save a Monster that is reduced to 0 HP, and a chosen one is no "other"', () => {
    const t = open(['A.U.'], { A: hero([S('divine-word', 3)]), U: mon('mon.undead-warrior', { thp: 5 }) });
    t.dice(...OK).act('item:0', {}, 'U');
    expect([t.u('U').hp, t.evs('damage').length, t.left]).toEqual([0, 0, 0]);
  });
  it('scr.divine.t3.scroll-of-circle-of-power (4627): half of a scroll\'s damage, all of a weapon\'s', () => {
    const t = open(['AC.B'], { A: hero([S('circle-of-power', 3)]), C: hero(), B: foe([S('inflict-wounds'), 'wpn.shortbow']) });
    t.dice(...OK).act('item:0').free().end().start('B').dice(...OK, [4, 3], [4, 2]).act('item:0', 'C');
    expect([lost(t, 'C'), t.left]).toEqual([2, 0]); // half of 5, rounded down
    expect(flag(t.s, 'resist', t.id('C'), { by: t.id('B'), src: { k: 'item', ent: 'pot.t2.acid' }, e: { k: 'acid' } } as never)).toBe(false);
  });
  it('scr.divine.t3.scroll-of-hallowed-ground (4628): one who was hurt inside is not hurt again on coming back, for only "each other" one is', () => {
    const t = open([at(24, { 0: 'A', 5: 'U' }), at(24)], { A: hero([S('hallowed-ground', 3)]), U: foe([], { hp: 60, ap: 9 }) });
    t.set((s) => { s.units[t.id('U')].tags.push('fiend'); });
    t.dice(...OK, ...dice(4, 6, 1)).act('item:0', { at: [5, 0] } as never);
    expect(lost(t, 'U')).toBe(4);
    t.free().end().start('U').dice().move(10, 0).move(7, 0);
    expect(lost(t, 'U')).toBe(4);
  });
  it('scr.divine.t3.scroll-of-true-resurrection (4629): one who died in an earlier round, from anywhere', () => {
    const t = open([at(40, { 0: 'A', 3: 'B', 39: 'C' })], { A: hero([S('true-resurrection', 3)]), C: hero(), B: foe() });
    kill(t, 'C'); t.set((s) => { s.round = 4; s.units[t.id('C')].wounds = 3; });
    t.dice(...OK).act('item:0', 'C');
    expect([t.u('C').hp, t.u('C').wounds, conds(t, 'C').includes('prone')]).toEqual([20, 0, true]);
  });
  it('scr.divine.t3.scroll-of-blinding-glory (4630): a pass is hurt alone, and sees as far as before', () => {
    const t = open(['A.B'], { A: hero([S('blinding-glory', 3)]), B: foe([], { hp: 40 }) });
    t.dice(...OK, [8, 2], [8, 2], [20, 19]).act('item:0');
    expect([lost(t, 'B'), conds(t, 'B'), sum(t.s, 'sight', t.id('B')), t.left]).toEqual([4, [], 0, 0]);
  });
  it('scr.divine.t3.scroll-of-judgement (4631): 12 HP with Temporary HP on top is 12 HP or less, and is reduced to 0', () => {
    const t = open(['A.B'], { A: hero([S('judgement', 3)]), B: mon('mon.undead-sentinel', { hp: 12, thp: 5 }) });
    t.dice(...OK).act('item:0', 'B');
    expect([t.u('B').hp, t.left]).toEqual([0, 0]);
  });
});

// The second audit: each corrected entry again, clause by clause, from the printed line.
const WARD = 'fx.scroll-3.sanctuary';
const put = (t: Table, k: string, r: string, by = k): Table => t.run((g) => { attach(g, g.s.units[t.id(k)], r, t.id(by), { t: 'roundEnd', r: g.s.round }); });
const made = (id: string, ent: string, x: object): string => { C.addRule(id, ent, { name: id, ...x } as never); return id; };
const again = (t: Table, k: string): Table => t.set((s) => { s.units[t.id(k)].chain = 0; });
const holds = (t: Table, k: string, r: string): boolean => t.u(k).rules.some((x) => x.r === r);
const grid = (h: number, w: number, m: Record<string, string>): string[] => Array.from({ length: h }, (_, y) => at(w, Object.fromEntries(Object.entries(m).filter(([k]) => +k.split(',')[1] === y).map(([k, v]) => [+k.split(',')[0], v]))));

describe('The closing audit', () => {
  it('scr.divine.t1.scroll-of-sanctuary (4566): the next target may be warded as well, and that ward asks its own Check before it is chosen', () => {
    const go = (nat: number, ...more: D[]): Table => {
      const t = table({ rows: ['A.CB....', '...D....'], who: { A: hero([S('sanctuary')]), C: hero(), D: hero(), B: foe(['wpn.shortsword']) } });
      put(t, 'D', WARD, 'A'); t.start('B').say(C.name(S('sanctuary')));
      return t.dice(...OK, [20, 2], [20, nat], ...more).act('attack:0', 'C');
    };
    const lose = go(2), pass = go(19, [6, 5]);
    expect([lost(lose, 'C'), lost(lose, 'D'), lose.u('B').ap, lose.left]).toEqual([0, 0, 2, 0]);
    expect([lost(pass, 'C'), lost(pass, 'D'), pass.left]).toEqual([0, 8, 0]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): a Monster fails without a die, an ally at 7" is out of reach, and a failed Casting Check wards nobody', () => {
    const far = (x: number, cast: D[], ...more: D[]): Table => {
      const t = table({ rows: [at(12, { 0: 'A', [x]: 'C', [x + 1]: 'B' })], who: { A: hero([S('sanctuary')]), C: hero(), B: foe(['wpn.shortsword']) } }).start('B').say(C.name(S('sanctuary')));
      return t.dice(...cast, ...more).act('attack:0', 'C');
    };
    const six = far(6, OK, [20, 2]), seven = far(7, [], [6, 5]), bad = far(6, [[20, 15], [20, 3]], [6, 5]);
    expect([lost(six, 'C'), left(six, 'A'), six.left]).toEqual([0, 0, 0]);
    expect([lost(seven, 'C'), left(seven, 'A'), seven.left]).toEqual([8, 1, 0]);
    expect([lost(bad, 'C'), left(bad, 'A'), holds(bad, 'C', WARD), bad.left]).toEqual([8, 0, false, 0]);
    const m = table({ rows: ['AU......'], who: { A: hero([S('sanctuary')]), U: mon('mon.undead-warrior') } }).say(C.name(S('sanctuary'))).dice(...OK).start('U');
    expect([lost(m, 'A'), left(m, 'A'), m.evs('damage').length]).toEqual([0, 0, 0]);
  });
  it('scr.divine.t1.scroll-of-sanctuary (4566): a Power of the warded one ends it, a scroll of theirs does not, and a Power aimed at them asks nothing', () => {
    const p = { rec: { items: bag([S('inflict-wounds')]), powers: ['pow.arcane.arcane-dart'] }, ...NRG };
    const t = table({ rows: ['A.B.....'], who: { A: hero([], p), B: foe([], { ...p, hp: 20 }) } });
    put(t, 'A', WARD); t.start('A').dice(...OK, [4, 1], [4, 1]).act('item:0', 'B');
    expect(holds(t, 'A', WARD)).toBe(true);
    t.free().end().start('B').dice([20, 15], ...dice(4, 4, 1)).act('power:pow.arcane.arcane-dart', 'A');
    expect([lost(t, 'A') > 0, holds(t, 'A', WARD)]).toEqual([true, true]);
    t.free().end().start('A').set((s) => { Object.assign(s.units[t.id('A')], { ap: 9 }); }).act('power:pow.arcane.arcane-dart', 'B');
    expect(holds(t, 'A', WARD)).toBe(false);
  });
  it('scr.divine.t1.scroll-of-detect-evil-and-good (4640): at exactly 12", but not at 13" or behind a wall, and other conditions stay', () => {
    // RC532 772: "Find who is affected as for an Aura of that size", which Blocking Terrain stops (751).
    const shut = open([at(16, { 0: 'A', 3: '#', 12: 'C' })], { A: hero([S('detect-evil-and-good')]), C: mon('mon.imp') });
    give(shut, 'C', 'invisible'); shut.dice(...OK).act('item:0');
    expect(conds(shut, 'C')).toEqual(['invisible']);
    const t = open([at(16, { 0: 'A', 12: 'C', 13: 'D' })], { A: hero([S('detect-evil-and-good')]), C: mon('mon.imp'), D: mon('mon.imp') });
    give(t, 'C', 'invisible', 'slowed'); give(t, 'D', 'invisible');
    t.dice(...OK).act('item:0');
    expect([conds(t, 'C'), conds(t, 'D')]).toEqual([['slowed'], ['invisible']]);
  });
  it('scr.divine.t1.scroll-of-turn-undead (4581): one roll for all, an ally counts, a pass is hurt alone, a Heavy one stays and has no Reactions, and 7" is too far', () => {
    const t = open([at(24, { 0: 'A', 3: 'C', 6: 'D', 7: 'E' }), at(24, { 5: 'H' }), at(24)], { A: hero([S('turn-undead')]), C: hero(), D: foe(), E: foe(), H: mon('mon.undead-champion', { hp: 30, lvl: 1 }) });
    t.set((s) => { for (const k of ['C', 'D', 'E']) s.units[t.id(k)].tags.push('undead'); });
    const stay = t.u('H').sq, h = t.u('H').hp;
    t.dice(...OK, [6, 3], [20, 19], [20, 2]).act('item:0');
    expect([lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), h - t.u('H').hp, t.left]).toEqual([3, 3, 0, 3, 0]);
    expect([t.u('C').sq, t.u('E').sq, t.u('H').sq]).toEqual([t.sq(3, 0), t.sq(7, 0), stay]);
    const no = (k: string): boolean => flag(t.s, 'noReact', t.id(k));
    expect(['A', 'C', 'D', 'E', 'H'].map(no)).toEqual([false, false, true, false, true]);
    t.free().end().round();
    expect([no('D'), no('H')]).toEqual([false, false]);
  });
  it('scr.divine.t2.scroll-of-zone-of-truth (4594): nobody can Hide inside, who comes in Hidden stays so, one outside is free, and the round ends it', () => {
    const quiet = made('pot.t2.quiet#close-3', 'pot.t2.quiet', { mods: [{ q: 'stayHidden' }, { q: 'hideAnywhere' }] });
    const t = open(grid(12, 26, { '0,5': 'A', '6,5': 'B', '14,5': 'D' }), { A: hero([S('zone-of-truth', 2)]), B: foe([], { ap: 9 }), D: foe([], { ap: 9 }) });
    put(t, 'B', quiet); put(t, 'D', quiet); give(t, 'B', 'invisible');
    t.dice(...OK).act('item:0', { at: [6, 5] } as never);
    expect(conds(t, 'B')).toEqual(['invisible']);
    give(t, 'B', 'hidden'); expect(conds(t, 'B')).toEqual(['invisible']);
    give(t, 'D', 'hidden'); expect(conds(t, 'D')).toEqual(['hidden']);
    t.free().end().start('D').move(9, 5);
    expect([inZone(t.s, t.u('D'), t.s.zones[0]), conds(t, 'D')]).toEqual([true, ['hidden']]);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
    give(t, 'B', 'hidden'); expect(conds(t, 'B')).toContain('hidden');
  });
  it('scr.divine.t2.scroll-of-zone-of-truth (4594): the disguise of a Power and of a scroll ends, that of an ability does not, and other effects of a Power stay', () => {
    const l = ['pow.arcane.arcane-dart', S('bless'), 'tal.fighter.x', 'pow.divine.warding-sigil'].map((ent, i) => made(`${ent}#close-3-${i}`, ent, i < 3 ? { tags: ['disguise'] } : { mods: [{ q: 'av', v: 1 }] }));
    const t = open(grid(12, 20, { '0,5': 'A', '6,5': 'B' }), { A: hero([S('zone-of-truth', 2)]), B: foe() });
    for (const r of l) put(t, 'B', r);
    expect(l.map((r) => holds(t, 'B', r))).toEqual([true, true, true, true]);
    t.dice(...OK).act('item:0', { at: [6, 5] } as never);
    expect(l.map((r) => holds(t, 'B', r))).toEqual([false, false, true, true]);
  });
  it('scr.divine.t2.scroll-of-life-transference (4596): all of the last 5 HP may go, past Temporary HP and a ward against 0 HP, and the other regains 10', () => {
    const save = made('pot.t2.save#close-3', 'pot.t2.save', { on: [{ at: 'zeroBefore', do: [{ op: 'survive', to: 'self', hp: 1 }] }], mods: [{ q: 'reduceLoss', v: 3 }] });
    const t = open([at(10, { 0: 'A', 6: 'C', 7: 'D', 9: 'B' })], { A: hero([S('life-transference', 2)], { hp: 5, thp: 4, av: 9 }), C: hero([], { hp: 1 }), D: hero([], { hp: 1 }), B: foe() });
    put(t, 'A', save);
    expect(t.no('item:0', 'D')).toBeTruthy();
    t.dice(...OK, [20, 4]).say('Lose 5 HP').act('item:0', 'C');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([0, 11]);
    // "One allied Hero", and not the reader (D-442, owner).
    const u = open(['A..B'], { A: hero([S('life-transference', 2)], { hp: 5, thp: 4 }), B: foe() });
    expect(u.no('item:0', 'A')).toBeTruthy();
  });
  for (const [n, tier, line, r] of [['sanctuary-aura', 2, 4599, 4], ['mass-sanctuary', 3, 4615, 6]] as [string, number, number, number][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): attacks from farther than ${r}" are stopped, a scroll is not, the +3 AV outlasts the ward, and both end with the round`, () => {
      const t = open([at(20, { 0: 'A', 1: 'C', [r]: 'D', [1 + r]: 'F', [2 + r]: 'B' }), at(20)], { A: hero([S(n, tier), 'wpn.longsword']), C: hero(['wpn.shortbow']), D: hero(), F: hero(), B: foe(['wpn.shortbow', S('inflict-wounds'), S('guiding-bolt')], { hp: 60, ap: 9 }) });
      t.dice(...OK).act('item:0').free().end();
      expect(['A', 'C', 'D', 'F'].map((k) => av(t, k))).toEqual([3, 3, 3, 0]);
      t.start('B');
      expect([t.no('attack:0', 'C') !== null, t.no('attack:0', 'D'), t.no('attack:0', 'A') !== null, t.no('attack:0', 'F')]).toEqual([true, null, true, null]);
      expect(t.no('item:2', 'C')).toBeNull();
      t.end().start('C').act('attack:0', 'B').end().start('B');
      expect([t.no('attack:0', 'C'), av(t, 'C')]).toEqual([null, 3]);
      t.end().round();
      expect(['C', 'D'].map((k) => [av(t, k), t.u(k).rules.length])).toEqual([[0, 0], [0, 0]]);
    });
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): the ward goes where the ally goes, and an attack of the reader does not end it (R-112)`, () => {
      const t = open([at(24, { 0: 'A', 1: 'C', 12: 'B' }), at(24)], { A: hero([S(n, tier), 'wpn.shortbow'], { ap: 9 }), C: hero([], { ap: 9 }), B: foe(['wpn.shortbow'], { hp: 60, ap: 9 }) });
      t.dice(...OK).act('item:0').free().act('attack:0', 'B').end().start('C').move(3, 1).move(12 - r - 1, 0).end().start('B');
      expect(t.no('attack:0', 'C')).toBeTruthy();
      t.end().start('C').move(12 - r, 0).end().start('B');
      expect(t.no('attack:0', 'C')).toBeNull();
    });
  }
  it('scr.divine.t2.scroll-of-magic-circle (4603): others inside are untouched, two Fiends share one roll and find two places, none can walk in, and the round ends it', () => {
    const t = open(grid(13, 20, { '0,6': 'A', '5,6': 'U', '6,6': 'V', '5,5': 'C', '14,6': 'W' }), { A: hero([S('magic-circle', 2)]), U: foe(), V: foe(), C: foe([], { ap: 9 }), W: foe([], { ap: 9 }) });
    t.set((s) => { s.units[t.id('U')].tags.push('undead'); for (const k of ['V', 'W']) s.units[t.id(k)].tags.push('fiend'); });
    t.dice(...OK, [6, 3], [6, 4]).act('item:0', { at: [5, 6] } as never);
    const z = t.s.zones.find((x) => x.name === 'Magic Circle')!;
    expect(['U', 'V', 'C', 'W'].map((k) => lost(t, k))).toEqual([7, 7, 0, 0]);
    expect(['U', 'V', 'C'].map((k) => inZone(t.s, t.u(k), z))).toEqual([false, false, true]);
    expect([t.u('C').sq, t.u('U').sq === t.u('V').sq, t.left]).toEqual([t.sq(5, 5), false, 0]);
    t.free().end().start('W');
    expect(() => t.move(5, 6)).toThrow();
    t.end().round().start('W').set((s) => { s.units[t.id('W')].ap = 9; });
    t.move(10, 5).move(7, 5).move(5, 6);
    expect(t.u('W').sq).toBe(t.sq(5, 6));
  });
  it('scr.divine.t2.scroll-of-magic-circle (4603): only the nearest places are offered, an occupied one is none, and who is defeated is not moved', () => {
    // The square covers columns 4 to 7 and rows 5 to 8, so from 5,6 the way out is 2" to the west or to the north.
    const go = (hp: number, more: Record<string, string> = {}): Table => {
      const t = open(grid(13, 20, { '0,6': 'A', '5,6': 'U', ...more }), { A: hero([S('magic-circle', 2)]), U: mon('mon.imp', { hp }), ...(more['3,6'] ? { C: hero() } : {}) });
      t.set((s) => { s.units[t.id('U')].hpMax = 40; });
      return t.dice(...OK, [6, 1], [6, 1]).act('item:0', { at: [5, 6] } as never);
    };
    const t = go(40), q = t.asked.find((x) => /circle/i.test(x.title));
    expect(q?.options.map((o) => o.label).sort()).toEqual(['3,6', '5,4']);
    expect(q?.side).toBe(0);
    expect([t.sq(3, 6), t.sq(5, 4)]).toContain(t.u('U').sq);
    const c = go(40, { '3,6': 'C' });
    expect(c.u('U').sq).toBe(c.sq(5, 4));
    expect(go(1).u('U').at).not.toBe('in');
  });
  it('scr.divine.t2.scroll-of-greater-turn-undead (4606): Frightened keeps its own duration beyond the round, one at 9" is out, and a pass is hurt alone', () => {
    const t = open([at(24, { 0: 'A', 4: 'C', 8: 'D', 9: 'E' })], { A: hero([S('greater-turn-undead', 2)]), C: foe(), D: foe(), E: foe() });
    t.set((s) => { for (const k of ['C', 'D', 'E']) s.units[t.id(k)].tags.push('undead'); });
    t.dice(...OK, [6, 2], [6, 3], [20, 19], [20, 2]).act('item:0');
    expect([lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.left]).toEqual([5, 5, 0, 0]);
    expect([conds(t, 'C'), conds(t, 'D'), t.u('C').sq]).toEqual([[], ['frightened'], t.sq(4, 0)]);
    expect(t.u('D').cond[0].by).toBe(t.id('A'));
    t.free().end().round(); // 1886: until the end of their next activation, and 4475 keeps that.
    expect(conds(t, 'D')).toEqual(['frightened']);
    t.start('D').end(); expect(conds(t, 'D')).toEqual([]);
  });
  it('scr.divine.t3.scroll-of-divine-word (4626): a chosen Monster that rises again is no "other": it suffers no damage', () => {
    const t = open(['A.R.', '....', '....', 'U...'], { A: hero([S('divine-word', 3)]), R: mon('mon.ashen-revenant', { hp: 6 }), U: foe() });
    t.set((s) => { s.units[t.id('U')].tags.push('fiend'); });
    t.dice(...OK, [8, 2], [8, 3]).act('item:0', {}, 'R');
    expect([t.evs('damage').length, lost(t, 'U'), conds(t, 'U'), t.left]).toEqual([1, 5, ['frightened'], 0]);
    expect(t.u('R').at).toBe('in');
  });
  it('scr.divine.t3.scroll-of-divine-word (4626): no more than 3, none of 7 HP or at 7", and an "other" at 7" is spared while an allied one is not', () => {
    const w: Record<string, Who> = Object.fromEntries(['K', 'L', 'M', 'N'].map((k) => [k, mon('mon.imp', { hp: 6 })]));
    const t = open(['AKLMN.PQ', '...C...E'], { A: hero([S('divine-word', 3)]), ...w, P: mon('mon.imp', { hp: 7 }), Q: mon('mon.imp', { hp: 6 }), C: hero(), E: foe() });
    t.set((s) => { for (const k of ['C', 'E']) s.units[t.id(k)].tags.push('undead'); });
    expect([t.no('item:0', {}, ['K', 'L', 'M', 'N']), t.no('item:0', {}, 'P'), t.no('item:0', {}, 'Q')].every(Boolean)).toBe(true);
    t.dice(...OK, [8, 1], [8, 1]).act('item:0', {}, ['K', 'L', 'M']);
    expect(['K', 'L', 'M', 'N', 'P', 'Q'].map((k) => t.u(k).hp)).toEqual([0, 0, 0, 4, 5, 6]);
    expect([lost(t, 'C'), conds(t, 'C'), lost(t, 'E'), lost(t, 'A'), t.left]).toEqual([2, ['frightened'], 0, 0, 0]);
  });
  it('scr.divine.t3.scroll-of-blinding-glory (4702): not an enemy behind a wall, a Monster without a die, for the round alone, and no ally', () => {
    // RC532 772: "Find who is affected as for an Aura of that size", which Blocking Terrain stops (751).
    const shut = open([at(16, { 0: 'A', 3: '#', 5: 'B' })], { A: hero([S('blinding-glory', 3)]), B: foe([], { hp: 40 }) }).dice(...OK).act('item:0');
    expect([lost(shut, 'B'), conds(shut, 'B')]).toEqual([0, []]);
    const t = open([at(16, { 0: 'A', 5: 'B', 12: 'M', 13: 'E' }), at(16, { 1: 'C' })], { A: hero([S('blinding-glory', 3)]), B: foe([], { hp: 40 }), M: mon('mon.undead-warrior', { hp: 30 }), E: mon('mon.undead-warrior', { hp: 30 }), C: hero() });
    t.dice(...OK, [8, 2], [8, 3], [20, 2]).act('item:0');
    expect([lost(t, 'B'), 30 - t.u('M').hp, t.u('E').hp, lost(t, 'C'), t.left]).toEqual([5, 5, 30, 0, 0]);
    expect(['B', 'M', 'E', 'C'].map((k) => [conds(t, k), sum(t.s, 'sight', t.id(k))])).toEqual([[['blinded'], 2], [['blinded'], 2], [[], 0], [[], 0]]);
    t.free().end().round();
    expect(['B', 'M'].map((k) => [conds(t, k), sum(t.s, 'sight', t.id(k))])).toEqual([[[], 0], [[], 0]]);
  });
  it('scr.divine.t3.scroll-of-judgement (4631): Temporary HP is no HP for the limit, AV and Resistance save nobody, 9" is too far, and a rule that keeps one in play still works', () => {
    const tough = made('pot.t2.tough#close-3', 'pot.t2.tough', { mods: [{ q: 'resist', v: 'all' }, { q: 'reduceLoss', v: 5 }] });
    const t = open(['A.B......E'], { A: hero([S('judgement', 3)]), B: foe([], { hp: 12, thp: 9, av: 9 }), E: foe() });
    put(t, 'B', tough); expect(t.no('item:0', 'E')).toBeTruthy();
    t.dice(...OK, [20, 4]).act('item:0', 'B');
    expect([t.u('B').hp, t.evs('damage').length, t.left]).toEqual([0, 0, 0]);
    const u = open(['A.B'], { A: hero([S('judgement', 3)]), B: foe([], { hp: 13 }) });
    u.dice(...OK, ...dice(8, 6, 2), [20, 4]).act('item:0', 'B');
    expect([u.u('B').hp, u.evs('damage').length, u.left]).toEqual([0, 1, 0]);
    const r = open(['A.R'], { A: hero([S('judgement', 3)]), R: mon('mon.ashen-revenant', { hp: 12 }) });
    r.dice(...OK).act('item:0', 'R');
    expect([r.u('R').at, r.evs('damage').length]).toEqual(['in', 0]);
  });
  for (const [n, tier, line, r] of [['sanctuary', 1, 4566, WARD], ['sanctuary-aura', 2, 4599, 'fx.scroll-3.veil-4'], ['mass-sanctuary', 3, 4615, 'fx.scroll-3.veil-6']] as [string, number, number, string][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): a Special Ability of the warded one ends it, but a Shift does not, nor a Reaction, which the book names beside Special Abilities (1938, 7152)`, () => {
      const act = made(`tal.close-3.act-${n}`, `tal.close-3.act-${n}`, { acts: [{ id: 'go', cost: { ap: 1 }, do: [{ op: 'thp', to: 'self', n: 2 }] }] });
      const rx = made(`tal.close-3.rx-${n}`, `tal.close-3.rx-${n}`, { reacts: [{ id: 'close3', name: 'Close Three', on: 'declare', protects: 'self', cost: { ap: 1 }, if: 'atk.attack', effect: { k: 'reduce', roll: '2' } }] });
      const t = table({ rows: ['A.B.....', '........'], who: { A: hero([], { ap: 9 }), B: foe(['wpn.shortbow'], { ap: 9 }) } });
      put(t, 'A', r); put(t, 'A', act); put(t, 'A', rx); t.start('A').shift(0, 1);
      expect(holds(t, 'A', r)).toBe(true);
      t.act(`ability:${act}#act.go`);
      expect([t.u('A').thp, holds(t, 'A', r)]).toEqual([2, false]);
      const v = table({ rows: ['A.B.....', '........'], who: { A: hero([], { ap: 9 }), B: foe(['wpn.shortbow'], { ap: 9 }) } });
      if (r !== WARD) { put(v, 'A', r); put(v, 'A', rx); v.start('B').say('Close Three').act('attack:0', 'A'); expect([v.u('A').ap, holds(v, 'A', r)]).toEqual([8, true]); }
    });
  }
  for (const [n, tier, line, r] of [['sanctuary-aura', 2, 4599, 4], ['mass-sanctuary', 3, 4615, 6]] as [string, number, number, number][]) {
    it(`scr.divine.t${tier}.scroll-of-${n} (${line}): a Special Ability cannot choose the ally from farther than ${r}", and can from ${r}"`, () => {
      const hex = made(`tal.close-3.hex-${r}`, `tal.close-3.hex-${r}`, { acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'cond', to: 't0', c: 'slowed' }] }] });
      const t = open([at(20, { 0: 'A', 1: 'C', [1 + r]: 'E', [2 + r]: 'B' })], { A: hero([S(n, tier)]), C: hero(), E: foe([], { ap: 9 }), B: foe([], { ap: 9 }) });
      put(t, 'E', hex); put(t, 'B', hex);
      t.dice(...OK).act('item:0').free().end().start('B');
      expect([t.no(`ability:${hex}#act.go`, 'C') !== null, t.no(`ability:${hex}#act.go`, 'A') !== null]).toEqual([true, true]);
      t.end().start('E'); expect(t.no(`ability:${hex}#act.go`, 'C')).toBeNull();
    });
  }
});
