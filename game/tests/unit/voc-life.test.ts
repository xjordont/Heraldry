// Wounds, the dead and the swallowed, forms that replace the body, somebody else's hand on an activation, Monsters without their abilities, rules
// that the data attaches to a Monster, and what a Boss is spared. Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import type { AiNote, NatAttack, Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';

const ID = 'fx.voc-life.';
let n = 0;
const rule = (name: string, spec: RuleSpec, id = ID + name): string => { C.rules.delete(id); C.addRule(id, id, { name, ...spec }); return id; };
/** A printed entry that a batch may define one day: this test only asks whether it is attached. */
const printed = (id: string, spec: RuleSpec): string => { if (!C.rules.has(id)) C.addRule(id, id, spec); return id; };
type Ab = [number, number, number, number];
/** An item id, and after '@' the slot in which it is worn or held. */
const kitOf = (items: string[]): { e: string; q: number; slot?: 'chest' | 'main' }[] => items.map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; });
const hero = (x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0], items: string[] = []): Who => ({ plain: ab, ap: 9, ...x, rec: { items: kitOf(items), ...x.rec } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
/** Runs ops as an effect of `who` that comes from the entry `ent`. */
const run = (t: Table, who: string, ops: unknown[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops as Op[]);
  const u = who ? t.id(who) : -1;
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** The same, aimed at somebody. */
const at = (t: Table, who: string, on: string, ...ops: unknown[]): Table => run(t, who, ops, { tgt: t.id(on) });
/** Why the loader refuses these ops, or null. */
const refused = (...ops: unknown[]): string | null => { try { C.addProg(`${ID}bad${n++}#do`, `${ID}bad`, ops as Op[]); return null; } catch (e) { return (e as Error).message; } };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** Every damage roll so far. */
const rolls = (t: Table): { dis: string[]; adv: string[]; total: number }[] => t.evs('damage.roll') as never;
const coins = (t: Table, side = 0): number => t.s.parties[side]!.coins.reduce((m, c) => m + c.n, 0);

/* Monsters of this file: 40 HP, Speed 4", a Bite of 1d8, and what a test adds. */
const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const nat = (id: string, name: string, die: number, x: Partial<NatAttack> = {}): void => { NAT[`${ID}${id}`] = { id: `${ID}${id}`, name, kind: x.range ? 'ranged' : 'melee', reach: x.range ? 0 : 1, dmg: [{ roll: `1d${die}`, type: 'piercing' }], ...x } as NatAttack; };
const mon = (id: string, x: Partial<ActorProfile> = {}): string => { const k = `${ID}${id}`; MON[k] = { id: k, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 5, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: [`${ID}bite`], ...x } as ActorProfile; return k; };
/** A Monster with one AI Step that deals so much psychic damage around it. */
const step = (id: string, dmg: number): Partial<ActorProfile> => { rule(`${id}-step`, { acts: [{ id: 'step', cost: {}, do: [{ op: 'damage', to: 'enemies(self, 12)', roll: String(dmg), type: 'psychic' }] }] }); return { ai: [{ id: `${ID}${id}-step`, n: 1, name: 'Roar', ends: true }] as ActorProfile['ai'] }; };

beforeAll(async () => {
  await ready();
  const was = D;
  nat('bite', 'Bite', 8); nat('claw', 'Claw', 6);
  mon('wolf'); mon('boss', { boss: true, ...step('boss', 1) });
  mon('clawed', { nat: [`${ID}bite`, `${ID}claw`] }); mon('boss-like', { nat: [`${ID}bite`, `${ID}claw`], ...step('boss-like', 99) });
  rule('stepper-step', { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '3', type: 'psychic' }] }] });
  mon('stepper', { ai: [{ id: `${ID}stepper-step`, n: 1, name: 'Mind Blast', ends: false }] });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

describe('Wounds (consumables.18)', () => {
  const T = (wounds: number): Table => put(['AB'], { A: hero(), B: hero({ side: 1, rec: { wounds } }) });
  it('pot.t5.potion-of-restoration (4293): removes 1 Wound, and never more than there are', () => {
    const t = at(T(2), 'A', 'B', { op: 'wound', to: 'tgt', n: -1 });
    expect(t.u('B').wounds).toBe(1);
    expect(t.evs('wound').at(-1)).toMatchObject({ n: 1, was: 2 });
    at(at(t, 'A', 'B', { op: 'wound', to: 'tgt', n: -1 }), 'A', 'B', { op: 'wound', to: 'tgt', n: -1 });
    expect([t.u('B').wounds, t.evs('wound').length]).toEqual([0, 2]);
  });
  it('pot.t5.potion-of-vitality (4305): removes all Wounds', () => {
    expect(at(T(2), 'A', 'B', { op: 'wound', to: 'tgt', n: '-tgt.wounds' }).u('B').wounds).toBe(0);
  });
  it('psn.t4.pale-queens-kiss (4418): a Hero with at least 1 Wound gains 1 more, and the third is death', () => {
    const KISS = { op: 'wound', to: 'tgt', if: 'tgt.hero && tgt.wounds >= 1' };
    expect(at(T(0), 'A', 'B', KISS).u('B').wounds).toBe(0);
    expect(at(T(1), 'A', 'B', KISS).u('B')).toMatchObject({ wounds: 2, at: 'in' });
    expect(at(T(2), 'A', 'B', KISS).u('B')).toMatchObject({ wounds: 3, at: 'dead' });
  });
  it('a Monster has no Wounds, and the Basic Game has none either', () => {
    const t = put(['AW'], { A: hero(), W: { m: `${ID}wolf` } });
    at(t, 'A', 'W', { op: 'wound', to: 'tgt' });
    expect([t.u('W').wounds, t.evs('wound').length]).toEqual([0, 0]);
    expect(at(put(['AB'], { A: hero(), B: hero({ side: 1 }) }, { profile: 'basic' }), 'A', 'B', { op: 'wound', to: 'tgt' }).u('B').wounds).toBe(0);
    expect(refused({ op: 'wound', to: 'tgt', all: true })).toMatch(/unknown key "all"/);
  });
});

describe('Coin Value (gear.28)', () => {
  const hunt = (rules: string[], W: Partial<Who> = {}, x: Partial<TableOpts> = {}): Table => put(['AW'], { A: hero({ rules }, [3, 0, 0, 0], ['wpn.longsword']), W: { m: `${ID}wolf`, hp: 1, ...W } }, x);
  it('itm.salttides-toll-token (5018): the Monster that fell is worth 2 + 4 x APL more', () => {
    const toll = rule('toll', { on: [{ at: 'defeats', once: 'adventure', if: 'tgt.monster', do: [{ op: 'cv', to: 'tgt', v: 'tgt.cv + 2 + 4 * apl' }] }] });
    const t = hunt([toll], {}, { apl: 2 }).start('A').dice([10, 5]).act('attack:0', 'W');
    expect(t.u('W').at).toBe('dead');
    expect(coins(t)).toBe(5 + 2 + 8);
  });
  it('the final count goes by what a defeated Monster is worth now, and one worth no Coins stays so', () => {
    const t = hunt([]).start('A').dice([10, 5]).act('attack:0', 'W').end();
    expect(coins(t)).toBe(5);
    expect(coins(at(t, 'A', 'W', { op: 'cv', to: 'tgt', v: 'tgt.cv * 2' }))).toBe(10);
    expect(coins(at(t, 'A', 'W', { op: 'cv', to: 'tgt', v: 0 }))).toBe(0);
    const none = hunt([]).set((s) => { s.units[1].mon!.noCv = true; });
    at(none, 'A', 'W', { op: 'cv', to: 'tgt', v: 'tgt.cv + 6' });
    expect(coins(none.start('A').dice([10, 5]).act('attack:0', 'W'))).toBe(0);
  });
  it('itm.salttides-ledger (5028) doubles the mark, and itm.karnessas-binding (5140) takes everything', () => {
    const debt = rule('debt', { on: [{ at: 'zeroAfter', do: [{ op: 'cv', to: 'self', v: 'self.cv * 2' }] }] });
    expect(coins(hunt([], { rules: [debt] }).start('A').dice([10, 5]).act('attack:0', 'W'))).toBe(10);
    const t = hunt([]);
    at(t, 'A', 'W', { op: 'cv', to: 'tgt', v: 0 });
    expect(coins(t.start('A').dice([10, 5]).act('attack:0', 'W'))).toBe(0);
  });
});

describe('rules that the data attaches (monsters.13, monsters.14, monsters.15, gear.29)', () => {
  const tags = (id: string): string[] => D.profile(id).tags;
  it('mon.mire-titan.swallow-whole (10130): an own entry with the name of a universal ability is attached beside it', () => {
    const own = printed('mon.mire-titan.swallow-whole', {}), t = put(['W'], { W: { m: 'mon.mire-titan' } });
    expect(t.u('W').rules.map((r) => r.r)).toContain(own);
    expect(put(['W'], { W: { m: 'mon.vault-ooze' } }).u('W').rules.map((r) => r.r)).not.toContain(own);
  });
  it('mon.captain-veyr-of-the-forsaken.multi-attack (10309): so is the entry of a Multi-Attack', () => {
    const own = printed('mon.captain-veyr-of-the-forsaken.multi-attack', { mods: [{ q: 'dmgAdv', if: 'tgt.cursed' }] });
    expect(put(['W'], { W: { m: 'mon.captain-veyr-of-the-forsaken' } }).u('W').rules.map((r) => r.r)).toContain(own);
  });
  it('mon.ratkin-warrior.shield-wall (9092), mon.elder-vrymk.cave-tyrant (8923), and 10293: the families', () => {
    expect(['mon.ratkin-seer', 'mon.elder-vrymk', 'mon.white-court-guard', 'mon.lizardfolk-shaman', 'mon.giant-black-widow', 'mon.giant-tarantula'].map((x) => tags(x).filter((k) => /^(ratkin|vrymk|white-court|lizardfolk|spider)$/.test(k))))
      .toEqual([['ratkin'], ['vrymk'], ['white-court'], ['lizardfolk'], ['spider'], ['spider']]);
    expect(tags('mon.vaultfang')).toContain('vaultfang');
    expect(tags('mon.dire-wolf')).not.toContain('spider');
  });
  it('itm.the-antlered-path-seal (5082) and itm.hollow-crowns-sigil (4882): the climate of a bestiary entry', () => {
    expect([tags('mon.goblin').includes('from:greenmark'), tags('mon.vrymk').includes('from:greenmark')]).toEqual([true, false]);
    const t = put(['A.W.V'], { A: hero(), W: { m: 'mon.goblin' }, V: { m: 'mon.vrymk' } });
    run(t, 'A', [{ op: 'thp', to: "monsters(self, 9, it.beast || it.tag('plant') || it.fey || it.tag('from:greenmark'))", n: 3 }]);
    expect([t.u('W').thp, t.u('V').thp]).toEqual([3, 0]);
    expect(refused({ op: 'thp', to: 'tgt', n: 1, if: "tgt.tag('from:greenmarch')" })).toMatch(/from:greenmarch/);
  });
});

describe('Monsters without their abilities (consumables.43, powers-1.26, powers-2.26, monsters.40)', () => {
  const lone = (id: string, r: RuleSpec, x: Partial<ActorProfile> = {}): Table => { mon(id, { ...step(id, 3), ...x }); return put(['A....W'], { A: hero(), W: { m: ID + id, rules: [rule(`${id}-curse`, r)] } }).free(); };
  it('pow.arcane.disrupt-focus (5618): no AI Steps, and the script goes on without Disadvantage', () => {
    const t = lone('focus', { mods: [{ q: 'noAiSteps' }] }).start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'visible', none: 'rule' });
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(rolls(t)[0].dis).toEqual([]);
    expect(notes(lone('focus', {}).start('W'))[0].by).toBe('step');
  });
  it('psn.t3.soulrot-venom (4385): no Special Abilities is no AI Step, no activated ability, and none at the start of its activation', () => {
    const own = rule('own', { on: [{ at: 'actStart', do: [{ op: 'thp', to: 'self', n: 4 }] }], acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'lose', to: 'tgt', roll: '6' }] }], mods: [{ q: 'av', v: 1 }] }, 'mon.voc-life.own');
    const t = lone('soulrot', { mods: [{ q: 'noUse', v: 'ability' }] }, { rules: [own] }).start('W');
    expect(notes(t).map((x) => x.by)).toEqual(['visible']);
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(t.u('W').thp).toBe(0);
    const free = lone('soulrot', {}, { rules: [own] }).start('W');
    expect([notes(free)[0].by, free.u('W').thp]).toEqual(['step', 4]);
  });
  it('9.5 (7786): a Stunned Monster does not use its ability at the start of its activation, but what others laid on it goes on', () => {
    const own = rule('own2', { on: [{ at: 'actStart', do: [{ op: 'thp', to: 'self', n: 4 }] }] }, 'mon.voc-life.own2'), laid = rule('laid', { on: [{ at: 'actStart', do: [{ op: 'lose', to: 'self', roll: '2' }] }] });
    const t = put(['A....W'], { A: hero(), W: { m: `${ID}wolf`, rules: [own, laid] } }).run((g) => { addCond(g, g.s.units[1], 'stunned', { by: 0 }); }).start('W');
    expect([t.u('W').thp, t.u('W').hp]).toEqual([0, 38]);
  });
  it('9.5 (7786): Prone is gone and the Primary Target stands before an ability at the start of the activation', () => {
    const own = rule('own3', { on: [{ at: 'actStart', if: '!self.prone', do: [{ op: 'lose', to: 'self.primary', roll: '5' }] }] }, 'mon.voc-life.own3');
    const t = put(['A...W..B'], { A: hero(), B: hero(), W: { m: `${ID}wolf`, rules: [own], cond: { prone: true } } }).free().start('W');
    expect(t.evs('hploss')[0]).toMatchObject({ u: t.id('B'), n: 5 });
  });
  it('pow.druidic.beast-pacification (7013): a Group that cannot attack moves on and attacks nobody', () => {
    const t = put(['A....W'], { A: hero(), W: { m: `${ID}wolf`, rules: [rule('calm', { mods: [{ q: 'noAttack' }] })] } }).free().start('W');
    expect([attacks(t), xy(t, 'W')]).toEqual([[], [1, 0]]);
  });
  it('pow.druidic.monster-lure (7007): one enemy is the Primary Target of the whole Group', () => {
    const t = put(['A...W..B', '........V'], { A: hero(), B: hero(), W: { m: `${ID}wolf` }, V: { m: `${ID}wolf` } }).free();
    at(t, 'A', 'A', { op: 'set', key: 'prey', v: 'tgt.id' }, { op: 'grant', to: 'monsters()', rule: { name: 'Lure', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('t'))" }] }, v: { t: '$prey' } });
    expect(attacks(t.start('W'))).toEqual(['Bite>A']);
    expect(notes(t.start('V'))[0].prim).toBe(t.id('A'));
  });
});

describe('the end of an activation, and waking (monsters.36, monsters.38)', () => {
  it('mon.beastman.ravage (7878): an activation that is ended still has its end', () => {
    const own = rule('ravage', { on: [{ at: 'actStart', if: 'self.engaged', do: [{ op: 'strike', n: 2, nat: `${ID}claw` }, { op: 'endAct', who: 'self' }] }] });
    mon('ravager', { nat: [`${ID}bite`, `${ID}claw`], rules: [own] });
    const t = put(['AW'], { A: hero(), W: { m: `${ID}ravager`, cond: { bleeding: 4 } } }).free().start('W');
    expect(attacks(t)).toEqual(['Claw>A', 'Claw>A']);
    expect(t.u('W').hp).toBeLessThan(40);
  });
  const sleepers = (): Table => put(['A.........W', '..........V'], { A: hero({}, [0, 3, 0, 0], ['wpn.longbow']), W: { m: `${ID}wolf`, asleep: true }, V: { m: `${ID}wolf`, asleep: true } });
  it('sa.still-form (7764): damage from afar wakes the Group, and a loss of HP does not', () => {
    const t = sleepers();
    at(t, 'A', 'W', { op: 'lose', to: 'tgt', roll: '3' });
    expect(t.s.groups[0].awake).toBe(false);
    at(t, 'A', 'W', { op: 'damage', to: 'tgt', roll: '3', type: 'fire' });
    expect(t.s.groups[0].awake).toBe(true);
  });
  it('sa.still-form (7764): so does an attack that one of them makes, and without Still Form it does not (R-08)', () => {
    const go = (rules: string[]): [number, boolean] => { const t = put(['AW'], { A: hero(), W: { m: `${ID}wolf`, asleep: true, rules } }).free(); run(t, 'W', [{ op: 'strike', at: 'enemies(self)' }]); return [attacks(t).length, t.s.groups[0].awake]; };
    expect(go(['sa.still-form'])).toEqual([1, true]);
    expect(go([])).toEqual([1, false]);
  });
});

describe('objectives that somebody drops (monsters.21)', () => {
  it('mon.the-hollow-crown-of-the-ashlands.imperial-verdict (10215): all carried objectives, and nothing else', () => {
    const t = put(['A.W'], { A: hero(), W: { m: `${ID}wolf` } });
    t.run((g) => { for (const [key, kind] of [['relic', 'objective'], ['purse', 'loot']]) { const o = addObj(g, { at: g.s.units[0].sq, key, kind, name: key, carry: true }); o.held = 0; o.sq = -1; g.s.units[0].carry.push(o.id); } });
    at(t, 'W', 'A', { op: 'object', how: 'drop', of: 'carried', to: 'tgt', if: "o('goal')" });
    const [relic, purse] = t.s.objs;
    expect([relic.held, relic.sq, purse.held]).toEqual([-1, t.u('A').sq, 0]);
    expect(t.u('A').carry).toEqual([purse.id]);
  });
});

describe('Bosses (monsters.34)', () => {
  const lord = (x: Partial<Who> = {}): Table => put(['A...W'], { A: hero(), W: { m: `${ID}boss`, ...x } }).free();
  const hold = (t: Table, ...mods: RuleSpec['mods'] & object): Table => at(t, 'A', 'W', { op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Hold', mods } });
  it('10.2 (10165): Speed 0, no attacks, and no activation become no AI Steps and Disadvantage on the first damage roll', () => {
    for (const m of [{ q: 'speedMax', v: 0 }, { q: 'noAttack' }, { q: 'noAct' }, { q: 'noMove' }] as const) {
      const t = hold(lord(), m).start('W');
      expect(notes(t)[0]).toMatchObject({ by: 'visible', none: 'shaken' });
      expect(attacks(t)).toEqual(['Bite>A']);
      expect(rolls(t)[0].dis).toContain('Shaken');
    }
  });
  it('10.2 (10165): the other parts of the effect resolve normally', () => {
    const t = hold(lord(), { q: 'speedMax', v: 0 }, { q: 'av', v: -1 });
    expect(t.evs('note').filter((e) => e.k === 'shaken')).toHaveLength(1);
    expect(t.u('W').rules.some((r) => C.rules.get(r.r)?.name === 'Hold')).toBe(true);
  });
  it('a lower Speed is no restriction, nor is anything that the Boss, its allies, or the scenario do', () => {
    const slow = hold(lord(), { q: 'speed', v: -2 }).start('W');
    expect(notes(slow)[0].by).toBe('step');
    const still = rule('statue', { mods: [{ q: 'noMove' }] }), t = lord({ rules: [still] });
    at(t, 'W', 'W', { op: 'grant', to: 'self', rule: { name: 'Rooted', mods: [{ q: 'noAttack' }] } });
    expect(t.evs('note').filter((e) => e.k === 'shaken')).toEqual([]);
    expect(attacks(t.start('W'))).toEqual([]);
  });
  it('any other Monster is held', () => {
    const t = hold(put(['A...W'], { A: hero(), W: { m: `${ID}wolf` } }).free(), { q: 'speedMax', v: 0 }).start('W');
    expect([attacks(t), xy(t, 'W')]).toEqual([[], [4, 0]]);
  });
});

describe('Summons (classes.36, heroes.43)', () => {
  it('tal.warlock.infernal-familiar (3148): an Infernal Imp cannot activate during the round in which it appears', () => {
    const t = put(['A'], { A: hero() });
    run(t, 'A', [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 'near', act: 'nextRound' }]);
    const imp = (): { acted: boolean } => t.s.units.find((u) => u.kind === 'summon')!;
    expect(imp().acted).toBe(true);
    t.round();
    expect(imp().acted).toBe(false);
    // Another ability may create one that its side can still choose in this round (1059).
    run(t, 'A', [{ op: 'summon', key: 'mon.summon.sprite', at: 'near', act: false }]);
    expect(t.s.units.at(-1)).toMatchObject({ kind: 'summon', acted: false });
    expect(refused({ op: 'summon', key: 'mon.summon.sprite', act: 'later' })).toMatch(/later/);
  });
  it('8.2: the Summon of a talent leaves earlier Summons alone', () => {
    const t = put(['A'], { A: hero() });
    for (let i = 0; i < 2; i++) run(t, 'A', [{ op: 'summon', key: 'mon.summon.infernal-imp', at: 'near' }]);
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in')).toHaveLength(2);
  });
});

describe('the dead return (consumables.19, gear.35, heroes.4)', () => {
  const HP = { half: 'max(1, half(tgt.maxHp))', max: 'tgt.maxHp' };
  const scroll = (hp: string | number, wounds: number, x = ''): RuleSpec => ({ acts: [{ id: 'read', cost: {}, target: [{ t: 'unit', who: 'corpse', range: 'global', los: false, if: `ally(self, tgt) && tgt.hero${x}` }], do: [{ op: 'raise', to: 't0', hp, wounds }] }] });
  /** B of side 0 and E of side 1 have died of a third Wound. */
  const grave = (r: RuleSpec, rows = ['A..B', '....E.F'], B: Partial<Who> = {}): Table => {
    const t = put(rows, { A: hero({ rules: [rule('rite', r)], hp: 20 }), B: hero({ rec: { wounds: 2 }, ...B }), E: hero({ side: 1, rec: { wounds: 2 } }), F: hero({ side: 1 }) }, { mode: 'pvpve' });
    at(t, 'E', 'B', { op: 'wound', to: 'tgt' });
    return at(t, 'A', 'E', { op: 'wound', to: 'tgt' });
  };
  const GO = `ability:${ID}rite#act.read`;
  it('scr.divine.t3.scroll-of-resurrection (4614): half the Max HP, 1 Wound, and Prone in that space, with no other condition', () => {
    const t = grave(scroll(HP.half, 1), undefined, { hp: 9, cond: { bleeding: true, burning: true } }).start('A');
    expect(t.u('B')).toMatchObject({ at: 'dead', wounds: 3 });
    t.act(GO, 'B');
    expect(t.u('B')).toMatchObject({ at: 'in', hp: 10, wounds: 1 });
    expect(t.u('B').cond.map((c) => c.c)).toEqual(['prone']);
    expect(xy(t, 'B')).toEqual([3, 0]);
  });
  it('scr.divine.t3.scroll-of-true-resurrection (4629): Max HP and no Wounds', () => {
    expect(grave(scroll(HP.max, 0)).start('A').act(GO, 'B').u('B')).toMatchObject({ at: 'in', hp: 20, wounds: 0 });
  });
  it('4481: only a Hero, only an ally, and only one who has died', () => {
    const t = grave(scroll(1, 2)).start('A');
    t.no(GO, 'E'); t.no(GO, 'A');
    at(t, 'A', 'A', { op: 'raise', to: 'tgt', hp: 5, wounds: 0 });
    expect(t.u('A').hp).toBe(20);
  });
  it('scr.divine.t2.scroll-of-revivify (4587): who died this round, and not in an earlier one', () => {
    const r = scroll(1, 2, ' && tgt.died == round');
    expect(grave(r).start('A').act(GO, 'B').u('B')).toMatchObject({ at: 'in', hp: 1, wounds: 2 });
    const t = grave(r); t.round(); t.start('A').no(GO, 'B');
  });
  it('scr.divine.t3.scroll-of-mass-revivify (4621): everyone who qualifies, and nobody else', () => {
    const t = put(['ABCD', '....E'], { A: hero(), B: hero({ rec: { wounds: 2 } }), C: hero({ rec: { wounds: 2 } }), D: hero({ hp: 0, rec: { wounds: 1 }, cond: { knockedOut: true, prone: true } }), E: hero({ side: 1, rec: { wounds: 2 } }) }, { mode: 'pvpve' });
    for (const x of ['B', 'C', 'E']) at(t, 'A', x, { op: 'wound', to: 'tgt' });
    run(t, 'A', [{ op: 'raise', to: 'deadAllies(self)', if: 'tgt.died == round', hp: 1, wounds: 2 }]);
    expect(['B', 'C', 'D', 'E'].map((x) => [t.u(x).at, t.u(x).hp])).toEqual([['in', 1], ['in', 1], ['in', 0], ['dead', 0]]);
  });
  it('trinket.1 (2178): an adjacent ally, and the nearest legal space when somebody stands there now', () => {
    const r: RuleSpec = { acts: [{ id: 'read', cost: { ap: 2 }, target: [{ t: 'unit', who: 'corpse', range: 'melee', if: 'ally(self, tgt) && tgt.hero' }], do: [{ op: 'raise', to: 't0', hp: 1, wounds: 2 }] }] };
    grave(r).start('A').no(GO, 'B');
    const t = grave(r, ['.AB', 'E..F']).set((s) => { s.units[2].at = 'in'; s.units[2].hp = 5; s.units[2].sq = s.units[1].sq; }).start('A').act(GO, 'B');
    expect(t.u('B')).toMatchObject({ at: 'in', hp: 1, wounds: 2 });
    expect(Math.max(Math.abs(xy(t, 'B')[0] - 2), Math.abs(xy(t, 'B')[1]))).toBe(1);
  });
  it('psn.t5.death-angel-ichor (4434): who cannot be returned to play this round comes back in the next', () => {
    const t = put(['AB'], { A: hero(), B: hero({ rec: { wounds: 2 } }) }), RISE = { op: 'raise', to: 'tgt', hp: 1, wounds: 2 };
    at(t, 'A', 'B', { op: 'grant', to: 'tgt', rule: { name: 'Ichor', mods: [{ q: 'noRise' }] } }, { op: 'wound', to: 'tgt' }, RISE);
    expect(t.u('B').at).toBe('dead');
    t.round();
    expect(at(t, 'A', 'B', RISE).u('B').at).toBe('in');
    expect(refused({ op: 'raise', to: 'tgt', hp: 1 })).toMatch(/needs hp and wounds/);
  });
});

describe('Swallow Whole (monsters.11, monsters.12)', () => {
  // The Vault Ooze (8806): 1d6 acid damage at the end of each round, and only one at a time.
  const IN = (x: object = {}): Op => ({ op: 'remove', who: 'tgt', how: 'swallowed', ...x }), ONE = { if: "count('held', self) == 0", rule: { on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '1d6', type: 'acid' }] }] } };
  const ENGULF: RuleSpec = { on: [{ at: 'dealtDamage', if: `atk.ent == '${ID}pod'`, do: [IN(ONE)] }] };
  const ooze = (rows: string[], x: Record<string, Partial<Who>> = {}): Table => {
    nat('pod', 'Pseudopod', 8); mon('ooze', { nat: [`${ID}pod`], rules: [rule('engulf', ENGULF)] });
    return put(rows, { A: hero({ hp: 20, ...x.A }), ...(rows.join('').includes('B') ? { B: hero({ hp: 20, ...x.B }) } : {}), W: { m: `${ID}ooze`, ...x.W } }).free();
  };
  it('mon.vault-ooze.engulf (8806): off the battlefield, 1d6 acid damage at the end of each round, and only one at a time', () => {
    const t = ooze(['A..', '.W.', 'B..']);
    t.dice([2, 1], [8, 3, 'Pseudopod']).start('W');
    const [first] = t.evs('attack')[0].tg as number[], who = first === t.id('A') ? 'A' : 'B', other = who === 'A' ? 'B' : 'A';
    expect(t.u(who)).toMatchObject({ at: 'swallowed', hp: 17, by: t.id('W') });
    run(t, 'W', [IN(ONE)], { tgt: t.id(other) });
    expect(t.u(other).at).toBe('in');
    t.dice([6, 4]).round();
    expect([t.u(who).hp, t.u(other).hp]).toEqual([13, 20]);
  });
  it('sa.swallow-whole (7766): they can only wait or spend 1 AP on a STR or DEX Check, and come out Prone beside the Monster', () => {
    const t = ooze(['A..', '.W.', '...'], { A: { plain: [3, 0, 0, 0] } });
    run(t, 'W', [IN()], { tgt: 0 });
    t.start('A');
    expect(legal.actions(t.s, 0).filter((a) => !a.no).map((a) => a.id).sort()).toEqual(['ability:core.swallowed#act.escape', 'wait']);
    t.say('STR').dice([20, 2]).act('ability:core.swallowed#act.escape');
    expect(t.u('A')).toMatchObject({ at: 'swallowed', ap: 8 });
    t.say('STR').dice([20, 9], [4, 1, 'where A returns']).act('ability:core.swallowed#act.escape');
    expect(t.u('A')).toMatchObject({ at: 'in', ap: 7 });
    expect(has(t, 'A', 'prone')).toBe(true);
    const [x, y] = xy(t, 'A');
    expect(Math.max(Math.abs(x - 1), Math.abs(y - 1))).toBe(1);
    expect(t.u('A').rules.some((r) => r.r === 'core.swallowed')).toBe(false);
  });
  it('sa.swallow-whole (7766): a carried objective stays where they stood, and everyone comes out when the Monster falls', () => {
    const t = ooze(['A..', '.W.', 'B..'], { W: { hp: 5 } });
    t.run((g) => { const o = addObj(g, { at: g.s.units[0].sq, key: 'relic', kind: 'objective', name: 'relic', carry: true }); o.held = 0; o.sq = -1; g.s.units[0].carry.push(o.id); });
    const was = t.u('A').sq;
    run(t, 'W', [IN({ who: 'enemies(self)' })]);
    expect([t.u('A').at, t.u('B').at, t.s.objs[0].held, t.s.objs[0].sq]).toEqual(['swallowed', 'swallowed', -1, was]);
    const mid = t.u('W').sq;
    at(t, 'A', 'W', { op: 'remove', who: 'tgt', how: 'defeated' });
    expect(['A', 'B'].map((x) => [t.u(x).at, has(t, x, 'prone'), t.u(x).sq === mid])).toEqual([['in', true, false], ['in', true, false]]);
  });
  it('7766 with 10165: a Boss is not swallowed', () => {
    const t = put(['WB.A'], { W: { m: `${ID}wolf` }, B: { m: `${ID}boss` }, A: hero() });
    run(t, 'W', [IN()], { tgt: t.id('B') });
    expect([t.u('B').at, t.u('B').mon!.shaken]).toEqual(['in', true]);
  });
  it('monsters.12 (1134): what a swallowed combatant has works at the end of the round, and reaches nobody around the place where they stood', () => {
    const balm = rule('balm', { on: [{ at: 'roundEnd', who: 'any', within: 3, do: [{ op: 'heal', to: 'self', roll: '1' }] }] });
    const t = ooze(['A..', '.W.', 'B..'], { A: { hp: 10, rules: [balm] }, B: { hp: 10 } });
    run(t, 'W', [IN(ONE)], { tgt: 0 });
    t.dice([6, 2]).round();
    expect([t.u('A').hp, t.u('B').hp]).toEqual([9, 10]);
  });
});

describe('forms (classes.37, consumables.13)', () => {
  // 3220 to 3225: the numbers of the form, the higher of STR or SPI, and 2 base dice from Level 4.
  const WILD = { name: 'Wild Shape', mods: [{ q: 'gearOff', v: 'chest shield hands' }, { q: 'noUse', v: 'power scroll item bandage' }], on: [{ at: 'zeroAfter', do: [{ op: 'revoke', to: 'self', rule: 'form' }] }], acts: [{ id: 'end', cost: {}, do: [{ op: 'revoke', to: 'self', rule: 'form' }] }] };
  const shape = (of: string): Op => ({ op: 'form', to: 'self', of: `tal.druid.wild-shape.${of}`, until: 'nextActEnd', ab: ['STR', 'SPI'], dice: '1 + (self.lvl >= 4)', rule: WILD } as never);
  const BITE = 'nat:tal.druid.wild-shape.wolf.bite';
  const druid = (rows: string[], lvl = 1, x: Partial<Who> = {}): Table => put(rows, { A: hero({ lvl, ...x }, [1, 2, 0, 3], ['arm.chain-mail@chest', 'wpn.longsword@main']), B: hero({ side: 1 }) });
  const stats = (t: Table): number[] => { const u = t.u('A'); return [u.spd / 2, u.sz, u.av, t.s.units[0].nat.length]; };
  it('tal.druid.wild-shape.wolf (3230): SPD 7", AV 1, and a Bite of 1d6 + SPI, in place of armour and weapons', () => {
    const t = druid(['AB']), was = stats(t);
    run(t, 'A', [shape('wolf')]).start('A');
    expect(stats(t)).toEqual([7, 1, 1, 1]);
    expect(legal.actions(t.s, 0).filter((a) => !a.no && /^(attack|nat):/.test(a.id)).map((a) => a.id)).toEqual([BITE]);
    t.dice([6, 4]).act(BITE, 'B');
    expect(t.u('B').hp).toBe(20 - 4 - 3);
    // It lasts to the end of the next activation (3196).
    t.end();
    expect(stats(t)).toEqual(was);
    expect(t.u('A').form).toBeUndefined();
  });
  it('3221: two base dice at Level 4, and no weapon for the rules that speak of weapons', () => {
    const sharp = rule('sharp', { mods: [{ q: 'dmg', v: 5, if: 'atk.weapon' }] });
    const t = run(druid(['AB'], 4, { rules: [sharp] }), 'A', [shape('wolf')]).start('A').dice([6, 4], [6, 2]).act(BITE, 'B');
    expect(t.u('B').hp).toBe(20 - 6 - 3);
  });
  it('3196: it ends as a 0 AP action and at 0 HP, and `self.form` is the entry that made it', () => {
    const t = run(druid(['AB']), 'A', [shape('boar')], {}, 'tal.druid.wild-shape').start('A');
    expect(t.u('A').form!.ent).toBe('tal.druid.wild-shape');
    const end = legal.actions(t.s, 0).find((a) => a.id.endsWith('#act.end'))!;
    t.act(end.id);
    expect([t.u('A').form, t.u('A').used['act:unform']]).toEqual([undefined, 1]);
    const k = run(druid(['AB']), 'A', [shape('boar')]);
    at(k, 'B', 'A', { op: 'lose', to: 'tgt', roll: '20' });
    expect([k.u('A').hp, k.u('A').form]).toEqual([0, undefined]);
  });
  it('3196: not again while a form is active, nor in the activation in which one ended', () => {
    const wild = rule('wild', { acts: [{ id: 'shape', cost: {}, if: "self.form == '' && !self.used('act:unform')", do: [shape('wolf')] }] });
    const t = druid(['AB'], 1, { rules: [wild] }).start('A'), no = (): string | undefined => legal.actions(t.s, 0).find((a) => a.id === `ability:${wild}#act.shape`)?.no;
    expect(no()).toBeUndefined();
    t.act(`ability:${wild}#act.shape`);
    expect(no()).toBeTruthy();
    t.act(legal.actions(t.s, 0).find((a) => a.id.endsWith('#act.end'))!.id);
    expect([t.u('A').form, !!no()]).toEqual([undefined, true]);
    t.end().start('A');
    expect(no()).toBeUndefined();
  });
  it('tal.druid.wild-shape.great-eagle (3232): Large, with Fly (10"), and nothing at all without the room (633)', () => {
    const t = run(druid(['.....', '.A...', '.....', '....B']), 'A', [shape('great-eagle')]).free();
    expect(stats(t)).toEqual([5, 2, 1, 1]);
    expect(t.u('A').rules.some((r) => r.r === 'sa.fly')).toBe(true);
    run(t, 'A', [{ op: 'revoke', to: 'self', rule: 'form' }]);
    expect([t.u('A').sz, t.u('A').sz0, t.u('A').rules.length]).toEqual([1, undefined, 0]);
    const no = run(druid(['#####', '#A#.B', '#####']), 'A', [shape('great-eagle')]);
    expect([no.u('A').form, no.u('A').sz, no.evs('note').some((e) => e.k === 'noRoom')]).toEqual([undefined, 1, true]);
  });
  // 4273: "one Monster profile with the Beast Special Ability and LVL 4 or lower ... one listed melee attack ... add your STR to that attack once".
  const POLY: Op = { op: 'form', to: 'self', of: { tag: 'beast', lvl: 4 }, ab: ['STR'], rule: { name: 'Polymorph', mods: [{ q: 'gearOff', v: 'chest shield hands' }] } } as never;
  it('pot.t4.potion-of-polymorph (4273): any Beast of LVL 4 or lower, one of its melee attacks, and its movement traits', () => {
    const t = druid(['.....', '.....', '..A..', '.....', '.....', 'B....']);
    t.stop = true;
    run(t, 'A', [POLY]);
    const ids = t.s.ask!.options!.map((o) => o.id);
    expect(ids).toContain('mon.dire-bear|mon.dire-bear.claws');
    expect(ids).toContain('mon.dire-bear|mon.dire-bear.bite');
    expect(ids.every((x) => { const p = D.profile(x.split('|')[0]); return p.lvl <= 4 && p.tags.includes('beast'); })).toBe(true);
    t.answer('mon.crocodile|mon.crocodile.bite');
    while (t.s.ask?.point === 'square') t.answer(t.s.ask.options![0].id);
    expect(stats(t)).toEqual([4, 2, 1, 1]);
    expect(t.u('A').rules.map((r) => r.r).filter((r) => r.startsWith('sa.')).sort()).toEqual(['sa.amphibious', 'sa.swim']);
    // No tag, no HP, and no other ability of the Monster.
    expect([t.u('A').tags.includes('beast'), t.u('A').hp]).toEqual([false, 20]);
    t.stop = false;
    t.free().round();
    expect([t.u('A').sz, t.u('A').form]).toEqual([1, undefined]);
  });
  it('psn.t5.oblivion-sap (4447): one form change ends, and whoever has none loses nothing', () => {
    const SAP: Op = { op: 'revoke', to: 'tgt', rule: 'form' }, t = run(druid(['A.B']), 'A', [shape('lynx')]);
    expect(t.u('A').sz).toBe(0);
    at(t, 'B', 'B', { op: 'grant', to: 'tgt', rule: { name: 'Blessing', mods: [{ q: 'av', v: 1 }] } }, SAP);
    expect([t.u('A').sz, t.u('B').rules.length]).toEqual([0, 1]);
    at(t, 'B', 'A', SAP);
    expect([t.u('A').sz, t.u('A').spd, t.u('A').rules.length]).toEqual([1, 10, 0]);
    expect(refused({ op: 'form', to: 'self', of: { tag: 'beest', lvl: 4 } })).toMatch(/beest/);
    expect(refused({ op: 'form', to: 'self', of: 'x', ab: ['WIS'] })).toMatch(/WIS/);
  });
});

describe('somebody else decides (consumables.42, powers-1.25, powers-2.25, monsters.26)', () => {
  const lay = (v: string, x: object = {}): Op => ({ op: 'grant', to: 'tgt', if: '!tgt.acted', until: 'nextActEnd', rule: { name: `Steer ${v}`, mods: [{ q: 'steer', v, ...x }] } } as never);
  const ALL = lay('path targets attacks');
  /** Answers a question about a path with the cheapest route to this square. */
  const to = (t: Table, x: number, y: number, mode: 'walk' | 'shift' = 'walk'): Table => { const q = t.s.ask!, p = legal.path(t.s, q.u, mode, t.sq(x, y)); return t.decide({ n: q.n, act: mode === 'shift' ? { k: 'shift', path: p!.path } : { k: 'move', mode: 'walk', path: p!.path } }); };
  const open = (t: Table): Table => { t.stop = true; return t; };
  /** Every attack of the activation so far: `attacks` sees only what followed the last answer. */
  const struck = (t: Table): string[] => t.evs('attack').filter((e) => !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
  /** Nobody reacts. */
  const calm = (t: Table): Table => { while (t.s.ask?.point === 'react') t.answer('no'); return t; };
  const rows = ['A......', '...W...', '......B'];
  const duel = (x: Partial<Who> = {}, m = 'wolf', b: Partial<Who> = {}, map = rows): Table => put(map, { A: hero(), B: hero({ side: 1, ...b }), W: { m: `${ID}${m}`, ...x } });

  it('pow.arcane.dominate-beast (5832): the caster moves the Monster, and chooses the attack and its target, in place of the script', () => {
    const t = open(at(duel({ rules: [] }, 'boss-like'), 'A', 'W', ALL)).start('W');
    expect([t.s.ask!.side, t.s.ask!.u, t.s.ask!.options.map((o) => o.id)]).toEqual([0, t.id('W'), ['walk', 'no']]);
    t.answer('walk');
    expect(t.s.ask).toMatchObject({ side: 0, domain: 'path' });
    to(t, 5, 1);
    expect(xy(t, 'W')).toEqual([5, 1]);
    expect(t.s.ask!.options.map((o) => o.label)).toEqual(['Bite', 'Claw', 'No attack']);
    t.answer(t.s.ask!.options[1].id);
    expect(t.s.ask!.options.map((o) => o.label)).toEqual(['Claw: B', 'No attack']);
    t.stop = false;
    t.answer(t.s.ask!.options[0].id);
    expect(struck(t).at(-1)).toBe('Claw>B');
    // The AI Step (99 damage) never came, and the next activation is its own again.
    expect(t.u('A').hp).toBe(20);
    expect(t.u('W').rules.length).toBe(0);
    expect(notes(t).every((e) => e.by !== 'step')).toBe(true);
  });
  it('5832: it stays, does not attack, and is not led into Dangerous Terrain or off the battlefield', () => {
    const map = ['A.x....', '..xW...', '..x...B'], t = open(at(duel({}, 'wolf', {}, map), 'A', 'W', ALL)).start('W');
    t.answer('walk');
    const q = t.s.ask!, bad = { n: q.n, act: { k: 'move', mode: 'walk', path: [[t.sq(2, 1), 'w']] } } as never, good = { n: q.n, act: { k: 'move', mode: 'walk', path: [[t.sq(4, 1), 'w']] } } as never;
    expect([legal.check(t.s, bad) === null, legal.check(t.s, good)]).toEqual([false, null]);
    t.answer('no');
    expect([xy(t, 'W'), t.s.ask?.title ?? 'idle']).toEqual([[3, 1], 'idle']);
  });
  it('5832: no effect on a target that has already activated, and a Boss is shaken instead (10165)', () => {
    const t = duel(); t.set((s) => { s.units[t.id('W')].acted = true; });
    expect(at(t, 'A', 'W', ALL).u('W').rules.length).toBe(0);
    const b = at(duel({}, 'boss'), 'A', 'W', ALL);
    expect(b.u('W').mon!.shaken).toBeTruthy();
    b.start('W');
    expect([b.asked.filter((q) => q.domain === 'path' || q.u === b.id('W')).length, attacks(b).length]).toEqual([0, 1]);
  });
  it('pow.druidic.beast-commander (7129): the whole Group of the target', () => {
    const t = put(['A......', '...WV.U'], { A: hero(), W: { m: `${ID}wolf` }, V: { m: `${ID}wolf` }, U: { m: `${ID}wolf`, group: 2 } });
    at(t, 'A', 'W', { ...(ALL as object), to: 'monsters(tgt, 99, it.group == tgt.group)', if: '!it.acted' });
    expect(['W', 'V', 'U'].map((k) => t.u(k).rules.length)).toEqual([1, 1, 0]);
  });
  it('pow.psychic.mind-control (7384): only the path of the first voluntary movement, and then they act as ever', () => {
    const t = open(at(duel(), 'A', 'W', lay('path', { once: 'next' }))).start('W');
    expect(t.s.ask).toMatchObject({ side: 0, u: t.id('W'), domain: 'path' });
    calm(to(t, 5, 1));
    expect([xy(t, 'W'), struck(t)]).toEqual([[5, 1], ['Bite>B']]);
    expect(t.u('W').rules.length).toBe(0);
    // An Engaged Monster does not move, so there is nothing to choose.
    const e = open(at(duel({}, 'wolf', {}, ['...A...', '...W...', '......B']), 'A', 'W', lay('path', { once: 'next' }))).start('W');
    expect(e.s.ask!.domain).not.toBe('path');
  });
  it('7384 on a Hero: they choose to Move, the other party chooses where, and the second Move is their own', () => {
    const t = at(duel({}, 'wolf', {}, ['A.......', '........', '.......W', '..B.....']), 'A', 'B', lay('path', { once: 'next' })).start('B');
    open(t).move(3, 3);
    expect(t.s.ask).toMatchObject({ side: 0, u: t.id('B'), domain: 'path' });
    expect(t.s.ask!.options.some((o) => o.id === 'no')).toBe(false);
    to(t, 1, 2);
    expect([xy(t, 'B'), t.u('B').ap]).toEqual([[1, 2], 8]);
    t.move(3, 3);
    expect(xy(t, 'B')).toEqual([3, 3]);
  });
  it('pow.psychic.mass-domination (7447): path and targets are chosen, and the AI Steps and the attacks are the Monster\'s own', () => {
    const t = open(at(duel({}, 'stepper', {}, ['A..W..B']), 'A', 'W', lay('path targets'))).start('W');
    // The AI Step takes the nearest enemy, and both are 3" away. Whoever steers names the target.
    expect(t.s.ask).toMatchObject({ side: 0 });
    expect(t.s.ask!.options.map((o) => o.label).sort()).toEqual(['A', 'B']);
    t.answer(t.s.ask!.options.find((o) => o.label === 'B')!.id);
    calm(t);
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 17]);
    expect(t.s.ask!.domain).toBe('path');
    calm(to(t, 5, 0));
    expect(struck(t)).toEqual(['Bite>B']);
  });
  it('7447: an Engaged Monster stays, and goes for whom it is told instead of the lowest current HP (7672)', () => {
    const t = open(at(put(['AWB'], { A: hero({ hp: 5 }), B: hero({ side: 1 }), W: { m: `${ID}wolf` } }), 'A', 'W', lay('path targets'))).start('W');
    expect(t.s.ask!.options.map((o) => o.label)).toEqual(['Bite: A', 'Bite: B']);
    expect(struck(calm(t.answer(t.s.ask!.options[1].id)))).toEqual(['Bite>B']);
    const own = put(['AWB'], { A: hero({ hp: 5 }), B: hero({ side: 1 }), W: { m: `${ID}wolf` } }).start('W');
    expect(struck(own)).toEqual(['Bite>A']);
  });
  it('7447 on a Hero: the targets of the attacks that they declare', () => {
    const t = at(put(['AB', '.C'], { A: hero(), B: hero({ side: 1 }, [0, 0, 0, 0], ['wpn.mace@main']), C: hero({ side: 0 }) }), 'A', 'B', lay('path targets')).start('B');
    open(t).act('attack:0', 'A');
    expect([t.s.ask!.side, t.s.ask!.options.map((o) => o.label)]).toEqual([0, ['A', 'C']]);
    t.answer(String(t.id('C')));
    calm(t);
    expect(struck(t)).toEqual(['Mace>C']);
  });
  it('scr.arcane.t3.scroll-of-dominate-monster (4541): one listed attack, against a legal target of the user\'s choice', () => {
    const t = open(put(['.B.', 'AW.'], { A: hero(), B: hero({ side: 1 }), W: { m: `${ID}clawed` } }));
    at(t, 'A', 'W', { op: 'attack', who: 'tgt', at: 'choose', steer: true });
    expect([t.s.ask!.side, t.s.ask!.options.map((o) => o.label)]).toEqual([0, ['Bite: A', 'Bite: B', 'Claw: A', 'Claw: B']]);
    t.answer(t.s.ask!.options[3].id);
    calm(t);
    expect(struck(t)).toEqual(['Claw>B']);
  });
  // 8977: "moving up to their Speed toward their nearest ally by the shortest legal route, then making one legal melee attack against that ally if able".
  const THRALL: Op = { op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Dominate', on: [{ at: 'actStart', do: [{ op: 'each', of: 'nearest(allies(self))', do: [{ op: 'approach', to: 'it' }, { op: 'attack', who: 'self', at: 'it', how: 'melee', any: true, pick: 'random' }] }, { op: 'endAct', who: 'self' }] }] } } as never;
  it('mon.thought-eater.dominate (8977): the next activation is a walk to the nearest ally and one melee attack against them', () => {
    const t = at(put(['A...B..C', '........', '.......W'], { A: hero({}, [0, 0, 0, 0], ['wpn.mace@main', 'wpn.longbow']), B: hero(), C: hero(), W: { m: `${ID}wolf` } }), 'W', 'A', THRALL).start('A');
    expect([xy(t, 'A'), struck(t)]).toEqual([[3, 0], ['Mace>B']]);
    expect([t.u('B').hp < 20 || t.evs('attack').length === 1, t.s.ask?.title, t.u('A').rules.length]).toEqual([true, 'idle', 0]);
  });
  it('8977 with R-185: without an ally nothing happens, and the activation ends', () => {
    const t = at(put(['A...B...', '........', '.......W'], { A: hero({}, [0, 0, 0, 0], ['wpn.mace@main']), B: hero({ side: 1 }), W: { m: `${ID}wolf` } }), 'W', 'A', THRALL).start('A');
    expect([xy(t, 'A'), struck(t), t.s.ask?.title]).toEqual([[0, 0], [], 'idle']);
  });
  it('an attack without `any` spares allies, and wrong words are refused', () => {
    const t = at(put(['AB'], { A: hero({}, [0, 0, 0, 0], ['wpn.mace@main']), B: hero() }), 'A', 'B', { op: 'attack', who: 'self', at: 'tgt', how: 'melee' });
    expect(struck(t)).toEqual([]);
    expect(refused(lay('paths'))).toMatch(/paths/);
    expect(refused({ op: 'attack', who: 'self', at: 'tgt', pick: 'any' })).not.toBeNull();
    expect(refused({ op: 'grant', to: 'tgt', rule: { name: 'x', mods: [{ q: 'steer' }] } })).toMatch(/steer/);
  });
});
