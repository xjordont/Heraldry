// What RC532 changed in Hero content: ancestries, backgrounds, talents, Powers, items, and gear. Numbers in brackets are lines of source/Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { D } from '../../src/engine/data.ts';
import { view } from '../../src/engine/space.ts';
import { hasCond, maxNrg } from '../../src/engine/query.ts';
import type { CondName, Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready(); });

type Ab = [number, number, number, number];
let n = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.rc532.${++n}`; C.addRule(id, id, { name: id, ...spec }); return id; };
/** A free button that does this to anybody within 24". */
const zap = (...ops: Op[]): { r: string; go: string } => { const r = rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: false, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] }); return { r, go: `ability:${r}#act.go` }; };
const fire = (k: number): Op => ({ op: 'damage', to: 'tgt', roll: `${k}`, type: 'fire' });
const hero = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = [], ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, hp: 20, ap: 9, luck: 0, ...x, rules: [...rules, ...(x.rules ?? [])], rec: { items: items.map((l) => { const [e, slot] = l.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; }), ...x.rec } });
const foe = (x: Partial<Who> = {}, items: string[] = [], rules: string[] = []): Who => hero(rules, { side: 1, hp: 60, ap: 9, ...x }, items);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const has = (t: Table, w: string, c: string): boolean => hasCond(t.u(w), c as CondName);
const xy = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];
const qty = (t: Table, w: string, e: string): number => t.u(w).items.filter((i) => i.e === e).reduce((k, i) => k + i.q, 0);
/** How often a question with this label was asked. */
const asked = (t: Table, label: string): number => t.asked.filter((q) => q.options.some((o) => o.label.startsWith(label))).length;
/** The same table with a yes, and with a no. */
const both = <T>(f: (yes: string[]) => T): [T, T] => [f(['yes']), f([])];
const SWORD = 'wpn.longsword@main';
const mage = (talents: string[], powers: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ap: 9, nrg: 9, lvl: 9, luck: 0, ...x, rules: [rule({ mods: [{ q: 'nrgMax', v: 30 }] })], rec: { talents, powers } });
const BOLT = 'pow.sorcery.chaos-bolt', LASH = 'pow.druidic.thorn-lash', DART = 'pow.arcane.arcane-dart', FAIL: [number, number] = [20, 5], OK: [number, number] = [20, 15];

describe('backgrounds that say "may"', () => {
  it('bg.nomad (2497): one point less from a hazard, or the use is kept', () => {
    const z = 'scn.rc532.vent'; C.addProg(`${z}#do`, z, [{ op: 'area', at: 'self', shape: { aura: 1 }, hits: 'any' }, { op: 'damage', to: 'tgt', roll: '3', type: 'fire' }] as Op[]);
    const blow = (t: Table): number => { t.run((g) => { g.push('prog', { c: { self: 0, tgt: 0, by: -1, own: -1, ent: z, names: {} }, ps: [{ p: `${z}#do`, i: 0 }] }); }); return 20 - t.u('A').hp; };
    expect(both((yes) => blow(put(['A...'], { A: hero(['bg.nomad']) }).say(...yes)))).toEqual([2, 3]);
    const t = put(['A...'], { A: hero(['bg.nomad']) });
    expect([blow(t), blow(t.say('yes')), blow(t.say('yes'))]).toEqual([3, 5, 8]);
  });
  it('bg.performer (2545): the next attack deals 1 less, or the use is kept', () => {
    const run = (yes: string[]): number => { const t = put(['AB..', 'C...'], { A: hero(['bg.performer'], {}, [SWORD]), B: foe({}, [SWORD]), C: hero([], { hp: 40 }) }).start('A').say(...yes).dice([8, 5]).act('attack:0', 'B').end(); return 40 - t.start('B').dice([8, 5]).act('attack:0', 'C').u('C').hp; };
    expect(both(run)).toEqual([4, 5]);
  });
  it('bg.cultist (2601): up to 2 HP, or none and the use is kept, and no question at full HP', () => {
    const z = zap(fire(9));
    const t = put(['ABD.'], { A: hero(['bg.cultist', z.r], { hp: 10 }), B: foe({ hp: 1 }), D: foe({ hp: 1 }) }).start('A').act(z.go, 'B');
    expect([t.u('A').hp, t.say('yes').act(z.go, 'D').u('A').hp]).toEqual([10, 12]);
    const f = put(['AB..'], { A: hero(['bg.cultist', z.r]), B: foe({ hp: 1 }) }).set((s) => { s.units[0].hp = s.units[0].hpMax; }).start('A').act(z.go, 'B');
    expect(asked(f, 'Dark Devotion')).toBe(0);
  });
  it('bg.pauper (2633): the d6 is rolled only by choice', () => {
    const z = zap(fire(9));
    const at = (yes: string[], ...dice: [number, number][]): number[] => { const t = put(['AB..'], { A: hero(['bg.pauper'], { hp: 3 }), B: foe({ rules: [z.r] }) }).start('B').say(...yes).dice(...dice).act(z.go, 'A'); return [t.evs('ko').length, t.left]; };
    expect([at(['yes'], [6, 4]), at([], [20, 10])]).toEqual([[0, 0], [1, 0]]);
  });
  it('bg.vagabond (2641): a natural 1 is rolled again, or it stands and the use is kept', () => {
    const k = rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: false, do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'lose', to: 'self', roll: '1' }] }] }] }), go = `ability:${k}#act.go`;
    const t = put(['A...'], { A: hero(['bg.vagabond', k]) }).start('A').dice([20, 1]).act(go);
    expect([t.left, t.u('A').hp]).toEqual([0, 19]);
    t.say('yes').dice([20, 1], [20, 15]).act(go);
    expect([t.left, t.u('A').hp]).toEqual([0, 19]);
  });
});

describe('ancestries', () => {
  it('anc.elf.elven-grace (2336): the Shift is offered with a yes or no', () => {
    const t = put(['A.........'], { A: hero(['anc.elf.elven-grace']) }).start('A'); t.stop = true;
    t.move(2, 0); expect(t.ask!.options.map((o) => o.id)).toEqual(['yes', 'no']);
    t.answer('no').move(4, 0); expect(t.ask!.title).toMatch(/Elven Grace/);
    expect(t.answer('yes').ask!.ctx).toMatchObject({ mode: 'shift' });
  });
  it('anc.goblin.nimble-escape (2368): "after an attack that damaged you", also one that is neither melee nor ranged', () => {
    const run = (yes: string[]): [number, number] => xy(put(['BA......'], { A: hero(['anc.goblin.nimble-escape']), B: foe({}, [SWORD]) }).start('B').say(...yes).dice([8, 3]).act('attack:0', 'A'), 'A');
    expect(both(run)).toEqual([[2, 0], [1, 0]]);
  });
  it('rule.6-6.rare-ancestry-table (2228): Poisonous Bite asks, and not for an enemy who is Poisoned already', () => {
    const teeth = (yes: string[], x: Partial<Who> = {}): Table => put(['AB..'], { A: hero(['rule.6-6.rare-ancestry-table'], { rec: { anc: 'anc.ratkin' } }), B: foe(x) }).start('A').say(...yes).dice([4, 2]).act('nat:anc.ratkin.teeth', 'B');
    expect(both((yes) => has(teeth(yes), 'B', 'poisoned'))).toEqual([true, false]);
    expect(asked(teeth(['yes'], { cond: { poisoned: true } }), 'Poisonous Bite')).toBe(0);
  });
});

describe('talents', () => {
  it('tal.berserker.deathless-rage (2870): 1 HP and Stunned, or 0 HP', () => {
    const self = rule({ acts: [{ id: 'go', name: 'go', cost: {}, do: [{ op: 'damage', to: 'self', roll: '30', type: 'blunt' }] }] });
    expect(both((yes) => { const t = put(['A...'], { A: hero(['tal.berserker.deathless-rage', self]) }).start('A').free().say(...yes).act(`ability:${self}#act.go`); return [t.u('A').hp, has(t, 'A', 'stunned')]; })).toEqual([[1, true], [0, false]]);
  });
  const STEAL = 'ability:tal.rogue.pickpocket#act.steal';
  it('tal.rogue.pickpocket (2903): a Monster is a legal target who carries nothing, and the Shift comes all the same', () => {
    const t = put(['A.W.', '....'], { A: hero(['tal.rogue.pickpocket']), W: { m: 'mon.goblin' } }).start('A').dice([20, 15]); t.stop = true;
    t.act(STEAL, 'W');
    expect(t.ask!.ctx).toMatchObject({ mode: 'shift', max: 4 });
    expect([t.u('A').items.length, t.s.parties[0]!.coins.length]).toEqual([0, 0]);
  });
  it('tal.rogue.pickpocket (2903, 3463): an Oil can be stolen, and a Rope cannot', () => {
    const t = put(['A.B.'], { A: hero(['tal.rogue.pickpocket']), B: foe({}, ['gear.rope', 'gear.oil']) }, { mode: 'pvpve' }).start('A').dice([20, 15]).say('gear.oil').act(STEAL, 'B');
    expect([qty(t, 'A', 'gear.oil'), qty(t, 'B', 'gear.oil'), qty(t, 'A', 'gear.rope')]).toEqual([1, 0, 0]);
  });
  const JUMP = 'ability:tal.assassin.shadow-jump#act.jump';
  it('tal.assassin.shadow-jump (2946): Hidden on arrival beside an enemy, and checked after the next action', () => {
    const calm = rule({ acts: [{ id: 'go', name: 'go', cost: { ap: 1 }, harmful: false, do: [{ op: 'heal', to: 'self', roll: '1' }] }] });
    const go = (rows: string[], x: number): Table => put(rows, { A: hero(['tal.assassin.shadow-jump', calm], { hidden: true }), B: foe() }).start('A').act(JUMP, { sq: [x] });
    const t = go(['A....cB'], 5);
    expect([xy(t, 'A'), has(t, 'A', 'hidden')]).toEqual([[5, 0], true]);
    expect(has(t.act(`ability:${calm}#act.go`), 'A', 'hidden')).toBe(false);
    expect(has(go(['A....cB'], 5).end(), 'A', 'hidden')).toBe(false);
    const far = go(['A....c......B'], 5).act(`ability:${calm}#act.go`);
    expect([has(far, 'A', 'hidden'), has(far.end(), 'A', 'hidden')]).toEqual([true, true]);
  });
  it('tal.trickster.spellthief (3169): 1 NRG and the Shift, or neither, and the use is kept', () => {
    const go = (): Table => put(['AB......'], { A: hero(['tal.trickster.spellthief'], { nrg: 0, rec: { cls: 'cls.trickster', items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }), B: foe({ nrg: 3 }) }).start('A');
    const t = go().dice([8, 3]).act('attack:0', 'B');
    expect([t.u('A').nrg, asked(t, 'Spellthief')]).toEqual([0, 1]);
    t.say('yes').dice([8, 3], [8, 3]).act('attack:0', 'B');
    expect([t.u('A').nrg, asked(t, 'Spellthief')]).toEqual([1, 2]);
  });
  it('tal.sorcerer.infernal-grace (3206): asked when the Check has failed, and a no keeps the use', () => {
    const t = put(['A...B...'], { A: mage(['tal.sorcerer.infernal-grace'], [BOLT]), B: foe() }).set((s) => { delete s.units[0].x?.martial; s.units[0].nrg = 9; }).start('A'), price = D.power(BOLT).blood!;
    const cast = (...yes: string[]): number => { const was = t.u('A').hp; t.say(...yes).dice(FAIL, [12, 2]).act(`power:${BOLT}`, 'B'); return was - t.u('A').hp; };
    expect([cast(), cast('yes'), cast()]).toEqual([price, Math.max(0, price - 2), price]);
    expect(asked(t, 'Infernal Grace')).toBe(2);
    t.dice(OK, [12, 2]).act(`power:${BOLT}`, 'B');
    expect(asked(t, 'Infernal Grace')).toBe(2);
  });
  it('tal.sorcerer.living-conduit (3219): no use is spent while the NRG is full', () => {
    const run = (nrg: number): [number, number] => { const t = put(['A...B...'], { A: mage(['tal.sorcerer.living-conduit'], [BOLT]), B: foe() }).set((s) => { delete s.units[0].x?.martial; s.units[0].nrg = maxNrg(s, s.units[0]) - nrg; }).start('A'), was = t.u('A').nrg; t.dice(FAIL, [12, 2]).act(`power:${BOLT}`, 'B'); return [was, t.u('A').nrg]; };
    const [a, b] = run(3); expect(b).toBe(a - D.power(BOLT).nrg + 1);
  });
  it('tal.druid.circle-renewal (3275): "You and all allied combatants within 6" of you"', () => {
    const t = put(['A...B...', 'C.......'], { A: mage(['tal.druid.circle-renewal'], [LASH]), B: foe(), C: hero() }).start('A').say('yes').dice(OK, [8, 2]).act(`power:${LASH}`, 'B');
    expect([t.u('A').thp, t.u('C').thp]).toEqual([5, 5]);
  });
  it('gen.tutelage (2710): one more die for the attack that you choose', () => {
    const run = (yes: string[]): number[] => { const t = put(['AHB.'], { A: hero(['gen.tutelage']), H: { hire: 'hire.guard' }, B: foe() }).set((s) => { (s.units[1].x ??= {}).own = s.units[0].id; }).start('H').free().say(...yes).act('nat:hire.guard.attack', 'B'); return [(t.evs('damage.roll').at(-1) as unknown as { dice: unknown[] }).dice.length, asked(t, 'Tutelage')]; };
    const [y, no] = both(run); expect([y[0] - no[0], y[1], no[1]]).toEqual([1, 1, 1]);
  });
  it('gen.combat-assessment (2715): 1 more damage for the attack that you choose', () => {
    const t = put(['ACB.'], { A: hero(['gen.combat-assessment']), C: hero([], {}, [SWORD]), B: foe() }).start('C').dice([8, 3]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(57);
    t.say('yes').dice([8, 3], [8, 3]).act('attack:0', 'B'); expect(t.u('B').hp).toBe(57 - 4);
    expect(asked(t, 'Combat Assessment')).toBe(2);
  });
  it('gen.savvy (2713): the consequences are ignored, or suffered and the use kept', () => {
    const k = rule({ acts: [{ id: 'go', name: 'go', cost: {}, interact: true, harmful: false, do: [{ op: 'check', who: 'self', ab: 'INT', tn: 20, about: 'trap', fail: [{ op: 'lose', to: 'self', roll: '3' }] }] }] } as RuleSpec), go = `ability:${k}#act.go`;
    const t = put(['A...'], { A: hero(['gen.savvy', k]) }).start('A').dice([20, 2], [20, 2], [20, 2]).act(go);
    expect([t.u('A').hp, t.say('yes').act(go).u('A').hp, t.act(go).u('A').hp]).toEqual([17, 17, 14]);
  });
  it('gen.courageous (2722): the first ally may go without, so that the second gets the Speed', () => {
    const t = put(['ACD.'], { A: hero(['gen.courageous']), C: hero(), D: hero() }).start('C').end().say('yes').start('D');
    expect([asked(t, 'Courageous'), t.u('D').rules.length - t.u('C').rules.length]).toEqual([2, 1]);
  });
  it('pow.psychic.precognition (7285): the +1 waits for the Check that you name', () => {
    const k = rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: false, do: [{ op: 'check', who: 'self', ab: 'STR' }] }] }), go = `ability:${k}#act.go`;
    const a = mage([], ['pow.psychic.precognition']); a.rules!.push(k);
    const u = put(['A...'], { A: a }).start('A').dice(OK, [20, 10], [20, 10], [20, 10]).act('power:pow.psychic.precognition').act(go).say('yes').act(go).act(go);
    expect(u.evs('check').slice(-3).map((e) => e.total)).toEqual([10, 11, 10]);
  });
  it('itm.sash-of-ultimate-mastery (4935): Advantage on the Casting Check that you choose', () => {
    const a = mage([], [DART]); a.rec!.items = [{ e: 'itm.sash-of-ultimate-mastery', q: 1 }]; a.plain = [0, 0, 9, 9];
    const t = put(['A...B...'], { A: a, B: foe() }).start('A').free().act(`power:${DART}`, 'B').say('yes').act(`power:${DART}`, 'B').act(`power:${DART}`, 'B');
    expect(t.evs('check').map((e) => (e as unknown as { adv: string[] }).adv.length)).toEqual([0, 1, 0]);
  });
});

describe('items, potions, poisons, and scrolls', () => {
  it('itm.cinder-nail-clasp (4908): Burning by choice, and no question about an enemy who burns already', () => {
    const run = (yes: string[], x: Partial<Who> = {}): Table => put(['AB..'], { A: hero(['itm.cinder-nail-clasp'], {}, [SWORD]), B: foe(x) }).start('A').say(...yes).dice([8, 8], [8, 1]).act('attack:0', 'B');
    expect(both((yes) => has(run(yes), 'B', 'burning'))).toEqual([true, false]);
    expect(asked(run([], { cond: { burning: true } }), 'Cinder-Nail Clasp')).toBe(0);
  });
  it('itm.last-tithe-cord (4913): the ally stays at 1 HP, or falls and the use of the adventure is kept', () => {
    const z = zap(fire(30));
    const t = put(['ACDB'], { A: hero(['itm.last-tithe-cord']), C: hero(), D: hero(), B: foe({ rules: [z.r] }) }).start('B').free().act(z.go, 'C').say('yes').act(z.go, 'D');
    expect([t.u('C').hp, t.u('D').hp]).toEqual([0, 1]);
  });
  it('psn.t5.void-widow-venom (4506): the printed AV of a Monster gives nothing, and Temporary HP still do', () => {
    const run = (thp: number, venom = true): number => {
      const t = put(['AW..'], { A: hero([], {}, [SWORD, 'psn.t5.void-widow-venom']), W: { m: 'mon.goblin', group: 1 } }).set((s) => { const u = s.units[1]; u.hp = u.hpMax = 90; u.av = 4; u.thp = thp; }).start('A');
      if (venom) t.act('item:1', { o: [0] });
      t.dice([8, 5], ...(venom ? Array.from({ length: 5 }, () => [6, 1] as [number, number]) : [])).act('attack:0', 'W');
      const was = t.u('W').hp + t.u('W').thp; t.dice([8, 7], [8, 7]).act('attack:0', 'W'); return was - t.u('W').hp - t.u('W').thp;
    };
    // The second blow of 7 meets the printed AV of 4 without the poison, and nothing with it.
    expect([run(0, false), run(0), run(9)]).toEqual([3, 7, 7]);
  });
  it('pot.t5.potion-of-levitation (4357): through Blocking Terrain, but no end in it', () => {
    const t = put(['A.#...', '######', '......'], { A: hero([], {}, ['pot.t5.potion-of-levitation']), B: foe() } as never as Record<string, Who>).start('A').act('item:0');
    expect([[2, 0], [3, 0], [0, 1], [0, 2]].map(([x, y]) => !!legal.path(t.s, t.id('A'), 'fly', t.sq(x, y)))).toEqual([false, true, false, true]);
  });
  it('scr.arcane.t1.scroll-of-expeditious-retreat (4573): only the enemy who was nearest is kept at a distance', () => {
    const t = put(['C.....A..B.......', '.................'], { A: hero([], {}, ['scr.arcane.t1.scroll-of-expeditious-retreat']), B: foe(), C: foe() }).start('A').dice([20, 15], [20, 15]).act('item:0');
    const go = (x: number): boolean => !!legal.path(t.s, t.id('A'), 'walk', t.sq(x, 0));
    expect([go(7), go(4)]).toEqual([false, true]);
  });
});

describe('adventuring gear (3463)', () => {
  it('rule.7-2 (3463): what is expended, and what is kept', () => {
    expect(['gear.bell', 'gear.caltrops', 'gear.candles', 'gear.holy-water', 'gear.oil', 'gear.snare', 'gear.spikes-iron', 'gear.waterskin', 'gear.bandages'].filter((e) => !D.usesOf(e))).toEqual([]);
    expect(['gear.rope', 'gear.grappling-hook', 'gear.chalk', 'gear.lantern', 'gear.torch', 'gear.crowbar'].filter((e) => D.usesOf(e))).toEqual([]);
  });
  it('gear.oil (4729): lit at once by somebody who is Burning in the area, or later by somebody who begins to burn', () => {
    const z = zap({ op: 'cond', to: 'tgt', c: 'burning' });
    const t = put(['A.B...C'], { A: hero([z.r], {}, ['gear.oil']), B: foe({ cond: { burning: true } }), C: foe() }).start('A').dice([4, 3]).act('item:0', { at: [1, 0] });
    expect([t.u('A').hp, t.u('B').hp, has(t, 'A', 'burning'), t.s.zones.length]).toEqual([17, 57, true, 0]);
    const u = put(['A.B...C'], { A: hero([z.r], {}, ['gear.oil']), B: foe(), C: foe() }).start('A').act('item:0', { at: [1, 0] }).act(z.go, 'C');
    expect([u.s.zones.length, u.u('B').hp]).toEqual([1, 60]);
    u.dice([4, 2]).act(z.go, 'B');
    expect([u.s.zones.length, u.u('B').hp, u.u('A').hp]).toEqual([0, 58, 18]);
  });
  it("gear.oil (4729): Alchemist's Tinder ignites it, and needs nothing else that burns", () => {
    const t = put(['A...B.'], { A: hero([], { cond: {} }, ['gear.oil', 'pot.t1.alchemists-tinder']), B: foe() }).start('A');
    expect(t.no('item:1', [2, 0])).toBeTruthy();
    t.act('item:0', { at: [1, 0] });
    const i = t.u('A').items.findIndex((x) => x.e === 'pot.t1.alchemists-tinder');
    t.dice([4, 4]).act(`item:${i}`, [2, 0]);
    expect([t.s.zones.some((z) => z.name === 'Oil'), t.u('A').hp, t.u('B').hp]).toEqual([false, 16, 60]);
  });
});

describe('Powers', () => {
  it('pow.divine.luminous-wall (6251): it blocks LOS, except to or from somebody who stands in it', () => {
    const t = put(['............', '..........D.', 'A...BC......'], { A: { ...mage([], ['pow.divine.luminous-wall']), plain: [0, 0, 0, 3] }, B: foe(), C: foe(), D: foe() }).start('A').dice([20, 15]).act('power:pow.divine.luminous-wall', { at: [3, 1], dir: 32 });
    t.set((s) => { s.units[t.id('B')].sq = t.sq(5, 1); s.units[t.id('D')].sq = t.sq(5, 0); });
    const los = (a: string, b: string): boolean => view(t.s, t.u(a), t.u(b)).ok;
    // B stands in the wall, C and D on its two sides.
    expect([los('C', 'D'), los('B', 'C'), los('C', 'B'), los('B', 'D')]).toEqual([false, true, true, true]);
  });
});
