// Casting by a rule, dispelling, ending effects by class, earmarked AP, protection against loss of AP, Summons printed in scrolls, and hooks around them.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { conclude } from '../../src/engine/battle.ts';
import { ability } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';
import { ctx } from '../../src/engine/flow.ts';
import { preview } from '../../src/engine/preview.ts';
import { addCond, attach, freeAp, loseAp } from '../../src/engine/unit.ts';
import type { Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const ID = 'fx.voc-casting.';
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const mods = (name: string, ...m: Mod[]): string => rule(name, { mods: m });
/** A printed Power, for its costs, its Tier, and its tradition, with the program of a test. */
type Printed = Omit<PowerSpec, 'id'>;
const power = (id: string, spec: Printed): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }], ANY: TargetSpec[] = [{ t: 'unit', who: 'any', range: 24 }];
/** 9 AP, 9 NRG, and no bonus of any kind. */
const mage = (powers: string[], x: Partial<Who> = {}, lvl = 9): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [`${ID}full`, ...(x.rules ?? [])], rec: { powers, ...x.rec } });
const hero = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword']): Who => ({ plain: [3, 0, 0, 0], ap: 9, ...x, rec: { items: items.map((e) => ({ e, q: 1 })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const give = (t: Table, who: string, r: string, until: Parameters<typeof attach>[4] = { t: 'roundEnd', r: t.s.round }, own = who, fx?: number): Table => t.run((g) => { attach(g, g.s.units[t.id(who)], r, t.id(own), until, undefined, undefined, fx); });
const has = (t: Table, who: string, r: string): number => t.u(who).rules.filter((x) => x.r.startsWith(r)).length;
const cost = (t: Table, id: string): [number, number] => { const e = t.evs('cast').filter((x) => x.ent === id).at(-1)!; return [Number(e.ap), Number(e.nrg)]; };
const result = (t: Table): { ok: boolean; crit: boolean; nat: number } => t.evs('cast.result').at(-1) as never;
const bad = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return ''; };

const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', MARK = 'pow.arcane.arcane-mark', SMITE = 'pow.divine.smite', CHAOS = 'pow.sorcery.chaos-bolt';

beforeAll(async () => {
  await ready();
  mods('full', { q: 'nrgMax', v: 9 });
  const hit = (type: string, target = FOE): Printed => ({ target, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type }] as Op[] });
  power(BOLT, hit('arcane')); power(DART, hit('arcane')); power(SMITE, hit('holy')); power(CHAOS, hit('fire'));
  power(MARK, { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 1 }] });
});

describe('what cannot be taken away: noLose (powers-1.29)', () => {
  it('pow.divine.unbreakable-vow (6286): cannot have their AP reduced, but pays its costs', () => {
    const vow = mods('vow', { q: 'noLose', v: 'ap' });
    const drain = kit('drain', FOE, { op: 'ap', to: 'tgt', n: -1 }, { op: 'nrg', to: 'tgt', n: -2 });
    const t = put(['AB.C'], { A: hero({ rules: [drain] }), B: foe({ ap: 3, nrg: 5, rules: [vow, `${ID}full`] }), C: foe({ ap: 3 }) }).start('A').free();
    t.act(go('drain'), 'B');
    // The Vow speaks of AP alone: the NRG goes.
    expect([t.u('B').ap, t.u('B').nrg]).toEqual([3, 3]);
    t.act(go('drain'), 'C');
    expect(t.u('C').ap).toBe(2);
    t.run((g) => { expect(loseAp(g, g.s.units[t.id('B')], 2, 'test')).toBe(0); });
    t.end().start('B').act('shift', [2, 0]);
    expect(t.u('B').ap).toBe(2);
  });
  it('7298: neither AP nor NRG, and a misspelt word is refused', () => {
    const both = mods('both', { q: 'noLose', v: 'ap nrg' });
    const t = put(['AB'], { A: hero({ rules: [kit('drain', FOE, { op: 'ap', to: 'tgt', n: -1 }, { op: 'nrg', to: 'tgt', n: -2 })] }), B: foe({ ap: 3, nrg: 5, rules: [both, `${ID}full`] }) }).start('A').free();
    t.act(go('drain'), 'B');
    expect([t.u('B').ap, t.u('B').nrg]).toEqual([3, 5]);
    expect(bad(() => mods('typo', { q: 'noLose', v: 'app' }))).toContain('noLose');
  });
});

describe('a Critical Cast by rule: critCast (gear.36)', () => {
  const grimoire = (): string => rule('grimoire', { on: [{ at: 'castDeclared', may: "Declare Vane's manner", once: 'adventure', if: "e('trad') == 'arcane'", do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'manner', mods: [{ q: 'cast', v: 4 }, { q: 'critCast', v: 20 }], on: ['castDone', 'castFailed'].map((at) => ({ at: at as 'castDone', if: "e('nat') != 20", do: [{ op: 'lose', to: 'self', roll: '1d4' }] as Op[] })) } }] }] });
  it("itm.vanes-annotated-grimoire (4987): 4 higher, a Critical Cast from 20, and 1d4 HP afterwards", () => {
    const t = put(['A...B'], { A: mage([BOLT], { rules: [grimoire()] }), B: foe() }).start('A').say('yes');
    // 16 + 4 = 20. One more damage die (8.2), and then the HP.
    t.dice([20, 16], [6, 2], [6, 5], [4, 3]).act(`power:${BOLT}`, 'B');
    expect(result(t)).toMatchObject({ ok: true, crit: true, nat: 16 });
    expect([t.u('B').hp, t.u('A').hp, t.left]).toEqual([60 - 7, 17, 0]);
    // Once per adventure: nobody asks again.
    t.dice([20, 16], [6, 2]).act(`power:${BOLT}`, 'B');
    expect(result(t).crit).toBe(false);
  });
  it('4987: 19 is none, a natural 1 is a Critical Failure, and a natural 20 costs no HP', () => {
    const cast = (...d: [number, number][]): Table => put(['A...B'], { A: mage([BOLT], { rules: [grimoire()] }), B: foe() }).start('A').say('yes').dice(...d).act(`power:${BOLT}`, 'B');
    let t = cast([20, 15], [6, 2], [4, 1]);
    expect([result(t).crit, t.u('A').hp]).toEqual([false, 19]);
    t = cast([20, 20], [6, 2], [6, 5]);
    expect([result(t).crit, t.u('A').hp]).toEqual([true, 20]);
    // Mishap 3 takes no HP: only the manner does.
    t = put(['A...B'], { A: mage([BOLT], { rules: [grimoire()] }), B: foe() }).start('A').say('yes').dice([20, 1], [4, 2], [6, 3]).act(`power:${BOLT}`, 'B');
    expect([result(t).ok, t.evs('backlash').length, t.u('A').hp]).toEqual([false, 1, 18]);
  });
  it('itm.vanes-blood-written-tome (4999): a Critical Cast whatever the die shows, and no Arcane Mishap', () => {
    const tome = rule('tome', { on: [{ at: 'castDeclared', may: 'Write the formula in blood', once: 'adventure', if: "e('trad') == 'arcane' && self.hp > 8", do: [{ op: 'lose', to: 'self', roll: '2d4' }, { op: 'grant', to: 'self', until: 'source', rule: { name: 'formula', mods: [{ q: 'critCast' }] } }] }] });
    const t = put(['A...B'], { A: mage([BOLT, SMITE], { rules: [tome] }), B: foe() }).start('A').say('yes');
    t.dice([4, 1], [4, 2], [20, 1], [6, 2], [6, 5]).act(`power:${BOLT}`, 'B');
    expect(result(t)).toMatchObject({ ok: true, crit: true, nat: 1 });
    expect([t.u('B').hp, t.u('A').hp, t.evs('backlash').length, t.left]).toEqual([60 - 7, 17, 0, 0]);
    // The rule ended with that casting.
    t.dice([20, 1], [6, 3]).act(`power:${BOLT}`, 'B');
    expect([result(t).ok, t.evs('backlash').length]).toEqual([false, 1]);
  });
  it('4999: a Divine Prayer does not ask', () => {
    const t = put(['A...B'], { A: mage([SMITE], { rules: [`${ID}tome`] }), B: foe() }).start('A').say('yes').dice([20, 15], [6, 2]).act(`power:${SMITE}`, 'B');
    expect([result(t).crit, t.u('A').hp]).toEqual([false, 20]);
  });
});

describe('the use of an ability: abilityUsed (consumables.23)', () => {
  const ward = (): string => rule('sanctuary', { mods: [{ q: 'av', v: 3 }], on: (['attackDeclared', 'castDeclared', 'abilityUsed'] as const).map((at) => ({ at, do: [{ op: 'revoke', to: 'self', rule: `${ID}sanctuary` }] as Op[] })) });
  it('pot.t5.potion-of-sanctuary (4294): until you attack, cast a Power, or use a Special Ability', () => {
    const w = ward(), noop = kit('noop', undefined, { op: 'thp', to: 'self', n: 1 });
    const fresh = (): Table => give(put(['.AB'], { A: hero({ rules: [noop, `${ID}full`], nrg: 9, rec: { powers: [MARK], items: [{ e: 'wpn.quarterstaff', q: 1 }] } }), B: foe({ rules: [noop] }) }), 'A', w).start('A').free();
    expect(has(fresh().act('shift', [0, 0]), 'A', w)).toBe(1);
    expect(has(fresh().act(go('noop')), 'A', w)).toBe(0);
    expect(has(fresh().act('attack:0', 'B'), 'A', w)).toBe(0);
    expect(has(fresh().act(`power:${MARK}`), 'A', w)).toBe(0);
    // That of somebody else is no concern of theirs.
    expect(has(fresh().act('wait').end().start('B').act(go('noop')), 'A', w)).toBe(1);
  });
  it('tells the act, its entry, and an item from an ability', () => {
    const seen = rule('seen', { on: [{ at: 'abilityUsed', who: 'any', if: "e('what') == 'item'", do: [{ op: 'thp', to: 'self', n: 4 }] }, { at: 'abilityUsed', who: 'any', if: `kind == '${ID}noop#act.go' && e('ent') == '${ID}noop' && e('what') == 'ability'`, do: [{ op: 'nrg', to: 'self', n: 1 }] }] });
    const t = put(['AB'], { A: hero({ rules: [`${ID}noop`, `${ID}full`, seen], nrg: 0, rec: { items: [{ e: 'gear.bandages', q: 1 }] } }), B: foe() }).set((s) => { s.units[0].cond.push({ c: 'bleeding', by: -1 }); }).start('A').free();
    t.act(go('noop'));
    expect([t.u('A').nrg, t.u('A').thp]).toEqual([1, 1]);
    t.act('item:0', 'A');
    expect([t.u('A').nrg, t.u('A').thp]).toEqual([1, 4]);
  });
});

describe('an activation out of turn: extraAct (powers-2.31)', () => {
  it('pow.psychic.command-the-moment (7519): even if they already activated, with the AP they have, and never again this round', () => {
    const cmd = kit('command', [{ t: 'unit', who: 'ally', range: 12 }], { op: 'extraAct', who: 'tgt' });
    const t = put(['A.C...B'], { A: hero({ rules: [cmd] }), C: hero({ ap: 2 }), B: foe() }).free().start('A');
    t.act(go('command'), 'C');
    // C has their activation now, with the 2 AP that they had.
    expect([t.s.active, t.u('C').ap]).toEqual([t.id('C'), 2]);
    t.act('shift', [3, 0]).end();
    expect([t.s.active, t.u('C').acted, t.u('C').ap]).toEqual([t.id('A'), true, 1]);
    // A second one does not wait for the first: C has activated, and may still be commanded.
    t.act(go('command'), 'C');
    expect(t.s.active).toBe(t.id('C'));
    t.act('wait');
    expect([t.s.active, t.u('C').acted, t.u('C').ap]).toEqual([t.id('A'), true, 0]);
  });
});

describe('Bandages alone (classes.39)', () => {
  it('tal.druid.wild-shape (3222): Bandages cannot be used, and Interact may', () => {
    const paws = mods('paws', { q: 'noUse', v: 'bandage' });
    const t = put(['AC'], { A: hero({ rules: [paws] }, ['gear.bandages', 'gear.healers-kit']), C: hero() }).set((s) => { s.units[1].cond.push({ c: 'bleeding', by: -1 }, { c: 'sleeping', by: -1 }); }).start('A');
    expect(t.no('bandage', 'C')).toContain('paws');
    expect(t.no('item:0', 'C')).toContain('paws');
    expect(t.no('wake', 'C')).toBeNull();
    const u = put(['AC'], { A: hero({ rules: [mods('hands', { q: 'noUse', v: 'interact' })] }, ['gear.healers-kit']), C: hero() }).set((s) => { s.units[1].cond.push({ c: 'bleeding', by: -1 }); }).start('A');
    expect(u.no('bandage', 'C')).toContain('hands');
  });
});

describe('Summons printed in scrolls (consumables.54)', () => {
  it.each([
    ['scr.divine.t2.scroll-of-guardian-of-faith', 4598, 'Guardian Summon', 3, 10, 'Radiant Strike', '1d8'],
    ['scr.divine.t2.scroll-of-planar-ally', 4602, 'Celestial Summon', 4, 14, 'Celestial Blade', '2d6'],
    ['scr.divine.t3.scroll-of-greater-guardian-of-faith', 4622, 'Greater Guardian Summon', 5, 20, 'Greater Radiant Strike', '2d10'],
    ['scr.divine.t3.scroll-of-spirit-host', 4625, 'Spirit Summon', 2, 6, 'Spirit Blade', '1d8'],
  ])('%s (%i): %s', (id, _line, name, av, hp, attack, dice) => {
    C.powers.delete(id);
    C.addPower(id, { id, target: [{ t: 'square', range: 6, empty: undefined }], do: [{ op: 'summon', key: `${id}.summon`, at: 't0', range: 6 }] });
    const t = put(['A......B'], { A: mage([], { rec: { cls: 'cls.cleric', items: [{ e: id, q: 1 }] } }), B: foe() }).start('A').dice([20, 15]);
    t.act('item:0', [2, 0]);
    const x = t.s.units.find((u) => u.key === `${id}.summon`)!;
    expect(x).toMatchObject({ name, kind: 'summon', side: 0, av, hp, hpMax: hp, ap: 2, spd: 12, sz: 1 });
    // It has its activation right after that of the caster (8.2).
    t.end();
    expect(t.s.active).toBe(x.id);
    const b = legal.actions(t.s, x.id).find((y) => y.id.startsWith('nat:') || y.id.startsWith('attack:'))!;
    expect([b.label, t.s.units[x.id].nat]).toEqual([attack, [`${id}.summon.attack`]]);
    expect(dice).toMatch(/d/);
  });
});

describe('the Tier of a potion (consumables.52)', () => {
  it('inj.3 (1827): a Tier 3 potion that restores HP saves them, and one of Tier 2 does not', () => {
    const drink = (e: string): number => {
      C.uses.delete(e);
      C.uses.set(e, C.addAct(`${e}#use`, e, { id: 'use', cost: { ap: 1 }, harmful: false, do: [{ op: 'heal', to: 'self', roll: '3' }] }));
      const t = put(['A...B'], { A: hero({ hp: 5 }, [e]), B: foe() }).set((s) => { (s.units[0].x ??= {}).bowel = 1; }).start('A').act('item:0');
      expect(t.u('A').hp).toBe(8);
      return Number(t.u('A').x?.bowel ?? 0);
    };
    expect([drink('pot.t3.potion-of-superior-healing'), drink('pot.t2.potion-of-greater-healing')]).toEqual([0, 1]);
  });
});

describe('bells and chimes: ring and rung (monsters.41)', () => {
  it('mon.the-voice-beneath-the-bells.bell-sense (10406): wakes the instant any bell or chime is rung', () => {
    const sense = rule('bell-sense', { on: [{ at: 'rung', who: 'any', do: [{ op: 'wake', who: 'group' }] }] });
    const make = (...ops: unknown[]): Table => put(['A...W'], { A: hero({ rules: [kit('strike', undefined, ...ops)] }), W: { m: 'mon.dire-wolf', asleep: true, rules: [sense] } }).start('A').act(go('strike'));
    expect(make({ op: 'ring', kind: 'chime' }).s.groups[0].awake).toBe(true);
    expect(make({ op: 'thp', to: 'self', n: 1 }).s.groups[0].awake).toBe(false);
    expect(bad(() => kit('gong', undefined, { op: 'ring', kind: 'gong' }))).toContain('ring.kind');
  });
});

/* ------------------------------------------------ the end, and what is found */

const over = (t: Table, winner: 0 | 1 | -1, grade: string): Table => t.run((g) => conclude(g, { winner, grade, why: 'test', coins: [10, 0], detail: { accounts: [{ coins: 10, items: [], lines: [], cut: 0 }, null] } }));

describe('treasure (heroes.22)', () => {
  const HEAL = 'pot.t1.potion-of-healing', SWIFT = 'pot.t1.potion-of-swiftness';
  const alchemist = (): string => rule('alchemist', { on: [{ at: 'treasure', who: 'allyOrSelf', once: 'adventure', if: "n('potions') > 0", do: [{ op: 'item', to: 'self', e: '$potions' }] }] });
  const find = (t: Table, who: string, ...items: string[]): Table => t.run((g) => { g.push('treasure', { u: t.id(who), n: 0, mode: 'normal', items: items.map((e) => ({ e, q: 1 })), why: 'Chest' }); });
  const pack = (t: Table): string[] => t.u('A').items.map((i) => `${i.e} ${i.q}`);
  it('bg.alchemist (2514): the first potions of the party, one more of one of those types', () => {
    const t = put(['AC..B'], { A: hero({ rules: [alchemist()] }, []), C: hero({}, []), B: foe() }).start('A');
    find(t, 'C', 'gear.rope');
    expect(pack(t)).toEqual([]);
    t.say(SWIFT);
    find(t, 'C', HEAL, 'gear.rope', SWIFT);
    expect(pack(t)).toEqual([`${SWIFT} 1`]);
    // Once each adventure: the second is the find itself, which its finder may use (R-54).
    find(t, 'A', HEAL);
    expect(pack(t)).toEqual([`${SWIFT} 1`, `${HEAL} 1`]);
  });
  it('2514: also while the Hero is Knocked Out or extracted, but not for the finds of the rivals', () => {
    for (const at of ['in', 'escaped'] as const) {
      const t = put(['AC..B'], { A: hero({ rules: [alchemist()] }, []), C: hero({}, []), B: foe() }).set((s) => { s.units[0].at = at; if (at === 'in') s.units[0].hp = 0; });
      find(t, 'B', HEAL);
      expect(pack(t)).toEqual([]);
      find(t, 'C', HEAL);
      expect(pack(t)).toEqual([`${HEAL} 1`]);
    }
  });
});

describe('the end of the battle: result, extracted holders, once per party (heroes.23)', () => {
  const noble = (): string => rule('noble', { on: [{ at: 'battleEnd', once: 'party', if: "e('won') && self.hp > 0", do: [{ op: 'coins', n: '2 * apl' }] }] });
  const play = (x: { a?: Partial<Who>; c?: Partial<Who>; gone?: boolean; ko?: string; winner?: 0 | 1 | -1; grade?: string }): Table => {
    const r = noble(), t = put(['AC..B'], { A: hero({ rules: [r], ...x.a }), C: hero({ rules: [r], ...x.c }), B: foe({ rules: [r] }) }, { apl: 3 });
    t.set((s) => { if (x.gone) for (const i of [0, 1]) s.units[i].at = 'escaped'; for (const w of x.ko ?? '') s.units[t.id(w)].hp = 0; });
    return over(t, x.winner ?? 0, x.grade ?? 'major');
  };
  it('bg.noble (2562): 2c x APL once per party, with two Nobles, one Knocked Out, or both extracted', () => {
    for (const x of [{}, { ko: 'A' }, { gone: true }]) {
      const t = play(x);
      expect(t.s.over!.coins).toEqual([10 + 2 * 3, 0]);
      expect((t.s.over!.detail as { accounts: { coins: number; lines: { n: number; kept: boolean }[] }[] }).accounts[0]).toMatchObject({ coins: 16, lines: [{ n: 6, kept: true }] });
    }
  });
  it('2562: nothing when all were Knocked Out, and a rival who won gets their own', () => {
    expect(play({ ko: 'AC' }).s.over!.coins).toEqual([10, 0]);
    expect(play({ winner: 1, grade: 'win' }).s.over!.coins).toEqual([10, 6]);
    expect(play({ winner: -1, grade: 'withdrawal' }).s.over!.coins).toEqual([10, 0]);
  });
});

describe('beyond the adventure: lasting (monsters.22)', () => {
  it('mon.the-voice-beneath-the-bells.heard-the-song (10405): -1 SPI until it is removed, and the result names it', () => {
    const song = mods('heard-the-song', { q: 'spi', v: -1 });
    const grasp = kit('grasp', FOE, { op: 'grant', to: 'tgt', rule: song, until: 'lasting' });
    const t = put(['AB.'], { A: hero({ rules: [grasp] }), B: { plain: [0, 0, 0, 2], side: 1, hp: 20 } }).start('A').act(go('grasp'), 'B').act(go('grasp'), 'B');
    t.end();
    for (let i = 0; i < 3; i++) t.round();
    // It does not add up (R-181), and nothing in the battle ends it.
    expect(ability(t.s, t.u('B'), 'SPI')).toBe(1);
    over(t, 0, 'win');
    const l = (t.s.over!.detail as { lasting: { u: number; rule: string }[] }).lasting;
    expect([...new Set(l.map((x) => `${x.u} ${x.rule}`))]).toEqual([`${t.id('B')} ${song}`]);
    // A Hero who brings it along has it from the start, and it is no news at the end.
    const later = over(put(['A.B'], { A: hero({ rec: { marks: [song] } }), B: foe() }), 0, 'win');
    expect([ability(later.s, later.u('A'), 'SPI'), 'lasting' in (later.s.over!.detail as object)]).toEqual([-1, false]);
    expect(bad(() => kit('forever', FOE, { op: 'cond', to: 'tgt', c: 'cursed', until: 'lasting' }))).toContain('lasting');
  });
});

/* ------------------------------------------------------- casting by a rule */

describe('an act whose button casts a Power (classes.20, heroes.16)', () => {
  const FIREBALL = 'pow.arcane.fireball', SHIELD = 'pow.arcane.spell-shield';
  const echo = (): string => rule('spell-echo', { acts: [{ id: 'cast', name: 'Spell Echo', cost: { ap: 1, nrg: 2 }, power: { with: "e('tier') == 1 && e('trad') == 'arcane' && e('done') > 0 && !e('again')" }, do: [] }] });
  const E = (p: string): string => `power:${p}@${ID}spell-echo#act.cast`;
  const buttons = (t: Table, part: string): string[] => legal.actions(t.s, t.s.ask!.u).filter((b) => b.id.includes(part)).map((b) => `${b.label} ${b.cost.ap}/${b.cost.nrg ?? 0}${b.no ? ` ${b.no}` : ''}`);
  it('tal.wizard.spell-echo (3034): once more for 1 AP and 2 NRG, with a new Casting Check, and only what was cast', () => {
    const t = put(['A...B'], { A: mage([BOLT, DART, SMITE], { rules: [echo()] }), B: foe() }).start('A');
    expect(buttons(t, 'spell-echo')).toEqual([]);
    // A failed casting is not one that was successfully cast, and a Tier 0 or a divine Power is not one either.
    t.dice([20, 3]).act(`power:${BOLT}`, 'B').dice([20, 15], [6, 2]).act(`power:${DART}`, 'B').dice([20, 15], [6, 2]).act(`power:${SMITE}`, 'B');
    expect(buttons(t, 'spell-echo')).toEqual([]);
    t.dice([20, 15], [6, 2]).act(`power:${BOLT}`, 'B');
    expect(buttons(t, 'spell-echo')).toEqual(['Spell Echo: Arcane Bolt 1/2']);
    const { ap, nrg, hp } = { ...t.u('A'), hp: t.u('B').hp };
    t.dice([20, 14], [6, 5]).act(E(BOLT), 'B');
    expect([ap - t.u('A').ap, nrg - t.u('A').nrg, hp - t.u('B').hp, ...cost(t, BOLT)]).toEqual([1, 2, 5, 1, 2]);
    expect(t.last.some((e) => e.t === 'cast.result')).toBe(true);
    // Not a second time in this activation, and not before it is cast again in the next one.
    expect([buttons(t, 'spell-echo'), t.no(E(BOLT), 'B')]).toEqual([[], 'Not with this.']);
    t.free().end().round().start('A');
    expect(buttons(t, 'spell-echo')).toEqual([]);
  });
  const magic = (): string => rule('deep-elf-magic', { acts: [{ id: 'cast', name: 'Deep Elf Magic', cost: { ap: 1, luck: 1 }, limit: 'round', power: { p: "self.x('pick:deep-elf-magic')" }, do: [] }] });
  const D = (p: string): string => `power:${p}@${ID}deep-elf-magic#act.cast`;
  const elf = (p: string, x: Partial<Who> = {}, items: string[] = []): Who => ({ plain: [0, 0, 2, 0], ap: 9, luck: 2, ...x, rules: [magic()], rec: { luckMax: 2, picks: { 'deep-elf-magic': p }, items: items.map((e) => ({ e, q: 1 })) } });
  it('anc.deep-elf.deep-elf-magic (2355): 1 AP, 0 NRG, and 1 Luck once per round, by a Hero who knows no Power', () => {
    const t = put(['A...B'], { A: elf(BOLT), B: foe() }).start('A');
    expect(buttons(t, 'deep-elf')).toEqual(['Deep Elf Magic: Arcane Bolt 1/0']);
    expect(legal.needs(t.s, t.id('A'), D(BOLT)).map((n) => n.k)).toEqual(['unit']);
    // 10 + INT 2 = 12. The Luck is spent, whatever the Check says.
    t.dice([20, 10], [6, 4]).act(D(BOLT), 'B');
    expect([t.u('B').hp, t.u('A').luck, t.u('A').ap, result(t).ok]).toEqual([56, 1, 8, true]);
    expect(t.no(D(BOLT), 'B')).toBe('Already used this round.');
    t.free().end().round().start('A').dice([20, 9]).act(D(BOLT), 'B');
    expect([result(t).ok, t.u('A').luck]).toEqual([false, 0]);
    t.free().end().round().start('A');
    expect(t.no(D(BOLT), 'B')).toContain('Cannot pay');
    // The Power itself is still not known.
    expect(t.no(`power:${BOLT}`, 'B')).toBe('Power not known.');
  });
  it('2355: metal equipment still prevents it, and a Reaction spell waits for its trigger (R-145)', () => {
    expect(put(['A...B'], { A: elf(BOLT, { plain: [5, 0, 2, 0] }, ['arm.mail-shirt']), B: foe() }).start('A').no(D(BOLT), 'B')).toContain('Metal');
    power(SHIELD, { react: { on: 'declare', effect: { k: 'reduce', roll: '4' }, protects: 'self' } as never, target: [], do: [] });
    const t = put(['A...B'], { A: elf(SHIELD), B: { plain: [0, 0, 0, 0], side: 1, ap: 9, nrg: 9, rules: [`${ID}full`], rec: { powers: [BOLT] } } }).start('A');
    expect(buttons(t, 'deep-elf')).toEqual([]);
    t.act('wait').end().start('B').say('Deep Elf Magic');
    const { ap, hp } = t.u('A');
    t.dice([20, 15], [20, 10], [6, 5]).act(`power:${BOLT}`, 'A');
    expect([ap - t.u('A').ap, t.u('A').luck, cost(t, SHIELD), hp - t.u('A').hp]).toEqual([1, 1, [1, 0], 5 - 4]);
  });
  it('an act with a Power has nothing else to do, and a misspelt Power is refused', () => {
    expect(bad(() => rule('both', { acts: [{ id: 'x', cost: {}, power: {}, do: [{ op: 'thp', to: 'self', n: 1 }] }] }))).toContain('power');
    expect(bad(() => rule('typo', { acts: [{ id: 'x', cost: {}, power: { p: "'pow.arcane.no-such-power'" }, do: [] }] }))).toContain('no-such-power');
  });
  it('the cost of a Power that everybody knows is not changed by any of it', () => {
    const t = put(['A...B'], { A: mage([BOLT, FIREBALL]), B: foe() }).start('A').free().act(`power:${BOLT}`, 'B');
    expect(cost(t, BOLT)).toEqual([2, 1]);
  });
});

describe('op cast (classes.20, consumables.22)', () => {
  const FIREBALL = 'pow.arcane.fireball', JOLT = 'pow.sorcery.crackling-jolt', LINE = 'pow.arcane.spellbreak';
  it('scr.arcane.t3.scroll-of-spell-siphon (4551): an Arcane Spell of Tier 2 or lower that you know, without its AP', () => {
    for (const p of [FIREBALL, LINE, JOLT]) power(p, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] });
    const siphon = kit('siphon', undefined, { op: 'cast', with: "e('trad') == 'arcane' && e('tier') <= 2", ap: 0 }, { op: 'thp', to: 'self', n: 2, if: "n('cast')" });
    const t = put(['A...B'], { A: mage([BOLT, FIREBALL, SMITE, 'pow.arcane.meteor'], { rules: [siphon] }), B: foe() }).start('A').say('Fireball').dice([20, 15], [6, 3]).act(go('siphon'));
    expect(t.asked[0].options.map((o) => o.label)).toEqual(['Arcane Bolt', 'Fireball']);
    // Fireball prints 2 AP and 5 NRG.
    expect([t.u('A').ap, t.u('A').nrg, t.u('B').hp, t.u('A').thp]).toEqual([9, 9 - 5, 57, 2]);
    // With 4 NRG left there is only the Bolt, which needs no question, and its target is the one enemy.
    t.dice([20, 2]).act(go('siphon'));
    expect([t.u('A').nrg, t.u('A').thp, result(t).ok]).toEqual([3, 2, false]);
    const none = put(['A...B'], { A: mage([SMITE], { rules: [siphon] }), B: foe() }).start('A').act(go('siphon'));
    expect(none.evs('cast')).toEqual([]);
  });
  it('pot.t5.potion-of-recall (4291): one free attack or one [1 AP] Power, or neither', () => {
    const recall = kit('recall', undefined, { op: 'choose', title: 'Recall', opts: [{ id: 'hit', label: 'Attack', do: [{ op: 'attack', who: 'self', at: 'choose', may: true }] }, { id: 'spell', label: 'A Power', do: [{ op: 'cast', with: "e('ap') == 1", ap: 0, may: true }] }] });
    const who = { A: mage([BOLT, DART], { rules: [recall] }), B: foe() };
    const t = put(['A...B'], who).start('A').say('A Power', 'Arcane Dart').dice([20, 15], [6, 3]).act(go('recall'));
    expect([t.u('A').ap, t.u('B').hp, t.asked.find((q) => q.title.includes('which Power'))!.options.map((o) => o.id)]).toEqual([9, 57, [`${DART}|-1`, 'no']]);
    expect(put(['A...B'], who).start('A').say('A Power', 'no').act(go('recall')).evs('cast')).toEqual([]);
  });
  it('tal.sorcerer.searing-blood (3157): on Blood Price, for its own NRG, with 3 more damage, and never by itself', () => {
    power(CHAOS, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] });
    const searing = rule('searing-blood', { reacts: [{ id: 'cast', name: 'Searing Blood', on: 'blood', cost: { ap: 1 }, if: "!atk.tag('searing')", do: [{ op: 'cast', with: "e('trad') == 'sorcery' && e('tier') <= 1", ap: 0, tag: 'searing', mods: [{ q: 'dmg', v: 3, if: 'atk.damaging' }] }] }] });
    const t = put(['A...B'], { A: mage([CHAOS, JOLT], { rules: [searing], hp: 20 }), B: foe() }).start('A').say('Searing Blood', 'Crackling Jolt');
    // Chaos Bolt fails (Blood Price 1), then the Jolt for 2 NRG fails as well, and its Blood Price asks nothing.
    t.dice([20, 5], [20, 5], [6, 2], [6, 4]).act(`power:${CHAOS}`, 'B');
    expect(t.evs('cast').map((e) => [e.ent, e.ap, e.nrg])).toEqual([[CHAOS, 2, 1], [JOLT, 0, 2]]);
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').hp]).toEqual([9 - 2 - 1, 9 - 1 - 2, 20 - 2]);
    // The Jolt does 2 + 3, and the Bolt that called for it no more than its 4.
    expect(60 - t.u('B').hp).toBe(2 + 3 + 4);
    expect(t.asked.filter((q) => q.point === 'react' && q.options.some((o) => o.label === 'Searing Blood')).length).toBe(1);
  });
  it('a misspelt key is refused', () => {
    expect(bad(() => kit('typo', undefined, { op: 'cast', free: true }))).toContain('free');
  });
});

/* ------------------------------------------------------- ending effects */

describe('op dispel: ongoing effects by class (consumables.6, gear.20, powers-1.21, powers-2.32)', () => {
  /** Rules of a Power, a potion, a scroll, an item, an ability, and a poison: 2 AV each, but the poison takes 1 Speed. */
  const made = (ent: string, name: string, spec: RuleSpec = { mods: [{ q: 'av', v: 2 }] }): string => { const id = `${ent}#voc-casting.${name.toLowerCase().replaceAll(' ', '-')}`; C.addRule(id, ent, { name, ...spec }); return id; };
  let WARD = '', WARD2 = '', BRACE = '', SKIN = '', RING = '', ROAR = '', VENOM = '', HEX = '', SAP = '';
  beforeAll(() => {
    WARD = made('pow.arcane.arcane-ward', 'Arcane Ward'); WARD2 = made('pow.arcane.arcane-ward', 'Arcane Ward Edge', { mods: [{ q: 'check', v: 1 }] }); BRACE = made('pow.divine.divine-guard', 'Divine Guard');
    SKIN = made('pot.t2.potion-of-stoneskin', 'Stoneskin'); RING = made('itm.ring-of-shielding', 'Ring'); ROAR = made('tal.fighter.rally', 'Rally'); VENOM = made('psn.t1.sable-mucus', 'Sable Mucus', { mods: [{ q: 'speed', v: -1 }] });
    HEX = made('mon.hag', 'Hex', { mods: [{ q: 'check', v: -1 }], tags: ['curse'] }); SAP = made('pow.psychic.lull', 'Lull', { mods: [{ q: 'speed', v: -2 }] });
  });
  const names = (t: Table, who: string): string[] => t.u(who).rules.map((r) => C.rules.get(r.r)!.name).filter((n) => /Ward|Guard|Stoneskin|Ring|Rally|Mucus|Hex|Lull/.test(n)).sort();
  const zone = (t: Table, ent: string, q: [number, number][], by = 'B'): Table => t.run((g) => { g.push('prog', { c: { ...ctx({ self: t.id(by), own: t.id(by), ent }), names: { cells: q.map((x) => t.sq(...x)), point: t.sq(...q[0]) } }, ps: [{ p: `${ID}lay.do`, i: 0 }] }); });
  beforeAll(() => { C.addProg(`${ID}lay.do`, ID + 'lay', [{ op: 'zone', at: 'area', rule: { name: 'Haze', mods: [{ q: 'check', v: -1 }] }, until: 'roundEnd', name: 'Haze' }] as Op[]); });

  it('pow.arcane.null-lance (5898): one ongoing Power effect on the target, whole, and only one of a Power', () => {
    const lance = kit('null-lance', FOE, { op: 'dispel', of: 'power scroll', to: 'tgt' });
    const t = put(['AB.C'], { A: hero({ rules: [lance] }), B: foe(), C: foe() }).start('A');
    for (const r of [WARD, WARD2]) give(t, 'B', r, undefined, 'B', 71);
    for (const r of [SKIN, RING]) give(t, 'B', r); give(t, 'C', WARD);
    // Both rules of the one Power are one effect, and there is nothing to ask.
    t.act(go('null-lance'), 'B');
    expect([names(t, 'B'), names(t, 'C'), t.asked.length]).toEqual([['Ring', 'Stoneskin'], ['Arcane Ward'], 0]);
    // "If any": nothing more happens. A passive benefit has no end that it waits for.
    t.act(go('null-lance'), 'B');
    expect(names(t, 'B')).toEqual(['Ring', 'Stoneskin']);
    const worn = put(['AB'], { A: hero({ rules: [lance] }), B: foe({ rules: [WARD] }) }).start('A').act(go('null-lance'), 'B');
    expect(names(worn, 'B')).toEqual(['Arcane Ward']);
  });
  it('pow.arcane.dispel (5675): one, or two with Empower, within 20" and in LOS, zones and walls included', () => {
    power('pow.arcane.dispel', { if: "ongoing('power scroll', 20, true) > 0", target: [], do: [{ op: 'dispel', of: 'power scroll', within: 20, los: true, n: "max(1, n('two'))" }], emp: [{ nrg: 1, set: { two: 2 } }] });
    const P = 'power:pow.arcane.dispel';
    const base = (): Table => put(['A.B..#C'], { A: mage(['pow.arcane.dispel']), B: foe(), C: foe() }).start('A');
    expect(base().no(P)).toBe('Its conditions are not met.');
    // Not through a wall, and no potion.
    expect(give(give(base(), 'C', WARD), 'B', SKIN).no(P)).toBe('Its conditions are not met.');
    const t = zone(give(give(give(base(), 'B', WARD), 'B', BRACE), 'C', WARD), 'pow.arcane.fog', [[3, 0], [4, 0]]).say('Haze').dice([20, 15]).act(P);
    expect(t.asked[0].options.map((o) => o.label)).toEqual(['Arcane Ward: B', 'Divine Guard: B', 'Haze']);
    expect([t.s.zones.length, names(t, 'B')]).toEqual([0, ['Arcane Ward', 'Divine Guard']]);
    t.dice([20, 15]).act(P, { opts: ['emp:0'] });
    expect([names(t, 'B'), names(t, 'C')]).toEqual([[], ['Arcane Ward']]);
  });
  it('pow.psychic.astral-sever (7521) and scr.arcane.t2.scroll-of-dispel-magic (4524): what affects the target, and special items', () => {
    const sever = kit('astral-sever', FOE, { op: 'dispel', of: 'power item', to: 'tgt', zones: true });
    const t = zone(put(['A.B..C'], { A: hero({ rules: [sever] }), B: foe(), C: foe() }).start('A'), 'pow.arcane.fog', [[2, 0]]);
    t.act(go('astral-sever'), 'C');
    expect(t.s.zones.length).toBe(1);
    t.act(go('astral-sever'), 'B');
    expect(t.s.zones.length).toBe(0);
    give(give(t, 'B', RING), 'B', SKIN).act(go('astral-sever'), 'B');
    expect(names(t, 'B')).toEqual(['Stoneskin']);
  });
  it('itm.lantern-of-ultimate-nullification (4856): an effect within 18", then Hidden and Invisible within 8"', () => {
    const lantern = kit('lantern', undefined, { op: 'dispel', of: 'power item', within: 18 }, { op: 'uncond', to: 'enemies(self, 8)', c: ['hidden', 'invisible'] });
    const t = put(['A.B...........C'], { A: hero({ rules: [lantern] }), B: foe({ cond: { invisible: 1 } }), C: foe({ cond: { invisible: 1 } }) }).start('A');
    give(t, 'C', WARD).act(go('lantern'));
    expect([names(t, 'C'), t.u('B').cond.length, t.u('C').cond.length]).toEqual([[], 0, 1]);
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'invisible', { by: -1 }); });
    expect(t.u('B').cond.length).toBe(0);
  });
  it('psn.t3.hexblood-distillate (4393) and psn.t4.moonwell-corruption (4421): what grants a bonus, one or all', () => {
    const of = 'power potion scroll ability item', one = kit('hexblood', FOE, { op: 'dispel', of, bonus: true, to: 'tgt' }), all = kit('moonwell', FOE, { op: 'dispel', of, bonus: true, to: 'tgt', all: true });
    const t = put(['AB'], { A: hero({ rules: [one, all] }), B: foe({ cond: { invisible: 1 } }) }).start('A').say('Rally');
    give(give(give(give(t, 'B', SAP, undefined, 'A'), 'B', WARD), 'B', SKIN), 'B', ROAR).act(go('hexblood'), 'B');
    expect([t.asked.length, names(t, 'B')]).toEqual([1, ['Arcane Ward', 'Lull', 'Stoneskin']]);
    t.act(go('moonwell'), 'B');
    // Lull holds them back, and a condition is not ended.
    expect([names(t, 'B'), t.u('B').cond.length]).toEqual([['Lull'], 1]);
  });
  it('pot.t1.antitoxin (4190): all poison effects, the condition and those that a poison gave included', () => {
    const antitoxin = kit('antitoxin', undefined, { op: 'dispel', of: 'poison', to: 'self', all: true });
    const t = put(['AB'], { A: hero({ rules: [antitoxin], cond: { poisoned: 4 } }), B: foe() }).start('A');
    t.run((g) => { addCond(g, g.s.units[0], 'weakened', { by: 1, ent: 'psn.t1.sable-mucus' }); addCond(g, g.s.units[0], 'slowed', { by: 1, ent: 'pow.arcane.ice-ray' }); });
    give(give(t, 'A', VENOM, undefined, 'B'), 'A', SAP, undefined, 'B').act(go('antitoxin'));
    expect([names(t, 'A'), t.u('A').cond.map((c) => c.c)]).toEqual([['Lull'], ['slowed']]);
  });
  it('pot.t5.potion-of-remove-curse (4292) and scr.divine.t2.scroll-of-dispel-evil-and-good (4595)', () => {
    const all = kit('remove-curse', ANY, { op: 'dispel', of: 'curse cursed', to: 'tgt', all: true });
    const evil = kit('dispel-evil', undefined, { op: 'dispel', of: 'curse control cursed', within: 10 }, { op: 'uncond', to: 'any(self, 10)', c: 'frightened', of: 'by.undead && dist(self, by) <= 10' });
    const who = { A: hero({ rules: [all, evil] }), C: hero({ cond: { cursed: 1 } }), D: hero(), B: foe(), Z: { m: 'mon.skeleton-warrior', side: 1 as const } };
    const t = put(['AC.D.B..Z'], who).start('A');
    give(give(t, 'C', HEX, undefined, 'B'), 'C', SAP, undefined, 'B').act(go('remove-curse'), 'C');
    expect([names(t, 'C'), t.u('C').cond.length]).toEqual([['Lull'], 0]);
    t.run((g) => { for (const [x, by] of [['C', 'B'], ['D', 'Z']] as const) addCond(g, g.s.units[t.id(x)], 'frightened', { by: t.id(by), of: t.id(by) }); addCond(g, g.s.units[t.id('D')], 'cursed', { by: t.id('B') }); });
    give(t, 'C', HEX, undefined, 'B').say('Cursed').act(go('dispel-evil'));
    expect(t.asked.at(-1)!.options.map((o) => o.label)).toEqual(['Hex: C', 'Cursed: D']);
    // Only the fear of the Undead goes, and one of the two curses.
    expect([t.u('C').cond.map((c) => c.c), t.u('D').cond, names(t, 'C')]).toEqual([['frightened'], [], ['Hex', 'Lull']]);
  });
  it('psn.t5.oblivion-sap (4447) and scr.divine.t2.scroll-of-zone-of-truth (4594): Summons, forms, and disguises', () => {
    const beast = made('pow.druidic.wild-form', 'Hex form', { mods: [{ q: 'av', v: 1 }], tags: ['form'] }), mask = made('pot.t2.mask', 'Hex mask', { tags: ['disguise'] });
    const sap = kit('oblivion', FOE, { op: 'dispel', of: 'summon form', to: 'tgt' }), truth = kit('truth', [{ t: 'area', shape: { rect: [10, 10] }, range: 6 }], { op: 'dispel', of: 'disguise', to: 'area', all: true });
    const t = put(['A.B..#...S'], { A: hero({ rules: [sap, truth] }), B: foe(), S: { m: 'mon.summon.cinder-imp', side: 1 } }).start('A');
    t.set((s) => { const x = s.units[t.id('S')]; x.kind = 'summon'; (x.x ??= {}).own = t.id('B'); });
    give(give(t, 'B', beast), 'B', mask).say('Hex form').act(go('oblivion'), 'B');
    expect(t.asked[0].options.length).toBe(2);
    expect([names(t, 'B'), t.u('S').at]).toEqual([['Hex mask'], 'in']);
    t.act(go('oblivion'), 'B');
    expect(t.u('S').at).toBe('gone');
    t.act(go('truth'), { at: [3, 0] });
    expect(names(t, 'B')).toEqual([]);
  });
  it('a misspelt class is refused, and so is a dispel without a place', () => {
    expect(bad(() => kit('typo', undefined, { op: 'dispel', of: 'powers', within: 3 }))).toContain('powers');
    expect(bad(() => kit('nowhere', undefined, { op: 'dispel', of: 'power' }))).toContain('within');
  });
});

/* ------------------------------------------------------------- earmarked AP */

describe('AP that must be spent (consumables.21)', () => {
  const pool = (t: Table, who = 'A'): number => t.u(who).ap;
  it('pot.t4.potion-of-rage (4276): +1 AP, spent first, and what is left ends with the activation', () => {
    const rage = kit('rage', undefined, { op: 'ap', to: 'self', n: 1, until: 'curActEnd' });
    const t = put(['A...B'], { A: hero({ rules: [rage], ap: 3 }), B: foe() }).start('A').act(go('rage'));
    expect(pool(t)).toBe(4);
    // The Shift takes the new one, so that the three of before are left.
    t.act('shift', [1, 0]).end();
    expect(pool(t)).toBe(3);
    const u = put(['A...B'], { A: hero({ rules: [rage], ap: 3 }), B: foe() }).start('A').act('shift', [1, 0]).act(go('rage'));
    expect(pool(u)).toBe(3);
    u.end();
    expect(pool(u)).toBe(2);
    // It is no loss to be protected from, and somebody else's AP are not touched.
    const v = put(['A...B'], { A: hero({ rules: [rage, mods('sworn', { q: 'noLose', v: 'ap' })], ap: 3 }), B: foe({ ap: 3 }) }).start('A').act('shift', [1, 0]).act(go('rage')).end();
    expect([pool(v), pool(v, 'B')]).toEqual([2, 3]);
  });
  it('scr.arcane.t3.scroll-of-time-stop (4539): 2 AP for Move, Shift, Interact, Hide, Spot, or Attack alone, and no other scroll', () => {
    power('scr.arcane.t1.scroll-of-arcane-bolt', { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const stop = kit('time-stop', undefined, { op: 'ap', to: 'self', n: 2, until: 'curActEnd', for: 'move shift interact hide spot attack' }, { op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Time Stop', mods: [{ q: 'noUse', v: 'scroll' }] } });
    const t = put(['AB'], { A: mage([BOLT], { rules: [stop], ap: 1, rec: { powers: [BOLT], items: [{ e: 'wpn.longsword', q: 1 }, { e: 'scr.arcane.t1.scroll-of-arcane-bolt', q: 1 }, { e: 'pot.t1.potion-of-healing', q: 1 }] } }), B: foe({ ap: 9 }) }).start('A').act(go('time-stop'));
    const why = (id: string): string | undefined => { const l = legal.actions(t.s, 0), b = l.find((y) => y.id === id); if (!b) throw new Error(id + ': ' + l.map((y) => y.id).join(' ')); return b.no; };
    expect(pool(t)).toBe(3);
    // One AP is free for anything: a 2 AP Power is too much for it, and Wait is not.
    expect([why(`power:${BOLT}`), why('wait'), why('nat:wpn.unarmed-combat'), why('item:1')]).toEqual(['Needs 2 AP.', undefined, undefined, 'Time Stop prevents that.']);
    expect(t.no(`power:${BOLT}`, 'B')).toBe('Needs 2 AP.');
    t.act('wait');
    expect([pool(t), why('wait'), why('hide') === 'Needs 1 AP.', t.s.active]).toEqual([2, 'Needs 1 AP.', false, 0]);
    t.act('nat:wpn.unarmed-combat', 'B');
    expect(pool(t)).toBe(1);
    // It pays for no Reaction, and it is gone afterwards.
    expect([freeAp(t.u('A')), freeAp(t.u('A'), 'react'), freeAp(t.u('A'), 'move')]).toEqual([1, 0, 1]);
    t.end();
    expect([pool(t), t.u('A').purse]).toEqual([0, undefined]);
  });
  it('pow.arcane.time-break (5803): 2 AP now, 1 AP less at the start of the next activation, once per round', () => {
    const TB = 'pow.arcane.time-break';
    power(TB, { target: [], limit: 'round', do: [{ op: 'ap', to: 'self', n: 2, until: 'curActEnd' }, { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Time Break', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } }] });
    const t = put(['A...B'], { A: mage([TB], { ap: 2 }), B: foe() }).start('A').dice([20, 15]).act(`power:${TB}`);
    expect([pool(t), t.no(`power:${TB}`)]).toEqual([3, 'Already used this round.']);
    t.free().act('wait').act('wait').end();
    expect(pool(t)).toBe(1);
    t.round();
    const full = pool(t);
    t.start('A');
    expect([full - pool(t), t.no(`power:${TB}`)]).toEqual([1, null]);
  });
  it('a misspelt kind is refused, and so is a purse of NRG', () => {
    expect(bad(() => kit('typo', undefined, { op: 'ap', to: 'self', n: 1, until: 'curActEnd', for: 'moves' }))).toContain('moves');
    expect(bad(() => kit('nrg', undefined, { op: 'nrg', to: 'self', n: 1, until: 'curActEnd' }))).toContain('nrg');
  });
});

/* ------------------------------------------------ several effects in one use */

describe('separate effects of one Power (consumables.40)', () => {
  const S = 'pow.arcane.arcane-salvo', one: TargetSpec = { t: 'unit', who: 'any', range: 24 };
  const salvo = (own = true): string => power(S, { target: [one, one, one], do: [{ op: 'each', of: 't0 + t1 + t2', ...(own ? { own: true } : {}), do: [{ op: 'damage', to: 'tgt', roll: '1d4 + 1', type: 'arcane' }] }] });
  const d4 = (...n: number[]): [number, number][] => n.map((x) => [4, x]);
  const at = (t: Table, k: string): number[] => t.ev.map((e, i) => (e.t === k ? i : -1)).filter((i) => i >= 0);
  const PASS: [number, number] = [20, 15];
  it('scr.arcane.t1.scroll-of-arcane-salvo (4487): three rolls, in the order of the declaration, each mitigated by itself', () => {
    salvo();
    const t = put(['A...B', '....C'], { A: mage([S]), B: foe({ rules: [mods('hide', { q: 'reduce', v: 1 })] }), C: foe() }).start('A').dice(PASS, ...d4(2, 3, 2)).act(`power:${S}`, 'B', 'C', 'B');
    // B: 3 - 1 and 3 - 1. C: 4.
    expect([t.left, 60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([0, 4, 4]);
    expect(t.evs('damage').map((e) => e.u)).toEqual([t.id('B'), t.id('C'), t.id('B')]);
    // The Power itself is one: one Casting Check, and its cost once.
    expect([t.evs('cast').length, t.u('A').ap, t.u('A').nrg, t.s.srcs.length]).toEqual([1, 7, 7, 0]);
  });
  it('4487: each roll is one effect for Reactions, and all of them are declared before the first damage die', () => {
    salvo();
    const go3 = (...say: string[]): Table => put(['A...B'], { A: mage([S]), B: foe({ ap: 3 }) }).start('A').say(...say).dice(PASS, ...d4(2), [20, 12], ...d4(3, 2)).act(`power:${S}`, 'B', 'B', 'B');
    const t = go3('react.dodge');
    // The first is Dodged, and the other two hit: 4 + 3.
    expect([t.left, 60 - t.u('B').hp, t.u('B').ap]).toEqual([0, 7, 2]);
    expect(t.asked.filter((q) => q.point === 'react').length).toBe(3);
    expect(Math.max(...at(t, 'react'))).toBeLessThan(at(t, 'damage.roll')[0]);
    const u = put(['A...B'], { A: mage([S]), B: foe({ ap: 3 }) }).start('A').say('react.dodge', 'react.dodge', 'react.dodge').dice(PASS, ...d4(2), [20, 12], ...d4(3), [20, 2], ...d4(2), [20, 12]).act(`power:${S}`, 'B', 'B', 'B');
    expect([60 - u.u('B').hp, u.u('B').ap]).toEqual([4, 0]);
    // Without `own` it stays one effect: one question, and one Dodge covers everything.
    salvo(false);
    const v = put(['A...B'], { A: mage([S]), B: foe({ ap: 3 }) }).start('A').say('react.dodge').dice(PASS, [20, 12], ...d4(2, 3, 2)).act(`power:${S}`, 'B', 'B', 'B');
    expect([60 - v.u('B').hp, v.u('B').ap, v.asked.filter((q) => q.point === 'react').length]).toEqual([0, 2, 1]);
  });
  it('1439: a Reaction to the whole use resolves once, protects from one pool, and takes the place of any other', () => {
    salvo();
    const ward = rule('mental-shield', { reacts: [{ id: 'r', name: 'Mental Shield', on: 'declare', cost: { ap: 1 }, protects: 'self', effect: { k: 'reduce', roll: '6' } }] });
    const t = put(['A...B', '....C'], { A: mage([S]), B: foe({ ap: 3, rules: [ward] }), C: foe({ ap: 3 }) }).start('A').say('mental-shield').dice(PASS, ...d4(3, 2, 3)).act(`power:${S}`, 'B', 'C', 'B');
    // 4 of the 6 go to the first, 2 are left for the third: 4 - 2 = 2.
    expect([t.left, 60 - t.u('B').hp, 60 - t.u('C').hp, t.u('B').ap]).toEqual([0, 2, 3, 2]);
    expect(t.asked.filter((q) => q.point === 'react').map((q) => q.u)).toEqual([t.id('B'), t.id('C')]);
  });
  it('4.5 (1439): a target that is no longer legal is skipped, and its die is not rolled', () => {
    salvo();
    const t = put(['A...B', '....C'], { A: mage([S]), B: { m: 'mon.skeleton-warrior' }, C: foe() }).set((s) => { s.units[1].hp = 2; }).start('A').dice(PASS, ...d4(3, 2)).act(`power:${S}`, 'B', 'B', 'C');
    expect([t.left, t.u('B').at === 'in', 60 - t.u('C').hp]).toEqual([0, false, 3]);
  });
  it('4487: Luck rerolls one of the rolls, and a Critical Cast adds its die to the first', () => {
    salvo();
    const rerolls = (own: boolean): number => {
      salvo(own);
      const t = put(['A...B'], { A: mage([S], { luck: 5, rec: { powers: [S], luckMax: 5 } }), B: foe() }).start('A').set((x) => { x.units[0].luck = 5; });
      t.stop = true;
      t.dice(PASS, ...d4(2, 3, 2, 3, 2, 3, 2, 3)).act(`power:${S}`, 'B', 'B', 'B');
      let n = 0;
      for (let i = 0; i < 20 && t.ask?.point !== 'act'; i++) if (t.ask!.point !== 'luck' || t.ask!.ctx.k === 'check') t.answer('no'); else { n++; t.answer(t.ask!.options[0].id); }
      return n;
    };
    expect([rerolls(true), rerolls(false)]).toEqual([3, 1]);
    salvo();
    const c = put(['A...B'], { A: mage([S]), B: foe() }).start('A').dice([20, 20], ...d4(2, 3, 3, 2)).act(`power:${S}`, 'B', 'B', 'B');
    expect([c.left, 60 - c.u('B').hp]).toEqual([0, 2 + 3 + 3 + 2 + 3]);
  });
  it('pow.arcane.arcane-salvo (5517): the points of INT are shared out, and Empower adds a fourth', () => {
    power(S, { target: [one, one, one], do: [{ op: 'each', of: 't0 + t1 + t2 + t3', own: true, share: 'self.INT', do: [{ op: 'damage', to: 'tgt', roll: "1d4 + 2 + n('share')", type: 'arcane' }] }], emp: [{ nrg: 1, target: [one, one, one, one] }] });
    const A = mage([S], { plain: [0, 0, 2, 0] });
    const t = put(['A...B', '....C'], { A, B: foe(), C: foe() }).start('A').say('B +0, C +2, B +0').dice(PASS, ...d4(2, 2, 2)).act(`power:${S}`, 'B', 'C', 'B');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([8, 6]);
    const e = put(['A...B', '....C'], { A, B: foe(), C: foe() }).start('A').dice(PASS, ...d4(2, 2, 2, 2)).act(`power:${S}`, 'B', 'C', 'B', 'C', { opts: ['emp:0'] });
    expect([e.left, 120 - e.u('B').hp - e.u('C').hp, e.u('A').nrg]).toEqual([0, 4 * 4 + 2, 6]);
    // An INT of -1 takes one point from one of them, and gives nothing to another.
    const w = put(['A...B'], { A: mage([S], { plain: [0, 0, -1, 0] }), B: foe() }).start('A').dice(PASS, ...d4(2, 2, 2)).act(`power:${S}`, 'B', 'B', 'B');
    expect(60 - w.u('B').hp).toBe(11);
  });
  it('the forecast counts every roll', () => {
    salvo();
    const t = put(['A...B', '....C'], { A: mage([S]), B: foe({ ap: 3 }), C: foe() }).start('A'), p = preview(t.s, t.id('A'), t.decl(`power:${S}`, ['B', 'C', 'B']));
    const avg = (id: number): number => Math.round(p.odds.find((o) => o.u === id)!.avg / p.odds.find((o) => o.u === t.id('C'))!.avg);
    expect([avg(t.id('B')), p.reactions.some((r) => r.name === 'Dodge')]).toEqual([2, true]);
  });
  it('points without separate effects are refused', () => {
    expect(bad(() => kit('typo', FOE, { op: 'each', of: 'targets', share: 2, do: [] }))).toContain('share');
  });
});

/* ------------------------------------------------- where a rule comes from */

describe('weather, thirst, cold, and fatigue, and who ignores them (gear.12)', () => {
  /** A Weather by its id, or a rule of the scenario. */
  const world = (t: Table, r: string): Table => t.set((s) => { s.global.push({ r, id: 900 + s.global.length, own: -1, ...(r.startsWith('wea.') ? { wx: 1 } : {}) } as never); });
  const law = (id: string, spec: RuleSpec): string => { C.addRule(id, id, { name: id, ...spec }); return id; };
  const each = (...ops: unknown[]): RuleSpec['on'] => [{ at: 'actEnd', who: 'any', do: ops as Op[] }];
  const lost = (t: Table, who = 'A'): number => 20 - t.u(who).hp;
  const turn = (r: string, own: string[]): Table => world(put(['A...B'], { A: hero({ hp: 20, rules: own }), B: foe() }), r).start('A').end();
  let blizzard = '', sun = '', cold = '', fever = '', wind = '', rain = '';
  beforeAll(() => {
    blizzard = law('wea.voc.blizzard', { tags: ['cold', 'ice'], on: each({ op: 'damage', to: 'self', roll: '1', type: 'ice' }) });
    sun = law('wea.voc.sun', { tags: ['heat', 'thirst'], on: each({ op: 'lose', to: 'self', roll: '1' }) });
    cold = law('scn.voc.cold', { tags: ['climate', 'cold'], on: each({ op: 'damage', to: 'self', roll: '1', type: 'ice' }) });
    fever = law('scn.voc.fever', { tags: ['climate', 'fatigue'], mods: [{ q: 'speed', v: -2 }], on: each({ op: 'ap', to: 'self', n: -1 }, { op: 'lose', to: 'self', roll: '1' }) });
    wind = law('wea.voc.wind', { mods: [{ q: 'speed', v: -1 }, { q: 'checkDis', type: 'STR' }], on: each({ op: 'lose', to: 'self', roll: '1' }) });
    rain = law('wea.voc.rain', { mods: [{ q: 'dmgDis', if: 'atk.attack' }, { q: 'speed', v: -1 }] });
  });
  it('itm.amulet-of-perfect-endurance (4864): the weather and the fatigue of a scenario do nothing, and any other rule of it does', () => {
    const amulet = mods('amulet', { q: 'noWeather' }), trap = law('scn.voc.trap', { mods: [{ q: 'speed', v: -2 }], on: each({ op: 'lose', to: 'self', roll: '3' }) });
    expect([blizzard, sun, cold, fever, wind].map((r) => lost(turn(r, [amulet])))).toEqual([0, 0, 0, 0, 0]);
    expect([blizzard, sun, cold, fever, wind, trap].map((r) => lost(turn(r, [])))).toEqual([1, 1, 1, 1, 1, 3]);
    expect(lost(turn(trap, [amulet]))).toBe(3);
    const pace = (r: string, own: string[]): number => { const t = world(put(['A...B'], { A: hero({ rules: own }), B: foe() }), r); return speedOf(t.s, t.u('A'), 'walk') / 2; };
    const free = pace(sun, []);
    expect([pace(fever, []), pace(fever, [amulet]), pace(trap, [amulet])]).toEqual([free - 2, free, free - 2]);
  });
  it('gear.waterskin (4664): only what a Waterskin negates, for the rest of the adventure', () => {
    const skin = kit('waterskin', undefined, { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] } });
    const drink = (r: string): number => lost(world(put(['A...B'], { A: hero({ hp: 20, rules: [skin] }), B: foe() }), r).start('A').act(go('waterskin')).end().round().start('A').end());
    expect([drink(sun), drink(blizzard), drink(cold)]).toEqual([0, 2, 2]);
  });
  it('gear.arctic-gear (4665): Immune to 1 ice damage of a cold climate, not to more, nor to an attack or a Power', () => {
    const gear = mods('arctic-gear', { q: 'immune', v: 'ice', if: "atk.weather && atk.tag('cold') && atk.total <= 1" });
    const hard = law('scn.voc.hard', { tags: ['climate', 'cold'], on: each({ op: 'damage', to: 'self', roll: '2', type: 'ice' }) }), trap = law('scn.voc.icy', { on: each({ op: 'damage', to: 'self', roll: '1', type: 'ice' }) });
    expect([blizzard, cold, hard, trap].map((r) => lost(turn(r, [gear])))).toEqual([0, 0, 2, 1]);
    power(BOLT, { target: FOE, do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'ice' }] });
    const t = put(['A...B'], { A: mage([BOLT]), B: foe({ rules: [gear] }) }).start('A').dice([20, 15]).act(`power:${BOLT}`, 'B');
    expect(60 - t.u('B').hp).toBe(1);
  });
  it('itm.anklet-of-true-freedom (4859) and itm.lenses-of-apex-mastery (4860): a part of the weather alone', () => {
    const anklet = mods('anklet', { q: 'noWeather', type: 'speed' }), lenses = mods('lenses', { q: 'noWeather', type: 'aim' });
    const t = (r: string, own: string[]): Table => world(put(['AB'], { A: hero({ hp: 20, rules: own }), B: foe() }), r);
    const pace = (x: Table): number => speedOf(x.s, x.u('A'), 'walk') / 2, free = pace(t(sun, []));
    expect([pace(t(wind, [])), pace(t(wind, [anklet])), pace(t(wind, [lenses]))]).toEqual([free - 1, free, free - 1]);
    // It does not prevent the other effects.
    expect([lost(turn(wind, [anklet])), lost(turn(wind, [lenses]))]).toEqual([1, 1]);
    const dis = (own: string[]): unknown => { const x = t(rain, own).start('A').free().act('attack:0', 'B'); return (x.evs('damage.roll')[0].dis as string[]).length; };
    expect([dis([]), dis([lenses]), dis([anklet])]).toEqual([1, 0, 1]);
  });
  it('misspelt words are refused', () => {
    expect(bad(() => mods('typo-1', { q: 'noWeather', v: 'thirsty' }))).toContain('thirsty');
    expect(bad(() => mods('typo-2', { q: 'noWeather', type: 'sight' }))).toContain('sight');
    expect(bad(() => rule('typo-3', { tags: ['climat' as never] }))).toContain('climat');
  });
});
