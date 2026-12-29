import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table } from '../kit.ts';
import { record } from '../../src/setup/heroes.ts';
import { sheet } from '../../src/setup/create.ts';
import { hasCond } from '../../src/engine/query.ts';
import { preview } from '../../src/engine/preview.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-1', 'class-shared'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const F = 'tal.fighter.', B = 'tal.berserker.';
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.class-1-test.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
/** A Level 1 combatant without a class, so that only the talent in question speaks. */
const man = (items: string[], talents: string[] = [], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => ({ plain: ab, rec: { items: items.map((e) => ({ e, q: 1, ...(e === 'wpn.javelin' ? { slot: 'main' } : {}) })), talents }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 80, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const hurt = (t: Table, who: string, hp: number): Table => t.set((s) => { s.units[t.id(who)].hp = hp; });
const cond = (t: Table, who: string, c: string): boolean => hasCond(t.u(who), c as never);
/** A goblin with 3 HP: a Monster, so that 0 HP asks for no Injuries Roll. */
const gob = (x: One = {}): One => ({ m: 'mon.goblin', hp: 3, ...x });
const asked = (t: Table, what: string): boolean => t.asked.some((q) => JSON.stringify(q).includes(what));
/** Declines whatever Reaction is offered next, such as a Dodge. */
const pass = (t: Table): Table => { while (t.ask?.point === 'react') t.answer('no'); return t; };
/** Takes the option of the open question whose label or id holds these words. */
const pick = (t: Table, words: string): Table => t.answer(t.ask!.options.find((o) => o.id.includes(words) || o.label.includes(words))!.id);
/** Every scripted die was used. */
const used = (t: Table): void => expect(t.left).toBe(0);
/** An ability of the test that costs nothing, on a chosen enemy or on the user. */
const act = (name: string, self: boolean, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(self ? {} : { target: [{ t: 'unit', who: 'enemy', range: 24 }] }), do: ops as never }] });
const go = (name: string): string => `ability:fx.class-1-test.${name}#act.go`;

describe('the Fighter', () => {
  it('cls.fighter (2746): Martial, STR +2, DEX +1, SPI -1, +5 HP and +3 for each Level, no casting, and no NRG', () => {
    const k = db.classes.get('cls.fighter');
    expect(k).toMatchObject({ archetype: 'Martial', mods: [2, 1, 0, -1], hp: 5, hpLevel: 3, nrg: false });
    expect(k.cast ?? null).toBe(null);
    const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.pauper', cls: k.id, talents: [], powers: [], items: [] }), a = db.ancestries.get('anc.human');
    expect([h.hpMax - a.hp, record(db, { ...h, lvl: 3, gains: [] } as never).hpMax - h.hpMax, sheet(db, h).nrg, sheet(db, h).cast]).toEqual([5, 6, 0, null]);
    expect(k.packages).toEqual(['pkg.fighter.a', 'pkg.fighter.b', 'pkg.fighter.c']);
    expect(k.talents).toHaveLength(11);
  });
  const pack = (id: string): [string[], number] => { const p = db.packages.get(id); return [p.items.map((i) => `${i.q} ${i.e}`), p.coins]; };
  const worn = (id: string): string[] => put(['A'], { A: { plain: [3, 1, 0, 0], rec: { items: db.packages.get(id).items.map((i) => ({ e: i.e, q: i.q })) } } }).u('A').items.filter((i) => i.slot).map((i) => `${i.slot} ${i.e}`).sort();
  it('pkg.fighter.a (2757): the Vanguard has a Shortsword, a Targe, a Ring Shirt, and a Dagger', () => {
    expect(pack('pkg.fighter.a')).toEqual([['1 wpn.shortsword', '1 shd.targe', '1 arm.ring-shirt', '1 wpn.dagger'], 0]);
    expect(worn('pkg.fighter.a')).toEqual(['chest arm.ring-shirt', 'main wpn.shortsword', 'off shd.targe']);
  });
  it('pkg.fighter.b (2758): the Ravager has a Great Falchion, a Ring Shirt, a Javelin, and Bandages', () => {
    expect(pack('pkg.fighter.b')).toEqual([['1 wpn.great-falchion', '1 arm.ring-shirt', '1 wpn.javelin', '1 gear.bandages'], 0]);
    expect(worn('pkg.fighter.b')).toContain('both wpn.great-falchion');
  });
  it("pkg.fighter.c (2759): the Duelist has a Main-Gauche, a Leather Coat, a Healer's Kit, Bandages, a Rope, and 4c", () => {
    expect(pack('pkg.fighter.c')).toEqual([['1 shd.main-gauche', '1 arm.leather-coat', '1 gear.healers-kit', '1 gear.bandages', '1 gear.rope'], 4]);
    expect(worn('pkg.fighter.c')).toContain('chest arm.leather-coat');
  });

  it('tal.fighter.combat-mastery (2763): the second weapon attack has no Disadvantage, and the third has it', () => {
    const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${F}combat-mastery`]), B: foe() }).start('A');
    t.dice([10, 4]).act('attack:0', 'B');
    t.dice([10, 5]).act('attack:0', 'B');
    used(t);
    t.dice([10, 6], [10, 2]).act('attack:0', 'B');
    used(t);
    expect(lost(t)).toBe(4 + 5 + 2 + 9);
  });
  it('tal.fighter.combat-mastery (2763): the preview warns of Disadvantage at the third attack, and not at the second', () => {
    const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${F}combat-mastery`]), B: foe() }).start('A');
    const notes = (): string[] => preview(t.s, t.id('A'), { k: 'attack', w: 0, how: 'melee', t: [t.id('B')] } as never).notes;
    t.dice([10, 4]).act('attack:0', 'B');
    expect(notes()).not.toContain('Multiple Attacks: Disadvantage.');
    t.dice([10, 5]).act('attack:0', 'B');
    expect(notes()).toContain('Multiple Attacks: Disadvantage.');
  });
  it('tal.fighter.war-master (2777): no melee weapon attack has Disadvantage from Multiple Attacks', () => {
    const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${F}war-master`]), B: foe() }).start('A');
    for (const n of [4, 5, 6]) t.dice([10, n]).act('attack:0', 'B');
    used(t);
    expect(lost(t)).toBe(4 + 5 + 6 + 9);
  });
  it('tal.fighter.war-master (2777): a thrown attack after a melee one is not spared', () => {
    const t = put(['.AB.....'], { A: man(['wpn.handaxe'], [`${F}war-master`]), B: foe() }).start('A');
    t.dice([6, 4]).act('attack:0', 'B');
    t.dice([6, 4], [6, 2]).act('attack:0:thrown', 'B');
    used(t);
  });

  it('tal.fighter.shield-drill (2764): +1 AV with a shield against melee weapon attacks, of Monsters too (R-69), and against nothing else', () => {
    const hit = (items: string[], weapon = 'wpn.longsword', rows = ['.AB.....']): number => { const t = put(rows, { A: man([weapon]), B: { ...man(items, [`${F}shield-drill`]), side: 1, hp: 80 } }).start('A'); t.dice([weapon === 'wpn.javelin' ? 6 : 10, 5]).act(weapon === 'wpn.javelin' ? 'attack:0:thrown' : 'attack:0', 'B'); return lost(t); };
    expect(hit(['shd.targe'])).toBe(5 + 3 - 1);
    expect(hit([])).toBe(5 + 3);
    expect(hit(['shd.targe'], 'wpn.javelin', ['.A...B..'])).toBe(5 + 3);
    const mon = (items: string[]): number => { const t = put(['.AB.....'], { A: { m: 'mon.goblin' }, B: { ...man(items, [`${F}shield-drill`]), hp: 80 } }).start('A'); t.free(); return t.u('B').hp; };
    expect(mon(['shd.targe']) - mon([])).toBe(1);
  });

  const escape = (items = ['wpn.longsword'], x: One = {}): Table => put(['...', '.AB', '...'], { A: foe(x), B: man(items, [`${F}no-escape`]) }).start('A');
  it('tal.fighter.no-escape (2765): 1 AP, before the Shift: Disadvantage, no STR, and then the Shift is completed', () => {
    const t = escape().say('No Escape').dice([10, 6], [10, 4]).shift(0, 1);
    used(t);
    expect([t.u('B').ap, lost(t, 'A'), at(t, 'A')]).toEqual([2, 4, [0, 1]]);
  });
  it('tal.fighter.no-escape (2765): only for a Shift that leaves the melee distance, and only with a melee weapon', () => {
    const move = escape().move(0, 1);
    expect(asked(move, 'No Escape')).toBe(false);
    const near = escape().shift(1, 0);
    expect(asked(near, 'No Escape')).toBe(false);
    const bow = escape(['wpn.shortbow']).shift(0, 1);
    expect([bow.u('B').ap, lost(bow, 'A')]).toEqual([3, 0]);
  });
  it('tal.fighter.no-escape (2765): an enemy who can no longer act does not complete the Shift', () => {
    const t = escape(['wpn.longsword'], { hp: 3 });
    t.say('No Escape').dice([10, 6], [10, 4], [20, 8]).shift(0, 1);
    expect([t.u('A').hp, at(t, 'A')]).toEqual([0, [1, 1]]);
  });
  it('tal.fighter.no-escape (2765): the attack is not part of the multi-attack chain', () => {
    const t = escape().say('No Escape').dice([10, 6], [10, 4]).shift(0, 1).end().start('B');
    expect(t.u('B').chain).toBe(0);
  });
  /** C, an ally of A, lets A Shift in the activation of C. */
  const lent = (talent: string, name: string): Table => {
    const give = act(name, true, { op: 'shift', who: 'allies(self, 24)', d: 1 });
    const t = put(['...', '.AB', '.C.'], { A: foe(), B: man(['wpn.longsword'], [talent]), C: foe({ rules: [give] }) }).start('C');
    t.stop = true;
    t.act(go(name)).shift(0, 1);
    return t;
  };
  it('tal.fighter.no-escape (2765): not for a Shift outside their own activation', () => {
    const t = lent(`${F}no-escape`, 'lend-a');
    expect([t.ask?.point, at(t, 'A'), t.u('B').ap]).toEqual(['act', [0, 1], 3]);
  });

  const riposte = (...d: [number, number][]): Table => put(['AB'], { A: man(['wpn.longsword'], [], { hp: 60 }), B: { ...man(['wpn.longsword'], [`${F}duelists-riposte`]), side: 1, hp: 60 } }).start('A').say("Duelist's Riposte").dice(...d).act('attack:0', 'B');
  it("tal.fighter.duelists-riposte (2766): 1 more AP with a Parry, and one melee weapon attack after a Parry that succeeded", () => {
    // 2 + 3 against 6 + 3: the Parry holds without a Riposte, and then B attacks for 4 + 3.
    const t = riposte([10, 2], [10, 6], [10, 4]);
    used(t);
    expect([t.u('B').ap, lost(t, 'B'), lost(t, 'A'), t.evs('riposte').length, t.u('B').chain]).toEqual([1, 0, 7, 0, 0]);
  });
  it('tal.fighter.duelists-riposte (2766): the attack comes after the normal Riposte, and none after a failed Parry', () => {
    const rip = riposte([10, 2], [10, 10], [10, 3], [10, 3]);
    used(rip);
    expect([rip.evs('riposte').length, lost(rip, 'A')]).toEqual([1, 10 + 3 + 3 + 3 + 3]);
    const fail = riposte([10, 8], [10, 2]);
    expect(lost(fail, 'A')).toBe(0);
  });

  it('tal.fighter.guard-break (2770): 1 AV less against your melee weapon attack, on top of nothing else, and not against a ranged one', () => {
    const hit = (weapon: string, die: number, rows: string[]): number => { const t = put(rows, { A: man([weapon], [`${F}guard-break`]), B: foe({ av: 3 }) }).start('A'); t.dice([die, 5]).act(weapon === 'wpn.javelin' ? 'attack:0:thrown' : 'attack:0', 'B'); return lost(t); };
    expect(hit('wpn.longsword', 10, ['.AB.....'])).toBe(5 + 3 - 2);
    expect(hit('wpn.javelin', 6, ['.A...B..'])).toBe(5 + 3 - 3);
  });
  it("tal.fighter.guard-break (2770): a Parry total against it is 1 lower", () => {
    const run = (talents: string[]): number => { const t = put(['.AB.....'], { A: man(['wpn.longsword'], talents), B: { ...man(['wpn.longsword']), side: 1, hp: 60 } }).start('A').say('react.parry'); t.dice([10, 4], [10, 4]).act('attack:0', 'B'); return lost(t); };
    expect(run([])).toBe(0);
    expect(run([`${F}guard-break`])).toBe(7);
  });

  const shove = (rows: string[], a: One, say: string, ...d: [number, number][]): Table => put(rows, { A: a, B: foe() }).start('A').say(say).dice(...d).act('push', 'B');
  it('tal.fighter.relentless (2771): after a Push that succeeds, one melee weapon attack on the same target for 0 AP, in the chain', () => {
    // Walls on every side away from A: B is Pushed against them, and stays in reach.
    const t = shove(['.AB#....', '.###....'], man(['wpn.longsword'], [`${F}relentless`]), 'Longsword: B', [20, 15], [20, 14], [10, 4]);
    used(t);
    expect([t.u('A').ap, lost(t), t.u('A').chain]).toEqual([2, 7, 1]);
    t.dice([10, 6], [10, 2]).act('attack:0', 'B');
    used(t);
  });
  it('tal.fighter.relentless (2771): after the Push has resolved, so an attack that is then out of reach is lost (R-63), and none after a failure', () => {
    const far = shove(['.AB.....'], man(['wpn.longsword'], [`${F}relentless`]), 'East', [20, 15], [20, 14]);
    used(far);
    expect([lost(far), at(far, 'B'), asked(far, 'Relentless')]).toEqual([0, [4, 0], false]);
    const no = shove(['.AB#....', '.###....'], man(['wpn.longsword'], [`${F}relentless`]), 'Longsword: B', [20, 2], [20, 3]);
    used(no);
    expect([lost(no), asked(no, 'Relentless')]).toEqual([0, false]);
  });
  it('tal.fighter.relentless (2771): after a Trip too, against the Prone target', () => {
    const s = put(['.AB.....'], { A: man(['wpn.quarterstaff'], [`${F}relentless`]), B: foe() }).set((x) => { x.units[0].ab = [20, 0, 0, 0]; }).start('A').say('Quarterstaff: B').free().act('trip:0', 'B');
    expect([cond(s, 'B', 'prone'), s.evs('attack').length, s.u('A').ap]).toEqual([true, 1, 2]);
  });

  const will = (ab: string, ...d: [number, number][]): Table => {
    const name = `force-${ab}`, force = act(name, false, { op: 'check', who: 'tgt', ab, fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    const t = put(['A.B'], { A: foe({ rules: [force], side: 0 }), B: { ...man([], [`${F}iron-discipline`]), side: 1 } }).start('A').say('Iron Discipline');
    return t.dice(...d).act(go(name), 'B');
  };
  it('tal.fighter.iron-discipline (2772): 1 AP to reroll a failed STR, DEX, or SPI Check, and the new result holds', () => {
    for (const ab of ['STR', 'DEX', 'SPI']) {
      const t = will(ab, [20, 2], [20, 19]);
      used(t);
      expect([ab, cond(t, 'B', 'slowed'), t.u('B').ap]).toEqual([ab, false, 2]);
    }
    const twice = will('STR', [20, 4], [20, 2]);
    used(twice);
    expect([cond(twice, 'B', 'slowed'), twice.u('B').ap]).toEqual([true, 2]);
  });
  it('tal.fighter.iron-discipline (2772): not an INT Check, not one that passes, and not one that is part of a Reaction', () => {
    const int = will('INT', [20, 2]);
    used(int);
    expect([cond(int, 'B', 'slowed'), int.u('B').ap]).toEqual([true, 3]);
    expect(will('STR', [20, 19]).u('B').ap).toBe(3);
    const t = put(['AB'], { A: man(['wpn.longsword']), B: { ...man([], [`${F}iron-discipline`]), side: 1, hp: 60 } }).start('A').say('react.dodge', 'Iron Discipline');
    t.dice([10, 4], [20, 2]).act('attack:0', 'B');
    used(t);
    expect([t.u('B').ap, lost(t)]).toEqual([2, 7]);
  });

  const spikes = (items: string[], say: string[], ...d: [number, number][]): Table => put(['AB'], { A: man(['wpn.longsword'], [], { hp: 60 }), B: { ...man(items, [`${F}spiked-armour`]), side: 1, hp: 60 } }).start('A').say(...say).dice(...d).act('attack:0', 'B');
  it('tal.fighter.spiked-armour (2773): an adjacent enemy whose attack damaged you loses 1 HP', () => {
    const t = spikes(['arm.ring-shirt'], [], [10, 8], [6, 1]);
    used(t);
    expect([lost(t) > 0, lost(t, 'A')]).toEqual([true, 1]);
  });
  it('tal.fighter.spiked-armour (2773): also after a successful Parry, but not after a failed one that did no harm, nor without Chest armour', () => {
    const parry = spikes(['arm.ring-shirt', 'wpn.longsword'], ['react.parry'], [10, 2], [10, 6]);
    expect([lost(parry), lost(parry, 'A')]).toEqual([0, 1]);
    const stopped = spikes(['arm.ring-shirt'], [], [10, 1], [6, 6]);
    expect([lost(stopped), lost(stopped, 'A')]).toEqual([0, 0]);
    const bare = spikes([], [], [10, 8]);
    expect(lost(bare, 'A')).toBe(0);
  });
  it('tal.fighter.spiked-armour (2773): an enemy who is not adjacent loses nothing', () => {
    const t = put(['A...B'], { A: man(['wpn.javelin'], [], { hp: 60 }), B: { ...man(['arm.ring-shirt'], [`${F}spiked-armour`]), side: 1, hp: 60 } }).start('A').dice([6, 5], [6, 1]).act('attack:0:thrown', 'B');
    expect([lost(t) > 0, lost(t, 'A')]).toEqual([true, 0]);
  });

  const lead = (rows = ['.AB.C...'], a = man(['wpn.longsword'], [`${F}commanding-presence`])): Table => put(rows, { A: a, B: foe(), C: man(['wpn.longsword']) }).start('A');
  it('tal.fighter.commanding-presence (2778): when your melee weapon attack damages, an ally may Shift 2" and attack for 0 AP, once per round', () => {
    const t = lead();
    t.stop = true;
    pass(t.dice([10, 4], [10, 5]).act('attack:0', 'B'));
    expect(t.ask?.title).toMatch(/Commanding Presence/);
    pick(t, 'yes').shift(3, 1);
    pass(pick(t, 'Longsword: B'));
    used(t);
    expect([lost(t), t.u('C').ap, at(t, 'C'), t.u('C').chain]).toEqual([7 + 8, 3, [3, 1], 0]);
    t.stop = false;
    const asks = t.asked.length;
    t.dice([10, 6], [10, 2]).act('attack:0', 'B');
    expect(t.asked.slice(asks).filter((q) => /Commanding/.test(q.title))).toEqual([]);
  });
  it('tal.fighter.commanding-presence (2778): not without damage, not without an ally within 6", and not for a ranged attack', () => {
    const none = lead().set((s) => { s.units[1].av = 30; });
    none.dice([10, 4]).act('attack:0', 'B');
    expect(asked(none, 'Commanding')).toBe(false);
    const far = lead(['.AB......C']);
    far.dice([10, 4]).act('attack:0', 'B');
    expect(asked(far, 'Commanding')).toBe(false);
    const thrown = lead(['.A...BC.'], man(['wpn.javelin'], [`${F}commanding-presence`]));
    thrown.dice([6, 4]).act('attack:0:thrown', 'B');
    expect(asked(thrown, 'Commanding')).toBe(false);
  });

  const chase = (rows = ['..AB....']): Table => put(rows, { A: foe(), B: man(['wpn.longsword'], [`${F}killing-pursuit`]) }).start('A');
  /** A leaves, B declines the Reflex Attack, takes Killing Pursuit, and Shifts to the square (x, 0). */
  const pursue = (t: Table, how: 'move' | 'shift', to: number, x: number): Table => {
    t.stop = true;
    if (how === 'move') pick(t.move(to, 0), 'no'); else t.shift(to, 0);
    pick(t, 'killing-pursuit').shift(x, 0);
    return pass(t);
  };
  it('tal.fighter.killing-pursuit (2779): 2 AP: Shift up to 2" after them, and one base die counts as its maximum, with its Critical Hit and explosion', () => {
    const t = chase().dice([10, 3], [10, 4]);
    pursue(t, 'move', 0, 2);
    used(t);
    expect([t.u('B').ap, lost(t, 'A'), at(t, 'B')]).toEqual([1, 10 + 4 + 3, [2, 0]]);
  });
  it('tal.fighter.killing-pursuit (2779): a Shift answers too (R-64), and there is no attack on one who stays out of reach', () => {
    const shift = chase().dice([10, 3], [10, 4]);
    pursue(shift, 'shift', 1, 2);
    expect([shift.u('B').ap, lost(shift, 'A') > 0]).toEqual([1, true]);
    // Staying is allowed: A is then out of the melee distance, and there is no attack.
    const stay = chase();
    stay.stop = true;
    pick(stay.dice().move(0, 0), 'no');
    pass(pick(pick(stay, 'killing-pursuit'), 'no'));
    expect([lost(stay, 'A'), stay.u('B').ap, at(stay, 'B')]).toEqual([0, 1, [3, 0]]);
  });
  it('tal.fighter.killing-pursuit (2779): not outside their own activation, and not for forced movement (R-64)', () => {
    const t = lent(`${F}killing-pursuit`, 'lend-b');
    expect([t.ask?.point, t.u('B').ap]).toEqual(['act', 3]);
    const shoved = act('shoved', false, { op: 'push', to: 'self', d: 2, from: 't0' });
    const p = put(['..AB....'], { A: foe({ rules: [shoved] }), B: man(['wpn.longsword'], [`${F}killing-pursuit`]) }).start('A').say('killing-pursuit').act(go('shoved'), 'B');
    expect([at(p, 'A'), asked(p, 'killing-pursuit'), p.u('B').ap]).toEqual([[0, 0], false, 3]);
  });
});

describe('the Berserker', () => {
  it('cls.berserker (2783): Martial, STR +1, DEX +1, INT -1, +6 HP and +2 for each Level, no casting, and no NRG', () => {
    const k = db.classes.get('cls.berserker');
    expect(k).toMatchObject({ archetype: 'Martial', mods: [1, 1, -1, 0], hp: 6, hpLevel: 2, nrg: false });
    const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.pauper', cls: k.id, talents: [], powers: [], items: [] }), a = db.ancestries.get('anc.human');
    expect([h.hpMax - a.hp, record(db, { ...h, lvl: 3 } as never).hpMax - h.hpMax, sheet(db, h).nrg, sheet(db, h).cast]).toEqual([6, 4, 0, null]);
    expect(k.talents).toHaveLength(11);
    expect(k.packages).toEqual(['pkg.berserker.a', 'pkg.berserker.b', 'pkg.berserker.c']);
  });
  const pack = (id: string): [string[], number] => { const p = db.packages.get(id); return [p.items.map((i) => `${i.q} ${i.e}`), p.coins]; };
  const held = (id: string): number => put(['A'], { A: { plain: [3, 1, 0, 0], rec: { items: db.packages.get(id).items.map((i) => ({ e: i.e, q: i.q })) } } }).u('A').weapons.length;
  it('pkg.berserker.a (2794): the Raging Brute has a Morningstar, a Hide Cuirass, and a Handaxe', () => {
    expect(pack('pkg.berserker.a')).toEqual([['1 wpn.morningstar', '1 arm.hide-cuirass', '1 wpn.handaxe'], 0]);
    expect(held('pkg.berserker.a')).toBeGreaterThan(0);
  });
  it('pkg.berserker.b (2795): the Pit Fighter has a Club, a Targe, a Leather Coat, 2 Bandages, and 3c', () => {
    expect(pack('pkg.berserker.b')).toEqual([['1 wpn.club', '1 shd.targe', '1 arm.leather-coat', '2 gear.bandages'], 3]);
    expect(held('pkg.berserker.b')).toBeGreaterThan(0);
  });
  it('pkg.berserker.c (2796): Twin Fury has 3 Handaxes, a Leather Coat, a Targe, Bandages, and 1c', () => {
    expect(pack('pkg.berserker.c')).toEqual([['3 wpn.handaxe', '1 arm.leather-coat', '1 shd.targe', '1 gear.bandages'], 1]);
    expect(held('pkg.berserker.c')).toBeGreaterThan(0);
  });

  const hew = (x: One = {}, rows = ['.AB.....', '.C......']): Table => put(rows, { A: man(['wpn.longsword'], [`${B}hewing-strike`]), B: gob(x), C: foe() }).start('A');
  it('tal.berserker.hewing-strike (2800): after a kill, 1 AP: Shift 1" and attack another enemy with the same weapon, in the chain', () => {
    const t = hew();
    t.stop = true;
    t.dice([10, 4], [10, 6], [10, 2]).act('attack:0', 'B');
    expect(t.ask?.title).toMatch(/Hewing Strike/);
    pick(t, 'yes').shift(0, 0);
    pass(t);
    used(t);
    expect([t.u('A').ap, lost(t, 'C'), at(t, 'A'), t.u('A').chain]).toEqual([1, 2 + 3, [0, 0], 2]);
  });
  it('tal.berserker.hewing-strike (2800): declined it is gone, and it is not offered without a kill or after a ranged one', () => {
    const no = hew();
    no.dice([10, 4]).act('attack:0', 'B');
    expect([asked(no, 'Hewing'), no.u('A').ap]).toEqual([true, 2]);
    const live = hew({ hp: 60 });
    live.dice([10, 4]).act('attack:0', 'B');
    expect(asked(live, 'Hewing')).toBe(false);
    const bow = put(['.A...BC.'], { A: man(['wpn.javelin'], [`${B}hewing-strike`]), B: gob(), C: foe() }).start('A');
    bow.dice([6, 4]).act('attack:0:thrown', 'B');
    expect(asked(bow, 'Hewing')).toBe(false);
  });
  it('tal.berserker.hewing-strike (2800): the Hero who was just reduced to 0 HP is not "another enemy"', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}hewing-strike`]), B: foe({ hp: 3 }), C: foe() }).start('A').say('yes');
    t.dice([10, 4], [20, 8], [10, 6], [10, 2]).act('attack:0', 'B');
    used(t);
    expect([t.u('B').hp, lost(t, 'C')]).toEqual([0, 5]);
  });

  const frenzy = (hp: number, weapon = 'wpn.longsword'): number => { const t = put(['.AB.....'], { A: man([weapon], [`${B}blood-frenzy`]), B: foe() }); hurt(t, 'B', hp).start('A').dice([10, 4]).act('attack:0', 'B'); return hp - t.u('B').hp; };
  it('tal.berserker.blood-frenzy (2801): +2 damage against an enemy at half their Max HP or less, and not above', () => {
    expect([frenzy(40), frenzy(41), frenzy(10)]).toEqual([9, 7, 9]);
  });
  it('tal.berserker.blood-frenzy (2801): in a Sweep only against those who are at half', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.great-falchion'], [`${B}blood-frenzy`]), B: foe(), C: foe() });
    hurt(t, 'B', 40).start('A').dice([10, 7], [10, 4]).act('attack:0', 'B', { opts: ['sweep'] });
    used(t);
    expect([40 - t.u('B').hp, lost(t, 'C')]).toEqual([4 + 3 + 2, 4 + 3]);
  });

  const charge = (rows: string[], x: number): number => { const t = put(rows, { A: man(['wpn.longsword'], [`${B}reckless-charge`]), B: foe() }).start('A'); t.move(x, 0).dice([10, 4]).act('attack:0', 'B'); return lost(t); };
  it('tal.berserker.reckless-charge (2802): 2 more damage after a Move of at least 3" straight toward the target', () => {
    expect(charge(['A....B..'], 4)).toBe(4 + 3 + 2);
    expect(charge(['A...B...'], 3)).toBe(4 + 3 + 2);
    expect(charge(['A..B....'], 2)).toBe(4 + 3);
  });
  it('tal.berserker.reckless-charge (2802): a Shift is not the Move action, and a ranged attack gets nothing', () => {
    const t = put(['A....B..'], { A: man(['wpn.longsword'], [`${B}reckless-charge`]), B: foe() }).start('A');
    t.shift(1, 0).shift(2, 0);
    t.set((s) => { s.units[0].ap = 3; }).move(4, 0).dice([10, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 3);
    const r = put(['A.......B..'], { A: man(['wpn.javelin'], [`${B}reckless-charge`]), B: foe() }).start('A').move(4, 0).dice([6, 4]).act('attack:0:thrown', 'B');
    expect(lost(r)).toBe(4 + 3);
  });

  it('tal.berserker.rage (2803): +2 damage with melee weapon attacks at half your Max HP or less', () => {
    const run = (hp: number, weapon = 'wpn.longsword', die = 10, rows = ['.AB.....']): number => { const t = put(rows, { A: man([weapon], [`${B}rage`]), B: foe() }); hurt(t, 'A', hp).start('A').dice([die, 4]).act('attack:0', 'B'); return lost(t); };
    expect([run(10), run(11)]).toEqual([9, 7]);
    const t = put(['.A...B..'], { A: man(['wpn.javelin'], [`${B}rage`]), B: foe() });
    hurt(t, 'A', 5).start('A').dice([6, 4]).act('attack:0:thrown', 'B');
    expect(lost(t)).toBe(4 + 3);
  });

  const self = (name: string, op: unknown): string => act(name, true, op);
  // RC532 2870: "you may instead be reduced to 1 HP and become Stunned until the end of the round".
  const rage = (): Table => put(['.AB.....'], { A: man([], [`${B}deathless-rage`], { rules: [self('blow', { op: 'damage', to: 'self', roll: '30', type: 'blunt' }), self('bleed', { op: 'lose', to: 'self', roll: '30' }), act('twice', true, { op: 'damage', to: 'self', roll: '30', type: 'blunt' }, { op: 'damage', to: 'self', roll: '30', type: 'blunt' })] }), B: foe() }).say('yes').start('A');
  it('tal.berserker.deathless-rage (2807): damage in your activation leaves you on 1 HP and Stunned until the end of the round, once', () => {
    const t = rage().act(go('blow'));
    expect([t.u('A').hp, cond(t, 'A', 'stunned')]).toEqual([1, true]);
    t.end().round();
    expect(cond(t, 'A', 'stunned')).toBe(false);
  });
  it('tal.berserker.deathless-rage (2807): it works again in the next round', () => {
    const t = rage().act(go('blow')).say('yes').end().round();
    hurt(t, 'A', 10).start('A').act(go('blow'));
    expect(t.u('A').hp).toBe(1);
  });
  it('tal.berserker.deathless-rage (2807): once per round, never against HP loss, and not outside your activation', () => {
    expect(rage().act(go('twice')).u('A').hp).toBe(0);
    expect(rage().act(go('bleed')).u('A').hp).toBe(0);
    const o = put(['.AB.....'], { A: man([], [], { rules: [act('far', false, { op: 'damage', to: 'tgt', roll: '30', type: 'blunt' })] }), B: { ...man([], [`${B}deathless-rage`]), side: 1 } }).start('A').act(go('far'), 'B');
    expect(o.u('B').hp).toBe(0);
  });

  const bone = (weapon: string, ...d: [number, number][]): number => { const t = put(['.AB.....'], { A: man([weapon], [`${B}bonebreaker`]), B: foe() }).start('A'); t.dice(...d).act('attack:0', 'B'); used(t); return lost(t); };
  it('tal.berserker.bonebreaker (2808): a Critical Hit with a blunt weapon deals 4 more, and one with a slashing weapon does not', () => {
    const plain = (items: string[], ...d: [number, number][]): number => { const t = put(['.AB.....'], { A: man(items), B: foe() }).start('A'); t.dice(...d).act('attack:0', 'B'); return lost(t); };
    expect(bone('wpn.mace', [6, 6], [6, 2]) - plain(['wpn.mace'], [6, 6], [6, 2])).toBe(4);
    expect(bone('wpn.longsword', [10, 10], [10, 2])).toBe(plain(['wpn.longsword'], [10, 10], [10, 2]));
    expect(bone('wpn.mace', [6, 5])).toBe(plain(['wpn.mace'], [6, 5]));
  });

  const smash = (rows: string[], x: One = {}, more: Record<string, One> = {}): Table => put(rows, { A: man(['wpn.longsword'], [`${B}smash`]), B: foe(x), ...more }).start('A');
  const SMASH = `ability:${B}smash#act.use`;
  it('tal.berserker.smash (2809): 2 AP: move in a straight line, attack, and Push them 1" away if it damages them', () => {
    const t = smash(['A.....B...']).say('East, 5').dice([10, 4]);
    t.act(SMASH, 'B');
    used(t);
    expect([t.u('A').ap, at(t, 'A'), lost(t), at(t, 'B')]).toEqual([1, [5, 0], 7, [7, 0]]);
  });
  it('tal.berserker.smash (2809): no Push without damage, and no attack when 6" are not enough', () => {
    const hard = smash(['A.....B...'], { av: 30 }).say('East, 5').dice([10, 4]).act(SMASH, 'B');
    expect([lost(hard), at(hard, 'A'), at(hard, 'B')]).toEqual([0, [5, 0], [6, 0]]);
    const far = smash(['A........B']).say('East, 6');
    far.dice().act(SMASH, 'B');
    expect([at(far, 'A'), lost(far), far.u('A').ap]).toEqual([[6, 0], 0, 1]);
  });
  it('tal.berserker.smash (2809): the movement may trigger a Reflex Attack', () => {
    const t = smash(['CA....B...'], {}, { C: { ...man(['wpn.longsword']), side: 1 } }).say('react.reflex', 'East, 4').dice([10, 3], [10, 2], [10, 4]).act(SMASH, 'B');
    expect([lost(t, 'A') > 0, t.u('C').ap, lost(t)]).toEqual([true, 2, 7]);
  });

  const WHIRL = `ability:${B}whirlwind#act.use`;
  const whirl = (items = ['wpn.longsword']): Table => put(['.......', '.AB.D..', '.......', '.C.....'], { A: man(items, [`${B}whirlwind`]), B: foe(), C: foe(), D: foe() }).start('A');
  it('tal.berserker.whirlwind (2810): 2 AP: Shift 1", then one attack on each of up to 2 enemies within 2", each in the chain', () => {
    const s = whirl();
    s.stop = true;
    s.dice([10, 6], [10, 5], [10, 2]).act(WHIRL);
    expect(s.ask?.title).toMatch(/Shift up to 1/);
    pick(s, 'no');
    // D is 3" away. C is 2" away, further than the melee distance of a Longsword (R-67).
    expect(s.ask!.options.map((o) => o.label).sort()).toEqual(['B', 'C']);
    pass(s.answer(...s.ask!.options.map((o) => o.id)));
    used(s);
    // The second attack has Disadvantage.
    expect([s.u('A').ap, s.u('A').chain, lost(s, 'B'), lost(s, 'C'), lost(s, 'D')]).toEqual([1, 2, 9, 5, 0]);
  });
  it('tal.berserker.whirlwind (2810): the Shift comes first, and its attacks cannot use Sweep, though two enemies are within 2"', () => {
    const s = whirl(['wpn.great-falchion']);
    s.stop = true;
    s.dice([10, 6], [10, 5], [10, 2]).act(WHIRL);
    expect(s.ask?.title).toMatch(/Shift up to 1/);
    pick(s, 'no');
    const offered: string[] = [];
    s.answer(...s.ask!.options.map((o) => o.id));
    for (let i = 0; i < 8 && s.ask && s.ask.point !== 'act'; i++) { offered.push(...s.ask.options.map((o) => o.id)); s.answer('no'); }
    used(s);
    expect(offered.filter((o) => o.includes('sweep'))).toEqual([]);
    expect(s.evs('attack').map((e) => (e as unknown as { sweep: boolean }).sweep)).toEqual([false, false]);
    // The longer melee distance is gone afterwards.
    expect(s.u('A').rules.filter((r) => r.r === 'fx.class-1.whirl')).toEqual([]);
  });
  it('tal.berserker.whirlwind (2810): the Shift of 1" can bring an enemy within 2"', () => {
    const s = put(['.......', '.A..D..'], { A: man(['wpn.longsword'], [`${B}whirlwind`]), D: foe() }).start('A');
    s.stop = true;
    s.dice([10, 6]).act(WHIRL);
    s.shift(2, 1);
    pass(s.answer(...s.ask!.options.map((o) => o.id)));
    used(s);
    expect([lost(s, 'D'), at(s, 'A')]).toEqual([9, [2, 1]]);
  });

  const pain = (hp: number): Table => { const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${B}pain-fuelled`], { hp: 40 }), B: foe() }); return hurt(t, 'A', hp).start('A'); };
  it('tal.berserker.pain-fuelled (2814): at half HP the first melee weapon attack of each activation rolls one more die, and the second does not', () => {
    const t = pain(20);
    t.dice([10, 2], [10, 3]).act('attack:0', 'B');
    used(t);
    expect(lost(t)).toBe(2 + 3 + 3);
    t.dice([10, 5], [10, 4]).act('attack:0', 'B');
    used(t);
    t.end().round().start('A').dice([10, 2], [10, 3]).act('attack:0', 'B');
    used(t);
  });
  it('tal.berserker.pain-fuelled (2814): nothing above half, and the bonus of that activation is lost with the first attack (R-68)', () => {
    const t = pain(21);
    t.dice([10, 2]).act('attack:0', 'B');
    used(t);
    hurt(t, 'A', 10).dice([10, 5], [10, 4]).act('attack:0', 'B');
    used(t);
  });
  it('tal.berserker.pain-fuelled (2814): a thrown attack is not the first melee weapon attack', () => {
    const t = put(['.AB.....'], { A: man(['wpn.handaxe'], [`${B}pain-fuelled`], { hp: 40 }), B: foe() });
    hurt(t, 'A', 20).start('A').dice([6, 2]).act('attack:0:thrown', 'B');
    used(t);
    t.set((s) => { for (const w of s.units[0].weapons) delete w.out; });
    // The second attack of the activation: two base dice, with Disadvantage.
    t.dice([6, 2], [6, 3], [6, 4]).act('attack:0', 'B');
    used(t);
    expect(lost(t)).toBe(2 + 3 + 2 + 3 + 3);
  });

  const stand = (hp: number): Table => { const t = put(['.AB.....'], { A: man(['wpn.longsword']), B: { ...man([], [`${B}last-stand`]), side: 1, hp: 80 } }); return hurt(t, 'B', hp).start('A'); };
  it('tal.berserker.last-stand (2815): at half HP, +2 AV and Disadvantage on enemy weapon attacks', () => {
    const t = stand(40).dice([10, 8], [10, 4]).act('attack:0', 'B');
    used(t);
    expect(40 - t.u('B').hp).toBe(4 + 3 - 2);
    const u = stand(41).dice([10, 8]).act('attack:0', 'B');
    used(u);
    expect(41 - u.u('B').hp).toBe(8 + 3);
  });
  it('tal.berserker.last-stand (2815): against a Monster too (R-69)', () => {
    const dis = (hp: number): string[] => { const t = put(['.AB.....'], { A: { m: 'mon.goblin' }, B: { ...man([], [`${B}last-stand`]), hp: 80 } }); hurt(t, 'B', hp).free().start('A'); return (t.evs('damage.roll')[0] as unknown as { dis: string[] }).dis; };
    expect([dis(40), dis(41)]).toEqual([['Last Stand'], []]);
  });

  const mist = (weapon = 'wpn.longsword', talents = [`${B}red-mist`]): Table => put(['.AB.....', '.C......'], { A: man([weapon], talents, { ap: 9 }), B: gob(), C: foe({ av: 5 }) }).start('A');
  it('tal.berserker.red-mist (2816): after a kill with a slashing melee attack, the next one meets no AV, and the one after it does', () => {
    const t = mist().dice([10, 4]).act('attack:0', 'B');
    t.dice([10, 7], [10, 6]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(6 + 3);
    t.dice([10, 7], [10, 6]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(9 + 6 + 3 - 5);
    used(t);
  });
  it('tal.berserker.red-mist (2816): not after a blunt kill, not in another activation, and Parry applies normally', () => {
    const blunt = mist('wpn.mace').dice([6, 4]).act('attack:0', 'B');
    blunt.dice([6, 5], [6, 5]).act('attack:0', 'C');
    expect(lost(blunt, 'C')).toBe(5 + 3 - 5);
    const late = mist().dice([10, 4]).act('attack:0', 'B').end().round().start('A').dice([10, 6]).act('attack:0', 'C');
    expect(lost(late, 'C')).toBe(6 + 3 - 5);
    const p = put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}red-mist`]), B: gob(), C: { ...man(['wpn.longsword']), side: 1, hp: 60 } }).start('A').dice([10, 4]).act('attack:0', 'B');
    p.say('react.parry').dice([10, 2], [10, 1], [8, 6]).act('attack:0', 'C');
    expect(lost(p, 'C')).toBe(0);
  });
});
