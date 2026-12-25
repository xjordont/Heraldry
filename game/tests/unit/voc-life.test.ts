// Wounds, the dead and the swallowed, forms that replace the body, somebody else's hand on an activation, Monsters without their abilities, rules
// that the data attaches to a Monster, and what a Boss is spared. Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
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
const hero = (x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0], items: string[] = []): Who => ({ plain: ab, ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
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
  it('sa.still-form (7764): so does an attack that one of them makes', () => {
    const t = put(['AW'], { A: hero(), W: { m: `${ID}wolf`, asleep: true } }).free();
    run(t, 'W', [{ op: 'strike', at: 'enemies(self)' }]);
    expect([attacks(t).length, t.s.groups[0].awake]).toEqual([1, true]);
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
