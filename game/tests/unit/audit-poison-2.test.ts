// The independent audit of poison-2: what a careless reading of 4311 to 4399 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { best, hasCond, sum } from '../../src/engine/query.ts';
import { attach, canReact, speed } from '../../src/engine/unit.ts';
import { mayContest } from '../../src/engine/object.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('poison-1', 'poison-2', 'potion-1', 'ancestries', 'general', 'arcane-1', 'divine-1', 'class-5', 'scroll-1', 'monsters-basic', 'psychic-1'); });

const P = 'psn.', DART = 'power:pow.arcane.arcane-dart', RES = 'anc.dwarf.dwarven-resilience';
const bag = (l: string[]) => l.map((e, i) => ({ e, q: 1, ...(i === 0 && e === 'wpn.longsword' ? { slot: 'main' as const } : {}) }));
/** B, whom A strikes: 20 HP and no armour. */
const foe = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ap: 9, ...x, rec: { items: bag(items), ...x.rec } });
const mage = (...powers: string[]): Who => foe([], { nrg: 6, rec: { cls: 'cls.wizard', lvl: 3, powers: ['pow.arcane.arcane-dart', ...powers] } });
const beast = (m: string, x: Partial<Who> = {}): Who => ({ m, av: 0, hp: 60, ...x });
const ALLY: Who = { plain: [0, 0, 0, 0], side: 1, ap: 9 };
/** A holds a Longsword (1d10, +3 STR) and these poisons, and has coated it with the first. */
const open = (poisons: string[], b: Who = foe(), rows = ['.AB.......', '..........', '..........'], who: Record<string, Who> = {}): Table =>
  table({ rows, who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, ...poisons.map((p) => ({ e: P + p, q: 1 }))] } }, B: b, ...who } }).start('A').act('item:1', { o: [0] });
type D = [number, number][];
const x = (n: number, d: number, f = 2): D => Array.from({ length: n }, () => [d, f]);
/** The blow shows 5, so 8 damage, and then come the dice of the poison and whatever follows. */
const hit = (t: Table, dice: D): Table => { t.dice([10, 5], ...dice).act('attack:0', 'B'); expect(t.left).toBe(0); return t.free(); };
const lost = (t: Table, k = 'B'): number => t.u(k).hpMax - t.u(k).hp;
const offers = (t: Table, from: number, word: string): boolean => JSON.stringify(t.asked.slice(from)).toLowerCase().includes(word);
const lastCheck = (t: Table): any => t.evs('check').at(-1);
const shaken = (t: Table): boolean => !!(t.u('B').mon?.shaken || t.u('B').mon?.shakenNow);
const BOSS = 'mon.the-broodmother-prime', BIG = ['.AB........', '...........', '...........', '...........'];

describe('audit of Tier 2', () => {
  for (const [id, line, n, d] of [['t2.serpents-bite', 4355, 2, 4], ['t2.moonadder-venom', 4366, 1, 6], ['t3.sorrow-sap', 4388, 1, 6]] as const) {
    it(`psn.${id} (${line}): their own potion heals nothing this round, and the next one does`, () => {
      const t = hit(open([id], foe(['pot.t1.healing-potion', 'pot.t1.healing-potion'])), x(n, d)).end().start('B'), was = lost(t);
      if (t.no('item:0', 'B') === null) t.act('item:0', 'B');
      expect(lost(t)).toBe(was);
      t.end().round().start('B').dice([6, 3]).act('item:1', 'B');
      expect(lost(t)).toBe(was - 3);
    });
  }
  it('psn.t2.paralytic-oil (4356): a Boss keeps its Speed and is shaken, and a Hero cannot take a step', () => {
    const boss = open(['t2.paralytic-oil'], beast(BOSS), BIG), was = speed(boss.s, boss.u('B'));
    boss.free().act('attack:0', 'B');
    expect([hasCond(boss.u('B'), 'immobilized'), speed(boss.s, boss.u('B')), shaken(boss)]).toEqual([false, was, true]);
    const t = hit(open(['t2.paralytic-oil']), x(1, 6)).end().start('B');
    expect(() => t.move(3, 0)).toThrow();
  });
  it('psn.t2.blinding-toxin (4357): a target 2" away can be seen, and one 3" away cannot', () => {
    const t = hit(open(['t2.blinding-toxin'], mage(), ['.AB.C.....', ...Array(3).fill('..........'), '..........'], { C: { plain: [0, 0, 0, 0] } }), x(1, 6)).end().start('B');
    expect(t.no(DART, 'C')).toBe(null);
    t.set((s) => { s.units[t.id('C')].sq = t.sq(5, 0); });
    expect(t.no(DART, 'C')).toBeTruthy();
  });
  it('psn.t2.mindfog-extract (4358): the Casting Check has 1 less, and STR and DEX keep their value', () => {
    const t = hit(open(['t2.mindfog-extract'], mage()), []).end().start('B').act(DART, 'A');
    expect(lastCheck(t).mod).toBe(-1);
    expect([sum(t.s, 'str', t.id('B')), sum(t.s, 'dex', t.id('B'))]).toEqual([0, 0]);
  });
  it('psn.t2.nightshade-distillate (4359): the last AP goes at once, so the next blow meets no Dodge', () => {
    const t = hit(open(['t2.nightshade-distillate'], foe([], { ap: 1 })), x(1, 4)), n = t.asked.length;
    expect(t.u('B').ap).toBe(0);
    t.act('attack:0', 'B');
    expect(offers(t, n, 'dodge')).toBe(false);
  });
  it('psn.t2.crimsonroot-poison (4360), psn.t2.rotsting-gel (4368): only the worst penalty on AV from items counts (3421)', () => {
    const t = open(['t2.rotsting-gel', 't2.crimsonroot-poison'], foe([], { av: 3 }));
    hit(t, x(2, 4));
    expect(sum(t.s, 'av', t.id('B'))).toBe(-1);
    t.act('item:2', { o: [0] }).act('attack:0', 'B');
    expect(sum(t.s, 'av', t.id('B'))).toBe(-2);
    t.end().round();
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
  });
  it('psn.t2.seastrider-venom (4361): an ally can neither slide nor teleport them, and an enemy can', () => {
    const t = hit(open(['t2.seastrider-venom'], foe(), ['.AB.......', '..........', '........C.'], { C: ALLY }), x(2, 4)), at = t.u('B').sq;
    const go = (by: string): number => { t.run((g) => { g.push('forced', { u: t.id('B'), k: 'slide', d: 1, dir: 4, by: t.id(by), sid: -1 }); }); return t.u('B').sq; };
    expect(go('C')).toBe(at);
    t.run((g) => { g.push('place', { u: t.id('B'), sq: t.sq(6, 0), by: t.id('C'), k: 'teleport' }); });
    expect(t.u('B').sq).toBe(at);
    expect(go('A')).not.toBe(at);
  });
  it('psn.t2.frostcap-extract (4362): Slowed keeps its own duration, through the end of the round to the end of their next activation (1982)', () => {
    const t = hit(open(['t2.frostcap-extract'], foe([], { rules: [RES] })), x(1, 4)).end().round();
    expect(lost(t)).toBe(10); // Dwarven Resilience takes nothing from ice
    expect(hasCond(t.u('B'), 'slowed')).toBe(true);
    t.start('B').end();
    expect(hasCond(t.u('B'), 'slowed')).toBe(false);
  });
  it("psn.t2.widows-mercy (4363): B neither parries nor strikes at A's back this round, and does both the next", () => {
    const t = hit(open(['t2.widows-mercy'], foe(['wpn.longsword'], { hp: 60 })), x(1, 6));
    let n = t.asked.length;
    t.act('attack:0', 'B').move(0, 2);
    expect(offers(t, n, 'react')).toBe(false);
    t.end().round().start('A').move(1, 0);
    n = t.asked.length;
    t.act('attack:0', 'B');
    expect(offers(t, n, 'parry')).toBe(true);
    n = t.asked.length;
    t.move(0, 2);
    expect(offers(t, n, 'reflex')).toBe(true);
  });
  it('psn.t2.bonechip-toxin (4364): a Power is no attack and rolls as always', () => {
    const t = hit(open(['t2.bonechip-toxin'], mage('pow.arcane.arcane-bolt')), x(1, 6)).end().start('B');
    const n = t.evs('damage.roll').length;
    for (let i = 0; i < 9 && t.evs('damage.roll').length === n; i++) t.set((s) => { s.units[t.id('B')].ap = 9; }).act(DART, 'A');
    expect(t.evs('damage.roll').length).toBeGreaterThan(n);
    expect((t.evs('damage.roll').at(-1) as any).dis).toEqual([]);
  });
  it('psn.t2.manticore-draught (4365): a Monster that has lost HP is not Wounded', () => {
    const t = hit(open(['t2.manticore-draught'], beast('mon.dire-wolf', { hp: 15 })), x(1, 6));
    expect(t.u('B').hp).toBe(15 - 8 - 2);
  });
  it('psn.t2.slytongue-resin (4367): a scroll is still read (R-101)', () => {
    const b = mage();
    b.rec!.items = [{ e: 'scr.arcane.t1.scroll-of-arcane-bolt', q: 1 }];
    const t = hit(open(['t2.slytongue-resin'], b), x(1, 6)).end().start('B');
    expect(t.no(DART, 'A')).toBeTruthy();
    expect(t.no('item:0', 'A')).toBe(null);
  });
  it('psn.t2.slytongue-resin (4367), psn.t3.soulrot-venom (4385): a Reaction Power is a Power, so it cannot answer the next blow', () => {
    const next = (p: string, d: D): string => { const t = hit(open([p], { ...mage('pow.arcane.shield-pulse'), hp: 60 }), d), n = t.asked.length; t.act('attack:0', 'B'); return JSON.stringify(t.asked.slice(n)); };
    expect(next('t3.wyvern-poison', x(2, 6))).toContain('pow.arcane.shield-pulse');
    expect(next('t2.slytongue-resin', x(1, 6))).not.toContain('pow.arcane.shield-pulse');
    expect(next('t3.soulrot-venom', x(1, 8))).not.toContain('pow.arcane.shield-pulse');
  });
  it('psn.t2.gloomcap-venom (4369): 6" is seen, 7" is not, and others still see them', () => {
    const t = hit(open(['t2.gloomcap-venom'], mage(), ['.AB.....C...', ...Array(6).fill('............'), '............'], { C: { ...mage(), side: 0 } }), x(1, 6)).end().start('B');
    expect(t.no(DART, 'C')).toBe(null);
    t.set((s) => { s.units[t.id('C')].sq = t.sq(9, 0); });
    expect(t.no(DART, 'C')).toBeTruthy();
    t.end().start('C');
    expect(t.no(DART, 'B')).toBe(null);
  });
  it('psn.t2.ironthorn-extract (4370): neither Push nor Trip, both possible in the next round', () => {
    const t = hit(open(['t2.ironthorn-extract'], foe()), x(2, 4)).end().start('B');
    expect([t.no('push', 'A'), t.no('trip:-1', 'A')].every((n) => /Ironthorn/.test(n ?? ''))).toBe(true);
    t.end().round().start('B');
    expect([t.no('push', 'A'), t.no('trip:-1', 'A')]).toEqual([null, null]);
  });
  it('psn.t2.razorbloom-toxin (4371): two doses cost 1 HP at the end of the round, not 2 (500), and AV does not help', () => {
    const t = open(['t2.razorbloom-toxin', 't2.razorbloom-toxin'], foe([], { hp: 60, av: 2 }));
    hit(t, x(2, 4)).act('item:2', { o: [0] }).act('attack:0', 'B').end();
    const was = t.u('B').hp;
    t.round();
    expect(t.u('B').hp).toBe(was - 1);
  });
  it('psn.t2.pale-dream-venom (4372): the target alone, not the ally beside them, and it may still fight', () => {
    const t = hit(open(['t2.pale-dream-venom'], foe(), ['.ABC......'], { C: ALLY }), x(1, 6));
    expect([mayContest(t.s, t.u('B')), mayContest(t.s, t.u('C'))]).toEqual([false, true]);
    expect(t.end().start('B').no('push', 'A')).toBe(null);
  });
  it('psn.t2.sable-mucus (4373): Dodge is no Power or Special Ability Check', () => {
    const t = hit(open(['t2.sable-mucus']), x(1, 6)).say('react.dodge').act('attack:0', 'B');
    expect(lastCheck(t).dis).not.toContain('Sable Mucus');
  });
  it('psn.t2.thornmantle-oil (4374): the way through an ally is open again in the next round', () => {
    const t = hit(open(['t2.thornmantle-oil'], foe(), ['ABCD......', '##.#......'], { C: ALLY, D: ALLY }), x(2, 6)).end().start('B');
    expect(() => t.move(4, 0)).toThrow();
    t.end().round().start('B').move(4, 0);
    expect(t.u('B').sq).toBe(t.sq(4, 0));
  });
});

describe('audit of Tier 3', () => {
  for (const [id, line] of [['t3.assassins-essence', 4380], ['t3.wyvern-poison', 4383]] as const) {
    it(`psn.${id} (${line}): AV takes from the blow alone, and Dwarven Resilience takes 1 of the sum, not 1 of each die`, () => {
      expect(lost(hit(open([id], foe([], { av: 3, rules: [RES] })), x(2, 6, 4)))).toBe(8 - 3 + 8 - 1);
    });
  }
  it('psn.t3.deathspore-resin (4381): a Hireling is no Hero, and goes; the blow alone may have been enough', () => {
    const t = hit(open(['t3.deathspore-resin'], { hire: 'hire.sellsword', side: 1, hp: 3, av: 0 } as Who), x(2, 6));
    expect(t.u('B').at).not.toBe('in');
    expect(t.evs('defeat').length + t.evs('dead').length + t.evs('leave').length + t.evs('zero').length).toBeGreaterThan(0);
  });
  it('psn.t3.vampiric-toxin (4382): 7 Temporary HP stay 7 (1586), and 5 do not raise 3 to 8', () => {
    const t = open(['t3.vampiric-toxin']).set((s) => { s.units[0].thp = 7; });
    expect(hit(t, x(2, 4)).u('A').thp).toBe(7);
    const u = open(['t3.vampiric-toxin']).set((s) => { s.units[0].thp = 3; });
    expect(hit(u, x(2, 4)).u('A').thp).toBe(5);
  });
  it('psn.t3.deep-elf-sleep-poison (4384): a Dwarf has Advantage against the poison, an Elf never sleeps, and a Boss is shaken', () => {
    const dwarf = hit(open(['t3.deep-elf-sleep-poison'], foe([], { rules: [RES] })), [...x(2, 6), [20, 2], [20, 18]]);
    expect(hasCond(dwarf.u('B'), 'sleeping')).toBe(false);
    const boss = open(['t3.deep-elf-sleep-poison'], beast(BOSS), BIG).free().act('attack:0', 'B');
    expect([hasCond(boss.u('B'), 'sleeping'), shaken(boss)]).toEqual([false, true]);
    const elf = open(['t3.deep-elf-sleep-poison'], foe([], { rules: ['rule.6-8.fey-ancestry'] }));
    elf.dice([10, 5], [6, 2], [6, 2], [20, 2]).act('attack:0', 'B').free();
    expect(hasCond(elf.u('B'), 'sleeping')).toBe(false);
  });
  it('psn.t3.soulrot-venom (4385): a Monster has no AI Steps and no ability in place of its attack, but attacks', () => {
    const b = mage();
    b.rec!.items = [{ e: 'scr.arcane.t1.scroll-of-arcane-bolt', q: 1 }];
    const s = hit(open(['t3.soulrot-venom'], b), x(1, 8)).end().start('B');
    expect(s.no('item:0', 'A')).toBe(null);
    const t = hit(open(['t3.soulrot-venom'], beast('mon.satyr-reveler')), x(1, 8)).move(5, 2).end();
    const at = t.u('B').sq;
    t.start('B');
    expect((t.evs('ai').at(0) as any).none).toBe('rule');
    expect(hasCond(t.u('A'), 'sleeping')).toBe(false);
    expect(t.u('B').sq).not.toBe(at); // the normal movement goes on
  });
  it('psn.t3.ghost-lotus (4386): through a wall in a Move, and nobody 2" away can aim at them', () => {
    const t = hit(open(['t3.ghost-lotus'], foe(), ['.AB#......', '####.....C'], { C: { ...mage(), side: 0 } }), x(2, 6)).end().start('B');
    expect(() => t.move(3, 0)).toThrow();
    t.move(4, 0).end().set((s) => { s.units[t.id('C')].sq = t.sq(7, 0); }).start('C');
    expect(t.no(DART, 'B')).toBeTruthy();
    const m = hit(open(['t3.ghost-lotus'], beast('mon.dire-wolf')), x(2, 6)).end(), hp = m.u('A').hp;
    m.start('B');
    expect(m.u('A').hp).toBe(hp);
  });
  it('psn.t3.dragonbile (4387): enchanted and special items are spared, and Boots are neither Chest nor Hands', () => {
    const t = open(['t3.dragonbile'], foe([], { hp: 5, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main', qual: ['qual.w.enchanted-1'] }, { e: 'arm.leather', q: 1, qual: ['qual.a.enchanted-1'] }, { e: 'pot.t1.healing-potion', q: 1 }] } }));
    t.free().act('attack:0', 'B');
    expect(t.u('B').hp).toBeLessThan(5);
    expect(t.u('B').items.map((i) => i.q)).toEqual([1, 1, 1]);
    const w = open(['t3.dragonbile'], foe([], { hp: 5, rec: { items: [{ e: 'arm.leather', q: 1, slot: 'chest', qual: ['qual.a.masterwork'] }] } }));
    w.free().act('attack:0', 'B');
    expect(w.u('B').items.reduce((n, i) => n + i.q, 0)).toBe(1); // RC532 4457: "An item with an Item Quality and a special item are not mundane."
    const p = open(['t3.dragonbile'], foe([], { hp: 5, rec: { items: [{ e: 'arm.leather', q: 1, slot: 'chest' }] } }));
    p.free().act('attack:0', 'B');
    expect(p.u('B').items.reduce((n, i) => n + i.q, 0)).toBe(0);
  });
  it("psn.t3.kings-bane (4389): -2 on Dodge as well, only the worst of two penalties counts (3421), and it ends with the round", () => {
    const t = open(['t1.carrion-kiss', 't3.kings-bane'], foe([], { hp: 60 }));
    hit(t, x(1, 4)).act('item:2', { o: [0] }).act('attack:0', 'B').say('react.dodge').act('attack:0', 'B');
    expect(lastCheck(t).mod).toBe(-2);
    t.end().round().start('A').say('react.dodge').act('attack:0', 'B');
    expect(lastCheck(t).mod).toBe(0);
  });
  it('psn.t3.mindlock-venom (4390): only Powers of the highest Tier are offered', () => {
    const t = open(['t3.mindlock-venom'], mage('pow.arcane.arcane-bolt', 'pow.arcane.ice-ray'));
    t.free().act('attack:0', 'B');
    const q = JSON.stringify(t.asked.filter((a) => a.title.includes('Mindlock')));
    expect(q).toContain('Ice Ray');
    expect(q).not.toContain('Arcane Dart');
  });
  it('psn.t3.gravetide-ichor (4391): 4d6 in place of 2d6, never six dice', () => {
    // Every Undead of 9.7 is Immune to poison, so A gets past that here. Without it, nothing of the poison counts (4322).
    const shut = hit(open(['t3.gravetide-ichor'], beast('mon.zombie')), x(4, 6));
    expect(shut.u('B').hp).toBe(60 - 8);
    C.addRule('fx.audit-poison-2.through', 'fx.audit-poison-2.through', { name: 'Through', mods: [{ q: 'ignoreImmune', v: 'poison' }] } as never);
    const t = open(['t3.gravetide-ichor'], beast('mon.zombie')).run((g) => { attach(g, g.s.units[0], 'fx.audit-poison-2.through', 0, undefined); });
    hit(t, x(4, 6));
    expect(t.u('B').hp).toBe(60 - 8 - 8);
  });
  it('psn.t3.raptor-venom (4392): the Shift is optional, leaves without a Reflex Attack, and costs no AP', () => {
    const t = open(['t3.raptor-venom'], beast('mon.dire-wolf'), ['....AB....', '..........']), ap = t.u('A').ap, n = t.evs('attack').length;
    t.say('1,0', '[1,0]', 'yes').dice([10, 5], ...x(2, 6)).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(t.u('A').ap).toBe(ap - 1);
    expect(t.evs('attack').length).toBe(n + 1);
    const q = t.asked.concat(t.ask ? [t.ask] : []);
    expect(JSON.stringify(q).length).toBeGreaterThan(2);
  });
  it('psn.t3.hexblood-distillate (4393): one of two bonuses ends, and neither armour nor a hindrance is one', () => {
    const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t3.hexblood-distillate', q: 1 }] } },
      B: foe(['pot.t2.potion-of-arcane-armour', 'pot.t2.potion-of-recklessness'], { hp: 60 }) } });
    t.start('B').act('item:0').act('item:1').end();
    const n = t.u('B').rules.length;
    t.start('A').act('item:1', { o: [0] }).free().act('attack:0', 'B');
    expect(t.u('B').rules.length).toBe(n - 1);
  });
  it('psn.t3.leviathan-ink (4394): who cannot be Immobilized still becomes Prone, and so does a Boss', () => {
    const t = hit(open(['t3.leviathan-ink'], foe([], { rules: ['gen.acrobatic'] })), x(2, 6));
    expect([hasCond(t.u('B'), 'immobilized'), hasCond(t.u('B'), 'prone')]).toEqual([false, true]);
    const boss = open(['t3.leviathan-ink'], beast(BOSS), BIG).free().act('attack:0', 'B');
    expect([hasCond(boss.u('B'), 'immobilized'), shaken(boss)]).toEqual([false, true]);
  });
  it('psn.t3.black-gale-toxin (4395): toward the south, 1" only, or not at all', () => {
    const rows = ['.AB.......', '..........', '..........', '..........'], one = open(['t3.black-gale-toxin'], foe(), rows), at = one.u('B').sq;
    one.say('South, 1').dice([10, 5], ...x(2, 6)).act('attack:0', 'B');
    expect(one.u('B').sq).toBe(one.sq(2, 1));
    const none = open(['t3.black-gale-toxin'], foe(), rows);
    none.dice([10, 5], ...x(2, 6)).act('attack:0', 'B');
    expect(none.u('B').sq).toBe(at);
  });
  it('psn.t3.cinder-asp-venom (4396): the Immune to poison take the fire, and do not burn (4322)', () => {
    const t = hit(open(['t3.cinder-asp-venom'], beast('mon.undead-warrior')), x(4, 6));
    expect([t.u('B').hp, hasCond(t.u('B'), 'burning')]).toEqual([60 - 8 - 8, false]);
  });
  it('psn.t3.hollowheart-oil (4397): Dimensional Step is a [0 AP] Action, an enemy still slides them, and they still Move and Shift', () => {
    const b = foe([], { nrg: 6, rec: { cls: 'cls.wizard', lvl: 3, talents: ['tal.wizard.dimensional-step'] } });
    const t = hit(open(['t3.hollowheart-oil'], b), x(2, 6));
    t.run((g) => { g.push('forced', { u: t.id('B'), k: 'slide', d: 1, dir: 4, by: t.id('A'), sid: -1 }); });
    expect(t.u('B').sq).toBe(t.sq(2, 1));
    t.end().start('B');
    expect(t.no('ability:tal.wizard.dimensional-step#act.blink', [4, 0])).toBeTruthy();
    t.move(4, 1).shift(5, 1);
    expect(t.u('B').sq).toBe(t.sq(5, 1));
    t.end().round().start('B');
    expect(t.no('ability:tal.wizard.dimensional-step#act.blink', [4, 0])).toBe(null);
  });
  it("psn.t3.hollowheart-oil (4397): the Satyr Reveler's Fleet is movement through a Special Ability (7911), so it does not Shift after its attack", () => {
    const rows = ['.AB.cc....', '....cc....', '..........'], shifts = (p: string, n: number): number => { const t = hit(open([p], beast('mon.satyr-reveler'), rows), x(n, 6)).end(); t.start('B'); return t.last.concat(t.ev).filter((e: any) => /^move/.test(e.t) && e.mode === 'shift').length; };
    expect(shifts('t3.assassins-essence', 2)).toBeGreaterThan(0);
    expect(shifts('t3.hollowheart-oil', 2)).toBe(0);
  });
  it("psn.t3.hollowheart-oil (4397): the Gorebeak Bear's Charging Gore moves by an AI Step (7790), so the bear walks up and makes its Multi-Attack, and charges again once the round is over", () => {
    const rows = ['.AB...........', '..............', '..............'];
    // The Bear stands on two columns. A walks 5" away, and the Bear answers.
    const run = (p: string, wait: boolean): { t: Table; nats: string[]; moved: boolean } => {
      const t = hit(open([p], beast('mon.gorebeak-bear', { hp: 60 }), rows), x(2, 6));
      t.set((s) => { s.units[t.id('A')].hp = s.units[t.id('A')].hpMax = 200; });
      t.run((g) => { g.push('forced', { u: t.id('B'), k: 'push', d: 5, from: t.sq(0, 0), by: t.id('A'), sid: -1 }); });
      t.end(); if (wait) t.round();
      const n = t.ev.length, was = t.u('B').sq;
      t.start('B');
      const late = t.ev.slice(n);
      return { t, moved: t.u('B').sq !== was, nats: late.filter((e: any) => e.t === 'attack').map((e: any) => JSON.stringify(e)) };
    };
    const free = run('t3.assassins-essence', false), oiled = run('t3.hollowheart-oil', false), later = run('t3.hollowheart-oil', true);
    expect([free.moved, oiled.moved, later.moved]).toEqual([true, true, true]);
    expect([free.nats.length, oiled.nats.length, later.nats.length]).toEqual([1, 2, 1]);
  });
  it('psn.t3.hollowheart-oil (4397): the Shift that an item gives its user is stopped, and their Shift action is not', () => {
    // B, under the oil, strikes with Raptor Venom, which offers a Shift of 3".
    const go = (p: string): Table => {
      const t = hit(open([p], foe(['wpn.longsword', 'psn.t3.raptor-venom'])), x(2, 6)).end().start('B').act('item:1', { o: [0] });
      t.set((s) => { s.units[t.id('A')].hp = s.units[t.id('A')].hpMax = 200; });
      return t;
    };
    const shifts = (t: Table): boolean => { const n = t.asked.length, m = t.ev.length; t.act('attack:0', 'A'); return offers(t, n, 'shift') || t.ev.slice(m).some((e: any) => /^move/.test(e.t) && e.mode === 'shift'); };
    expect(shifts(go('t3.assassins-essence'))).toBe(true);
    const t = go('t3.hollowheart-oil');
    expect(shifts(t)).toBe(false);
    t.shift(3, 0);
    expect(t.u('B').sq).toBe(t.sq(3, 0));
  });
  it('psn.t3.hollowheart-oil (4397): the teleport of a potion is stopped for the round, and possible in the next', () => {
    const go = (p: string, wait: boolean): number => {
      const t = hit(open([p], foe(['pot.t2.oil-of-levitation'])), x(2, 6)).end();
      if (wait) t.round();
      t.start('B').say('yes');
      const n = t.asked.length, was = t.u('B').sq;
      if (t.no('item:0') === null) t.act('item:0');
      return t.u('B').sq !== was || t.asked.slice(n).some((a: any) => /where|teleport|levitation/i.test(a.title ?? '')) ? 1 : 0;
    };
    expect([go('t3.assassins-essence', false), go('t3.hollowheart-oil', false), go('t3.hollowheart-oil', true)]).toEqual([1, 0, 1]);
  });
  it('psn.t3.hollowheart-oil (4397): the AP of an ally\'s Focus Transfer is bonus AP, and is not gained', () => {
    const go = (p: string): number => {
      const c: Who = { plain: [0, 0, 3, 3], side: 1, ap: 9, nrg: 9, rec: { cls: 'cls.psion', lvl: 3, powers: ['pow.psychic.focus-transfer'] } };
      const t = hit(open([p], foe(), ['.ABC......'], { C: c }), x(2, 6)).end().start('C'), was = t.u('B').ap;
      for (let i = 0; i < 8; i++) { t.set((s) => { const u = s.units[t.id('C')]; u.ap = 9; u.nrg = 9; }); if (t.no('power:pow.psychic.focus-transfer', 'B') === null) t.act('power:pow.psychic.focus-transfer', 'B'); }
      return t.u('B').ap - was;
    };
    expect(go('t3.assassins-essence')).toBeGreaterThan(0);
    expect(go('t3.hollowheart-oil')).toBe(0);
  });
  it('psn.t3.widow-queen-venom (4398): the Healing Touch of an ally heals nothing, and their own potion does', () => {
    const c: Who = { plain: [0, 0, 0, 0], side: 1, ap: 9, nrg: 9, rec: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.healing-touch'] } };
    const t = hit(open(['t3.widow-queen-venom'], foe(['pot.t1.healing-potion']), ['.ABC......'], { C: c }), x(3, 6)).end().start('C');
    const heal = (): void => { for (let i = 0; i < 8; i++) { t.set((s) => { const u = s.units[t.id('C')]; u.ap = 9; u.nrg = 9; }); if (t.no('power:pow.divine.healing-touch', 'B') === null) t.act('power:pow.divine.healing-touch', 'B'); } };
    heal();
    expect(lost(t)).toBe(14);
    t.end().start('B').dice([6, 4]).act('item:0', 'B').free();
    expect(lost(t)).toBe(10);
    t.end().round().start('C');
    heal();
    expect(lost(t)).toBeLessThan(10);
  });
  it('psn.t3.starved-god-sap (4399): the last NRG spent against this very attack counts, and 1 NRG left keeps Reactions', () => {
    const one = hit(open(['t3.starved-god-sap'], { ...mage(), nrg: 1 }), x(2, 8));
    expect(canReact(one.s, one.u('B'))).toBe(true);
    const none = hit(open(['t3.starved-god-sap'], { ...mage(), nrg: 0 }), x(2, 8));
    expect(canReact(none.s, none.u('B'))).toBe(false);
    expect(best(none.s, 'sight', none.id('B'), 'min')).toBe(null);
  });
});

describe('the second sweep', () => {
  it("psn.t3.hollowheart-oil (4397): Hunter's Mark is a [0 AP] Action and waits for the next round, and the Shift of Nimble Escape does not happen", () => {
    const go = (p: string): Table => hit(open([p], foe(['wpn.shortbow'], { nrg: 6, rec: { items: bag(['wpn.shortbow']), cls: 'cls.ranger', talents: ['tal.ranger.hunters-mark'] } })), x(2, 6));
    const mark = 'ability:tal.ranger.hunters-mark#act.mark', t = go('t3.hollowheart-oil').end().start('B');
    expect(t.no(mark, 'A')).toBeTruthy();
    expect(t.end().round().start('B').no(mark, 'A')).toBeNull();
    expect(go('t3.assassins-essence').end().start('B').no(mark, 'A')).toBeNull();
    // Struck a second time, B may Shift away (R-141, owner).
    const flees = (p: string): boolean => { const g = hit(open([p], foe([], { rules: ['anc.goblin.nimble-escape'], hp: 200 })), x(2, 6)).set((s) => { s.units[1].used = {}; s.units[1].sq = s.units[0].sq + 1; }), was = g.u('B').sq; g.stop = true; g.act('attack:0', 'B'); for (let i = 0; i < 6 && g.ask && g.ask.point !== 'act'; i++) { const l = g.ask.options.filter((o) => !o.no), esc = /Nimble Escape/.test(g.ask.title); g.answer((l.find((o) => o.id === (esc ? 'yes' : 'no')) ?? l[0]).id); } return g.u('B').sq !== was; };
    expect([flees('t3.hollowheart-oil'), flees('t3.assassins-essence')]).toEqual([false, true]);
  });
});
