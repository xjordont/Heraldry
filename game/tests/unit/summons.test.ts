// The Summons (2.5.1, 8.2). Expected values were worked out by hand from the manuscript; numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { speed } from '../../src/engine/unit.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.summons-test.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const hurt = (name: string, roll: string, type: string): string => rule(name, { acts: [{ id: 'go', name, cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 't0', roll, type } as Op] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;

const sm = (k: string): string => `mon.summon.${k}`;
const nat = (k: string, a: string): string => `nat:mon.summon.${k}.${a}`;
const OK: [number, number] = [20, 15];
/** A Power for each stat block, which does nothing but make the Summon within 6". The Powers themselves belong to other batches. */
const POWER: Record<string, string> = {
  'cinder-imp': 'pow.sorcery.summon-cinder-imp', 'rift-hound': 'pow.sorcery.summon-rift-hound', 'void-djinn': 'pow.sorcery.summon-void-djinn', sprite: 'pow.druidic.summon-sprite',
  'burrow-badger': 'pow.druidic.summon-burrow-badger', 'dire-wolf': 'pow.druidic.summon-dire-wolf', 'great-hawk': 'pow.druidic.summon-great-hawk', thornwight: 'pow.druidic.summon-thornwight',
  'bear-guardian': 'pow.druidic.summon-bear-guardian', treant: 'pow.druidic.summon-treant', 'carrion-hound': 'pow.druidic.summon-carrion-hounds',
};

beforeAll(async () => {
  await ready('summons');
  for (const [k, id] of Object.entries(POWER)) {
    C.powers.delete(id);
    C.addPower(id, { id, target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: sm(k), at: 't0', range: 6, ...(k === 'carrion-hound' ? { n: 2 } : {}) }] });
  }
});

/** A caster with INT 2 and SPI 3 who knows all of the Powers above. */
const caster = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 3], ap: 9, nrg: 40, lvl: 9, ...x, rules: [rule('full', { mods: [{ q: 'nrgMax', v: 40 }] }), ...(x.rules ?? [])], rec: { powers: Object.values(POWER), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const summons = (t: Table, k?: string) => t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in' && (!k || u.key === sm(k)));
const cast = (t: Table, k: string, at: [number, number]): Table => t.dice(OK).act(`power:${POWER[k]}`, at).free();
/** A casts, and ends their activation: the Summon's activation is next. */
const field = (k: string, rows: string[], who: Record<string, Who>, at: [number, number] = [1, 0]): Table => {
  const t = cast(put(rows, who).start('A'), k, at);
  t.stop = true;
  t.end();
  // Of two Summons of one Power, the controller says which goes first.
  if (t.ask?.point === 'activate') t.answer(t.ask.options[0].id);
  t.stop = false;
  expect(t.u(t.s.active).key).toBe(sm(k));
  return t;
};
const dodges = (t: Table): number => t.asked.filter((q) => q.point === 'react' && q.options.some((o) => o.id.includes('react.dodge'))).length;
const warded = (type: string): string => rule(`ward-${type}`, { mods: [{ q: 'immune', v: type }] });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const noReact = (t: Table, who: string): boolean => flag(t.s, 'noReact', t.id(who));

/* ================================================= the Summon Power Standard */

describe('the Summon Power Standard (5340)', () => {
  it("rule.8-2.summon-power-standard (5340): the Summon takes one activation right after the caster's, with 2 AP", () => {
    const t = cast(put(['A......B'], { A: caster(), B: foe() }).start('A'), 'cinder-imp', [1, 0]);
    const imp = summons(t)[0];
    expect([t.s.active, imp.ap, imp.apMax, imp.side]).toEqual([t.id('A'), 2, 2, 0]);
    t.end();
    expect(t.s.active).toBe(imp.id);
    t.end();
    // That was its only activation this round.
    expect([t.u(imp.id).acted, t.s.active === imp.id]).toEqual([true, false]);
  });
  it("rule.8-2.summon-power-standard (5340): placed in an unoccupied space, in LOS, within the Power's range", () => {
    const t = put(['A.#.B..', '###....'], { A: caster(), B: foe() }).start('A');
    const P = `power:${POWER['cinder-imp']}`;
    expect(t.no(P, [3, 0])).toBeTruthy();
    expect(t.no(P, [0, 0])).toBeTruthy();
    expect(t.no(P, [1, 0])).toBeNull();
    const far = put(['A......B'], { A: caster(), B: foe() }).start('A');
    expect(far.no(P, [7, 1])).toBeTruthy();
    expect(far.no(P, [6, 0])).toBeNull();
  });
  it("rule.8-2.summon-power-standard (5340): the Summons of an earlier casting of the same Power go first, and no others", () => {
    const t = cast(put(['A......B'], { A: caster(), B: foe() }).start('A'), 'cinder-imp', [1, 0]);
    const first = summons(t)[0].id;
    cast(t, 'sprite', [2, 0]);
    cast(t, 'cinder-imp', [3, 0]);
    expect([t.u(first).at, summons(t, 'cinder-imp').length, summons(t, 'sprite').length]).toEqual(['gone', 1, 1]);
    // The limit of 2 was never passed, so nobody was asked whom to give up.
    expect(t.asked.filter((q) => q.title.includes('keep 2 Summons'))).toHaveLength(0);
  });
  it("rule.8-2.summon-power-standard (5340): two Summons of one Power each act, one after the other, in the order the controller chooses", () => {
    const t = cast(put(['A......B'], { A: caster(), B: foe() }).start('A'), 'carrion-hound', [1, 0]);
    const [x, y] = summons(t).map((u) => u.id);
    t.stop = true;
    t.end();
    expect([t.ask!.side, t.ask!.options.map((o) => o.u ?? Number(o.id)).sort()]).toEqual([0, [x, y]]);
    t.answer(t.ask!.options.find((o) => (o.u ?? Number(o.id)) === y)!.id);
    t.stop = false;
    expect([t.s.active, t.u(x).acted, t.u(x).ap]).toEqual([y, false, 2]);
    t.end();
    expect(t.s.active).toBe(x);
  });
  it("rule.8-2.summon-power-standard (5340): made outside the caster's activation, it acts right after the current one", () => {
    const late = rule('late', { on: [{ at: 'actStart', who: 'enemy', once: 'adventure', do: [{ op: 'cast', who: 'self', with: `e('ent') == '${POWER['cinder-imp']}'`, ap: 0 }] }] });
    const t = put(['A......B'], { A: caster({ rules: [late] }), B: foe() }).say(POWER['cinder-imp'], 'yes').dice(OK);
    t.start('B').free();
    const imp = summons(t)[0];
    expect([t.s.active, imp.acted]).toEqual([t.id('B'), false]);
    t.end();
    expect(t.s.active).toBe(imp.id);
  });
  it("rule.8-2.summon-power-standard (5340): made while no activation is in progress, it acts as soon as the Power has resolved", () => {
    const dawn = rule('dawn', { on: [{ at: 'roundStart', once: 'adventure', do: [{ op: 'cast', who: 'self', with: `e('ent') == '${POWER['cinder-imp']}'`, ap: 0 }] }] });
    const t = put(['A......B'], { A: caster({ rules: [dawn] }), B: foe() }).say(POWER['cinder-imp'], 'yes').dice(OK);
    t.round().free();
    expect(t.u(t.s.active).key).toBe(sm('cinder-imp'));
  });
  it("rule.8-2.summon-power-standard (5340): not before the next round when the caster's side has Passed", () => {
    const late = rule('late', { on: [{ at: 'actStart', who: 'enemy', once: 'adventure', do: [{ op: 'cast', who: 'self', with: `e('ent') == '${POWER['cinder-imp']}'`, ap: 0 }] }] });
    const t = put(['A......B'], { A: caster({ rules: [late] }), B: foe() }).set((s) => { s.parties[0]!.passed = true; }).say(POWER['cinder-imp'], 'yes').dice(OK);
    t.start('B').free();
    const imp = summons(t)[0];
    t.end();
    expect([t.s.active === imp.id, imp.kind]).toEqual([false, 'summon']);
    t.round();
    expect(t.u(imp.id).acted).toBe(false);
  });
  it("rule.8-2.summon-power-standard (5340): the caster's INT and SPI are those of the moment the Power resolves, and give the Summon no ability score", () => {
    const t = field('cinder-imp', ['A.B.....'], { A: caster(), B: foe() });
    const imp = t.s.active;
    t.set((s) => { s.units[t.id('A')].ab = [0, 0, 5, 7]; });
    // Claw: 1d6 + SPI 3.
    t.dice([6, 4]).act(nat('cinder-imp', 'claw'), 'B');
    expect([lost(t, 'B') + (t.u('B').hpMax - 60), t.u(imp).ab, t.left]).toEqual([4 + 3 + (t.u('B').hpMax - 60), null, 0]);
    expect(60 - t.u('B').hp).toBe(7);
  });
  it("rule.8-2.summon-power-standard (5340): the limit of 2 allied Summons still applies", () => {
    const t = cast(put(['A......B'], { A: caster(), B: foe() }).start('A'), 'cinder-imp', [1, 0]);
    cast(t, 'sprite', [2, 0]);
    cast(t, 'dire-wolf', [3, 0]);
    expect(summons(t)).toHaveLength(2);
    expect(t.asked.filter((q) => q.title.includes('keep 2 Summons'))).toHaveLength(1);
  });
});

/* ======================================================= the Infernal Imp */

describe('the Infernal Imp (3161 to 3174)', () => {
  const I = 'mon.summon.infernal-imp';
  let call = '';
  beforeAll(() => { call = rule('call', { acts: [{ id: 'go', name: 'call', cost: {}, do: [{ op: 'summon', key: I, at: 'near', act: true }] }] }); });
  const out = (who: Record<string, Who>, rows = ['A.....B']): Table => { const t = put(rows, who).start('A').act(go('call')).end(); expect(t.u(t.s.active).key).toBe(I); return t; };
  const burning = (t: Table, w: string): boolean => t.u(w).cond.some((c) => c.c === 'burning');
  it('mon.summon.infernal-imp (3161): 2 AP, 10 HP, AV 1, Small, Speed 6", Fly 12", STR 0, DEX 2, INT 0, SPI 1, a Fiend', () => {
    const t = out({ A: caster({ rules: [call] }), B: foe() });
    const imp = t.u(t.s.active);
    expect([imp.ap, imp.hp, imp.av, imp.sz, imp.ab, speed(t.s, imp), speed(t.s, imp, 'fly'), imp.tags.includes('fiend')]).toEqual([2, 10, 1, 0, [0, 2, 0, 1], 12, 24, true]);
  });
  it('3172: Immune to fire and Vulnerable to holy', () => {
    const t = out({ A: caster({ rules: [call] }), B: foe({ rules: [hurt('fire', '6', 'fire'), hurt('holy', '4', 'holy')] }) });
    const imp = t.s.active;
    t.end().start('B').act(go('fire'), t.u(imp).name);
    expect(t.u(imp).hp).toBe(10);
    t.act(go('holy'), t.u(imp).name);
    // AV does not reduce holy (1615), and Vulnerable doubles it (1635).
    expect(t.u(imp).hp).toBe(2);
  });
  it('3171: Infernal Bolt is 1d6 + 4 fire within 8", and a Hero who fails a SPI Check burns', () => {
    const t = out({ A: caster({ rules: [call] }), B: foe() });
    t.dice([6, 3], [20, 2]).act(nat('infernal-imp', 'infernal-bolt'), 'B');
    expect([lost(t, 'B') > 0, 60 - t.u('B').hp, burning(t, 'B'), t.left]).toEqual([true, 7, true, 0]);
    const far = out({ A: caster({ rules: [call] }), B: foe() }, ['A...........B']);
    expect(far.no(nat('infernal-imp', 'infernal-bolt'), 'B')).toBeTruthy();
  });
  it('3171: a Hero who passes the Check does not burn, and nobody checks when nothing is damaged', () => {
    const t = out({ A: caster({ rules: [call] }), B: foe() });
    t.dice([6, 3], [20, 19]).act(nat('infernal-imp', 'infernal-bolt'), 'B');
    expect([burning(t, 'B'), t.left]).toEqual([false, 0]);
    const armoured = out({ A: caster({ rules: [call] }), B: foe({ rules: [warded('fire')] }) });
    armoured.dice([6, 3]).act(nat('infernal-imp', 'infernal-bolt'), 'B');
    expect([armoured.u('B').hp, burning(armoured, 'B'), armoured.left]).toEqual([60, false, 0]);
  });
  it('3171: a Summon checks too', () => {
    const tree = rule('tree', { acts: [{ id: 'go', name: 'tree', cost: {}, do: [{ op: 'summon', key: 'mon.summon.treant', at: 'near', act: false }] }] });
    const t = put(['A.....B'], { A: caster({ rules: [call] }), B: foe({ rules: [tree] }) }).start('A').act(go('call'));
    t.end();
    const mine = t.s.active;
    t.end().start('B').act(go('tree')).end();
    const theirs = summons(t, 'treant')[0].id;
    t.round().start(t.u(mine).name);
    t.dice([6, 3], [20, 2]).act(nat('infernal-imp', 'infernal-bolt'), t.u(theirs).name);
    expect([12 - t.u(theirs).hp, burning(t, t.u(theirs).name), t.left]).toEqual([7, true, 0]);
  });
  it('3171: a Monster that is damaged burns without a Check, and Claws are 2d4 slashing that set nobody alight', () => {
    const t = out({ A: caster({ rules: [call] }), B: { m: 'mon.goblin', hp: 30 } });
    t.dice([6, 3]).act(nat('infernal-imp', 'infernal-bolt'), 'B');
    expect([burning(t, 'B'), t.left]).toEqual([true, 0]);
    const c = out({ A: caster({ rules: [call] }), B: foe() }, ['A.B']);
    c.dice([4, 3], [4, 2]).act(nat('infernal-imp', 'claws'), 'B');
    expect([60 - c.u('B').hp, burning(c, 'B'), c.left]).toEqual([5, false, 0]);
  });
});

/* ======================================================= the other stat blocks */

/** [key, Speed in inches, Sz, AV, HP, line] as printed. */
const BLOCKS: [string, number, number, number, number, number][] = [
  ['cinder-imp', 8, 0, 0, 4, 6475], ['rift-hound', 10, 1, 0, 7, 6596], ['void-djinn', 8, 2, 1, 9, 6708], ['sprite', 8, 0, 0, 3, 6832], ['burrow-badger', 6, 0, 1, 5, 6888], ['dire-wolf', 8, 1, 0, 7, 6989],
  ['great-hawk', 12, 2, 0, 5, 6996], ['thornwight', 5, 1, 1, 8, 7004], ['bear-guardian', 6, 1, 1, 10, 7092], ['treant', 4, 3, 2, 12, 7099], ['carrion-hound', 8, 1, 1, 5, 7106],
];

describe('the statistics of the Summons of the Powers', () => {
  it.each(BLOCKS)('mon.summon.%s: SPD %i", Sz %i, AV %i, HP %i (line %i), and 2 AP', (k, spd, sz, av, hp) => {
    const t = cast(put(['A........B'], { A: caster(), B: foe() }).start('A'), k, [3, 0]);
    const u = summons(t)[0];
    expect([speed(t.s, u), u.sz, u.av, u.hp, u.hpMax, u.ap]).toEqual([spd * 2, sz, av, hp, hp, 2]);
  });
  it('mon.summon.sprite (6833): Fly 8", and mon.summon.great-hawk (6997): Fly 12"', () => {
    for (const [k, fly] of [['sprite', 8], ['great-hawk', 12]] as const) {
      const t = cast(put(['A........B'], { A: caster(), B: foe() }).start('A'), k, [3, 0]);
      expect(speed(t.s, summons(t)[0], 'fly')).toBe(fly * 2);
    }
  });
});

describe('attacks of the Summons', () => {
  // The Djinn is Large: at (0, 1) it is adjacent to B at (2, 1) and to C at (2, 2).
  const DJINN = ['A.......', '..B.....', '..C.....'];
  const B = (x: Partial<Who> = {}): Record<string, Who> => ({ A: caster(), B: foe(x) });
  it('mon.summon.cinder-imp (6475): the Claw is 1d6 + SPI fire', () => {
    const t = field('cinder-imp', ['A.B.....'], B());
    t.dice([6, 5]).act(nat('cinder-imp', 'claw'), 'B');
    expect([60 - t.u('B').hp, t.evs('damage').at(-1)!.parts.map((p: { type: string }) => p.type)]).toEqual([5 + 3, ['fire']]);
  });
  it('mon.summon.rift-hound (6596): 2d6 + SPI arcane, and no Reactions for whom it damages until the round ends', () => {
    const t = field('rift-hound', ['A.B.....'], B({ ap: 3 }));
    t.dice([6, 4], [6, 2]).act(nat('rift-hound', 'bite'), 'B');
    expect([60 - t.u('B').hp, noReact(t, 'B'), dodges(t)]).toEqual([4 + 2 + 3, true, 1]);
    t.free().act(nat('rift-hound', 'bite'), 'B');
    expect(dodges(t)).toBe(1);
    t.end().round();
    expect(noReact(t, 'B')).toBe(false);
  });
  it('6597: not when nothing is damaged', () => {
    const t = field('rift-hound', ['A.B.....'], B({ rules: [warded('arcane')] }));
    t.act(nat('rift-hound', 'bite'), 'B');
    expect([t.u('B').hp, noReact(t, 'B')]).toEqual([60, false]);
  });
  it('6597: a combatant is affected only once per round, even if the effect has been ended', () => {
    const t = field('rift-hound', ['A.B.....'], B());
    const hound = t.s.active;
    t.act(nat('rift-hound', 'bite'), 'B');
    t.set((s) => { const u = s.units[t.id('B')]; u.rules = u.rules.filter((r) => C.rules.get(r.r)?.name !== 'Rift Hound Bite'); });
    expect(noReact(t, 'B')).toBe(false);
    t.act(nat('rift-hound', 'bite'), 'B');
    expect(noReact(t, 'B')).toBe(false);
    t.round().start(t.u(hound).name).act(nat('rift-hound', 'bite'), 'B');
    expect(noReact(t, 'B')).toBe(true);
  });
  it('mon.summon.void-djinn (6708): 3d6 + SPI arcane, and the first combatant it damages in a round loses 1 NRG', () => {
    const t = field('void-djinn', DJINN, { A: caster(), B: foe({ nrg: 5 }), C: foe({ nrg: 5 }) }, [0, 1]);
    const djinn = t.s.active;
    t.dice([6, 1], [6, 2], [6, 3]).act(nat('void-djinn', 'void-rend'), 'B');
    expect([60 - t.u('B').hp, t.u('B').nrg]).toEqual([9, 4]);
    t.free().act(nat('void-djinn', 'void-rend'), 'B');
    expect(t.u('B').nrg).toBe(4);
    t.end().round().start(t.u(djinn).name).act(nat('void-djinn', 'void-rend'), 'B');
    expect([t.u('B').nrg, t.u('C').nrg]).toEqual([3, 5]);
  });
  it('6709: to a minimum of 0, and an attack that damages nobody is not the first', () => {
    const t = field('void-djinn', DJINN, { A: caster(), B: foe({ nrg: 0 }), C: foe({ nrg: 5 }) }, [0, 1]);
    t.act(nat('void-djinn', 'void-rend'), 'B');
    expect(t.u('B').nrg).toBe(0);
    const a = field('void-djinn', DJINN, { A: caster(), B: foe({ nrg: 5, rules: [warded('arcane')] }), C: foe({ nrg: 5 }) }, [0, 1]);
    a.act(nat('void-djinn', 'void-rend'), 'B').act(nat('void-djinn', 'void-rend'), 'C');
    expect([a.u('B').nrg, a.u('C').nrg]).toEqual([5, 4]);
  });
  const DAGGER = { rec: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' as const }] } };
  it('mon.summon.sprite (6832): the Needle is 1d4 piercing within 12", and whom it damages within 6" has Disadvantage on attack damage until the round ends', () => {
    const t = field('sprite', ['AB.....'], B(DAGGER), [2, 1]);
    const sprite = t.s.active;
    t.dice([4, 3]).act(nat('sprite', 'needle'), 'B');
    expect(60 - t.u('B').hp).toBe(3);
    t.free().end().start('B').act('attack:0', 'A');
    expect(t.evs('damage.roll').at(-1)!.dis).toContain('Sprite Needle');
    t.end().round().start('B').act('attack:0', 'A');
    expect(t.evs('damage.roll').at(-1)!.dis).not.toContain('Sprite Needle');
    expect(t.u(sprite).at).toBe('in');
  });
  it('6834: not beyond 6", and not when nothing is damaged', () => {
    const t = field('sprite', ['A........B'], B());
    t.act(nat('sprite', 'needle'), 'B');
    expect([60 - t.u('B').hp > 0, sum(t.s, 'dmgDis', t.id('B')), t.u('B').rules.some((r) => C.rules.get(r.r)?.name === 'Sprite Needle')]).toEqual([true, 0, false]);
    const a = field('sprite', ['A..B'], B({ av: 10 }));
    a.act(nat('sprite', 'needle'), 'B');
    expect(a.u('B').rules.some((r) => C.rules.get(r.r)?.name === 'Sprite Needle')).toBe(false);
    const far = field('sprite', ['A.............B'], B());
    expect(far.no(nat('sprite', 'needle'), 'B')).toBeTruthy();
  });
  it.each([
    ['mon.summon.burrow-badger (6888): the Bite is 1d6 piercing, and takes 2" of Speed until the round ends', 'burrow-badger', 6],
    ['mon.summon.dire-wolf (6989): the Bite is 1d8 piercing, and takes 2" of Speed until the round ends', 'dire-wolf', 8],
  ] as const)('%s', (_n, k, die) => {
    const t = field(k, ['A.B.....'], B());
    const was = speed(t.s, t.u('B'));
    t.dice([die, die - 1]).act(nat(k, 'bite'), 'B');
    expect([60 - t.u('B').hp, speed(t.s, t.u('B'))]).toEqual([die - 1, was - 4]);
    // The same effect twice counts once.
    t.free().act(nat(k, 'bite'), 'B');
    expect(speed(t.s, t.u('B'))).toBe(was - 4);
    t.end().round();
    expect(speed(t.s, t.u('B'))).toBe(was);
    const a = field(k, ['A.B.....'], B({ av: 10 }));
    a.act(nat(k, 'bite'), 'B');
    expect(speed(a.s, a.u('B'))).toBe(was);
  });
  it('mon.summon.great-hawk (6996): the Rake is 1d6 slashing, and no Reactions for whom it damages, once per round', () => {
    const t = field('great-hawk', ['A.B.....'], B(), [3, 0]);
    const hawk = t.s.active;
    t.dice([6, 4]).act(nat('great-hawk', 'rake'), 'B');
    expect([60 - t.u('B').hp, noReact(t, 'B')]).toEqual([4, true]);
    t.free().set((s) => { const u = s.units[t.id('B')]; u.rules = u.rules.filter((r) => C.rules.get(r.r)?.name !== 'Great Hawk Rake'); });
    t.act(nat('great-hawk', 'rake'), 'B');
    expect(noReact(t, 'B')).toBe(false);
    t.end().round().start(t.u(hawk).name).act(nat('great-hawk', 'rake'), 'B');
    expect(noReact(t, 'B')).toBe(true);
    const a = field('great-hawk', ['A.B.....'], B({ av: 10 }), [3, 0]);
    a.act(nat('great-hawk', 'rake'), 'B');
    expect(noReact(a, 'B')).toBe(false);
  });
  it.each([
    ['mon.summon.thornwight (7004): the Barbed Club is 2d6 blunt and Pushes 2" directly away when it damages', 'thornwight', 'barbed-club', 6],
    ['mon.summon.bear-guardian (7092): the Maul is 2d8 slashing and Pushes 2" directly away when it damages', 'bear-guardian', 'maul', 8],
  ] as const)('%s', (_n, k, a, die) => {
    const t = field(k, ['A.B.....'], B());
    t.dice([die, 3], [die, 2]).act(nat(k, a), 'B');
    expect([60 - t.u('B').hp, t.u('B').sq]).toEqual([5, t.sq(4, 0)]);
    const n = field(k, ['A.B.....'], B({ av: 30 }));
    n.act(nat(k, a), 'B');
    expect(n.u('B').sq).toBe(n.sq(2, 0));
  });
});

describe('the Treant (7099)', () => {
  const av = (t: Table, w: string): number => t.u(w).av + sum(t.s, 'av', t.id(w));
  it('mon.summon.treant (7099): the Slam is 2d6 blunt', () => {
    const t = field('treant', ['A...B...'], { A: caster(), B: foe() }, [1, 0]);
    t.dice([6, 4], [6, 5]).act(nat('treant', 'slam'), 'B');
    expect([60 - t.u('B').hp, t.u('B').sq]).toEqual([9, t.sq(4, 0)]);
  });
  it('7100: an allied Hero or Hireling within 2" has 2 more AV, and nobody else', () => {
    // The Treant is Huge: it stands on columns 3 to 5. D, E, and F are 1", 2", and 3" from it, and so is B, who is an enemy.
    const t = put(['A.D.....F.', 'B.........', '.E........'], { A: caster(), D: pal(), F: pal(), B: foe(), E: { hire: 'hire.porter' } }).start('A');
    const was = ['D', 'E', 'F', 'B'].map((w) => av(t, w));
    cast(t, 'treant', [3, 0]);
    expect(['D', 'E', 'F', 'B'].map((w, i) => av(t, w) - was[i])).toEqual([2, 2, 0, 0]);
    // Not the Treant itself.
    const tree = summons(t)[0];
    expect(tree.av + sum(t.s, 'av', tree.id)).toBe(2);
  });
  it('7100: not another Summon, and two Treants give 2 and not 4', () => {
    const t = cast(put(['AD..........B'], { A: caster(), D: pal(), B: foe() }).start('A'), 'treant', [2, 0]);
    cast(t, 'sprite', [1, 1]);
    const sprite = summons(t, 'sprite')[0];
    expect(sprite.av + sum(t.s, 'av', sprite.id)).toBe(0);
    const second = rule('second', { acts: [{ id: 'go', name: 'second', cost: {}, do: [{ op: 'summon', key: 'mon.summon.treant', at: 'near', act: false }] }] });
    const two = cast(put(['AD..........B'], { A: caster({ rules: [second] }), D: pal(), B: foe() }).start('A'), 'treant', [2, 0]);
    two.act(go('second'));
    expect([summons(two, 'treant').length, av(two, 'D')]).toEqual([2, 2]);
  });
});

describe('Carrion Hounds (7106)', () => {
  it('mon.summon.carrion-hound (7106): the Bite is 2d6 piercing, and each hound makes no more than 1 in an activation', () => {
    const t = field('carrion-hound', ['A.B.....'], { A: caster(), B: foe() });
    const [x, y] = summons(t).map((u) => u.id);
    const bite = nat('carrion-hound', 'bite');
    t.dice([6, 4], [6, 5]).act(bite, 'B');
    expect([60 - t.u('B').hp, t.u(t.s.active).ap]).toEqual([9, 1]);
    expect(t.free().no(bite, 'B')).toBeTruthy();
    t.end();
    expect(t.s.active).toBe(t.s.units[x].acted ? y : x);
    t.act(bite, 'B');
    t.end().round().start(t.u(x).name);
    expect(t.no(bite, 'B')).toBeNull();
  });
  it('7107: no Reactions for whom it damages, once per round, whichever hound bites', () => {
    const t = field('carrion-hound', ['A.B.....'], { A: caster(), B: foe() });
    const bite = nat('carrion-hound', 'bite');
    t.act(bite, 'B');
    expect(noReact(t, 'B')).toBe(true);
    t.set((s) => { const u = s.units[t.id('B')]; u.rules = u.rules.filter((r) => C.rules.get(r.r)?.name !== 'Carrion Hound Bite'); });
    t.end().act(bite, 'B');
    expect(noReact(t, 'B')).toBe(false);
    const a = field('carrion-hound', ['A.B.....'], { A: caster(), B: foe({ av: 20 }) });
    a.act(bite, 'B');
    expect(noReact(a, 'B')).toBe(false);
  });
});
