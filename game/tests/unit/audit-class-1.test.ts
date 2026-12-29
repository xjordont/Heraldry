// The independent audit of the Fighter and the Berserker (6.13). Expected results come from the manuscript's text alone.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table } from '../kit.ts';
import { hasCond } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, finish } from '../../src/setup/create.ts';
import { record } from '../../src/setup/heroes.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-1', 'class-shared', 'weapons'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
type Item = string | { e: string; q?: number; slot?: string };
const F = 'tal.fighter.', B = 'tal.berserker.';
let fx = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit-class-1.${++fx}`; C.addRule(id, id, { name: id, ...spec }); return id; };
const man = (items: Item[], talents: string[] = [], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => ({ plain: ab, rec: { items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : { q: 1, ...i })), talents }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 80, ...x });
const gob = (x: One = {}): One => ({ m: 'mon.goblin', hp: 3, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const hurt = (t: Table, who: string, hp: number): Table => t.set((s) => { s.units[t.id(who)].hp = hp; });
const cond = (t: Table, who: string, c: string): boolean => hasCond(t.u(who), c as never);
const asked = (t: Table, what: string): number => t.asked.filter((q) => JSON.stringify(q).includes(what)).length;
const pass = (t: Table): Table => { while (t.ask?.point === 'react') t.answer('no'); return t; };
const pick = (t: Table, words: string): Table => { const o = t.ask!.options.find((x) => x.id.includes(words) || x.label.includes(words)); if (!o) throw new Error(`no ${words} in ${t.ask!.title}: ${t.ask!.options.map((x) => x.label).join(', ')}`); return t.answer(o.id); };
const used = (t: Table): void => expect(t.left).toBe(0);
/** A Hero of this class, made as a player makes one, with this package. */
const made = (cls: string, pkg: string): ReturnType<typeof finish> => {
  let d = draft('h', 'H');
  for (const [k, v] of [['anc', 'anc.human'], ['bg', 'bg.pauper'], ['cls', cls]]) d = choose(db, d, k, v);
  // STR first, which the Great Falchion and the Morningstar need, then the package, and then whatever is still open.
  for (let i = 0; i < 12; i++) {
    const q = asks(db, d).find((x) => !answered(x) && !x.wait && x.id !== 'pkg') ?? asks(db, d).find((x) => x.id === 'pkg' && !answered(x));
    if (!q) break;
    d = choose(db, d, q.id, q.id === 'pkg' ? pkg : q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return finish(db, d);
};
const none = (cls: string): number => { const p = db.backgrounds.get('bg.pauper'); return p.coins ?? 0; };
const has = (pkg: string): Record<string, number> => { const l: Record<string, number> = {}; const b = made(`cls.${pkg.split('.')[1]}`, pkg); for (const i of [...b.hero.items, ...b.storage]) l[i.e] = (l[i.e] ?? 0) + i.q; return l; };

describe('audit: the Fighter', () => {
  it('cls.fighter (2746): +3 HP for each Level up to 10, and nothing of a tradition', () => {
    const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.pauper', cls: 'cls.fighter', talents: [], powers: [], items: [] });
    expect(record(db, { ...h, lvl: 10 } as never).hpMax - h.hpMax).toBe(9 * 3);
    expect([db.classes.get('cls.fighter').powers, db.classes.get('cls.fighter').cast ?? null]).toEqual([undefined, null]);
  });
  it('pkg.fighter.a (2757): a new Hero has these four, no coins of the package, and wears and wields them', () => {
    expect(has('pkg.fighter.a')).toMatchObject({ 'wpn.shortsword': 1, 'shd.targe': 1, 'arm.ring-shirt': 1, 'wpn.dagger': 1 });
    expect(made('cls.fighter', 'pkg.fighter.a').coins).toBe(none('cls.fighter'));
  });
  it('pkg.fighter.b (2758): one Javelin and one set of Bandages', () => {
    expect(has('pkg.fighter.b')).toMatchObject({ 'wpn.great-falchion': 1, 'arm.ring-shirt': 1, 'wpn.javelin': 1, 'gear.bandages': 1 });
  });
  it('pkg.fighter.c (2759): 4c more than the background gives', () => {
    expect(has('pkg.fighter.c')).toMatchObject({ 'shd.main-gauche': 1, 'arm.leather-coat': 1, 'gear.healers-kit': 1, 'gear.bandages': 1, 'gear.rope': 1 });
    expect(made('cls.fighter', 'pkg.fighter.c').coins - none('cls.fighter')).toBe(4);
  });

  it('tal.fighter.combat-mastery (2763): the second attack with a ranged weapon or another weapon too, but not Disadvantage from another cause, and again in the next activation', () => {
    const t = put(['.AB.....'], { A: man([{ e: 'wpn.longsword', slot: 'main' }, { e: 'wpn.handaxe', slot: 'off' }], [`${F}combat-mastery`]), B: foe() }).start('A');
    t.dice([8, 4]).act('attack:0', 'B').dice([6, 2]).act('attack:1:thrown', 'B');
    used(t);
    t.end().round().start('A').dice([8, 4]).act('attack:0', 'B').dice([8, 5]).act('attack:0', 'B');
    used(t);
    const s = put(['.AB.....'], { A: man(['wpn.great-falchion'], [`${F}combat-mastery`]), B: foe() }).start('A');
    s.dice([10, 4]).act('attack:0', 'B').dice([10, 6], [10, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    used(s);
  });
  it('tal.fighter.shield-drill (2764): not against a Power, and the 1 AV is part of the total that Sunder ignores', () => {
    const dart = rule({ acts: [{ id: 'go', name: 'Go', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 9 }], do: [{ op: 'damage', to: 'tgt', roll: '6', type: 'slashing' }] }] });
    const t = put(['.AB.....'], { A: man([], [], { rules: [dart] }), B: { ...man(['shd.targe'], [`${F}shield-drill`]), side: 1, hp: 80 } }).start('A').act(`ability:${dart}#act.go`, 'B');
    expect(lost(t)).toBe(6);
    const s = put(['.AB.....'], { A: { plain: [3, 0, 0, 0], rec: { cls: 'cls.fighter', lvl: 7, items: [{ e: 'wpn.longsword', q: 1 }] } }, B: { ...man(['shd.targe'], [`${F}shield-drill`]), side: 1, hp: 80, av: 4 } }).start('A').dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect(lost(s)).toBe(5 + 6 + 3 - 1);
  });
  it('tal.fighter.no-escape (2765): the melee distance is that of a Reach weapon, 2 squares, and a second Shift may be answered too', () => {
    const t = put(['....', '..AB', '....'], { A: foe(), B: man(['wpn.halberd'], [`${F}no-escape`], {}, [4, 1, 0, 0]) }).start('A');
    t.shift(1, 1);
    expect(asked(t, 'No Escape')).toBe(0);
    t.say('No Escape').dice([10, 6], [10, 4]).shift(0, 1);
    expect([t.left, lost(t, 'A'), t.u('B').ap, at(t, 'A')]).toEqual([0, 4, 2, [0, 1]]);
    const two = put(['.....', '.AB..', '.....'], { A: foe(), B: man(['wpn.longsword'], [`${F}no-escape`]) }).start('A').say('No Escape', 'No Escape');
    two.dice([10, 6], [10, 4]).shift(0, 1).move(1, 1).dice([10, 7], [10, 3]).shift(0, 1);
    expect([two.left, two.u('B').ap, lost(two, 'A')]).toEqual([0, 1, 4 + 3]);
  });
  it('tal.fighter.no-escape (2765): not without the AP', () => {
    const t = put(['...', '.AB', '...'], { A: foe(), B: man(['wpn.longsword'], [`${F}no-escape`]) }).start('A').set((s) => { s.units[1].ap = 0; }).shift(0, 1);
    expect(asked(t, 'No Escape')).toBe(0);
  });
  it("tal.fighter.duelists-riposte (2766): not with a single AP, no attack on an attacker who is out of melee distance, and the AP is spent all the same", () => {
    const run = (weapon: string, rows: string[], ap: number): Table => put(rows, { A: man([weapon], [], { hp: 60 }, [4, 1, 0, 0]), B: { ...man(['wpn.longsword'], [`${F}duelists-riposte`]), side: 1, hp: 60 } }).set((s) => { s.units[1].ap = ap; }).start('A').say("Duelist's Riposte");
    const poor = run('wpn.longsword', ['AB'], 1).dice([10, 2]).act('attack:0', 'B');
    expect([poor.left, poor.u('B').ap, lost(poor)]).toEqual([0, 1, 2 + 4]);
    const far = run('wpn.halberd', ['A.B'], 3).dice([10, 2], [10, 6]).act('attack:0', 'B');
    expect([far.left, far.u('B').ap, lost(far), lost(far, 'A')]).toEqual([0, 1, 0, 0]);
  });
  it('tal.fighter.guard-break (2770): in a Sweep against every target, once each, and nothing against no AV', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.great-falchion'], [`${F}guard-break`]), B: foe({ av: 3 }), C: foe() }).start('A').dice([10, 7], [10, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.left, lost(t), lost(t, 'C')]).toEqual([0, 5 + 3 - 2, 5 + 3]);
  });
  it('tal.fighter.guard-break (2770): a Parry that would be exactly equal now fails, and the Riposte of one that holds is 1 lower too', () => {
    const run = (parry: [number, number][]): Table => put(['.AB.....'], { A: man(['wpn.longsword'], [`${F}guard-break`], { hp: 60 }), B: { ...man(['wpn.longsword']), side: 1, hp: 60 } }).start('A').say('react.parry').dice([10, 4], ...parry).act('attack:0', 'B');
    expect(lost(run([[10, 4]]))).toBe(4 + 3);
    expect(lost(run([[10, 5]]))).toBe(0);
    const rip = run([[10, 10], [10, 2]]);
    expect([lost(rip), lost(rip, 'A')]).toEqual([0, 10 + 2 + 3 - 1]);
  });
  it('tal.fighter.relentless (2771): with the last AP spent on the Push, and as the second attack of the activation with Disadvantage', () => {
    const t = put(['.AB#....', '.###....'], { A: man(['wpn.longsword'], [`${F}relentless`]), B: foe() }).set((s) => { s.units[0].ap = 2; }).start('A');
    t.dice([10, 5]).act('attack:0', 'B');
    t.set((s) => { s.units[0].ap = 1; });
    t.say('Longsword: B').dice([20, 15], [20, 14], [10, 8], [10, 3]).act('push', 'B');
    expect([t.left, t.u('A').ap, lost(t)]).toEqual([0, 0, 5 + 3 + 3 + 3]);
  });
  it('tal.fighter.iron-discipline (2772): your own failed Push in your own activation, which Relentless then follows', () => {
    const t = put(['.AB#....', '.###....'], { A: man(['wpn.longsword'], [`${F}iron-discipline`, `${F}relentless`]), B: foe() }).start('A');
    t.say('Iron Discipline', 'Longsword: B').dice([20, 2], [20, 12], [20, 18], [20, 15], [10, 4]).act('push', 'B');
    expect([t.left, t.u('A').ap, lost(t)]).toEqual([0, 1, 7]);
  });
  it('tal.fighter.spiked-armour (2773): two wearers in one Sweep cost 2 HP, temporary HP do not hide the damage, and a wearer at 0 HP has no armour that answers (R-115)', () => {
    const wearer = (x: One = {}): One => ({ ...man(['arm.ring-shirt'], [`${F}spiked-armour`]), side: 1, hp: 60, ...x });
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.great-falchion'], [], { hp: 60 }), B: wearer(), C: wearer() }).start('A').dice([10, 9], [10, 8], [6, 1], [6, 1]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.left, lost(t, 'A')]).toEqual([0, 2]);
    const thp = put(['.AB.....'], { A: man(['wpn.longsword'], [], { hp: 60 }), B: wearer({ thp: 30 }) }).start('A').dice([10, 8], [6, 1]).act('attack:0', 'B');
    expect([lost(thp), lost(thp, 'A')]).toEqual([0, 1]);
    const last = put(['.AB.....'], { A: man(['wpn.longsword'], [], { hp: 60 }), B: wearer() });
    hurt(last, 'B', 2).start('A').dice([10, 8], [6, 1], [20, 8]).act('attack:0', 'B');
    expect([last.u('B').hp, lost(last, 'A')]).toEqual([0, 0]);
  });
  it('tal.fighter.spiked-armour (2773): a Monster of Size L beside the wearer loses it, and one that strikes from 2" away does not', () => {
    const w = (): One => ({ ...man(['arm.ring-shirt'], [`${F}spiked-armour`]), side: 1, hp: 60 });
    const reach = put(['.A.B....'], { A: man(['wpn.halberd'], [], { hp: 60 }, [4, 1, 0, 0]), B: w() }).start('A').dice([10, 8], [6, 1]).act('attack:0', 'B');
    expect([lost(reach) > 0, lost(reach, 'A')]).toEqual([true, 0]);
    // A Large Monster stands on 2 by 2 squares: B is beside the far column of it.
    const id = db.monsters.all.find((m) => /^L/.test(String((m as { sz?: unknown }).sz)) || (m as { sz?: unknown }).sz === 2)!.id;
    const big = put(['.....', '.A.B.', '.....', '.....'], { A: { m: id, hp: 60 }, B: { ...w(), side: 0 } }).free().start('A');
    const wounds = big.evs('damage').filter((e) => (e as unknown as { u: number }).u === big.id('B') && ((e as unknown as { n: number }).n ?? 0) > 0).length;
    expect(wounds, JSON.stringify(big.evs('damage'))).toBeGreaterThan(0);
    expect([id, 60 - big.u('A').hp]).toEqual([id, wounds]);
  });
  it('tal.fighter.war-master (2777): a melee attack after a thrown one has none, two Light weapons neither, and Disadvantage from a Sweep stays', () => {
    const t = put(['.AB.....'], { A: man([{ e: 'wpn.longsword', slot: 'main' }, { e: 'wpn.handaxe', slot: 'off' }], [`${F}war-master`]), B: foe() }).start('A');
    t.dice([6, 2]).act('attack:1:thrown', 'B').dice([8, 4]).act('attack:0', 'B');
    used(t);
    const s = put(['.AB.....'], { A: man(['wpn.great-falchion'], [`${F}war-master`]), B: foe() }).start('A');
    s.dice([10, 4]).act('attack:0', 'B').dice([10, 6], [10, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    used(s);
  });
  it('tal.fighter.commanding-presence (2778): a Knocked Out ally is no choice, declining keeps the use, and it works again in the next round', () => {
    const t = put(['.AB.C...', '........'], { A: man(['wpn.longsword'], [`${F}commanding-presence`]), B: foe(), C: man(['wpn.longsword']) });
    hurt(t, 'C', 0).start('A').dice([10, 4]).act('attack:0', 'B');
    expect(asked(t, 'Commanding')).toBe(0);
    hurt(t, 'C', 10).dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect(asked(t, 'Commanding')).toBe(1);
    // Declined above: another hit in the round offers it again.
    t.dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect(asked(t, 'Commanding')).toBe(2);
  });
  it('tal.fighter.commanding-presence (2778): also for a Reflex Attack in the activation of an enemy', () => {
    const t = put(['.BA.C...'], { A: man(['wpn.longsword'], [`${F}commanding-presence`]), B: foe(), C: man(['wpn.longsword']) }).start('B').say('react.reflex');
    // A Reflex Attack rolls with Disadvantage.
    t.dice([10, 4], [10, 6]).move(0, 0);
    expect([t.left, asked(t, 'Commanding')]).toEqual([0, 1]);
  });
  it('tal.fighter.commanding-presence (2778): the ally may use Sweep, which any melee attack with such a weapon may (3595)', () => {
    const t = put(['.AB.....', '..CD....'], { A: man(['wpn.longsword'], [`${F}commanding-presence`]), B: foe(), C: man(['wpn.great-falchion']), D: foe() }).start('A');
    t.stop = true;
    t.dice([10, 4]).act('attack:0', 'B');
    pass(t);
    pick(pick(t, 'yes'), 'no');
    expect(t.ask!.title).toMatch(/attack/);
    expect(t.ask!.options.some((o) => /sweep/i.test(o.id + o.label)), t.ask!.options.map((o) => o.label).join(', ')).toBe(true);
  });
  it('tal.fighter.killing-pursuit (2779): of two base dice, one counts as its maximum and the other as it fell, and one AP is not enough', () => {
    const go = (ap: number): Table => {
      const t = put(['..AB....'], { A: foe(), B: { plain: [3, 0, 0, 0], rec: { cls: 'cls.fighter', lvl: 9, items: [{ e: 'wpn.longsword', q: 1 }], talents: [`${F}killing-pursuit`] } } }).set((s) => { s.units[1].ap = ap; }).start('A');
      t.stop = true;
      return t;
    };
    const t = go(3).dice([10, 3], [10, 5], [10, 4]);
    t.shift(1, 0);
    pick(t, 'killing-pursuit').shift(2, 0);
    pass(t);
    // The player keeps the 5, and the 3 becomes 10, which explodes for 4.
    expect([t.left, lost(t, 'A')]).toEqual([0, 10 + 5 + 4 + 3]);
    const poor = go(1).shift(1, 0);
    expect(poor.ask?.point).toBe('act');
  });
});

describe('audit: the Berserker', () => {
  it('cls.berserker (2783): +2 HP for each Level up to 10, and nothing of a tradition', () => {
    const h = record(db, { id: 'h', name: 'H', anc: 'anc.human', bg: 'bg.pauper', cls: 'cls.berserker', talents: [], powers: [], items: [] });
    expect(record(db, { ...h, lvl: 10 } as never).hpMax - h.hpMax).toBe(9 * 2);
    expect([db.classes.get('cls.berserker').powers, db.classes.get('cls.berserker').cast ?? null]).toEqual([undefined, null]);
  });
  it('pkg.berserker.a (2794): three items and no coins', () => {
    expect(has('pkg.berserker.a')).toMatchObject({ 'wpn.morningstar': 1, 'arm.hide-cuirass': 1, 'wpn.handaxe': 1 });
    expect(made('cls.berserker', 'pkg.berserker.a').coins).toBe(none('cls.berserker'));
  });
  it('pkg.berserker.b (2795): two Bandages, and 3c', () => {
    // One Club of the package, and one of the Pauper (2569).
    expect(has('pkg.berserker.b')).toMatchObject({ 'wpn.club': 2, 'shd.targe': 1, 'arm.leather-coat': 1, 'gear.bandages': 2 });
    expect(made('cls.berserker', 'pkg.berserker.b').coins - none('cls.berserker')).toBe(3);
  });
  it('pkg.berserker.c (2796): three Handaxes, and 1c', () => {
    expect(has('pkg.berserker.c')).toMatchObject({ 'wpn.handaxe': 3, 'arm.leather-coat': 1, 'shd.targe': 1, 'gear.bandages': 1 });
    expect(made('cls.berserker', 'pkg.berserker.c').coins - none('cls.berserker')).toBe(1);
  });

  const line = ['.AB.....', '.C......', '.D......'];
  it('tal.berserker.hewing-strike (2800): a kill with the bonus attack allows another, each for 1 AP, and without AP there is none', () => {
    const t = put(['.AB.....', '.CD.....'], { A: man(['wpn.longsword'], [`${B}hewing-strike`]), B: gob(), C: gob(), D: foe() }).start('A');
    t.stop = true;
    t.dice([10, 4], [10, 6], [10, 5], [10, 9], [10, 2]).act('attack:0', 'B');
    pick(pick(t, 'yes'), 'no');
    pick(t, 'C');
    pick(pick(t, 'yes'), 'no');
    pass(t);
    expect([t.left, t.u('A').ap, lost(t, 'D')]).toEqual([0, 0, 2 + 3]);
    const poor = put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}hewing-strike`]), B: gob(), C: foe() }).set((s) => { s.units[0].ap = 1; });
    poor.start('A').set((s) => { s.units[0].ap = 1; }).dice([10, 4]).act('attack:0', 'B');
    expect([asked(poor, 'Hewing'), lost(poor, 'C')]).toEqual([0, 0]);
  });
  it('tal.berserker.hewing-strike (2800): not for a Reflex Attack in the activation of an enemy', () => {
    const t = put(['.BA.....', '..C.....'], { A: man(['wpn.longsword'], [`${B}hewing-strike`]), B: foe({ hp: 3 }), C: foe() }).start('B').say('react.reflex');
    t.dice([10, 8], [10, 7], [20, 8]).move(0, 0);
    expect([t.left, t.u('B').hp, asked(t, 'Hewing')]).toEqual([0, 0, 0]);
  });
  it('tal.berserker.pain-fuelled (2814): the additional attack of Hewing Strike is not the first of the activation, and rolls no additional die', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}hewing-strike`, `${B}pain-fuelled`], { hp: 40 }), B: gob(), C: foe() });
    hurt(t, 'A', 20).start('A').say('yes');
    // Two dice for the first; for the second, one die with Disadvantage.
    t.dice([10, 4], [10, 3], [10, 6], [10, 2]).act('attack:0', 'B');
    expect([t.left, lost(t, 'C')]).toEqual([0, 2 + 3]);
  });
  it('tal.berserker.blood-frenzy (2801): with an odd Max HP, half of 21 is reached at 10, a second attack sees the wound of the first, and with Rage it is 4', () => {
    const run = (hp: number, rage = false): number => { const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${B}blood-frenzy`, ...(rage ? [`${B}rage`] : [])], { hp: 40 }), B: foe({ hp: 21 }) }); hurt(hurt(t, 'B', hp), 'A', rage ? 20 : 40).start('A').dice([10, 2]).act('attack:0', 'B'); return hp - t.u('B').hp; };
    expect([run(10), run(11), run(10, true)]).toEqual([2 + 3 + 2, 2 + 3, 2 + 3 + 4]);
    const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${B}blood-frenzy`]), B: foe({ hp: 40 }) });
    hurt(t, 'B', 24).start('A').dice([10, 4]).act('attack:0', 'B').dice([10, 4], [10, 4]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(24 - 7 - 9);
  });
  it('tal.berserker.reckless-charge (2802): along a diagonal, not round a corner, and not after two Moves of 2" with a bend', () => {
    const run = (rows: string[], go: (t: Table) => void): number => { const t = put(rows, { A: man(['wpn.longsword'], [`${B}reckless-charge`]), B: foe() }).start('A'); go(t); t.dice([10, 4]).act('attack:0', 'B'); return lost(t); };
    // Two diagonal squares are 3" in a straight line.
    expect(run(['A....', '.....', '.....', '...B.'], (t) => t.move(2, 2, [1, 1]))).toBe(4 + 3 + 2);
    // 2" down, 2" along: 4" of movement, and never 3" in a straight line.
    expect(run(['A.....', '......', '...B..'], (t) => t.move(2, 2, [0, 1], [0, 2], [1, 2]))).toBe(4 + 3);
  });
  it('tal.berserker.rage (2803): once in a Sweep against each target, and Max HP 21 is at half with 10', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.great-falchion'], [`${B}rage`], { hp: 21 }), B: foe(), C: foe() });
    hurt(t, 'A', 10).start('A').dice([10, 7], [10, 4]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.left, lost(t), lost(t, 'C')]).toEqual([0, 4 + 3 + 2, 4 + 3 + 2]);
    const u = put(['.AB.....'], { A: man(['wpn.longsword'], [`${B}rage`], { hp: 21 }), B: foe() });
    hurt(u, 'A', 11).start('A').dice([10, 4]).act('attack:0', 'B');
    expect(lost(u)).toBe(7);
  });
  it('tal.berserker.deathless-rage (2807): a Riposte in your own activation is damage too', () => {
    const t = put(['.AB.....'], { A: man(['wpn.longsword'], [`${B}deathless-rage`]), B: { ...man(['wpn.longsword']), side: 1, hp: 60 } });
    hurt(t, 'A', 4).start('A').say('react.parry', 'yes').dice([10, 2], [10, 10], [10, 3]).act('attack:0', 'B'); // RC532 2870: "you may instead be reduced to 1 HP and become Stunned until the end of the round".
    expect([t.left, t.u('A').hp, cond(t, 'A', 'stunned')]).toEqual([0, 1, true]);
  });
  it('tal.berserker.bonebreaker (2808): a ranged blunt attack too, every target of a Sweep, and the 4 are blunt: AV reduces them', () => {
    const hit = (talents: string[], av: number): number => { const t = put(['.A...B..'], { A: man(['wpn.sling'], talents, {}, [0, 3, 0, 0]), B: foe({ av }) }).start('A').dice([4, 4], [4, 2]).act('attack:0', 'B'); return lost(t); };
    expect(hit([`${B}bonebreaker`], 0) - hit([], 0)).toBe(4);
    expect(hit([], 20)).toBe(0);
    // 4 + 2 + 3 + 4, against half of 20 AV (blunt Critical Hit, 5.3).
    expect(hit([`${B}bonebreaker`], 20)).toBe(13 - 10);
    const sweep = (talents: string[]): number[] => { const t = put(['.AB.....', '.C......'], { A: man(['wpn.flail'], talents), B: foe(), C: foe() }).start('A').dice([8, 8], [8, 8], [8, 2]).act('attack:0', 'B', { opts: ['sweep'] }); return [lost(t), lost(t, 'C')]; };
    expect(sweep([])).toEqual([8 + 2 + 3, 8 + 2 + 3]);
    expect(sweep([`${B}bonebreaker`])).toEqual([8 + 2 + 3 + 4, 8 + 2 + 3 + 4]);
  });

  const SMASH = `ability:${B}smash#act.use`;
  it('tal.berserker.smash (2809): from beside them without a step, and a Push alone never moves a bystander', () => {
    const t = put(['.....', '.AB..', '.C...', '.....'], { A: man(['wpn.great-falchion'], [`${B}smash`]), B: foe(), C: foe() }).start('A').say('no').dice([10, 6]).act(SMASH, 'B');
    expect([t.left, lost(t), at(t, 'A'), at(t, 'B'), at(t, 'C')]).toEqual([0, 9, [1, 1], [3, 1], [1, 2]]);
  });
  it('tal.berserker.smash (2809): it counts in the multi-attack chain, costs 2 AP, and gives nothing to Reckless Charge (R-66)', () => {
    const t = put(['A....B..'], { A: man(['wpn.longsword'], [`${B}smash`, `${B}reckless-charge`]), B: foe() }).start('A').say('East, 4').dice([10, 4]).act(SMASH, 'B');
    expect([t.left, lost(t), t.u('A').chain, t.u('A').ap]).toEqual([0, 7, 1, 1]);
    expect(t.no(SMASH, 'B')).toMatch(/AP/);
  });
  const WHIRL = `ability:${B}whirlwind#act.use`;
  it('tal.berserker.whirlwind (2810): one enemy is enough, never two attacks on the same one, and Pain Fuelled counts for the first attack alone', () => {
    const t = put(['.......', '.AB....', '.......', '.C.....'], { A: man(['wpn.longsword'], [`${B}whirlwind`, `${B}pain-fuelled`], { hp: 40 }), B: foe(), C: foe() });
    hurt(t, 'A', 20).start('A');
    t.stop = true;
    t.dice([10, 6], [10, 5], [10, 4], [10, 2]).act(WHIRL);
    pick(t, 'no');
    pass(t.answer(...t.ask!.options.map((o) => o.id)));
    expect([t.left, lost(t), lost(t, 'C')]).toEqual([0, 6 + 5 + 3, 2 + 3]);
    const one = put(['.AB....'], { A: man(['wpn.longsword'], [`${B}whirlwind`]), B: foe() }).start('A');
    one.stop = true;
    one.dice([10, 6]).act(WHIRL);
    pick(one, 'no');
    pass(one.answer(...one.ask!.options.slice(0, 1).map((o) => o.id)));
    expect([one.left, lost(one), one.evs('attack').length]).toEqual([0, 9, 1]);
  });
  it('tal.berserker.pain-fuelled (2814): the dice of a Reflex Attack in the activation of another are those of the weapon', () => {
    const t = put(['.BA.....'], { A: man(['wpn.longsword'], [`${B}pain-fuelled`], { hp: 40 }), B: foe() });
    hurt(t, 'A', 20).start('B').say('react.reflex').dice([10, 4], [10, 6]).move(0, 0);
    expect([t.left, lost(t)]).toEqual([0, 7]);
  });
  it('tal.berserker.last-stand (2815): a ranged weapon attack too, not a Power, and the attack that brings you to half still meets the AV you had', () => {
    const b = (hp: number, a: One, rows = ['.A...B..']): Table => hurt(put(rows, { A: a, B: { ...man([], [`${B}last-stand`]), side: 1, hp: 80 } }), 'B', hp).start('A');
    const bow = b(40, man(['wpn.shortbow'], [], {}, [0, 3, 0, 0])).dice([6, 5], [6, 4]).act('attack:0', 'B');
    expect([bow.left, 40 - bow.u('B').hp]).toEqual([0, 4 + 3 - 2]);
    const dart = rule({ acts: [{ id: 'go', name: 'Go', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 9 }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'slashing' }] }] });
    const p = b(40, man([], [], { rules: [dart] })).dice([8, 5]).act(`ability:${dart}#act.go`, 'B');
    expect([p.left, 40 - p.u('B').hp]).toEqual([0, 5 - 2]);
    const over = b(44, man(['wpn.longsword']), ['.AB.....']).dice([10, 5]).act('attack:0', 'B');
    expect(44 - over.u('B').hp).toBe(8);
  });
  it('tal.berserker.red-mist (2816): the kill in a Sweep does not take the AV of the other targets of that same attack', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.great-falchion'], [`${B}red-mist`]), B: gob(), C: foe({ av: 5 }) }).start('A').dice([10, 9], [10, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.left, t.u('B').hp, lost(t, 'C')]).toEqual([0, 0, 7 + 3 - 5]);
    t.dice([10, 9], [10, 6]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(5 + 6 + 3);
  });
  it('tal.berserker.red-mist (2816): one attack alone: Hewing Strike after a blunt kill meets the AV again', () => {
    const t = put(['.AB.....', 'DC......'], { A: man(['wpn.longsword'], [`${B}red-mist`, `${B}hewing-strike`], { ap: 9 }), B: gob(), C: gob(), D: foe({ av: 5 }) }).start('A');
    t.dice([10, 6]).act('attack:0', 'B');
    // The next one is blunt: it uses Red Mist up, and its kill brings no new one.
    t.set((s) => { s.units[0].items.push({ e: 'wpn.mace', q: 1 }); s.units[0].items[0].slot = undefined; });
    t.act('gear', { opts: ['main:1'] });
    t.say('yes').dice([6, 4], [6, 5], [6, 5], [6, 4]).act('attack:0', 'C');
    expect([t.left, lost(t, 'D')]).toEqual([0, 4 + 3 - 5]);
  });
  it('tal.berserker.red-mist (2816): a thrown attack in between neither uses it nor gains from it', () => {
    const t = put(line, { A: man([{ e: 'wpn.longsword', slot: 'main' }, { e: 'wpn.handaxe', slot: 'off' }], [`${B}red-mist`]), B: gob(), C: foe({ av: 5 }), D: foe() }).start('A').dice([8, 6]).act('attack:0', 'B');
    t.dice([6, 5], [6, 5]).act('attack:1:thrown', 'C');
    expect(lost(t, 'C')).toBe(5 + 3 - 5);
    t.dice([8, 5], [8, 4]).act('attack:0', 'C');
    expect([t.left, lost(t, 'C')]).toEqual([0, 3 + 4 + 3]);
  });
});

// The second audit: the corrections of the first, and what waited for the engine.
describe('close: the Fighter and the Berserker', () => {
  const half = (items: Item[], talents: string[], ab: Abs = [3, 0, 0, 0]): One => man(items, talents.map((x) => B + x), { hp: 40 }, ab);
  it('tal.berserker.pain-fuelled (2814): a Sweep rolls one base die with Disadvantage whatever would add dice (3595), and it was the first attack all the same', () => {
    const t = put(['.AB.....', '.C......'], { A: half(['wpn.great-falchion'], ['pain-fuelled']), B: foe(), C: foe() });
    hurt(t, 'A', 20).start('A').dice([10, 7], [10, 4]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.left, lost(t), lost(t, 'C')]).toEqual([0, 4 + 3, 4 + 3]);
    // The second attack: one die with Disadvantage, and none added.
    t.dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 7 + 5 + 3]);
  });
  it('tal.berserker.pain-fuelled (2814): two Light weapons are one attack (3590), so each of its two rolls has the additional die', () => {
    const t = put(['.AB.....'], { A: half([{ e: 'wpn.handaxe', slot: 'main' }, { e: 'wpn.handaxe', slot: 'off' }], ['pain-fuelled']), B: foe() });
    hurt(t, 'A', 20).start('A').dice([6, 2], [6, 3], [6, 2], [6, 3]).act('attack:0+1', 'B');
    expect([t.left, lost(t)]).toEqual([0, 2 + 3 + 3]);
  });
  it('tal.berserker.pain-fuelled (2814): the free attack of Cleave is not the first, and rolls no additional die', () => {
    const t = put(['.AB.....', '.C......'], { A: half(['wpn.claymore'], ['pain-fuelled'], [5, 0, 0, 0]), B: gob(), C: foe() });
    // Cleave counts in the chain: the second attack of the activation, one die with Disadvantage.
    hurt(t, 'A', 20).start('A').say('C').dice([12, 5], [12, 4], [12, 7], [12, 6]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, lost(t, 'C')]).toEqual([0, 0, 6 + 5]);
  });
  it('tal.berserker.pain-fuelled (2814): a first attack that is Dodged was the first', () => {
    const t = put(['.AB.....'], { A: half(['wpn.longsword'], ['pain-fuelled']), B: foe() });
    hurt(t, 'A', 20).start('A').say('react.dodge').dice([10, 4], [10, 3], [20, 19]).act('attack:0', 'B');
    expect(lost(t)).toBe(0);
    t.free().dice([10, 6], [10, 5]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 5 + 3]);
  });

  it('tal.berserker.red-mist (2816): a kill by the attack that used it up brings a new one, and Hewing Strike inside that attack ignores the AV', () => {
    const t = put(['.AB.....', 'DC......'], { A: man(['wpn.longsword'], [`${B}red-mist`, `${B}hewing-strike`], { ap: 9 }), B: gob(), C: gob({ av: 5 }), D: foe({ av: 5 }) }).start('A');
    t.dice([10, 6]).act('attack:0', 'B');
    t.say('yes').dice([10, 4], [10, 3], [10, 7], [10, 6]).act('attack:0', 'C');
    expect([t.left, t.u('C').hp, lost(t, 'D')]).toEqual([0, 0, 6 + 3]);
    // Hewing Strike was the next attack, and D stands: AV again.
    t.dice([10, 7], [10, 6]).act('attack:0', 'D');
    expect([t.left, lost(t, 'D')]).toEqual([0, 9 + 6 + 3 - 5]);
  });
  it('tal.berserker.red-mist (2816): two kills in one Sweep still speak of one next attack', () => {
    // The Sweep takes in D as well.
    const t = put(['.AB.....', 'DC......'], { A: man(['wpn.great-falchion'], [`${B}red-mist`]), B: gob(), C: gob(), D: foe({ av: 5 }) }).start('A');
    t.dice([10, 7], [10, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([t.u('B').hp, t.u('C').hp]).toEqual([0, 0]);
    t.dice([10, 7], [10, 6]).act('attack:0', 'D').dice([10, 7], [10, 6]).act('attack:0', 'D');
    expect([t.left, lost(t, 'D')]).toEqual([0, (10 - 5) + 9 + (9 - 5)]);
  });
  it('tal.berserker.red-mist (2816): neither Chest AD nor a Block helps the target, and a Dodge does, which uses it up', () => {
    const go = (react: string): Table => put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}red-mist`]), B: gob(), C: { ...man(['arm.ring-shirt', 'shd.targe']), side: 1, hp: 60 } }).start('A').dice([10, 6]).act('attack:0', 'B').free().say(react);
    const b = go('react.block').act('attack:0', 'C');
    // What was rolled is what they suffer, although they have paid for the Block.
    const roll = b.evs('damage.roll').at(-1) as unknown as { total: number };
    expect([b.u('C').ap, lost(b, 'C')]).toEqual([2, roll.total]);
    const d = go('react.dodge').dice([10, 6], [10, 4], [20, 19]).act('attack:0', 'C');
    expect(lost(d, 'C')).toBe(0);
    d.free().dice([10, 9], [10, 8], [6, 3]).act('attack:0', 'C');
    expect([d.left, lost(d, 'C') < 8 + 3]).toEqual([0, true]);
  });
  it('tal.berserker.red-mist (2816): if the next attack is a Sweep, none of its targets applies AV', () => {
    const t = put(['.AB.....', 'DC......'], { A: man(['wpn.great-falchion'], [`${B}red-mist`]), B: gob(), C: foe({ av: 5 }), D: foe({ av: 2 }) }).start('A');
    t.dice([10, 7]).act('attack:0', 'B').dice([10, 7], [10, 6]).act('attack:0', 'C', { opts: ['sweep'] });
    expect([t.left, lost(t, 'C'), lost(t, 'D')]).toEqual([0, 6 + 3, 6 + 3]);
  });
  it('tal.berserker.red-mist (2816): the free attack of Cleave is the next melee weapon attack', () => {
    const t = put(['.AB.....', '.C......'], { A: man(['wpn.claymore'], [`${B}red-mist`], {}, [5, 0, 0, 0]), B: gob(), C: foe({ av: 5 }) }).start('A').say('C').dice([12, 5], [12, 7], [12, 6]).act('attack:0', 'B');
    expect([t.left, lost(t, 'C')]).toEqual([0, 6 + 5]);
    t.dice([12, 7], [12, 6]).act('attack:0', 'C');
    expect([t.left, lost(t, 'C')]).toEqual([0, 11 + 6 + 5 - 5]);
  });

  it('tal.fighter.commanding-presence (2778): the Sweep of the ally strikes both with one roll, costs no AP, and leaves the chain of the ally alone', () => {
    const t = put(['.AB.....', '..CD....'], { A: man(['wpn.longsword'], [`${F}commanding-presence`]), B: foe(), C: man(['wpn.great-falchion']), D: foe() }).start('A');
    t.stop = true;
    pass(t.dice([10, 4], [10, 8], [10, 5]).act('attack:0', 'B'));
    pick(pick(t, 'yes'), 'no');
    pass(pick(t, 'Sweep'));
    expect([t.left, lost(t), lost(t, 'D'), t.u('C').ap, t.u('C').chain]).toEqual([0, 4 + 3 + 5 + 3, 5 + 3, 3, 0]);
    // The first attack of the ally's own activation has no Disadvantage.
    t.stop = false;
    t.end().start('C').dice([10, 7]).act('attack:0', 'D');
    expect([t.left, lost(t, 'D')]).toEqual([0, 8 + 10]);
  });
  it('tal.fighter.commanding-presence (2778): one use for a Sweep that damages two, none again in the round, and one more in the next round', () => {
    const t = put(['.AB.....', '.DC.....'], { A: man(['wpn.great-falchion'], [`${F}commanding-presence`]), B: foe(), D: foe(), C: man(['wpn.longsword']) }).start('A').say('Commanding', 'yes');
    t.free().say('yes', 'Longsword: B').act('attack:0', 'B', { opts: ['sweep'] });
    const by = (): number => t.evs('attack').filter((e) => (e as unknown as { u: number }).u === t.id('C')).length;
    expect(by()).toBe(1);
    t.say('yes', 'Longsword: B').act('attack:0', 'B');
    expect(by()).toBe(1);
    t.end().round().start('A').say('yes', 'Longsword: B').act('attack:0', 'B');
    expect(by()).toBe(2);
  });
  it('tal.fighter.commanding-presence (2778): an ally at exactly 6" may, and one at 7" may not', () => {
    const run = (row: string): number => asked(put([row], { A: man(['wpn.longsword'], [`${F}commanding-presence`]), B: foe(), C: man(['wpn.longsword']) }).start('A').dice([10, 4]).act('attack:0', 'B'), 'Commanding');
    expect([run('BA.....C.'), run('BA......C')]).toEqual([1, 0]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('tal.berserker.red-mist (2816): an enemy Hero who is Knocked Out has been reduced to 0 HP too, and a blow that leaves 1 HP brings nothing', () => {
    const go = (hp: number): number => {
      const t = put(['.AB.....', '.C......'], { A: man(['wpn.longsword'], [`${B}red-mist`]), B: foe({ hp }), C: foe({ av: 5 }) }).start('A').dice([10, 6], ...(hp > 9 ? [] : [[20, 10] as [number, number]])).act('attack:0', 'B');
      expect(t.left).toBe(0);
      return lost(t.dice([10, 7], [10, 6]).act('attack:0', 'C'), 'C');
    };
    expect([go(9), go(10)]).toEqual([6 + 3, 6 + 3 - 5]);
  });
});
