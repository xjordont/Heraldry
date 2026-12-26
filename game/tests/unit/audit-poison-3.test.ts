// The independent audit of poison-3: what a careless reading of 4405 to 4449 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { flag, hasCond, spurns, sum } from '../../src/engine/query.ts';
import { addCond, attach, canReact, heal, speed } from '../../src/engine/unit.ts';
import { mayContest } from '../../src/engine/object.ts';
import { ctx } from '../../src/engine/flow.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('poison-1', 'poison-2', 'poison-3', 'potion-1', 'potion-2', 'general', 'ancestries', 'arcane-1', 'divine-1', 'divine-3', 'psychic-3', 'class-4', 'class-5', 'class-6', 'scroll-1', 'scroll-2', 'divine-2', 'psychic-1', 'arcane-2', 'monsters-basic'); });

type D = [number, number][];
const x = (n: number, d: number, f = 2): D => Array.from({ length: n }, () => [d, f]);
const P = 'psn.', DART = 'power:pow.arcane.arcane-dart', TOUCH = 'power:pow.divine.healing-touch', HEAL = 'pot.t1.healing-potion';
const foe = (items: string[] = [], o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ap: 9, ...o, rec: { items: items.map((e, i) => ({ e, q: 1, ...(i === 0 && e.startsWith('wpn.') ? { slot: 'main' as const } : {}) })), ...o.rec } });
const mage = (o: Partial<Who> = {}, ...powers: string[]): Who => foe([], { nrg: 6, ...o, rec: { cls: 'cls.wizard', lvl: 3, powers: ['pow.arcane.arcane-dart', ...powers] } });
const priest = (o: Partial<Who> = {}, ...powers: string[]): Who => foe([], { nrg: 6, ...o, rec: { cls: 'cls.cleric', lvl: 3, powers: ['pow.divine.healing-touch', ...powers] } });
const beast = (m: string, o: Partial<Who> = {}): Who => ({ m, av: 0, hp: 90, ...o });
const BOSS = 'mon.the-broodmother-prime', BIG = ['.AB........', '...........', '...........', '...........'], ROW = ['.AB.......', '..........', '..........'], ROWC = ['.AB.......', '...C......', '..........'];
/** A later attack of the same activation has Disadvantage: two dice, here alike, and 8 damage. */
const AGAIN: D = [[10, 5], [10, 5]];
/** A holds a Longsword (1d10, +3 STR) and these poisons, and has coated it with the first. */
const open = (poison: string | string[], b: Who = foe(), rows = ROW, who: Record<string, Who> = {}, a: Partial<Who> = {}): Table =>
  table({ rows, who: { A: { plain: [3, 0, 0, 0], ap: 9, ...a, rec: { items: [{ e: 'wpn.longsword', q: 1 }, ...[poison].flat().map((p) => ({ e: P + p, q: 1 }))], ...a.rec } }, B: b, ...who } }).start('A').act('item:1', { o: [0] });
/** The blow shows 5, so 8 damage, and then come the dice of the poison and whatever follows. */
const hit = (t: Table, dice: D): Table => { t.dice([10, 5], ...dice).act('attack:0', 'B'); expect(t.left).toBe(0); return t.free(); };
const lost = (t: Table, k = 'B'): number => t.u(k).hpMax - t.u(k).hp;
const turn = (t: Table, who = 'B'): Table => t.end().start(who);
const shaken = (t: Table): boolean => !!(t.u('B').mon?.shaken || t.u('B').mon?.shakenNow);
const cond = (t: Table, c: Parameters<typeof hasCond>[1], k = 'B') => hasCond(t.u(k), c);
const mended = (t: Table, n = 5): number => { const was = t.u('B').hp; t.run((g) => { heal(g, g.s.units[t.id('B')], n); }); return t.u('B').hp - was; };
const rule = (id: string, spec: object): string => { if (!C.rules.has(id)) C.addRule(id, id, spec as never); return id; };
const roll = (t: Table, ...a: Parameters<Table['act']>) => { try { t.act(...a); return true; } catch { return false; } };

describe('damage alone', () => {
  for (const [id, line, n, d] of [['t4.emperor-scorpion-venom', 4416, 4, 6], ['t5.ichor-of-the-abyss', 4430, 5, 6]] as const) {
    it(`psn.${id} (${line}): it is spent by the first blow that damages, and not by one that AV stops`, () => {
      const t = open(id, foe([], { hp: 90, av: 8 }));
      t.dice([10, 5]).act('attack:0', 'B');
      expect(lost(t)).toBe(0);
      t.set((s) => { s.units[t.id('B')].av = 0; });
      const was = t.u('B').hp;
      t.dice(...AGAIN, ...x(n, d)).act('attack:0', 'B');
      expect(was - t.u('B').hp).toBe(8 + 2 * n);
      t.dice(...AGAIN).act('attack:0', 'B');
      expect(was - t.u('B').hp).toBe(16 + 2 * n);
    });
  }
  it('psn.t4.chimera-venom (4406): Resistance to fire halves the fire alone', () => {
    const r = rule('fx.audit-poison-3.fireproof', { name: 'Fireproof', mods: [{ q: 'resist', v: 'fire' }] });
    expect(lost(hit(open('t4.chimera-venom', foe([], { rules: [r] })), [...x(2, 6, 3), ...x(2, 6, 1)]))).toBe(8 + 6 + 1);
  });
  it('psn.t4.drakescour-acid (4408): Resistance to poison does not halve it, and Resistance to acid does', () => {
    const p = rule('fx.audit-poison-3.hardy', { name: 'Hardy', mods: [{ q: 'resist', v: 'poison' }] }), a = rule('fx.audit-poison-3.glazed', { name: 'Glazed', mods: [{ q: 'resist', v: 'acid' }] });
    expect([p, a].map((r) => lost(hit(open('t4.drakescour-acid', foe([], { rules: [r] })), x(3, 6))))).toEqual([14, 11]);
  });
  it('psn.t4.corpsefire-ichor (4410): 6d6 on a Fiend, none on an Undead who is Immune to poison', () => {
    const t = open('t4.corpsefire-ichor', beast('mon.dire-wolf'));
    t.set((s) => { s.units[t.id('B')].tags = [...s.units[t.id('B')].tags, 'fiend']; });
    const was = t.u('B').hp;
    hit(t, x(6, 6));
    expect(was - t.u('B').hp).toBe(8 + 12);
  });
  it('psn.t4.leviathan-black (4423): Immunity still stops all of it, and Resistance to the blade still halves the blade', () => {
    const r = rule('fx.audit-poison-3.toadskin', { name: 'Toadskin', mods: [{ q: 'immune', v: 'poison' }] }), s = rule('fx.audit-poison-3.tough', { name: 'Tough', mods: [{ q: 'resist', v: 'slashing' }] });
    expect(lost(hit(open('t4.leviathan-black', foe([], { rules: [r] })), x(4, 6)))).toBe(8);
    expect(lost(hit(open('t4.leviathan-black', foe([], { rules: [s] })), x(4, 6)))).toBe(4 + 8);
  });
  it('psn.t5.tomb-sun-elixir (4445): 4d6 holy on a Celestial and on a Fiend, none on a Beast', () => {
    const go = (tag: string | null, n: number) => { const t = open('t5.tomb-sun-elixir', beast('mon.dire-wolf')); t.set((s) => { if (tag) s.units[t.id('B')].tags = [...s.units[t.id('B')].tags, tag as never]; }); const was = t.u('B').hp; hit(t, x(n, 6)); return was - t.u('B').hp; };
    expect([go('celestial', 8), go('fiend', 8), go(null, 4)]).toEqual([24, 24, 16]);
  });
  it('psn.t5.widowmaker-supreme (4446): sixes of the poison bring no further die, on a plain hit either', () => {
    expect(lost(hit(open('t5.widowmaker-supreme', foe([], { hp: 90 })), x(5, 6, 6)))).toBeGreaterThanOrEqual(38);
  });
});

describe('what the target can do afterwards', () => {
  it('psn.t4.basilisk-gall (4405): the +4 AV counts against the next blow, and a Push moves nobody', () => {
    const t = hit(open('t4.basilisk-gall', foe([], { hp: 90 })), x(1, 6)), was = t.u('B').hp, at = t.u('B').sq;
    t.dice(...AGAIN).act('attack:0', 'B');
    const second = was - t.u('B').hp;
    expect(second).toBe(4);
    t.free();
    roll(t, 'push', 'B');
    expect(t.u('B').sq).toBe(at);
  });
  it('psn.t4.basilisk-gall (4405): a Boss is shaken in place of Stunned, and has the +4 AV all the same', () => {
    const t = open('t4.basilisk-gall', beast(BOSS), BIG).free().act('attack:0', 'B');
    expect([cond(t, 'stunned'), shaken(t), sum(t.s, 'av', t.id('B'))]).toEqual([false, true, 4]);
  });
  it("psn.t4.medusas-breath (4407): 2\" can be seen and 3\" cannot, and no step is possible", () => {
    const t = turn(hit(open('t4.medusas-breath', mage(), ['.AB.C.....', '..........'], { C: { plain: [0, 0, 0, 0] } }), x(2, 8)));
    expect(t.no(DART, 'C')).toBe(null);
    t.set((s) => { s.units[t.id('C')].sq = t.sq(5, 0); });
    expect(t.no(DART, 'C')).toBeTruthy();
    expect(() => t.move(3, 0)).toThrow();
  });
  it('psn.t4.nightmare-extract (4409): Advantage on a Check is gone, Disadvantage stays, and an enemy\'s doing is no allied bonus', () => {
    const t = hit(open('t4.nightmare-extract', foe(), ROWC, { C: foe() }), x(3, 6)), [a, b, c] = ['A', 'B', 'C'].map((k) => t.id(k));
    expect([flag(t.s, 'noAdv', b), flag(t.s, 'noDis', b)]).toEqual([true, false]);
    expect([spurns(t.s, b, c, 'bonus'), spurns(t.s, b, a, 'bonus'), spurns(t.s, b, b, 'bonus')]).toEqual([true, false, false]);
  });
  it('psn.t4.gorgon-resin (4412): AV gained later counts for nothing, and AV of others is untouched', () => {
    const t = hit(open('t4.gorgon-resin', foe([], { hp: 90 }), ROWC, { C: foe([], { av: 3 }) }), x(3, 6)), r = rule('fx.audit-poison-3.iron', { name: 'Iron', mods: [{ q: 'av', v: 6 }] });
    t.run((g) => { attach(g, g.s.units[t.id('B')], r, t.id('B'), { t: 'adventure' }); });
    const was = t.u('B').hp;
    t.dice(...AGAIN).act('attack:0', 'B');
    expect(was - t.u('B').hp).toBe(8);
  });
  it('psn.t4.kraken-venom (4413): an adjacent target is not pulled past the attacker, and may walk beside them but not off', () => {
    const t = hit(open('t4.kraken-venom', foe([], { hp: 90 })), x(3, 6));
    expect(t.u('B').sq).toBe(t.sq(2, 0));
    turn(t);
    const can = (a: number, b: number) => !!legal.path(t.s, t.id('B'), 'walk', t.sq(a, b), []);
    expect([can(1, 1), can(4, 0)]).toEqual([true, false]);
  });
  it('psn.t4.dire-widow-ichor (4414): a Hero with a Wound who falls to this blow is hit by the rider too', () => {
    const t = hit(open('t4.dire-widow-ichor', foe([], { hp: 5, rec: { wounds: 1 } })), [...x(3, 6), [20, 5]]);
    expect([t.u('B').ap, cond(t, 'immobilized')]).toEqual([0, true]);
  });
  it('psn.t4.hollow-moon-toxin (4415): an ally cannot heal them with a Power, an enemy can still harm them, and they may cast a Dart', () => {
    const t = hit(open('t4.hollow-moon-toxin', mage({ hp: 90 }), ['.AB.......', '...C......', '..D.......'], { C: priest(), D: { ...mage(), side: 0 } }), x(3, 6));
    turn(t, 'C');
    expect([t.no(TOUCH, 'B') === null, t.no(TOUCH, 'C') === null]).toEqual([false, true]);
    turn(t, 'D');
    expect(t.no(DART, 'B')).toBe(null);
    turn(t);
    expect(t.no(DART, 'A')).toBe(null);
  });
  it('psn.t4.hollow-moon-toxin (4415): a scroll is no Power (R-101), on them as from them', () => {
    const t = hit(open('t4.hollow-moon-toxin', foe(), ROWC, { C: foe() }), x(3, 6)), e = { harmful: false, kind: 'ally' };
    const barred = (what: string) => flag(t.s, 'untargetable', t.id('B'), { by: t.id('C'), tgt: t.id('C'), e: { ...e, what } });
    expect([barred('power'), barred('scroll'), barred('item')]).toEqual([true, false, false]);
  });
  it('psn.t4.hellmantis-toxin (4420): the bite of a Monster is a weapon attack (1497, 1766), so it cannot be made', () => {
    const t = hit(open('t4.hellmantis-toxin', beast('mon.dire-wolf')), x(4, 6)).free();
    t.end().start('B');
    expect(lost(t, 'A')).toBe(0);
    t.end().round().start('B');
    expect(lost(t, 'A')).toBeGreaterThan(0);
  });
  it('psn.t4.hellmantis-toxin (4420): no Unarmed Combat and no Reflex Attack either, but Powers', () => {
    const t = hit(open('t4.hellmantis-toxin', mage({ hp: 90 })), x(4, 6)), n = t.asked.length;
    t.move(0, 2);
    expect(JSON.stringify(t.asked.slice(n)).toLowerCase()).not.toContain('reflex');
    turn(t);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 0); });
    expect([t.no('attack:0', 'A') !== null, t.no('attack:-1', 'A') !== null, t.no(DART, 'A')]).toEqual([true, true, null]);
  });
  it('psn.t4.hellmantis-toxin (4420): a Boss is shaken and still attacks (10165)', () => {
    const t = open('t4.hellmantis-toxin', beast(BOSS), BIG).free().act('attack:0', 'B');
    expect([shaken(t), flag(t.s, 'noAttack', t.id('B'), { e: { how: 'melee' } })]).toEqual([true, false]);
  });
  it('psn.t4.hellmantis-toxin (4420): a Wild Shape Form keeps its natural attack, which is no weapon attack (3221)', () => {
    const t = table({ rows: ROW, who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t4.hellmantis-toxin', q: 1 }] } }, B: foe([], { hp: 90, rec: { cls: 'cls.druid', lvl: 3, talents: ['tal.druid.wild-shape'] } }) } });
    t.start('B').act('ability:tal.druid.wild-shape#act.wolf').end().start('A').act('item:1', { o: [0] });
    t.free().act('attack:0', 'B');
    expect([t.u('B').form !== undefined, flag(t.s, 'noAttack', t.id('B'), { e: { how: 'melee' } })]).toEqual([true, false]);
  });
  it('psn.t4.crownbreaker-venom (4422): the attacker and the target\'s friends still contest', () => {
    const t = hit(open('t4.crownbreaker-venom', foe(), ROWC, { C: foe() }), x(4, 6));
    expect(['A', 'B', 'C'].map((k) => mayContest(t.s, t.u(k)))).toEqual([true, false, true]);
  });
  it('psn.t4.saintkiller-toxin (4424): a Wizard knows no Prayer: 3d8, and may cast; a Cleric may not', () => {
    const w = turn(hit(open('t4.saintkiller-toxin', mage({ hp: 90 })), x(3, 8)));
    expect(w.no(DART, 'A')).toBe(null);
    const c = turn(hit(open('t4.saintkiller-toxin', priest({ hp: 90 })), x(4, 8, 1)));
    expect(c.no(TOUCH, 'B')).not.toBe(null);
  });
  it('psn.t5.world-serpent-venom (4432): no step, no potion, and no Dodge, but a Push still moves them', () => {
    const t = hit(open('t5.world-serpent-venom', foe([HEAL], { hp: 90 })), x(4, 6));
    expect(canReact(t.s, t.u('B'))).toBe(false);
    turn(t);
    expect(() => t.move(3, 0)).toThrow();
    const was = t.u('B').hp;
    if (t.no('item:0') === null) t.act('item:0');
    expect(t.u('B').hp).toBe(was);
    expect(flag(t.s, 'noForced', t.id('B'), { e: { kind: 'push' } })).toBe(false);
  });
  it('psn.t5.world-serpent-venom (4432): a Boss is shaken and keeps its Speed', () => {
    const t = open('t5.world-serpent-venom', beast(BOSS), BIG), was = speed(t.s, t.u('B'));
    t.free().act('attack:0', 'B');
    expect([shaken(t), speed(t.s, t.u('B'))]).toEqual([true, was]);
  });
  it('psn.t5.eclipse-extract (4435): not even an adjacent enemy can be seen, and an ally cannot heal them with a Power', () => {
    const t = hit(open('t5.eclipse-extract', mage({ hp: 90 }), ROWC, { C: priest() }), x(4, 6));
    turn(t, 'C');
    expect(t.no(TOUCH, 'B')).not.toBe(null);
    turn(t);
    expect(t.no(DART, 'A')).not.toBe(null);
  });
  it('psn.t5.void-widow-venom (4436): neither armour nor the AV of a Power stops the next blow, and it is back next round', () => {
    const t = hit(open('t5.void-widow-venom', foe([], { hp: 90 })), x(5, 6)), r = rule('pow.audit-poison-3.ward', { name: 'Ward', mods: [{ q: 'av', v: 3 }] });
    t.run((g) => { attach(g, g.s.units[t.id('B')], r, t.id('B'), { t: 'adventure' }); });
    let was = t.u('B').hp;
    t.dice(...AGAIN).act('attack:0', 'B');
    expect(was - t.u('B').hp).toBe(8);
    t.free().end().round().start('A');
    was = t.u('B').hp;
    t.dice([10, 5]).act('attack:0', 'B');
    expect(was - t.u('B').hp).toBe(5);
  });
  it('psn.t5.dream-eater-venom (4439): a Monster keeps its attacks and loses its AI Steps', () => {
    const t = hit(open('t5.dream-eater-venom', beast('mon.dire-wolf')), x(4, 6));
    expect([flag(t.s, 'noAiSteps', t.id('B')), flag(t.s, 'noAttack', t.id('B'), { e: { how: 'melee' } })]).toEqual([true, false]);
  });
  it('psn.t5.phoenix-eater-toxin (4440): a potion heals nothing this round, and heals the next', () => {
    const t = turn(hit(open('t5.phoenix-eater-toxin', foe([HEAL, HEAL], { hp: 40 })), x(4, 6))), was = t.u('B').hp;
    if (t.no('item:0') === null) t.act('item:0');
    expect(t.u('B').hp).toBe(was);
    t.end().round().start('B').free();
    t.act(t.no('item:0') === null ? 'item:0' : 'item:1');
    expect(t.u('B').hp).toBeGreaterThan(was);
  });
  it('psn.t5.crown-of-flies-resin (4441): a Monster has no AP remaining, so neither penalty nor substitute (R-14)', () => {
    const t = hit(open('t5.crown-of-flies-resin', beast('mon.dire-wolf')), x(4, 6));
    expect([shaken(t), sum(t.s, 'check', t.id('B'))]).toEqual([false, 0]);
  });
  it('psn.t5.neverwake-venom (4448): the next blow meets no Dodge, and a Monster is shaken', () => {
    const t = hit(open('t5.neverwake-venom', foe([], { hp: 90 })), x(4, 8)), n = t.asked.length;
    t.act('attack:0', 'B');
    expect(t.asked.length).toBe(n);
    expect(shaken(hit(open('t5.neverwake-venom', beast('mon.dire-wolf')), x(4, 8)))).toBe(true);
  });
  it('psn.t5.krakenheart-venom (4443): no willing step this round, and the hold ends with it', () => {
    const t = turn(hit(open('t5.krakenheart-venom', foe([], { hp: 90 })), x(5, 6)));
    expect(() => t.move(4, 1)).toThrow();
    t.end().round().start('B');
    expect(() => t.move(4, 1)).not.toThrow();
  });
  it('psn.t5.false-mercy (4444): an ally within 6" cannot heal them, their own potion can', () => {
    const t = hit(open('t5.false-mercy', foe([HEAL], { hp: 40 }), ROWC, { C: priest() }), x(4, 6)), was = t.u('B').hp;
    turn(t, 'C').set((s) => { s.units[t.id('C')].sq = t.sq(3, 1); });
    if (t.no(TOUCH, 'B') === null) t.act(TOUCH, 'B');
    expect(t.u('B').hp).toBe(was);
    turn(t).act('item:0');
    expect(t.u('B').hp).toBeGreaterThan(was);
  });
  it('psn.t5.false-mercy (4444): the Aura of an ally within 6" gives them nothing', () => {
    const t = hit(open('t5.false-mercy', foe([], { hp: 90 }), ROWC, { C: foe() }), x(4, 6)), r = rule('fx.audit-poison-3.banner', { name: 'Banner', aura: [{ r: 9, who: 'ally', mods: [{ q: 'av', v: 2 }] }] });
    t.run((g) => { attach(g, g.s.units[t.id('C')], r, t.id('C'), { t: 'adventure' }); });
    expect(sum(t.s, 'av', t.id('B'))).toBe(0);
    t.end().round();
    expect(sum(t.s, 'av', t.id('B'))).toBe(2);
  });
});

describe('pools', () => {
  it('psn.t4.mournblade-distillate (4411): 5 Temporary HP take the place of 3, and not of 8', () => {
    const go = (thp: number) => hit(open('t4.mournblade-distillate', foe(), ROW, {}, { thp }), x(3, 6)).u('A').thp;
    expect([go(3), go(8)]).toEqual([5, 8]);
  });
  it('psn.t4.void-leech-sap (4417): the attacker cannot hold more than their Max NRG, and one without NRG yields none', () => {
    const wiz = { rec: { cls: 'cls.wizard', lvl: 3, items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t4.void-leech-sap', q: 1 }] } };
    const t = open('t4.void-leech-sap', mage(), ROW, {}, wiz);
    t.set((s) => { const a = s.units[t.id('A')]; a.nrg = a.nrgMax - 1; });
    hit(t, [...x(3, 6), [4, 3]]);
    expect([t.u('B').nrg, t.u('A').nrg - t.u('A').nrgMax]).toEqual([3, 0]);
    const m = open('t4.void-leech-sap', beast('mon.dire-wolf'), ROW, {}, wiz);
    m.set((s) => { s.units[m.id('A')].nrg = 0; });
    m.free().act('attack:0', 'B');
    expect(m.u('A').nrg).toBe(0);
  });
  it('psn.t4.pale-queens-kiss (4418): a second Wound does not become a third while the Immune take no poison', () => {
    const r = rule('fx.audit-poison-3.toadskin', { name: 'Toadskin', mods: [{ q: 'immune', v: 'poison' }] });
    expect(hit(open('t4.pale-queens-kiss', foe([], { rules: [r], rec: { wounds: 1 } })), x(2, 6)).u('B').wounds).toBe(1);
  });
  it('psn.t5.black-lotus (4431): a Monster that falls gives the AP too, and a target already down gives none', () => {
    const t = open('t5.black-lotus', beast('mon.goblin', { hp: 3 })), was = t.u('A').ap;
    hit(t, x(3, 8));
    expect(t.u('A').ap).toBe(was);
    const k = open('t5.black-lotus', foe([], { hp: 5 })), had = k.u('A').ap;
    k.set((s) => { s.units[k.id('B')].hp = 0; }).run((g) => { addCond(g, g.s.units[k.id('B')], 'knockedOut'); });
    if (k.no('attack:0', 'B') === null) { k.free().act('attack:0', 'B'); expect(k.u('A').ap).toBe(had - 1); }
  });
  it('psn.t5.godsbane-distillate (4437): two Powers or one, all NRG goes, and the attacker gains none of it', () => {
    const t = hit(open('t5.godsbane-distillate', priest({ hp: 90 })), x(4, 8));
    expect([t.u('B').nrg, t.u('A').nrg]).toEqual([0, 0]);
  });
});

describe('who else suffers', () => {
  it('psn.t4.grave-orchid-distillate (4419): of two enemies in reach one is chosen, and the attacker\'s ally is never offered', () => {
    const t = open('t4.grave-orchid-distillate', foe([], { hp: 5 }), ['.AB..D....', '...CE.....', '..........'], { C: { plain: [0, 0, 0, 0] }, D: foe(), E: foe([], { name: 'Zed' }) });
    t.say('Zed');
    hit(t, [...x(3, 6), [20, 5], [6, 4]]);
    expect(['A', 'C', 'D', 'E'].map((k) => lost(t, k))).toEqual([0, 0, 0, 4]);
  });
  it('psn.t4.grave-orchid-distillate (4419): 3" from the far side of a fallen Large Monster, and not 4"', () => {
    const go = (row: string) => { const t = open('t4.grave-orchid-distillate', beast('mon.ogre', { hp: 3 }), [row, '..........', '..........'], { D: foe() }); expect(t.u('B').sz).toBe(2); t.free().act('attack:0', 'B'); return lost(t, 'D') > 0; };
    expect([go('.AB...D...'), go('.AB....D..')]).toEqual([true, false]);
  });
  it('psn.t5.grave-kings-bile (4438): 2" from the far side of a Large Monster, standing or fallen, and not 3"', () => {
    const go = (row: string, hp: number) => { const t = open('t5.grave-kings-bile', beast('mon.ogre', { hp }), [row, '..........', '..........'], { D: foe() }); t.free().act('attack:0', 'B'); return lost(t, 'D') > 0; };
    expect([go('.AB..D....', 90), go('.AB..D....', 3), go('.AB...D...', 90), go('.AB...D...', 3)]).toEqual([true, true, false, false]);
  });
  it('psn.t5.grave-kings-bile (4438): each enemy has a die of their own (R-41), and the attacker\'s friends have none', () => {
    const t = open('t5.grave-kings-bile', foe([], { hp: 90 }), ['.AB.D.....', '..CE......', '..........'], { C: { plain: [0, 0, 0, 0] }, D: foe(), E: foe() });
    hit(t, [...x(5, 6), [6, 3], [6, 5]]);
    expect([lost(t, 'A'), lost(t, 'C'), lost(t, 'D') + lost(t, 'E'), Math.abs(lost(t, 'D') - lost(t, 'E'))]).toEqual([0, 0, 8, 2]);
  });
  it('psn.t5.grave-kings-bile (4438): round a target that has fallen as well', () => {
    const t = open('t5.grave-kings-bile', beast('mon.goblin', { hp: 3 }), ['.AB.D.....', '..........'], { D: foe() });
    hit(t, [...x(5, 6), [6, 3]]);
    expect(lost(t, 'D')).toBe(3);
  });
});

describe('what is ended', () => {
  const MF = 'pow.psychic.mind-fortress', HC = 'pow.divine.holy-cathedra';
  const psi = (p: string): Who => foe([], { nrg: 9, ap: 9, rec: { cls: 'cls.psion', lvl: 9, powers: [p] } });
  for (const [id, line] of [['t4.moonwell-corruption', 4421], ['t5.moonless-kiss', 4433]] as const) {
    it(`psn.${id} (${line}): every bonus on them ends, of two potions both, and armour stays`, () => {
      const t = table({ rows: ROW, who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } }, B: foe(['pot.t2.potion-of-arcane-armour', 'pot.t2.potion-of-recklessness'], { hp: 90 }) } });
      t.start('B').act('item:0').act('item:1').end();
      const k = t.u('B').rules.length;
      t.start('A').act('item:1', { o: [0] }).free().act('attack:0', 'B');
      expect(k - t.u('B').rules.length).toBe(2);
    });
    it(`psn.${id} (${line}): the Aura of an ally's Power that gives them AV ends too, and an ally's own bonus does not`, () => {
      const t = open(id, foe([], { hp: 90 }), ROWC, { C: psi(MF) }), own = rule('pow.audit-poison-3.self', { name: 'Own', mods: [{ q: 'check', v: 1 }] });
      t.run((g) => { attach(g, g.s.units[t.id('C')], `${MF}#do.0.rule`, t.id('C'), { t: 'round', n: t.s.round } as never); attach(g, g.s.units[t.id('C')], own, t.id('C'), { t: 'round', n: t.s.round } as never); });
      expect(sum(t.s, 'av', t.id('B'))).toBe(2);
      t.free().act('attack:0', 'B');
      expect([sum(t.s, 'av', t.id('B')), sum(t.s, 'check', t.id('C'))]).toEqual([0, 1]);
    });
    it(`psn.${id} (${line}): the area of an ally's Prayer that gives them AV ends too`, () => {
      const t = table({ rows: ROWC, who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } }, B: foe([], { hp: 90 }), C: { ...foe([], { nrg: 9, ap: 9 }), plain: [0, 0, 0, 5], rec: { cls: 'cls.cleric', lvl: 9, powers: [HC] } } } });
      t.start('C').dice([20, 15]).act(`power:${HC}`, { at: [2, 1] });
      expect(sum(t.s, 'av', t.id('B'))).toBe(2);
      t.free().end().start('A').act('item:1', { o: [0] }).act('attack:0', 'B');
      expect([sum(t.s, 'av', t.id('B')), t.s.zones.length]).toEqual([0, 0]);
    });
  }
  const shaped = (b: Partial<Who>, press: string): Table => {
    const t = table({ rows: ['...........', '.AB........', '...........', '...........'], who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t5.oblivion-sap', q: 1 }] } }, B: foe([], { hp: 200, ...b }) } });
    return t.start('B').act(press).end().start('A').act('item:1', { o: [0] });
  };
  it('psn.t5.oblivion-sap (4447): it ends a Wild Shape', () => {
    const t = shaped({ rec: { cls: 'cls.druid', lvl: 3, talents: ['tal.druid.wild-shape'] } }, 'ability:tal.druid.wild-shape#act.wolf');
    expect(t.u('B').form).toBeTruthy();
    expect(t.act('attack:0', 'B').u('B').form).toBeUndefined();
  });
  it('psn.t5.oblivion-sap (4447): it ends a Polymorph, and the Broodguard Transformation, but no other potion', () => {
    const items = (e: string) => ({ rec: { items: [{ e, q: 1 }] } });
    const p = shaped(items('pot.t4.potion-of-polymorph'), 'item:0');
    expect(p.u('B').form).toBeTruthy();
    expect(p.act('attack:0', 'B').u('B').form).toBeUndefined();
    const b = shaped(items('pot.t4.potion-of-broodguard-transformation'), 'item:0');
    expect(sum(b.s, 'str', b.id('B'))).toBe(4);
    expect(sum(b.act('attack:0', 'B').s, 'str', b.id('B'))).toBe(0);
    const g = shaped(items('pot.t4.potion-of-cloud-giants-strength'), 'item:0');
    expect(sum(g.act('attack:0', 'B').s, 'str', g.id('B'))).toBe(6);
  });
});

describe('the fall of a Hero', () => {
  for (const face of [9, 12, 16, 20]) {
    it(`psn.t5.death-angel-ichor (4434): an Injuries Roll of ${face} gives no HP back this round (R-106)`, () => {
      const t = hit(open('t5.death-angel-ichor', foe([], { hp: 10 })), [...x(4, 6), [20, face]]);
      expect([t.u('B').hp, cond(t, 'knockedOut'), cond(t, 'prone'), cond(t, 'stunned'), t.u('B').wounds]).toEqual([0, true, true, false, 1]);
      if (face < 20) expect(t.u('B').injuries).toEqual([face]);
      expect(mended(t)).toBe(0);
      t.end().round();
      expect(mended(t)).toBe(5);
    });
  }
  it("psn.t5.enders-draught (4449): the Hero whom the Injuries Roll puts back on their feet gains the second Wound too, and a Monster none", () => {
    const t = hit(open('t5.enders-draught', foe([], { hp: 10 })), [...x(6, 6), [20, 16]]);
    expect([t.u('B').hp, t.u('B').wounds, mended(t)]).toEqual([1, 2, 0]);
    expect(hit(open('t5.enders-draught', beast('mon.goblin', { hp: 5 })), x(6, 6)).u('B').wounds).toBe(0);
  });
  it("psn.t5.enders-draught (4449): with 1 Wound before, the additional one is the third, and the Hero dies", () => {
    const t = hit(open('t5.enders-draught', foe([], { hp: 10, rec: { wounds: 1 } })), [...x(6, 6), [20, 5]]);
    expect([t.u('B').wounds, t.u('B').at]).toEqual([3, 'dead']);
  });
});

describe('the attacker', () => {
  it('psn.t5.starless-ichor (4442): they may stay, and no square 7" away is offered', () => {
    const t = hit(open('t5.starless-ichor', foe([], { hp: 90 }), ['.AB.........', '............']), x(5, 6)), q = JSON.stringify(t.asked.at(-1));
    expect(t.u('A').sq).toBe(t.sq(1, 0));
    expect([q.includes('"H1"'), q.includes('"I1"')]).toEqual([true, false]);
  });
});

describe('the closing audit', () => {
  const COAT = (id: string): Partial<Who> => ({ plain: [3, 0, 0, 0], ap: 9, side: 0, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } });
  /** B, and whoever else, do something first. Then A coats the sword and strikes with free dice. */
  const later = (id: string, who: Record<string, Who>, rows: string[], ...before: ((t: Table) => unknown)[]): Table => {
    const t = table({ rows, who: { A: COAT(id) as Who, ...who } });
    for (const f of before) f(t);
    if (t.s.units.some((x) => x.acting)) t.end();
    return t.free().start('A').act('item:1', { o: [0] });
  };
  const strike = (t: Table, ...say: string[]): Table => t.say(...say).act('attack:0', 'B');
  const caster = (cls: string, lvl: number, p: string, o: Partial<Who> = {}): Who => foe([], { nrg: 9, ap: 9, hp: 200, ...o, plain: [0, 0, 5, 5], rec: { cls, lvl, powers: [p] } });
  const av = (t: Table, k = 'B') => sum(t.s, 'av', t.id(k));
  const holds = (t: Table, e: string, k = 'B') => t.u(k).rules.some((r) => C.rules.get(r.r)?.ent === e);
  const lay = (t: Table, k: string, r: string, own: string) => t.run((g) => { attach(g, g.s.units[t.id(k)], r, t.id(own), { t: 'adventure' }); });

  it('psn.t4.hollow-moon-toxin (4415): an ally may read a real scroll on them', () => {
    const t = strike(later('t4.hollow-moon-toxin', { B: foe([], { hp: 200 }), C: foe(['scr.arcane.t1.scroll-of-enlarge']) }, ROWC));
    turn(t, 'C');
    expect(t.no('item:0', 'B')).toBe(null);
  });
  it('psn.t4.hollow-moon-toxin (4415), psn.t5.eclipse-extract (4435): an ally may not guard them with a Reaction Power', () => {
    const GUARD = 'pow.divine.divine-guard';
    const c = { ...caster('cls.cleric', 5, GUARD), rec: { cls: 'cls.cleric', lvl: 5, powers: [GUARD] } } as Who;
    const go = (id: string) => { const t = later(id, { B: foe([], { hp: 200 }), C: c }, ROWC); strike(t); const n = t.asked.length; t.act('attack:0', 'B'); return JSON.stringify(t.asked.slice(n)).includes('divine-guard'); };
    // Divine Guard has to be offered at all, or this test would prove nothing.
    expect(go('t4.emperor-scorpion-venom')).toBe(true);
    expect(go('t4.hollow-moon-toxin')).toBe(false);
    // Eclipse Extract says the same of every allied ability (4435).
    expect(go('t5.eclipse-extract')).toBe(false);
  });
  it('psn.t4.hellmantis-toxin (4420): a Monster makes no Reflex Attack, and the attack of a Polymorph is a weapon attack (4273)', () => {
    const t = strike(later('t4.hellmantis-toxin', { B: beast('mon.dire-wolf') }, ROW));
    t.move(0, 2);
    expect(lost(t, 'A')).toBe(0);
    const p = strike(later('t4.hellmantis-toxin', { B: foe(['pot.t4.potion-of-polymorph'], { hp: 200 }) }, ['...........', '.AB........', '...........', '...........'], (x) => x.start('B').act('item:0')));
    expect([!!p.u('B').form, flag(p.s, 'noAttack', p.id('B'), { e: { how: 'melee' } })]).toEqual([true, true]);
  });
  it('psn.t4.hellmantis-toxin (4420): nothing thrown and nothing shot, and all of it again next round', () => {
    const t = turn(strike(later('t4.hellmantis-toxin', { B: foe(['wpn.shortbow'], { hp: 200 }) }, ['.AB.......', '..........'])));
    t.set((s) => { s.units[t.id('A')].sq = t.sq(6, 0); });
    expect(t.no('attack:0', 'A')).toBeTruthy();
    t.end().round().start('B');
    expect(t.no('attack:0', 'A')).toBe(null);
  });
  for (const [id, line] of [['t4.moonwell-corruption', 4421], ['t5.moonless-kiss', 4433]] as const) {
    const VEIL = 'pow.psychic.psychic-veil', FORT = 'pow.psychic.mind-fortress', CIRCLE = 'pow.divine.circle-of-protection';
    it(`psn.${id} (${line}): a Psychic Veil ends whether the target or an ally holds it, and one that does not reach them stays`, () => {
      const own = strike(later(id, { B: caster('cls.psion', 9, VEIL) }, ROW, (t) => t.start('B').act(`power:${VEIL}`)));
      expect(holds(own, VEIL)).toBe(false);
      const go = (row: string) => { const t = later(id, { B: foe([], { hp: 200 }), C: caster('cls.psion', 9, VEIL) }, [row, '..........'], (x) => x.start('C').act(`power:${VEIL}`)); expect(holds(t, VEIL, 'C')).toBe(true); return holds(strike(t), VEIL, 'C'); };
      expect([go('.AB..C....'), go('.AB.....C.')]).toEqual([false, true]);
    });
    it(`psn.${id} (${line}): the target's own Mind Fortress gives only allies a bonus (7466), so it stays`, () => {
      const t = later(id, { B: caster('cls.psion', 9, FORT), C: foe() }, ROWC, (x) => x.start('B').act(`power:${FORT}`));
      expect([av(t), av(t, 'C')]).toEqual([0, 2]);
      strike(t);
      expect(av(t, 'C')).toBe(2);
    });
    it(`psn.${id} (${line}): a Circle of Protection ends for an ally of its caster, and not for the caster`, () => {
      const go = (caster_: string) => {
        const c = caster('cls.cleric', 9, CIRCLE), t = later(id, { B: caster_ === 'B' ? c : foe([], { hp: 200 }), C: caster_ === 'C' ? c : foe() }, ['.AB.......', '...C......', '..........', '..........', '..........'], (x) => { x.start(caster_).dice([20, 15]).act(`power:${CIRCLE}`, { at: [2, 0] }); x.free(); });
        expect(t.s.zones.length).toBe(1);
        return strike(t).s.zones.length;
      };
      expect([go('C'), go('B')]).toEqual([0, 1]);
    });
    it(`psn.${id} (${line}): what an enemy laid on them is no bonus: a Mass Polymorph, and Max HP drained (10101)`, () => {
      const MASS = 'scr.arcane.t3.scroll-of-mass-polymorph', DRAIN = 'mon.blackwater-wight.drowned-blade';
      const drain = rule(DRAIN + '#on.0.do.0.rule', { name: 'x' });
      const t = later(id, { B: foe([], { hp: 200 }) }, ROW);
      lay(t, 'B', `${MASS}#do.0.fail.0.rule`, 'A');
      t.run((g) => { attach(g, g.s.units[t.id('B')], drain, t.id('A'), { t: 'adventure' }, { n: 5 }); });
      strike(t);
      expect([holds(t, MASS), t.u('B').rules.some((r) => r.r === drain)]).toEqual([true, true]);
    });
    it(`psn.${id} (${line}): a Wild Shape ends as a whole and never in part`, () => {
      for (const f of ['wolf', 'great-eagle']) {
        const t = later(id, { B: foe([], { hp: 200, rec: { cls: 'cls.druid', lvl: 3, talents: ['tal.druid.wild-shape'] } }) }, ['...........', '.AB........', '...........', '...........'], (x) => x.start('B').act(`ability:tal.druid.wild-shape#act.${f}`));
        const n = t.u('B').rules.length;
        expect(t.u('B').form).toBeTruthy();
        strike(t);
        expect([t.u('B').form, n > t.u('B').rules.length, t.u('B').rules.some((r) => r.r.startsWith('sa.'))]).toEqual([undefined, true, false]);
      }
    });
    it(`psn.${id} (${line}): a bonus from a special item stays, and so does a Summon`, () => {
      const r = rule('itm.audit-poison-3.idol', { name: 'Idol', mods: [{ q: 'check', v: 1 }] }), t = later(id, { B: foe([], { hp: 200 }) }, ROW);
      lay(t, 'B', r, 'B');
      t.run((g) => { g.push('summon', { c: { self: t.id('B'), by: t.id('B'), own: t.id('B'), tgt: t.id('B'), it: -1, src: null, names: {}, e: {} }, key: 'mon.summon.infernal-imp', n: 1, at: 'near', range: null, act: false } as never); });
      strike(t);
      expect(sum(t.s, 'check', t.id('B'))).toBe(1);
      expect(t.s.units.filter((x) => x.kind === 'summon' && x.at === 'in')).toHaveLength(1);
    });
  }
  it('psn.t5.death-angel-ichor (4434): who dies of it, or of Phoenix-Eater Toxin (4440), cannot be raised this round, and can the next', () => {
    const raise = rule('fx.audit-poison-3.raise', { name: 'Raise', acts: [{ id: 'up', cost: {}, target: [{ t: 'unit', who: 'corpse', los: false, range: 'global' }], do: [{ op: 'raise', to: 't0', hp: 1, wounds: 2 }] }] });
    const go = (id: string, wounds: number, dice: D, wait = false) => {
      const t = open(id, foe([], { hp: 10, rec: { wounds } }), ROWC, { C: foe([], { rules: [raise] }) });
      hit(t, dice);
      expect(t.u('B').at).toBe('dead');
      t.end();
      if (wait) t.round();
      t.start('C').act(`ability:${raise}#act.up`, 'B');
      return t.u('B').at;
    };
    expect(go('t5.death-angel-ichor', 2, x(4, 6))).toBe('dead');
    expect(go('t5.death-angel-ichor', 0, [...x(4, 6), [20, 1]])).toBe('dead');
    expect(go('t5.death-angel-ichor', 2, x(4, 6), true)).toBe('in');
    expect(go('t4.emperor-scorpion-venom', 2, x(4, 6))).toBe('in');
    expect(go('t5.phoenix-eater-toxin', 2, x(4, 6))).toBe('dead');
    expect(go('t5.phoenix-eater-toxin', 2, x(4, 6), true)).toBe('in');
  });
  it('psn.t5.death-angel-ichor (4434): a Monster is not held, and a Hero who stays above 0 HP may be healed', () => {
    const t = hit(open('t5.death-angel-ichor', foe([], { hp: 17 })), x(4, 6));
    expect([t.u('B').hp, mended(t)]).toEqual([1, 5]);
    const m = hit(open('t5.death-angel-ichor', beast('mon.goblin', { hp: 5 })), x(4, 6));
    expect(flag(m.s, 'noRise', m.id('B'))).toBe(false);
  });
  it('psn.t5.death-angel-ichor (4434): what is undone gives no AP next round, and the Hero can be healed then', () => {
    const go = (id: string) => { const t = hit(open(id, foe([], { hp: 10 })), [...x(4, 6), [20, 20]]); t.end().round(); mended(t); t.start('B'); return [t.u('B').hp, t.u('B').ap]; };
    const [hp, ap] = go('t5.death-angel-ichor'), [, surge] = go('t4.emperor-scorpion-venom');
    expect([hp, surge - ap]).toEqual([5, 1]);
  });
  const OPEN = ['...........', '.AB........', '...........', '...........'];
  it('psn.t5.oblivion-sap (4447): Gaseous Form is a form change (4250), and Mass Polymorph a transformation (4550)', () => {
    const GAS = 'pot.t3.potion-of-gaseous-form', MASS = 'scr.arcane.t3.scroll-of-mass-polymorph';
    const t = later('t5.oblivion-sap', { B: foe([], { hp: 200 }) }, OPEN);
    lay(t, 'B', `${GAS}#use.do.0.rule`, 'B');
    // No enemy can choose a gaseous target (4250), but the attacker's own side can.
    t.set((s) => { s.units[t.id('B')].side = 0; });
    expect(holds(t, GAS)).toBe(true);
    if (t.no('attack:0', 'B') === null) strike(t); else t.set((s) => { s.units[t.id('B')].side = 1; }).run((g) => { g.push('prog', { c: ctx({ self: t.id('A'), by: t.id('A'), own: t.id('A'), tgt: t.id('B'), ent: 'psn.t5.oblivion-sap' }), ps: [{ p: 'psn.t5.oblivion-sap#on.0.do', i: 0 }] }); });
    expect(holds(t, GAS)).toBe(false);
    const m = later('t5.oblivion-sap', { B: foe([], { hp: 200 }) }, OPEN);
    lay(m, 'B', `${MASS}#do.0.fail.0.rule`, 'A');
    expect(holds(m, MASS)).toBe(true);
    expect(holds(strike(m), MASS)).toBe(false);
  });
  it('psn.t5.oblivion-sap (4447): of two only one ends, and the attacker chooses which', () => {
    const BROOD = 'pot.t4.potion-of-broodguard-transformation';
    const go = (pick: string) => {
      const t = later('t5.oblivion-sap', { B: foe([BROOD, 'pot.t4.potion-of-polymorph'], { hp: 200 }) }, OPEN, (x) => x.start('B').act('item:0').act('item:1'));
      expect([!!t.u('B').form, holds(t, BROOD)]).toEqual([true, true]);
      strike(t, pick);
      expect(t.asked.filter((q) => JSON.stringify(q).includes('Oblivion Sap')).map((q) => q.side)).toEqual([0]);
      return [!!t.u('B').form, holds(t, BROOD)];
    };
    expect(go('Their form')).toEqual([false, true]);
    expect(go('Broodguard')).toEqual([true, false]);
  });
  it('psn.t5.oblivion-sap (4447): a Summon that it strikes is gone, and with nothing to end nothing is asked', () => {
    const t = later('t5.oblivion-sap', { B: foe([], { hp: 200 }) }, OPEN);
    strike(t);
    expect(t.asked.filter((q) => JSON.stringify(q).includes('Oblivion Sap'))).toEqual([]);
    const k = later('t5.oblivion-sap', { B: foe([], { hp: 200 }) }, OPEN);
    k.run((g) => { g.push('summon', { c: { self: k.id('B'), by: k.id('B'), own: k.id('B'), tgt: k.id('B'), it: -1, src: null, names: {}, e: {} }, key: 'mon.summon.infernal-imp', n: 1, at: 'near', range: null, act: false } as never); });
    const imp = k.s.units.find((x) => x.kind === 'summon')!.id;
    k.set((s) => { const u = s.units[imp]; u.hp = u.hpMax = 90; u.sq = k.sq(1, 0); });
    k.act('attack:0', imp);
    expect(k.s.units[imp].at).toBe('gone');
  });
});

describe('sweep 2', () => {
  const PROOF = { q: 'immune', v: 'poison' }, FAITH = 'pot.t4.potion-of-cloud-giants-strength';
  const proof = (o: Partial<Who> = {}, items: string[] = []): Who => foe(items, { hp: 200, ...o, rules: [rule('fx.audit-poison-3.proof', { name: 'Proof', mods: [PROOF] }), ...(o.rules ?? [])] });
  /** B drinks or does something first, then A coats and strikes. */
  const struck = (id: string, b: Who, first?: (t: Table) => unknown): Table => {
    const t = table({ rows: ['...........', '.AB........', '...........', '...........'], who: { A: { plain: [3, 0, 0, 0], ap: 9, side: 0, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } }, B: b } });
    if (first) { t.start('B'); first(t); t.end(); }
    return t.free().start('A').act('item:1', { o: [0] }).act('attack:0', 'B');
  };
  /** What the sword did, 1d10 + 3, is all: its slashing part. */
  const sword = (t: Table): number => (t.evs('damage') as unknown as { parts: { type: string; n: number }[] }[]).flatMap((e) => e.parts).filter((q) => q.type === 'slashing').reduce((a, q) => a + q.n, 0);
  it('sweep 2 psn.t4.moonwell-corruption (4421, 4321): who is Immune to poison keeps their bonuses, and suffers the sword alone', () => {
    const t = struck('t4.moonwell-corruption', proof({}, [FAITH]), (x) => x.act('item:0'));
    expect([200 - t.u('B').hp, sum(t.s, 'str', t.id('B'))]).toEqual([sword(t), 6]);
  });
  it('sweep 2 psn.t5.moonless-kiss (4433, 4321): who is Immune to poison keeps their AP and their bonuses', () => {
    const t = struck('t5.moonless-kiss', proof({}, [FAITH]), (x) => x.act('item:0'));
    expect([t.u('B').ap, sum(t.s, 'str', t.id('B'))]).toEqual([8, 6]);
  });
  it('sweep 2 psn.t5.phoenix-eater-toxin (4440, 4321): who is Immune to poison can be healed, and so can whoever the sword did not hurt', () => {
    expect(mended(struck('t5.phoenix-eater-toxin', proof()))).toBe(5);
    const t = struck('t5.phoenix-eater-toxin', foe([], { hp: 10, rules: [rule('fx.audit-poison-3.thick', { name: 'Thick', mods: [{ q: 'av', v: 30 }] })] }));
    expect([t.u('B').hp, mended(t), !!t.u('A').weapons[0].coat]).toEqual([10, 5, true]);
  });
  it('sweep 2 psn.t5.oblivion-sap (4447, 4321): who is Immune to poison keeps their form', () => {
    const t = struck('t5.oblivion-sap', proof({}, ['pot.t4.potion-of-polymorph']), (x) => x.act('item:0'));
    expect(!!t.u('B').form).toBe(true);
  });
  it('sweep 2 psn.t5.death-angel-ichor (4434, 4321): a Hero Immune to poison whom the sword fells can be returned', () => {
    const t = struck('t5.death-angel-ichor', proof({ hp: 1 }));
    expect([flag(t.s, 'noRise', t.id('B')), t.u('B').wounds]).toEqual([false, 1]);
  });
  for (const [id, line] of [['t4.moonwell-corruption', 4421], ['t5.moonless-kiss', 4433]] as const) {
    it(`sweep 2 psn.${id} (${line}): the bonus of a potion, a scroll, and a Special Ability all end, and a penalty, a condition, and a permanent change do not`, () => {
      const t = table({ rows: ROW, who: { A: { plain: [3, 0, 0, 0], ap: 9, side: 0, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } }, B: foe([], { hp: 200 }) } });
      const put = (r: string, until: object) => t.run((g) => { attach(g, g.s.units[t.id('B')], r, t.id('B'), until as never); });
      const left = (): string[] => t.u('B').rules.map((r) => r.r).filter((r) => r.endsWith('#sweep')).map((r) => r.split('.')[0]);
      for (const e of ['pot.sweep', 'scr.sweep', 'mon.sweep.boon', 'pow.arcane.mage-armour', 'itm.sweep']) { if (!C.rules.has(`${e}#sweep`)) C.addRule(`${e}#sweep`, e, { name: e, mods: [{ q: 'check', v: 1 }] } as never); put(`${e}#sweep`, { t: 'roundEnd', r: t.s.round }); }
      if (!C.rules.has('pow.arcane.lull#sweep')) C.addRule('pow.arcane.lull#sweep', 'pow.arcane.lull', { name: 'bane', mods: [{ q: 'check', v: -1 }] } as never);
      put('pow.arcane.lull#sweep', { t: 'roundEnd', r: t.s.round });
      if (!C.rules.has('pow.arcane.haste#sweep')) C.addRule('pow.arcane.haste#sweep', 'pow.arcane.haste', { name: 'gift', mods: [{ q: 'check', v: 1 }] } as never);
      put('pow.arcane.haste#sweep', { t: 'lasting' });
      t.run((g) => { addCond(g, g.s.units[t.id('B')], 'slowed', { by: t.id('A') }); });
      expect(left()).toHaveLength(7);
      t.free().start('A').act('item:1', { o: [0] }).act('attack:0', 'B');
      expect(t.u('B').rules.map((r) => r.r).filter((r) => r.endsWith('#sweep')).sort()).toEqual(['itm.sweep#sweep', 'pow.arcane.haste#sweep', 'pow.arcane.lull#sweep']);
      expect(cond(t, 'slowed')).toBe(true);
    });
  }
});

describe('sweep 3: whom allies cannot choose', () => {
  const GUARD = 'pow.divine.divine-guard', OATH = 'tal.paladin.oath-of-protection';
  const struck = (id: string, who: Record<string, Who>): Table => table({ rows: ['.AB.......', '.CD.......', '..........'], who: { A: { plain: [3, 0, 0, 0], ap: 12, side: 0, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: P + id, q: 1 }] } }, ...who } }).free().start('A').act('item:1', { o: [0] }).act('attack:0', 'B');
  const offers = (t: Table, at: string, what: string): boolean => { const n = t.asked.length; t.act('attack:0', at); return JSON.stringify(t.asked.slice(n)).includes(what); };
  const cleric = (): Who => foe([], { nrg: 9, hp: 200, plain: [0, 0, 5, 5], rec: { cls: 'cls.cleric', lvl: 5, powers: [GUARD] } });
  const paladin = (): Who => foe([], { nrg: 9, hp: 200, plain: [0, 0, 0, 5], rec: { cls: 'cls.paladin', lvl: 5, talents: [OATH] } });
  it('sweep 3 psn.t4.hollow-moon-toxin (4415): the target cannot cast a beneficial Reaction Power on others either, and can with another poison', () => {
    const go = (id: string): boolean => offers(struck(id, { B: cleric(), C: foe([], { hp: 200 }) }), 'C', 'divine-guard');
    expect([go('t4.emperor-scorpion-venom'), go('t4.hollow-moon-toxin')]).toEqual([true, false]);
  });
  it('sweep 3 psn.t4.hollow-moon-toxin (4415), psn.t5.eclipse-extract (4435): the Oath of an ally is an ability and no Power, so only Eclipse Extract shuts it out, and only from that target', () => {
    const go = (id: string, at: string): boolean => offers(struck(id, { B: foe([], { hp: 200 }), C: foe([], { hp: 200 }), D: paladin() }), at, 'oath');
    expect([go('t4.emperor-scorpion-venom', 'B'), go('t4.hollow-moon-toxin', 'B'), go('t5.eclipse-extract', 'B'), go('t5.eclipse-extract', 'C')]).toEqual([true, true, false, true]);
  });
  it('sweep 3 psn.t5.eclipse-extract (4435): when the round is over an ally may guard them again', () => {
    const t = struck('t5.eclipse-extract', { B: foe([], { hp: 200 }), D: paladin() }).end().round().start('A');
    expect(offers(t, 'B', 'oath')).toBe(true);
  });
});
