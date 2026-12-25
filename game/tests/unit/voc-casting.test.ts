// Casting by a rule, dispelling, ending effects by class, earmarked AP, protection against loss of AP, Summons printed in scrolls, and hooks around them.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { conclude } from '../../src/engine/battle.ts';
import { ability } from '../../src/engine/query.ts';
import { attach, loseAp } from '../../src/engine/unit.ts';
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
    // Once each adventure.
    find(t, 'A', HEAL);
    expect(pack(t)).toEqual([`${SWIFT} 1`]);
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
